import {distributeDiscount} from './marketplace-rules.mjs';
import {affiliatePurchaseDiscount} from './affiliate-rules.mjs';
import {pixPlan} from './campaign-pricing.mjs';
import {readChristmasFamilies,christmasCombosDiscount} from './christmas-campaign.mjs';
export const QUANTITY_RULE_KEY='quantity_discount';
export const DEFAULT_QUANTITY_RULE={enabled:false,min_qty:4,bps:1000,scope:'products',product_ids:[]};
export function parseQuantityRule(x){
 if(!x||typeof x.enabled!=='boolean'||!Number.isSafeInteger(x.min_qty)||x.min_qty<1||!Number.isSafeInteger(x.bps)||x.bps<0||x.bps>9999||!['store','products'].includes(x.scope)||!Array.isArray(x.product_ids)||x.product_ids.some(id=>typeof id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)))throw Error('Configuração de desconto por quantidade inválida.');
 const ids=[...new Set(x.product_ids)];
 if(x.enabled&&x.scope==='products'&&!ids.length)throw Error('Selecione os produtos participantes.');
 return {enabled:x.enabled,min_qty:x.min_qty,bps:x.bps,scope:x.scope,product_ids:ids};
}
export async function readQuantityRule(query,{includeChristmas=true}={}){
 const r=await query('SELECT value FROM store_settings WHERE key=$1',[QUANTITY_RULE_KEY]);
 const base=r.rows.length?parseQuantityRule(r.rows[0].value):{...DEFAULT_QUANTITY_RULE,product_ids:[]};
 const families=includeChristmas?await readChristmasFamilies(query):[];
 return families.length?{...base,enabled:true,legacy_enabled:base.enabled,christmas_combos:families}:base;
}
const pixFor=groups=>groups.every(g=>g.total>g.cost)?pixPlan(groups):{floor:0,ceil:0,rows:[]};
export function planQuantityDiscount(groups,rule,couponDiscount=0,couponPresent=couponDiscount>0,{affiliatePurchase=false}={}){
 const subtotal=groups.reduce((s,g)=>s+g.subtotal,0);
 const ids=new Set(rule.product_ids);
 const eligible=i=>rule.scope==='store'||ids.has(i.product_id);
 const eligibleGroups=groups.map(g=>({...g,subtotal:g.items.reduce((s,i)=>s+(eligible(i)?i.line_cents:0),0)}));
 const count=groups.reduce((s,g)=>s+g.items.reduce((n,i)=>n+(eligible(i)?i.qty:0),0),0);
 const eligibleSubtotal=eligibleGroups.reduce((s,g)=>s+g.subtotal,0);
 const legacyQuantity=rule.enabled&&(rule.legacy_enabled??rule.enabled)&&count>=rule.min_qty?Math.floor(eligibleSubtotal*rule.bps/10000):0;
 const christmas=rule.enabled&&rule.christmas_combos?christmasCombosDiscount(groups,rule.christmas_combos):new Map();
 const christmasQuantity=[...christmas.values()].reduce((a,b)=>a+b,0);
 const useChristmas=christmasQuantity>0&&christmasQuantity>=legacyQuantity;
 const quantity=useChristmas?christmasQuantity:legacyQuantity;
 const result=(list,kind,couponCardOnly=false)=>({groups:list,kind,discount_cents:subtotal-list.reduce((s,g)=>s+g.total,0),pix_total_cents:list.reduce((s,g)=>s+g.total,0)-pixFor(list).floor,coupon_card_only:couponCardOnly});
 if(affiliatePurchase){
  const participants=groups.map(g=>({...g,subtotal:g.items.reduce((n,i)=>n+(i.affiliate_original===true?i.line_cents:0),0)})).filter(g=>g.subtotal>0);
  const amount=affiliatePurchaseDiscount(participants.reduce((n,g)=>n+g.subtotal,0));
  const allocation=new Map(participants.length?distributeDiscount(participants,amount).map(g=>[g.supplier_id,g.discount]):[]);
  return result(groups.map(g=>{const discount=allocation.get(g.supplier_id)||0;return {...g,discount,total:g.subtotal-discount}}),'none');
 }
 if(!quantity)return result(distributeDiscount(groups,couponDiscount),couponPresent?'coupon':'none');
 const useQuantity=quantity>=couponDiscount;
 const participants=eligibleGroups.filter(g=>g.subtotal>0);
 const allocation=useChristmas?christmas:new Map(distributeDiscount(participants,quantity).map(g=>[g.supplier_id,g.discount]));
 const base=useQuantity?groups.map(g=>{const discount=allocation.get(g.supplier_id)||0;return {...g,discount,total:g.subtotal-discount}}):distributeDiscount(groups,couponDiscount);
 const cardDiscount=useQuantity?quantity:couponDiscount;
 // The provider exposes one Pix percentage on top of the card amount. Offer only
 // the difference to the independently calculated Pix price, never stack both.
 const standalone=pixFor(distributeDiscount(groups,0));
 const caps=new Map(standalone.rows.map(r=>[r.id,r.cap]));
 // A Christmas clothing bundle must not consume an independent watch Pix offer
 // in a different supplier group. Legacy quantity/coupon competition is unchanged.
 // Retain the unrounded independent Pix capacity until the final checkout total is known.
 let remaining=useChristmas&&useQuantity?standalone.rows.reduce((sum,r)=>sum+r.cap,0):Math.max(0,standalone.floor-cardDiscount);
 const list=base.map(g=>{
  const cap=Math.max(0,Math.min(remaining,(caps.get(g.supplier_id)||0)-g.discount));
  remaining-=cap;
  return {...g,items:g.items.map((i,n)=>n===0?{...i,quantity_pix_cap_cents:cap}:i)};
 });
 const couponCardOnly=!useQuantity&&pixFor(list).floor>0;
 if(couponCardOnly)for(const g of list)g.items[0].quantity_coupon_card_only=true;
 return result(list,useQuantity?'quantity':'coupon',couponCardOnly);
}
export function quantityPlanSignature(p){
 return JSON.stringify([p.kind,p.discount_cents,p.pix_total_cents,p.coupon_card_only,p.groups.map(g=>[g.supplier_id,g.discount,g.items[0]?.quantity_pix_cap_cents??null])]);
}
export function couponUsedForPayment(group,method){
 return Boolean(group.coupon_id)&&!(method==='pix'&&group.items_snapshot?.[0]?.quantity_coupon_card_only===true);
}
