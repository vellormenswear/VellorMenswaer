import test from 'node:test';
import assert from 'node:assert/strict';
import {attemptYouDrawCancellation} from '../lib/youdraw-cancellation-core.mjs';
const job={provider_order_id:'123',provider_order_code:'YD-123',request_payload:{}};
const validate=(data,p,id)=>{assert.equal(data.id,id);return data};
const response=status=>({data:{id:'123',public_code:'YD-123',status}});
test('404 remains an unconfirmed supplier result, never local cancellation failure',async()=>{
 let reads=0,mutations=0;
 const result=await attemptYouDrawCancellation(job,{order:async()=>{reads++;throw Object.assign(Error('not found'),{status:404})},cancelOrder:async()=>{mutations++}},validate);
 assert.deepEqual(result,{confirmed:false,error:'provider_http_404'});assert.equal(reads,2);assert.equal(mutations,0);
});
test('already canceled, unpaid cancel and paid supplier orders remain distinct',async()=>{
 let state='canceled',calls=0;
 const client={order:async()=>response(state),cancelOrder:async ref=>{assert.equal(ref,'YD-123');calls++;state='canceled'}};
 assert.deepEqual(await attemptYouDrawCancellation(job,client,validate),{confirmed:true,status:'canceled'});assert.equal(calls,0);
 state='pending_payment';assert.deepEqual(await attemptYouDrawCancellation(job,client,validate),{confirmed:true,status:'canceled'});assert.equal(calls,1);
 state='in_production';assert.deepEqual(await attemptYouDrawCancellation(job,client,validate),{confirmed:false,status:'in_production',error:'provider_manual_cancellation_required'});assert.equal(calls,1);
});
test('unknown in-flight creation cannot be declared canceled remotely',async()=>{
 const client={order:async()=>assert.fail(),cancelOrder:async()=>assert.fail()};
 assert.deepEqual(await attemptYouDrawCancellation({create_started_at:'now'},client),{confirmed:false,error:'provider_creation_unresolved'});
 assert.deepEqual(await attemptYouDrawCancellation({},client),{confirmed:true,not_created:true});
});
