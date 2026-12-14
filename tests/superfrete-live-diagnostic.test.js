import test from 'node:test';
const branch='fix/restore-original-freight-layout-20261214';
test('One-time production SuperFrete read-only calculator diagnostic', {skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:40000},async()=>{
 const token=process.env.SUPERFRETE_TOKEN?.trim();
 if(!token){console.log('SF_LIVE_DIAGNOSTIC credential_missing');return}
 const common={from:{postal_code:'21920000'},to:{postal_code:'20020050'},services:'3,31'};
 const box={height:7,width:28,length:35,weight:.8};
 const options={own_hand:false,receipt:false,insurance_value:0,use_insurance_value:false};
 for(const [mode,payload] of [['original',{...common,package:box}],['explicit_options',{...common,package:box,options}],['products',{...common,products:[{...box,quantity:1}],options}]]){
 try{
 const r=await fetch('https://api.superfrete.com/api/v0/calculator',{method:'POST',headers:{Authorization:'Bearer '+token,'User-Agent':'VellorWear (contato@vellorwear.com.br)','Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000),redirect:'error',cache:'no-store'});
 const j=await r.json().catch(()=>null);
 const safeField=k=>/^(from|to|services|package|products|options|freight|package_dimensions_sum_or_weight)(\.[a-z0-9_]+)*$/i.test(k)?k:'other';
 const rows=Array.isArray(j)?j.filter(v=>v&&[3,31].includes(Number(v.id))).map(v=>({id:v.id,price:typeof v.price==='number'||/^\d+(\.\d+)?$/.test(v.price||'')?v.price:null,delivery_time:Number.isInteger(v.delivery_time)?v.delivery_time:null,has_error:typeof v.has_error==='boolean'?v.has_error:null,error:!!v.error,packages:Array.isArray(v.packages)?v.packages.map(p=>({format:p.format==='box'?'box':typeof p.format,weight:typeof p.weight,dimensions:!!p.dimensions})):null})):null;
 console.log('SF_LIVE_DIAGNOSTIC '+JSON.stringify({mode,status:r.status,rows,error_fields:j?.errors&&typeof j.errors==='object'?Object.keys(j.errors).map(safeField):[],response_type:Array.isArray(j)?'array':typeof j}));
 if(r.ok&&rows?.some(v=>v.price!==null&&!v.error&&v.delivery_time!==null))break;
 }catch(e){console.log('SF_LIVE_DIAGNOSTIC '+JSON.stringify({mode,error:e?.name==='TimeoutError'?'timeout':'network'}))}
 }
});