import {after} from 'next/server';
import {processYouDrawInbox} from '@/lib/youdraw-runner';
import {sql} from '@/lib/db';
import {ok} from '@/lib/http';
import {acceptYouDrawDelivery} from '@/lib/youdraw-delivery.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function POST(req){
 const result=await acceptYouDrawDelivery(req,{secret:process.env.YOUDRAW_WEBHOOK_SECRET,query:sql});
 if(result.status===200&&result.delivery)after(async()=>{try{await processYouDrawInbox(result.delivery)}catch{console.warn('[youdraw] inbox reconciliation pending')}});
 return ok(result.body,result.status);
}
