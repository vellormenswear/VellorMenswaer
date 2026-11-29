// One explicit, isolated smoke test using synthetic documentation and the user's confirmed free tier.
import assert from 'node:assert/strict';
import {freeGeminiConfig,suggestWithFreeGemini} from '../lib/supplier-adapter-gemini.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='vellor-qa-browser-gemini-marketing-20261129')process.exit(0);
const limits=freeGeminiConfig();assert.ok(limits,'Free Gemini configuration unavailable');
assert.deepEqual({rpm:limits.rpm,rpd:limits.rpd,tpm:limits.tpm},{rpm:15,rpd:500,tpm:250000});
const summary={base_urls:['https://api.example.com/'],endpoints:[{path:'/items',authentication:[{auth:'bearer'}],parameters:[],arrays:[{path:'data',items:[{path:'product_ref',type:'string'},{path:'title',type:'string'},{path:'options',type:'array',items:[{path:'variant_ref',type:'string'},{path:'sku',type:'string'},{path:'color',type:'string'},{path:'size',type:'string'},{path:'cost_cents',type:'integer'},{path:'stock',type:'integer'},{path:'image_url',type:'string'},{path:'preparation_days',type:'integer'},{path:'delivery_days_min',type:'integer'},{path:'delivery_days_max',type:'integer'}]}]}]}]};
const cache=new Map(),reservations=[],calls=[];
const sql=async(q,p)=>q.startsWith('SELECT')?{rows:cache.has(p[0])?[{suggestion:cache.get(p[0])}]:[]}:(cache.set(p[0],JSON.parse(p[1])),{rows:[]});
const transaction=async fn=>fn({query:async(q,p)=>{if(q.startsWith('INSERT'))reservations.push(p[0]);return {rows:[{minute_requests:reservations.length,daily_requests:reservations.length,minute_tokens:reservations.reduce((a,b)=>a+b,0)}]}}});
const fetcher=async(url,opts)=>{calls.push(url.endsWith(':countTokens')?'countTokens':'generateContent');assert.ok(calls.length<=2);return fetch(url,opts)};
try{
 const r=await suggestWithFreeGemini(summary,{sql,transaction,fetcher});
 assert.ok(r.suggestion);assert.equal(r.suggestion.catalog_path,'/items');assert.equal(r.suggestion.items_path,'data');assert.equal(r.suggestion.fields.product_id,'product_ref');assert.equal(r.suggestion.fields.variant_id,'variant_ref');
 const again=await suggestWithFreeGemini(summary,{sql,transaction,fetcher});assert.equal(again.cached,true);assert.equal(calls.length,2);assert.equal(reservations.length,2);
 console.log('[gemini.live.qa] Real free-tier Gemini 3.5 Flash-Lite: schema mapping validated, two reserved calls, cache reused with no additional calls.');
}catch(e){console.log('[gemini.live.qa] FAIL: '+String(e.message).slice(0,200));process.exitCode=1}
