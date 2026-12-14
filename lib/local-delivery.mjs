// Vellorsnekers own delivery, restricted to verified Ilha do Governador destinations.
export const LOCAL_DELIVERY_ID=10001;
export const LOCAL_DELIVERY_NAME='Entrega própria VellorWear';
export const LOCAL_PREPARATION=Object.freeze({min:1,max:2});
export const LOCAL_TRANSIT=Object.freeze({min:1,max:2});
const normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const districts=new Set(['ilha do governador','bancarios','cacuia','cocota','freguesia ilha do governador','freguesia','galeao','jardim carioca','jardim guanabara','monero','pitangueiras','portuguesa','praia da bandeira','ribeira','taua','zumbi','tubiacanga','guarabu','dende','colonia z10','colonia de pescadores z10','parque taua','nossa senhora das gracas']);
const postal=v=>String(v??'').replace(/[-.\s]/g,'');
const candidate=a=>/^219\d{5}$/.test(postal(a?.cep))&&normalize(a?.city)==='rio de janeiro'&&normalize(a?.state)==='rj';
export function isVerifiedIslandPostal(cep,record){
 return /^\d{8}$/.test(cep)&&cep.startsWith('219')&&record&&!record.erro&&postal(record.cep)===cep&&normalize(record.localidade)==='rio de janeiro'&&normalize(record.uf)==='rj'&&districts.has(normalize(record.bairro));
}
export async function isIslandDelivery(address,{lookup=globalThis.fetch}={}){
 if(!candidate(address))return false;
 const cep=postal(address.cep);
 try{const response=await lookup('https://viacep.com.br/ws/'+cep+'/json/',{signal:AbortSignal.timeout(5000),redirect:'error',cache:'no-store'});if(!response.ok)return false;const record=await response.json();return Boolean(isVerifiedIslandPostal(cep,record)&&districts.has(normalize(address.neighborhood)));}catch{return false;}
}
export function localDeliveryTerms(items){return {items:items.map(i=>({product_id:i.product_id,min:1,max:2,handling:0})),min:1,max:2};}
export function localDeliveryQuote(group,address,selected){
 const terms=localDeliveryTerms(group.items),option={service_id:LOCAL_DELIVERY_ID,service_name:LOCAL_DELIVERY_NAME,shipping_cents:0,delivery_days_min:2,delivery_days_max:4};
 const freight=selected===LOCAL_DELIVERY_ID?{customer_shipping_cents:0,supplier_shipping_cents:0,delivery_days:2,delivery_days_min:2,delivery_days_max:4,superfrete:{mode:'local_delivery',service_id:LOCAL_DELIVERY_ID,service_name:LOCAL_DELIVERY_NAME,shipping_cents:0,destination:postal(address.cep),terms,preparation_days_min:1,preparation_days_max:2,transit_days_min:1,transit_days_max:2}}:null;
 return {group_id:group.supplier_id,options:[option],selected:freight?LOCAL_DELIVERY_ID:null,freight};
}
export const isLocalDelivery=snapshot=>snapshot?.mode==='local_delivery'&&snapshot?.service_id===LOCAL_DELIVERY_ID;
