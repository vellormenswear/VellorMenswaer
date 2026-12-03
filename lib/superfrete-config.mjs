// Configuration applies solely to the existing, owner-approved Vellorsnekers account.
export const SNECKERS_SUPPLIER_ID='032f0d63-b791-40c4-a004-4da59aca10b0';
export const SNECKERS_ORIGIN='21920000';
export const SNECKERS_TERMS_KEY='superfrete_vellorsnekers_acquisition';
export function validAcquisitionTerms(t){
 return Boolean(t&&['min','max','handling'].every(k=>Number.isSafeInteger(t[k])&&t[k]>=0)&&t.max>=t.min&&Number.isSafeInteger(t.max+t.handling));
}
