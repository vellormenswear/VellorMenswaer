// Preserve the original receipt dialog and financial confirmation.
export function needsCancelBeforeReceipt(order,info){
 return order?.status==='cancel_requested'&&order?.payment_status==='approved'&&info?.payment_method==='pix';
}
export function showRefundReceipt(order,info){
 return (order?.status==='canceled'&&['approved','refund_pending','refund_failed'].includes(order?.payment_status))||needsCancelBeforeReceipt(order,info);
}
export async function submitRefundReceipt({order,info,payload,post}){
 if(needsCancelBeforeReceipt(order,info)){
  const canceled=await post('cancel-order',{id:payload.id,reason:'Cancelamento solicitado; devolução Pix conferida pelo administrador.'});
  if(!canceled?.canceled||!canceled?.refund_pending)return {confirmed:false,canceled:false};
 }
 const result=await post('confirm-refund',payload);
 return {confirmed:result?.refunded===true,canceled:true};
}
