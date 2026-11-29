import {sql} from '@/lib/db';
import {ok} from '@/lib/http';
import {acceptYouDrawDelivery} from '@/lib/youdraw-delivery.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req){
 const result=await acceptYouDrawDelivery(req,{secret:process.env.YOUDRAW_WEBHOOK_SECRET,query:sql});
 return ok(result.body,result.status);
}
