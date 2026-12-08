import {ensure,txt} from '@/lib/http';
import {auditTx} from '@/lib/db';
import {resolveProductSlug} from '@/lib/product-slug';
import {saveShowcasePhoto} from './showcase-photo.mjs';
import {saveVariantBackPhoto} from './variant-back-photo.mjs';
import {supplierSkuConflicts} from './supplier-sku-conflicts.mjs';
import {variantAvailable} from './stock-availability.mjs';
import {validateListing} from './supplier-listing-rules.mjs';
import {resolveApprovedProductImage,supplierVariantValid} from './marketplace-rules.mjs';
import {planSupplierVariants,identity} from './supplier-api-catalog.mjs';
export async function reviewApiListing(c,user,sub,x){
 const supplier=(await c.query("SELECT s.id FROM suppliers s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND s.integration_provider IS NULL AND s.status='active' AND s.launch_archived_at IS NULL AND u.launch_archived_at IS NULL AND u.suspended_at IS NULL FOR SHARE OF s,u",[sub.supplier_id])).rows[0];ensure(supplier,'Fornecedor indisponível.',409);
 const map=(await c.query("SELECT * FROM supplier_api_catalog_products WHERE supplier_id=$1 AND submission_id=$2 FOR UPDATE",[sub.supplier_id,sub.id])).rows[0];ensure(map,'Referência externa ausente.',409);
 const existing=sub.product_id?(await c.query("SELECT r.external_variant_id,r.external_sku,r.variant_id,v.sku,v.label,v.sizes,v.price_cents,v.supplier_retired_at FROM supplier_api_variant_refs r JOIN product_variants v ON v.id=r.variant_id WHERE r.supplier_id=$1 AND r.external_product_id=$2 AND v.product_id=$3",[sub.supplier_id,map.external_product_id,sub.product_id])).rows:[];
 let plan;try{plan=planSupplierVariants(map.source_payload.variants,existing,map.rejected_variants,map.source_payload.variants)}catch(e){ensure(false,e.message,422);}
 if(x.decision==='rejected'){
  if(!sub.product_id){await c.query("UPDATE supplier_submissions SET status='rejected',admin_note=$1,reviewed_by=$2,reviewed_at=now(),reviewed_revision=revision,updated_at=now() WHERE id=$3",[txt(x.note,1000),user.id,sub.id]);await auditTx(c,user.id,'supplier.review','supplier_submission',sub.id,null,{decision:'rejected',revision:sub.revision,integration_provider:'api'});return {status:'rejected'};}
  const rejected=[...new Set([...map.rejected_variants,...plan.additions.map(identity)])];
  await c.query("UPDATE supplier_api_catalog_products SET rejected_variants=$1::jsonb WHERE supplier_id=$2 AND external_product_id=$3",[JSON.stringify(rejected),sub.supplier_id,map.external_product_id]);
  await c.query("UPDATE supplier_submissions SET status='approved',variants=$1::jsonb,admin_note=$2,reviewed_by=$3,reviewed_at=now(),reviewed_revision=revision,updated_at=now() WHERE id=$4",[JSON.stringify(plan.next.filter(v=>v.id)),txt(x.note,1000),user.id,sub.id]);
  await auditTx(c,user.id,'supplier.review','supplier_submission',sub.id,null,{decision:'reject_new_variants',productId:sub.product_id,revision:sub.revision,integration_provider:'api'});
  return {productId:sub.product_id,status:'approved',new_variants_rejected:true};
 }
 const category=(await c.query("SELECT c.id,CASE WHEN root.slug='relogios' AND c.slug IN ('pulseiras-para-relogios','estojos-e-organizadores') THEN c.slug ELSE COALESCE(root.slug,c.slug) END AS root_slug FROM categories c LEFT JOIN categories root ON root.id=c.parent_id WHERE c.id=$1 AND c.active AND COALESCE(root.active,true)",[x.category_id||null])).rows[0];
 ensure(category&&['masculino','feminino','unissex'].includes(x.department),'Selecione categoria e departamento.',422);
 const input={name:sub.name,description:sub.description,category_id:category.id,department:x.department,variants:plan.next};
 const validated=validateListing(input,category.root_slug);
 ensure(!Object.keys(validated.errors).length,'Campos do fornecedor incompatíveis com o cadastro: '+Object.keys(validated.errors).join(', '),422);
 ensure(plan.next.length&&x.prices&&Object.keys(x.prices).length===plan.next.length,'Informe o preço de cada variação desta revisão.',422);
 const variants=validated.value.variants.map((v,i)=>({...v,...{external_variant_id:plan.next[i].external_variant_id,external_sku:plan.next[i].external_sku,reported_stock:plan.next[i].stock},price_cents:x.prices[v.sku]}));
 for(const v of variants)ensure(supplierVariantValid({...v,image_url:resolveApprovedProductImage(v.image_url)})&&Number.isInteger(v.price_cents)&&v.price_cents>v.cost_cents&&v.price_cents<=100000000,'Informe preço de venda superior ao custo em cada variação.',422);
 ensure(!(await supplierSkuConflicts(c,variants.map(v=>({sku:v.sku,oldId:v.id,field:v.sku})),sub.id)).size,'SKU em uso.',409);
 const slug=await resolveProductSlug(c,{name:sub.name,requested:txt(x.slug,200),id:sub.product_id||null});
 let product;
 if(sub.product_id)product=(await c.query("UPDATE products SET category_id=$1,department=$2,slug=$3,updated_at=now() WHERE id=$4 AND supplier_id=$5 AND supplier_listing_status='approved' AND launch_archived_at IS NULL RETURNING id,product_code",[category.id,x.department,slug,sub.product_id,sub.supplier_id])).rows[0];
 else product=(await c.query("INSERT INTO products(name,slug,description,category_id,shipping,active,hidden,supplier_id,department,supplier_listing_status) VALUES($1,$2,$3,$4,'nacional',true,false,$5,$6,'approved') RETURNING id,product_code",[sub.name,slug,sub.description,category.id,sub.supplier_id,x.department])).rows[0];
 ensure(product,'Produto indisponível.',409);
 const approved=[];
 for(const v of variants){
  if(v.id){
   await c.query("UPDATE product_variants SET price_cents=$1,updated_at=now() WHERE id=$2 AND product_id=$3",[v.price_cents,v.id,product.id]);approved.push(v);continue;
  }
  const result=(await c.query("INSERT INTO product_variants(product_id,sku,label,price_cents,sizes,stock,stock_mode,reported_stock,supplier_available,supplier_cost_cents,primary_image_url,active,preparation_days,delivery_days_min,delivery_days_max) VALUES($1,$2,$3,$4,$5,NULL,'availability',$6,$7,$8,$9,true,$10,$11,$12) RETURNING id",[product.id,v.sku,v.label,v.price_cents,v.sizes,v.reported_stock,variantAvailable(v),v.cost_cents,resolveApprovedProductImage(v.image_url),v.preparation_days,v.delivery_days_min,v.delivery_days_max])).rows[0];
  await c.query("INSERT INTO supplier_api_variant_refs(supplier_id,external_product_id,external_variant_id,external_sku,variant_id) VALUES($1,$2,$3,$4,$5)",[sub.supplier_id,map.external_product_id,v.external_variant_id,v.external_sku,result.id]);
  if(v.back_image_url)await saveVariantBackPhoto(c,product.id,result.id,v.back_image_url);
  approved.push({...v,id:result.id});
 }
 if(!sub.product_id){const photo=approved.find(v=>v.image_url)?.image_url;if(photo)await c.query("INSERT INTO product_images(product_id,url,alt,sort_order) VALUES($1,$2,$3,-1)",[product.id,photo,sub.name]);}
 await saveShowcasePhoto(c,product.id,x.showcase_photo_url,ensure);
 await c.query("UPDATE supplier_submissions SET category_id=$1,department=$2,status='approved',product_id=$3,reviewed_by=$4,reviewed_at=now(),reviewed_revision=revision,variants=$6::jsonb,updated_at=now() WHERE id=$5",[category.id,x.department,product.id,user.id,sub.id,JSON.stringify(approved)]);
 await auditTx(c,user.id,'supplier.review','supplier_submission',sub.id,null,{decision:'approved',productId:product.id,revision:sub.revision,integration_provider:'api'});
 return {productId:product.id,product_code:product.product_code,status:'approved'};
}
