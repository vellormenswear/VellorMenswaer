import {archivedYouDrawProduct} from './youdraw-reimport.mjs';
import {saveShowcasePhoto} from './showcase-photo.mjs';
import {filterYouDrawRejections} from './youdraw-rejected-variants.mjs';
import {ensure,txt} from '@/lib/http';
import {auditTx} from '@/lib/db';
import {resolveProductSlug} from '@/lib/product-slug';
import {prepareYouDrawApproval} from './youdraw-approval.mjs';
// Caller already holds the listing/revision lock. This transaction writes references
// separately from VELLOR SKUs. No default stock or delivery deadline is invented.
export async function reviewYouDrawListing(c,user,sub,x){
 const supplier=(await c.query("SELECT id FROM suppliers WHERE id=$1 AND integration_provider='youdraw' AND user_id IS NULL AND status='active' AND launch_archived_at IS NULL FOR SHARE",[sub.supplier_id])).rows[0];
 ensure(supplier,'Fornecedor indisponível.',409);
 const mapping=(await c.query("SELECT external_product_id,source_payload FROM youdraw_catalog_products WHERE submission_id=$1 FOR SHARE",[sub.id])).rows[0];
 ensure(mapping,'Referência original da YouDraw não encontrada.',409);
 const reimport=await archivedYouDrawProduct(c,sub.product_id);
 let val;try{val=prepareYouDrawApproval(reimport?mapping.source_payload:await filterYouDrawRejections(c,mapping.source_payload),sub,x)}catch(e){ensure(false,e.message,422);}
 ensure(val.external_product_id===mapping.external_product_id,'Referência divergente.',409);
 const category=(await c.query('SELECT c.id FROM categories c LEFT JOIN categories root ON root.id=c.parent_id WHERE c.id=$1 AND c.active AND COALESCE(root.active,true)',[val.category_id])).rows[0];
 ensure(category,'Categoria indisponível.',422);
 const slug=await resolveProductSlug(c,{name:val.name,requested:txt(x.slug,200),id:sub.product_id||null});
 const product=sub.product_id?(await c.query("UPDATE products SET name=$1,slug=$2,description=$3,category_id=$4,department=$6,updated_at=now() WHERE id=$7 AND supplier_id=$5 AND supplier_listing_status='approved' AND launch_archived_at IS NULL RETURNING id,product_code",[val.name,slug,val.description,val.category_id,sub.supplier_id,val.department,sub.product_id])).rows[0]:(await c.query("INSERT INTO products(name,slug,description,category_id,shipping,active,hidden,supplier_id,department,supplier_listing_status) VALUES($1,$2,$3,$4,'nacional',true,false,$5,$6,'approved') RETURNING id,product_code",[val.name,slug,val.description,val.category_id,sub.supplier_id,val.department])).rows[0];
 ensure(product,'Produto associado indisponível.',409);
 const approved=[],reimportedIds=[];
 // Do not pass provider IDs through manual SKU normalization.
 for(const v of val.variants){
  const existing=(await c.query('SELECT r.variant_id,r.external_sku,v.product_id FROM youdraw_variant_refs r JOIN product_variants v ON v.id=r.variant_id WHERE r.external_variant_id=$1',[v.provider_variant_id])).rows[0];
  ensure(!existing||existing.external_sku===v.sku&&existing.product_id===product.id,'A referência original da variante mudou na YouDraw. Confira com o fornecedor.',409);
  if(existing){
   if(reimport){await c.query("UPDATE product_variants SET price_cents=$1,active=true,supplier_available=$3,supplier_cost_cents=$4,primary_image_url=$5,supplier_retired_at=NULL,updated_at=now() WHERE id=$2",[v.price_cents,existing.variant_id,v.supplier_available,v.cost_cents,v.provider_images[0]]);reimportedIds.push(existing.variant_id);}
   else await c.query('UPDATE product_variants SET price_cents=$1,updated_at=now() WHERE id=$2',[v.price_cents,existing.variant_id]);approved.push({...v,price_cents:v.price_cents});continue;}
  const row=(await c.query("INSERT INTO product_variants(product_id,sku,label,price_cents,sizes,stock,stock_mode,supplier_available,supplier_cost_cents,primary_image_url,active,preparation_days,delivery_days_min,delivery_days_max) VALUES($1,$2,$3,$4,$5,NULL,'availability',$6,$7,$8,true,NULL,NULL,NULL) RETURNING id",[product.id,v.local_sku,v.label,v.price_cents,v.sizes,v.supplier_available,v.cost_cents,v.provider_images[0]])).rows[0];
  await c.query("INSERT INTO youdraw_variant_refs(variant_id,external_product_id,external_variant_id,external_sku,external_reference) VALUES($1,$2,$3,$4,$5)",[row.id,val.external_product_id,v.provider_variant_id,v.sku,val.external_reference]);
  approved.push({...v,price_cents:v.price_cents});if(reimport)reimportedIds.push(row.id);
  for(let n=0;n<v.provider_images.length;n++)await c.query("INSERT INTO product_images(product_id,variant_id,url,alt,sort_order) VALUES($1,$2,$3,$4,$5)",[product.id,row.id,v.provider_images[n],n===1?'VELLOR:VERSO':'VELLOR:YOUDRAW',n]);
 }
 if(!sub.product_id)await c.query("INSERT INTO product_images(product_id,url,alt,sort_order) VALUES($1,$2,$3,-1)",[product.id,val.variants[0].provider_images[0],val.name]);
 if(reimport){
  // A reapproval is explicit permission to restore only current provider variants.
  await c.query("UPDATE product_variants SET active=false,supplier_available=false,updated_at=now() WHERE product_id=$1 AND NOT(id=ANY($2::uuid[]))",[product.id,reimportedIds]);
  for(const v of val.variants)await c.query("DELETE FROM youdraw_variant_rejections WHERE external_product_id=$1 AND external_variant_id=$2 AND external_sku=$3",[val.external_product_id,v.provider_variant_id,v.sku]);
  await c.query("UPDATE products SET active=true,hidden=false,updated_at=now() WHERE id=$1",[product.id]);
 }
 await saveShowcasePhoto(c,product.id,x.showcase_photo_url,ensure);
 await c.query("UPDATE supplier_submissions SET category_id=$1,department=$2,status='approved',product_id=$3,reviewed_by=$4,reviewed_at=now(),reviewed_revision=revision,variants=$6::jsonb,updated_at=now() WHERE id=$5",[val.category_id,val.department,product.id,user.id,sub.id,JSON.stringify(approved.map(({local_sku,...v})=>v))]);
 await auditTx(c,user.id,'supplier.review','supplier_submission',sub.id,null,{decision:'approved',productId:product.id,revision:sub.revision,integration_provider:'youdraw'});
 return {productId:product.id,product_code:product.product_code,status:'approved'};
}

