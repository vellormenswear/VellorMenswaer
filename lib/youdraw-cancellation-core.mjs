import {readYouDrawCancellationOrder} from './youdraw-cancel-read.mjs';
import {validateYouDrawOrder} from './youdraw-fulfillment.mjs';
// No assumption that a 404 or an administrator's local cancellation is a provider confirmation.
export async function attemptYouDrawCancellation(job,client,validate=validateYouDrawOrder){
 if(!job.provider_order_id)return job.create_started_at?{confirmed:false,error:'provider_creation_unresolved'}:{confirmed:true,not_created:true};
 if(job.provider_order_status==='canceled')return {confirmed:true,status:'canceled'};
 try{
  let remote=await readYouDrawCancellationOrder(client,job,validate);
  if(remote.status==='canceled')return {confirmed:true,status:'canceled'};
  if(!['pending_payment','awaiting_art'].includes(remote.status)||job.provider_payment_status==='paid')return {confirmed:false,status:remote.status,error:'provider_manual_cancellation_required'};
  await client.cancelOrder(remote.public_code||job.provider_order_code||job.provider_order_id);
  remote=await readYouDrawCancellationOrder(client,job,validate);
  return remote.status==='canceled'?{confirmed:true,status:'canceled'}:{confirmed:false,status:remote.status,error:'provider_confirmation_pending'};
 }catch(e){return {confirmed:false,error:Number.isInteger(e?.status)?'provider_http_'+e.status:'provider_cancellation_unverified'};}
}
