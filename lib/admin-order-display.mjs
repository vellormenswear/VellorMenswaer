// Display only. The provider's actual payout confirmation is authoritative.
export function payoutDisplayLabel(g){
 if(g.fulfillment_status==='canceled'||['canceled','refunded'].includes(g.order_status)||['refund_pending','refund_failed','partial_refund','refunded'].includes(g.order_payment_status)){
  return g.provider_payment_status==='paid'||g.transfer_reference?'Efetuado · conciliar recuperação':'Bloqueado';
 }
 if(g.internal_acquisition)return ({awaiting_payout:'Aguardando aquisição',preparing:'Em separação',shipped:'Enviado',delivered:'Entregue'})[g.fulfillment_status]||'Em acompanhamento';
 if(g.integration_provider==='youdraw'){
  if(g.provider_payment_status==='paid')return 'Confirmado';
  if(g.fulfillment_status==='canceled')return 'Cancelado';
  if(g.provider_payment_status==='expired')return 'Pix expirado';
  return g.last_error?'Pendente · consulta indisponível':'Pendente';
 }
 if(g.transfer_reference)return 'Confirmado';
 return ({paid:'Confirmado',preparing:'Confirmado',shipped:'Confirmado',delivered:'Confirmado',canceled:'Cancelado',awaiting_payout:'Pendente'})[g.fulfillment_status]||'Em acompanhamento';
}
