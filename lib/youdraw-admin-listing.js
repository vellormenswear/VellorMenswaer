import {saveShowcasePhoto} from './showcase-photo.mjs';
import {ensure,uuid,txt} from '@/lib/http';
import {auditTx} from '@/lib/db';
import {resolveProductSlug} from '@/lib/product-slug';
import {CATALOG_FROM,CATALOG_WHERE} from '@/lib/catalog-query.mjs';
// Existing API listings remain editable for retail pricing/classification and visibility.
// Official SKU, supplier cost, sizes and mockups remain provider-controlled.
export async function updateYouDrawAdminListing(c,user,x,previous){
 const p=x.product;
 ensure(p.supplier_id===previous.supplier_id,'O fornecedor YouDraw é vinculado à referência original.',409);
 ensure(['masculino','feminino','unissex'].includes(p.department)&&uuid(p.category_id),'Selecione departamento e categoria válidos.');
 const category=(await c.query('SELECT c.id FROM categories c LEFT JOIN categories root ON root.id=c.parent_id WHERE c.id=$1 AND c.active AND COALESCE(root.active,true)',[p.category_id])).rows[0];
 ensure(category,'Categoria indisponível.',409);
 const all=(await c.query("SELECT v.id,v.supplier_cost_cents,r.external_variant_id,r.external_sku FROM product_variants v JOIN youdraw_variant_refs r ON r.variant_id=v.id WHERE v.product_id=$1 AND v.supplier_retired_at IS NULL ORDER BY v.id FOR UPDATE OF v",[previous.id])).rows;
 const byId=new Map(all.map(v=>[v.id,v]));
 ensure(all.length&&Array.isArray(x.variants)&&x.variants.length===all.length,'Atualize as variações da YouDraw.',409);
 const seen=new Set(),prices={};
 for(const v of x.variants){
  const orig=byId.get(v.id);
  ensure(orig&&!seen.has(v.id),'Variação não corresponde à referência original.',409);
  seen.add(v.id);
  ensure(Number.isSafeInteger(v.price_cents)&&v.price_cents>orig.supplier_cost_cents&&v.price_cents<=100000000,'Informe preço de venda superior ao custo de cada variação.');
  prices[orig.external_variant_id]=v.price_cents;
  await c.query('UPDATE product_variants SET price_cents=$1,updated_at=now() WHERE id=$2',[v.price_cents,orig.id]);
 }
 const slug=await resolveProductSlug(c,{name:previous.name,requested:txt(p.slug,200),id:previous.id});
 const active=Boolean(p.active),hidden=Boolean(p.hidden);
 await c.query('UPDATE products SET category_id=$1,department=$2,slug=$3,active=$4,hidden=$5,updated_at=now() WHERE id=$6',[category.id,p.department,slug,active,hidden,previous.id]);
 const subs=(await c.query("SELECT id,variants FROM supplier_submissions WHERE product_id=$1 AND integration_provider='youdraw' AND status IN ('approved','pending') FOR UPDATE",[previous.id])).rows;
 for(const sub of subs){
  const next=sub.variants.map(v=>Object.hasOwn(prices,v.provider_variant_id)?{...v,price_cents:prices[v.provider_variant_id]}:v);
  await c.query("UPDATE supplier_submissions SET category_id=$1,department=$2,variants=$3::jsonb,revision=revision+1,updated_at=now() WHERE id=$4",[category.id,p.department,JSON.stringify(next),sub.id]);
 }
 await saveShowcasePhoto(c,previous.id,x.showcase_photo_url,ensure);
 await auditTx(c,user.id,'product.upsert','product',previous.id,null,{integration_provider:'youdraw',price_changes:all.length,category_id:category.id,department:p.department,active,hidden});
 const visible=await c.query(`SELECT 1 ${CATALOG_FROM} WHERE ${CATALOG_WHERE} AND p.id=$1 LIMIT 1`,[previous.id]);
 return {id:previous.id,slug,product_code:previous.product_code,variant_ids:all.map(v=>v.id),published:visible.rowCount>0};
}
