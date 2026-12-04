// One-time, idempotent registration of the requested Vellorsnekers webhook.
// Never print the secret, modify other apps, purchase labels, or run in Preview.
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {SNECKERS_SUPPLIER_ID} from '../lib/superfrete-config.mjs';
if(process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!=='vellor-sneakers-release-20261204')process.exit(0);
const endpoint='https://www.vellorwear.com.br/api/webhooks/superfrete';
const events=['order.created','order.released','order.generated','order.posted','order.delivered','order.cancelled'];
const key='superfrete_webhook_secret';
if(!process.env.DATABASE_URL||!process.env.SUPERFRETE_TOKEN){console.error('SUPERFRETE_WEBHOOK_SETUP_MISSING_CONFIG');process.exit(1)}
const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
const api=async(method,body)=>{const r=await fetch('https://api.superfrete.com/api/v0/webhook',{method,headers:{Authorization:'Bearer '+process.env.SUPERFRETE_TOKEN,'User-Agent':'VellorWear (contato@vellorwear.com.br)',Accept:'application/json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});if(!r.ok)throw Error('http_'+r.status);return r.json()};
let c;try{
 c=await pool.connect();await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SELECT pg_advisory_xact_lock(hashtext('vellor_superfrete_webhook_setup'))");
 const supplier=await c.query("SELECT 1 FROM suppliers WHERE id=$1 AND status='active' AND integration_provider IS NULL",[SNECKERS_SUPPLIER_ID]);if(!supplier.rowCount)throw Error('supplier_missing');
 const stored=(await c.query('SELECT value,sensitive FROM store_settings WHERE key=$1 FOR UPDATE',[key])).rows[0];
 const list=await api('GET');if(!Array.isArray(list))throw Error('unexpected_list');
 const matches=list.filter(w=>w.url===endpoint);
 const valid=w=>w?.is_active===true&&Array.isArray(w.events)&&events.every(e=>w.events.includes(e));
 if(matches.length){if(matches.length!==1||!valid(matches[0])||!(process.env.SUPERFRETE_WEBHOOK_SECRET||(stored?.sensitive&&stored.value?.id===matches[0].id&&typeof stored.value.secret_token==='string'&&stored.value.secret_token)))throw Error('existing_webhook_requires_review');console.log('SUPERFRETE_WEBHOOK_VERIFIED_EXISTING');}
 else{
  if(stored||process.env.SUPERFRETE_WEBHOOK_SECRET)throw Error('existing_secret_requires_review');
  const created=await api('POST',{name:'VellorWear — Vellorsnekers',url:endpoint,events});if(typeof created?.id!=='string'||typeof created?.secret_token!=='string'||!created.secret_token||created.url!==endpoint||!valid(created))throw Error('unexpected_creation');
  await c.query('INSERT INTO store_settings(key,value,sensitive) VALUES($1,$2::jsonb,true)',[key,JSON.stringify({id:created.id,secret_token:created.secret_token})]);
  const confirmed=await api('GET');if(!Array.isArray(confirmed)||!confirmed.some(w=>w.id===created.id&&w.url===endpoint&&valid(w)))throw Error('verification_failed');
  console.log('SUPERFRETE_WEBHOOK_REGISTERED_AND_VERIFIED');
 }
 await c.query('COMMIT');
}catch(e){if(c)try{await c.query('ROLLBACK')}catch{}console.error('SUPERFRETE_WEBHOOK_SETUP_FAILED',/^(http_\d+|supplier_missing|unexpected_list|existing_webhook_requires_review|existing_secret_requires_review|unexpected_creation|verification_failed)$/.test(e?.message||'')?e.message:'internal');process.exitCode=1}
finally{c?.release();await pool.end()}
