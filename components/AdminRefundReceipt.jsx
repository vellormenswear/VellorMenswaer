'use client';
import {useState,useRef} from 'react';
import Field from '@/components/Field';
import {refundReceiptState,receiptAmount} from '@/lib/admin-refund-receipt.mjs';
const money=n=>Number((n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export default function AdminRefundReceipt({order,info,onConfirm}){
 const [reference,setReference]=useState(''),[value,setValue]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');const lock=useRef(false);
 const state=refundReceiptState(order,info);
 if(!state.visible)return null;
 const card=info?.payment_method==='credit_card';
 async function submit(e){e.preventDefault();if(!state.canConfirm||lock.current)return;
 const ref=reference.trim(),amount=receiptAmount(value);
 if(ref.length<8||ref.length>150){setError('Informe a referência do comprovante de estorno.');return;}
 if(amount!==state.expected){setError('O valor não corresponde à cobrança a estornar.');return;}
 if(!confirm('Conferi o comprovante oficial e confirmo a devolução de '+money(amount)+' pelo meio de pagamento original. O cliente será notificado.'))return;
 lock.current=true;setBusy(true);setError('');
 try{await onConfirm({id:order.id,reference:ref,amount_cents:amount,confirmed:true});}finally{lock.current=false;setBusy(false);}
 }
 return <div className="card"><h3>{state.requested?'Comprovante de devolução Pix':'Estorno pendente'}</h3><p>{state.requested?'Conclua o cancelamento do pedido antes de registrar o estorno.':'Realize a devolução no aplicativo ou conta web da InfinitePay. Confirme o comprovante antes de registrar.'}</p>{state.identified?<><p>Transação: {info.transaction_nsu} · Valor a devolver: {money(state.expected)}</p>{card&&info.group_count>1&&<p>Cartão: confirme o estorno integral somente após cancelar todos os pedidos desta cobrança ({info.canceled_count}/{info.group_count}).</p>}<form onSubmit={submit}><div className="formgrid"><Field label={card?'ID / referência do comprovante de estorno':'ID do comprovante de devolução Pix'} name="refund-reference" value={reference} maxLength={150} onChange={setReference} required/><Field label="Valor efetivamente devolvido (R$)" name="refund-value" value={value} inputMode="decimal" onChange={setValue} required/></div>{error&&<p role="alert" className="small">{error}</p>}<button type="submit" className="btn gold" disabled={!state.canConfirm||busy}>CONFIRMAR ESTORNO REALIZADO</button></form></>:<p>Concilie no provedor original. Nenhum estorno foi registrado.</p>}</div>
}
