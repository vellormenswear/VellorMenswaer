import test from 'node:test';
const branch='fix/superfrete-route-validation-20261214';
test('Read-only same-postal-code SuperFrete diagnostic',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:45000},async()=>{
 const token=process.env.SUPERFRETE_TOKEN?.trim();
 if(!token){console.log('SF_ROUTE_TEST missing credential');return}
 const box={height:5,width:25,length:30,weight:0.4};
 for(const [mode,to,services] of [['control','20020050','3,31'],['same','21920000','3,31'],['same_loggi','21920000','31'],['same_jadlog','21920000','3']]){
 try{
 const r=await fetch('https://api.superfrete.com/api/v0/calculator',{method:'POST',headers:{Authorization:'Bearer '+token,'User-Agent':'VellorWear (contato@vellorwear.com.br)','Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({from:{postal_code:'21920000'},to:{postal_code:to},services,package:box}),signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});
 const j=await r.json().catch(()=>null);
 const clean=v=>typeof v==='string'?v.replace(/[\w.+-]+@[\w.-]+\.[a-z]+/gi,'[email]').replace(/\d{5,}/g,'[number]').replace(/(?:Bearer\s+)?[A-Za-z0-9_-]{32,}/g,'[redacted]').slice(0,300):null;
 console.log('SF_ROUTE_TEST '+JSON.stringify({mode,status:r.status,message:clean(j?.message),error:clean(j?.error),rows:Array.isArray(j)?j.map(q=>({id:Number(q?.id),has_error:q?.has_error===true,error:clean(q?.error),price:typeof q?.price==='number'?q.price:null,days:q?.delivery_time})):null}));
 }catch(e){console.log('SF_ROUTE_TEST '+JSON.stringify({mode,error:e.name==='TimeoutError'?'timeout':'network'}))}
 }
});