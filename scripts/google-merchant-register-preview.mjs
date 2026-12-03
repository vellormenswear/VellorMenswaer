// Explicit diagnostic gate for this branch only, including production credentials when requested.
// This build must fail before migrations, publication, or any writes.
import {readCatalog,catalogPlan,listMerchantSources,listMerchantProducts,selectBrazilSource,reconcileMerchantCatalog} from '../lib/google-merchant-catalog.mjs';
import {createMerchantClient,merchantAccount} from '../lib/google-merchant.mjs';
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {createYouDrawClient} from '../lib/youdraw-client.mjs';
import {maxModelFreight} from '../lib/google-merchant-catalog.mjs';

// The sample is a regional estimate, not an exhaustive inventory of all Brazilian CEPs.
// One approved variant per product model is used; variants and mixed baskets may vary.
// Resume only the outstanding Northeast sample from deployment dpl_HUb1zi1t1W7EbB5upbwNf5psjybe.
const sampleRegions=[['Nordeste','50030010']];
async function readModelScope(rows){
 const skus=rows.map(p=>p.sku);
 if(!skus.length||!process.env.DATABASE_URL)throw Error('MERCHANT_SAMPLE_DATABASE_UNAVAILABLE');
 const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),max:1,connectionTimeoutMillis:8000,ssl:{rejectUnauthorized:true}});
 let c;
 try{
  c=await pool.connect();
  await c.query('BEGIN READ ONLY');
  await c.query("SET LOCAL statement_timeout='10000ms'");
  const result=await c.query("SELECT v.sku,v.product_id,r.external_sku,s.integration_provider FROM product_variants v JOIN products p ON p.id=v.product_id JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN youdraw_variant_refs r ON r.variant_id=v.id WHERE v.sku=ANY($1::text[]) AND p.active AND NOT p.hidden AND v.active AND v.supplier_available AND s.status='active' AND COALESCE(p.supplier_listing_status,'approved')='approved' AND p.launch_archived_at IS NULL AND s.launch_archived_at IS NULL AND v.supplier_retired_at IS NULL ORDER BY v.product_id,v.sku",[skus]);
  await c.query('ROLLBACK');
  const mapped=new Map(),matched=new Set();let others=0;
  for(const row of result.rows){
   if(matched.has(row.sku))throw Error('MERCHANT_SAMPLE_DUPLICATE_MAPPING');
   matched.add(row.sku);
   if(row.integration_provider!=='youdraw'){others++;continue;}
   if(typeof row.external_sku!=='string'||!row.external_sku)throw Error('MERCHANT_SAMPLE_MAPPING_UNAVAILABLE');
   if(!mapped.has(row.product_id))mapped.set(row.product_id,row.external_sku);
  }
  if(matched.size!==skus.length||!mapped.size)throw Error('MERCHANT_SAMPLE_MAPPING_UNAVAILABLE');
  const modelSkus=[...mapped.values()];
  console.log('[merchant] MODEL_SCOPE '+JSON.stringify({publicOffers:skus.length,otherSupplierOffers:others,youdrawModels:modelSkus.length,representativeVariants:modelSkus.length,plannedQuotes:modelSkus.length*sampleRegions.length*3}));
  return {modelSkus,others};
 }finally{if(c){try{await c.query('ROLLBACK')}catch{}c.release(true)}await pool.end()}
}
async function probeLiveFreight(rows){
 const {modelSkus,others}=await readModelScope(rows);
 if(rows.length!==548||modelSkus.length!==30||others!==0)throw Error('MERCHANT_RESUME_SCOPE_CHANGED');
 console.log('[merchant] RESUME_SCOPE_COUNTS_MATCH '+JSON.stringify({publicOffers:rows.length,models:modelSkus.length,previousCompleted:450,remaining:90,previousIdentityHashAvailable:false}));
 const provider=createYouDrawClient();
 const account=await provider.account();
 if(account?.data?.environment!=='live'||account.data.livemode!==true)throw Error('MERCHANT_YOUDRAW_LIVE_UNVERIFIED');
 // Keep the existing production key below the documented default limit (120/min).
 // Only quote; no orders, payment calls, DB writes, or Google mutations.
 const started=Date.now();let count=0;
 const rates=await maxModelFreight({client:provider,postalCodes:sampleRegions.map(x=>x[1]),modelSkus,
  pace:async()=>{if(Date.now()-started>12*60*1000)throw Error('MERCHANT_PROBE_TIME_BUDGET');await new Promise(resolve=>setTimeout(resolve,1250));},
  report:row=>{count+=row.modelsChecked;console.log('[merchant] MAX_MODEL_FREIGHT '+JSON.stringify({...row,region:sampleRegions.find(x=>x[1]===row.postalCode)?.[0],quotesCompleted:count}));}
 });
 console.log('[merchant] MAX_MODEL_SUMMARY '+JSON.stringify({checked:count,models:modelSkus.length,rows:rates.length,otherSupplierOffers:others,coverage:'representative-variant-per-model-and-sampled-cep',fullCoverageVerified:false}));
}

