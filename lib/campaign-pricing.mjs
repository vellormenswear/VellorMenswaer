import {FEE_BUFFER_BPS} from './campaigns.mjs';
import {CHRISTMAS_CAMPAIGN_ID} from './christmas-campaign.mjs';
// Exact owner-approved 10% Christmas prices and acquisition costs. The previous
// 15% estimated fee reserve remains unchanged for every other promotion.
// Actual supplier and quoted shipping costs must still be covered in checkout.
const approvedChristmasShoes=Object.freeze({"6849e30d-d780-4343-9a11-3b7a08f79b67":[59990,44999],"9fa9216e-3de5-4e51-9a53-b61941dae55f":[59990,44999],"39d90deb-74f4-483d-8398-33e5de36eb8a":[63990,49999],"71cb4044-dd40-4bbd-a646-29ea5d0ec98c":[46990,32998],"88742eee-c04c-463a-a380-e91fe921e9f9":[51990,37999],"67c198c5-08cd-4bb6-88ad-731f7e0d954d":[48990,35061],"5284f9d9-fd44-47ed-b1cf-1a765d39c9a7":[56990,42749],"012e5285-db53-4ad3-b7d4-2f7a53ddc21d":[53990,39999],"35bb4578-54f4-41d9-bc26-a7d36cc6a4ad":[53990,39999],"aff29c63-412c-439e-b802-e3f9ea862b80":[48990,34999],"70f322d4-0a5b-4afa-bae5-79575113cfb0":[60990,46990]});
const approvedTerms=(id,price,cost,bps)=>{const terms=approvedChristmasShoes[id];return Boolean(terms&&bps===1000&&terms[0]===price&&terms[1]===cost&&price-Math.floor(price*bps/10000)>cost)};
const approvedSQL=Object.entries(approvedChristmasShoes).map(([id,[p,c]])=>"(p.id='"+id+"'::uuid AND v.price_cents="+p+" AND v.supplier_cost_cents="+c+")").join(' OR ');

// Same price expression for public catalogue, quotes and the locked checkout reservation.
export const CAMPAIGN_JOIN="LEFT JOIN LATERAL (SELECT COALESCE(MAX(GREATEST(camp.store_bps,COALESCE((camp.product_discounts->>p.id::text)::int,0))),0)::int AS bps,COALESCE(bool_or(camp.id='"+CHRISTMAS_CAMPAIGN_ID+"'::uuid AND camp.theme='natal' AND COALESCE((camp.product_discounts->>p.id::text)::int,0)=1000),false) AS christmas_approved FROM store_campaigns camp WHERE camp.enabled AND camp.starts_at<=now() AND camp.ends_at>now()) promotion ON true";
const candidate="(v.price_cents-floor(v.price_cents::numeric*promotion.bps/10000)::int)";
export const CAMPAIGN_MARGIN_EXCEPTION="(promotion.christmas_approved AND promotion.bps=1000 AND ("+approvedSQL+"))";
export const CAMPAIGN_PRICE="CASE WHEN promotion.bps>0 AND "+candidate+">v.supplier_cost_cents AND ("+candidate+"-ceil("+candidate+"::numeric*"+FEE_BUFFER_BPS+"/10000)>v.supplier_cost_cents OR "+CAMPAIGN_MARGIN_EXCEPTION+") THEN "+candidate+" ELSE v.price_cents END";
// Exclusive Pix offers: choose the best valid price; stacking is explicit per campaign.
const pixBps="GREATEST(cp.pix_bps,COALESCE((cp.pix_product_discounts->>p.id::text)::int,0))";
const pixBase="(CASE WHEN cp.pix_accumulate THEN ("+CAMPAIGN_PRICE+") ELSE v.price_cents END)";
const pixCandidate="("+pixBase+"-floor("+pixBase+"::numeric*"+pixBps+"/10000)::int)";
export const CAMPAIGN_PIX_JOIN="LEFT JOIN LATERAL (SELECT MIN("+pixCandidate+") FILTER (WHERE "+pixCandidate+"-ceil("+pixCandidate+"::numeric*"+FEE_BUFFER_BPS+"/10000)>v.supplier_cost_cents) AS price FROM store_campaigns cp WHERE cp.enabled AND cp.starts_at<=now() AND cp.ends_at>now() AND "+pixBps+">0) pix_offer ON true";
export const CAMPAIGN_PIX_PRICE="LEAST(("+CAMPAIGN_PRICE+"),COALESCE(pix_offer.price,v.price_cents))";
export const CAMPAIGN_DISCOUNT="(v.price_cents-("+CAMPAIGN_PRICE+"))";
export function promotionalPrice(price,cost,bps){if(![price,cost,bps].every(Number.isSafeInteger)||price<=cost||cost<1||bps<0||bps>9999)throw Error('Valores inválidos');const next=price-Math.floor(price*bps/10000);return bps>0&&next-Math.ceil(next*FEE_BUFFER_BPS/10000)>cost?next:price}
export function campaignApprovedPrice(price,cost,bps,campaignId,productId){
 const regular=promotionalPrice(price,cost,bps);
 return campaignId===CHRISTMAS_CAMPAIGN_ID&&approvedTerms(productId,price,cost,bps)?price-Math.floor(price*bps/10000):regular;
}
export function promoGroupSafe(total,cost,items=[],discount=0){
 // Only trusted server-side flags for the exact price/cost/discount qualify.
 // Do not waive the existing reserve for additional coupon discounts.
 const approved=discount===0?items.reduce((n,i)=>{
  const terms=approvedChristmasShoes[i.product_id];
  return n+(i.christmas_margin_exception===true&&terms&&approvedTerms(i.product_id,terms[0],i.cost_cents,1000)&&i.unit_cents===terms[0]-Math.floor(terms[0]*1000/10000)&&i.promotion_discount_cents===terms[0]-i.unit_cents&&Number.isSafeInteger(i.qty)&&i.qty>0?i.qty*i.unit_cents:0);
 },0):0;
 return total>cost&&total-Math.ceil(Math.max(0,total-approved)*FEE_BUFFER_BPS/10000)>cost;
}

