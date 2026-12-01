import {randomUUID} from 'node:crypto';
import {youdrawShipments,youdrawOperationalStage,mergeYouDrawProviderStatus} from './youdraw-stage.mjs';
import {buildYouDrawOrder,advanceYouDrawJob} from './youdraw-fulfillment.mjs';
import {createYouDrawClient} from './youdraw-client.mjs';
// Called inside the verified InfinitePay transaction after customer payment and stock checks.
// The incoming snapshot is immutable and the provider SKU is never derived from a display name.
export async function enqueueYouDrawOrder(c,{groupId,recipient,cpf,email,phone,lines}){
 const payload=buildYouDrawOrder({externalReference:'vellor-'+groupId,recipient,cpf,email,phone,lines});
 const r=await c.query("INSERT INTO youdraw_order_jobs(group_id,external_reference,order_key,pix_key,request_payload) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(group_id) DO NOTHING RETURNING group_id",[groupId,payload.external_reference,randomUUID(),randomUUID(),JSON.stringify(payload)]);
 return r.rowCount===1;
}
// Only verified, locally approved InfinitePay orders are eligible.
export async function processYouDrawJob(connect,groupId,{client=createYouDrawClient()}={}){
 const c=await connect();const token=randomUUID();let claimed=false,destroy=false,inTx=false;
 try{
  // Acquire a durable, bounded lease before external calls. Use the same
  // order -> group -> job row lock order as administrative cancellation.
  await c.query('BEGIN');inTx=true;
  const link=(await c.query('SELECT order_id FROM supplier_order_groups WHERE id=$1',[groupId])).rows[0];
  if(!link?.order_id){await c.query('COMMIT');inTx=false;return {eligible:false};}
  await c.query('SELECT id FROM orders WHERE id=$1 FOR UPDATE',[link.order_id]);
  await c.query('SELECT id FROM supplier_order_groups WHERE id=$1 FOR UPDATE',[groupId]);
  const job=(await c.query("SELECT j.*,g.order_id,g.fulfillment_status,(SELECT e.payment_id FROM youdraw_expired_payments e WHERE e.group_id=j.group_id ORDER BY e.expired_at DESC,e.payment_id DESC LIMIT 1) AS previous_expired_payment_id FROM youdraw_order_jobs j JOIN supplier_order_groups g ON g.id=j.group_id JOIN suppliers s ON s.id=g.supplier_id JOIN orders o ON o.id=g.order_id WHERE j.group_id=$1 AND s.integration_provider='youdraw' AND g.payment_status='approved' AND o.payment_status='approved' AND o.status NOT IN ('cancel_requested','canceled','refunded','return_requested') AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.provider='infinitepay' AND p.status='approved') FOR UPDATE OF j",[groupId])).rows[0];
  if(!job){await c.query('COMMIT');inTx=false;return {eligible:false};}
  const claim=await c.query("UPDATE youdraw_order_jobs SET claim_token=$1,claim_until=clock_timestamp()+interval '2 minutes' WHERE group_id=$2 AND (claim_until IS NULL OR claim_until<=clock_timestamp()) RETURNING group_id",[token,groupId]);
  await c.query('COMMIT');inTx=false;
  if(!claim.rowCount)return {busy:true};
  claimed=true;
  if(!job.provider_order_id)await c.query('UPDATE youdraw_order_jobs SET create_started_at=COALESCE(create_started_at,now()),updated_at=now() WHERE group_id=$1 AND claim_token=$2',[groupId,token]);
  const eligibleForMutation=async()=>{const row=(await c.query("SELECT 1 FROM supplier_order_groups g JOIN orders o ON o.id=g.order_id WHERE g.id=$1 AND g.payment_status='approved' AND o.payment_status='approved' AND o.status NOT IN ('canceled','cancel_requested','refunded','return_requested')",[groupId])).rows[0];if(!row)throw Error('local_order_canceled');};
  const guardedClient={...client,createOrder:async(...args)=>{await eligibleForMutation();return client.createOrder(...args);},createPix:async(...args)=>{await eligibleForMutation();return client.createPix(...args);}};
  const result=await advanceYouDrawJob(job,{client:guardedClient,
   saveOrder:async o=>{
    const saved=await c.query("UPDATE youdraw_order_jobs SET provider_order_id=$1,provider_order_code=$2,provider_order_status=$3,provider_amount_cents=COALESCE(provider_amount_cents,$4),provider_shipping_cents=$5,shipments=CASE WHEN jsonb_array_length($6::jsonb)>0 THEN $6::jsonb ELSE shipments END,updated_at=now() WHERE group_id=$7 AND claim_token=$8",[o.id,o.public_code,mergeYouDrawProviderStatus(job.provider_order_status,o.status),o.amounts.total_cents,o.amounts.shipping_cents,JSON.stringify(youdrawShipments(o)),groupId,token]);
    if(saved.rowCount!==1)throw Error('job_lease_lost');
   },
   savePayment:async p=>{
    await c.query("UPDATE youdraw_order_jobs SET provider_payment_id=$1,provider_payment_status=$2,provider_paid_at=$3,pix_code=CASE WHEN EXISTS(SELECT 1 FROM supplier_order_groups g JOIN orders o ON o.id=g.order_id WHERE g.id=$6 AND g.payment_status='approved' AND o.status NOT IN ('canceled','cancel_requested','refunded','return_requested')) THEN $4 ELSE NULL END,pix_expires_at=$5,last_error=NULL,updated_at=now() WHERE group_id=$6 AND claim_token=$7 AND provider_payment_status IS DISTINCT FROM 'paid'",[p.id,p.status,p.paid_at,p.code,p.expires_at,groupId,token]);
   }});
  // Apply financial/operational consequences only after verified provider data was persisted.
  await c.query('BEGIN');inTx=true;
  const localOrder=(await c.query("SELECT id,status,payment_status FROM orders WHERE id=$1 FOR UPDATE",[job.order_id])).rows[0];
  const localGroup=(await c.query("SELECT id,fulfillment_status,payment_status FROM supplier_order_groups WHERE id=$1 FOR UPDATE",[groupId])).rows[0];
  const owner=(await c.query('SELECT claim_token FROM youdraw_order_jobs WHERE group_id=$1 FOR UPDATE',[groupId])).rows[0];if(owner?.claim_token!==token)throw Error('job_lease_lost');
  if(localOrder?.payment_status==='approved'&&localGroup?.payment_status==='approved'&&!['canceled','cancel_requested','return_requested','refunded'].includes(localOrder.status)){
   const stage=youdrawOperationalStage(result.order,result.confirmed,localGroup.fulfillment_status);
   const shipments=youdrawShipments(result.order);
   const first=shipments[0]||{};
   if(result.confirmed&&result.order.status==='returned'&&localOrder.status==='shipped'){
    await c.query("UPDATE orders SET status='return_requested',updated_at=now() WHERE id=$1",[job.order_id]);
    await c.query("INSERT INTO order_status_history(order_id,from_status,to_status,note) VALUES($1,'shipped','return_requested','Devolução informada pela YouDraw.')",[job.order_id]);
   }
   if(stage){
    await c.query("UPDATE supplier_order_groups SET fulfillment_status=$1,tracking_code=COALESCE($2,tracking_code),carrier=COALESCE($3,carrier),posted_at=CASE WHEN $1 IN ('shipped','delivered') THEN COALESCE(posted_at,now()) ELSE posted_at END,delivered_at=CASE WHEN $1='delivered' THEN COALESCE(delivered_at,now()) ELSE delivered_at END,updated_at=now() WHERE id=$4",[stage.group,first.tracking_code||null,first.carrier||null,groupId]);
    const ranks={paid:1,processing:2,packing:2,shipped:3,delivered:4};
    const next=(ranks[stage.order]??0)>=(ranks[localOrder.status]??99)?stage.order:localOrder.status;
    await c.query("UPDATE orders SET status=$1,tracking_code=COALESCE($2,tracking_code),shipping_carrier=COALESCE($3,shipping_carrier),updated_at=now() WHERE id=$4",[next,first.tracking_code||null,first.carrier||null,job.order_id]);
    if(localOrder.status!==next||localGroup.fulfillment_status!==stage.group){
     await c.query("INSERT INTO order_status_history(order_id,from_status,to_status,note) VALUES($1,$2,$3,$4)",[job.order_id,localOrder.status,next,'YouDraw: situação confirmada pela API oficial ('+result.order.status+').']);
     if(localGroup.fulfillment_status==='awaiting_payout')await c.query("INSERT INTO notifications(order_id,kind,title,payload) VALUES($1,'supplier_paid','Repasse YouDraw confirmado pela API',$2)",[job.order_id,JSON.stringify({group_id:groupId})]);
    }
   }
  }
  if(result.payment_status==='expired'&&result.order.status==='pending_payment'&&localOrder?.payment_status==='approved'&&localGroup?.payment_status==='approved'&&!['canceled','cancel_requested','return_requested','refunded'].includes(localOrder.status)){
   // A new logical intention is allowed only after the official API confirms expiration.
   // The old reference and key are preserved, and the next run checks it again.
   await c.query("INSERT INTO youdraw_expired_payments(group_id,payment_id,idempotency_key) SELECT group_id,provider_payment_id,pix_key FROM youdraw_order_jobs WHERE group_id=$1 AND provider_payment_status='expired' AND provider_payment_id IS NOT NULL ON CONFLICT DO NOTHING",[groupId]);
   await c.query("UPDATE youdraw_order_jobs SET provider_payment_id=NULL,provider_payment_status=NULL,pix_key=$1,pix_code=NULL,pix_expires_at=NULL WHERE group_id=$2 AND provider_payment_status='expired'",[randomUUID(),groupId]);
  }
  await c.query("UPDATE youdraw_order_jobs SET last_error=NULL WHERE group_id=$1",[groupId]);
  await c.query('COMMIT');inTx=false;
  return {eligible:true,confirmed:result.confirmed,payment_status:result.payment_status||null};
 }catch(e){
  if(inTx){await c.query('ROLLBACK');inTx=false;}
  // Never log payloads, CPF, Pix codes or raw provider errors.
  const code=typeof e?.status==='number'?'provider_http_'+e.status:'fulfillment_validation_failed';
  await c.query("UPDATE youdraw_order_jobs SET last_error=$1,updated_at=now() WHERE group_id=$2 AND claim_token=$3",[code,groupId,token]);
  return {eligible:true,error:code};
 }finally{
  if(claimed)try{await c.query('UPDATE youdraw_order_jobs SET claim_token=NULL,claim_until=NULL WHERE group_id=$1 AND claim_token=$2',[groupId,token]);}catch{destroy=true;}
  c.release(destroy);
 }
}
