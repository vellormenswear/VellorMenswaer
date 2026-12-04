import {createSuperFreteClient} from '../lib/superfrete-client.mjs';
import {packageForPairs,SNECKERS_ORIGIN} from '../lib/superfrete-checkout.mjs';
const cases=[['RJ','20020050'],['SP','01001000'],['MG','30140071'],['BA','40020000'],['PE','50010000'],['CE','60060000'],['PR','80010000'],['RS','90010000'],['GO','74003010'],['AM','69005070'],['PA','66010000']];
try {
 const client=createSuperFreteClient(); const available=new Set();
 for(const [region,cep] of cases) {
  try {const q=await client.quote({from:SNECKERS_ORIGIN,to:cep,services:[3,31],package:packageForPairs([{qty:1}])});
  q.forEach(x=>available.add(x.service_id)); console.log('CARRIER_QA',region,cep,JSON.stringify(q.map(({service_id,service_name,shipping_cents,delivery_days})=>({service_id,service_name,shipping_cents,delivery_days}))));}
  catch(e){console.log('CARRIER_QA_UNAVAILABLE',region,cep,e.status||'validation');}
 }
 console.log('CARRIER_QA_CONFIRMED_IDS',JSON.stringify([...available]));
 if(!available.has(3)||!available.has(31))process.exitCode=1;
} catch(e){console.log('CARRIER_QA_ERROR',e.status||'validation');process.exitCode=1;}
