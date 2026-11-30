// Express matrix: keep the existing approved design blocks and only substitute
// catalog-derived product content and the affiliate offer. Never infer commercial terms.
export function affiliateExpressFields(items,express={}){
 const names=items.map(i=>String(i.name||''));
 const shirts=names.length>0&&names.every(n=>/^camiseta\b/i.test(n));
 const oversized=shirts&&names.every(n=>/\boversized\b/i.test(n));
 const dryfit=shirts&&names.every(n=>/\bdry\s*fit\b/i.test(n));
 const commonCategory=items[0]?.category&&items.every(i=>i.category===items[0].category)?items[0].category:'';
 const eligible=new Set(express.free_shipping_products||[]);
 const freeShipping=shirts&&items.every(i=>eligible.has(i.product_id));
 return {title:shirts?'CAMISETAS':commonCategory,subtitle:oversized?'OVERSIZED':dryfit?'DRYFIT':'',description:'',price:true,priceLabel:'',freight:freeShipping?'FRETE GRÁTIS ACIMA DE 4 CAMISETAS':'',delivery:'ENTREGA PARA TODO O BRASIL',benefits:oversized?[{icon:'shirt',text:'MODELAGEM OVERSIZED'},{icon:'shield',text:'COMPRA SEGURA'}]:[{icon:'shield',text:'COMPRA SEGURA'}]};
}
