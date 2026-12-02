// Short-lived, single-consumption prefetch; never persists administrative data.
export function createAdminReads(fetcher,{clock=()=>Date.now(),ttl=5000,max=4}={}){
 const inFlight=new Map(),warm=new Map();let epoch=0;
 function clear(){epoch++;inFlight.clear();warm.clear();}
 function read(path,{prefetch=false}={}){
  const cached=warm.get(path);
  if(cached){if(clock()-cached.at<=ttl){if(!prefetch)warm.delete(path);return Promise.resolve(cached.data);}warm.delete(path);}
  const pending=inFlight.get(path);if(pending){if(!prefetch)pending.consumed=true;return pending.promise;}
  const current=epoch,entry={consumed:!prefetch};
  const request=Promise.resolve().then(()=>fetcher(path)).then(data=>{
   if(epoch!==current)throw new Error('Consulta substituída por atualização mais recente.');
   if(prefetch&&!entry.consumed){while(warm.size>=max)warm.delete(warm.keys().next().value);warm.set(path,{data,at:clock()});}
   return data;
  });
  entry.promise=request;inFlight.set(path,entry);
  const release=()=>{if(inFlight.get(path)===entry)inFlight.delete(path)};
  request.then(release,release);return request;
 }
 return {read,prefetch:path=>read(path,{prefetch:true}),clear};
}
export const adminPrefetchPath=tab=>({products:'admin/products?view=summary',orders:'admin/orders?filter=all&page=1',categories:'admin/categories'})[tab]||null;
