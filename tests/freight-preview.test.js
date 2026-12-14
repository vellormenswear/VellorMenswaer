import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const route=readFileSync(new URL('../app/api/checkout/[action]/route.js',import.meta.url),'utf8');
const start=route.indexOf("  if(action==='freight-preview'){"),end=route.indexOf("  if(action!=='quote')",start);
const fragment=route.slice(start,end);
async function preview(bodyData,quote){
 const context={action:'freight-preview',req:{},body:async()=>bodyData,limitRequest:async()=>{},ensure:(valid,msg)=>{if(!valid)throw Error(msg)},getUser:async()=>null,quoteCart:async(items,coupon,opts)=>{assert.equal(opts.address.cep,'22041001');assert.equal(opts.includeInternal,true);return quote},ok:data=>data};
 return vm.runInNewContext('(async()=>{'+fragment+'})()',context);
}
test('public CEP preview validates CEP before requesting a quote',async()=>{
 await assert.rejects(preview({cep:'123'},{}),/CEP válido/);
});
test('freight preview combines existing free and paid shipping options with other suppliers, never returns internal details',async()=>{
 const result=await preview({cep:'22041-001',items:[]},{shipping_options:{options:[{service_name:'A',shipping_cents:0,delivery_days_min:2,delivery_days_max:4},{service_name:'B',shipping_cents:1090,delivery_days_min:1,delivery_days_max:2}]},_shipping_by_supplier:{a:{superfrete:{}},b:{customer_shipping_cents:0,delivery_days:5,supplier_shipping_cents:999}}});
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{options:[{service_name:'A',shipping_cents:0,delivery_days_min:5,delivery_days_max:5},{service_name:'B',shipping_cents:1090,delivery_days_min:5,delivery_days_max:5}]});
});
test('freight preview preserves paid non-SuperFrete quotation and does not invent dates',async()=>{
 const result=await preview({cep:'22041001',items:[]},{shipping_cents:550,requires_shipping_quote:true,delivery_days:null});
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{options:[{service_name:'Entrega',shipping_cents:550,delivery_days_min:null,delivery_days_max:null}]});
});
const source=readFileSync(new URL('../public/vellor-approved.js',import.meta.url),'utf8');
test('product and cart expose a dedicated CEP preview, separate from checkout',()=>{
 assert.ok(source.includes("freightPreviewMarkup('product')"));
 assert.ok(source.includes("freightPreviewMarkup('cart')"));
 assert.ok(source.includes("fetch('/api/checkout/freight-preview'"));
 assert.ok(source.includes("fetch('/api/checkout/quote'"));
 assert.ok(source.includes("freightRequests.get(root)!==controller"));
});
