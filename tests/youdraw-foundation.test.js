import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {createYouDrawClient,YouDrawError} from '../lib/youdraw-client.mjs';
import {youdrawShipping,normalizeRecipientCpf,configuredYouDrawFallback} from '../lib/youdraw-rules.mjs';
import {verifyYouDrawWebhook,parseYouDrawDelivery} from '../lib/youdraw-webhook.mjs';
test('YouDraw: free shipping at four, supplier freight remains payable',()=>{
 assert.deepEqual(youdrawShipping([{qty:3}],2300),{quantity:3,customer_shipping_cents:2300,supplier_shipping_cents:2300});
 assert.deepEqual(youdrawShipping([{qty:1},{qty:3}],2700),{quantity:4,customer_shipping_cents:0,supplier_shipping_cents:2700});
 assert.equal(youdrawShipping([{qty:5}],3100).customer_shipping_cents,0);
 assert.throws(()=>youdrawShipping([{qty:1}],-1));assert.throws(()=>youdrawShipping([],0));
});
test('YouDraw: CPF normalized and validated',()=>{
 assert.equal(normalizeRecipientCpf('529.982.247-25'),'52998224725');
 assert.equal(normalizeRecipientCpf('11111111111'),null);assert.equal(normalizeRecipientCpf('52998224726'),null);
 assert.equal(normalizeRecipientCpf('52998224725x'),null);
});
test('YouDraw: documented requests; fixed origin; Pix idempotency',async()=>{
 const calls=[];const client=createYouDrawClient({key:'yd_test_fixture',fetchImpl:async(url,opts)=>{calls.push({url,opts});return new Response('{}',{status:200});}});
 await client.account();await client.products(2);await client.shippingQuote('01001-000',[{sku:'SKU',quantity:1},{sku:'SKU',quantity:3}]);
 const id='b2d9ced1-ddf7-445c-96de-dcf87922acd5';
 await client.createOrder({preview_token:'test'},id);await client.createPix('YD-CODE',id);
 assert.equal(calls[0].url,'https://api.youdraw.com.br/api/v1/account');
 assert.equal(calls[0].opts.headers.Authorization,'Bearer yd_test_fixture');assert.equal(calls[0].opts.redirect,'error');
 assert.match(calls[1].url,/products\?page=2&per_page=100$/);
 assert.deepEqual(JSON.parse(calls[2].opts.body),{postal_code:'01001000',items:[{sku:'SKU',quantity:4}]});
 assert.equal(calls[3].opts.headers['Idempotency-Key'],id);assert.equal(calls[4].opts.headers['Idempotency-Key'],id);
 assert.deepEqual(JSON.parse(calls[4].opts.body),{method:'pix'});
 assert.throws(()=>client.createPix('YD-CODE',''),TypeError);
});
test('YouDraw: failure does not disclose response body or key',async()=>{
 const client=createYouDrawClient({key:'yd_live_fixture',fetchImpl:async()=>new Response('private content',{status:403,headers:{'X-Request-Id':'fixture'}})});
 await assert.rejects(client.account(),e=>e instanceof YouDrawError&&e.status===403&&e.requestId==='fixture'&&!e.message.includes('private'));
});
test('YouDraw: HMAC, timestamp and raw bytes',()=>{
 const rawBody=Buffer.from(JSON.stringify({id:'evt',type:'webhook.test',data:{message:'olá'}}));
 const secret='whsec_fixture',timestamp='1788796800',now=Number(timestamp)*1000;
 const signature='v1='+createHmac('sha256',secret).update(timestamp+'.').update(rawBody).digest('hex');
 const args={rawBody,secret,timestamp,signature,now};
 assert.equal(verifyYouDrawWebhook(args),true);assert.equal(verifyYouDrawWebhook({...args,now:now+301000}),false);
 assert.equal(verifyYouDrawWebhook({...args,rawBody:Buffer.concat([rawBody,Buffer.from(' ')])}),false);
 assert.equal(verifyYouDrawWebhook({...args,signature:'v1='+'0'.repeat(64)}),false);
 const headers=new Headers({'x-youdraw-event':'webhook.test','x-youdraw-delivery':'delivery','x-youdraw-timestamp':timestamp,'x-youdraw-signature':signature});
 assert.equal(parseYouDrawDelivery({rawBody,headers,secret,now}).delivery,'delivery');
 headers.set('x-youdraw-event','payment.paid');assert.throws(()=>parseYouDrawDelivery({rawBody,headers,secret,now}));
});

test('YouDraw: fallback is used only when actual freight is absent; supplier liability stays unknown',()=>{
 const options={fallbackCents:1750}; // fixture, not a commercial tariff
 assert.deepEqual(youdrawShipping([{qty:2}],null,options),{quantity:2,customer_shipping_cents:1750,supplier_shipping_cents:null});
 assert.deepEqual(youdrawShipping([{qty:2}],undefined,options),{quantity:2,customer_shipping_cents:1750,supplier_shipping_cents:null});
 assert.equal(youdrawShipping([{qty:2}],0,options).customer_shipping_cents,0);
 assert.equal(youdrawShipping([{qty:2}],2100,options).customer_shipping_cents,2100);
 assert.deepEqual(youdrawShipping([{qty:3},{qty:1}],null,options),{quantity:4,customer_shipping_cents:0,supplier_shipping_cents:null});
 assert.deepEqual(youdrawShipping([{qty:3}],null,{fallbackCents:null}),{quantity:3,customer_shipping_cents:null,supplier_shipping_cents:null});
 assert.throws(()=>youdrawShipping([{qty:2}],null,{fallbackCents:-1}));
 assert.throws(()=>youdrawShipping([{qty:2}],NaN,options));
});
test('YouDraw: fixed customer tariff has no invented default',()=>{
 assert.equal(configuredYouDrawFallback('1750'),1750);
 for(const value of ['', '17.50','-1','NaN',' 1750','99999999999999999999',null])assert.equal(configuredYouDrawFallback(value),null);
});
