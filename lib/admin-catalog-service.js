import {SNECKERS_SUPPLIER_ID,SNECKERS_TERMS_KEY,validAcquisitionTerms} from './superfrete-config.mjs';
import {recordAcquisitionSource,normalizeAcquisitionSource} from './vellorsnekers-acquisition-sources.mjs';
import {saveShowcasePhoto} from './showcase-photo.mjs';
import {updateApiAdminListing} from './supplier-api-admin-listing.js';
import {updateYouDrawAdminListing} from './youdraw-admin-listing.js';
import {saveVariantBackPhoto,validBackPhoto} from '@/lib/variant-back-photo.mjs';
import {combinationKey} from '@/lib/variant-grid.mjs';
import {availabilityFields} from '@/lib/stock-availability.mjs';
import {validDepartment} from '@/lib/departments.mjs';
import {randomUUID} from 'node:crypto';
import {listingVariantLabel,isGenericVariation} from '@/lib/listing-editor.mjs';
import {CATALOG_FROM,CATALOG_WHERE} from '@/lib/catalog-query.mjs';
import {transaction,auditTx} from '@/lib/db';
import {ensure,txt,uuid} from '@/lib/http';
import {resolveProductSlug} from '@/lib/product-slug';
import {normalizeVariantSizes,validFootwearSizes,WATCH_SIZE,isWatchCategory} from '@/lib/variant-options.mjs';
export async function saveAdminProduct(u,x,client=null){const run=client?fn=>fn(client):transaction;const name=txt(x.name,240),requested=txt(x.slug,200);ensure(name.length>=4,'Nome do produto inválido.');let id=uuid(x.id)?x.id:null,slug,productCode,supplierId;ensure(uuid(x.category_id),'Selecione uma categoria válida.');
  const shipping=['nacional','internacional','a_confirmar'].includes(x.shipping)?x.shipping:'nacional';const active=Boolean(x.active),hidden=Boolean(x.hidden)||shipping!=='nacional';
  const img=txt(x.image_url,1000);ensure(!img||img.startsWith('/product-images/')||img.startsWith('https://'),'URL da imagem inválida.');
  id=await run(async c=>{
   let productId=id;
   slug=await resolveProductSlug(c,{name,requested,id:productId});
   const previous=productId?(await c.query('SELECT supplier_id,category_id,department,supplier_listing_status FROM products WHERE id=$1 AND launch_archived_at IS NULL FOR UPDATE',[productId])).rows[0]:null;
   ensure(!productId||previous,'Produto não encontrado.',404);ensure(!previous?.supplier_listing_status||previous.supplier_listing_status==='approved','Gerencie este anúncio pela fila de fornecedores.',409);
   const department=x.department??previous?.department;ensure(validDepartment(department),'Selecione Masculino, Feminino ou Unissex.');
   const category=(await c.query('SELECT c.id,c.active,COALESCE(root.active,true) AS parent_active FROM categories c LEFT JOIN categories root ON root.id=c.parent_id WHERE c.id=$1',[x.category_id])).rows[0];ensure(category&&(previous?.category_id===category.id||(category.active&&category.parent_active)),'Categoria indisponível.');
   supplierId=x.supplier_id===undefined?previous?.supplier_id:x.supplier_id;ensure(uuid(supplierId),'Selecione um fornecedor cadastrado.');
   const supplier=(await c.query("SELECT s.id,s.status FROM suppliers s JOIN users su ON su.id=s.user_id WHERE s.id=$1 AND s.launch_archived_at IS NULL AND su.launch_archived_at IS NULL AND su.suspended_at IS NULL FOR SHARE OF s,su",[supplierId])).rows[0];ensure(supplier&&(supplier.status==='active'||previous?.supplier_id===supplierId),'Fornecedor indisponível.',409);
   if(previous?.supplier_id&&previous.supplier_id!==supplierId){const linked=await c.query('SELECT 1 FROM product_variants WHERE product_id=$1 LIMIT 1',[productId]);ensure(!linked.rowCount,'Não é possível substituir o fornecedor de um produto com variações. Cadastre um novo produto para manter estoque e pedidos consistentes.',409);}

   if(productId){const r=await c.query('UPDATE products SET name=$1,slug=$2,description=$3,category_id=$4,shipping=$5,active=$6,hidden=$7,supplier_id=$9,department=$10,updated_at=now() WHERE id=$8 RETURNING id,product_code',[name,slug,txt(x.description,4000),x.category_id,shipping,active,hidden,productId,supplierId,department]);ensure(r.rowCount,'Produto não encontrado.',404);productCode=r.rows[0].product_code;}
   else{const r=await c.query('INSERT INTO products(name,slug,description,category_id,shipping,active,hidden,supplier_id,department) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,product_code',[name,slug,txt(x.description,4000),x.category_id,shipping,active,hidden,supplierId,department]);productId=r.rows[0].id;productCode=r.rows[0].product_code;}
   if(img){await c.query('UPDATE product_images SET sort_order=0 WHERE product_id=$1 AND variant_id IS NULL AND sort_order<0',[productId]);const existing=await c.query('UPDATE product_images SET sort_order=-1 WHERE product_id=$1 AND variant_id IS NULL AND url=$2 RETURNING id',[productId,img]);if(!existing.rowCount)await c.query('INSERT INTO product_images(product_id,url,alt,sort_order) VALUES($1,$2,$3,-1)',[productId,img,name]);}
   await auditTx(c,u.id,'product.upsert','product',productId,previous,{name,slug,shipping,active,hidden,supplier_id:supplierId,department,product_code:productCode});
   return productId;
  });
  return {id,slug,product_code:productCode};
}
export async function saveAdminVariant(u,x,client=null){const run=client?fn=>fn(client):transaction;return run(async c=>{const editable=await c.query('SELECT COALESCE(root.slug,c.slug) AS root_slug,c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN categories root ON root.id=c.parent_id WHERE p.id=$1 AND p.launch_archived_at IS NULL AND COALESCE(p.supplier_listing_status,\'approved\')=\'approved\' FOR UPDATE OF p',[uuid(x.product_id)?x.product_id:null]);ensure(editable.rowCount,'Produto indisponível.',404);
  ensure(uuid(x.product_id),'Produto inválido.');const sku=txt(x.sku,120).toUpperCase(),label=txt(x.label,140);
  ensure(sku.length>=2&&label.length>=1,'SKU ou variação inválida.');const price=x.price_cents===null||x.price_cents===''?null:Number(x.price_cents),stock=null;
  const stockMode='availability';const available=typeof x.supplier_available==='boolean'?availabilityFields({...x,stock_mode:x.stock_mode??'availability'}).supplier_available:null;
  ensure(price===null||(Number.isInteger(price)&&price>=0&&price<=100000000),'Preço inválido.');
  const cost=x.supplier_cost_cents===undefined?undefined:x.supplier_cost_cents===null||x.supplier_cost_cents===''?null:Number(x.supplier_cost_cents);ensure(cost===undefined||cost===null||Number.isInteger(cost)&&cost>0&&cost<=100000000,'Custo de fornecimento inválido.');ensure(price===null||cost===undefined||cost===null||price>cost,'O preço de venda deve superar o custo de fornecimento.');
  const watch=isWatchCategory(editable.rows[0].root_slug,editable.rows[0].category_slug);const sizes=watch&&!x.id?[WATCH_SIZE]:normalizeVariantSizes(x.sizes);if(watch&&!x.id){const same=await c.query('SELECT 1 FROM product_variants WHERE product_id=$1 AND supplier_retired_at IS NULL AND lower(btrim(label))=lower(btrim($2)) LIMIT 1',[x.product_id,label]);ensure(!same.rowCount,'Esta cor já possui uma variação.');}ensure(editable.rows[0].root_slug!=='calcados'||validFootwearSizes(sizes),'Marque a numeração válida do calçado.');
  let img=txt(x.image_url,1000);ensure(!img||img.startsWith('/product-images/')||img.startsWith('https://'),'URL da imagem inválida.');
  if(!img){const cover=await c.query('SELECT url FROM product_images WHERE product_id=$1 AND variant_id IS NULL ORDER BY sort_order,created_at DESC LIMIT 1',[x.product_id]);img=cover.rows[0]?.url||'';}
  let id=uuid(x.id)?x.id:null;
  if(id){const r=await c.query('UPDATE product_variants SET sku=$1,label=$2,price_cents=$3,stock=CASE WHEN COALESCE($12::text,stock_mode)=\'availability\' THEN NULL ELSE $4::integer END,sizes=$5,active=$6,primary_image_url=$7,supplier_cost_cents=CASE WHEN $10::boolean THEN $11::integer ELSE supplier_cost_cents END,stock_mode=COALESCE($12::text,stock_mode),supplier_available=COALESCE($13::boolean,supplier_available AND (stock_mode=\'availability\' OR (stock_mode=\'quantity\' AND COALESCE(stock,0)>0))),updated_at=now() WHERE id=$8 AND product_id=$9 AND supplier_retired_at IS NULL RETURNING id',[sku,label,price,stock,sizes,Boolean(x.active),img||null,id,x.product_id,cost!==undefined,cost??null,stockMode,available]);ensure(r.rowCount,'Variação não encontrada.',404)}
  else{const r=await c.query('INSERT INTO product_variants(product_id,sku,label,price_cents,stock,sizes,active,primary_image_url,supplier_cost_cents,stock_mode,supplier_available) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id',[x.product_id,sku,label,price,stockMode==='availability'?null:stock,sizes,Boolean(x.active),img||null,cost??null,stockMode,available??true]);id=r.rows[0].id}
  if(Object.hasOwn(x,'back_image_url')){ensure(validBackPhoto(x.back_image_url),'URL do verso inválida.');await saveVariantBackPhoto(c,x.product_id,id,x.back_image_url);}
  await auditTx(c,u.id,'variant.upsert','variant',id,null,{sku,label,price,stock,sizes});return {id};});
}

