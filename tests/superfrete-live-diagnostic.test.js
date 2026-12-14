import test from 'node:test';
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
const branch='fix/superfrete-destination-errors-20261214';
test('Read-only route rejection details and postal-code registry validation',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:90000},async()=>{
 const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
 try{
 const {rows}=await pool.query("SELECT DISTINCT trim(cep) AS cep FROM addresses ORDER BY 1 LIMIT 10");
 const token=process.env.SUPERFRETE_TOKEN?.trim(),origin='21920000',parcel={weight:1.2,height:15,width:25,length:33};
 const clean=s=>typeof s==='string'?s.replace(/\d{5}[-.\s]?\d{3}/g,'[cep]').replace(/\b\d{5,}\b/g,'[number]').replace(/[A-Za-z0-9_-]{32,}/g,'[redacted]').replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi,'[email]').slice(0,240):null;
 function safeErrors(v,depth=0){if(depth>4)return null;if(typeof v==='string')return clean(v);if(typeof v==='number'||typeof v==='boolean'||v===null)return v;if(Array.isArray(v))return v.slice(0,8).map(x=>safeErrors(x,depth+1));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).slice(0,12).map(([k,val])=>[clean(k),safeErrors(val,depth+1)]));return null}
 for(const [index,{cep:to}] of rows.entries()){
 if(!/^\d{8}$/.test(to))continue;
 try{
 const r=await fetch('https://api.superfrete.com/api/v0/calculator',{method:'POST',headers:{Authorization:'Bearer '+token,'User-Agent':'VellorWear (contato@vellorwear.com.br)','Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({from:{postal_code:origin},to:{postal_code:to},services:'3,31',package:parcel}),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});
 const j=await r.json().catch(()=>null);
 console.log('SF_REJECTION_DETAIL '+JSON.stringify({index,status:r.status,same:to===origin,errors:r.ok?null:safeErrors(j?.errors),message:clean(j?.message)}));
 if(!r.ok){const v=await fetch('https://viacep.com.br/ws/'+to+'/json/',{signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});const data=await v.json().catch(()=>null);console.log('SF_POSTAL_REGISTRY '+JSON.stringify({index,http:v.status,exists:v.ok&&data&&!data.erro&&Boolean(data.cep),hasStreet:Boolean(data?.logradouro),hasNeighborhood:Boolean(data?.bairro),state:data?.uf||null}));}
 }catch(e){console.log('SF_REJECTION_DETAIL '+JSON.stringify({index,kind:e.name}))}
 }
 }finally{await pool.end()}
});