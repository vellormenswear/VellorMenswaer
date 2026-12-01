// Release gate for the initial clothing-cache rollout. No commercial writes.
import assert from 'node:assert/strict';
import pg from 'pg';
import sharp from 'sharp';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {readMarketingImage} from '../lib/marketing-image.mjs';
import {readClothingPhotoUrls,refreshClothingPhotos} from '../lib/clothing-photo-cache.mjs';
import {clothingPhotoSource,clothingPhotoKey} from '../lib/clothing-photo-path.mjs';
import {clothingPhotoResponse} from '../lib/clothing-photo-response.mjs';
import {clothingStorageConfig,createClothingStorage} from '../lib/clothing-photo-storage.mjs';
if(process.env.VERCEL_ENV!=='production'||!process.env.VERCEL_GIT_COMMIT_REF?.startsWith('vellor-qa-browser-clothing-photo-'))process.exit(0);
assert.ok(clothingStorageConfig(),'Configure o armazenamento independente antes da publicação.');
const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),max:1,connectionTimeoutMillis:8000,ssl:{rejectUnauthorized:true}});
try{
 const query=(q,p)=>pool.query(q,p);
 const urls=await readClothingPhotoUrls(query);
 assert.ok(urls.length>0,'Nenhuma roupa elegível encontrada.');
 const stats=await refreshClothingPhotos(query,{deadline:Date.now()+9*60*1000,refresh:false});
 console.log('[clothing.release] '+JSON.stringify(stats));
 // Owner approved release with existing provider URLs for missing copies.
 assert.ok(stats.ready>0,'Nenhuma foto otimizada disponível.');
 assert.equal(stats.ready+stats.failed+stats.deferred+stats.quota,urls.length);
 const store=createClothingStorage(clothingStorageConfig()),objects=await store.list();
 const complete=url=>['original',800,1200].every(size=>objects.has(clothingPhotoKey(clothingPhotoSource(url),size)));
 const cached=urls.filter(complete),missing=urls.filter(url=>!complete(url));
 assert.equal(cached.length,stats.ready);
 for(const url of missing){
  const source=clothingPhotoSource(url);
  for(const size of [800,1200]){
   const key=clothingPhotoKey(source,size);
   if(!objects.has(key)){
    const response=await clothingPhotoResponse(key.split('/'),{storage:store});
    assert.equal(response.status,302);
    assert.equal(response.headers.get('location'),url);
    assert.equal(response.headers.get('cache-control'),'no-store');
   }
  }
  let originalAvailable=false;
  try{
   const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
   if(res.ok&&res.headers.get('content-type')?.startsWith('image/')){
    const bytes=Buffer.from(await res.arrayBuffer());
    const meta=await sharp(bytes,{limitInputPixels:48000000}).metadata();
    originalAvailable=Boolean(meta.width&&meta.height);
   }else await res.body?.cancel();
  }catch{}
  console.log('[clothing.fallback] '+JSON.stringify({source,originalAvailable}));
 }
 console.log('[clothing.fallback] verified original redirects: '+missing.length);
 const source=clothingPhotoSource(cached[0]);
 const original=await store.get(clothingPhotoKey(source,'original'),15000),provider=await readMarketingImage(cached[0]);
 assert.deepEqual(original?.body,provider,'Original alterado.');
 for(const size of [800,1200]){
  const optimized=await store.get(clothingPhotoKey(source,size),15000);
  assert.equal(optimized?.type,'image/webp');
  const meta=await sharp(optimized.body).metadata();
  assert.ok(meta.width<=size&&meta.height<=size);
 }
 assert.ok(stats.cardBytes<stats.originalBytes,'As cópias de vitrine não reduziram o volume total.');
 console.log('[clothing.release] original íntegro, WebP conferido no armazenamento real');
}finally{await pool.end();}
