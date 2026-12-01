import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {syncApprovedYouDraw,priceAfterYouDrawCostIncrease} from '../lib/youdraw-approved-sync.mjs';

function fixture(){
 let cost=4400,price=6000;const notices=[],updates=[];
 const db={async query(sql,args){
  if(sql.startsWith('SELECT r.external_variant_id'))return {rows:[{external_variant_id:'ref',external_sku:'SKU',variant_id:'variant',price_cents:price,label:'Preto',sizes:['M'],supplier_cost_cents:cost,primary_image_url:null}]};
  if(sql.startsWith('UPDATE product_variants SET supplier_available=$1,supplier_cost_cents')){
   updates.push(sql);const next=args[1],nextPrice=args[4];const changed=(next!==null&&next!==cost)||nextPrice!==price;if(next!==null)cost=next;price=nextPrice;return {rowCount:changed?1:0};
  }
  if(sql.startsWith('INSERT INTO notifications')){notices.push(JSON.parse(args[0]));return {rowCount:1};}
  if(sql.startsWith('UPDATE supplier_submissions'))return {rowCount:0};
  if(sql.startsWith('UPDATE product_variants SET supplier_available=false')||sql.startsWith('UPDATE products SET'))return {rowCount:0};
  throw Error('Unexpected query: '+sql);
 }};
 const sub={product_id:'product',id:'submission',status:'approved'};
 const run=(newCost,sku='SKU')=>syncApprovedYouDraw(db,sub,{id:'external',name:'Camiseta',description:'',source:{status:'Ativo',media:{status:'pending'}},variants:[{provider_variant_id:'ref',sku,cost_cents:newCost,provider_images:[]}]});
 return {run,notices,updates,getPrice:()=>price};
}
test('supplier cost increase reprices to ,90 preserving margin and emits one notice across retries',async()=>{
 const f=fixture();assert.equal(await f.run(5000),true);await f.run(5000);
 assert.equal(f.notices.length,1);
 assert.deepEqual(f.notices[0],{provider:'YouDraw',product_id:'product',product_name:'Camiseta',variants:[{variant_id:'variant',sku:'SKU',label:'Preto',sizes:['M'],old_cost_cents:4400,new_cost_cents:5000,old_price_cents:6000,new_price_cents:6890,price_cents:6890}]});
 assert.equal(f.getPrice(),6890);assert.ok(f.updates.every(sql=>sql.includes('price_cents=$5')));
});
test('decrease, unknown cost and changed supplier SKU do not produce increase notifications',async()=>{
 const f=fixture();await f.run(4000);await f.run(null);await f.run(5500,'CHANGED');assert.equal(f.notices.length,0);assert.equal(f.getPrice(),6000);
});
test('cost notices use existing admin screen and both admin-only read and acknowledgement guards',()=>{
 const api=readFileSync('app/api/admin/[resource]/route.js','utf8'),ui=readFileSync('app/admin/page.jsx','utf8');
 assert.ok(api.includes("WHERE ($1::boolean OR kind<>'supplier_cost_increased')"));
 assert.ok(api.includes("WHERE id=$1 AND ($2::boolean OR kind<>'supplier_cost_increased')"));
 assert.ok(ui.includes("n.kind==='supplier_cost_increased'"));
 assert.ok(ui.includes('money(v.old_cost_cents)'));assert.ok(ui.includes('money(v.new_cost_cents)'));assert.ok(ui.includes('money(v.old_price_cents)'));assert.ok(ui.includes('money(v.new_price_cents)'));
});

test('round upward to any real value ending in ,90 without losing gross margin',()=>{
 for(const [price,cost,next,expected] of [[6000,4400,5000,6890],[10000,4000,4500,11290],[100,100,190,190],[100,100,191,290],[6190,1000,1001,6290],[6000,4400,4400,6000],[6000,4400,4000,6000],[6000,null,5000,6000]]){
  const result=priceAfterYouDrawCostIncrease(price,cost,next);assert.equal(result,expected);if(cost>0&&next>cost){assert.equal(result%100,90);assert.ok(BigInt(result)*BigInt(cost)>=BigInt(price)*BigInt(next));assert.ok(BigInt(result-100)*BigInt(cost)<BigInt(price)*BigInt(next));}
 }
 assert.throws(()=>priceAfterYouDrawCostIncrease(100000000,1,2),/limit/);
});
