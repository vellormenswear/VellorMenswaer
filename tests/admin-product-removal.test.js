import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const route=readFileSync('app/api/admin/[resource]/route.js','utf8');
const ui=readFileSync('app/admin/page.jsx','utf8');
const block=route.split("if(resource==='product-delete'){")[1].split("if(resource==='product-listing')")[0];
const transactionCode=block.slice(block.indexOf('const result=await transaction'),block.indexOf('return ok(result);')+'return ok(result);'.length);
const execute=new Function('transaction','ensure','x','u','ok','return (async()=>{'+transactionCode+'})()');
const id='11111111-1111-4111-8111-111111111111';
const archived={id,name:'Camiseta',active:false,hidden:true,launch_archived_at:null,supplier_listing_status:'approved'};
function fixture({product=archived,used=true,fk=false,permanent=true}={}){
 const calls=[];
 const client={async query(sql,args){calls.push({sql,args});
  if(sql.startsWith('SELECT id,name,active'))return {rows:[product]};
  if(sql.startsWith('SELECT id FROM product_variants'))return {rows:[{id:'variant-a'},{id:'variant-b'}]};
  if(sql.startsWith('SELECT EXISTS'))return {rows:[{used}]};
  if(fk&&sql.startsWith('DELETE FROM products'))throw Object.assign(new Error('foreign key'),{code:'23503'});
  return {rows:[],rowCount:1};
 }};
 const run=()=>execute(fn=>fn(client),(ok,msg,status)=>{if(!ok)throw Object.assign(new Error(msg),{status})},{id,permanent},{id:'admin'},v=>v);
 return {calls,run};
}
test('archived product with references is removed once, all variants disabled, supplier submission closed, and history kept',async()=>{
 const f=fixture();
 assert.deepEqual(await f.run(),{deleted:true,archived:false,history_preserved:true});
 assert.equal(f.calls.filter(c=>c.sql.startsWith('UPDATE product_variants')).length,1);
 assert.ok(f.calls.some(c=>c.sql.includes("supplier_listing_status='deleted'")&&c.args[0]===id));
 assert.ok(f.calls.some(c=>c.sql.includes("UPDATE supplier_submissions SET status='deleted'")));
 assert.ok(f.calls.some(c=>c.args?.includes('product.delete_archived')));
 assert.ok(!f.calls.some(c=>c.sql.startsWith('DELETE FROM')));
});
test('normal removal archives referenced products without permanently closing their submissions',async()=>{
 const f=fixture({permanent:false});
 assert.deepEqual(await f.run(),{deleted:false,archived:true,history_preserved:true});
 assert.ok(!f.calls.some(c=>c.sql.startsWith('UPDATE supplier_submissions')));
});
test('archived product without references is deleted in a single statement',async()=>{
 const f=fixture({used:false});
 assert.deepEqual(await f.run(),{deleted:true,archived:false,history_preserved:false});
 assert.equal(f.calls.filter(c=>c.sql.startsWith('DELETE FROM products')).length,1);
});
test('foreign key fallback preserves history and still removes the listing',async()=>{
 const f=fixture({used:false,fk:true});
 assert.deepEqual(await f.run(),{deleted:true,archived:false,history_preserved:true});
 assert.ok(f.calls.some(c=>c.sql.startsWith('ROLLBACK TO SAVEPOINT')));
 assert.ok(f.calls.some(c=>c.sql.includes("supplier_listing_status='deleted'")));
});
test('stale request cannot permanently remove an active product',async()=>{
 const f=fixture({product:{...archived,active:true,hidden:false}});
 await assert.rejects(f.run(),e=>e.status===409);
 assert.ok(!f.calls.some(c=>c.sql.startsWith('UPDATE')||c.sql.startsWith('DELETE')));
});
test('repeating a completed removal is idempotent',async()=>{
 const f=fixture({product:{...archived,launch_archived_at:'2026-12-07',supplier_listing_status:'deleted'}});
 assert.deepEqual(await f.run(),{deleted:true,archived:false,history_preserved:true});
 assert.ok(!f.calls.some(c=>c.sql.startsWith('UPDATE')||c.sql.startsWith('DELETE')));
});
test('admin list excludes permanent tombstones and Archived sends explicit deletion intent',()=>{
 assert.ok(route.includes("AND NOT (p.launch_archived_at IS NOT NULL AND p.supplier_listing_status IS NOT DISTINCT FROM"));
 assert.ok(ui.includes("const permanent=productView==='archived'"));
 assert.ok(ui.includes("post('product-delete',{id:p.id,permanent},'products')"));
});
