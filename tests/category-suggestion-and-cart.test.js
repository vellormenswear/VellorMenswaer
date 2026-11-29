import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {suggestCategory} from '../lib/category-suggestion.mjs';
const categories=[{id:'v',slug:'vestuario'},{id:'t',slug:'camisetas',parent_id:'v'},{id:'c',slug:'camisas',parent_id:'v'},{id:'b',slug:'bermudas-e-shorts',parent_id:'v'},{id:'p',slug:'polos',parent_id:'v'},{id:'s',slug:'vestuario-esportivo',parent_id:'v'}];
test('suggest existing categories by product name without changing known categories',()=>{
 assert.equal(suggestCategory('Camiseta Oversized VellorWear - Peônia',categories),'t');
 assert.equal(suggestCategory('Camisa social',categories),'c');
 assert.equal(suggestCategory('Bermuda Cargo',categories),'b');
 assert.equal(suggestCategory('Camisa Polo',categories),'p');
 assert.equal(suggestCategory('Camiseta dry-fit',categories),'s');
 assert.equal(suggestCategory('Modelo Peônia',categories),'');
 assert.equal(suggestCategory('Camisa e bermuda',categories),'');
 assert.equal(suggestCategory('Camiseta',categories.filter(c=>c.id!=='t')),'');
 assert.equal(suggestCategory('Camiseta',categories.map(c=>c.id==='v'?{...c,active:false}:c)),'');
 const pending=readFileSync('components/PendingProducts.jsx','utf8');
 assert.ok(pending.includes('classification[s.id]?.category_id??(s.category_id||suggestCategory'));
 assert.ok(pending.includes('payload.category_id=categoryFor(s)'));
});
const js=readFileSync('public/vellor-approved.js','utf8');
test('cart preserves merchandise total when freight awaits address',()=>{
 const fn=runInNewContext(js.match(/function cartQuoteDisplay\(q\)\{[\s\S]*?\n\}/)[0]+';cartQuoteDisplay');
 for(const [q,total,pending] of [[{total_cents:null,subtotal_cents:6000,discount_cents:0},6000,true],[{total_cents:null,subtotal_cents:12000,discount_cents:1000},11000,true],[{total_cents:6900,subtotal_cents:6000,discount_cents:0},6900,false],[{total_cents:0,subtotal_cents:6000,discount_cents:6000},0,false]]){
  const display=fn(q);assert.equal(display.total_cents,total);assert.equal(display.freightPending,pending);
 }
});
test('front/back button appears only for clothing with an actual distinct back photo',()=>{
 const fn=runInNewContext(js.match(/function productFlipButton\(p\)\{[^\n]+\}/)[0]+';productFlipButton');
 assert.match(fn({parent_slug:'vestuario',image_url:'a',back_image_url:'b'}),/data-gallery-flip/);
 assert.equal(fn({category_slug:'vestuario',image_url:'a',back_image_url:'a'}),'');
 assert.equal(fn({parent_slug:'calcados',image_url:'a',back_image_url:'b'}),'');
 assert.ok(js.includes('selectGalleryImage(thumb,target)'));
 assert.ok(js.includes('touchend'));
});
