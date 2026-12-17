import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createReviewQueue} from '../lib/review-gate.mjs';
import {needsYouDrawDetail} from '../lib/youdraw-catalog-sync.mjs';
test('queued reviews do not start concurrent transactions or stop after an individual failure',async()=>{
 const enqueue=createReviewQueue(),events=[];
 let release;const first=enqueue(async()=>{events.push('a');await new Promise(r=>release=r);throw Error('network');});
 const second=enqueue(async()=>{events.push('b');return 'approved';});
 await Promise.resolve();assert.deepEqual(events,['a']);release();await assert.rejects(first,/network/);assert.equal(await second,'approved');assert.deepEqual(events,['a','b']);
});
test('ambiguous review responses use an authenticated audit lookup without resending the mutation',()=>{
 const client=readFileSync('components/PendingProducts.jsx','utf8'),api=readFileSync('app/api/suppliers/[action]/route.js','utf8');
 assert.equal((client.match(/call\('POST','suppliers\/admin-review'/g)||[]).length,1);
 assert.match(client,/suppliers\/admin-review-status/);assert.match(api,/actor_id=\$1 AND action='supplier.review'/);assert.match(api,/after_data->>'revision'=\$3/);
});
test('catalog synchronization yields to other transactions and never marks missing variants after a partial run',()=>{
 const s=readFileSync('lib/youdraw-catalog-sync.mjs','utf8');
 assert.match(s,/pg_try_advisory_xact_lock\(8033340\)/);
 assert.match(s,/if\(!lock.acquired\)\{await db.query\('ROLLBACK'\);inTx=false;failed\+\+;continue;\}/);
 assert.match(s,/if\(!failed&&!deferred\)\{await db.query\('BEGIN'\)/);
 assert.match(s,/if\(!incremental\)await db.query\("UPDATE product_variants/);
 assert.match(s,/idle_in_transaction_session_timeout/);
 assert.match(s,/claim_until=clock_timestamp\(\)\+interval '2 minutes'/);
 for(const path of ['app/api/admin/youdraw/sync/route.js','app/api/cron/youdraw-catalog/route.js'])assert.match(readFileSync(path,'utf8'),/maxDuration=300/);
});

test('YouDraw incremental refresh compares supplier version and never masks relevant changes',()=>{
 const item={id:'source-1',updated_at:'2026-12-17T10:00:00Z',status:'Ativo',media:{status:'ready',error_code:null,updated_at:'2026-12-17T09:00:00Z'},production_cost:{currency:'BRL',min_amount_cents:3500,max_amount_cents:3500}};
 const old={source_updated:'2026-12-17T10:00:00+00:00',fetched_at:'2026-12-17T10:05:00Z',status:'Ativo',media:{...item.media},cost:{...item.production_cost},archived:false,unavailable:false};
 assert.equal(needsYouDrawDetail(item,old),false);
 assert.equal(needsYouDrawDetail(item,null),true);
 assert.equal(needsYouDrawDetail(item,old,{full:true}),true);
 assert.equal(needsYouDrawDetail({...item,updated_at:'2026-12-17T10:15:00Z'},old),true);
 assert.equal(needsYouDrawDetail({...item,media:{...item.media,updated_at:'2026-12-17T10:01:00Z'}},old),true);
 assert.equal(needsYouDrawDetail({...item,production_cost:{...item.production_cost,max_amount_cents:3600}},old),true);
 assert.equal(needsYouDrawDetail(item,{...old,unavailable:true}),true);
 assert.equal(needsYouDrawDetail(item,{...old,archived:true},{force:true}),true);
 assert.equal(needsYouDrawDetail(item,{...old,archived:true},{force:false}),false);
 assert.equal(needsYouDrawDetail(item,{...old,source_updated:null}),false);
 assert.equal(needsYouDrawDetail(item,{...old,source_updated:null,fetched_at:'2026-12-17T09:00:00Z'}),true);
 assert.equal(needsYouDrawDetail({...item,updated_at:'bad'},old),true);
});
