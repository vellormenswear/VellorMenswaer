import {createHash} from 'node:crypto';
import {sql} from '@/lib/db';
import {ok,fail,ensure,body} from '@/lib/http';
import {limitRequest} from '@/lib/rate-limit';
import {infinitepayConfigured,safeInfiniteRef} from '@/lib/infinitepay.mjs';
import {reconcileInfinitepayBatch} from '@/lib/infinitepay-reconcile';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
// InfinitePay nao assina webhook. NENHUM aviso isolado confirma pagamento.
// A unica fonte de aprovacao e POST /payment_check autenticado no servidor.
export async function POST(req){try{
 ensure(infinitepayConfigured(process.env),'Integracao desativada.',503);
 const event=await body(req,50000);
 const orderNsu=String(event?.order_nsu||'');
 const transaction=String(event?.transaction_nsu||'');
 const slug=String(event?.invoice_slug||event?.slug||'');
 ensure(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(orderNsu)
  &&safeInfiniteRef(transaction)&&safeInfiniteRef(slug),'Evento sem referencias validas.',400);
 const eventType=String(event?.event||event?.type||'paid').slice(0,40);
 const found=await sql('SELECT checkout_batch_id,transaction_nsu,invoice_slug,status FROM infinitepay_checkout_batches WHERE order_nsu=$1',[orderNsu]);
 if(!found.rowCount)return ok({ignored:'not_managed'});
 await limitRequest(req,'paymentWebhook');
 if(!['paid','settled','created','refunded','canceled','payment_failed'].includes(eventType))return ok({ignored:'unsupported_event'});
 const batch=found.rows[0];
 if((batch.transaction_nsu&&batch.transaction_nsu!==transaction)||(batch.invoice_slug&&batch.invoice_slug!==slug))return ok({ignored:'reference_mismatch'});
 // An unsigned refund event cannot change any financial or operational state.
 const key=createHash('sha256').update(orderNsu+'|'+transaction+'|'+slug+'|'+eventType).digest('hex');
 const logged=await sql("INSERT INTO infinitepay_webhook_events(event_key,order_nsu,event_type) VALUES($1,$2,$3) ON CONFLICT(event_key) DO UPDATE SET event_type=EXCLUDED.event_type RETURNING status",[key,orderNsu,eventType]);
 if(['processed','requires_review'].includes(logged.rows[0]?.status))return ok({duplicate:true});
 if(['refunded','canceled','payment_failed'].includes(eventType)){
  // Sem assinatura, uma mensagem externa nao pode cancelar ou estornar um pedido real.
  await sql("UPDATE infinitepay_webhook_events SET status='requires_review',processed_at=now() WHERE event_key=$1",[key]);
  return ok({accepted:true,requires_review:true});
 }
 if(batch.status==='refunded')return ok({ignored:'already_refunded'});
 // Mesmo que eventType=created, apenas confirma se a API oficial aprovar.
 const result=await reconcileInfinitepayBatch(found.rows[0].checkout_batch_id,{transaction_nsu:transaction,invoice_slug:slug});
 if(!result.confirmed)return ok({accepted:true,confirmed:false});
 await sql("UPDATE infinitepay_webhook_events SET status='processed',processed_at=now() WHERE event_key=$1",[key]);
 return ok({accepted:true,confirmed:true,result:result.result});
 }catch(e){return fail(e)}
}
