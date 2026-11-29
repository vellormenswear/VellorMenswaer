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
 let val;try{val=prepareYouDrawApproval(mapping.source_payload,sub,x)}catch(e){ensure(false,e.message,422);}
 ensure(val.external_product_id===mapping.external_product_id&&!sub.product_id,'Anúncio já associado ou referência divergente.',409);
 const category=(await c.query('SELECT c.id FROM categories c LEFT JOIN categories root ON root.id=c.parent_id WHERE c.id=$1 AND c.active AND COALESCE(root.active,true)',[val.category_id])).rows[0];
 ensure(category,'Categoria indisponível.',422);
 const slug=await resolveProductSlug(c,{name:val.name,requested:txt(x.slug,200)});
 const product=(await c.query("INSERT INTO products(name,slug,description,category_id,shipping,active,hidden,supplier_id,department,supplier_listing_status) VALUES($1,$2,$3,$4,'nacional',true,false,$5,$6,'approved') RETURNING id,product_code",[val.name,slug,val.description,val.category_id,sub.supplier_id,val.department])).rows[0];
 // Do not pass provider IDs through manual SKU normalization.
 for(const v of val.variants){
  const row=(await c.query("INSERT INTO product_variants(product_id,sku,label,price_cents,sizes,stock,stock_mode,supplier_available,supplier_cost_cents,primary_image_url,active,preparation_days,delivery_days_min,delivery_days_max) VALUES($1,$2,$3,$4,$5,NULL,'availability',$6,$7,$8,true,NULL,NULL,NULL) RETURNING id",[product.id,v.local_sku,v.label,v.price_cents,v.sizes,v.supplier_available,v.cost_cents,v.provider_images[0]])).rows[0];
  await c.query("INSERT INTO youdraw_variant_refs(variant_id,external_product_id,external_variant_id,external_sku,external_reference) VALUES($1,$2,$3,$4,$5)",[row.id,val.external_product_id,v.provider_variant_id,v.sku,val.external_reference]);
  for(let n=0;n<v.provider_images.length;n++)await c.query("INSERT INTO product_images(product_id,variant_id,url,alt,sort_order) VALUES($1,$2,$3,$4,$5)",[product.id,row.id,v.provider_images[n],n===1?'VELLOR:VERSO':'VELLOR:YOUDRAW',n]);
 }
 await c.query("INSERT INTO product_images(product_id,url,alt,sort_order) VALUES($1,$2,$3,-1)",[product.id,val.variants[0].provider_images[0],val.name]);
 await c.query("UPDATE supplier_submissions SET category_id=$1,department=$2,status='approved',product_id=$3,reviewed_by=$4,reviewed_at=now(),reviewed_revision=revision,updated_at=now() WHERE id=$5",[val.category_id,val.department,product.id,user.id,sub.id]);
 await auditTx(c,user.id,'supplier.review','supplier_submission',sub.id,null,{decision:'approved',productId:product.id,revision:sub.revision,integration_provider:'youdraw'});
 return {productId:product.id,product_code:product.product_code,status:'approved'};
}
