// Prazo comercial de postagem: 3 dias corridos (72 horas) após a aprovação.
export const SHIPPING_DISPATCH_WINDOW_HOURS=72;
const HOUR=3600000;
export function shippingDeadline(paidAt,now=new Date(),acquisitionDays=null){
 if(!paidAt)return null;
 const paid=new Date(paidAt),clock=new Date(now);
 if(!Number.isFinite(paid.getTime())||!Number.isFinite(clock.getTime()))return null;
 const end=Number.isSafeInteger(acquisitionDays)&&acquisitionDays>=0?addAcquisitionDays(paid,acquisitionDays):new Date(paid.getTime()+SHIPPING_DISPATCH_WINDOW_HOURS*HOUR);
 const hoursRemaining=(end.getTime()-clock.getTime())/HOUR;
 return {deadline_at:end.toISOString(),
  hours_remaining:Math.ceil(hoursRemaining),
  alert:hoursRemaining<0?'late':hoursRemaining<=24?'urgent':'on_track'};
}
// Same fixed national holidays and local calendar as the public delivery estimator.
function addAcquisitionDays(paid,days){const d=new Date(paid);const holidays=new Set(['1-1','4-21','5-1','9-7','10-12','11-2','11-15','11-20','12-25']);while(days>0){d.setUTCDate(d.getUTCDate()+1);const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',weekday:'short',month:'numeric',day:'numeric'}).formatToParts(d);const get=k=>parts.find(p=>p.type===k)?.value;if(!['Sat','Sun'].includes(get('weekday'))&&!holidays.has(Number(get('month'))+'-'+Number(get('day'))))days--;}return d;}
export function isShipmentPending(row){
 const total=Number(row.shipment_count||0),finished=Number(row.shipments_finished||0);
 if(total>0)return finished<total;
 return !['shipped','delivered','canceled','refunded'].includes(row.status);
}
export function shippingAlerts(orders,now=new Date()){
 return orders.filter(o=>o.payment_status==='approved'&&isShipmentPending(o)&&o.paid_at)
  .map(o=>({...o,shipping_sla:shippingDeadline(o.paid_at,now,o.acquisition_dispatch_days??null)}))
  .filter(o=>o.shipping_sla)
  .sort((a,b)=>new Date(a.shipping_sla.deadline_at)-new Date(b.shipping_sla.deadline_at));
}
