import test from 'node:test';
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {createSuperFreteClient} from '../lib/superfrete-client.mjs';
const branch='fix/superfrete-destination-diagnostic-20261214';
test('Read-only production route reproduction with existing destination postal codes',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:90000},async()=>{
 const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
 try{
 const {rows}=await pool.query("SELECT DISTINCT trim(cep) AS cep FROM addresses ORDER BY 1 LIMIT 10");
 const token=process.env.SUPERFRETE_TOKEN?.trim();
 const origin='21920000',parcel={weight:1.2,height:15,width:25,length:33};
 const client=createSuperFreteClient();
 const redact=s=>typeof s==='string'?s.replace(/\d{5}[-.\s]?\d{3}/g,'[cep]').replace(/\b\d{5,}\b/g,'[number]').replace(/[A-Za-z0-9_-]{32,}/g,'[redacted]').replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi,'[email]').slice(0,600):null;
 for(const [index,to] of ['20020050',...rows.map(r=>r.cep)].entries()){
 if(!/^\d{8}$/.test(to))continue;
 const requestBody={from:{postal_code:origin},to:{postal_code:to},services:'3,31',package:parcel};
 try{
 const response=await fetch('https://api.superfrete.com/api/v0/calculator',{method:'POST',headers:{Authorization:'Bearer '+token,'User-Agent':'VellorWear (contato@vellorwear.com.br)','Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(requestBody),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});
 const raw=await response.text();let j;try{j=JSON.parse(raw)}catch{}
 const safe=typeof j==='object'&&j!==null?Object.fromEntries(Object.entries(j).filter(([k,v])=>['message','error','detail','title','code','status','description'].includes(k)&&['string','number'].includes(typeof v)).map(([k,v])=>[k,typeof v==='string'?redact(v):v])):null;
 console.log('SF_DEST '+JSON.stringify({index,control:index===0,same:to===origin,status:response.status,type:response.headers.get('content-type'),keys:j&&!Array.isArray(j)?Object.keys(j):[],details:safe,nonJson:!j?redact(raw):null,rows:Array.isArray(j)?j.map(q=>({id:q.id,price:q.price,has_error:q.has_error,error:redact(q.error),delivery_time:q.delivery_time})):null}));
 }catch(e){console.log('SF_DEST '+JSON.stringify({index,kind:e.name}))}
 try{const q=await client.quote({from:origin,to,services:[3,31],package:parcel});console.log('SF_DEST_NATIVE '+JSON.stringify({index,services:q.map(v=>v.service_id)}));}catch(e){console.log('SF_DEST_NATIVE '+JSON.stringify({index,status:e.status,reason:e.reason}));}
 }
 }finally{await pool.end()}
});