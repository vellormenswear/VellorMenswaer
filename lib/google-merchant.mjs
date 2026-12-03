import {createSign} from 'node:crypto';
const project='upheld-beach-516602-r0', projectNumber='11218301440', email='vellor-merchant@upheld-beach-516602-r0.iam.gserviceaccount.com';
export const merchantAccount='5923888310';
const tokenEndpoint='https://oauth2.googleapis.com/token';
const merchantBase='https://merchantapi.googleapis.com/accounts/v1/';
const scope='https://www.googleapis.com/auth/content';
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
export function credentialAssertion(raw,now=Date.now()){
 let c;try{c=JSON.parse(raw);}catch{throw Error('MERCHANT_CREDENTIAL_JSON_INVALID');}
 if(c?.type!=='service_account'||c.project_id!==project||c.client_email!==email||c.token_uri!==tokenEndpoint||typeof c.private_key!=='string')throw Error('MERCHANT_CREDENTIAL_IDENTITY_MISMATCH');
 const iat=Math.floor(now/1000);
 const input=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:email,scope,aud:tokenEndpoint,iat,exp:iat+3600});
 try{return input+'.'+createSign('RSA-SHA256').update(input).end().sign(c.private_key,'base64url');}catch{throw Error('MERCHANT_CREDENTIAL_KEY_INVALID');}
}
function reason(data){
 const candidate=data?.error?.details?.find(x=>x?.['@type']==='type.googleapis.com/google.rpc.ErrorInfo')?.reason??data?.error?.status??data?.error;
 return typeof candidate==='string'&&/^[A-Za-z0-9_]{1,90}$/.test(candidate)?candidate.toUpperCase():'UNSPECIFIED';
}
export async function createMerchantClient({raw=process.env.GOOGLE_MERCHANT_CREDENTIALS,fetchImpl=globalThis.fetch,now=Date.now()}={}){
 const assertion=credentialAssertion(raw,now);
 let token;
 try{
  const r=await fetchImpl(tokenEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(15000),redirect:'error',cache:'no-store'});
  const data=await r.json();
  if(!r.ok||typeof data.access_token!=='string')throw Error('MERCHANT_TOKEN_'+r.status+'_'+reason(data));
  token=data.access_token;
 }catch(e){if(/^MERCHANT_TOKEN_\d+_[A-Za-z0-9_]+$/.test(e?.message||''))throw e;throw Error('MERCHANT_TOKEN_REQUEST_FAILED');}
 async function request(path,body,base=merchantBase,operationOverride){
  const operation=operationOverride||(path.endsWith(':registerGcp')?'REGISTER':path.endsWith('shippingSettings')?'SHIPPING_READ':'REGISTRATION_LOOKUP');
  const headers={Authorization:'Bearer '+token,Accept:'application/json'};
  if(body!==undefined)headers['Content-Type']='application/json';
  try{
   const r=await fetchImpl(base+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000),redirect:'error',cache:'no-store'});
   let data;try{data=await r.json();}catch{return {ok:false,status:r.status,reason:'NON_JSON_RESPONSE',data:null};}
   return {ok:r.ok,status:r.status,reason:reason(data),data};
  }catch{throw Error('MERCHANT_'+operation+'_REQUEST_FAILED');}
 }
 return Object.freeze({
  registrationAccount:()=>request('accounts:getAccountForGcpRegistration'),
  register:()=>request('accounts/'+merchantAccount+'/developerRegistration:registerGcp',{developerEmail:'contato@vellorwear.com.br'}),
  shippingSettings:()=>request('accounts/'+merchantAccount+'/shippingSettings'),
  products:(pageToken='')=>request('accounts/'+merchantAccount+'/products?'+new URLSearchParams({pageSize:'250',...(pageToken?{pageToken}:{})}),undefined,'https://merchantapi.googleapis.com/products/v1/','PRODUCTS_READ'),
  insertProduct:(source,input)=>{
   if(typeof source!=='string'||!new RegExp('^accounts/'+merchantAccount+'/dataSources/[0-9]+('accounts/'+merchantAccount+'/dataSources?'+new URLSearchParams({pageSize:'100',...(pageToken?{pageToken}:{})}),undefined,'https://merchantapi.googleapis.com/datasources/v1/','DATA_SOURCES_READ')
 });
}
export async function ensureRegistration(client,{report=()=>{}}={}){
 const expected='accounts/'+merchantAccount;
 const initial=await client.registrationAccount();
 report('REGISTRATION_LOOKUP',initial.status,initial.reason);
 if(initial.ok){
  if(initial.data?.name!==expected)throw Error('MERCHANT_REGISTERED_TO_DIFFERENT_ACCOUNT');
  return {status:'already_registered'};
 }
 if(![401,404].includes(initial.status)&&!(initial.status===403&&initial.reason==='GCP_NOT_REGISTERED'))throw Error('MERCHANT_REGISTRATION_LOOKUP_'+initial.status+'_'+initial.reason);
 const r=await client.register();
 report('REGISTER',r.status,r.reason);
 if(!r.ok)throw Error('MERCHANT_REGISTER_'+r.status+'_'+r.reason);
 if(r.data?.name!==expected+'/developerRegistration'||!Array.isArray(r.data.gcpIds)||!r.data.gcpIds.some(id=>typeof id==='string'&&(id===projectNumber||id===project)))throw Error('MERCHANT_REGISTRATION_RESPONSE_UNVERIFIED');
 const linked=await client.registrationAccount();
 report('REGISTRATION_VERIFY',linked.status,linked.reason);
 if(!linked.ok) return {status:'registration_accepted_pending_verification'};
 if(linked.data?.name!==expected)throw Error('MERCHANT_REGISTERED_TO_DIFFERENT_ACCOUNT');
 return {status:'registered'};
}
).test(source))throw Error('MERCHANT_SOURCE_IDENTITY');
   if(input?.contentLanguage!=='pt'||input?.feedLabel!=='BR'||typeof input.offerId!=='string'||!(/^[A-Za-z0-9_-]{1,50}$/).test(input.offerId)||!input.productAttributes)throw Error('MERCHANT_PRODUCT_IDENTITY');
   return request('accounts/'+merchantAccount+'/productInputs:insert?'+new URLSearchParams({dataSource:source}),input,'https://merchantapi.googleapis.com/products/v1/','PRODUCT_INSERT');
  },
  dataSources:(pageToken='')=>request('accounts/'+merchantAccount+'/dataSources?'+new URLSearchParams({pageSize:'100',...(pageToken?{pageToken}:{})}),undefined,'https://merchantapi.googleapis.com/datasources/v1/','DATA_SOURCES_READ')
 });
}
export async function ensureRegistration(client,{report=()=>{}}={}){
 const expected='accounts/'+merchantAccount;
 const initial=await client.registrationAccount();
 report('REGISTRATION_LOOKUP',initial.status,initial.reason);
 if(initial.ok){
  if(initial.data?.name!==expected)throw Error('MERCHANT_REGISTERED_TO_DIFFERENT_ACCOUNT');
  return {status:'already_registered'};
 }
 if(![401,404].includes(initial.status)&&!(initial.status===403&&initial.reason==='GCP_NOT_REGISTERED'))throw Error('MERCHANT_REGISTRATION_LOOKUP_'+initial.status+'_'+initial.reason);
 const r=await client.register();
 report('REGISTER',r.status,r.reason);
 if(!r.ok)throw Error('MERCHANT_REGISTER_'+r.status+'_'+r.reason);
 if(r.data?.name!==expected+'/developerRegistration'||!Array.isArray(r.data.gcpIds)||!r.data.gcpIds.some(id=>typeof id==='string'&&(id===projectNumber||id===project)))throw Error('MERCHANT_REGISTRATION_RESPONSE_UNVERIFIED');
 const linked=await client.registrationAccount();
 report('REGISTRATION_VERIFY',linked.status,linked.reason);
 if(!linked.ok) return {status:'registration_accepted_pending_verification'};
 if(linked.data?.name!==expected)throw Error('MERCHANT_REGISTERED_TO_DIFFERENT_ACCOUNT');
 return {status:'registered'};
}
