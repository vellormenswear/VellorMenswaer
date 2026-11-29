import {createYouDrawClient,YouDrawError} from './youdraw-client.mjs';
// Return only health and shape information; no identity, key, raw product data or URLs.
export async function youdrawDiagnostics(client=createYouDrawClient()){
 const account=await client.account();
 if(account?.data?.environment!=='live'||account.data.livemode!==true)throw new YouDrawError(409);
 const products=await client.products(1);
 if(!Array.isArray(products?.data))throw new YouDrawError(502);
 const row=products.data[0];
 let fields=[],variantFields=[];
 if(row?.id!=null){
  const detail=await client.product(String(row.id));
  if(!detail?.data||typeof detail.data!=='object')throw new YouDrawError(502);
  fields=Object.keys(detail.data).sort();
  if(Array.isArray(detail.data.variants)&&detail.data.variants[0]&&typeof detail.data.variants[0]==='object')variantFields=Object.keys(detail.data.variants[0]).sort();
 }
 return {authenticated:true,environment:'live',catalog_read:true,first_page_count:products.data.length,product_fields:fields,variant_fields:variantFields};
}
