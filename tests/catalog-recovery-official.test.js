import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const path=new URL('../public/vellor-recovery-snapshot.json',import.meta.url);
const snapshot=JSON.parse(readFileSync(path,'utf8'));
const cards=snapshot.products;
test('the rescue snapshot is complete and independent of private database and supplier urls',()=>{
 assert.equal(snapshot.format,'vellor-safe-recovery-v1');
 assert.equal(snapshot.read_only,true);
 assert.equal(cards.length,283);
 assert.equal(cards.filter(x=>x.source==='youdraw').length,145);
 assert.equal(cards.filter(x=>x.source==='drive').length,138);
 assert.equal(cards.every(x=>x.purchase_enabled===false),true);
 assert.equal(cards.some(x=>Object.hasOwn(x,'supplier_cost_brl')||Object.hasOwn(x,'production_cost')||Object.hasOwn(x,'supplier_url')),false);
 assert.equal(cards.every(x=>!x.image_url||x.image_url.startsWith('https://cdn.youdraw.com.br/mockups/')),true);
});
test('homepage displays only approved classic oversized models priced R$59.90, newest first',()=>{
 const home=cards.filter(p=>p.home_feature);
 assert.ok(home.length>0);
 assert.equal(home.every(p=>p.source==='youdraw'&&/^Camiseta Oversized VellorWear\s*[-–]/i.test(p.name)),true);
 assert.equal(home.every(p=>p.price_brl===59.9),true);
 assert.deepEqual(home.map(x=>x.updated_at),[...home].map(x=>x.updated_at).sort().reverse());
});
test('recovered products preserve official department and category assignment',()=>{
 assert.deepEqual([...new Set(cards.map(x=>x.root))].sort(),['calcados','relogios','vestuario']);
 assert.equal(cards.every(x=>['masculino','feminino','unissex'].includes(x.department)),true);
 assert.equal(cards.every(x=>typeof x.category==='string'&&x.category.length>0),true);
});
test('browser fallback script parses and does not wire purchases',()=>{
 const js=readFileSync(new URL('../public/vellor-recovered-catalog.js',import.meta.url),'utf8');
 assert.doesNotThrow(()=>new Script(js,{filename:'vellor-recovered-catalog.js'}));
 assert.match(js,/Compra temporariamente indisponível/);
 assert.doesNotMatch(js,/data-product-sku|data-product-slug|\/api\/checkout|addProduct\(/);
});
