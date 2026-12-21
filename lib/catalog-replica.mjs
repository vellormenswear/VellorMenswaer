import pg from 'pg';
import {createHash} from 'node:crypto';
import {normalizePgConnectionString} from './postgres-ssl.mjs';

// Copies of verified public API responses, never supplier-cost or private customer data.
const REPLICAS=['COMERCIAL_DATABASE_URL','RESERVA_DATABASE_URL'];
const QUERY_KEYS=['cursor','department','format','limit','slug','view'];
const MAX_AGE=30*24*60*60*1000;
const pools=new Map();
const recentWrites=new Map();
const memory=new Map();

export function catalogReplicaKey(url){
 const u=new URL(url);
 if(u.pathname!=='/api/catalog'&&u.pathname!=='/api/catalog/categories')throw new Error('Not a public catalog route');
 const params=new URLSearchParams();
 if(u.pathname==='/api/catalog')for(const key of QUERY_KEYS){
  if(u.searchParams.has(key))params.set(key,u.searchParams.get(key));
 }
 return createHash('sha256').update('v1:'+u.pathname+'?'+params.toString()).digest('hex');
}
function getPool(name){
 const url=process.env[name];
 if(!url||!/^postgres(?:ql)?:\/\//i.test(url))return null;
 if(pools.has(name))return pools.get(name);
 const connectionString=normalizePgConnectionString(url);
 const pool=new pg.Pool({connectionString,max:1,connectionTimeoutMillis:3000,
  idleTimeoutMillis:15000,query_timeout:5000,
  ssl:connectionString.includes('localhost')?false:{rejectUnauthorized:true}});
 pools.set(name,pool);
 return pool;
}
function remember(key,data,at){
 memory.delete(key);
 memory.set(key,{data,at});
 while(memory.size>16)memory.delete(memory.keys().next().value);
}
function isValidPublicResponse(path,data){
 if(!data||typeof data!=='object'||Array.isArray(data)||data.error)return false;
 if(path==='/api/catalog/categories')return Array.isArray(data.categories)&&data.categories.length>0;
 if(data.format==='vellor-catalog-columns-v1')return Number.isInteger(data.count)&&data.count>0;
 return Array.isArray(data.products)&&data.products.length>0;
}
export async function readCatalogReplica(url){
 const key=catalogReplicaKey(url),path=new URL(url).pathname;
 const inMemory=memory.get(key);
 if(inMemory&&Date.now()-inMemory.at<MAX_AGE&&isValidPublicResponse(path,inMemory.data))return inMemory.data;
 for(const name of REPLICAS){
  const pool=getPool(name);
  if(!pool)continue;
  try{
   const r=await pool.query("SELECT response_json,captured_at FROM public.catalog_response_cache WHERE cache_key=$1 AND source='canonical'",[key]);
   const row=r.rows[0];
   if(!row)continue;
   const at=new Date(row.captured_at).getTime(),data=row.response_json;
   if(!Number.isFinite(at)||Date.now()-at>=MAX_AGE||at>Date.now()+60000||!isValidPublicResponse(path,data))continue;
   remember(key,data,at);
   return data;
  }catch(err){console.warn('[vellor.catalog] replica read failed',name,err?.code||'unavailable');}
 }
 return null;
}
export async function saveCatalogReplica(url,data){
 const key=catalogReplicaKey(url),path=new URL(url).pathname;
 if(!isValidPublicResponse(path,data))return;
 const body=JSON.stringify(data);
 if(body.length>4_000_000)return;
 const last=recentWrites.get(key)||0;
 if(Date.now()-last<10*60*1000)return;
 recentWrites.set(key,Date.now());
 remember(key,data,Date.now());
 await Promise.allSettled(REPLICAS.map(async name=>{
  const pool=getPool(name);
  if(!pool)return;
  try{
   await pool.query("CREATE TABLE IF NOT EXISTS public.catalog_response_cache (cache_key text PRIMARY KEY,response_json jsonb NOT NULL,captured_at timestamptz NOT NULL DEFAULT now(),source text NOT NULL DEFAULT 'canonical' CHECK (source='canonical'))");
   await pool.query("INSERT INTO public.catalog_response_cache(cache_key,response_json,captured_at,source) VALUES($1,$2::jsonb,now(),'canonical') ON CONFLICT(cache_key) DO UPDATE SET response_json=EXCLUDED.response_json,captured_at=now(),source='canonical'",[key,body]);
  }catch(err){console.warn('[vellor.catalog] replica write failed',name,err?.code||'unavailable');}
 }));
}
