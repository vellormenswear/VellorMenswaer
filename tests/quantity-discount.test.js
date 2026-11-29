import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_QUANTITY_RULE,parseQuantityRule,planQuantityDiscount,quantityPlanSignature,couponUsedForPayment} from '../lib/quantity-discount.mjs';
import {pixPlan} from '../lib/campaign-pricing.mjs';
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const rule={...DEFAULT_QUANTITY_RULE,enabled:true,product_ids:[id]};
const item=(product_id,qty,pix=7500)=>({product_id,qty,unit_cents:7500,pix_unit_cents:pix,line_cents:qty*7500});
const group=(supplier_id,items)=>({supplier_id,items,subtotal:items.reduce((n,i)=>n+i.line_cents,0),cost:items.reduce((n,i)=>n+4563*i.qty,0)});
test('four participating pieces, all colors and sizes; other products excluded',()=>{
 const three=group('a',[item(id,3),item(other,3)]);
 assert.equal(planQuantityDiscount([three],rule).discount_cents,0);
 const four=group('a',[item(id,2),item(id,2),item(other,1)]);
 const p=planQuantityDiscount([four],rule);
 assert.equal(p.discount_cents,3000);assert.equal(p.kind,'quantity');assert.equal(p.pix_total_cents,34500);
});
test('storewide or inactive rule; no unintended change to coupon plus Pix below threshold',()=>{
 const g=group('a',[item(other,4,7000)]);
 assert.equal(planQuantityDiscount([g],rule,1000).kind,'coupon');
 assert.equal(planQuantityDiscount([g],{...rule,scope:'store'}).discount_cents,3000);
 const inactive=planQuantityDiscount([g],{...rule,enabled:false},1000);
 assert.equal(inactive.discount_cents,1000);
 assert.equal(inactive.pix_total_cents,29000-pixPlan(inactive.groups).floor);
});
test('quantity wins against smaller coupon and Pix without stacking',()=>{
 const p=planQuantityDiscount([group('a',[item(id,4,7100)])],rule,1000);
 assert.equal(p.discount_cents,3000);assert.equal(p.pix_total_cents,27000);assert.equal(p.kind,'quantity');
});
test('larger Pix wins as difference, not quantity plus Pix',()=>{
 const p=planQuantityDiscount([group('a',[item(id,4,6000)])],rule,1000);
 assert.equal(p.discount_cents,3000);assert.ok(p.pix_total_cents>=24000&&p.pix_total_cents<=24003);
 assert.equal(p.kind,'quantity');
 assert.equal(pixPlan(p.groups.map(g=>({id:g.supplier_id,amount_cents:g.total,subtotal_cents:g.subtotal,supplier_amount_cents:g.cost,items_snapshot:g.items}))).floor,27000-p.pix_total_cents);
});
test('larger coupon wins card; independent better Pix does not redeem coupon',()=>{
 const p=planQuantityDiscount([group('a',[item(id,4,6000)])],rule,4500);
 assert.equal(p.discount_cents,4500);assert.equal(p.kind,'coupon');assert.ok(p.pix_total_cents>=24000&&p.pix_total_cents<=24003);assert.equal(p.coupon_card_only,true);
 const g={coupon_id:'coupon',items_snapshot:p.groups[0].items};
 assert.equal(couponUsedForPayment(g,'pix'),false);assert.equal(couponUsedForPayment(g,'credit_card'),true);
 assert.equal(couponUsedForPayment({coupon_id:'legacy',items_snapshot:[]},'pix'),true);
});
test('quantity discount apportioned only to participating suppliers, costs unchanged',()=>{
 const a=group('a',[item(id,4)]),b=group('b',[item(other,4)]);
 const p=planQuantityDiscount([a,b],rule);
 assert.equal(p.groups[0].discount,3000);assert.equal(p.groups[1].discount,0);assert.equal(p.groups[0].cost,a.cost);
 assert.notEqual(quantityPlanSignature(p),quantityPlanSignature(planQuantityDiscount([a,b],{...rule,bps:1100})));
});
test('validates settings, permits disabled draft and zero',()=>{
 assert.deepEqual(parseQuantityRule(DEFAULT_QUANTITY_RULE),DEFAULT_QUANTITY_RULE);
 assert.throws(()=>parseQuantityRule({...rule,product_ids:[]}));
 assert.throws(()=>parseQuantityRule({...rule,bps:10000}));
 assert.throws(()=>parseQuantityRule({...rule,min_qty:1.5}));
 assert.equal(parseQuantityRule({...rule,bps:0}).bps,0);
});

test('desconto zero legado preserva cupom, e o empate prefere quantidade',()=>{
 const g=group('a',[item(id,4)]);
 assert.equal(planQuantityDiscount([g],{...rule,enabled:false},0,true).kind,'coupon');
 assert.equal(planQuantityDiscount([g],rule,3000).kind,'quantity');
});
test('provider payload, snapshot e conciliação preservam o maior desconto sem acumular',async()=>{
 const {buildInfinitepayCheckout,verifiedInfinitepayPayment}=await import('../lib/infinitepay.mjs');
 const {allocatePixDiscount}=await import('../lib/campaign-pricing.mjs');
 const p=planQuantityDiscount([group('a',[item(id,4,6000)]),group('b',[item(other,2,7000)])],rule,1000);
 const groups=p.groups.map(g=>({id:g.supplier_id,amount_cents:g.total,subtotal_cents:g.subtotal,supplier_amount_cents:g.cost,items_snapshot:JSON.parse(JSON.stringify(g.items))}));
 const opts={batchId:id,site:'https://vellorwear.com.br',expiresAt:new Date(Date.now()+7200000).toISOString()};
 const built=buildInfinitepayCheckout(groups,opts),pix=pixPlan(groups);
 assert.equal(built.total_cents,45000-3000);assert.equal(built.total_cents-pix.floor,p.pix_total_cents);
 assert.equal(built.payload.options.discounts.pix,pix.bps/100);
 assert.equal([...allocatePixDiscount(pix,pix.floor).values()].reduce((s,n)=>s+n,0),pix.floor);
 assert.equal(verifiedInfinitepayPayment({success:true,paid:true,amount:built.total_cents,paid_amount:p.pix_total_cents,capture_method:'pix'},built.total_cents,pix),true);
 assert.equal(verifiedInfinitepayPayment({success:true,paid:true,amount:built.total_cents,paid_amount:p.pix_total_cents-3000,capture_method:'pix'},built.total_cents,pix),false);
});
