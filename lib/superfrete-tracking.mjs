import {createHmac,timingSafeEqual} from 'node:crypto';
import {SNECKERS_ORIGIN,SUPERFRETE_CARRIERS,superfreteCarrierName} from './superfrete-config.mjs';
const BASE=Object.freeze({production:'https://api.superfrete.com',sandbox:'https://sandbox.superfrete.com'});
const rank=Object.freeze({pending:0,released:1,posted:2,delivered:3});
const carriers=SUPERFRETE_CARRIERS;
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const text=v=>typeof v==='string'?v.trim():'';
const clean=v=>text(String(v??'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const digits=v=>String(v??'').replace(/\D/g,'');
export const validLabelId=id=>typeof id==='string'&&id.length>0&&id.length<=200&&/^[A-Za-z0-9_-]+$/.test(id);
export const isPosted=label=>['posted','delivered'].includes(label?.status)&&!!label.posted_at;
export class SuperFreteTrackingError extends Error{constructor(status){super('SuperFrete: não foi possível consultar a etiqueta.');this.status=status}}
export function normalizeLabel(info,carrier,id){
 if(!validLabelId(id)||info?.id!==id||(!Object.hasOwn(rank,info.status)&&info.status!=='canceled')||!Object.values(carriers).includes(carrier))throw new SuperFreteTrackingError(502);
 const posted_at=date(info.posted_at),delivered_at=date(info.delivered_at);
 if(['posted','delivered'].includes(info.status)&&!posted_at)throw new SuperFreteTrackingError(502);
 return {id,carrier,status:info.status,tracking_code:text(info.tracking).slice(0,150),posted_at,delivered_at,created_at:date(info.created_at),updated_at:date(info.updated_at)};
}
export function verifyLabelRecipient(info,recipient,service,paidAt){
 const a=info?.to,created=date(info?.created_at);
 return Boolean(a&&recipient&&carriers[service]&&info.carrier===carriers[service]&&(![1,2].includes(service)||Number(info.service_id)===service)&&digits(info.from?.postal_code)===SNECKERS_ORIGIN&&
 digits(a.postal_code)===digits(recipient.cep)&&(clean(a.name)===clean(recipient.recipient)||clean(a.name)===clean(String(recipient.recipient).slice(0,32)))&&clean(a.address)===clean(recipient.street)&&clean(a.location_number)===clean(recipient.number)&&clean(a.state_abbr)===clean(recipient.state)&&clean(a.city)===clean(recipient.city)&&
 created&&paidAt&&Date.parse(created)>=Date.parse(paidAt)&&info.status!=='canceled');
}
export function createSuperFreteTrackingClient({token=process.env.SUPERFRETE_TOKEN,environment='production',fetchImpl=globalThis.fetch}={}){
 if(!text(token)||!Object.hasOwn(BASE,environment))throw new SuperFreteTrackingError(503);
 async function get(path){let r;try{r=await fetchImpl(BASE[environment]+path,{headers:{Authorization:'Bearer '+token,'User-Agent':'VellorWear (contato@vellorwear.com.br)',Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});}catch{throw new SuperFreteTrackingError(503)}if(!r.ok)throw new SuperFreteTrackingError(r.status);try{return await r.json()}catch{throw new SuperFreteTrackingError(502)}}
 return Object.freeze({
  async bind(id){if(!validLabelId(id))throw new SuperFreteTrackingError(400);const [info,list]=await Promise.all([get('/api/v0/order/info/'+encodeURIComponent(id)),get('/api/v0/me/orders?q='+encodeURIComponent(id))]);const row=Array.isArray(list?.data)?list.data.find(x=>x.order_id===id):null;if(!row)throw new SuperFreteTrackingError(404);return {label:normalizeLabel(info,row.carrier,id),info:{...info,carrier:row.carrier}};},
  async refresh(id,carrier){if(!validLabelId(id))throw new SuperFreteTrackingError(400);return normalizeLabel(await get('/api/v0/order/info/'+encodeURIComponent(id)),carrier,id);}
 });
}
export function mergeLabel(old,next){
 if(old.id!==next.id||old.carrier!==next.carrier)throw new SuperFreteTrackingError(409);
 if(old.status==='canceled'||(isPosted(old)&&next.status==='canceled')||(rank[next.status]??-1)<(rank[old.status]??-1)&&next.status!=='canceled')return old;
 return {...old,...next,tracking_code:next.tracking_code||old.tracking_code,posted_at:old.posted_at||next.posted_at,delivered_at:old.delivered_at||next.delivered_at};
}
export function summarizeLabels(labels){
 const allPosted=labels.length>0&&labels.every(isPosted),allDelivered=allPosted&&labels.every(l=>l.status==='delivered'),dates=labels.filter(isPosted).map(l=>l.posted_at).sort(),deliveryDates=labels.map(l=>l.delivered_at).filter(Boolean).sort();
 return {allPosted,allDelivered,posted_at:dates[0]||null,delivered_at:allDelivered&&deliveryDates.length===labels.length?deliveryDates.at(-1):null};
}
export function publicLabels(labels){
 return labels.map(l=>({carrier:superfreteCarrierName(l.carrier),status:l.status,tracking_code:l.tracking_code||null,tracking_url:l.tracking_code?'https://rastreio.superfrete.com/#/tracking/'+encodeURIComponent(l.tracking_code):null}));
}
export function verifySuperFreteWebhook(bytes,signature,secret){
 if(typeof secret!=='string'||!secret||typeof signature!=='string'||! /^[a-f0-9]{64}$/i.test(signature))return false;
 const expected=createHmac('sha256',secret).update(bytes).digest();
 return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
