// Compare exact case-sensitive source IDs and SKUs, never derived labels.
export async function filterYouDrawRejections(c,p){
 const rows=(await c.query('SELECT external_variant_id,external_sku FROM youdraw_variant_rejections WHERE external_product_id=$1',[p.id])).rows;
 const rejected=new Set(rows.map(r=>JSON.stringify([r.external_variant_id,r.external_sku])));
 return {...p,variants:(p.variants||[]).filter(v=>!rejected.has(JSON.stringify([v.id,v.sku])))};
}
