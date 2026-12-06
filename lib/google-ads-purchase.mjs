// Marketing-only adapter. Reads the existing authenticated checkout response.
 // No database writes, payment calls, changes to the cart, or external traffic here.
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const destination=s=>typeof s==='string'&&/^AW-\d+\/[A-Za-z0-9_-]+$/.test(s);
export function confirmedPurchase(checkout,sendTo){
 if(!destination(sendTo)||checkout?.provider!=='infinitepay'||!uuid(checkout.checkout_id)||!Array.isArray(checkout.groups)||!checkout.groups.length)return null;
 const seen=new Set();let cents=0;
 for(const group of checkout.groups){
  if(!group||group.payment_status!=='approved'||group.checkout_batch_id!==checkout.checkout_id||!uuid(group.id)||!uuid(group.order_id)||seen.has(group.id)||!Number.isSafeInteger(group.amount_cents)||group.amount_cents<0)return null;
  seen.add(group.id);cents+=group.amount_cents;if(!Number.isSafeInteger(cents))return null;
 }
 if(cents<=0)return null;
 return {send_to:sendTo,value:cents/100,currency:'BRL',transaction_id:checkout.checkout_id};
}
// Intended for the independent marketing observer after tag/consent configuration.
// Never wait on advertising; never report a failed checkout or block a successful one.
export function createPurchaseObserver(){
 const sent=new Set();
 return function observe(checkout,{sendTo,consent,gtag}={}){
  try{
   if(consent!==true||typeof gtag!=='function')return false;
   const event=confirmedPurchase(checkout,sendTo);if(!event)return false;
   const key=event.send_to+'|'+event.transaction_id;if(sent.has(key))return false;
   sent.add(key);
   try{gtag('event','conversion',event);return true;}catch{sent.delete(key);return false;}
  }catch{return false;}
 };
}
