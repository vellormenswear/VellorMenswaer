import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createVerify} from 'node:crypto';
import {credentialAssertion,createMerchantClient,ensureRegistration} from '../lib/google-merchant.mjs';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const project='upheld-beach-516602-r0';
const raw=JSON.stringify({type:'service_account',project_id:project,client_email:'vellor-merchant@'+project+'.iam.gserviceaccount.com',token_uri:'https://oauth2.googleapis.com/token',private_key:privateKey.export({type:'pkcs8',format:'pem'})});
test('merchant JWT signed with correct scope and bounded lifetime',()=>{
 const [h,p,s]=credentialAssertion(raw,1000000).split('.');
 const payload=JSON.parse(Buffer.from(p,'base64url'));
 assert.equal(payload.scope,'https://www.googleapis.com/auth/content');assert.equal(payload.exp-payload.iat,3600);
 assert.ok(createVerify('RSA-SHA256').update(h+'.'+p).end().verify(publicKey,Buffer.from(s,'base64url')));
});
test('credentials fail closed for another project or invalid JSON',()=>{
 assert.throws(()=>credentialAssertion(raw.replaceAll(project,'other')),/IDENTITY_MISMATCH/);
 assert.throws(()=>credentialAssertion('invalid'),/JSON_INVALID/);
});
test('already registered does not POST; different account fails',async()=>{
 let writes=0;const client={registrationAccount:async()=>({ok:true,data:{name:'accounts/5923888310'}}),register:async()=>{writes++}};
 assert.deepEqual(await ensureRegistration(client),{status:'already_registered'});assert.equal(writes,0);
 client.registrationAccount=async()=>({ok:true,data:{name:'accounts/999'}});await assert.rejects(ensureRegistration(client),/DIFFERENT_ACCOUNT/);assert.equal(writes,0);
});
test('register uses only approved account and developer contact',async()=>{
 const calls=[];const fetchImpl=async(url,init)=>{calls.push([url,init]);if(url.endsWith('/token'))return Response.json({access_token:'fake-token'});if(url.endsWith('Registration'))return calls.length===2?Response.json({error:{status:'UNAUTHENTICATED'}},{status:401}):Response.json({name:'accounts/5923888310'});return Response.json({name:'accounts/5923888310/developerRegistration',gcpIds:['11218301440']});};
 const client=await createMerchantClient({raw,fetchImpl});assert.deepEqual(await ensureRegistration(client),{status:'registered'});
 assert.equal(calls[2][0],'https://merchantapi.googleapis.com/accounts/v1/accounts/5923888310/developerRegistration:registerGcp');
 assert.deepEqual(JSON.parse(calls[2][1].body),{developerEmail:'contato@vellorwear.com.br'});
});
test('permission denied prevents registration and no raw response is logged',async()=>{
 let writes=0;await assert.rejects(ensureRegistration({registrationAccount:async()=>({ok:false,status:403,reason:'PERMISSION_DENIED'}),register:async()=>{writes++}}),/403_PERMISSION_DENIED/);assert.equal(writes,0);
});

test('accepted registration with propagation pending is not claimed verified',async()=>{const client={registrationAccount:async()=>({ok:false,status:401,reason:'UNAUTHENTICATED'}),register:async()=>({ok:true,data:{name:'accounts/5923888310/developerRegistration',gcpIds:['11218301440']}})};assert.deepEqual(await ensureRegistration(client),{status:'registration_accepted_pending_verification'});});

test('lowercase error reasons are normalized and safe diagnostics identify operation',async()=>{const events=[];const fetchImpl=async url=>url.endsWith('/token')?Response.json({access_token:'fake'}):Response.json({error:{details:[{'@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'permission_denied_admin'}]}},{status:403});const client=await createMerchantClient({raw,fetchImpl});await assert.rejects(ensureRegistration(client,{report:(...a)=>events.push(a)}),/403_PERMISSION_DENIED_ADMIN/);assert.deepEqual(events,[['REGISTRATION_LOOKUP',403,'PERMISSION_DENIED_ADMIN']]);});
test('registration response must name the exact approved project',async()=>{await assert.rejects(ensureRegistration({registrationAccount:async()=>({ok:false,status:401,reason:'UNAUTHENTICATED'}),register:async()=>({ok:true,data:{name:'accounts/5923888310/developerRegistration',gcpIds:['999999999999']}})}),/RESPONSE_UNVERIFIED/);});

test('product transport uses exact account, source, language and label; no wrong-source writes',async()=>{
 const calls=[];const fetchImpl=async(url,init)=>{calls.push([url,init]);return Response.json(url.endsWith('/token')?{access_token:'fake'}:{});};
 const client=await createMerchantClient({raw,fetchImpl});
 await client.products('next page');
 const read=new URL(calls[1][0]);assert.equal(read.pathname,'/products/v1/accounts/5923888310/products');assert.equal(read.searchParams.get('pageToken'),'next page');assert.equal(calls[1][1].method,'GET');
 const input={offerId:'VL-123',contentLanguage:'pt',feedLabel:'BR',productAttributes:{title:'Fixture'}};
 assert.throws(()=>client.insertProduct('accounts/999/dataSources/123',input),/SOURCE_IDENTITY/);
 assert.throws(()=>client.insertProduct('accounts/5923888310/dataSources/123',{...input,feedLabel:'US'}),/PRODUCT_IDENTITY/);assert.equal(calls.length,2);
 await client.insertProduct('accounts/5923888310/dataSources/123',input);
 const write=new URL(calls[2][0]);assert.equal(write.pathname,'/products/v1/accounts/5923888310/productInputs:insert');assert.equal(write.searchParams.get('dataSource'),'accounts/5923888310/dataSources/123');assert.equal(calls[2][1].method,'POST');assert.deepEqual(JSON.parse(calls[2][1].body),input);
});
