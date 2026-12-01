import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {syncApprovedYouDraw} from '../lib/youdraw-approved-sync.mjs';

function fixture(){
 let cost=4400;const notices=[],updates=[];
 const db={async query(sql,args){
  if(sql.startsWith('SELECT r.external_variant_id'))return {rows:[{external_variant_id:'ref',external_sku:'SKU',variant_id:'variant',price_cents:6000,label:'Preto',sizes:['M'],supplier_cost_cents:cost,primary_image_url:null}]};
  if(sql.startsWith('UPDATE product_variants SET supplier_available=$1,supplier_cost_cents')){
   updates.push(sql);const next=args[1];const changed=next!==null&&next!==cost;if(changed)cost=next;return {rowCount:changed?1:0};
  }
  if(sql.startsWith('INSERT INTO notifications')){notices.push(JSON.parse(args[0]));return {rowCount:1};}
  if(sql.startsWith('UPDATE supplier_submissions'))return {rowCount:0};
  if(sql.startsWith('UPDATE product_variants SET supplier_available=false')||sql.startsWith('UPDATE products SET'))return {rowCount:0};
  throw Error('Unexpected query: '+sql);
 }};
 const sub={product_id:'product',id:'submission',status:'approved'};
 const run=(newCost,sku='SKU')=>syncApprovedYouDraw(db,sub,{id:'external',name:'Camiseta',description:'',source:{status:'Ativo',media:{status:'pending'}},variants:[{provider_variant_id:'ref',sku,cost_cents:newCost,provider_images:[]}]});
 return {run,notices,updates};
}
test('supplier cost increase emits one grouped notice, preserves sale price and does not duplicate on resync',async()=>{
 const f=fixture();assert.equal(await f.run(5000),true);await f.run(5000);
 assert.equal(f.notices.length,1);
 assert.deepEqual(f.notices[0],{provider:'YouDraw',product_id:'product',product_name:'Camiseta',variants:[{variant_id:'variant',sku:'SKU',label:'Preto',sizes:['M'],old_cost_cents:4400,new_cost_cents:5000,price_cents:6000}]});
 assert.ok(f.updates.every(sql=>!sql.includes('price_cents=')));
});
test('decrease, unknown cost and changed supplier SKU do not produce increase notifications',async()=>{
 const f=fixture();await f.run(4000);await f.run(null);await f.run(5500,'CHANGED');assert.equal(f.notices.length,0);
});
test('cost notices use existing admin screen and both admin-only read and acknowledgement guards',()=>{
 const api=readFileSync('app/api/admin/[resource]/route.js','utf8'),ui=readFileSync('app/admin/page.jsx','utf8');
 assert.ok(api.includes("WHERE ($1::boolean OR kind<>'supplier_cost_increased')"));
 assert.ok(api.includes("WHERE id=$1 AND ($2::boolean OR kind<>'supplier_cost_increased')"));
 assert.ok(ui.includes("n.kind==='supplier_cost_increased'"));
 assert.ok(ui.includes('money(v.old_cost_cents)'));assert.ok(ui.includes('money(v.new_cost_cents)'));assert.ok(ui.includes('money(v.price_cents)'));
});
