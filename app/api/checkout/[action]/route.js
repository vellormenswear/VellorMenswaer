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
