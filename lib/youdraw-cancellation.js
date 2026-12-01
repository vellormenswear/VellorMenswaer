import {sql,transaction} from '@/lib/db';
import {createYouDrawClient} from './youdraw-client.mjs';
import {attemptYouDrawCancellation} from './youdraw-cancellation-core.mjs';
// The existing cancellation-event table is a durable record of independent provider reconciliation.
// A job row lock coordinates with any existing worker; a live lease is never interrupted.
export async function reconcileYouDrawCancellation(groupId,{transact=transaction,clientFactory=createYouDrawClient}={}){
 return transact(async c=>{
  const job=(await c.query("SELECT j.*,COALESCE(j.claim_until>clock_timestamp(),false) AS processing FROM youdraw_order_jobs j JOIN supplier_order_groups g ON g.id=j.group_id JOIN orders o ON o.id=g.order_id JOIN supplier_cancel_events e ON e.group_id=j.group_id WHERE j.group_id=$1 AND o.status='canceled' AND g.fulfillment_status='canceled' AND e.error_message IS NOT NULL FOR UPDATE OF j,e SKIP LOCKED",[groupId])).rows[0];
  if(!job||job.processing)return {skipped:true};
  let result;
  try{result=await attemptYouDrawCancellation(job,clientFactory());}catch{result={confirmed:false,error:'provider_cancellation_unverified'};}
  if(result.confirmed&&result.status==='canceled')await c.query("UPDATE youdraw_order_jobs SET provider_order_status='canceled',pix_code=NULL,last_error=NULL,updated_at=now() WHERE group_id=$1",[groupId]);
  else await c.query('UPDATE youdraw_order_jobs SET pix_code=NULL,last_error=$2,updated_at=now() WHERE group_id=$1',[groupId,result.error||null]);
  await c.query("UPDATE supplier_cancel_events SET provider_response=COALESCE(provider_response,'{}'::jsonb)||$2::jsonb,error_message=$3,last_attempt_at=now() WHERE group_id=$1",[groupId,JSON.stringify({provider_confirmed:result.confirmed,provider_status:result.status||null,not_created:result.not_created===true}),result.error||null]);
  return result;
 });
}
export async function runYouDrawCancellations({orderId=null}={}){
 if(!process.env.YOUDRAW_API_KEY)return {checked:0};
 const rows=(await sql("SELECT j.group_id FROM youdraw_order_jobs j JOIN supplier_order_groups g ON g.id=j.group_id JOIN orders o ON o.id=g.order_id JOIN supplier_cancel_events e ON e.group_id=j.group_id WHERE o.status='canceled' AND g.fulfillment_status='canceled' AND e.error_message IS NOT NULL AND ($1::uuid IS NULL OR o.id=$1) AND ($1::uuid IS NOT NULL OR e.last_attempt_at<now()-interval '1 minute') AND (j.claim_until IS NULL OR j.claim_until<=clock_timestamp()) ORDER BY e.last_attempt_at,j.group_id LIMIT 1",[orderId])).rows;
 const results=await Promise.allSettled(rows.map(r=>reconcileYouDrawCancellation(r.group_id)));
 return {checked:rows.length,confirmed:results.filter(r=>r.status==='fulfilled'&&r.value.confirmed).length};
}
