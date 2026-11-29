import {randomUUID} from 'node:crypto';
import {buildYouDrawOrder,advanceYouDrawJob} from './youdraw-fulfillment.mjs';
import {createYouDrawClient} from './youdraw-client.mjs';
// Called inside the verified InfinitePay transaction after customer payment and stock checks.
// The incoming snapshot is immutable and the provider SKU is never derived from a display name.
export async function enqueueYouDrawOrder(c,{groupId,recipient,cpf,email,phone,lines}){
 const payload=buildYouDrawOrder({externalReference:'vellor-'+groupId,recipient,cpf,email,phone,lines});
 const r=await c.query("INSERT INTO youdraw_order_jobs(group_id,external_reference,order_key,pix_key,request_payload) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(group_id) DO NOTHING RETURNING group_id",[groupId,payload.external_reference,randomUUID(),randomUUID(),JSON.stringify(payload)]);
 return r.rowCount===1;
}
// No route invokes this until checkout and paid-order enqueueing have been integrated and tested.
export async function processYouDrawJob(connect,groupId,{client=createYouDrawClient()}={}){
 const c=await connect();let locked=false,destroy=false;
 try{
  locked=(await c.query("SELECT pg_try_advisory_lock(hashtextextended($1,8033342)) AS locked",[groupId])).rows[0]?.locked===true;
  if(!locked)return {busy:true};
  const job=(await c.query("SELECT j.* FROM youdraw_order_jobs j JOIN supplier_order_groups g ON g.id=j.group_id JOIN suppliers s ON s.id=g.supplier_id JOIN orders o ON o.id=g.order_id WHERE j.group_id=$1 AND s.integration_provider='youdraw' AND g.payment_status='approved' AND o.payment_status='approved' AND o.status NOT IN ('cancel_requested','canceled','refunded') AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.provider='infinitepay' AND p.status='approved')",[groupId])).rows[0];
  if(!job)return {eligible:false};
  const result=await advanceYouDrawJob(job,{client,
   saveOrder:async o=>{
    await c.query("UPDATE youdraw_order_jobs SET provider_order_id=$1,provider_order_code=$2,provider_order_status=$3,provider_amount_cents=COALESCE(provider_amount_cents,$4),provider_shipping_cents=$5,shipments=$6::jsonb,updated_at=now() WHERE group_id=$7",[o.id,o.public_code,o.status,o.amounts.total_cents,o.amounts.shipping_cents,JSON.stringify(Array.isArray(o.shipments)?o.shipments:[]),groupId]);
   },
   savePayment:async p=>{
    await c.query("UPDATE youdraw_order_jobs SET provider_payment_id=$1,provider_payment_status=$2,provider_paid_at=$3,pix_code=$4,pix_expires_at=$5,last_error=NULL,updated_at=now() WHERE group_id=$6 AND provider_payment_status IS DISTINCT FROM 'paid'",[p.id,p.status,p.paid_at,p.code,p.expires_at,groupId]);
   }});
  await c.query("UPDATE youdraw_order_jobs SET last_error=NULL WHERE group_id=$1",[groupId]);
  return {eligible:true,confirmed:result.confirmed,payment_status:result.payment_status||null};
 }catch(e){
  // Never log payloads, CPF, Pix codes or raw provider errors.
  const code=typeof e?.status==='number'?'provider_http_'+e.status:'fulfillment_validation_failed';
  await c.query("UPDATE youdraw_order_jobs SET last_error=$1,updated_at=now() WHERE group_id=$2",[code,groupId]);
  return {eligible:true,error:code};
 }finally{
  if(locked)try{await c.query("SELECT pg_advisory_unlock(hashtextextended($1,8033342))",[groupId]);}catch{destroy=true;}
  c.release(destroy);
 }
}
