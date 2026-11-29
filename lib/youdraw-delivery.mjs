import {parseYouDrawDelivery} from './youdraw-webhook.mjs';
export const MAX_BODY_BYTES=1024*1024;
const safeRef=value=>typeof value==='string'&&value.length>0&&value.length<=200&&!/[\x00-\x1f]/.test(value)?value:null;
export async function rawDeliveryBody(req){
 const declared=req.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_BODY_BYTES))throw new RangeError('Evento excede limite.');
 if(!req.body)throw new TypeError('Evento ausente.');
 const reader=req.body.getReader(),chunks=[];let bytes=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BODY_BYTES){await reader.cancel();throw new RangeError('Evento excede limite.');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return Buffer.concat(chunks);
}
export async function acceptYouDrawDelivery(req,{secret,query,now}){
 if(!secret)return {status:503,body:{error:'Webhook indisponível.'}};
 let payload;
 try{const rawBody=await rawDeliveryBody(req);payload=parseYouDrawDelivery({rawBody,headers:req.headers,secret,now});}
 catch(e){return {status:e instanceof RangeError?413:400,body:{error:'Evento inválido.'}};}
 const {delivery,event}=payload;
 if(!safeRef(delivery)||!safeRef(event.id))return {status:400,body:{error:'Identificadores inválidos.'}};
 if(event.type==='webhook.test')return {status:200,body:{received:true,test:true}};
 const order=event.data.order,payment=event.data.payment;
 // Store only reconciliation references, never customer addresses, documents, or a raw payload.
 const values=[delivery,event.id,event.type,safeRef(order?.public_code)||safeRef(order?.id)||safeRef(payment?.order_id),safeRef(order?.external_reference),safeRef(payment?.id)];
 try{
  const r=await query('INSERT INTO youdraw_event_inbox(delivery_id,event_id,event_type,order_ref,external_ref,payment_ref) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING delivery_id',values);
  return {status:200,delivery,body:{received:true,duplicate:r.rowCount===0}};
 }catch{return {status:503,body:{error:'Recebimento temporariamente indisponível.'}};}
}
