const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const images=value=>Array.isArray(value)?[...new Set(value.filter(v=>nonempty(v)&&v.startsWith('https://')))]:[];
const cost=v=>Number.isSafeInteger(v?.amount_cents)&&v.amount_cents>0&&v.currency==='BRL'?v.amount_cents:null;
export function mapYouDrawProduct(p){
 if(!p||!nonempty(p.id)||!nonempty(p.name)||!Array.isArray(p.variants))throw Error('Invalid YouDraw product');
 const seen=new Set(),variants=[];
 for(const v of p.variants){
  if(!nonempty(v?.id)||!nonempty(v.sku)||seen.has(v.id)||!nonempty(v.color?.name)||!nonempty(v.size))throw Error('Invalid YouDraw variant');
  seen.add(v.id);const photos=images(v.images);
  variants.push({key:v.id,sku:v.sku,label:v.color.name,sizes:[v.size],cost_cents:cost(v.production_cost),stock:null,stock_mode:'availability',
   supplier_available:p.status==='Ativo',image_url:photos[0]??'',provider_images:photos,provider_variant_id:v.id,
   preparation_days:null,delivery_days_min:null,delivery_days_max:null});
 }
 if(new Set(variants.map(v=>v.sku)).size!==variants.length)throw Error('Duplicated YouDraw SKU');
 return {id:p.id,external_reference:p.external_reference??null,name:p.name,description:typeof p.description==='string'?p.description:'',variants,source:p};
}
export async function fetchYouDrawCatalog(client,{updatedSince=null}={}){
 const all=[],seen=new Set();let page=1;
 while(true){
  const response=await (updatedSince===null?client.products(page):client.products(page,updatedSince));
  if(!Array.isArray(response?.data)||response.meta?.current_page!==page||!Number.isSafeInteger(response.meta?.last_page)||response.meta.last_page<page)throw Error('Invalid YouDraw catalog pagination');
  for(const product of response.data){
   if(!nonempty(product?.id)||seen.has(product.id))throw Error('Invalid or duplicate catalog reference');
   seen.add(product.id);all.push(product);
  }
  if(page===response.meta.last_page)break;page++;
 }
 return all;
}

// Preserve an administrator's draft retail price only for the same provider variant and SKU.
export function preserveYouDrawDraftPrices(incoming,previous){
 const prior=new Map((Array.isArray(previous)?previous:[]).map(v=>[JSON.stringify([v.provider_variant_id,v.sku]),v.price_cents]));
 return incoming.map(v=>{
  const price=prior.get(JSON.stringify([v.provider_variant_id,v.sku]));
  return Number.isSafeInteger(price)&&price>0&&price<=100000000?{...v,price_cents:price}:v;
 });
}