async function saveFashionStyles(c,u,id,styles){if(styles===undefined)return;ensure(Array.isArray(styles)&&styles.length<=5&&styles.every(v=>['streetwear','casual','social','esportivo','classico'].includes(v)),'Estilos inválidos.');const next=[...new Set(styles)];const old=(await c.query('SELECT fashion_styles FROM products WHERE id=$1 FOR UPDATE',[id])).rows[0];ensure(old,'Produto não encontrado.',404);if(JSON.stringify(old.fashion_styles)===JSON.stringify(next))return;await c.query('UPDATE products SET fashion_styles=$1::text[] WHERE id=$2',[next,id]);await auditTx(c,u.id,'product.styles','product',id,old,{fashion_styles:next});}
export async function saveAdminListing(u,x){
 if(uuid(x?.product?.id)){
  const apiListing=await transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(8033340)');const row=(await c.query("SELECT p.* FROM products p JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=$1 AND s.integration_provider='youdraw' AND p.launch_archived_at IS NULL AND p.supplier_listing_status='approved' FOR UPDATE OF p",[x.product.id])).rows[0];if(row){const result=await updateYouDrawAdminListing(c,u,x,row);await saveFashionStyles(c,u,row.id,x.product.fashion_styles);return result;}const api=(await c.query("SELECT p.* FROM products p WHERE p.id=$1 AND p.launch_archived_at IS NULL AND p.supplier_listing_status='approved' AND EXISTS(SELECT 1 FROM supplier_submissions sub WHERE sub.product_id=p.id AND sub.supplier_id=p.supplier_id AND sub.integration_provider='api') FOR UPDATE OF p",[x.product.id])).rows[0];if(!api)return null;const result=await updateApiAdminListing(c,u,x,api);await saveFashionStyles(c,u,api.id,x.product.fashion_styles);return result;});
  if(apiListing)return apiListing;
 }
 ensure(x&&x.product&&Array.isArray(x.variants)&&x.variants.length>=1&&x.variants.length<=30,'Informe de uma a 30 variações.');
 ensure(x.product.id===undefined||uuid(x.product.id),'Produto inválido.');
 ensure(Array.isArray(x.photos)&&x.photos.length<=30,'Limite de 30 fotos do produto.');
 const photos=[...new Set(x.photos.map(v=>txt(v,1000)))];
 ensure(photos.every(v=>v.startsWith('https://')||v.startsWith('/product-images/')),'Foto inválida.');
 const seen=new Set(),combinations=new Map();
 for(const v of x.variants){
  ensure(v&&typeof v==='object','Variação inválida.');
  ensure(x.variants.every(row=>isGenericVariation(row?.label))||!isGenericVariation(v.label),'Informe a cor ou modelo de cada variação.');
  if(v.id){ensure(uuid(v.id)&&!seen.has(v.id),'Variação repetida ou inválida.');seen.add(v.id);}
  ensure(Number.isInteger(v.supplier_cost_cents)&&v.supplier_cost_cents>0&&Number.isInteger(v.price_cents)&&v.price_cents>v.supplier_cost_cents,'Informe custo e preço de venda superior ao custo em todas as variações.');
  ensure(typeof v.supplier_available==='boolean','Informe a disponibilidade da variação.');
  // Existing legacy rows keep their identifiers; prevent duplicate new combinations.
  for(const size of normalizeVariantSizes(v.sizes)){const k=combinationKey(v.label,size);if(combinations.has(k))ensure(v.id&&combinations.get(k),'Esta combinação de cor e tamanho já existe.');combinations.set(k,Boolean(v.id));}
 }
 return transaction(async c=>{
  const p=await saveAdminProduct(u,{...x.product,image_url:photos[0]||''},c);
  const owner=(await c.query('SELECT supplier_id,active,hidden FROM products WHERE id=$1',[p.id])).rows[0];
  if(owner.supplier_id===SNECKERS_SUPPLIER_ID){
   const terms=x.product.acquisition_terms;
   if(terms!==undefined){ensure(validAcquisitionTerms(terms),'Informe os prazos reais de aquisição e preparação em dias úteis.');const clean={min:terms.min,max:terms.max,handling:terms.handling};
    await c.query("INSERT INTO store_settings(key,value,sensitive,updated_by) VALUES($1,jsonb_build_object($2::text,$3::jsonb),true,$4) ON CONFLICT(key) DO UPDATE SET value=store_settings.value||EXCLUDED.value,updated_at=now(),updated_by=$4",[SNECKERS_TERMS_KEY,p.id,JSON.stringify(clean),u.id]);await auditTx(c,u.id,'product.acquisition_terms','product',p.id,null,clean);
   }
   if(owner.active&&!owner.hidden){const current=(await c.query('SELECT value->($2::text) AS terms FROM store_settings WHERE key=$1',[SNECKERS_TERMS_KEY,p.id])).rows[0]?.terms;ensure(validAcquisitionTerms(current),'Informe o prazo de aquisição e preparação antes de anunciar este produto.');}
  }
  const existing=(await c.query('SELECT id,sku FROM product_variants WHERE product_id=$1 AND supplier_retired_at IS NULL ORDER BY id FOR UPDATE',[p.id])).rows;
  const byId=new Map(existing.map(v=>[v.id,v]));
  ensure(existing.every(v=>seen.has(v.id)),'Há variações novas no banco. Atualize a página antes de salvar.',409);
  ensure([...seen].every(id=>byId.has(id)),'Variação não pertence ao produto.',409);
  const ids=[];
  for(const v of x.variants){
   const sku=v.id?byId.get(v.id).sku:p.product_code+'-'+randomUUID().toUpperCase();
   const saved=await saveAdminVariant(u,{...v,product_id:p.id,sku,label:listingVariantLabel(v.label,x.variants.length),image_url:v.image_url||photos[0]||''},c);
   if(owner.supplier_id===SNECKERS_SUPPLIER_ID&&v.acquisition_url!==undefined){try{normalizeAcquisitionSource(v.acquisition_url)}catch{ensure(false,'Informe o link HTTPS público do anúncio original.');}await recordAcquisitionSource(c,owner.supplier_id,sku,v.acquisition_url,u.id);}
   ids.push(saved.id);
  }
  // A galeria do produto é independente das fotos específicas das variações.
  await c.query('DELETE FROM product_images WHERE product_id=$1 AND variant_id IS NULL AND NOT (url=ANY($2::text[]))',[p.id,photos]);
  for(let i=0;i<photos.length;i++){
   const updated=await c.query('UPDATE product_images SET sort_order=$3 WHERE product_id=$1 AND variant_id IS NULL AND url=$2 RETURNING id',[p.id,photos[i],i-1]);
   if(!updated.rowCount)await c.query('INSERT INTO product_images(product_id,url,alt,sort_order) VALUES($1,$2,$3,$4)',[p.id,photos[i],txt(x.product.name,200),i-1]);
  }
  await saveShowcasePhoto(c,p.id,x.showcase_photo_url,ensure);
  await saveFashionStyles(c,u,p.id,x.product.fashion_styles);
  const visible=await c.query(`SELECT 1 ${CATALOG_FROM} WHERE ${CATALOG_WHERE} AND p.id=$1 LIMIT 1`,[p.id]);
  return {...p,variant_ids:ids,published:visible.rowCount>0};
 });
}
