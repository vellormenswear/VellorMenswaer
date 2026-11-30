import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {packCatalog,CATALOG_FORMAT} from '../lib/catalog-wire.mjs';
const js=readFileSync('public/vellor-approved.js','utf8');
const source=js.slice(js.indexOf('function decodeCatalogPage('),js.indexOf('async function fetchCatalogPages('));
const decode=new Function(source+';return decodeCatalogPage')();
test('compact catalog preserves every field and variant in original order, including Pix price and original photos',()=>{
 const rows=Array.from({length:532},(_,i)=>({sku:'SKU-'+i,name:'Camiseta '+Math.floor(i/20),slug:'camiseta-'+Math.floor(i/20),description:'Descrição do produto original '.repeat(60),variant:i%2?'Preta':'Branca',image_url:'https://cdn.example.com/photo-'+i%12+'.png',image_data:'https://cdn.example.com/photo-'+i%12+'.png',back_image_url:i%3?'https://cdn.example.com/back.png':null,showcase_kind:'back',showcase_image_url:'https://cdn.example.com/back.png',sizes:['P','M','G'],price_brl:79.9,pix_price_brl:69.9,regular_price_brl:89.9,promotion_discount_cents:1000,delivery_days:[3,8]}));
 const packed=packCatalog(rows,'cursor');assert.equal(packed.format,CATALOG_FORMAT);assert.equal(packed.has_more,true);assert.deepEqual(decode(packed).products,rows);assert.equal(decode(packed).next_cursor,'cursor');assert.ok(JSON.stringify(packed).length<JSON.stringify(rows).length/5);assert.deepEqual(decode(packCatalog([])).products,[]);assert.deepEqual(decode({products:rows}).products,rows);
});
test('malformed compact payload is rejected rather than omitting variants',()=>{const p=packCatalog([{sku:'a',slug:'x'}]);p.columns[0].indexes[0]=999;assert.throws(()=>decode(p),/inválida/);assert.throws(()=>decode({format:CATALOG_FORMAT,count:1,fields:['__proto__'],columns:[]}),/inválida/)});
test('first cards paint once and append in order; same render or filter changes cannot duplicate cards',()=>{
 const timers=[],body={innerHTML:'',dataset:{},insertAdjacentHTML(_,s){this.innerHTML+=s}};
 const paintSource=js.slice(js.indexOf('let firstCatalogPaint='),js.indexOf('function render(){const featured='));
 const paint=new Function('setTimeout',paintSource+';return paintCatalogCards')((fn)=>timers.push(fn));
 const cards=Array.from({length:31},(_,i)=>'<p>'+i+'</p>'),markup=cards.join('');
 paint(body,markup,cards);assert.equal(body.innerHTML,cards.slice(0,8).join(''));timers.shift()();assert.equal(body.innerHTML,cards.slice(0,20).join(''));timers.shift()();assert.equal(body.innerHTML,markup);assert.equal(body.dataset.renderedMarkup,markup);
 const other={innerHTML:'',dataset:{},insertAdjacentHTML:body.insertAdjacentHTML},again=new Function('setTimeout',paintSource+';return paintCatalogCards')(fn=>timers.push(fn));again(other,markup,cards);again(other,'<p>filtered</p>',['<p>filtered</p>']);while(timers.length)timers.shift()();assert.equal(other.innerHTML,'<p>filtered</p>');
});
test('public API retains default format and commercial predicates, storefront explicitly opts in',()=>{const route=readFileSync('app/api/catalog/route.js','utf8');assert.match(route,/format'\)==='compact'\?packCatalog/);assert.match(route,/CATALOG_WHERE/);assert.match(route,/CAMPAIGN_PIX_PRICE/);assert.match(route,/catalog_covers AS MATERIALIZED/);assert.match(route,/catalog_backs AS MATERIALIZED/);assert.match(js,/format:'compact'/);assert.match(js,/if\(catalogRequest\)\{catalogRefreshQueued=true/);assert.match(js,/fetchpriority="high"/);});
