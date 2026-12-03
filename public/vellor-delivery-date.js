// Presentation only. The source estimates are not changed.
globalThis.VellorDeliveryDate=function(min,max=min,now=new Date()){
 if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<0||max<min)return 'Prazo em atualização';
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=k=>Number(parts.find(p=>p.type===k)?.value);
 const start=new Date(Date.UTC(get('year'),get('month')-1,get('day')));
 function end(n){const d=new Date(start);const weeks=Math.floor(n/5);if(weeks>0&&d.getUTCDay()>0&&d.getUTCDay()<6){d.setUTCDate(d.getUTCDate()+weeks*7);n%=5;}while(n>0){d.setUTCDate(d.getUTCDate()+1);if(d.getUTCDay()!==0&&d.getUTCDay()!==6)n--;}return d;}
 const a=end(min),b=end(max);
 const format=d=>[String(d.getUTCDate()).padStart(2,'0'),String(d.getUTCMonth()+1).padStart(2,'0'),d.getUTCFullYear()].join('/');
 return 'Previsão de entrega entre '+format(a)+' e '+format(b);
};
