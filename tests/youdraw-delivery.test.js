import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {acceptYouDrawDelivery,MAX_BODY_BYTES} from '../lib/youdraw-delivery.mjs';
import {youdrawDiagnostics} from '../lib/youdraw-diagnostics.mjs';
const secret='whsec_fixture',timestamp='1788796800',now=Number(timestamp)*1000;
function event(type='order.created',data={order:{public_code:'YD-123',external_reference:'vellor-order',customer:{document:'secret-document'}}},bad=false){
 const body=JSON.stringify({id:'event-1',type,data});
 const signature=bad?'v1='+'0'.repeat(64):'v1='+createHmac('sha256',secret).update(timestamp+'.'+body).digest('hex');
 return new Request('https://example.com/api/webhooks/youdraw',{method:'POST',headers:{'x-youdraw-event':type,'x-youdraw-delivery':'delivery-1','x-youdraw-timestamp':timestamp,'x-youdraw-signature':signature},body});
}
test('signed test event has no business side effects',async()=>{
 const r=await acceptYouDrawDelivery(event('webhook.test',{}),{secret,now,query:()=>{throw Error('no DB write permitted');}});
 assert.deepEqual(r,{status:200,body:{received:true,test:true}});
});
test('signed commercial delivery deduplicates with unique inbox and stores references only',async()=>{
 let calls=0;const query=async(q,args)=>{assert.match(q,/ON CONFLICT DO NOTHING/);assert.deepEqual(args,['delivery-1','event-1','order.created','YD-123','vellor-order',null]);return{rowCount:++calls===1?1:0}};
 assert.deepEqual((await acceptYouDrawDelivery(event(),{secret,now,query})).body,{received:true,duplicate:false});
 assert.deepEqual((await acceptYouDrawDelivery(event(),{secret,now,query})).body,{received:true,duplicate:true});
});
test('forged/expired/unconfigured deliveries cannot write; unavailable DB triggers retry',async()=>{
 const query=()=>{throw Error('DB down')};
 assert.equal((await acceptYouDrawDelivery(event('order.created',{},true),{secret,now,query})).status,400);
 assert.equal((await acceptYouDrawDelivery(event(),{secret,now:now+301000,query})).status,400);
 assert.equal((await acceptYouDrawDelivery(event(),{now,query})).status,503);
 assert.equal((await acceptYouDrawDelivery(event(),{secret,now,query})).status,503);
 const req=new Request('https://example.com',{method:'POST',headers:{'content-length':String(MAX_BODY_BYTES+1)},body:'{}'});
 assert.equal((await acceptYouDrawDelivery(req,{secret,now,query})).status,413);
});
test('diagnostics only reads; returns shape without customer/account data',async()=>{
 const client={account:async()=>({data:{livemode:true,environment:'live',email:'private'}}),products:async()=>({data:[{id:'abc'}]}),product:async()=>({data:{name:'private name',variants:[{sku:'private SKU'}]}})};
 assert.deepEqual(await youdrawDiagnostics(client),{authenticated:true,environment:'live',catalog_read:true,first_page_count:1,product_fields:['name','variants'],variant_fields:['sku']});
 await assert.rejects(youdrawDiagnostics({...client,account:async()=>({data:{environment:'test',livemode:false}})}));
});
