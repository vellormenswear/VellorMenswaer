import sharp from 'sharp';
import pg from 'pg';
import {CATALOG_FROM,CATALOG_WHERE} from './catalog-query.mjs';
import {normalizePgConnectionString} from './postgres-ssl.mjs';
import {readMarketingImage} from './marketing-image.mjs';
import {CLOTHING_PHOTO_HOST,CLOTHING_PHOTO_SIZES,clothingPhotoSource,clothingPhotoKey} from './clothing-photo-path.mjs';
import {clothingStorageConfig,createClothingStorage} from './clothing-photo-storage.mjs';
// Neon Free Object Storage documented allowance: 5 GB per project.
// Only cache writes are limited; the commercial catalog always uses its original references.
export const CLOTHING_STORAGE_BYTES=5_000_000_000;
const REFRESH_MS=7*24*60*60*1000;
export async function readClothingPhotoUrls(query,productId=null){
 const r=await query("WITH eligible AS (SELECT DISTINCT p.id AS product_id,v.id AS variant_id,v.primary_image_url,cover.url AS cover_url "+CATALOG_FROM+" JOIN categories c ON c.id=p.category_id LEFT JOIN categories root ON root.id=c.parent_id WHERE "+CATALOG_WHERE+" AND s.integration_provider='youdraw' AND COALESCE(root.slug,c.slug)='vestuario' AND ($1::uuid IS NULL OR p.id=$1)) SELECT DISTINCT url FROM (SELECT primary_image_url AS url FROM eligible UNION SELECT cover_url FROM eligible UNION SELECT pi.url FROM eligible e JOIN product_images pi ON pi.product_id=e.product_id AND (pi.variant_id=e.variant_id OR pi.variant_id IS NULL)) photos WHERE url IS NOT NULL ORDER BY url",[productId]);
 return [...new Set(r.rows.map(x=>x.url).filter(clothingPhotoSource))];
}
export async function makeClothingPhotos(bytes){
 const image=sharp(bytes,{limitInputPixels:24000000,failOn:'error'}),meta=await image.metadata();
 if(meta.format!=='png'||(meta.pages??1)!==1)throw Error('Fotografia PNG inválida.');
 const result=[{size:'original',type:'image/png',body:bytes}];
 for(const size of CLOTHING_PHOTO_SIZES){
  const body=await image.clone().rotate().resize({width:size,height:size,fit:'inside',withoutEnlargement:true}).webp({quality:88,alphaQuality:100,effort:4}).toBuffer();
  result.push({size,type:'image/webp',body});
 }
 return result;
}
export async function warmClothingPhotoUrls(urls,storage,{read=readMarketingImage,deadline=Date.now()+45000,refresh=true,now=Date.now(),workers=3,capacity=CLOTHING_STORAGE_BYTES}={}){
 const sources=[...new Set(urls.map(clothingPhotoSource).filter(Boolean))];
 const objects=await storage.list();
 let used=[...objects.values()].reduce((n,x)=>n+x.size,0),cursor=0;
 const stats={total:sources.length,ready:0,stored:0,failed:0,deferred:0,quota:0,originalBytes:0,cardBytes:0,detailBytes:0,storageBytes:used};
 const keys=source=>['original',...CLOTHING_PHOTO_SIZES].map(size=>clothingPhotoKey(source,size));
 const complete=source=>keys(source).every(k=>objects.has(k));
 // Prioritize new or missing photos ahead of periodic refreshes.
 sources.sort((a,b)=>Number(complete(a))-Number(complete(b)));
 async function worker(){
  while(cursor<sources.length){
   if(Date.now()>=deadline)return;
   const source=sources[cursor++],ks=keys(source);
   if(complete(source)&&(!refresh||now-objects.get(ks[0]).modified<REFRESH_MS)){
    stats.ready++;continue;
   }
   try{
    const variants=await makeClothingPhotos(await read(CLOTHING_PHOTO_HOST+source));
    if(Date.now()>=deadline){stats.deferred++;continue;}
    const delta=variants.reduce((n,v)=>n+Math.max(0,v.body.length-(objects.get(clothingPhotoKey(source,v.size))?.size||0)),0);
    if(used+delta>capacity){stats.quota++;continue;}
    // Reserve size synchronously before async writes; no competing worker overshoots the quota.
    used+=delta;
    for(const v of variants){
     const key=clothingPhotoKey(source,v.size);
     await storage.put(key,v.body,v.type);
     objects.set(key,{key,size:v.body.length,modified:now});
    }
    stats.stored++;stats.ready++;
   }catch{stats.failed++;}
  }
 }
 await Promise.all(Array.from({length:Math.min(workers,sources.length)},worker));
 stats.deferred+=sources.length-cursor;
 // Include previously cached photos in the actual byte comparison.
 for(const source of sources){
  const ks=keys(source);if(ks.every(k=>objects.has(k))){stats.originalBytes+=objects.get(ks[0]).size;stats.cardBytes+=objects.get(ks[1]).size;stats.detailBytes+=objects.get(ks[2]).size;}
 }
 stats.storageBytes=[...objects.values()].reduce((n,x)=>n+x.size,0);
 return stats;
}
// Serialize cache writers in the separate image database, never in the commercial database.
export async function refreshClothingPhotos(query,{productId=null,deadline=Date.now()+45000,refresh=true,env=process.env}={}){
 const config=clothingStorageConfig(env);
 if(!config)return {disabled:true};
 const uri=env.VELLOR_IMAGES_DATABASE_URL_UNPOOLED;
 if(!uri)throw Error('Conexão independente do cache de roupas ausente.');
 const host=value=>new URL(value).hostname.replace('-pooler','');
 if(!env.DATABASE_URL||host(uri)===host(env.DATABASE_URL))throw Error('Banco de imagens deve ser independente.');
 const client=new pg.Client({connectionString:normalizePgConnectionString(uri),connectionTimeoutMillis:5000,ssl:{rejectUnauthorized:true}});
 try{
  await client.connect();
  const lock=await client.query('SELECT pg_try_advisory_lock(83115567) AS acquired');
  if(!lock.rows[0]?.acquired)return {busy:true};
  const urls=await readClothingPhotoUrls(query,productId);
  return await warmClothingPhotoUrls(urls,createClothingStorage(config),{deadline,refresh});
 }finally{await client.end().catch(()=>{});}
}
export async function refreshClothingPhotosSafely(query,options={}){
 try{
  const result=await refreshClothingPhotos(query,options);
  if(!result.disabled&&!result.busy)console.log('[clothing.photos] '+JSON.stringify(result));
 }catch{console.warn('[clothing.photos] cache indisponível; referências originais preservadas');}
}
