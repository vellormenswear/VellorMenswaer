// Display only. The provider's actual payout confirmation is authoritative.
export function payoutDisplayLabel(g){
 if(g.integration_provider==='youdraw'){
  if(g.provider_payment_status==='paid')return 'Confirmado';
  if(g.fulfillment_status==='canceled')return 'Cancelado';
  if(g.provider_payment_status==='expired')return 'Pix expirado';
  return g.last_error?'Pendente · consulta indisponível':'Pendente';
 }
 if(g.transfer_reference)return 'Confirmado';
 return ({paid:'Confirmado',preparing:'Confirmado',shipped:'Confirmado',delivered:'Confirmado',canceled:'Cancelado',awaiting_payout:'Pendente'})[g.fulfillment_status]||'Em acompanhamento';
}
