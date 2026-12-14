import {LOCAL_DELIVERY_ID,isIslandDelivery,localDeliveryQuote} from './local-delivery.mjs';
import {createSuperFreteClient,SuperFreteError} from './superfrete-client.mjs';
// Exact existing supplier identity, confirmed in production DB; no name matching and no new account.
import {SNECKERS_SUPPLIER_ID,SNECKERS_ORIGIN,SNECKERS_TERMS_KEY,validAcquisitionTerms,SUPERFRETE_SERVICE_IDS} from './superfrete-config.mjs';
export {SNECKERS_SUPPLIER_ID,SNECKERS_ORIGIN,SNECKERS_TERMS_KEY};
export const isSneckers=g=>g?.supplier_id===SNECKERS_SUPPLIER_ID&&g.integration_provider!=='youdraw';
// Approved reference in order height, width, length (cm), weight (kg). Estimates, not weighed parcels.
const table=Object.freeze([[15,25,33,1.2],[26,25,33,2.5],[39,25,33,3.5],[26,45,33,5],[39,45,33,6],[39,45,33,7],[50,45,33,8],[50,45,33,9],[60,45,33,10],[60,45,33,11],[65,50,33,12],[65,50,33,14]]);
export function packageForPairs(items){
 const qty=items.reduce((n,i)=>{if(!Number.isSafeInteger(i.qty)||i.qty<1)throw Error('invalid_quantity');return n+i.qty},0);
 const row=table[qty-1];if(!row)throw Error('package_reference_unavailable');
 const [height,width,length,weight]=row;return {height,width,length,weight};
}
// A Jadlog partner point accepts 60 cm per side; the existing 10-pair estimate
// also fits Loggi's lower documented 11 kg limit. Split boxes, never limit purchases.
export function packagesForPairs(items){
 const total=items.reduce((n,i)=>{if(!Number.isSafeInteger(i.qty)||i.qty<1||!Number.isSafeInteger(n+i.qty))throw Error('invalid_quantity');return n+i.qty},0);
 if(!total)throw Error('invalid_quantity');
 const out=[];for(let remaining=total;remaining>0;remaining-=10)out.push(packageForPairs([{qty:Math.min(remaining,10)}]));return out;
}
export function packagesForWatches(items){
 const total=items.reduce((n,i)=>{if(!Number.isSafeInteger(i.qty)||i.qty<1||!Number.isSafeInteger(n+i.qty))throw Error('invalid_quantity');return n+i.qty},0);
 return Array.from({length:total},()=>({height:6,width:11,length:16,weight:0.5}));
}
// Standard packed references, not measured individual products. Dimensions in cm, weight in kg.
const CLOTHING_PACKAGES=Object.freeze({
 'a7979cd7-4823-4ce9-9127-2bb6c6505dd0':Object.freeze({height:7,width:28,length:35,weight:0.8}),
 '14141cdd-9c65-47cc-bbad-8dd4210218ca':Object.freeze({height:5,width:25,length:30,weight:0.4})
});
const SHOE_CATEGORIES=new Set(['28f60d8d-219a-4bc0-99ed-41dabeda5a6b','d4fa4f98-58ec-4182-9508-daaa655dd4d8']);
export function packagesForClothing(items){
 const counts=new Map();
 for(const i of items){
  if(!Object.hasOwn(CLOTHING_PACKAGES,i.category_id))throw Error('package_reference_unavailable');
  if(!Number.isSafeInteger(i.qty)||i.qty<1)throw Error('invalid_quantity');
  const count=(counts.get(i.category_id)||0)+i.qty;
  if(!Number.isSafeInteger(count))throw Error('invalid_quantity');
  counts.set(i.category_id,count);
 }
 const parcels=[];
 for(const [category,count] of counts){
  const p=CLOTHING_PACKAGES[category];
  const max=Math.min(Math.floor(60/p.height),Math.floor(11/p.weight));
  for(let left=count;left>0;left-=max){
   const qty=Math.min(left,max);
   parcels.push({height:p.height*qty,width:p.width,length:p.length,weight:Math.round(p.weight*qty*1000)/1000});
  }
 }
 return parcels;
}
export function packagesForNonWatches(items){
 const shoes=[],clothing=[];
 for(const i of items){
  if(Object.hasOwn(CLOTHING_PACKAGES,i.category_id))clothing.push(i);
  else if(i.category_id===undefined||SHOE_CATEGORIES.has(i.category_id))shoes.push(i); // legacy shoe fixtures without category
  else throw Error('package_reference_unavailable');
 }
 return [...(shoes.length?packagesForPairs(shoes):[]),...packagesForClothing(clothing)];
}
async function quoteParcel(client,address,parcel){
 const args={from:SNECKERS_ORIGIN,to:address.cep,package:parcel};
 try{return await client.quote({...args,services:[...SUPERFRETE_SERVICE_IDS]});}
 catch(e){if(![400,422].includes(e.status))throw e;console.warn('[superfrete.carrier.rejected]',{services:[...SUPERFRETE_SERVICE_IDS],status:e.status,reason:e.reason||'unavailable'});}
 const responses=await Promise.all(SUPERFRETE_SERVICE_IDS.map(async id=>{try{return await client.quote({...args,services:[id]});}catch(e){if([400,422].includes(e.status)){console.warn('[superfrete.carrier.rejected]',{services:[id],status:e.status,reason:e.reason||'unavailable'});return [];}throw e;}}));
 return responses.flat();
}
async function quoteParcels(client,address,parcels){
 if(parcels.length===1)return quoteParcel(client,address,parcels[0]);
 const bySize=new Map(),all=[];
 for(const parcel of parcels){const key=JSON.stringify(parcel);if(!bySize.has(key))bySize.set(key,await quoteParcel(client,address,parcel));all.push(bySize.get(key));}
 return SUPERFRETE_SERVICE_IDS.flatMap(service_id=>{
  const rows=all.map(q=>q.find(r=>r.service_id===service_id));if(rows.some(r=>!r))return [];
  const shipping_cents=rows.reduce((n,r)=>n+r.shipping_cents,0);if(!Number.isSafeInteger(shipping_cents))throw new SuperFreteError(502);
  return [{service_id,service_name:rows[0].service_name,shipping_cents,delivery_days:Math.max(...rows.map(r=>r.delivery_days)),packages:rows.flatMap(r=>r.packages)}];
 });
}
export function validateShippingSelection(value){
 if(value===undefined||value===null||value==='')return null;
 if(value!==LOCAL_DELIVERY_ID&&!SUPERFRETE_SERVICE_IDS.includes(value))throw Error('invalid_shipping_service');return value;
}
export async function acquisitionTerms(query,items,{lock=false}={}){
 const r=await query('SELECT value FROM store_settings WHERE key=$1'+(lock?' FOR SHARE':''),[SNECKERS_TERMS_KEY]);
 const map=r.rows[0]?.value;
 const terms=items.map(i=>{const t=map?.[i.product_id];if(!validAcquisitionTerms(t))throw Error('acquisition_terms_missing');return {product_id:i.product_id,min:t.min,max:t.max,handling:t.handling};});
 return {items:terms,min:Math.max(...terms.map(t=>t.min+t.handling)),max:Math.max(...terms.map(t=>t.max+t.handling))};
}
export async function quoteSneckers(groups,address,{service,query,client,localLookup}={}){
 const group=groups.find(isSneckers);if(!group)return null;
 const selected=validateShippingSelection(service);
 if(!address)return {group_id:group.supplier_id,options:[],selected:null,freight:null};
 if(await isIslandDelivery(address,{lookup:localLookup}))return localDeliveryQuote(group,address,selected);
 const watches=group.items.filter(i=>i.sneckers_watch===true),shoes=group.items.filter(i=>i.sneckers_watch!==true);
 const shoeParcels=packagesForNonWatches(shoes),watchParcels=packagesForWatches(watches);
 const parcels=[...shoeParcels,...watchParcels],terms=await acquisitionTerms(query,group.items);
 const transport=client||createSuperFreteClient();
 const shoeQuotes=shoeParcels.length?await quoteParcels(transport,address,shoeParcels):[];
 const watchQuotes=watchParcels.length?await quoteParcels(transport,address,watchParcels):[];
 const quotes=!watches.length?shoeQuotes:!shoes.length?watchQuotes:shoeQuotes.flatMap(s=>{
  const w=watchQuotes.find(r=>r.service_id===s.service_id);if(!w)return [];
  return [{...s,shipping_cents:s.shipping_cents+w.shipping_cents,delivery_days:Math.max(s.delivery_days,w.delivery_days),packages:[...s.packages,...w.packages]}];
 });
 if(!quotes.length){const e=new SuperFreteError(422);e.reason='no_valid_services';throw e;}
 const cheapest=quotes.reduce((best,q)=>!best||q.shipping_cents<best.shipping_cents||(q.shipping_cents===best.shipping_cents&&q.service_id<best.service_id)?q:best,null);
 const customerShipping=q=>!shoes.length||q.service_id===cheapest.service_id?0:(shoeQuotes.find(s=>s.service_id===q.service_id)?.shipping_cents??q.shipping_cents);
 const options=quotes.map(q=>({service_id:q.service_id,service_name:q.service_name,shipping_cents:customerShipping(q),delivery_days_min:terms.min+q.delivery_days,delivery_days_max:terms.max+q.delivery_days}));
 const q=quotes.find(q=>q.service_id===selected);
 const freight=q?{customer_shipping_cents:customerShipping(q),supplier_shipping_cents:q.shipping_cents,delivery_days:q.delivery_days,delivery_days_min:terms.min+q.delivery_days,delivery_days_max:terms.max+q.delivery_days,superfrete:{service_id:q.service_id,service_name:q.service_name,shipping_cents:q.shipping_cents,transit_days:q.delivery_days,origin:SNECKERS_ORIGIN,destination:String(address.cep).replace(/-/g,''),reference_package:parcels[0],reference_packages:parcels,packages:q.packages,terms}}:null;
 return {group_id:group.supplier_id,options,selected:q?selected:null,freight};
}
export function publicSneckersQuote(q){return q?{options:q.options,selected:q.selected}:undefined;}
