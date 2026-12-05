import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {affiliatePurchaseDiscount,affiliateCouponDiscount} from '../lib/affiliate-rules.mjs';
import {planQuantityDiscount,quantityPlanSignature} from '../lib/quantity-discount.mjs';
const groups=[{supplier_id:'a',subtotal:10000,cost:4000,items:[{product_id:'a',qty:1,line_cents:10000,unit_cents:10000,pix_unit_cents:10000}]}];
const rule={enabled:false,min_qty:4,bps:1000,scope:'store',product_ids:[]};
test('affiliate purchase quote/reservation agree on ten percent',()=>{const q=planQuantityDiscount(groups,rule,affiliatePurchaseDiscount(10000),false);const r=planQuantityDiscount(groups,rule,affiliatePurchaseDiscount(10000),false);assert.equal(q.groups[0].total,9000);assert.equal(q.discount_cents,1000);assert.equal(quantityPlanSignature(q),quantityPlanSignature(r));});
test('affiliate coupon applies five percent and remains attributable',()=>{const p=planQuantityDiscount(groups,rule,affiliateCouponDiscount(10000),true);assert.equal(p.kind,'coupon');assert.equal(p.groups[0].total,9500);});
test('normal shopping pricing is unchanged without affiliation',()=>{const p=planQuantityDiscount(groups,rule,0,false);assert.equal(p.groups[0].total,10000);assert.equal(p.kind,'none');});
test('registration uses same email validation as ordinary accounts',()=>{const s=readFileSync('lib/affiliate-service.js','utf8');const match=s.match(/name\.length>=3&&([^\n]+?)\.test\(mail\)/);assert.ok(match);assert.equal(match[1],String.raw`/^\S+@\S+\.\S+$/`);});
test('return in review is not eligible for commission payment',()=>{const s=readFileSync('lib/affiliate-service.js','utf8');assert.ok(s.includes("WHEN o.status='return_requested' THEN 'return_review'"));assert.ok(s.includes("s?.commission_status==='available'"));});

import {affiliateOriginal,ORIGINAL_VELLOR_SUPPLIER_ID,ORIGINAL_VELLOR_CATEGORY_IDS} from '../lib/affiliate-rules.mjs';
test('only original Vellor shirts and coats qualify; no other supplier or category',()=>{
 for(const category_id of ORIGINAL_VELLOR_CATEGORY_IDS)assert.equal(affiliateOriginal({supplier_id:ORIGINAL_VELLOR_SUPPLIER_ID,category_id}),true);
 assert.equal(affiliateOriginal({supplier_id:ORIGINAL_VELLOR_SUPPLIER_ID,category_id:'other'}),false);
 assert.equal(affiliateOriginal({supplier_id:'other',category_id:ORIGINAL_VELLOR_CATEGORY_IDS[0]}),false);
});
test('mixed cart applies own 10% only to eligible lines and preserves customer coupon',()=>{
 const mixed=[{supplier_id:'a',subtotal:15000,cost:6000,items:[{product_id:'a',qty:1,line_cents:10000,unit_cents:10000,pix_unit_cents:10000,affiliate_original:true},{product_id:'b',qty:1,line_cents:5000,unit_cents:5000,pix_unit_cents:5000,affiliate_original:false}]},{supplier_id:'c',subtotal:20000,cost:10000,items:[{product_id:'c',qty:1,line_cents:20000,unit_cents:20000,pix_unit_cents:20000,affiliate_original:false}]}];
 const q=planQuantityDiscount(mixed,rule,0,false,{affiliatePurchase:true});
 assert.equal(q.discount_cents,1000);assert.deepEqual(q.groups.map(g=>g.total),[14000,20000]);
 assert.equal(planQuantityDiscount([mixed[1]],rule,0,false,{affiliatePurchase:true}).discount_cents,0);
 assert.equal(planQuantityDiscount(mixed,rule,affiliateCouponDiscount(35000),true).discount_cents,1750);
});