if(['preview','production'].includes(process.env.VERCEL_ENV)&&process.env.VERCEL_GIT_COMMIT_REF==='vellor-merchant-registration-20261203'){
 process.exitCode=1;
 console.log('[merchant] READ_ONLY_DIAGNOSTIC_ENV '+process.env.VERCEL_ENV);
 try{
  const client=await createMerchantClient();
  console.log('[merchant] AUTHENTICATION_OK');
  const linked=await client.registrationAccount();
  if(!linked.ok||linked.data?.name!=='accounts/'+merchantAccount)throw Error('MERCHANT_REGISTRATION_NOT_VERIFIED');
  console.log('[merchant] REGISTRATION_VERIFIED');
  const sources=await listMerchantSources(client);
  console.log('[merchant] DATA_SOURCES_READ_OK '+JSON.stringify({count:sources.length,primaryApi:sources.filter(s=>s.input==='API'&&s.primaryProductDataSource).length}));
  console.log('[merchant] SOURCE_SCOPE '+JSON.stringify(sources.map(s=>({api:s.input==='API',primary:!!s.primaryProductDataSource,channel:s.primaryProductDataSource?.channel??null,feedLabel:s.primaryProductDataSource?.feedLabel??null,language:s.primaryProductDataSource?.contentLanguage??null,countries:s.primaryProductDataSource?.countries??[]}))));
  const rows=await readCatalog();
  const plan=catalogPlan(rows);
  console.log('[merchant] CATALOG_PLAN '+JSON.stringify({offers:plan.offers.length,blocked:plan.blocked}));
  try{
   const products=await listMerchantProducts(client);
   console.log('[merchant] PROCESSED_PRODUCTS_READ_OK '+JSON.stringify({count:products.length}));
   const source=selectBrazilSource(sources,merchantAccount);
   const diff=reconcileMerchantCatalog(plan,products,source);
   console.log('[merchant] CATALOG_RECONCILIATION '+JSON.stringify({remote:products.length,insert:diff.insert.length,refresh:diff.refresh.length,staleCandidates:diff.stale.length,writes:0}));
  }catch(e){console.log('[merchant] CATALOG_RECONCILIATION_UNVERIFIED '+(/^MERCHANT_[A-Z0-9_]+$/.test(e?.message||'')?e.message:'UNAVAILABLE'));}
  const settings=await client.shippingSettings();
  if(settings.ok)console.log('[merchant] SHIPPING_READ_OK '+JSON.stringify({serviceCount:Array.isArray(settings.data.services)?settings.data.services.length:0,hasEtag:typeof settings.data.etag==='string'}));
  else {console.log('[merchant] SHIPPING_READ_'+settings.status+'_'+settings.reason);process.exitCode=1;}
  try{await probeLiveFreight(rows)}catch(e){console.log('[merchant] FREIGHT_PROBE_UNVERIFIED '+(/^MERCHANT_[A-Z0-9_]+$/.test(e?.message||'')?e.message:Number.isInteger(e?.status)?'HTTP_'+e.status:'UNAVAILABLE'));}
  // Do not proceed to existing build migrations or publish until shipping coverage is verified.
  console.log('[merchant] READ_ONLY_DIAGNOSTIC_COMPLETE_RELEASE_NOT_AUTHORIZED');process.exitCode=1;
 }catch(e){console.error('[merchant] '+(/^MERCHANT_[A-Z0-9_]+$/.test(e?.message||'')?e.message:'UNEXPECTED_ERROR'));process.exitCode=1;}
} else {
 console.error('[merchant] DIAGNOSTIC_CONTEXT_MISMATCH_RELEASE_NOT_AUTHORIZED');
 process.exitCode=1;
}
