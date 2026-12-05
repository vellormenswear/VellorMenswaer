// Configuration applies solely to the existing, owner-approved Vellorsnekers account.
export const SNECKERS_SUPPLIER_ID='032f0d63-b791-40c4-a004-4da59aca10b0';
export const SNECKERS_ORIGIN='21920000';
export const SNECKERS_TERMS_KEY='superfrete_vellorsnekers_acquisition';
export function validAcquisitionTerms(t){
 return Boolean(t&&['min','max','handling'].every(k=>Number.isSafeInteger(t[k])&&t[k]>=0)&&t.max>=t.min&&Number.isSafeInteger(t.max+t.handling));
}

// Existing classic watch category. One separately packed watch per parcel; 500 g is the previously quoted reference, not a measured weight.
export const WATCH_CATEGORY_ID='87ed4e27-5f46-45ae-91d2-caedb7b07d8f';
export const isSneckersWatch=item=>item?.supplier_id===SNECKERS_SUPPLIER_ID&&item.category_id===WATCH_CATEGORY_ID;
