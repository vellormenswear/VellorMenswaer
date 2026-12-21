import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync('public/vellor-approved.js','utf8');
const fn=js.slice(js.indexOf('function selectFeatured('),js.indexOf('function isFeaturedView('));
const select=vm.runInNewContext(fn+'\nselectFeatured');
test('category round-robin helper retains all supplied models when used by collections',()=>{
 const items=Array.from({length:12},(_,i)=>({slug:'item-'+i,department:i%2?'feminino':'masculino',root:i===11?'uncategorized':'vestuario',rank:i}));
 const out=select(items,['vestuario'],p=>p.root,p=>p.rank);
 assert.equal(out.length,12);
 assert.equal(out.filter(p=>p.department==='masculino').length,6);
 assert.equal(out.filter(p=>p.department==='feminino').length,6);
 assert.deepEqual(Array.from(out,p=>p.slug).sort(),items.map(p=>p.slug).sort());
 assert.notEqual(out[0].root,out[1].root);
 assert.equal(select([...items,items[0]],[],p=>p.root,p=>p.rank).length,12);
});
test('home limits featured models to R$59.90 classic oversized and preserves department filters',()=>{
 assert.match(js,/const departmentMatches=p=>!department\|\|p.department===department/);
 assert.match(js,/const featured=isFeaturedView\(\),allItems=modelsSorted\(\)/);
 assert.match(js,/allItems\.filter\(m=>\/\^Camiseta Oversized VellorWear/);
 assert.match(js,/Math\.abs\(v\.price_brl-59\.9\)<0\.005/);
 assert.match(js,/\.reverse\(\)\.map\(m=>/);
});

test('first round gives each available product type one slot before repeats and alternates departments when possible',()=>{
 const items=[
 {slug:'a1',root:'camisas',department:'masculino',rank:0},
 {slug:'a2',root:'camisas',department:'feminino',rank:1},
 {slug:'a3',root:'camisas',department:'masculino',rank:2},
 {slug:'b1',root:'moletons',department:'masculino',rank:3},
 {slug:'b2',root:'moletons',department:'feminino',rank:4},
 {slug:'c1',root:'relogios',department:'masculino',rank:5}
 ];
 const out=select(items,[],p=>p.root,p=>p.rank);
 assert.equal(new Set(out.slice(0,3).map(p=>p.root)).size,3);
 assert.notEqual(out[0].department,out[1].department);
 assert.notEqual(out[1].department,out[2].department);
 assert.equal(out.length,items.length);
 assert.equal(select(items.filter(p=>p.root==='camisas'),[],p=>p.root,p=>p.rank).length,3);
 assert.equal(select([],[],p=>p.root,p=>p.rank).length,0);
 assert.match(js,/const items=featured\?allItems\.filter/);
});

test('home uses native document scrolling without carousel controls or snap',()=>{
 const html=readFileSync('public/vitrine.html','utf8'),css=readFileSync('public/vellor-approved.css','utf8');
 assert.match(html,/class="grid vellor-product-grid" id="grid"/);
 assert.doesNotMatch(html,/id="vellor-products-(prev|next)"/);
 assert.doesNotMatch(js,/vellor-product-rail|vellor-product-track|featuredObserver|slideProducts|layoutFeatured|setupFeatured/);
 assert.doesNotMatch(css,/#grid\.vellor-product-rail/);
 assert.match(css,/#grid\.vellor-product-grid\.vellor-featured-grid\{[^}]*overflow:visible;height:auto/);
 assert.match(css,/html\{scroll-behavior:auto\}/);
});
