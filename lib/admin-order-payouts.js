import {SNECKERS_SUPPLIER_ID} from '@/lib/superfrete-config.mjs';
import {after} from 'next/server';
import {runYouDrawJobs} from '@/lib/youdraw-runner';
import QRCode from 'qrcode';
import {sql} from '@/lib/db';
import {payoutPayload} from '@/lib/payout-pix.mjs';
import {cityFromSupplierAddress} from '@/lib/supplier-address.mjs';
// The payable amount is the immutable supplier amount stored for the paid group.
export async function orderPayouts(orderId){
 const {rows}=await sql(`SELECT g.id AS group_id,g.supplier_id,g.supplier_amount_cents,g.fulfillment_status,o.status AS order_status,o.payment_status AS order_payment_status,s.business_name,s.integration_provider,j.provider_payment_status,j.provider_payment_id,j.provider_amount_cents,j.provider_paid_at,j.pix_expires_at,j.last_error,
 CASE WHEN g.fulfillment_status='awaiting_payout' AND o.status IN ('paid','processing','packing') AND g.payment_status='approved' AND o.payment_status='approved' AND EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=o.id AND pay.provider='infinitepay' AND pay.status='approved') AND j.provider_payment_status='pending' AND j.pix_expires_at>now() THEN j.pix_code END AS provider_pix_code,
 p.transfer_reference,p.paid_at AS transferred_at,pix.updated_at AS pix_updated_at,
 CASE WHEN g.fulfillment_status='awaiting_payout' AND o.status IN ('paid','processing','packing') AND g.payment_status='approved' AND o.payment_status='approved' AND EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=o.id AND pay.provider='infinitepay' AND pay.status='approved') AND p.group_id IS NULL THEN pix.pix_key END AS pix_key,
 CASE WHEN g.fulfillment_status='awaiting_payout' AND o.status IN ('paid','processing','packing') AND g.payment_status='approved' AND o.payment_status='approved' AND EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=o.id AND pay.provider='infinitepay' AND pay.status='approved') AND p.group_id IS NULL THEN pix.pix_type END AS pix_type,
 CASE WHEN g.fulfillment_status='awaiting_payout' AND o.status IN ('paid','processing','packing') AND g.payment_status='approved' AND o.payment_status='approved' AND EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=o.id AND pay.provider='infinitepay' AND pay.status='approved') AND p.group_id IS NULL THEN pix.holder_name END AS pix_holder_name,
 CASE WHEN g.fulfillment_status='awaiting_payout' AND o.status IN ('paid','processing','packing') AND g.payment_status='approved' AND o.payment_status='approved' AND EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=o.id AND pay.provider='infinitepay' AND pay.status='approved') AND p.group_id IS NULL THEN s.address_text END AS supplier_address
 FROM supplier_order_groups g JOIN orders o ON o.id=g.order_id JOIN suppliers s ON s.id=g.supplier_id
 LEFT JOIN youdraw_order_jobs j ON j.group_id=g.id LEFT JOIN supplier_pix_accounts pix ON pix.supplier_id=g.supplier_id LEFT JOIN supplier_manual_payouts p ON p.group_id=g.id
 WHERE g.order_id=$1 AND ((g.payment_status='approved' AND o.payment_status='approved'
 AND EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=o.id AND pay.provider='infinitepay' AND pay.status='approved')) OR g.fulfillment_status='canceled' OR o.status IN ('canceled','refunded') OR o.payment_status IN ('refund_pending','refund_failed','partial_refund','refunded'))
 ORDER BY g.id`,[orderId]);
 if(rows.some(r=>r.integration_provider==='youdraw'&&r.order_payment_status==='approved'&&['paid','processing','packing'].includes(r.order_status)&&r.fulfillment_status!=='canceled'))after(async()=>{try{await runYouDrawJobs({orderId})}catch{console.warn('[youdraw] order reconciliation pending')}});
 return Promise.all(rows.map(async row=>{
  const {pix_key,pix_type,pix_holder_name,pix_updated_at,supplier_address,provider_pix_code,...rest}=row;
  if(row.supplier_id===SNECKERS_SUPPLIER_ID)return {...rest,internal_acquisition:true,pix_ready:false};
  if(row.integration_provider==='youdraw'){
   let qr=null;if(provider_pix_code)try{qr=await QRCode.toDataURL(provider_pix_code,{errorCorrectionLevel:'M',margin:4,scale:6})}catch{}
   return {...rest,supplier_amount_cents:row.provider_amount_cents??row.supplier_amount_cents,pix_ready:Boolean(provider_pix_code),code:provider_pix_code||null,qr};
  }
  if(!pix_key)return {...rest,pix_ready:false};
  let code=null,qr=null;
  try{code=payoutPayload(row,cityFromSupplierAddress(supplier_address));qr=await QRCode.toDataURL(code,{errorCorrectionLevel:'M',margin:4,scale:6});}catch{/* Preserve existing manual registration; invalid BR Code is never shown. */}
  return {...rest,pix_ready:true,pix_key,pix_type,pix_holder_name,pix_updated_at,code,qr};
 }));
}
