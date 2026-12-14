import test from 'node:test';
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {createSuperFreteClient} from '../lib/superfrete-client.mjs';
const branch='fix/superfrete-exact-rejection-20261214';
const classify=value=>{const s=String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');return ['cep','postal','origem','destino','localidade','endereco','token','autoriz','credencial','bloque','ip','limite','peso','dimens','embalagem','servico','transportadora','indispon','invalido','invalid','obrigatorio','required','user-agent','headers','json','body','request','malformed','frete','nao encontrado'].filter(k=>s.includes(k));};
test('Read-only exact destination quote diagnostic',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:70000},async()=>{
 const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
 try{
 const {rows}=await pool.query("SELECT DISTINCT cep::text AS cep FROM addresses ORDER BY cep::text LIMIT 10");
 const destinations=['20020050',...rows.map(r=>r.cep)];
 for(let i=0;i<destinations.length;i++){
 const client=createSuperFreteClient({fetchImpl:async(url,opts)=>{const r=await fetch(url,opts);if(!r.ok){const raw=await r.clone().text();let j;try{j=JSON.parse(raw)}catch{};console.log('SF_EXACT_REJECT '+JSON.stringify({index:i,status:r.status,content_type:r.headers.get('content-type')?.split(';')[0],keys:j&&typeof j==='object'?Object.keys(j).filter(k=>['error','message','errors','code','status','detail','title'].includes(k)):[],tags:classify(raw),length:raw.length}));}return r;}});
 try{const q=await client.quote({from:'21920000',to:destinations[i],services:[3,31],package:{height:15,width:25,length:33,weight:1.2}});console.log('SF_EXACT_RESULT '+JSON.stringify({index:i,same_origin:destinations[i]==='21920000',services:q.map(x=>({id:x.service_id,price:x.shipping_cents,days:x.delivery_days}))}));}catch(e){console.log('SF_EXACT_RESULT '+JSON.stringify({index:i,same_origin:destinations[i]==='21920000',status:e.status,reason:e.reason}));}
 }
 }finally{await pool.end()}
});