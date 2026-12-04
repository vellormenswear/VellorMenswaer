import test from 'node:test';
import assert from 'node:assert/strict';
import {SNECKERS_SUPPLIER_ID} from '../lib/superfrete-config.mjs';
import {ownsAcquisitionSource,acquisitionSourceKey,normalizeAcquisitionSource,recordAcquisitionSource,currentAcquisitionSources,orderAcquisitionSources} from '../lib/vellorsnekers-acquisition-sources.mjs';
const url='https://br.puma.com/pd/tenis-x-ray-2-square/368651.html?color=69';
test('Only the approved supplier can use acquisition sources',async()=>{
 const forbidden=async()=>{throw Error('must not query')};
 assert.equal(ownsAcquisitionSource(SNECKERS_SUPPLIER_ID),true);
 assert.equal(ownsAcquisitionSource('other'),false);
 assert.equal(await recordAcquisitionSource({query:forbidden},'other','ABC',url,'actor'),false);
 assert.equal((await currentAcquisitionSources(forbidden,'other',['ABC'])).size,0);
 assert.deepEqual(await orderAcquisitionSources(forbidden,{}),[]);
});
test('Valid HTTPS link preserves color query and rejects unsafe inputs',()=>{
 assert.equal(normalizeAcquisitionSource(url),url);
 assert.equal(normalizeAcquisitionSource(''),null);
 assert.equal(normalizeAcquisitionSource(undefined),undefined);
 for(const x of ['javascript:alert(1)','http://br.puma.com/','https://127.0.0.1/','https://user:pass@br.puma.com/'])assert.throws(()=>normalizeAcquisitionSource(x));
});
test('Store private source history and query by the exact purchased SKU',async()=>{
 const sku='CAM-1';let calls=[];
 const q=async(s,p)=>{calls.push({s,p});return {rowCount:1,rows:[]}};
 await recordAcquisitionSource({query:q},SNECKERS_SUPPLIER_ID,sku,url,'89ba2600-e9ca-42c8-a657-19851429cc3a');
 assert.equal(calls[0].p[0],acquisitionSourceKey(sku));
 assert.equal(calls[0].p[1],url);
 assert.match(calls[0].s,/sensitive=true/);
 assert.match(calls[0].s,/store_settings.value\|\|EXCLUDED.value/);
 await orderAcquisitionSources(q,{groupIds:['00000000-0000-4000-8000-000000000001']});
 assert.equal(calls[1].p[1],SNECKERS_SUPPLIER_ID);
 assert.match(calls[1].s,/g.supplier_id=\$2/);
 assert.match(calls[1].s,/o.payment_status='approved' AND g.payment_status='approved'/);
 assert.match(calls[1].s,/<=o.paid_at/);
});
