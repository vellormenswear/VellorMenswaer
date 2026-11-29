import {createHmac,timingSafeEqual} from 'node:crypto';
// Verify exact received bytes before parsing or processing any data.
const TYPES=new Set(['webhook.test','order.created','order.status_changed','order.tracking_updated','payment.paid','payment.expired']);
export function verifyYouDrawWebhook({rawBody,secret,timestamp,signature,now=Date.now()}){
 if(!Buffer.isBuffer(rawBody)||typeof secret!=='string'||!secret||!/^\d{10,}$/.test(timestamp||'')||!/^v1=[a-f0-9]{64}$/.test(signature||''))return false;
 const seconds=Number(timestamp);if(!Number.isSafeInteger(seconds)||Math.abs(now/1000-seconds)>300)return false;
 const expected=createHmac('sha256',secret).update(timestamp+'.').update(rawBody).digest();
 return timingSafeEqual(expected,Buffer.from(signature.slice(3),'hex'));
}
export function parseYouDrawDelivery({rawBody,headers,secret,now}){
 const timestamp=headers.get('x-youdraw-timestamp'),signature=headers.get('x-youdraw-signature');
 if(!verifyYouDrawWebhook({rawBody,secret,timestamp,signature,now}))throw new Error('Assinatura YouDraw inválida.');
 const delivery=headers.get('x-youdraw-delivery'),type=headers.get('x-youdraw-event');
 if(!delivery||!TYPES.has(type))throw new Error('Evento YouDraw inválido.');
 const event=JSON.parse(rawBody.toString('utf8'));
 if(!event||typeof event.id!=='string'||!event.id||event.type!==type||typeof event.data!=='object'||!event.data)throw new Error('Evento YouDraw inválido.');
 return {delivery,event};
}
