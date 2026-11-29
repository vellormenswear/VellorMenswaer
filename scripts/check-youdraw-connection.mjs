// Read-only smoke test for this initial integration deployment. Never logs credential or resource values.
import {createYouDrawClient} from '../lib/youdraw-client.mjs';
if(process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!=='youdraw-integracao-20261129')process.exit(0);
function shape(v,depth=0){
 if(v===null)return 'null';if(depth>=6)return Array.isArray(v)?'array':typeof v;
 if(Array.isArray(v))return v.length?[shape(v[0],depth+1)]:[];
 if(typeof v==='object'){const out={};for(const k of Object.keys(v).slice(0,90))out[k]=shape(v[k],depth+1);return out;}
 return typeof v;
}
let stage='account';
try{
 const client=createYouDrawClient();const a=await client.account();
 if(a?.data?.environment!=='live'||a.data.livemode!==true)throw Error('Unexpected account environment');
 console.log('[youdraw.check] live credential accepted');
 stage='products';const p=await client.products(1);
 if(!Array.isArray(p?.data))throw Error('Unexpected product list');
 console.log('[youdraw.check] list count='+p.data.length+' schema='+JSON.stringify(shape(p)));
 if(p.data[0]?.id!=null){
  stage='product';const detail=await client.product(String(p.data[0].id));
  console.log('[youdraw.check] product schema='+JSON.stringify(shape(detail)));
  const variant=detail?.data?.variants?.find(v=>typeof v?.sku==='string'&&v.sku);
  if(variant){
   stage='quote';
   try{const q=await client.shippingQuote('01001000',[{sku:variant.sku,quantity:1}]);console.log('[youdraw.check] quote schema='+JSON.stringify(shape(q)));}
   catch(e){console.log('[youdraw.check] quote not verified; status='+String(e.status??'unknown'));}
  }
 }
 stage='orders';const orders=await client.orders(1);
 if(!Array.isArray(orders?.data))throw Error('Unexpected orders list');
 console.log('[youdraw.check] order read accepted; count='+orders.data.length+' schema='+JSON.stringify(shape(orders)));
}catch(e){console.error('[youdraw.check] failed at '+stage+' status='+String(e.status??'invalid_schema'));process.exitCode=1;}
