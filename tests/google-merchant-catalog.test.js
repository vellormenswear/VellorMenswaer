import test from 'node:test';import assert from 'node:assert/strict';import {productInput,catalogPlan,quoteMerchantShipping,listMerchantSources,readCatalog,listMerchantProducts,selectBrazilSource,reconcileMerchantCatalog,maxModelFreight} from '../lib/google-merchant-catalog.mjs';import fs from 'node:fs';
const p={sku:'VL-123',slug:'camiseta-teste',name:'Camiseta',description:'Descrição real',variant:'Preta',sizes:['G'],price_brl:59.90,pix_price_brl:55.90,image_url:'/produto.jpg',back_image_url:'/verso.jpg',department:'masculino',category:'Camisetas',shipping:'nacional'};
test('exact SKU, current public price, photos and size; Pix not substituted',()=>{const x=productInput(p);assert.equal(x.offerId,p.sku);assert.equal(x.productAttributes.link,'https://www.vellorwear.com.br/?sku=VL-123');assert.deepEqual(x.productAttributes.price,{amountMicros:'59900000',currencyCode:'BRL'});assert.equal(x.productAttributes.size,'G');assert.equal(x.productAttributes.gender,'MALE');assert.equal(x.productAttributes.imageLink,'https://www.vellorwear.com.br/produto.jpg');assert.equal(x.productAttributes.brand,undefined);});
test('missing data is reported, never invented',()=>{const r=catalogPlan([p,{...p,description:''},{...p,sizes:['P','G']},{...p,image_url:'/product-images/sem-foto.svg'}]);assert.equal(r.offers.length,1);assert.equal(Object.values(r.blocked).reduce((a,b)=>a+b,0),3);});
test('freight uses actual YouDraw SKU and existing four-piece rule',async()=>{const c={shippingQuote:async(cep,items)=>{assert.equal(cep,'01001000');assert.equal(items[0].sku,'supplier-sku');return {data:{currency:'BRL',amount_cents:1600,delivery_days:5,destination:{postal_code:cep}}}}};const a=await quoteMerchantShipping(c,'01001000',[{source_sku:'supplier-sku',qty:1}]);assert.equal(a.price.amountMicros,'16000000');const b=await quoteMerchantShipping(c,'01001000',[{source_sku:'supplier-sku',qty:4}]);assert.equal(b.price.amountMicros,'0');assert.equal(b.supplierPrice.amountMicros,'16000000');});
test('invalid freight never becomes a fabricated tariff',async()=>{await assert.rejects(quoteMerchantShipping({shippingQuote:async()=>({data:{}})},'01001000',[{source_sku:'x',qty:1}]),/invalid_shipping_quote/);});
test('source list pagination and no write',async()=>{const calls=[];const sources=await listMerchantSources({dataSources:async token=>{calls.push(token);return {ok:true,data:token?{dataSources:[{name:'b'}]}:{dataSources:[{name:'a'}],nextPageToken:'next'}}}});assert.equal(sources.length,2);assert.deepEqual(calls,['','next']);});
test('catalog pagination cannot silently repeat a SKU',async()=>{await assert.rejects(readCatalog({fetchImpl:async()=>Response.json({products:[p],next_cursor:'next'})}),/MERCHANT_DUPLICATE_SKU/);});
test('SKU landing opens only matching product on home and preserves existing checkout',()=>{const js=fs.readFileSync('public/vellor-approved.js','utf8');assert.doesNotThrow(()=>new Function(js));assert.match(js,/const requestedSku=new URLSearchParams\(location.search\).get\('sku'\)/);assert.match(js,/showProduct\(product.slug,product.sku\)/);assert.match(js,/function goCheckout\(/);});

test('reconciliation never mutates another source and refuses incomplete snapshots',()=>{
 const source='accounts/5923888310/dataSources/123';
 const s={name:source,input:'API',primaryProductDataSource:{channel:'ONLINE_PRODUCTS',feedLabel:'BR',contentLanguage:'pt',countries:['BR']}};
 assert.equal(selectBrazilSource([s],'5923888310'),source);assert.throws(()=>selectBrazilSource([s,s],'5923888310'),/SOURCE_UNVERIFIED/);
 const plan=catalogPlan([p]);const remote={name:'accounts/5923888310/products/pt~BR~VL-123',offerId:p.sku,dataSource:source,contentLanguage:'pt',feedLabel:'BR'};
 assert.equal(reconcileMerchantCatalog(plan,[],source).insert.length,1);
 assert.equal(reconcileMerchantCatalog(plan,[remote],source).refresh.length,1);
 assert.throws(()=>reconcileMerchantCatalog(plan,[{...remote,dataSource:'other'}],source),/COLLISION/);
 assert.throws(()=>reconcileMerchantCatalog({offers:plan.offers,blocked:{invalid:1}},[],source),/INCOMPLETE/);
 const stale={...remote,name:'accounts/5923888310/products/pt~BR~old',offerId:'old'};
 assert.deepEqual(reconcileMerchantCatalog(plan,[stale,{...stale,name:'other',dataSource:'other'}],source).stale,[stale.name]);
});
test('processed product pagination rejects repeated records',async()=>{
 const client={products:async()=>({ok:true,data:{products:[{name:'same'}],nextPageToken:'next'}})};
 await assert.rejects(listMerchantProducts(client),/PRODUCTS_IDENTITY/);
});

test('Brazil API source may omit both language and feed label as documented; mixed country and partial restrictions are rejected',()=>{
 const name='accounts/5923888310/dataSources/123';
 const source={name,input:'API',primaryProductDataSource:{countries:['BR']}};
 assert.equal(selectBrazilSource([source],'5923888310'),name);
 for(const primaryProductDataSource of [{countries:['BR','US']},{countries:['BR'],feedLabel:'BR'},{countries:['BR'],contentLanguage:'en'},{countries:['BR'],feedLabel:'US',contentLanguage:'en'},{countries:['BR'],channel:'LOCAL_PRODUCTS'}]){
  assert.throws(()=>selectBrazilSource([{...source,primaryProductDataSource}],'5923888310'),/SOURCE_UNVERIFIED/);
 }
});

test('freight maximum is selected independently per CEP and quantity and never adds markup',async()=>{
 const calls=[];const client={shippingQuote:async(cep,items)=>{const {sku,quantity}=items[0];calls.push({cep,sku,quantity});const value=(cep==='01001000'?(sku==='a'?1000:1200):(sku==='a'?2500:1800))+quantity*100;return {data:{currency:'BRL',amount_cents:value,delivery_days:sku==='a'?8:10,destination:{postal_code:cep}}};}};
 const rows=await maxModelFreight({client,postalCodes:['01001000','69005010'],modelSkus:['a','b']});
 assert.equal(calls.length,12);assert.equal(rows.length,6);assert.equal(rows[0].price.amountMicros,'13000000');assert.equal(rows[2].price.amountMicros,'15000000');assert.equal(rows[3].price.amountMicros,'26000000');assert.equal(rows[5].price.amountMicros,'28000000');assert.equal(rows[0].maxDeliveryDays,10);assert.equal(rows[0].modelsChecked,2);
});
test('freight maximum refuses incomplete quotes or duplicate model references',async()=>{
 const client={shippingQuote:async()=>({data:{}})};
 await assert.rejects(maxModelFreight({client,postalCodes:['01001000'],modelSkus:['a','b']}),/invalid_shipping_quote/);
 await assert.rejects(maxModelFreight({client,postalCodes:['01001000'],modelSkus:['a','a']}),/MODEL_SCOPE_INVALID/);
});
