// QA only. Read production catalogue and freight quotes, never activate or create payment/order.
import assert from 'node:assert/strict';
import {db} from '../lib/db.js';
import {quoteCart,computeDiscount} from '../lib/commerce.js';
import {planQuantityDiscount,quantityPlanSignature,readQuantityRule} from '../lib/quantity-discount.mjs';
import {applyProviderFreight} from '../lib/youdraw-checkout.mjs';
import {promoGroupSafe,pixPlan} from '../lib/campaign-pricing.mjs';
import {buildInfinitepayCheckout} from '../lib/infinitepay.mjs';
import {CHRISTMAS_CAMPAIGN_ID} from '../lib/christmas-campaign.mjs';
const pool=db();
const c=await pool.connect();
let failures=0;
try{
 await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const draft=(await c.query("SELECT enabled FROM store_campaigns WHERE id=$1",[CHRISTMAS_CAMPAIGN_ID])).rows[0];
 assert.equal(draft?.enabled,false,'production campaign must remain off');
 const cte="WITH store_campaigns AS (SELECT id,theme,store_bps,product_discounts,pix_bps,pix_product_discounts,pix_accumulate,CASE WHEN id='"+CHRISTMAS_CAMPAIGN_ID+"'::uuid THEN true ELSE enabled END enabled,starts_at,ends_at FROM public.store_campaigns) ";
 const query=async(q,p=[])=>{
  if(!/^SELECT\b/i.test(q.trim()))throw Error('QA must be read-only');
  return c.query(q.includes('store_campaigns')?cte+q:q,p)
 };
 const rows=(await c.query("SELECT DISTINCT ON (p.product_code) p.product_code,p.id product_id,p.supplier_id,s.integration_provider,v.sku,v.sizes,v.price_cents,v.supplier_cost_cents FROM products p JOIN product_variants v ON p.id=v.product_id JOIN suppliers s ON s.id=p.supplier_id WHERE p.active AND NOT p.hidden AND p.launch_archived_at IS NULL AND v.active AND v.supplier_available AND p.product_code=ANY($1::text[]) ORDER BY p.product_code,v.supplier_cost_cents DESC,v.sku",[['CAM-000001','CAM-000002','CAM-000013','CAS-000001','CAS-000002','TEN-000010','TEN-000025','REL-000001','REL-000002']])).rows;
 const byCode=new Map(rows.map(v=>[v.product_code,v])),bySku=new Map(rows.map(v=>[v.sku,v]));
 const item=(code,qty=1)=>{const v=byCode.get(code);assert.ok(v,code);return {sku:v.sku,size:v.sizes[0]||'',qty}};
 const address={cep:'20040002'};
 const simulatedYouDraw={shippingQuote:async(postalCode,items)=>{assert.ok(items.length&&items.every(i=>typeof i.sku==='string'&&i.quantity>0));const qty=items.reduce((n,i)=>n+i.quantity,0);return {data:{currency:'BRL',amount_cents:1600+400*(qty-1),delivery_days:5,destination:{postal_code:postalCode.replace(/-/g,'')}}};}};
 console.log('[natal.checkout.qa] YouDraw=simulated freight fixture; SuperFrete=real quotes; no payments or writes');
 async function check(name,items,merch,expectedPix=null){
  try{
   const q=await quoteCart(items,'',{address,query,providerClient:simulatedYouDraw,shippingService:3,includeInternal:true});
   // If service 3 is unavailable at this CEP use the cheapest quoted service.
   const picked=q.shipping_options?.options?.find(v=>v.shipping_cents===0);
   const quote=picked&&q.shipping_options.selected!==picked.service_id?await quoteCart(items,'',{address,query,providerClient:simulatedYouDraw,shippingService:picked.service_id,includeInternal:true}):q;
   assert.equal(quote.subtotal_cents-quote.discount_cents,merch,'merchandise amount');
   assert.equal(quote.total_cents,merch+quote.shipping_cents,'cart total');
   const groups=new Map();
   for(const i of quote.items){const v=bySku.get(i.sku);const g=groups.get(v.supplier_id)||{supplier_id:v.supplier_id,integration_provider:v.integration_provider,items:[],subtotal:0,cost:0};g.items.push({...i,cost_cents:v.supplier_cost_cents});g.subtotal+=i.line_cents;g.cost+=i.qty*v.supplier_cost_cents;groups.set(v.supplier_id,g)}
   const initial=planQuantityDiscount([...groups.values()],quote._quantity_rule,0,false);
   const fresh=planQuantityDiscount([...groups.values()],await readQuantityRule(query),0,false);
   assert.equal(quantityPlanSignature(initial),quantityPlanSignature(fresh),'quote and reservation match');
   const plan=applyProviderFreight(initial,quote._shipping_by_supplier);
   assert.equal(plan.total_cents,quote.total_cents);assert.equal(plan.pix_total_cents,quote.pix_total_cents);
   assert.ok(plan.groups.every(g=>g.total>g.cost&&(!g.items.some(i=>i.promotion_discount_cents>0)||promoGroupSafe(g.total,g.cost,g.items,g.discount))),'existing checkout cost coverage');
   const paymentGroups=plan.groups.map(g=>({id:g.supplier_id,amount_cents:g.total,supplier_amount_cents:g.cost,subtotal_cents:g.subtotal,shipping_cents:g.shipping_cents||0,items_snapshot:g.items}));
   const payload=buildInfinitepayCheckout(paymentGroups,{batchId:'11111111-1111-4111-8111-111111111111',site:'https://vellorwear.com.br',expiresAt:new Date(Date.now()+7200000).toISOString()});
   assert.equal(payload.total_cents,quote.total_cents);assert.equal(payload.total_cents-pixPlan(paymentGroups).floor,quote.pix_total_cents);
   const pixDiscount=quote.total_cents-quote.pix_total_cents;
   if(expectedPix!==null&&Math.abs(pixDiscount-expectedPix)>5)throw Error('Pix expected '+expectedPix+' cents, actual '+pixDiscount+' cents');
   console.log('[natal.checkout.qa] PASS '+name+' merchandise='+merch+' customerFreight='+quote.shipping_cents+' pixDiscount='+pixDiscount+' supplierFreight='+plan.groups.reduce((a,g)=>a+(g.supplier_shipping_cents||0),0));
  }catch(e){failures++;console.log('[natal.checkout.qa] FAIL '+name+' '+String(e.message).slice(0,180))}
 }
 await check('2 Oversized', [item('CAM-000001'),item('CAM-000002')],10990,0);
 await check('4 Oversized',[item('CAM-000001',2),item('CAM-000002',2)],19990,0);
 await check('2 Hoodies',[item('CAS-000001'),item('CAS-000002')],19990,0);
 await check('excluded 77.90',[item('CAM-000013',2)],15580,0);
 await check('Adidas Grand Court',[item('TEN-000010')],57591,0);
 await check('PUMA RBD',[item('TEN-000025')],54891,0);
 await check('watch 613 highest cost',[item('REL-000001')],byCode.get('REL-000001').price_cents,Math.floor(byCode.get('REL-000001').price_cents/10));
 await check('watch 628',[item('REL-000002')],19990,1999);
 await check('mixed clothes and watch',[item('CAM-000001',4),item('REL-000002')],39980,1999);
 console.log('[natal.checkout.qa] SUMMARY failures='+failures);
}finally{await c.query('ROLLBACK');c.release();await pool.end()}
if(failures)process.exitCode=1;
