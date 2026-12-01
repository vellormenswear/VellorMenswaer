// Release gate for the initial clothing-cache rollout. No commercial writes.
import assert from 'node:assert/strict';
import pg from 'pg';
import sharp from 'sharp';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {readMarketingImage} from '../lib/marketing-image.mjs';
import {readClothingPhotoUrls,refreshClothingPhotos} from '../lib/clothing-photo-cache.mjs';
import {clothingPhotoSource,clothingPhotoKey} from '../lib/clothing-photo-path.mjs';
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
 assert.equal(stats.ready,urls.length,'Importação inicial incompleta; publicação interrompida.');
 assert.equal(stats.failed+stats.deferred+stats.quota,0);
 const store=createClothingStorage(clothingStorageConfig()),source=clothingPhotoSource(urls[0]);
 const original=await store.get(clothingPhotoKey(source,'original'),15000),provider=await readMarketingImage(urls[0]);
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
