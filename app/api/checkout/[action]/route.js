import {requireUser,getUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {recipientSnapshot} from '@/lib/address-recipient.mjs';
import {normalizeRecipientCpf} from '@/lib/youdraw-rules.mjs';
import {after} from 'next/server';
import {quoteCart} from '@/lib/commerce';
import {ok,fail,body,originGuard,HttpError,uuid,ensure} from '@/lib/http';
import {limitRequest} from '@/lib/rate-limit';
import {recordCheckoutEvent,safeTraceId} from '@/lib/checkout-trace';
export const runtime='nodejs';export const dynamic='force-dynamic';
function scheduleTrace(event){after(async()=>{try{await recordCheckoutEvent(event)}catch{console.warn('[checkout.trace] diagnostic unavailable')}})}
export async function POST(req,{params}){
 let tid=null;
 try{
  originGuard(req);const {action}=await params;
  if(action==='create')throw new HttpError(410,'Checkout antigo desativado. Finalize a compra pelo carrinho da VELLOR.');
  if(action==='freight-preview'){
   const x=await body(req);await limitRequest(req,'quote');
   ensure(typeof x.cep==='string'&&/^\d{5}-?\d{3}$/.test(x.cep),'Informe um CEP válido de 8 dígitos.');
   const cep=x.cep.replace('-','');
   const q=await quoteCart(x.items,'',{address:{cep},includeInternal:true,userId:(await getUser(req))?.id||null});
   const other=Object.values(q._shipping_by_supplier||{}).filter(v=>v&&!v.superfrete);
   const extra=other.reduce((n,v)=>n+(v.customer_shipping_cents||0),0);
   const otherDays=Math.max(0,...other.map(v=>v.delivery_days||0));
   const options=q.shipping_options?q.shipping_options.options.map(o=>({
    service_name:o.service_name,shipping_cents:o.shipping_cents+extra,
    delivery_days_min:Math.max(o.delivery_days_min,otherDays),
    delivery_days_max:Math.max(o.delivery_days_max,otherDays)
   })):q.shipping_cents!==null?[{service_name:q.requires_shipping_quote?'Entrega':'Frete incluído',shipping_cents:q.shipping_cents,
    delivery_days_min:q.delivery_days??null,delivery_days_max:q.delivery_days??null}]:[];
   ensure(options.length>0,'Não foi possível consultar o frete. Tente novamente.',503);
   return ok({options});
  }
  if(action!=='quote')throw new HttpError(404,'Ação inválida.');
  const x=await body(req);await limitRequest(req,'quote');tid=safeTraceId(x.trace_id);
  scheduleTrace({trace_id:tid,stage:'cart.quote.server_received',code:'QUOTE_RECEIVED',metadata:{item_count:Array.isArray(x.items)?x.items.length:0}});
  let address=null,recipientCpfSaved=false,userId=null;
  if(x.address_id){const u=await requireUser(req);userId=u.id;ensure(uuid(x.address_id),'Endereço inválido.');const r=await sql('SELECT * FROM addresses WHERE id=$1 AND user_id=$2',[x.address_id,u.id]);ensure(r.rowCount,'Endereço não encontrado.',404);address=recipientSnapshot(r.rows[0],u.full_name);const saved=await sql('SELECT cpf FROM youdraw_recipient_documents WHERE address_id=$1 AND recipient_name=$2',[address.id,address.recipient]);recipientCpfSaved=Boolean(normalizeRecipientCpf(saved.rows[0]?.cpf));}
  if(!userId)userId=(await getUser(req))?.id||null;
  const quoted=await quoteCart(x.items,x.coupon,{address,userId,shippingService:x.shipping_service});
  quoted.recipient_cpf_saved=recipientCpfSaved;
  scheduleTrace({trace_id:tid,stage:'cart.quote.server_success',level:'success',code:'QUOTE_OK',metadata:{amount_cents:quoted.total_cents}});
  return ok({quote:quoted});
 }catch(e){if(tid)scheduleTrace({trace_id:tid,stage:'cart.quote.server_failed',level:'error',code:e?.code||'QUOTE_ERROR',http_status:e?.status||500,message:e?.message});return fail(e)}
}
