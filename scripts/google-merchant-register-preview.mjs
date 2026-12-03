// Explicit diagnostic gate for this branch only, including production credentials when requested.
// This build must fail before migrations, publication, or any writes.
import {readCatalog,catalogPlan,listMerchantSources,listMerchantProducts,selectBrazilSource,reconcileMerchantCatalog} from '../lib/google-merchant-catalog.mjs';
import {createMerchantClient,merchantAccount} from '../lib/google-merchant.mjs';
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {createYouDrawClient} from '../lib/youdraw-client.mjs';
import {quoteMerchantShipping} from '../lib/google-merchant-catalog.mjs';

// Public YouDraw apparel tariff table, used ONLY as an independent diagnostic reference.
// https://youdraw.tawk.help/article/novo-frete-fixo-e-adicional-personalizado-por-região-do-brasil
// A match at sampled CEPs never proves complete regional coverage or delivery time bounds.
const sampleRegions=[
 ['SP','01001000',1395],['SE_EX_SP','20040002',1820],
 ['CO','70040900',2130],['S','80020000',1895],
 ['N','69005010',3095],['NE','50030010',3095]
];
async function readApprovedSample(rows){
 const skus=rows.filter(p=>/camiseta/i.test(p.name||'')).map(p=>p.sku);
 if(!skus.length)throw Error('MERCHANT_NO_PUBLIC_APPAREL_SAMPLE');
 if(!process.env.DATABASE_URL)throw Error('MERCHANT_SAMPLE_DATABASE_UNAVAILABLE');
 const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),max:1,connectionTimeoutMillis:8000,ssl:{rejectUnauthorized:true}});
 let c;
 try{
  c=await pool.connect();
  await c.query('BEGIN READ ONLY');
  await c.query("SET LOCAL statement_timeout='10000ms'");
  const result=await c.query("SELECT DISTINCT ON (v.product_id) v.product_id,r.external_sku FROM product_variants v JOIN youdraw_variant_refs r ON r.variant_id=v.id JOIN products p ON p.id=v.product_id JOIN suppliers s ON s.id=p.supplier_id WHERE v.sku=ANY($1::text[]) AND p.active AND NOT p.hidden AND v.active AND v.supplier_available AND s.integration_provider='youdraw' AND s.status='active' AND COALESCE(p.supplier_listing_status,'approved')='approved' AND p.launch_archived_at IS NULL AND s.launch_archived_at IS NULL AND v.supplier_retired_at IS NULL ORDER BY v.product_id,v.sku LIMIT 2",[skus]);
  await c.query('ROLLBACK');
  const refs=result.rows.map(x=>x.external_sku);
  if(refs.length!==2||new Set(refs).size!==2||refs.some(x=>typeof x!=='string'||!x))throw Error('MERCHANT_SAMPLE_MAPPING_UNAVAILABLE');
  return refs;
 }finally{if(c){try{await c.query('ROLLBACK')}catch{}c.release(true)}await pool.end()}
}
async function probeLiveFreight(rows){
 const [a,b]=await readApprovedSample(rows);
 const provider=createYouDrawClient();
 const account=await provider.account();
 if(account?.data?.environment!=='live'||account.data.livemode!==true)throw Error('MERCHANT_YOUDRAW_LIVE_UNVERIFIED');
 // Inspect only field names in the documented catalog response; never log product or account identifiers.
 function freightKeys(value,path='',depth=0,out=new Set()){
  if(depth>7||value==null||typeof value!=='object')return out;
  if(Array.isArray(value)){if(value.length)freightKeys(value[0],path+'[]',depth+1,out);return out;}
  for(const [key,child] of Object.entries(value)){
   if(!/^[A-Za-z_][A-Za-z0-9_]{0,70}$/.test(key))continue;
   const next=path?path+'.'+key:key;
   if(/shipping|freight|frete|tariff|postal|delivery/i.test(key))out.add(next);
   freightKeys(child,next,depth+1,out);
  }
  return out;
 }
 try{
  const catalog=await provider.products(1);
  const first=catalog?.data?.[0];
  const detail=first?.id!=null?await provider.product(String(first.id)):null;
  console.log('[merchant] YOUDRAW_CATALOG_FREIGHT_FIELDS '+JSON.stringify({list:[...freightKeys(catalog)],detail:[...freightKeys(detail)]}));
 }catch(e){console.log('[merchant] YOUDRAW_CATALOG_FREIGHT_FIELDS_UNVERIFIED '+(Number.isInteger(e?.status)?e.status:'UNAVAILABLE'));}
 // Additional geographic samples are evidence for individual CEPs only; they do not authorize range pricing.
 const additional=[
 ['SP','13010000'],['SP','14015000'],['RJ','24020000'],['RJ','25620000'],
 ['DF','72010010'],['GO','74003010'],['PR','86010000'],['RS','90010000'],
 ['AM','69100000'],['PA','66010000'],['PE','55002000'],['BA','40020000']
 ];
 const destinations=[...sampleRegions.map(([region,cep])=>[region,cep]),...additional];
 let checked=0,failed=0,rateLimited=false;
 for(const [region,cep] of destinations){
  for(const qty of [1,2,3]){
   const lines=qty===1?[{source_sku:a,qty:1}]:[{source_sku:a,qty:qty-1},{source_sku:b,qty:1}];
   try{
    const q=await quoteMerchantShipping(provider,cep,lines);checked++;
    console.log('[merchant] EXPANDED_FREIGHT_SAMPLE '+JSON.stringify({region,cep,quantity:qty,customerMicros:q.price.amountMicros,deliveryDays:q.deliveryDays}));
   }catch(e){failed++;console.log('[merchant] EXPANDED_FREIGHT_UNVERIFIED '+JSON.stringify({region,cep,quantity:qty,status:Number.isInteger(e?.status)?e.status:'INVALID_QUOTE'}));if(e?.status===429){rateLimited=true;break;}}
   await new Promise(resolve=>setTimeout(resolve,750));
  }
  if(rateLimited)break;
 }
 if(!rateLimited){
  for(const [label,lines] of [['same_a_2',[{source_sku:a,qty:2}]],['same_b_1',[{source_sku:b,qty:1}]],['same_b_2',[{source_sku:b,qty:2}]]]){
   try{const q=await quoteMerchantShipping(provider,'01001000',lines);console.log('[merchant] FREIGHT_SKU_CONTROL '+JSON.stringify({label,customerMicros:q.price.amountMicros,deliveryDays:q.deliveryDays}));}
   catch(e){console.log('[merchant] FREIGHT_SKU_CONTROL_UNVERIFIED '+(Number.isInteger(e?.status)?e.status:'INVALID_QUOTE'));if(e?.status===429)break;}
   await new Promise(resolve=>setTimeout(resolve,750));
  }
 }
 console.log('[merchant] EXPANDED_FREIGHT_SUMMARY '+JSON.stringify({checked,failed,rateLimited,fullCoverageVerified:false}));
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
