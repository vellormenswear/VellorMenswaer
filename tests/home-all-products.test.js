import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync('public/vellor-approved.js','utf8');
const fn=js.slice(js.indexOf('function selectFeatured('),js.indexOf('function isFeaturedView('));
const select=vm.runInNewContext(fn+'\nselectFeatured');
test('home carousel lists all models from both departments, without category limits',()=>{
 const items=Array.from({length:12},(_,i)=>({slug:'item-'+i,department:i%2?'feminino':'masculino',root:i===11?'uncategorized':'vestuario',rank:i}));
 const out=select(items,['vestuario'],p=>p.root,p=>p.rank);
 assert.equal(out.length,12);
 assert.equal(out.filter(p=>p.department==='masculino').length,6);
 assert.equal(out.filter(p=>p.department==='feminino').length,6);
 assert.deepEqual(Array.from(out,p=>p.slug),items.map(p=>p.slug));
 assert.equal(select([...items,items[0]],[],p=>p.root,p=>p.rank).length,12);
});
test('home keeps existing availability and department filters and carousel',()=>{
 assert.match(js,/const departmentMatches=p=>!department\|\|p.department===department/);
 assert.match(js,/allItems\.filter\(m=>groupFor\(m\)\.some\(available\)\)/);
 assert.match(js,/const carousel=isFeaturedView\(\)/);
});
