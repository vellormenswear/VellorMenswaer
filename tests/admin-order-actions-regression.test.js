import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminOrderActions} from '../lib/admin-order-actions.mjs';
import {adminOrderFinancialState,orderFilterPredicate} from '../lib/admin-order-filters.mjs';
import {payoutDisplayLabel} from '../lib/admin-order-display.mjs';
const order={id:'order',status:'cancel_requested',payment_status:'approved',total_cents:7337};
const info={payment_method:'pix',batch_status:'approved',total_cents:7337,group_count:1,canceled_count:0};
const group={fulfillment_status:'awaiting_payout',payment_status:'approved'};
const payment={provider:'infinitepay',status:'approved',amount_cents:7337};
const allowed=(o=order,i=info,g=[group],p=[payment])=>adminOrderActions(o,i,g,p);
test('Pix requested order allows local cancellation and registration of a verified receipt',()=>{
 const a=allowed();assert.equal(a.cancel,true);assert.equal(a.refund,true);assert.equal(a.refund_amount_cents,7337);
});
test('canceled paid order allows receipt but not second cancellation',()=>{
 const a=allowed({...order,status:'canceled'},info,[{...group,fulfillment_status:'canceled',payment_status:'refund_pending'}]);assert.equal(a.cancel,false);assert.equal(a.refund,true);
});
test('completed or inconsistent refund never exposes a new financial operation',()=>{
 for(const o of [{...order,status:'canceled',payment_status:'refunded'},{...order,financial_state:'refund_review'},{...order,payment_status:'partial_refund'}]){
  const a=allowed(o);assert.equal(a.cancel,false);assert.equal(a.refund,false);
 }
 assert.equal(adminOrderFinancialState({...order,payment_refund_recorded:true}),'refund_review');
 assert.equal(adminOrderFinancialState({...order,group_refunded:true}),'refund_review');
 assert.equal(allowed(order,info,[group],[{...payment,status:'refunded'}]).refund,false);
});
test('shipped orders, pending payments and unverified payment evidence cannot be processed by cancel/refund actions',()=>{
 assert.equal(allowed(order,info,[{...group,posted_at:'2026-11-30'}]).cancel,false);
 assert.equal(allowed({...order,payment_status:'pending'}).cancel,false);
 assert.equal(allowed(order,info,[group],[]).refund,false);
 assert.equal(allowed(order,{...info,batch_status:'refunded'}).refund,false);
});
test('card requires all associated orders canceled and uses the server batch amount',()=>{
 const canceled={...order,status:'canceled'},g=[{...group,fulfillment_status:'canceled',payment_status:'refund_pending'}];
 const card={...info,payment_method:'credit_card',total_cents:15000,group_count:2,canceled_count:1};
 assert.equal(allowed(canceled,card,g).refund,false);
 const a=allowed(canceled,{...card,canceled_count:2},g);assert.equal(a.refund,true);assert.equal(a.refund_amount_cents,15000);
});
test('closed payout retains history but is never presented as payable',()=>{
 assert.equal(payoutDisplayLabel({fulfillment_status:'canceled',integration_provider:'youdraw'}),'Bloqueado');
 assert.equal(payoutDisplayLabel({fulfillment_status:'canceled',integration_provider:'youdraw',provider_payment_status:'paid'}),'Efetuado · conciliar recuperação');
});
test('unsigned webhook records only review and matched reference notice has separate filter',()=>{
 const route=readFileSync('app/api/webhooks/infinitepay/route.js','utf8');
 const branch=route.slice(route.indexOf("if(['refunded','canceled','payment_failed']"),route.indexOf("if(batch.status==='refunded')"));
 assert.match(branch,/requires_review/);assert.doesNotMatch(branch,/UPDATE orders|UPDATE payments|confirmAdminRefund/);
 assert.ok(route.includes("ignored:'reference_mismatch'"));
 assert.equal(orderFilterPredicate('refund_notice'),'refund_notices.refund_notice_pending');
});
test('manual receipt uses stable checkout lock and prior refund guard',()=>{
 const source=readFileSync('lib/admin-order-cancel.js','utf8');
 assert.match(source,/FOR UPDATE/);assert.match(source,/refunded:true,duplicate:true/);assert.match(source,/priorRefund/);
 assert.match(source,/refund_reference:reference/);assert.match(source,/await runYouDrawCancellations/);
});
