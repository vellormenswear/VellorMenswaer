import {sql,db} from '@/lib/db';
import {processYouDrawJob} from './youdraw-order-jobs.mjs';
// No browser-supplied identifiers or Pix amounts are used. Every job verifies ownership and paid state.
export async function runYouDrawJobs({batchId=null,orderId=null,force=false}={}){
 if(!process.env.YOUDRAW_API_KEY)return {checked:0};
 const rows=(await sql(`SELECT j.group_id FROM youdraw_order_jobs j JOIN supplier_order_groups g ON g.id=j.group_id JOIN orders o ON o.id=g.order_id WHERE g.payment_status='approved' AND o.payment_status='approved' AND o.status NOT IN ('canceled','cancel_requested','refunded','return_requested') AND ($1::uuid IS NULL OR g.checkout_batch_id=$1) AND ($2::uuid IS NULL OR o.id=$2) AND ($3::boolean OR j.updated_at<now()-interval '1 minute') AND (j.provider_order_status IS NULL OR j.provider_order_status NOT IN ('delivered','returned','canceled') OR j.provider_payment_status IS DISTINCT FROM 'paid' OR j.last_error IS NOT NULL OR (j.provider_order_status='delivered' AND g.fulfillment_status<>'delivered')) ORDER BY j.updated_at,j.group_id LIMIT 3`,[batchId,orderId,force])).rows;
 const results=await Promise.allSettled(rows.map(r=>processYouDrawJob(()=>db().connect(),r.group_id)));
 return {checked:rows.length,completed:results.filter(x=>x.status==='fulfilled'&&!x.value?.error&&!x.value?.busy).length};
}
export async function processYouDrawInbox(deliveryId=null){
 if(!process.env.YOUDRAW_API_KEY)return {checked:0};
 const rows=(await sql(`SELECT e.delivery_id,j.group_id FROM youdraw_event_inbox e JOIN youdraw_order_jobs j ON (e.external_ref=j.external_reference OR e.order_ref=j.provider_order_id OR e.order_ref=j.provider_order_code OR e.payment_ref=j.provider_payment_id) WHERE e.processed_at IS NULL AND ($1::text IS NULL OR e.delivery_id=$1) ORDER BY e.received_at LIMIT 3`,[deliveryId])).rows;
 for(const e of rows){
  const result=await processYouDrawJob(()=>db().connect(),e.group_id);
  if(result.eligible&&!result.error&&!result.busy)await sql('UPDATE youdraw_event_inbox SET processed_at=now() WHERE delivery_id=$1 AND processed_at IS NULL',[e.delivery_id]);
 }
 return {checked:rows.length};
}
