import {clothingPhotoResponse} from '@/lib/clothing-photo-response.mjs';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=15;
export async function GET(req,{params}){
 const {path}=await params;
 return clothingPhotoResponse(path);
}
