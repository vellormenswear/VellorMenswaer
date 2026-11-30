export function refundReceiptState(order,info){
 const approved=order?.payment_status==='approved';
 const canceled=order?.status==='canceled';
 const requested=order?.status==='cancel_requested'&&info?.payment_method==='pix';
 const visible=approved&&(canceled||requested);
 const identified=Boolean(info&&['pix','credit_card'].includes(info.payment_method));
 const cardComplete=info?.payment_method!=='credit_card'||info.canceled_count===info.group_count;
 const expected=info?.payment_method==='credit_card'?info.total_cents:order?.total_cents;
 return {visible,identified,canConfirm:visible&&canceled&&identified&&cardComplete,expected,requested};
}
export function receiptAmount(value){
 const raw=String(value??'').trim();
 if(!/^\d+(?:[.,]\d{1,2})?$/.test(raw))return null;
 const cents=Math.round(Number(raw.replace(',','.'))*100);
 return Number.isSafeInteger(cents)&&cents>0?cents:null;
}
