// One-time, explicitly authorized catalog upload. Production credentials only.
// Always fail the build BEFORE migrations or any website publication.
import {readCatalog,catalogPlan,listMerchantSources,listMerchantProducts,selectBrazilSource,reconcileMerchantCatalog} from '../lib/google-merchant-catalog.mjs';
import {createMerchantClient,merchantAccount} from '../lib/google-merchant.mjs';

process.exitCode=1;
const log=(key,value)=>console.log('[merchant] '+key+(value===undefined?'':' '+JSON.stringify(value)));
const safe=e=>/^MERCHANT_[A-Z0-9_]+$/.test(e?.message||'')?e.message:'UNEXPECTED_ERROR';
async function main(){
 if(process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!=='vellor-merchant-registration-20261203'){log('UPLOAD_CONTEXT_MISMATCH_NO_WRITES');return;}
 const client=await createMerchantClient();
 const linked=await client.registrationAccount();
 if(!linked.ok||linked.data?.name!=='accounts/'+merchantAccount)throw Error('MERCHANT_REGISTRATION_NOT_VERIFIED');
 const settings=await client.shippingSettings();
 if(!settings.ok)throw Error('MERCHANT_SHIPPING_READ_'+settings.status+'_'+settings.reason);
 const services=(settings.data?.services||[]).filter(s=>s.active===true&&s.deliveryCountries?.includes('BR')&&s.currencyCode==='BRL');
 log('SHIPPING_READ_OK',{services:services.map(s=>({name:s.serviceName,active:s.active,countries:s.deliveryCountries,currency:s.currencyCode,rateGroups:s.rateGroups,deliveryTime:s.deliveryTime}))});
 if(!services.some(s=>Array.isArray(s.rateGroups)&&s.rateGroups.length>0))throw Error('MERCHANT_ACTIVE_BR_SHIPPING_UNVERIFIED');
 const sources=await listMerchantSources(client);
 const source=selectBrazilSource(sources,merchantAccount);
 const rows=await readCatalog();
 const plan=catalogPlan(rows);
 const products=await listMerchantProducts(client);
 const diff=reconcileMerchantCatalog(plan,products,source);
 log('UPLOAD_PLAN',{catalog:plan.offers.length,blocked:plan.blocked,existing:diff.refresh.length,toInsert:diff.insert.length,staleUntouched:diff.stale.length});
 if(!plan.offers.length||Object.keys(plan.blocked).length)throw Error('MERCHANT_INCOMPLETE_CATALOG');
 // Never delete or refresh previously existing products in this one-time upload.
 let accepted=0;const failures=[];const started=Date.now();
 async function send(input){
  try{
   const response=await client.insertProduct(source,input);
   if(!response.ok)throw Error('MERCHANT_INSERT_'+response.status+'_'+response.reason);
   if(response.data?.offerId!==input.offerId||response.data?.contentLanguage!=='pt'||response.data?.feedLabel!=='BR'||response.data?.name!=='accounts/'+merchantAccount+'/productInputs/pt~BR~'+input.offerId)throw Error('MERCHANT_INSERT_RESPONSE_UNVERIFIED');
   accepted++;
  }catch(e){failures.push({sku:input.offerId,reason:safe(e)});}
 }
 if(diff.insert.length){
  await send(diff.insert[0]);
  log('UPLOAD_PILOT',{accepted,failures});
  if(failures.length)throw Error('MERCHANT_PILOT_FAILED');
  for(let i=1;i<diff.insert.length;i+=4){
   if(Date.now()-started>10*60*1000)throw Error('MERCHANT_UPLOAD_TIME_BUDGET');
   await Promise.all(diff.insert.slice(i,i+4).map(send));
   if(failures.length){log('UPLOAD_STOPPED',{accepted,failures});throw Error('MERCHANT_BATCH_FAILED');}
   if(i%40===1||i+4>=diff.insert.length)log('UPLOAD_PROGRESS',{accepted,total:diff.insert.length,existing:diff.refresh.length});
   await new Promise(resolve=>setTimeout(resolve,1000));
  }
 }
 log('UPLOAD_API_COMPLETE',{accepted,existing:diff.refresh.length,planned:plan.offers.length,failures:failures.length,approvalVerified:false});
 const after=await listMerchantProducts(client);
 const check=reconcileMerchantCatalog(plan,after,source);
 log('UPLOAD_PROCESSED_READ',{processedMatching:check.refresh.length,notYetVisible:check.insert.length,remoteCount:after.length,approvalVerified:false});
}
try{await main()}catch(e){console.error('[merchant] '+safe(e));}
log('UPLOAD_GATE_RELEASE_NOT_AUTHORIZED');
process.exitCode=1;
