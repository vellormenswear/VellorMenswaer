// Only YouDraw-mapped items must be passed to this function.
// Supplier freight is retained separately from the customer's free-shipping benefit.
export function youdrawShipping(lines,supplierShippingCents){
 if(!Array.isArray(lines)||!lines.length||!Number.isSafeInteger(supplierShippingCents)||supplierShippingCents<0)throw new TypeError('Cotação YouDraw inválida.');
 let quantity=0;
 for(const line of lines){if(!Number.isSafeInteger(line?.qty)||line.qty<1)throw new TypeError('Quantidade inválida.');quantity+=line.qty;}
 if(!Number.isSafeInteger(quantity))throw new TypeError('Quantidade inválida.');
 return {quantity,customer_shipping_cents:quantity>=4?0:supplierShippingCents,supplier_shipping_cents:supplierShippingCents};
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
