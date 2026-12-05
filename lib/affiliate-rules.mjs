export const AFFILIATE_COUPON_BPS=500;
export const AFFILIATE_PURCHASE_BPS=1000;
export const AFFILIATE_COMMISSION_BPS=1000;
export const AFFILIATE_DELIVERY_DAYS=10;
export function normalizeAffiliateCoupon(value){
 const code=String(value??'').trim().toUpperCase();
 if(!/^[A-Z0-9_-]{3,40}$/.test(code))throw new Error('Código do cupom inválido.');
 return code;
}
export function percentageCents(productCents,bps){
 if(!Number.isSafeInteger(productCents)||productCents<0||!Number.isSafeInteger(bps)||bps<0||bps>10000)throw new Error('Valores inválidos.');
 return Number(BigInt(productCents)*BigInt(bps)/10000n);
}
export const affiliateCouponDiscount=productCents=>percentageCents(productCents,AFFILIATE_COUPON_BPS);
export const affiliatePurchaseDiscount=productCents=>percentageCents(productCents,AFFILIATE_PURCHASE_BPS);
// The caller must supply the approved commission base, excluding freight.
export const affiliateCommission=approvedProductBaseCents=>percentageCents(approvedProductBaseCents,AFFILIATE_COMMISSION_BPS);
export function affiliatePurchasePolicy(status,couponCode){
 const approved=status==='approved';
 return {approved,allowsCoupon:!approved||!String(couponCode??'').trim(),discountBps:approved?AFFILIATE_PURCHASE_BPS:0};
}
// For a multi-supplier order, no due date is calculated before every shipment is delivered.
export function affiliateDueDate(shipments){
 if(!Array.isArray(shipments)||!shipments.length)return null;
 let latest=-Infinity;
 for(const shipment of shipments){
  if(shipment?.fulfillment_status!=='delivered'||!shipment.delivered_at)return null;
  const timestamp=new Date(shipment.delivered_at).getTime();
  if(!Number.isFinite(timestamp))return null;
  latest=Math.max(latest,timestamp);
 }
 return new Date(latest+AFFILIATE_DELIVERY_DAYS*86400000).toISOString();
}

// Original Vellor clothing: approved supplier and clothing categories.
export const ORIGINAL_VELLOR_SUPPLIER_ID='d21d5a1b-e1ec-413b-8d36-8b215d460475';
export const ORIGINAL_VELLOR_CATEGORY_IDS=Object.freeze(['c84d9a4e-1f0e-4ab8-8493-d7ef425291c6','19f02aa8-3d4b-4eb8-ae8b-60506fc4be21']);
export const affiliateOriginal=item=>item?.supplier_id===ORIGINAL_VELLOR_SUPPLIER_ID&&ORIGINAL_VELLOR_CATEGORY_IDS.includes(item.category_id);
