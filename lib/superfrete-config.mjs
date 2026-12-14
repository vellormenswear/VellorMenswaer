// Configuration applies solely to the existing, owner-approved Vellorsnekers account.
export const SNECKERS_SUPPLIER_ID='032f0d63-b791-40c4-a004-4da59aca10b0';
export const SNECKERS_ORIGIN='21920000';
export const SNECKERS_TERMS_KEY='superfrete_vellorsnekers_acquisition';
export function validAcquisitionTerms(t){
 return Boolean(t&&['min','max','handling'].every(k=>Number.isSafeInteger(t[k])&&t[k]>=0)&&t.max>=t.min&&Number.isSafeInteger(t.max+t.handling));
}

// Existing watch categories (classic, digital and sport). One separately packed watch per parcel; 500 g is the previously quoted reference, not a measured weight.
export const WATCH_CATEGORY_ID='87ed4e27-5f46-45ae-91d2-caedb7b07d8f';
const WATCH_CATEGORY_IDS=new Set([WATCH_CATEGORY_ID,'ea76ae64-a475-4e32-b557-d1fc21d0b6aa','f1f3666c-f3e8-48a2-b352-49b283cea2c4']);
export const isSneckersWatch=item=>item?.supplier_id===SNECKERS_SUPPLIER_ID&&WATCH_CATEGORY_IDS.has(item.category_id);

// Customer-selectable services; Mini Envios is not offered for current standard parcel weights.
export const SUPERFRETE_SERVICE_IDS=Object.freeze([3,31,1,2,33]);
export const SUPERFRETE_CARRIERS=Object.freeze({1:'correios',2:'correios',3:'jadlog',31:'loggi',33:'jt'});
export const superfreteCarrierName=carrier=>({correios:'Correios',jadlog:'Jadlog',loggi:'Loggi',jt:'J&T Express'})[carrier]||'SuperFrete';
