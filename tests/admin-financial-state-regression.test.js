import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminOrderFinancialState,adminOrderPaymentLabel,orderFilterPredicate,pendingRefund,failedRefund,ADMIN_ORDER_FINANCIAL_STATE_SQL} from '../lib/admin-order-filters.mjs';

test('completed refund cannot be displayed as pending or failed even with stale supplier flags',()=>{
 const order={status:'canceled',payment_status:'refunded',group_refund_pending:true,group_refund_failed:true};
 assert.equal(adminOrderFinancialState(order),'refunded');
 assert.equal(adminOrderPaymentLabel(order,x=>x),'Estornado');
 assert.equal(pendingRefund(order),false);
 assert.equal(failedRefund(order),false);
});
test('partial refund is not erased by stale supplier flags',()=>{
 assert.equal(adminOrderFinancialState({status:'canceled',payment_status:'partial_refund',group_refund_pending:true,group_refund_failed:true}),'partial_refund');
});
test('legacy refunded operational status without financial evidence requires review',()=>{
 assert.equal(adminOrderFinancialState({status:'refunded',payment_status:'approved'}),'refund_review');
});
test('pending, failed and paid remain independent',()=>{
 const cases=[
  [{status:'cancel_requested',payment_status:'approved'},'approved'],
  [{status:'canceled',payment_status:'approved'},'refund_pending'],
  [{status:'canceled',payment_status:'approved',group_refund_failed:true},'refund_failed'],
  [{status:'canceled',payment_status:'rejected'},'rejected'],
  [{status:'cancel_requested',payment_status:'approved',group_refund_pending:true},'refund_pending'],
  [{status:'awaiting_payment',payment_status:'pending'},'pending']
 ];
 for(const [order,expected] of cases)assert.equal(adminOrderFinancialState(order),expected);
});
test('server projection drives UI and financial filters are mutually exclusive',()=>{
 assert.equal(adminOrderFinancialState({financial_state:'refunded',status:'canceled',payment_status:'refunded',group_refund_pending:true}),'refunded');
 for(const state of ['approved','refund_pending','refunded','partial_refund','refund_failed','refund_review'])assert.equal(orderFilterPredicate(state),"financial.financial_state='"+state+"'");
 assert.equal(orderFilterPredicate("refunded' OR TRUE"),null);
 assert.ok(ADMIN_ORDER_FINANCIAL_STATE_SQL.indexOf("WHEN o.payment_status='refunded'")<ADMIN_ORDER_FINANCIAL_STATE_SQL.indexOf("refund_flags.group_refund_pending"));
 const route=readFileSync('app/api/admin/[resource]/route.js','utf8');
 assert.ok(route.includes('const flags=ADMIN_ORDER_STATE_JOINS'));
 assert.ok(route.includes('financial.financial_state FROM orders o'));
 assert.ok(route.includes('refund_flags.*,financial.financial_state FROM orders o JOIN users u ON o.customer_id=u.id ${ADMIN_ORDER_STATE_JOINS}'));
});
