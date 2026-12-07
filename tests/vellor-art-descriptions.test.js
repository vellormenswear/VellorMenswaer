import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js=readFileSync('public/vellor-approved.js','utf8');
const esc=js.split('\n').find(l=>l.startsWith('const htmlEsc='));
const snippet=js.slice(js.indexOf('const VELLOR_ART_DESCRIPTIONS='),js.indexOf('function renderModal(){'));
const {art,story,technical,keys}=runInNewContext(esc+'\n'+snippet+'\n({art:vellorArtDescription,story:productArtSection,technical:productTechnicalSection,keys:Object.keys(VELLOR_ART_DESCRIPTIONS)})');
test('all 30 catalog artworks have descriptions regardless of garment and gender suffix',()=>{
 assert.equal(keys.length,30);
 for(const name of keys){
  assert.ok(art({name:'Camiseta Oversized VellorWear - '+name}));
  assert.equal(art({name:'Moletom VellorWear - '+name+' (F)'}),art({name:'Cropped VellorWear - '+name+' (unisex)'}));
 }
});
test('original technical content remains intact and HTML escaped',()=>{
 const p={name:'Camiseta VellorWear - Jade Emperor',description:'Algodão 100%\n\n220 g/m² & <teste>'};
 assert.match(story(p),/Sobre a estampa/);
 assert.ok(technical(p).includes('Algodão 100%\n\n220 g/m² &amp; &lt;teste&gt;'));
 assert.match(technical(p),/Características da peça/);
 assert.ok(!story(p).includes('220 g/m²'));
});
test('unknown products retain original text without invented artwork',()=>{
 const p={name:'Tênis Casual',description:'Descrição original'};
 assert.equal(art(p),'');assert.match(story(p),/Descrição original/);assert.equal(technical(p),'');
 assert.equal(technical({name:'Camiseta VellorWear - Jade Emperor'}),'');
});
test('modal integrates both sections without removing purchase actions',()=>{
 const modal=js.slice(js.indexOf('function renderModal(){'),js.indexOf('function productDisclaimer(p)'));
 assert.ok(modal.includes('productArtSection(p)'));assert.ok(modal.includes('productTechnicalSection(p)'));
 assert.ok(modal.includes('data-vellor-action="add"'));assert.ok(modal.includes('data-vellor-action="buy"'));
});