export function campaignPixPrice(price,cost,generalBps,pixBps,accumulate){
 const normal=promotionalPrice(price,cost,generalBps);
 const base=accumulate?normal:price;
 const candidate=promotionalPrice(base,cost,pixBps);
 return Math.min(normal,candidate);
}
// A provider link supports one percentage, not per-product rates. Translate the
// eligible item savings to a conservative effective percentage of the order.
export function pixPlan(groups){
 const rows=groups.map(g=>{
  const items=g.items_snapshot||g.items||[];
  const total=Number(g.amount_cents??g.total),cost=Number(g.supplier_amount_cents??g.cost);
  const subtotal=Number(g.subtotal_cents??g.subtotal);
  const shipping=Number(g.shipping_cents??0);
  if(![total,cost,subtotal,shipping].every(Number.isSafeInteger)||shipping<0||total<1||subtotal<total-shipping||total-shipping<0||cost<0||cost>=total)throw Error('Grupo inválido para Pix');
  const raw=items.reduce((s,i)=>s+Math.max(0,(i.unit_cents-(i.pix_unit_cents??i.unit_cents))*i.qty),0);
  // A separate coupon already distributed across suppliers must not be discounted twice.
  const quantityCap=items[0]?.quantity_pix_cap_cents;
  const desired=Number.isSafeInteger(quantityCap)&&quantityCap>=0?quantityCap:Math.floor(raw*(total-shipping)/subtotal);
  const minSafe=Math.floor(cost*10000/(10000-FEE_BUFFER_BPS))+2;
  return {id:g.id??g.supplier_id,total,cap:Math.max(0,Math.min(desired,total-minSafe))};
 });
 const total=rows.reduce((s,r)=>s+r.total,0),capacity=rows.reduce((s,r)=>s+r.cap,0);
 const bps=total>=100?Math.max(0,Math.min(9999,Math.floor(Math.min(capacity,total-100)*10000/total))):0;
 const floor=Math.floor(total*bps/10000),ceil=Math.ceil(total*bps/10000);
 return {rows,total,bps:floor>0?bps:0,floor:floor>0?floor:0,ceil:floor>0?ceil:0};
}
export function allocatePixDiscount(plan,amount){
 if(!Number.isSafeInteger(amount)||amount<plan.floor||amount>plan.ceil)throw Error('Desconto Pix divergente');
 const cap=plan.rows.reduce((s,r)=>s+r.cap,0);
 if(amount>cap)throw Error('Desconto Pix excede margem');
 let remaining=amount;
 const shares=plan.rows.map(r=>({id:r.id,cap:r.cap,discount:cap?Math.floor(amount*r.cap/cap):0}));
 remaining-=shares.reduce((s,r)=>s+r.discount,0);
 for(const r of shares){const n=Math.min(remaining,r.cap-r.discount);r.discount+=n;remaining-=n}
 if(remaining)throw Error('Rateio Pix incompleto');
 return new Map(shares.map(r=>[r.id,r.discount]));
}
