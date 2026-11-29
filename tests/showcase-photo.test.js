import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {showcaseCandidates,currentShowcaseUrl,saveShowcasePhoto,SHOWCASE_IMAGE} from '../lib/showcase-photo.mjs';
const front='https://example.com/front.jpg',back='https://example.com/back.jpg',white='https://example.com/white.jpg',extra='https://example.com/extra.jpg';
const variants=[{id:'black',label:'Preta',image_url:front,back_image_url:back,provider_images:[front,back,extra]},{id:'white',label:'Branca',image_url:white},{id:'duplicate',label:'Preta',image_url:front},{id:'empty',image_url:'/product-images/sem-foto.svg'}];
const ensure=(v,m)=>{if(!v)throw Error(m)};
test('showcase candidates use original images and deduplicate repeated sizes',()=>{const photos=showcaseCandidates(variants);assert.deepEqual(photos.map(p=>p.url),[front,back,extra,white]);assert.equal(photos[1].kind,'back');assert.equal(currentShowcaseUrl({variant_id:'black',kind:'back',url:'https://old.example/back'},photos),back);});
test('showcase save validates product ownership, preserves omitted choice, and allows reset',async()=>{
 const calls=[],db={query:async(sql,params)=>{calls.push({sql,params});return {rows:sql.startsWith('SELECT')&&params[1]===back?[{kind:'back',variant_id:'black'}]:[]}}};
 await saveShowcasePhoto(db,'product',undefined,ensure);assert.equal(calls.length,0);
 await assert.rejects(saveShowcasePhoto(db,'product','https://example.com/unowned',ensure),/não pertence/);assert.equal(calls.length,1);
 await saveShowcasePhoto(db,'product',back,ensure);assert.deepEqual(JSON.parse(calls.at(-1).params[1]),{kind:'back',variant_id:'black',url:back});
 await saveShowcasePhoto(db,'product',null,ensure);assert.match(calls.at(-1).sql,/showcase_photo=NULL/);
});
test('selected back becomes first on the card, without changing original checkout image or filtered color',()=>{
 const js=readFileSync('public/vellor-approved.js','utf8'),start=js.indexOf('function cardPhoto('),end=js.indexOf('\n',start);
 const rows=[{sku:'b',image_url:front,back_image_url:back,showcase_image_url:back,showcase_kind:'back'},{sku:'w',image_url:white}];
 const fn=vm.runInNewContext(js.slice(start,end)+';cardPhoto',{groupFor:()=>rows});
 const p=fn({matching:rows},rows[0],false);assert.equal(p.image_url,back);assert.equal(p.back_image_url,front);assert.equal(p.back_photo_label,'Frente');assert.equal(rows[0].image_url,front);
 assert.equal(fn({matching:[rows[1]]},rows[1],true).image_url,white);assert.equal(fn({matching:[rows[0]]},rows[0],true).image_url,back);
 assert.match(SHOWCASE_IMAGE,/v\.primary_image_url/);assert.match(SHOWCASE_IMAGE,/VELLOR:VERSO/);
});
test('showcase preference is separate from original images and supplier sync',()=>{
 const read=p=>readFileSync(p,'utf8');
 assert.match(read('db/035_product_showcase.sql'),/ADD COLUMN IF NOT EXISTS showcase_photo jsonb/);
 assert.doesNotMatch(read('lib/catalog-query.mjs')+read('lib/commerce.js')+read('lib/youdraw-approved-sync.mjs'),/showcase_photo/);
 for(const path of ['lib/admin-catalog-service.js','lib/youdraw-admin-listing.js','lib/youdraw-review.js','lib/supplier-listings.js'])assert.match(read(path),/await saveShowcasePhoto/);
 for(const path of ['components/ProductEditor.jsx','components/PendingProducts.jsx'])assert.match(read(path),/<ShowcasePhotoPicker/);
});
