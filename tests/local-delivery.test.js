import test from 'node:test';import assert from 'node:assert/strict';
import {isIslandDelivery,LOCAL_DELIVERY_ID,isVerifiedIslandPostal,localDeliveryTerms,isLocalDelivery} from '../lib/local-delivery.mjs';
import {quoteSneckers,SNECKERS_SUPPLIER_ID} from '../lib/superfrete-checkout.mjs';
const address={cep:'21920-000',city:'Rio de Janeiro',state:'RJ',neighborhood:'Tauá'};
const postal={cep:'21920-000',localidade:'Rio de Janeiro',uf:'RJ',bairro:'Tauá'};
const lookup=async()=>new Response(JSON.stringify(postal));const group={supplier_id:SNECKERS_SUPPLIER_ID,items:[{product_id:'shirt',qty:1}]};
test('verified Ilha address grants free local quote, exact total range, never calls SuperFrete',async()=>{
 const args={localLookup:lookup,client:{quote:()=>assert.fail('carrier called')},query:()=>assert.fail('acquisition lookup called')};
 const q=await quoteSneckers([group],address,args);assert.deepEqual(q.options,[{service_id:LOCAL_DELIVERY_ID,service_name:'Entrega própria VellorWear',shipping_cents:0,delivery_days_min:2,delivery_days_max:4}]);assert.equal(q.freight,null);
 const chosen=await quoteSneckers([group],address,{...args,service:LOCAL_DELIVERY_ID});assert.equal(chosen.selected,LOCAL_DELIVERY_ID);assert.equal(chosen.freight.customer_shipping_cents,0);assert.equal(chosen.freight.supplier_shipping_cents,0);assert.equal(isLocalDelivery(chosen.freight.superfrete),true);assert.deepEqual(chosen.freight.superfrete.terms,localDeliveryTerms(group.items));
 const other=await quoteSneckers([{...group,supplier_id:'other'}],address,args);assert.equal(other,null);
 const yd=await quoteSneckers([{...group,integration_provider:'youdraw'}],address,args);assert.equal(yd,null);
});
test('postal prefix alone or falsified neighborhood cannot activate local delivery',async()=>{
 assert.equal(await isIslandDelivery({...address,city:'Niterói'},{lookup:()=>assert.fail()}),false);
 assert.equal(await isIslandDelivery({...address,cep:'20020050'},{lookup:()=>assert.fail()}),false);
 assert.equal(await isIslandDelivery(address,{lookup:async()=>new Response(JSON.stringify({...postal,bairro:'Cidade Universitária'}))}),false);
 assert.equal(await isIslandDelivery({...address,neighborhood:'Centro'},{lookup}),false);
 assert.equal(await isIslandDelivery(address,{lookup:async()=>{throw Error('offline')}}),false);
 assert.equal(isVerifiedIslandPostal('21920000',{...postal,cep:'21930-000'}),false);
});
test('local choice is never honored outside verified region; existing carriers remain available',async()=>{
 const q=await quoteSneckers([group],{cep:'20020050',city:'Rio de Janeiro',state:'RJ',neighborhood:'Centro'},{service:LOCAL_DELIVERY_ID,query:async()=>({rows:[{value:{shirt:{min:2,max:2,handling:0}}}]}),client:{quote:async()=>[{service_id:2,service_name:'SEDEX',shipping_cents:1000,delivery_days:1,packages:[{}]}]}});
 assert.equal(q.selected,null);assert.equal(q.freight,null);assert.equal(q.options[0].service_id,2);
});