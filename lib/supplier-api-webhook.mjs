import {createHmac,timingSafeEqual,createHash} from 'node:crypto';
export function verifySupplierSignature(raw,signature,secret){
 if(typeof secret!=='string'||!secret||typeof signature!=='string'||!/^[a-fA-F0-9]{64}$/.test(signature))return false;
 return timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',secret).update(raw).digest());
}
export const supplierEventHash=raw=>createHash('sha256').update(raw).digest('hex');
