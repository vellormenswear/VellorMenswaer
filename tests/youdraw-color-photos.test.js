import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {providerColorPhotos,colorGroups} from '../lib/grouped-variants.mjs';
import {mapYouDrawProduct} from '../lib/youdraw-catalog.mjs';
const front='https://example.com/preto/front.jpg',back='https://example.com/preto/back.jpg',blueFront='https://example.com/azul/front.jpg',blueBack='https://example.com/azul/back.jpg';
const variant=(id,sku,color,size,images)=>({id,sku,color:{name:color},size,images,production_cost:{currency:'BRL',amount_cents:3000}});
test('YouDraw front and back both render per color, without repeating same URL across sizes',()=>{
 const raw={id:'p',name:'Camiseta',status:'Ativo',variants:[variant('1','SKu-1','Preto','M',[front,back]),variant('2','SKu-2','Preto','G',[front,back]),variant('3','SKu-3','Azul','M',[blueFront,blueBack])]};
 const groups=colorGroups(mapYouDrawProduct(raw).variants);
 assert.deepEqual(groups.map(g=>providerColorPhotos(g.rows)),[[front,back],[blueFront,blueBack]]);
 assert.equal(groups[0].rows[0].sku,'SKu-1');assert.equal(groups[0].rows[1].sku,'SKu-2');
});
test('already imported source arrays show all views, no new sync or duplicate product required',()=>{
 assert.deepEqual(providerColorPhotos([{provider_images:[front,back,'https://example.com/detail.jpg']}]),[front,back,'https://example.com/detail.jpg']);
 assert.deepEqual(providerColorPhotos([{provider_images:[front]}]),[front]);
 assert.deepEqual(providerColorPhotos([{image_url:front,back_image_url:back}]),[]);
 const ui=readFileSync(new URL('../components/GroupedReview.jsx',import.meta.url),'utf8');
 assert.ok(ui.includes('providerPhotos.map((url,i)=><img key={url} src={url}'));
 assert.ok(ui.includes("back.value&&<img src={back.value}"));
});
