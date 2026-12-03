import {quoteYouDrawGroup} from './youdraw-fulfillment.mjs';
const origin='https://www.vellorwear.com.br';
const nonempty=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
export function price(cents){if(!Number.isSafeInteger(cents)||cents<0)throw Error('MERCHANT_INVALID_PRICE');return {amountMicros:(BigInt(cents)*10000n).toString(),currencyCode:'BRL'};}
function image(value){if(!nonempty(value,2000)||value.includes('sem-foto.svg'))throw Error('MERCHANT_IMAGE_MISSING');const u=new URL(value,origin);if(u.protocol!=='https:'||u.username||u.password)throw Error('MERCHANT_INVALID_IMAGE');return u.href;}
export function productInput(p){
 if(!nonempty(p?.sku,50)||!/^[A-Za-z0-9_-]+$/.test(p.sku)||!nonempty(p.slug,200)||!(/^[a-z0-9-]+$/.test(p.slug))||!nonempty(p.name,150)||!nonempty(p.description,5000)||!Number.isFinite(p.price_brl)||p.price_brl<=0||p.shipping!=='nacional'||p.stock_unavailable===true)throw Error('MERCHANT_INVALID_CATALOG_ROW');
 const sizes=Array.isArray(p.sizes)?p.sizes:[];if(sizes.length!==1||!nonempty(sizes[0],100)||!nonempty(p.variant,100))throw Error('MERCHANT_VARIATION_UNVERIFIED');
 const cents=Math.round(p.price_brl*100);if(Math.abs(p.price_brl*100-cents)>0.000001)throw Error('MERCHANT_INVALID_PRICE');
 const title=p.name+' - '+p.variant+' - '+sizes[0];if(title.length>150)throw Error('MERCHANT_TITLE_TOO_LONG');
 const attributes={title,description:p.description,link:origin+'/?'+new URLSearchParams({sku:p.sku}),imageLink:image(p.image_url),price:price(cents),availability:'IN_STOCK',color:p.variant,size:sizes[0],itemGroupId:p.slug};
 if(p.back_image_url&&p.back_image_url!==p.image_url)attributes.additionalImageLinks=[image(p.back_image_url)];
 if(p.category)attributes.productTypes=[p.category];
 if(p.department==='masculino')attributes.gender='MALE';else if(p.department==='feminino')attributes.gender='FEMALE';
 // Brand, condition, age group and unique identifiers require authoritative data; never infer them.
 return {offerId:p.sku,contentLanguage:'pt',feedLabel:'BR',productAttributes:attributes};
}
export async function readCatalog({fetchImpl=globalThis.fetch}={}){
 let cursor=null;const seen=new Set(),skus=new Set(),products=[];
 do{
  const params=new URLSearchParams({limit:'60'});if(cursor)params.set('cursor',cursor);
  const r=await fetchImpl(origin+'/api/catalog?'+params,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('MERCHANT_CATALOG_READ_'+r.status);
  const data=await r.json();if(!Array.isArray(data.products))throw Error('MERCHANT_CATALOG_FORMAT');
  for(const p of data.products){if(!nonempty(p.sku,50)||skus.has(p.sku))throw Error('MERCHANT_DUPLICATE_SKU');skus.add(p.sku);products.push(p);}
  cursor=data.next_cursor??null;if(cursor!==null&&(typeof cursor!=='string'||!cursor||seen.has(cursor)))throw Error('MERCHANT_CATALOG_CURSOR');if(cursor)seen.add(cursor);
 }while(cursor);
 return products;
}
export function catalogPlan(rows){const offers=[],blocked={};for(const p of rows){try{offers.push(productInput(p));}catch(e){const code=/^MERCHANT_[A-Z0-9_]+$/.test(e?.message||'')?e.message:'MERCHANT_ROW_INVALID';blocked[code]=(blocked[code]||0)+1;}}return {offers,blocked};}
export async function quoteMerchantShipping(client,postalCode,lines){
 const cep=String(postalCode).replace(/-/g,'');if(!/^\d{8}$/.test(cep))throw Error('MERCHANT_INVALID_POSTAL_CODE');
 const q=await quoteYouDrawGroup(client,cep,lines);
 // Exact destination and actual supplier quote; never extrapolate to a state or range.
 return {postalCode:cep,quantity:q.quantity,price:price(q.customer_shipping_cents),supplierPrice:price(q.supplier_shipping_cents),deliveryDays:q.delivery_days};
}
export async function listMerchantSources(client){
 let pageToken='';const seen=new Set(),sources=[];
 do{const r=await client.dataSources(pageToken);if(!r.ok)throw Error('MERCHANT_DATA_SOURCES_'+r.status+'_'+r.reason);if(r.data?.dataSources!==undefined&&!Array.isArray(r.data.dataSources))throw Error('MERCHANT_DATA_SOURCES_FORMAT');
 sources.push(...(r.data?.dataSources||[]));pageToken=r.data?.nextPageToken||'';if(pageToken&&(typeof pageToken!=='string'||seen.has(pageToken)))throw Error('MERCHANT_DATA_SOURCES_CURSOR');if(pageToken)seen.add(pageToken);
 }while(pageToken);return sources;
}

export async function listMerchantProducts(client){
 let pageToken='';const seen=new Set(),names=new Set(),products=[];
 do{
  const r=await client.products(pageToken);
  if(!r.ok)throw Error('MERCHANT_PRODUCTS_'+r.status+'_'+r.reason);
  if(r.data?.products!==undefined&&!Array.isArray(r.data.products))throw Error('MERCHANT_PRODUCTS_FORMAT');
  for(const p of r.data?.products||[]){if(typeof p?.name!=='string'||!p.name||names.has(p.name))throw Error('MERCHANT_PRODUCTS_IDENTITY');names.add(p.name);products.push(p);}
  pageToken=r.data?.nextPageToken||'';if(pageToken&&(typeof pageToken!=='string'||seen.has(pageToken)))throw Error('MERCHANT_PRODUCTS_CURSOR');if(pageToken)seen.add(pageToken);
 }while(pageToken);return products;
}
export function selectBrazilSource(sources,account){
 const eligible=sources.filter(s=>{
  const p=s.primaryProductDataSource;
  return s.input==='API'&&typeof s.name==='string'&&new RegExp('^accounts/'+account+'/dataSources/[0-9]+$').test(s.name)&&p&&(p.channel==null||p.channel==='ONLINE_PRODUCTS')&&((p.feedLabel==null&&p.contentLanguage==null)||(p.feedLabel==='BR'&&p.contentLanguage==='pt'))&&Array.isArray(p.countries)&&p.countries.length===1&&p.countries[0]==='BR';
 });
 if(eligible.length!==1)throw Error('MERCHANT_BR_SOURCE_UNVERIFIED');
 return eligible[0].name;
}
export function reconcileMerchantCatalog(plan,products,source){
 if(!plan.offers.length||Object.keys(plan.blocked).length)throw Error('MERCHANT_INCOMPLETE_CATALOG');
 const keys=new Set(plan.offers.map(p=>p.offerId));if(keys.size!==plan.offers.length)throw Error('MERCHANT_DUPLICATE_SKU');
 const scoped=products.filter(p=>p.dataSource===source&&p.contentLanguage==='pt'&&p.feedLabel==='BR');
 const remote=new Set(scoped.map(p=>p.offerId));
 const collisions=products.filter(p=>p.dataSource!==source&&p.contentLanguage==='pt'&&p.feedLabel==='BR'&&keys.has(p.offerId));
 if(collisions.length)throw Error('MERCHANT_OTHER_SOURCE_COLLISION');
 return {insert:plan.offers.filter(p=>!remote.has(p.offerId)),refresh:plan.offers.filter(p=>remote.has(p.offerId)),stale:scoped.filter(p=>!keys.has(p.offerId)).map(p=>p.name)};
}

// The approved Merchant estimate is the largest actual quote in each sampled destination/quantity.
// Never add a markup, substitute a missing quote, or change the store's freight.
export async function maxModelFreight({client,postalCodes,modelSkus,pace=async()=>{},report=()=>{}}){
 if(!Array.isArray(modelSkus)||!modelSkus.length||new Set(modelSkus).size!==modelSkus.length||modelSkus.some(s=>typeof s!=='string'||!s))throw Error('MERCHANT_MODEL_SCOPE_INVALID');
 if(!Array.isArray(postalCodes)||!postalCodes.length||new Set(postalCodes).size!==postalCodes.length||postalCodes.some(c=>!/^\d{8}$/.test(c)))throw Error('MERCHANT_DESTINATION_SCOPE_INVALID');
 const results=[];
 for(const postalCode of postalCodes){
  for(const quantity of [1,2,3]){
   let largest=null,maxDays=0;
   for(const source_sku of modelSkus){
    await pace();
    const q=await quoteMerchantShipping(client,postalCode,[{source_sku,qty:quantity}]);
    if(q.quantity!==quantity||q.postalCode!==postalCode)throw Error('MERCHANT_QUOTE_SCOPE_MISMATCH');
    const micros=BigInt(q.price.amountMicros);
    if(largest===null||micros>largest)largest=micros;
    maxDays=Math.max(maxDays,q.deliveryDays);
   }
   const row={postalCode,quantity,price:{amountMicros:largest.toString(),currencyCode:'BRL'},maxDeliveryDays:maxDays,modelsChecked:modelSkus.length};
   results.push(row);report(row);
  }
 }
 return results;
}
