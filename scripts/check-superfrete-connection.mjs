import {createSuperFreteClient} from '../lib/superfrete-client.mjs';
// Official documentation example with public CEPs and illustrative package; no customer data.
try{
 const quotes=await createSuperFreteClient().quote({from:'01153000',to:'20020050',services:[1,2,17],products:[{quantity:2,weight:.3,height:4,width:12,length:17}]});
 console.log('SUPERFRETE_LIVE_QUOTE_OK',JSON.stringify(quotes.map(({service_id,service_name,shipping_cents,delivery_days})=>({service_id,service_name,shipping_cents,delivery_days}))));
}catch(e){console.error('SUPERFRETE_LIVE_QUOTE_FAILED',e.status||'validation');process.exitCode=1;}
