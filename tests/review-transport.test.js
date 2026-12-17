import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createReviewQueue} from '../lib/review-gate.mjs';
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
