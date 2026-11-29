import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createReviewGate} from '../lib/review-gate.mjs';
test('different reviews can be started without waiting; same listing is blocked',()=>{
 const gate=createReviewGate();assert.equal(gate.begin('a',1),true);assert.equal(gate.begin('b',1),true);assert.equal(gate.begin('a',2),false);
 gate.markSuccess('b',1);assert.equal(gate.finish('b'),false);assert.equal(gate.blocked('b',1),true);
 assert.equal(gate.finish('a'),true);assert.equal(gate.blocked('a',1),false);assert.equal(gate.begin('a',1),true);
});
test('completed revision cannot be submitted again before refresh; newer revision can',()=>{
 const gate=createReviewGate();gate.begin('a',1);gate.markSuccess('a',1);gate.finish('a');assert.equal(gate.begin('a',1),false);
 gate.reconcile([{id:'a',revision:2,status:'pending'}]);assert.equal(gate.begin('a',2),true);
});
test('failed refresh or stale pending snapshot cannot re-enable completed review',()=>{
 const gate=createReviewGate();gate.begin('a',1);gate.markSuccess('a',1);gate.finish('a');
 gate.reconcile([{id:'a',revision:1,status:'pending'}]);assert.equal(gate.begin('a',1),false);
});
test('pending cards stay mounted during refresh and submit independently',()=>{
 const s=readFileSync('components/PendingProducts.jsx','utf8');
 assert.match(s,/loading&&!data\?/);assert.match(s,/reviews.current.begin\(s.id,s.revision\)/);
 assert.match(s,/reviews.current.finish\(s.id\)&&mounted.current/);
 assert.match(s,/disabled=\{busy\|\|reviews.current.blocked\(s.id,s.revision\)\}/);
});
test('chat scroll is confined to chat log; storefront avoids rebuilding identical card HTML',()=>{
 for(const f of ['components/SupportInbox.jsx','components/RequestConversations.jsx','components/SupportWidget.jsx']){
 const s=readFileSync(f,'utf8');assert.doesNotMatch(s,/scrollIntoView/);assert.match(s,/log.current.scrollTop=log.current.scrollHeight/);
 }
 const s=readFileSync('public/vellor-approved.js','utf8');assert.match(s,/grid.dataset.renderedMarkup!==markup/);assert.doesNotMatch(s,/setupFeatured|layoutFeatured|slideProducts/);assert.match(s,/focus\(\{preventScroll:true\}\)/);
});
test('order refresh preserves same-view content without displaying another filter',()=>{
 const s=readFileSync('app/admin/page.jsx','utf8');assert.match(s,/sameOrderView=source._viewFilter===orderFilter&&source._viewPage===orderPage/);
 assert.match(s,/ordersLoading&&!sameOrderView\?/);
});

test('admin ignores stale tab and order detail responses',()=>{
 const s=readFileSync('app/admin/page.jsx','utf8');
 assert.match(s,/loads.current.get\(name\)===request/);
 assert.match(s,/if\(!current\(\)\)return;setData/);
 assert.match(s,/if\(current\(\)&&tabRef.current===name\)note/);
 assert.match(s,/request!==detailRequest.current\|\|tabRef.current!=='orders'/);
 assert.match(s,/tabRef.current=name;detailRequest.current\+\+;setTab/);
});
