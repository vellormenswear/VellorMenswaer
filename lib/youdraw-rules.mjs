// Only YouDraw-mapped items must be passed to this function.
// A fallback is a customer tariff, never a confirmed supplier freight.
export function configuredYouDrawFallback(value=process.env.YOUDRAW_FALLBACK_SHIPPING_CENTS){
 if(typeof value!=='string'||!/^\d+$/.test(value))return null;
 const cents=Number(value);
 return Number.isSafeInteger(cents)?cents:null;
}
export function youdrawShipping(lines,supplierShippingCents,{fallbackCents=configuredYouDrawFallback()}={}){
 const validCents=value=>Number.isSafeInteger(value)&&value>=0;
 if(!Array.isArray(lines)||!lines.length||(supplierShippingCents!=null&&!validCents(supplierShippingCents))||(fallbackCents!=null&&!validCents(fallbackCents)))throw new TypeError('Cotação YouDraw inválida.');
 let quantity=0;
 for(const line of lines){if(!Number.isSafeInteger(line?.qty)||line.qty<1)throw new TypeError('Quantidade inválida.');quantity+=line.qty;}
 if(!Number.isSafeInteger(quantity))throw new TypeError('Quantidade inválida.');
 const actual=supplierShippingCents??null;
 return {quantity,customer_shipping_cents:quantity>=4?0:actual??fallbackCents??null,supplier_shipping_cents:actual};
}
export function normalizeRecipientCpf(value){
 if(typeof value!=='string'||!(/^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(value.trim())))return null;
 const cpf=value.replace(/\D/g,'');
 if(/^(\d)\1{10}$/.test(cpf))return null;
 for(let i=9;i<=10;i++){
  let sum=0;for(let j=0;j<i;j++)sum+=Number(cpf[j])*(i+1-j);
  const digit=(sum*10)%11;if((digit===10?0:digit)!==Number(cpf[i]))return null;
 }
 return cpf;
}
