import {request as httpsRequest} from 'node:https';
// SuperFrete REST API: quote only; no label purchase, wallet movement or order mutation.
// Official contract: https://developers.superfrete.com/guias/frete
const BASES=Object.freeze({production:'https://api.superfrete.com',sandbox:'https://sandbox.superfrete.com'});
const SERVICES=new Set([1,2,17,3,31,33]);
export class SuperFreteError extends Error{
 constructor(status){super('SuperFrete: falha na cotação ('+status+').');this.status=status;}
}
function cep(v){const s=typeof v==='string'?v.replace(/[.\s-]/g,''):'';if(!/^\d{8}$/.test(s))throw new TypeError('CEP inválido.');return s;}
function positive(v){if(typeof v!=='number'||!Number.isFinite(v)||v<=0)throw new TypeError('Peso e dimensões reais são necessários.');return v;}
function product(p){if(!Number.isSafeInteger(p?.quantity)||p.quantity<1)throw new TypeError('Quantidade inválida.');return {quantity:p.quantity,weight:positive(p.weight),height:positive(p.height),width:positive(p.width),length:positive(p.length)};}
function cents(v){if(typeof v!=='number'&&!(typeof v==='string'&&/^\d+(?:\.\d{1,2})?$/.test(v)))return null;const n=Number(v),c=Math.round(n*100);return Number.isSafeInteger(c)&&c>=0&&Math.abs(n*100-c)<1e-6?c:null;}
// Bypass framework-patched fetch and its request instrumentation for this fixed HTTPS API.
function directCalculatorFetch(url,options){
 return new Promise((resolve,reject)=>{
  const req=httpsRequest(url,{method:options.method,headers:options.headers,signal:options.signal},res=>{
   const chunks=[];let length=0;
   res.on('data',chunk=>{length+=chunk.length;if(length>1024*1024){req.destroy(new Error('response_too_large'));return;}chunks.push(chunk);});
   res.on('error',reject);
   res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})));
  });
  req.on('error',reject);req.end(options.body);
 });
}
function classifyRejection(details){
 const message=[details?.message,details?.error,typeof details==='string'?details:''].filter(v=>typeof v==='string').join(' ').toLowerCase();
 if(/cep|postal|zip/.test(message))return 'postal_code';
 if(/token|auth|bearer|credential/.test(message))return 'authentication';
 if(/peso|weight|dimens|package|embalagem/.test(message))return 'package';
 if(/user.agent|header|content.type|json|body/.test(message))return 'request_format';
 if(/service|serviço|transportadora|carrier/.test(message))return 'carrier';
 return 'unclassified';
}
export function createSuperFreteClient({token=process.env.SUPERFRETE_TOKEN,environment='production',fetchImpl=directCalculatorFetch}={}){
 if(typeof token!=='string'||!token.trim()){const e=new SuperFreteError(503);e.reason='credential_missing';throw e;}
 if(!Object.hasOwn(BASES,environment)){const e=new SuperFreteError(503);e.reason='invalid_environment';throw e;}
 return Object.freeze({async quote({from,to,services,products,package:parcel,options}){
  if(!Array.isArray(services)||!services.length||services.some(s=>!SERVICES.has(s)))throw new TypeError('Serviços de frete inválidos.');
  if(Boolean(parcel)===Boolean(products))throw new TypeError('Informe caixa ou produtos.');
  if(products&&(!Array.isArray(products)||!products.length))throw new TypeError('Produtos para cotação ausentes.');
  const body={from:{postal_code:cep(from)},to:{postal_code:cep(to)},services:[...new Set(services)].join(','),...(parcel?{package:{weight:positive(parcel.weight),height:positive(parcel.height),width:positive(parcel.width),length:positive(parcel.length)}}:{products:products.map(product)})};
  if(options!==undefined){
   if(!options||typeof options!=='object'||Array.isArray(options)||typeof options.own_hand!=='boolean'||typeof options.receipt!=='boolean'||typeof options.use_insurance_value!=='boolean'||cents(options.insurance_value)===null)throw new TypeError('Opções de envio inválidas.');
   body.options={own_hand:options.own_hand,receipt:options.receipt,use_insurance_value:options.use_insurance_value,insurance_value:Number(options.insurance_value)};
  }
  let response;
  try{response=await fetchImpl(BASES[environment]+'/api/v0/calculator',{method:'POST',headers:{Authorization:'Bearer '+token.trim(),'User-Agent':'VellorWear (contato@vellorwear.com.br)','Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000),redirect:'error',cache:'no-store'});}catch{const e=new SuperFreteError(503);e.reason='network_failure';throw e;}
  if(!response.ok){const e=new SuperFreteError(response.status);e.reason='http_failure';const details=await response.json().catch(()=>null);const fields=details?.errors&&typeof details.errors==='object'?Object.keys(details.errors):[];e.fields=fields.filter(k=>/^(from|to|services|package|products|options|freight|package_dimensions_sum_or_weight)(\.[a-z0-9_]+)*$/i.test(k));console.warn('[superfrete.http.rejected]',{status:e.status,fields:e.fields,reason_class:classifyRejection(details),same_route:body.from.postal_code===body.to.postal_code,package:body.package||null,service_ids:services});throw e;}
  let rows;try{rows=await response.json()}catch{throw new SuperFreteError(502);}
  if(!Array.isArray(rows))throw new SuperFreteError(502);
  // Do not invent a service, price, package or duration; discard provider-rejected rows.
  const quotes=[];
  for(const q of rows){
   if(!q||q.has_error===true||Boolean(q.error)||!services.includes(Number(q.id))||typeof q.name!=='string'||!q.name.trim())continue;
   const amount=cents(q.price),days=q.delivery_time;
   if(amount===null||!Number.isSafeInteger(days)||days<0||!Array.isArray(q.packages)||!q.packages.length)continue;
   const packages=q.packages.map(p=>({format:typeof p?.format==='string'?p.format:null,weight:Number(p?.weight),height:Number(p?.dimensions?.height),width:Number(p?.dimensions?.width),length:Number(p?.dimensions?.length)}));
   if(packages.some(p=>!p.format||[p.weight,p.height,p.width,p.length].some(v=>!Number.isFinite(v)||v<=0)))continue;
   quotes.push({service_id:Number(q.id),service_name:q.name,shipping_cents:amount,delivery_days:days,packages});
  }
  if(!quotes.length){const e=new SuperFreteError(422);e.reason='no_valid_services';console.warn('[superfrete.quote.rejected]',{response_count:rows.length,services:rows.filter(q=>q&&services.includes(Number(q.id))).map(q=>({id:Number(q.id),has_error:q.has_error===true,valid_price:cents(q.price)!==null,valid_days:Number.isSafeInteger(q.delivery_time),package_count:Array.isArray(q.packages)?q.packages.length:null}))});throw e;}
  return quotes;
 }});
}
