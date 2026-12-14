import test from 'node:test';
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {quoteSneckers,SNECKERS_SUPPLIER_ID} from '../lib/superfrete-checkout.mjs';
const branch='fix/superfrete-more-carriers-20261214';
test('Live expanded carrier coverage on existing checkout routes',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:90000},async()=>{
 const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
 try {
 const {rows}=await pool.query("SELECT DISTINCT trim(cep) AS cep FROM addresses ORDER BY 1 LIMIT 10");
 const id='52570fa5-2802-4a7e-bc85-d8a18aba4043';
 const groups=[{supplier_id:SNECKERS_SUPPLIER_ID,items:[{product_id:id,qty:1,category_id:'14141cdd-9c65-47cc-bbad-8dd4210218ca'}]}];
 for(const [index,cep] of ['20020050',...rows.map(r=>r.cep)].entries()){
 try{const q=await quoteSneckers(groups,{cep},{query:(s,p)=>pool.query(s,p)});console.log('SF_EXPANDED '+JSON.stringify({index,options:q.options.map(o=>({id:o.service_id,name:o.service_name,customer_price:o.shipping_cents,days:o.delivery_days_max}))}));}
 catch(e){console.log('SF_EXPANDED '+JSON.stringify({index,status:e.status||null,reason:e.reason||null}));if(index===0)throw e;}
 }
 }finally{await pool.end()}
});