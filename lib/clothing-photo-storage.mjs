import {createHash,createHmac} from 'node:crypto';
const hash=value=>createHash('sha256').update(value).digest('hex');
const hmac=(key,value)=>createHmac('sha256',key).update(value).digest();
const enc=value=>encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
export function clothingStorageConfig(env=process.env){
 const {VELLOR_IMAGES_S3_ENDPOINT:endpoint,VELLOR_IMAGES_S3_REGION:region,VELLOR_IMAGES_S3_BUCKET:bucket,VELLOR_IMAGES_S3_ACCESS_KEY:accessKey,VELLOR_IMAGES_S3_SECRET:secret}=env;
 if(!endpoint||!region||!bucket||!accessKey||!secret)return null;
 const u=new URL(endpoint);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!/^br-[a-z0-9-]+\.storage\.[a-z0-9.-]+\.aws\.neon\.tech$/.test(u.hostname)||!/^[a-z0-9-]+$/.test(region)||!/^[a-z0-9-]+$/.test(bucket))throw Error('Configuração do armazenamento de roupas inválida.');
 return {endpoint:u.origin,region,bucket,accessKey,secret};
}
// Neon Object Storage implements S3 path-style requests and SigV4.
export function signClothingStorage(config,method,key='',query={},body=null,contentType=null,now=new Date()){
 const u=new URL(config.endpoint),path='/'+enc(config.bucket)+(key?'/'+key.split('/').map(enc).join('/'):'');
 const qs=Object.entries(query).map(([k,v])=>[enc(k),enc(String(v))]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]<b[1]?-1:a[1]>b[1]?1:0).map(x=>x.join('=')).join('&');
 const date=now.toISOString().replace(/[:-]|\.\d{3}/g,''),day=date.slice(0,8),payload=hash(body??'');
 const headers={host:u.host,'x-amz-content-sha256':payload,'x-amz-date':date};
 if(contentType)headers['content-type']=contentType;
 const names=Object.keys(headers).sort(),signed=names.join(';'),canonical=names.map(n=>n+':'+headers[n]+'\n').join('');
 const scope=day+'/'+config.region+'/s3/aws4_request';
 const request=[method,path,qs,canonical,signed,payload].join('\n');
 const signing=hmac(hmac(hmac(hmac('AWS4'+config.secret,day),config.region),'s3'),'aws4_request');
 const signature=createHmac('sha256',signing).update(['AWS4-HMAC-SHA256',date,scope,hash(request)].join('\n')).digest('hex');
 headers.authorization='AWS4-HMAC-SHA256 Credential='+config.accessKey+'/'+scope+', SignedHeaders='+signed+', Signature='+signature;
 return {url:u.origin+path+(qs?'?'+qs:''),headers};
}
function unxml(s){return s.replace(/&(amp|lt|gt|quot|apos);/g,(_,x)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[x]);}
export function parseClothingStorageList(xml){
 if(!/<ListBucketResult(?:\s|>)/.test(xml)||!/<IsTruncated>(?:true|false)<\/IsTruncated>/.test(xml))throw Error('Listagem do armazenamento inválida.');
 const objects=[];
 for(const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)){
  const value=tag=>m[1].match(new RegExp('<'+tag+'>([\\s\\S]*?)<\\/'+tag+'>'))?.[1];
  const key=value('Key'),size=value('Size'),modified=Date.parse(value('LastModified'));
  if(!key||!/^\d+$/.test(size||'')||!Number.isSafeInteger(Number(size))||!Number.isFinite(modified))throw Error('Objeto do armazenamento inválido.');
  objects.push({key:unxml(key),size:Number(size),modified});
 }
 const truncated=xml.includes('<IsTruncated>true</IsTruncated>');
 const next=xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1];
 if(truncated&&!next)throw Error('Paginação do armazenamento inválida.');
 return {objects,next:truncated?unxml(next):null};
}
export function createClothingStorage(config,{fetcher=fetch}={}){
 const request=async(method,key='',query={},body=null,type=null,timeout=8000)=>{
  const {url,headers}=signClothingStorage(config,method,key,query,body,type);
  return fetcher(url,{method,headers,...(body!==null?{body}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout)});
 };
 return {
  async list(){
   const all=new Map();let next=null;const seen=new Set();
   do{
    const r=await request('GET','',{'list-type':'2','max-keys':'1000',...(next?{'continuation-token':next}:{})});
    if(!r.ok)throw Error('Listagem de imagens indisponível.');
    const page=parseClothingStorageList(await r.text());
    for(const x of page.objects)all.set(x.key,x);
    next=page.next;if(next){if(seen.has(next))throw Error('Paginação repetida.');seen.add(next);}
   }while(next);
   return all;
  },
  async put(key,body,type){
   const r=await request('PUT',key,{},body,type,20000);
   if(!r.ok){await r.body?.cancel();throw Error('Gravação de imagem indisponível.');}
   await r.body?.cancel();
  },
  async get(key,timeout=5000){
   const r=await request('GET',key,{},null,null,timeout);
   if(!r.ok){await r.body?.cancel();return null;}
   const type=r.headers.get('content-type')?.split(';')[0];
   if(!['image/png','image/webp'].includes(type)){await r.body?.cancel();return null;}
   return {body:Buffer.from(await r.arrayBuffer()),type};
  }
 };
}