export async function rejectYouDrawAdditions(c,user,sub,x){
 const mapping=(await c.query('SELECT external_product_id FROM youdraw_catalog_products WHERE submission_id=$1 FOR SHARE',[sub.id])).rows[0];
 ensure(mapping&&sub.product_id,'Referência original não encontrada.',409);
 if(await archivedYouDrawProduct(c,sub.product_id)){
  await c.query("UPDATE supplier_submissions SET status='rejected',admin_note=$1,reviewed_by=$2,reviewed_at=now(),reviewed_revision=revision,updated_at=now() WHERE id=$3",[txt(x.note,1000),user.id,sub.id]);
  await auditTx(c,user.id,'supplier.review','supplier_submission',sub.id,null,{decision:'rejected',productId:sub.product_id,revision:sub.revision,integration_provider:'youdraw'});
  return {productId:sub.product_id,status:'rejected'};
 }
 const existing=(await c.query('SELECT external_variant_id,external_sku FROM youdraw_variant_refs WHERE external_product_id=$1',[mapping.external_product_id])).rows;
 const ids=new Set(existing.map(v=>JSON.stringify([v.external_variant_id,v.external_sku])));
 const kept=[];
 for(const v of sub.variants){
  if(ids.has(JSON.stringify([v.provider_variant_id,v.sku]))){kept.push(v);continue;}
  await c.query('INSERT INTO youdraw_variant_rejections(external_product_id,external_variant_id,external_sku) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[mapping.external_product_id,v.provider_variant_id,v.sku]);
 }
 await c.query("UPDATE supplier_submissions SET status='approved',variants=$1::jsonb,admin_note=$2,reviewed_by=$3,reviewed_at=now(),reviewed_revision=revision,updated_at=now() WHERE id=$4",[JSON.stringify(kept),txt(x.note,1000),user.id,sub.id]);
 await auditTx(c,user.id,'supplier.review','supplier_submission',sub.id,null,{decision:'reject_new_variants',productId:sub.product_id,revision:sub.revision});
 return {productId:sub.product_id,status:'approved',new_variants_rejected:true};
}
