import {normalizeRecipientCpf,youdrawShipping} from './youdraw-rules.mjs';
const required=(v,max=255)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const cents=(v)=>Number.isSafeInteger(v)&&v>=0;
const check=(ok,code)=>{if(!ok)throw new Error(code)};
export function aggregateSourceItems(lines){
 check(Array.isArray(lines)&&lines.length>0,'missing_items');
 const m=new Map();
 for(const l of lines){
  check(required(l.source_sku)&&Number.isSafeInteger(l.qty)&&l.qty>0,'invalid_source_item');
  const n=(m.get(l.source_sku)||0)+l.qty;
  check(n<=999,'invalid_quantity');m.set(l.source_sku,n);
 }
 return [...m].map(([sku,quantity])=>({sku,quantity}));
}
export function buildYouDrawOrder({externalReference,recipient,cpf,email,phone,lines}){
 check(required(externalReference),'invalid_external_reference');
 const document=normalizeRecipientCpf(cpf);check(document,'invalid_recipient_cpf');
 const postal_code=String(recipient?.cep??'').replace(/-/g,'');
 const address={postal_code,street:recipient?.street,number:recipient?.number,neighborhood:recipient?.neighborhood,city:recipient?.city,state:recipient?.state};
 check(/^\d{8}$/.test(postal_code)&&required(address.street)&&required(address.number,20)&&required(address.neighborhood)&&required(address.city)&&required(address.state,60)&&required(recipient?.recipient),'invalid_recipient_address');
 if(recipient.complement){check(required(recipient.complement),'invalid_complement');address.complement=recipient.complement;}
 const customer={name:recipient.recipient,document,address};
 if(email){check(required(email)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'invalid_email');customer.email=email;}
 if(phone){check(required(phone,30),'invalid_phone');customer.phone=phone;}
 return {external_reference:externalReference,customer,items:aggregateSourceItems(lines)};
}
export async function quoteYouDrawGroup(client,postalCode,lines){
 const items=aggregateSourceItems(lines);
 const data=(await client.shippingQuote(postalCode,items))?.data;
 check(data?.currency==='BRL'&&cents(data.amount_cents)&&Number.isSafeInteger(data.delivery_days)&&data.delivery_days>=0&&data.destination?.postal_code===postalCode.replace(/-/g,''),'invalid_shipping_quote');
 return {...youdrawShipping(lines,data.amount_cents),delivery_days:data.delivery_days};
}
function sameItems(expected,actual){
 if(!Array.isArray(actual))return false;
 const a=new Map(expected.map(i=>[i.sku,i.quantity])),b=new Map();
 for(const l of actual){if(!required(l?.sku)||!Number.isSafeInteger(l.quantity)||l.quantity<1)return false;b.set(l.sku,(b.get(l.sku)||0)+l.quantity);}
 return a.size===b.size&&[...a].every(([k,v])=>b.get(k)===v);
}
export function validateYouDrawOrder(data,payload,priorId){
 check(required(data?.id)&&required(data.public_code)&&data.channel==='api'&&data.external_reference===payload.external_reference&&(!priorId||data.id===priorId)&&sameItems(payload.items,data.items),'order_identity_mismatch');
 const a=data.amounts;check(a?.currency==='BRL'&&cents(a.subtotal_cents)&&cents(a.shipping_cents)&&cents(a.total_cents)&&a.total_cents>0&&a.subtotal_cents+a.shipping_cents===a.total_cents,'invalid_order_amount');
 return data;
}
export function validateYouDrawPayment(data,order,priorPaymentId,{environment='live'}={}){
 check(required(data?.id)&&(!priorPaymentId||data.id===priorPaymentId)&&data.order_id===order.id&&data.method==='pix'&&data.environment===environment&&data.livemode===(environment==='live')&&data.currency==='BRL'&&data.amount_cents===order.amounts.total_cents&&['processing','pending','paid','expired','canceled','failed'].includes(data.status),'payment_identity_mismatch');
 if(data.status==='paid')check(typeof data.paid_at==='string'&&Number.isFinite(Date.parse(data.paid_at)),'invalid_paid_at');
 return data;
}
export function paymentSnapshot(data,now=Date.now()){
 const expiry=typeof data.pix?.expires_at==='string'&&Number.isFinite(Date.parse(data.pix.expires_at))?data.pix.expires_at:null;
 const code=data.status==='pending'&&expiry&&Date.parse(expiry)>now&&required(data.pix?.copy_paste,8192)?data.pix.copy_paste:null;
 return {id:data.id,status:data.status,paid_at:data.status==='paid'?data.paid_at:null,code,expires_at:expiry};
}
// One durable order key and one durable payment key. Never invent a new one on a retry.
// Persist the provider order BEFORE creating its Pix. Only a verified provider read confirms payment.
export async function advanceYouDrawJob(job,{client,saveOrder,savePayment,environment='live'}){
 const payload=job.request_payload;
 let order;
 if(job.provider_order_id)order=validateYouDrawOrder((await client.order(job.provider_order_code||job.provider_order_id))?.data,payload,job.provider_order_id);
 else order=validateYouDrawOrder((await client.createOrder(payload,job.order_key))?.data,payload);
 if(job.provider_amount_cents!=null&&job.provider_amount_cents!==order.amounts.total_cents)throw Error('provider_amount_changed');
 await saveOrder(order);
 if(job.provider_payment_status==='paid')return {order,confirmed:true};
 if(!job.provider_payment_id&&job.previous_expired_payment_id){
  const prior=validateYouDrawPayment((await client.payment(job.previous_expired_payment_id))?.data,order,job.previous_expired_payment_id,{environment});
  if(prior.status==='paid'){await savePayment(paymentSnapshot(prior),order);return {order,confirmed:true,payment_status:'paid'};}
  check(prior.status==='expired','previous_payment_not_terminal');
 }
 // Artwork or canceled orders cannot generate charges. Never mark paid based solely on order status.
 if(!job.provider_payment_id&&order.status!=='pending_payment')return {order,confirmed:false};
 const data=job.provider_payment_id?(await client.payment(job.provider_payment_id))?.data:(await client.createPix(order.public_code,job.pix_key))?.data;
 const payment=validateYouDrawPayment(data,order,job.provider_payment_id,{environment});
 const snapshot=paymentSnapshot(payment);
 await savePayment(snapshot,order);
 return {order,confirmed:payment.status==='paid',payment_status:payment.status};
}
