// Visual preference only. Never changes the original variant or commercial catalog image.
import {backPhotoSelect} from './variant-back-photo.mjs';
const PLACEHOLDER='/product-images/sem-foto.svg';
export const validShowcaseUrl=url=>typeof url==='string'&&url.length<=1000&&url!==PLACEHOLDER&&(url.startsWith('https://')||url.startsWith('/product-images/'));
export function showcaseCandidates(variants=[],gallery=[]){
 const photos=new Map();
 const add=(url,label,kind,variant_id=null)=>{
  if(validShowcaseUrl(url)&&!photos.has(url))photos.set(url,{url,label,kind,variant_id});
 };
 for(const v of variants){
  const label=v.label||'Variação única',id=v.id||null;
  add(v.image_url||v.primary_image_url,label+' — Frente','front',id);
  const provider=Array.isArray(v.provider_images)?v.provider_images:[];
  if(provider.length)add(provider[0],label+' — Frente','front',id);
  add(v.back_image_url||provider[1],label+' — Costas','back',id);
  for(let i=2;i<provider.length;i++)add(provider[i],label+' — Foto '+(i+1),'extra',id);
 }
 for(const url of gallery)add(url,'Foto do produto','gallery');
 return [...photos.values()];
}
export function currentShowcaseUrl(preference,candidates){
 if(!preference)return '';
 return candidates.find(p=>p.variant_id===preference.variant_id&&p.kind===preference.kind&&(p.kind==='front'||p.kind==='back'||p.url===preference.url))?.url||candidates.find(p=>p.url===preference.url)?.url||'';
}
export async function saveShowcasePhoto(c,productId,url,ensure){
 if(url===undefined)return;
 if(url===null){await c.query('UPDATE products SET showcase_photo=NULL WHERE id=$1',[productId]);return;}
 ensure(validShowcaseUrl(url),'Imagem de destaque inválida.');
 const result=await c.query(`SELECT kind,variant_id FROM (
 SELECT 'front' AS kind,v.id AS variant_id,0 AS priority FROM product_variants v
 WHERE v.product_id=$1 AND v.supplier_retired_at IS NULL AND v.primary_image_url=$2
 UNION ALL
 SELECT CASE WHEN pi.alt='VELLOR:VERSO' THEN 'back' ELSE 'extra' END, v.id,1
 FROM product_images pi JOIN product_variants v ON v.id=pi.variant_id AND v.product_id=pi.product_id
 WHERE pi.product_id=$1 AND v.supplier_retired_at IS NULL AND pi.url=$2
 UNION ALL
 SELECT 'gallery',NULL::uuid,2 FROM product_images WHERE product_id=$1 AND variant_id IS NULL AND url=$2
 ) choices ORDER BY priority,variant_id LIMIT 1`,[productId,url]);
 const row=result.rows[0];
 ensure(row,'A imagem selecionada não pertence a este produto ou foi atualizada.',409);
 await c.query('UPDATE products SET showcase_photo=$2::jsonb WHERE id=$1',[productId,JSON.stringify({...row,url})]);
}
// to_jsonb(p) also permits a read-only preview against a pre-migration schema.
const pref="(to_jsonb(p)->'showcase_photo')";
export const SHOWCASE_KIND=pref+"->>'kind'";
export const SHOWCASE_IMAGE=`CASE
 WHEN ${SHOWCASE_KIND}='gallery' THEN (SELECT pi.url FROM product_images pi WHERE pi.product_id=p.id AND pi.variant_id IS NULL AND pi.url=${pref}->>'url' LIMIT 1)
 WHEN ${pref}->>'variant_id'=v.id::text THEN CASE ${SHOWCASE_KIND}
  WHEN 'front' THEN NULLIF(NULLIF(v.primary_image_url,''),'${PLACEHOLDER}')
  WHEN 'back' THEN ${backPhotoSelect}
  WHEN 'extra' THEN (SELECT pi.url FROM product_images pi WHERE pi.product_id=p.id AND pi.variant_id=v.id AND pi.url=${pref}->>'url' LIMIT 1)
 END
 END`;
