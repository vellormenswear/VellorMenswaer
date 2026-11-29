// Existing gallery table: tag only the optional back photo; leave all historical images intact.
export const BACK_PHOTO_ALT='VELLOR:VERSO';
export const backPhotoSelect="(SELECT pi.url FROM product_images pi WHERE pi.product_id=v.product_id AND pi.variant_id=v.id AND pi.alt='VELLOR:VERSO' ORDER BY pi.sort_order,pi.created_at DESC,pi.id LIMIT 1)";
export function validBackPhoto(raw){return typeof raw==='string'&&raw.length<=1000&&(!raw||raw.startsWith('https://')||raw.startsWith('/product-images/'));}
export async function saveVariantBackPhoto(c,productId,variantId,raw){
 const url=String(raw??'').trim();if(!validBackPhoto(url))throw Error('URL do verso inválida.');
 const old=await c.query('SELECT id,url FROM product_images WHERE product_id=$1 AND variant_id=$2 AND alt=$3 ORDER BY created_at DESC,id FOR UPDATE',[productId,variantId,BACK_PHOTO_ALT]);
 if(old.rows.length===1&&old.rows[0].url===url)return;
 if(old.rowCount)await c.query('DELETE FROM product_images WHERE product_id=$1 AND variant_id=$2 AND alt=$3',[productId,variantId,BACK_PHOTO_ALT]);
 if(url)await c.query('INSERT INTO product_images(product_id,variant_id,url,alt,sort_order) VALUES($1,$2,$3,$4,1)',[productId,variantId,url,BACK_PHOTO_ALT]);
}
