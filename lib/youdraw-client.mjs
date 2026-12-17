// Server-side transport for the documented YouDraw Commercial API v1.
// No operation is invoked merely by importing this module.
const BASE='https://api.youdraw.com.br/api/v1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class YouDrawError extends Error{
 constructor(status,requestId=null){super('YouDraw: falha na comunicação ('+status+').');this.status=status;this.requestId=requestId;}
}
function ref(value){if(typeof value!=='string'||!value.trim()||value==='.'||value==='..'||/[\x00-\x1f]/.test(value))throw new TypeError('Referência YouDraw inválida.');return encodeURIComponent(value);}
function idem(value){if(!UUID.test(value||''))throw new TypeError('Identificador persistente da operação necessário.');return value;}
function items(input){
 if(!Array.isArray(input)||!input.length)throw new TypeError('Itens YouDraw ausentes.');
 const grouped=new Map();
 for(const i of input){
  if(typeof i?.sku!=='string'||!i.sku.trim()||!Number.isSafeInteger(i.quantity)||i.quantity<1)throw new TypeError('SKU ou quantidade YouDraw inválidos.');
  const qty=(grouped.get(i.sku)||0)+i.quantity;if(!Number.isSafeInteger(qty))throw new TypeError('Quantidade inválida.');grouped.set(i.sku,qty);
 }
 return [...grouped].map(([sku,quantity])=>({sku,quantity}));
}
export function createYouDrawClient({key=process.env.YOUDRAW_API_KEY,fetchImpl=globalThis.fetch}={}){
 if(typeof key!=='string'||!/^yd_(live|test)_[A-Za-z0-9_-]+$/.test(key))throw new YouDrawError(503);
 async function request(path,{method='GET',body,idempotencyKey}={}){
  const headers={Authorization:'Bearer '+key,Accept:'application/json'};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(idempotencyKey!==undefined)headers['Idempotency-Key']=idem(idempotencyKey);
  let response;
  try{response=await fetchImpl(BASE+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});}catch{throw new YouDrawError(503);}
  const requestId=response.headers.get('x-request-id');
  if(!response.ok)throw new YouDrawError(response.status,requestId);
  try{return await response.json();}catch{throw new YouDrawError(502,requestId);}
 }
 return Object.freeze({
  account:()=>request('/account'),
  products:(page=1,updatedSince=null)=>{if(!Number.isSafeInteger(page)||page<1)throw new TypeError('Página inválida.');if(updatedSince!==null&&!Number.isFinite(Date.parse(updatedSince)))throw new TypeError('Data inválida.');return request('/products?page='+page+'&per_page=100'+(updatedSince===null?'':'&updated_since='+encodeURIComponent(updatedSince)));},
  product:id=>request('/products/'+ref(id)),
  shippingQuote:(postalCode,lines)=>{const cep=String(postalCode||'').replace(/-/g,'');if(!/^\d{8}$/.test(cep))throw new TypeError('CEP inválido.');return request('/shipping/quotes',{method:'POST',body:{postal_code:cep,items:items(lines)}});},
  preview:payload=>request('/orders/preview',{method:'POST',body:payload}),
  createOrder:(payload,idempotencyKey)=>request('/orders',{method:'POST',body:payload,idempotencyKey:idem(idempotencyKey)}),
  order:id=>request('/orders/'+ref(id)),
  cancelOrder:id=>request('/orders/'+ref(id)+'/cancel',{method:'POST'}),
  orders:(page=1)=>{if(!Number.isSafeInteger(page)||page<1)throw new TypeError('Página inválida.');return request('/orders?channel=api&page='+page+'&per_page=100');},
  createPix:(orderId,idempotencyKey)=>request('/orders/'+ref(orderId)+'/payments',{method:'POST',body:{method:'pix'},idempotencyKey:idem(idempotencyKey)}),
  payment:id=>request('/payments/'+ref(id))
 });
}
