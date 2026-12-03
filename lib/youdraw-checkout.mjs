import {pixPlan} from './campaign-pricing.mjs';
import {quoteYouDrawGroup} from './youdraw-fulfillment.mjs';
import {createYouDrawClient} from './youdraw-client.mjs';
// Freight is distinct from merchandise; coupon and quantity rules still apply to merchandise.
export async function quoteProviderFreight(groups,address,{client}={}){
 const result={};
 for(const g of groups){
  if(g.integration_provider!=='youdraw')continue;
  if(!address){result[g.supplier_id]=null;continue;}
  client??=createYouDrawClient();
  result[g.supplier_id]=await quoteYouDrawGroup(client,address.cep,g.items);
 }
 return result;
}
export function applyProviderFreight(plan,shippingBySupplier){
 let shipping=0;
 const groups=plan.groups.map(g=>{
  if(g.integration_provider!=='youdraw'&&!Object.hasOwn(shippingBySupplier,g.supplier_id))return g;
  const q=shippingBySupplier[g.supplier_id];
  if(!q){shipping=null;return g;}
  if(shipping!==null)shipping+=q.customer_shipping_cents;
  return {...g,shipping_cents:q.customer_shipping_cents,supplier_shipping_cents:q.supplier_shipping_cents,total:g.total+q.customer_shipping_cents,cost:g.cost+q.supplier_shipping_cents};
 });
 const total=shipping===null?null:groups.reduce((s,g)=>s+g.total,0);
 const pix=total===null?null:total-(groups.every(g=>g.total>g.cost)?pixPlan(groups).floor:0);
 return {...plan,groups,shipping_cents:shipping,total_cents:total,pix_total_cents:pix};
}
