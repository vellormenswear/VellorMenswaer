import test from 'node:test';
import {quoteSneckers,SNECKERS_SUPPLIER_ID} from '../lib/superfrete-checkout.mjs';
import {createSuperFreteClient} from '../lib/superfrete-client.mjs';
const branch='fix/restore-original-freight-layout-20261214';
test('One-time live integration verification of exact checkout shipping engine',{skip:process.env.VERCEL_ENV!=='production'||process.env.VERCEL_GIT_COMMIT_REF!==branch,timeout:45000},async()=>{
 const product_id='95444559-7d54-4441-b5ce-9fc10ec3121d';
 const groups=[{supplier_id:SNECKERS_SUPPLIER_ID,items:[{product_id,category_id:'a7979cd7-4823-4ce9-9127-2bb6c6505dd0',qty:1,sneckers_watch:false}]}];
 const query=async()=>({rows:[{value:{[product_id]:{min:2,max:2,handling:0}}}]});
 try{
 const client=createSuperFreteClient({fetchImpl:async(url,opts)=>{const response=await fetch(url,opts);const j=await response.clone().json().catch(()=>null);console.log('SF_ENGINE_RAW '+JSON.stringify({status:response.status,rows:Array.isArray(j)?j.filter(v=>v&&[3,31].includes(Number(v.id))).map(v=>({id:v.id,price:typeof v.price==='number'?v.price:null,delivery_time:Number.isInteger(v.delivery_time)?v.delivery_time:null,has_error:typeof v.has_error==='boolean'?v.has_error:null,error:Boolean(v.error),packages:Array.isArray(v.packages)?v.packages.map(p=>({format:typeof p.format==='string'&&/^[a-z_-]{1,30}$/i.test(p.format)?p.format:null,weight:Number(p.weight),height:Number(p.dimensions?.height),width:Number(p.dimensions?.width),length:Number(p.dimensions?.length)})):null})):null}));return response;}});
 const result=await quoteSneckers(groups,{cep:'20020050'},{query,client});
 console.log('SF_ENGINE_RESULT '+JSON.stringify({options:result.options}));
 }catch(e){console.log('SF_ENGINE_FAILURE '+JSON.stringify({status:e.status||null,reason:e.reason||null}));}
});