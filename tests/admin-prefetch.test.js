import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminReads,adminPrefetchPath} from '../lib/admin-prefetch.mjs';
test('concurrent requests share a single fetch and normal reads remain fresh',async()=>{
 let calls=0;const r=createAdminReads(async()=>++calls);
 assert.deepEqual(await Promise.all([r.read('p'),r.read('p')]),[1,1]);
 assert.equal(await r.read('p'),2);
});
test('prefetch is consumed once and expires within its bounded TTL',async()=>{
 let calls=0,now=0;const r=createAdminReads(async()=>++calls,{clock:()=>now,ttl:5000});
 assert.equal(await r.prefetch('p'),1);assert.equal(await r.read('p'),1);assert.equal(await r.read('p'),2);
 await r.prefetch('p');now=5001;assert.equal(await r.read('p'),4);
});
test('mutation invalidation rejects obsolete in-flight responses and clears warm data',async()=>{
 let resolve;const r=createAdminReads(()=>new Promise(r=>{resolve=r}));
 const old=r.prefetch('p');await Promise.resolve();r.clear();resolve('old');
 await assert.rejects(old,/substituída/);
 const current=r.read('p');await Promise.resolve();resolve('new');assert.equal(await current,'new');
});
test('failed prefetch does not cache errors or broaden allowed endpoints',async()=>{
 let calls=0;const r=createAdminReads(async()=>{if(++calls===1)throw Error('failed');return calls;});
 await assert.rejects(r.prefetch('p'),/failed/);assert.equal(await r.read('p'),2);
 assert.equal(adminPrefetchPath('settings'),null);assert.equal(adminPrefetchPath('products'),'admin/products?view=summary');
});
