import {parseClothingPhotoRoute} from './clothing-photo-path.mjs';
import {clothingStorageConfig,createClothingStorage} from './clothing-photo-storage.mjs';
export async function clothingPhotoResponse(parts,{storage,env=process.env}={}){
 const photo=parseClothingPhotoRoute(parts);
 if(!photo)return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
 try{
  const config=storage?null:clothingStorageConfig(env);
  const client=storage||(config?createClothingStorage(config):null);
  const image=client?await client.get(photo.key):null;
  if(image?.type==='image/webp'&&image.body.length>0)return new Response(image.body,{headers:{'Content-Type':'image/webp','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=3600','Vercel-CDN-Cache-Control':'public, s-maxage=86400, stale-while-revalidate=3600'}});
 }catch{/* The provider URL is always available as a non-cached fallback. */}
 return new Response(null,{status:302,headers:{Location:photo.original,'Cache-Control':'no-store','Vercel-CDN-Cache-Control':'no-store'}});
}
