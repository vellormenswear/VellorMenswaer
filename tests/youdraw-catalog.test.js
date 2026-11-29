import test from 'node:test';import assert from 'node:assert/strict';
import {mapYouDrawProduct,fetchYouDrawCatalog} from '../lib/youdraw-catalog.mjs';
const raw={id:'Product-CASE',external_reference:null,name:'Camiseta',description:'Original',status:'Ativo',media:{status:'ready'},images:['https://example.com/all.jpg'],variants:[{id:'Variant-Case',sku:'sku-Mixed_12',color:{name:'Preto',hex:'#000000'},size:'M',production_cost:{amount_cents:3063,currency:'BRL'},images:['https://example.com/one.jpg','https://example.com/two.jpg']}]};
test('YouDraw preserves IDs, SKU, cost, complete source and all image references without inventing prices, photo orientation or deadlines',()=>{
 const result=mapYouDrawProduct(raw),v=result.variants[0];assert.equal(result.id,raw.id);assert.equal(v.key,raw.variants[0].id);assert.equal(v.sku,'sku-Mixed_12');assert.equal(v.cost_cents,3063);assert.equal(v.preparation_days,null);assert.deepEqual(v.provider_images,raw.variants[0].images);assert.equal(v.back_image_url,undefined);assert.equal(v.price_cents,undefined);assert.deepEqual(result.source,raw);
});
test('YouDraw incomplete product enters queue without fabricated variants or costs',()=>{
 assert.deepEqual(mapYouDrawProduct({...raw,variants:[]}).variants,[]);
 assert.equal(mapYouDrawProduct({...raw,variants:[{...raw.variants[0],production_cost:null}]}).variants[0].cost_cents,null);
 assert.equal(mapYouDrawProduct({...raw,status:'Inativo'}).variants[0].supplier_available,false);
});
test('YouDraw duplicate IDs or SKUs rejected',()=>{assert.throws(()=>mapYouDrawProduct({...raw,variants:[raw.variants[0],raw.variants[0]]}));assert.throws(()=>mapYouDrawProduct({...raw,variants:[raw.variants[0],{...raw.variants[0],id:'new'}]}));});
test('YouDraw catalog walks all pages and rejects invalid pagination',async()=>{
 const seen=[];const client={products:async page=>{seen.push(page);return{data:[{id:'p'+page}],meta:{current_page:page,last_page:2}}}};
 assert.deepEqual(await fetchYouDrawCatalog(client),[{id:'p1'},{id:'p2'}]);assert.deepEqual(seen,[1,2]);
 await assert.rejects(fetchYouDrawCatalog({products:async()=>({data:[],meta:{current_page:0,last_page:2}})}));
});
