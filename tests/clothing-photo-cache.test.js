import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {clothingPhotoSource,clothingPhotoKey,parseClothingPhotoRoute} from '../lib/clothing-photo-path.mjs';
import {signClothingStorage,parseClothingStorageList,createClothingStorage} from '../lib/clothing-photo-storage.mjs';
import {makeClothingPhotos,warmClothingPhotoUrls,readClothingPhotoUrls} from '../lib/clothing-photo-cache.mjs';
import {clothingPhotoResponse} from '../lib/clothing-photo-response.mjs';
const source='mockups/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.png',url='https://cdn.youdraw.com.br/'+source;
const png=await sharp({create:{width:1600,height:1000,channels:4,background:{r:140,g:20,b:40,alpha:0.5}}}).png().toBuffer();
test('only exact approved provider paths can map to optimized WebP, never original private keys',()=>{
 const variants=[url,'https://cdn.youdraw.com.br/catalog-uploads/mockups/a_B-9.png'];
 for(const original of variants){const path=clothingPhotoSource(original),key=clothingPhotoKey(path,800);assert.deepEqual(parseClothingPhotoRoute(key.split('/')),{key,original});}
 for(const invalid of [url+'?x=1',url.replace('https:','http:'),url.replace('cdn.youdraw.com.br','cdn.youdraw.com.br.evil.test'),url.replace('/mockups/','/../mockups/'),url.replace('.png','.svg'),'/product-images/a.png'])assert.equal(clothingPhotoSource(invalid),null);
 assert.equal(parseClothingPhotoRoute(clothingPhotoKey(source,'original').split('/')),null);
 assert.equal(parseClothingPhotoRoute(['v1','800','..','test.webp']),null);
});
test('front/back render paths preserve original data and apply only to clothing',()=>{
 const script=readFileSync('public/vellor-approved.js','utf8');
 const start=script.indexOf('function clothingDisplayUrl('),end=script.indexOf('function clothingPhotoAttrs(');
 const display=Function(script.slice(start,end)+';return clothingDisplayUrl;')();
 assert.equal(display({parent_slug:'vestuario'},url,800),'/roupas-foto/'+clothingPhotoKey(source,800));
 assert.equal(display({category_slug:'relogios'},url,800),url);
 assert.equal(display({parent_slug:'vestuario'},'/product-images/a.png',800),'/product-images/a.png');
 assert.match(script,/target\.dataset\.vellorOriginal=url/);
 assert.match(script,/delete img\.dataset\.vellorOriginal;img\.src=original/);
});
test('original bytes remain untouched and WebP fits without distortion or enlargement',async()=>{
 const photos=await makeClothingPhotos(png);assert.deepEqual(photos[0].body,png);
 for(const v of photos.slice(1)){const m=await sharp(v.body).metadata();assert.equal(m.format,'webp');assert.equal(m.width,v.size);assert.equal(m.height,v.size*1000/1600);assert.equal(m.hasAlpha,true);}
 const small=await sharp(png).resize(100,50).png().toBuffer();assert.equal((await sharp((await makeClothingPhotos(small))[1].body).metadata()).width,100);
 await assert.rejects(makeClothingPhotos(Buffer.from('invalid')));
});
test('cache deduplicates by source, skips existing photos and preserves quota',async()=>{
 const objects=new Map();let reads=0,puts=0;
 const storage={list:async()=>new Map(objects),put:async(key,body)=>{puts++;objects.set(key,{key,size:body.length,modified:Date.now()});}};
 const read=async()=>{reads++;return png;};
 const first=await warmClothingPhotoUrls([url,url],storage,{read,refresh:false});
 assert.equal(first.total,1);assert.equal(first.ready,1);assert.equal(puts,3);assert.equal(reads,1);
 const second=await warmClothingPhotoUrls([url],storage,{read,refresh:false});assert.equal(second.ready,1);assert.equal(puts,3);assert.equal(reads,1);
 const limited=await warmClothingPhotoUrls([url],{list:async()=>new Map(),put:async()=>assert.fail('quota exceeded')},{read,capacity:1});assert.equal(limited.quota,1);
 const failed=await warmClothingPhotoUrls([url],{list:async()=>new Map(),put:async()=>{throw Error('offline')}},{read});assert.equal(failed.failed,1);
});
test('catalog source query is read-only, approved clothing and exact source only',async()=>{
 const urls=await readClothingPhotoUrls(async(sql,params)=>{assert.match(sql,/s\.integration_provider='youdraw'/);assert.match(sql,/COALESCE\(root\.slug,c\.slug\)='vestuario'/);assert.match(sql,/supplier_listing_status,'approved'\)='approved'/);assert.doesNotMatch(sql,/\b(INSERT|UPDATE|DELETE)\b/);assert.deepEqual(params,[null]);return {rows:[{url},{url},{url:'https://other.test/a.png'}]};});assert.deepEqual(urls,[url]);
});
test('SigV4 uses exact signed payload and canonical query; list pagination rejects malformed responses',()=>{
 const cfg={endpoint:'https://br-test.storage.c-1.us-east-1.aws.neon.tech',region:'us-east-1',bucket:'photos',accessKey:'test',secret:'secret'};
 const signed=signClothingStorage(cfg,'PUT','v1/800/a.webp',{'x':'a b','a':'&'},Buffer.from('hello'),'image/webp',new Date('2026-11-30T00:00:00Z'));
 assert.match(signed.url,/\/photos\/v1\/800\/a\.webp\?a=%26&x=a%20b$/);
 assert.equal(signed.headers['x-amz-content-sha256'],'2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
 assert.match(signed.headers.authorization,/Credential=test\/20261130\/us-east-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[a-f0-9]{64}$/);
 const page=parseClothingStorageList('<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><IsTruncated>true</IsTruncated><Contents><Key>v1/a.webp</Key><Size>10</Size><LastModified>2026-11-30T00:00:00Z</LastModified></Contents><NextContinuationToken>a&amp;b</NextContinuationToken></ListBucketResult>');assert.equal(page.objects[0].size,10);assert.equal(page.next,'a&b');assert.throws(()=>parseClothingStorageList('<Error/>'));
});
test('serving optimized image uses CDN/browser caching; any miss redirects to exact original',async()=>{
 const parts=clothingPhotoKey(source,800).split('/'),body=Buffer.from('webp');
 const hit=await clothingPhotoResponse(parts,{storage:{get:async key=>{assert.equal(key,parts.join('/'));return {body,type:'image/webp'};}}});
 assert.equal(hit.status,200);assert.equal(hit.headers.get('content-type'),'image/webp');assert.match(hit.headers.get('vercel-cdn-cache-control'),/s-maxage=86400/);assert.deepEqual(Buffer.from(await hit.arrayBuffer()),body);
 for(const storage of [{get:async()=>null},{get:async()=>{throw Error('offline')}}]){const miss=await clothingPhotoResponse(parts,{storage});assert.equal(miss.status,302);assert.equal(miss.headers.get('location'),url);assert.equal(miss.headers.get('cache-control'),'no-store');}
 assert.equal((await clothingPhotoResponse(['v1','original',source],{storage:{get:async()=>assert.fail()}})).status,404);
});
