// Explicit one-time preview gate; never runs on production or other branches.
import {createMerchantClient,ensureRegistration} from '../lib/google-merchant.mjs';
if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='vellor-merchant-registration-20261203'){
 try{
  const client=await createMerchantClient();
  console.log('[merchant] AUTHENTICATION_OK');
  const result=await ensureRegistration(client,{report:(step,status,reason)=>console.log('[merchant] '+step+' HTTP_'+status+' '+reason)});
  console.log('[merchant] REGISTRATION_'+result.status.toUpperCase());
  const settings=await client.shippingSettings();
  if(settings.ok)console.log('[merchant] SHIPPING_READ_OK '+JSON.stringify({serviceCount:Array.isArray(settings.data.services)?settings.data.services.length:0,hasEtag:typeof settings.data.etag==='string'}));
  else {console.log('[merchant] SHIPPING_READ_'+settings.status+'_'+settings.reason);process.exitCode=1;}
  if(result.status==='registration_accepted_pending_verification')process.exitCode=1;
 }catch(e){console.error('[merchant] '+(/^MERCHANT_[A-Z0-9_]+$/.test(e?.message||'')?e.message:'UNEXPECTED_ERROR'));process.exitCode=1;}
}
