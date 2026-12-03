// Authorized one-time catalog upload. No shipping modifications, no site publication or migrations.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readCatalog,catalogPlan,listMerchantSources,listMerchantProducts,selectBrazilSource,reconcileMerchantCatalog} from '../lib/google-merchant-catalog.mjs';
import {createMerchantClient,merchantAccount} from '../lib/google-merchant.mjs';
process.exitCode=1;
const log=(k,v)=>console.log('[merchant] '+k+(v===undefined?'':' '+JSON.stringify(v)));
const safe=e=>/^MERCHANT_[A-Z0-9_]+$/.test(e?.message||'')?e.message:'UNEXPECTED_ERROR';
// Exact six location sets as retrieved from user's existing Merchant service.
// Preserve all location IDs, service, handling/transit days, warehouses and other settings.
// Amounts in cents: approved sampled maxima, not guaranteed national maxima.
const regions=[
 ['SP',['20106'],[1395,1595,1795,0]],
 ['Sudeste',['20102','20094','20091'],[1821,2021,2221,0]],
 ['Sul',['20101','20105','20104'],[1896,2096,2296,0]],
 ['Centro-Oeste',['20092','20095','20096','20090'],[2129,2329,2529,0]],
 ['Norte',['21232','21226','20087','20097','21227','21228','21230'],[3094,3294,3569,0]],
 ['Nordeste',['20086','20088','20089','20093','20098','20099','20100','20103','21229'],[2330,2330,2805,0]]
];
const key=ids=>[...ids].sort().join(',');
const columns=['1','2','3','infinity'];
const cells=amounts=>amounts.map(c=>({flatRate:{amountMicros:String(c*10000),currencyCode:'BRL'}}));
function target(data){
 if(data?.name!=='accounts/'+merchantAccount+'/shippingSettings'||!Array.isArray(data.services))throw Error('MERCHANT_SHIPPING_IDENTITY_UNVERIFIED');
 const services=data.services.filter(s=>s.active===true&&s.deliveryCountries?.length===1&&s.deliveryCountries[0]==='BR'&&s.currencyCode==='BRL');
 if(services.length!==1)throw Error('MERCHANT_SHIPPING_SERVICE_AMBIGUOUS');
 const service=services[0];
 if(service.rateGroups?.length!==1||!service.deliveryTime?.cutoffTime)throw Error('MERCHANT_SHIPPING_STRUCTURE_CHANGED');
 const t=service.rateGroups[0].mainTable;
 if(!t||!Array.isArray(t.rowHeaders?.locations)||t.rowHeaders.locations.length!==6||t.rows?.length!==6)throw Error('MERCHANT_SHIPPING_TABLE_CHANGED');
 const matching=t.rowHeaders.locations.map(l=>regions.find(r=>key(r[1])===key(l.locationIds)));
 if(matching.some(r=>!r)||new Set(matching.map(r=>r[0])).size!==6)throw Error('MERCHANT_SHIPPING_REGIONS_CHANGED');
 return {service,t,matching};
}
function corrected(data){
 if(typeof data.etag!=='string'||!data.etag)throw Error('MERCHANT_SHIPPING_ETAG_MISSING');
 const copy=structuredClone(data);
 const {service,t,matching}=target(copy);
 if(!t.columnHeaders?.prices&&!t.columnHeaders?.numberOfItems)throw Error('MERCHANT_SHIPPING_COLUMNS_CHANGED');
 t.columnHeaders={numberOfItems:columns};
 t.rows=matching.map(r=>({cells:cells(r[2])}));
 service.deliveryTime.cutoffTime.timeZone='America/Sao_Paulo';
 return copy;
}
function verify(data){
 const {service,t,matching}=target(data);
 if(JSON.stringify(t.columnHeaders?.numberOfItems)!==JSON.stringify(columns)||t.columnHeaders?.prices||service.deliveryTime.cutoffTime.timeZone!=='America/Sao_Paulo')throw Error('MERCHANT_SHIPPING_DIMENSIONS_UNVERIFIED');
 for(let i=0;i<matching.length;i++){
  const actual=t.rows[i].cells;
  if(actual?.length!==4||actual.some((c,j)=>c.flatRate?.currencyCode!=='BRL'||String(c.flatRate?.amountMicros??'0')!==String(matching[i][2][j]*10000)))throw Error('MERCHANT_SHIPPING_RATES_UNVERIFIED');
 }
 return matching.map(r=>({region:r[0],cents:r[2]}));
}
function test(){
 const fixture={name:'accounts/'+merchantAccount+'/shippingSettings',etag:'test-etag',warehouses:[{name:'unchanged'}],services:[{active:true,deliveryCountries:['BR'],currencyCode:'BRL',deliveryTime:{minHandlingDays:2,cutoffTime:{hour:14,timeZone:'America/Los_Angeles'}},rateGroups:[{mainTable:{rowHeaders:{locations:regions.map(r=>({locationIds:r[1]}))},columnHeaders:{prices:[]},rows:regions.map(()=>({cells:[]}))}}]},{active:false,serviceName:'unchanged'}]};
 const before=JSON.stringify(fixture),out=corrected(fixture);
 assert.equal(JSON.stringify(fixture),before);assert.equal(out.etag,fixture.etag);assert.deepEqual(out.warehouses,fixture.warehouses);assert.deepEqual(out.services[1],fixture.services[1]);assert.equal(out.services[0].deliveryTime.minHandlingDays,2);assert.equal(out.services[0].deliveryTime.cutoffTime.hour,14);assert.equal(verify(out).length,6);
 const bad=structuredClone(fixture);bad.services[0].rateGroups[0].mainTable.rowHeaders.locations[0].locationIds=['invalid'];assert.throws(()=>corrected(bad),/MERCHANT_SHIPPING_REGIONS_CHANGED/);
 log('SHIPPING_CORRECTION_SELF_TEST_OK');
}
const origin='https://www.vellorwear.com.br';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sha256=b=>createHash('sha256').update(b).digest('hex');
async function waitForLiveLanding(){
 const expected=sha256(await readFile(new URL('../public/vellor-approved.js',import.meta.url)));
 const start=Date.now();
 while(Date.now()-start<8*60*1000){
  try{
   const bust=String(Date.now());
   const html=await fetch(origin+'/?merchantReleaseCheck='+bust,{signal:AbortSignal.timeout(15000),redirect:'error',cache:'no-store'});
   if(html.ok&&(await html.text()).includes('/vellor-approved.js?v=20261203-merchant-link')){
    const js=await fetch(origin+'/vellor-approved.js?v=20261203-merchant-link&qa='+bust,{signal:AbortSignal.timeout(15000),redirect:'error',cache:'no-store'});
    if(js.ok&&sha256(Buffer.from(await js.arrayBuffer()))===expected){log('UPLOAD_LIVE_LANDING_VERIFIED');return;}
   }
  }catch{}
  log('UPLOAD_WAITING_FOR_VALIDATED_LANDING');await sleep(15000);
 }
 throw Error('MERCHANT_LIVE_LANDING_NOT_VERIFIED');
}
async function main(){
 test();
 if(process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!=='vellor-merchant-registration-20261203'){log('UPLOAD_CONTEXT_MISMATCH_NO_WRITES');return;}
 const client=await createMerchantClient();
 const linked=await client.registrationAccount();
 if(!linked.ok||linked.data?.name!=='accounts/'+merchantAccount)throw Error('MERCHANT_REGISTRATION_NOT_VERIFIED');
 const before=await client.shippingSettings();
 if(!before.ok)throw Error('MERCHANT_SHIPPING_READ_'+before.status+'_'+before.reason);
 const rates=verify(before.data);
 log('UPLOAD_SHIPPING_VERIFIED',{rates,columns,timezone:target(before.data).service.deliveryTime.cutoffTime.timeZone});
 // This gate waits for the separately tested release to be actually served on the official domain.
 await waitForLiveLanding();
 const sources=await listMerchantSources(client);
 const source=selectBrazilSource(sources,merchantAccount);
 const rows=await readCatalog(),plan=catalogPlan(rows);
 const products=await listMerchantProducts(client);
 const diff=reconcileMerchantCatalog(plan,products,source);
 log('UPLOAD_PLAN',{catalog:plan.offers.length,blocked:plan.blocked,existing:diff.refresh.length,toInsert:diff.insert.length,staleUntouched:diff.stale.length});
 if(!plan.offers.length||Object.keys(plan.blocked).length)throw Error('MERCHANT_INCOMPLETE_CATALOG');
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
  await send(diff.insert[0]);log('UPLOAD_PILOT',{accepted,failures});
  if(failures.length)throw Error('MERCHANT_PILOT_FAILED');
  for(let i=1;i<diff.insert.length;i+=4){
   if(Date.now()-started>10*60*1000)throw Error('MERCHANT_UPLOAD_TIME_BUDGET');
   await Promise.all(diff.insert.slice(i,i+4).map(send));
   if(failures.length){log('UPLOAD_STOPPED',{accepted,failures});throw Error('MERCHANT_BATCH_FAILED');}
   if(i%40===1||i+4>=diff.insert.length)log('UPLOAD_PROGRESS',{accepted,total:diff.insert.length,existing:diff.refresh.length});
   await sleep(1000);
  }
 }
 log('UPLOAD_API_COMPLETE',{accepted,existing:diff.refresh.length,planned:plan.offers.length,failures:failures.length,approvalVerified:false});
 const after=await listMerchantProducts(client),check=reconcileMerchantCatalog(plan,after,source);
 log('UPLOAD_PROCESSED_READ',{processedMatching:check.refresh.length,notYetVisible:check.insert.length,remoteCount:after.length,approvalVerified:false});
}
try{await main()}catch(e){console.error('[merchant] '+safe(e));}
log('UPLOAD_GATE_RELEASE_NOT_AUTHORIZED');
process.exitCode=1;
