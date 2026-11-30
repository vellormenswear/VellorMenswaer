// Customer cancellation and supplier cancellation are distinct operations.
// Never claim that the provider canceled unless its own verified read confirms it.
export async function reconcileYouDrawCancellation(job,{client,validate,ensure}){
 const reference=job.provider_order_code||job.provider_order_id;
 const unpaidStages=['pending_payment','awaiting_art'];
 const knownUnpaid=unpaidStages.includes(job.provider_order_status)&&!job.provider_paid_at&&!['paid','processing'].includes(job.provider_payment_status);
 const read=async()=>{
  let result;
  try{result=await client.order(reference)}catch(e){
   if(e?.status!==404||reference===job.provider_order_id)throw e;
   result=await client.order(job.provider_order_id);
  }
  return validate(result?.data,job.request_payload,job.provider_order_id);
 };
 let remote;
 try{remote=await read()}catch(e){
  if(e?.status===404&&knownUnpaid&&!job.provider_payment_id)return {confirmed:false,code:'cancel_reconciliation_pending'};
  throw e;
 }
 if(remote.status==='canceled')return {confirmed:true};
 ensure(unpaidStages.includes(remote.status)&&!job.provider_paid_at&&!['paid','processing'].includes(job.provider_payment_status),'A YouDraw não cancela pedidos pagos ou em produção pela API. Solicite o cancelamento ao fornecedor.',409);
 try{await client.cancelOrder(remote.public_code||reference)}catch(e){
  if(![404,409,422,503].includes(e?.status))throw e;
 }
 try{remote=await read()}catch(e){
  if(e?.status===404&&knownUnpaid&&!job.provider_payment_id)return {confirmed:false,code:'cancel_reconciliation_pending'};
  throw e;
 }
 if(remote.status==='canceled')return {confirmed:true};
 ensure(unpaidStages.includes(remote.status),'A YouDraw já alterou a situação do pedido. Consulte o fornecedor antes de cancelar.',409);
 return {confirmed:false,code:'cancel_reconciliation_pending'};
}
