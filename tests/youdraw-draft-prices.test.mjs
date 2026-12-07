import test from 'node:test';
import assert from 'node:assert/strict';
import {preserveYouDrawDraftPrices} from '../lib/youdraw-catalog.mjs';
const original={provider_variant_id:'v1',sku:'SKU-1',price_cents:8990,cost_cents:6135};
const incoming={provider_variant_id:'v1',sku:'SKU-1',cost_cents:6200,provider_images:['https://example.com/new.png']};
test('preserves the draft price while refreshing supplier fields',()=>{
 assert.deepEqual(preserveYouDrawDraftPrices([incoming],[original]),[{...incoming,price_cents:8990}]);
});
test('does not transfer prices to different identities or changed SKUs',()=>{
 const variants=[{...incoming,provider_variant_id:'v2'},{...incoming,sku:'SKU-2'}];
 assert.deepEqual(preserveYouDrawDraftPrices(variants,[original]),variants);
});
test('does not invent a price or restore malformed values',()=>{
 for(const previous of [undefined,[],[{...original,price_cents:null}],[{...original,price_cents:-1}],[{...original,price_cents:'8990'}]]){
  assert.deepEqual(preserveYouDrawDraftPrices([incoming],previous),[incoming]);
 }
});
