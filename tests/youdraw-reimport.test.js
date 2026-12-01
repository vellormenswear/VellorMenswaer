import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archivedYouDrawProduct,reopenYouDrawArchive} from '../lib/youdraw-reimport.mjs';
import {payoutDisplayLabel} from '../lib/admin-order-display.mjs';
test('explicit archive is distinct from hidden or disabled by editing',async()=>{
 const check=(row)=>archivedYouDrawProduct({query:async()=>({rows:[row]})},'id');
 assert.equal(await check({active:false,hidden:true,last_action:'product.archive'}),true);
 assert.equal(await check({active:false,hidden:true,last_action:'product.upsert'}),false);
 assert.equal(await check({active:true,hidden:false,last_action:'product.archive'}),false);
});
test('automatic sync cannot reopen archives; manual reopens once and preserves product identity',async()=>{
 const calls=[],c={query:async(s,p)=>{calls.push([s,p]);return {rowCount:1}}},sub={id:'sub',product_id:'original',status:'approved'},p={id:'remote',variants:[{sku:'one'},{sku:'two'}]};
 const sync=async(c,old,src)=>{assert.equal(old.product_id,'original');assert.deepEqual(src,p);calls.push('sync');return false;};
 assert.equal(await reopenYouDrawArchive(c,sub,p,{manual:false,sync}),false);assert.equal(calls.length,0);
 assert.equal(await reopenYouDrawArchive(c,sub,p,{manual:true,sync}),true);assert.equal(calls[0],'sync');assert.match(calls[1][0],/status='pending'/);
 calls.length=0;assert.equal(await reopenYouDrawArchive(c,{...sub,status:'pending'},p,{manual:true,sync}),false);assert.deepEqual(calls,['sync']);
 calls.length=0;assert.equal(await reopenYouDrawArchive(c,{...sub,status:'rejected'},p,{manual:true,sync}),false);assert.equal(calls.length,0);
});
test('approval restores the original product only after verified provider review',()=>{
 const s=readFileSync('lib/youdraw-review.js','utf8');
 assert.match(s,/prepareYouDrawApproval\(reimport\?mapping.source_payload/);
 assert.match(s,/existing.external_sku===v.sku&&existing.product_id===product.id/);
 assert.match(s,/if\(reimport\).*UPDATE product_variants SET price_cents=\$1,active=true/);
 assert.match(s,/UPDATE products SET active=true,hidden=false/);
 assert.match(s,/NOT\(id=ANY\(\$2::uuid\[\]\)\)/);
});
test('supplier payment summary does not confuse customer payment with supplier settlement',()=>{
 assert.equal(payoutDisplayLabel({integration_provider:'youdraw',fulfillment_status:'awaiting_payout',provider_payment_status:null,payment_status:'approved'}),'Pendente');
 assert.equal(payoutDisplayLabel({integration_provider:'youdraw',provider_payment_status:'paid'}),'Confirmado');
 assert.equal(payoutDisplayLabel({integration_provider:'youdraw',fulfillment_status:'awaiting_payout',last_error:'error'}),'Pendente · consulta indisponível');
 assert.equal(payoutDisplayLabel({transfer_reference:'verified'}),'Confirmado');
});
