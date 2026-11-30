import test from 'node:test';import assert from 'node:assert/strict';import {refundReceiptState,receiptAmount} from '../lib/admin-refund-receipt.mjs';
const order={status:'cancel_requested',payment_status:'approved',total_cents:5990};
const pix={payment_method:'pix',group_count:1,canceled_count:0,total_cents:5990};
test('Pix receipt visible during cancellation request but not confirmable',()=>{const r=refundReceiptState(order,pix);assert.equal(r.visible,true);assert.equal(r.canConfirm,false);});
test('canceled paid Pix enables confirmation',()=>{const r=refundReceiptState({...order,status:'canceled'},pix);assert.equal(r.visible,true);assert.equal(r.canConfirm,true);assert.equal(r.expected,5990);});
test('refunded, unpaid or ordinary paid orders cannot register a refund',()=>{for(const o of [{...order,status:'canceled',payment_status:'refunded'},{...order,status:'canceled',payment_status:'pending'},{...order,status:'paid'}])assert.equal(refundReceiptState(o,pix).visible,false);});
test('card confirmation remains blocked until all groups are canceled',()=>{const o={...order,status:'canceled'};const i={...pix,payment_method:'credit_card',group_count:2,canceled_count:1,total_cents:11980};assert.equal(refundReceiptState(o,i).canConfirm,false);assert.equal(refundReceiptState(o,{...i,canceled_count:2}).canConfirm,true);assert.equal(refundReceiptState(o,i).expected,11980);});
test('no original provider prevents confirmation',()=>{assert.equal(refundReceiptState({...order,status:'canceled'},null).canConfirm,false);});
test('validates exact currency amount',()=>{assert.equal(receiptAmount('59,90'),5990);assert.equal(receiptAmount('59.9'),5990);for(const v of ['','-1','0','1.001','NaN','1e3'])assert.equal(receiptAmount(v),null);});
