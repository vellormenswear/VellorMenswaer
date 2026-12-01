'use client';
import {useRef,useState} from 'react';
import {showRefundReceipt} from '@/lib/admin-pix-refund-flow.mjs';
import {adminOrderFinancialState} from '@/lib/admin-order-filters.mjs';
const money=n=>Number((n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const reasons=['Solicitação do cliente','Produto indisponível','Problema com fornecedor','Erro operacional','Outro motivo'];
export default function AdminOrderActions({order,info,actions,onCancel,onRefund}){
 const [mode,setMode]=useState(''),[reason,setReason]=useState(reasons[0]),[other,setOther]=useState(''),[reference,setReference]=useState(''),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false);
 const financial=adminOrderFinancialState(order);
 const canCancel=actions?.cancel??(['paid','processing','packing','cancel_requested','payment_failed','awaiting_payment'].includes(order.status)&&!['refunded','partial_refund','refund_review'].includes(financial));
 const canRefund=actions?.refund??(showRefundReceipt(order,info)&&!['refunded','partial_refund','refund_review'].includes(financial));
 const refundAmount=actions?.refund_amount_cents??(info?.payment_method==='credit_card'?info.total_cents:order.total_cents);
 const cardBlocked=actions?.card_blocked??(info?.payment_method==='credit_card'&&info.canceled_count!==info.group_count);
 const why=reason===reasons[4]?other.trim():reason;
 const canSubmit=mode==='cancel'?canCancel&&why.length>=5&&why.length<=400:canRefund&&!!info&&!cardBlocked&&reference.trim().length>=8&&reference.trim().length<=150&&checked&&Number.isSafeInteger(Number(refundAmount))&&Number(refundAmount)>0;
 function begin(next){setMode(next);setError('');setChecked(false);}
 async function submit(event){event.preventDefault();if(lock.current||!canSubmit)return;lock.current=true;setBusy(true);setError('');try{
  const result=mode==='cancel'?await onCancel(why):await onRefund(reference.trim(),Number(refundAmount));
  if(result){setMode('');setChecked(false)}else setError('A operação não foi concluída. Confira a mensagem do servidor e o estado atualizado antes de tentar novamente.');
 }catch{setError('Não foi possível confirmar a operação. Consulte novamente o pedido antes de repetir.')}finally{lock.current=false;setBusy(false)}}
 if(financial==='refunded')return <div className="card"><h3>Estorno concluído</h3><p>Devolução registrada. Nenhum novo estorno deve ser realizado.</p></div>;
 if(['refund_review','partial_refund'].includes(financial))return <div className="card"><h3>{financial==='partial_refund'?'Estorno parcial':'Revisão financeira necessária'}</h3><p>Confira os pagamentos e comprovantes registrados na InfinitePay. Não faça outra devolução sem conciliar os valores já devolvidos.</p><a className="tiny" href="https://www.infinitepay.io/" target="_blank" rel="noopener noreferrer">ABRIR INFINITEPAY</a></div>;
 if(!canCancel&&!canRefund&&!info?.refund_notice&&!actions?.blocked_reason&&!cardBlocked)return null;
 return <div className="card"><h3>Cancelamento e estorno</h3>
  {info?.refund_notice&&<p role="status"><strong>Aviso de estorno recebido da integração.</strong> A notificação não é autenticada; confira a devolução no provedor antes de registrar. Em cobrança com vários pedidos, verifique o valor correspondente.</p>}
  {actions?.blocked_reason&&<p>{actions.blocked_reason}</p>}{cardBlocked&&!canRefund&&<p>Cartão: cancele todos os pedidos da cobrança antes de confirmar o estorno ({info.canceled_count}/{info.group_count}).</p>}
  {canCancel&&<p>Interrompa o pedido e bloqueie repasses ainda não realizados.</p>}
  {canRefund&&<><p>Devolução pela InfinitePay: <strong>{money(refundAmount)}</strong>{info?.transaction_nsu?' · Transação '+info.transaction_nsu:''}</p><p><a className="tiny" href="https://www.infinitepay.io/" target="_blank" rel="noopener noreferrer">ABRIR INFINITEPAY</a></p>{cardBlocked&&<p>Cartão: cancele todos os pedidos desta cobrança antes de confirmar ({info.canceled_count}/{info.group_count}).</p>}{!info&&<p>Pagamento não identificado. Concilie no provedor original.</p>}</>}
  {!mode&&<div className="flexrow">{canCancel&&<button type="button" className="btn ghost danger" onClick={()=>begin('cancel')}>CANCELAR PEDIDO</button>}{canRefund&&info&&<button type="button" className="btn gold" disabled={cardBlocked} onClick={()=>begin('refund')}>CONFIRMAR ESTORNO REALIZADO</button>}</div>}
  {mode&&<form onSubmit={submit} className="formgrid" aria-label={mode==='cancel'?'Confirmar cancelamento':'Registrar estorno'}>
   {mode==='cancel'?<><label className="field"><span>Motivo do cancelamento</span><select value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}>{reasons.map(x=><option key={x}>{x}</option>)}</select></label>{reason===reasons[4]&&<label className="field"><span>Descreva o motivo</span><textarea value={other} minLength={5} maxLength={400} required disabled={busy} onChange={e=>setOther(e.target.value)}/></label>}<p>O cancelamento não devolve o dinheiro automaticamente.</p></>:<>
    {order.status==='cancel_requested'&&<p>O pedido será cancelado antes de registrar a devolução Pix já efetuada.</p>}
    <p>Valor a conciliar: <strong>{money(refundAmount)}</strong>. Se o valor efetivamente devolvido for diferente, não confirme.</p>
    <label className="field"><span>Referência do comprovante oficial de estorno</span><input value={reference} minLength={8} maxLength={150} required disabled={busy} onChange={e=>setReference(e.target.value)}/></label>
    <label><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)}/> Conferi o comprovante oficial e o valor integral devolvido pelo meio de pagamento original.</label>
   </>}
   {error&&<p role="alert">{error}</p>}
   <div className="flexrow"><button type="submit" className="btn gold" disabled={busy||!canSubmit}>{busy?'SALVANDO…':mode==='cancel'?'CONFIRMAR CANCELAMENTO':'REGISTRAR ESTORNO'}</button><button type="button" className="tiny" disabled={busy} onClick={()=>{setMode('');setError('')}}>Voltar</button></div>
  </form>}
 </div>
}
