export const ORIGIN='https://www.vellorwear.com.br';
export const validSlug=s=>typeof s==='string'&&s.length<=200&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
export const productUrl=s=>ORIGIN+'/produto/'+encodeURIComponent(s);
export const xmlEscape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function publicImage(value){try{const u=new URL(value,ORIGIN);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}}
export function offerPrice(p){return Number.isFinite(Number(p))&&Number(p)>0?Number(p).toFixed(2):null}
export const safeJsonLd=obj=>JSON.stringify(obj).replace(/</g,'\\u003c');
