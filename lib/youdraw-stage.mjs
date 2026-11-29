// Canonical provider states only. Payment and shipping are separate from customer payment.
export function youdrawShipments(order){
 const result=[],seen=new Set();
 for(const s of Array.isArray(order?.shipments)?order.shipments:[]){
  if(typeof s?.tracking_code!=='string'||!s.tracking_code.trim()||s.tracking_code.length>120||seen.has(s.tracking_code))continue;
  seen.add(s.tracking_code);let tracking_url=null;
  try{const u=new URL(s.tracking_url);if(u.protocol==='https:'&&!u.username&&!u.password)tracking_url=u.href}catch{}
  result.push({tracking_code:s.tracking_code,carrier:typeof s.carrier==='string'?s.carrier.slice(0,100):null,tracking_url});
 }
 return result;
}
export function youdrawOperationalStage(order,confirmed,current){
 if(!confirmed)return null;
 const desired=({pending_payment:'paid',paid:'paid',in_production:'preparing',shipped:'shipped',delivered:'delivered'})[order.status];
 const ranks={awaiting_payout:0,paid:1,preparing:2,shipped:3,delivered:4};
 if(!desired||!Object.hasOwn(ranks,current)||ranks[desired]<ranks[current])return null;
 return {group:desired,order:({paid:'paid',preparing:'processing',shipped:'shipped',delivered:'delivered'})[desired]};
}

export function mergeYouDrawProviderStatus(previous,next){
 const rank={awaiting_art:0,pending_payment:1,paid:2,in_production:3,shipped:4,delivered:5};
 if(!previous||previous==='other')return next;
 if(next==='other')return previous;
 if(['returned','canceled'].includes(previous))return previous;
 if(next==='returned'&&['shipped','delivered'].includes(previous))return next;
 if(next==='canceled')return ['awaiting_art','pending_payment'].includes(previous)?next:previous;
 return (rank[next]??-1)>=(rank[previous]??-1)?next:previous;
}
