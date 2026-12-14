import test from 'node:test';import assert from 'node:assert/strict';import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {quoteSneckers,SNECKERS_SUPPLIER_ID} from '../lib/superfrete-checkout.mjs';
import {LOCAL_DELIVERY_ID} from '../lib/local-delivery.mjs';
test('Production own delivery routes, no carrier requests or order mutation',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!=='fix/vellorsnekers-ilha-local-delivery-20261214',timeout:90000},async()=>{
 const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
 try{const {rows}=await pool.query("SELECT DISTINCT trim(cep) AS cep,city,state,neighborhood FROM addresses WHERE state='RJ' AND trim(cep) LIKE '219%' LIMIT 10");let local=0;
 for(const [index,address] of rows.entries()){const q=await quoteSneckers([{supplier_id:SNECKERS_SUPPLIER_ID,items:[{product_id:'52570fa5-2802-4a7e-bc85-d8a18aba4043',qty:1,category_id:'14141cdd-9c65-47cc-bbad-8dd4210218ca'}]}],address,{service:LOCAL_DELIVERY_ID,query:(s,p)=>pool.query(s,p)});console.log('LOCAL_QA '+JSON.stringify({index,local:q.selected===LOCAL_DELIVERY_ID,options:q.options.map(o=>({id:o.service_id,days_min:o.delivery_days_min,days_max:o.delivery_days_max,price:o.shipping_cents}))}));if(q.selected===LOCAL_DELIVERY_ID){local++;assert.equal(q.freight.customer_shipping_cents,0);assert.equal(q.freight.delivery_days_min,2);assert.equal(q.freight.delivery_days_max,4);}}
 assert.ok(local>0,'No verified island destination');
 }finally{await pool.end()}
});