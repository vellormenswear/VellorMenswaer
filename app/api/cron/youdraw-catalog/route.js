import {after} from 'next/server';
import {refreshClothingPhotosSafely} from '@/lib/clothing-photo-cache.mjs';
import {db,sql} from '@/lib/db';
import {secureCompare} from '@/lib/security';
import {ok,fail,HttpError} from '@/lib/http';
import {syncYouDrawCatalog} from '@/lib/youdraw-catalog-sync.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=300;
export async function GET(req){try{
 const secret=process.env.CRON_SECRET;if(!secret||!secureCompare(req.headers.get('authorization')||'','Bearer '+secret))throw new HttpError(401,'Não autorizado.');
 const started=Date.now();const result=await syncYouDrawCatalog(()=>db().connect());
 // Refresh changed product images first, then resume missing or stale cache items.
 if(process.env.VELLOR_IMAGES_S3_ENDPOINT)after(async()=>{const deadline=Math.min(started+285000,Date.now()+40000);for(const productId of result.changedProductIds||[]){if(Date.now()+6000>=deadline)break;await refreshClothingPhotosSafely(sql,{productId,deadline:Math.min(deadline,Date.now()+6000),refresh:true});}if(Date.now()<deadline)await refreshClothingPhotosSafely(sql,{deadline,refresh:true});});
 return ok(result,result.failed?503:result.deferred?202:200);
}catch(e){return fail(e)}}
