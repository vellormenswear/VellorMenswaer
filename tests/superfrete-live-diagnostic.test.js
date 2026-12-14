import test from 'node:test';
import {createSuperFreteClient} from '../lib/superfrete-client.mjs';
const branch='fix/superfrete-runtime-transport-20261214';
test('Production native HTTPS shipping transport returns official carrier prices',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:30000},async()=>{
 const client=createSuperFreteClient();
 for(const [category,parcel] of [['shirt',{height:5,width:25,length:30,weight:.4}],['shoe',{height:15,width:25,length:33,weight:1.2}]]){
 const rows=await client.quote({from:'21920000',to:'20020050',services:[3,31],package:parcel});
 console.log('SF_NATIVE '+JSON.stringify({category,services:rows.map(q=>({id:q.service_id,price:q.shipping_cents,days:q.delivery_days}))}));
 }
});