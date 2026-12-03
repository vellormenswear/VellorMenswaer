// Presentation only. The source estimates are not changed.
globalThis.VellorDeliveryDate=function(min,max=min,now=new Date()){
 if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<0||max<min)return 'Prazo em atualização';
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=k=>Number(parts.find(p=>p.type===k)?.value);
 const start=new Date(Date.UTC(get('year'),get('month')-1,get('day')));
 // Fixed national holidays; regional carrier calendars are not supplied by the quote.
 const holidays=new Set(['1-1','4-21','5-1','9-7','10-12','11-2','11-15','11-20','12-25']);
 function end(n){const d=new Date(start);while(n>0){d.setUTCDate(d.getUTCDate()+1);if(!Number.isFinite(d.getTime()))return null;if(d.getUTCDay()!==0&&d.getUTCDay()!==6&&!holidays.has((d.getUTCMonth()+1)+'-'+d.getUTCDate()))n--;}return d;}
 const a=end(min),b=end(max);if(!a||!b)return 'Prazo em atualização';
 const format=d=>[String(d.getUTCDate()).padStart(2,'0'),String(d.getUTCMonth()+1).padStart(2,'0'),d.getUTCFullYear()].join('/');
 return a.getTime()===b.getTime()?'Previsão de entrega: '+format(a):'Previsão de entrega entre '+format(a)+' e '+format(b);
};
