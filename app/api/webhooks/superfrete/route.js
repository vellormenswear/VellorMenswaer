import {ok,fail,HttpError} from '@/lib/http';
import {sql} from '@/lib/db';
import {verifySuperFreteWebhook} from '@/lib/superfrete-tracking.mjs';
import {acceptSuperFreteOrderEvent} from '@/lib/superfrete-shipments';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req){try{
 const secret=process.env.SUPERFRETE_WEBHOOK_SECRET||(await sql("SELECT value->>'secret_token' AS secret FROM store_settings WHERE key='superfrete_webhook_secret' AND sensitive=true")).rows[0]?.secret;
 if(!secret)throw new HttpError(503,'Rastreamento não configurado.');
 const declared=req.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>100000))throw new HttpError(413,'Corpo muito grande.');
 if(!req.body)throw new HttpError(400,'Corpo ausente.');
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>100000){await reader.cancel();throw new HttpError(413,'Corpo muito grande.');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const raw=Buffer.concat(chunks);
 if(!verifySuperFreteWebhook(raw,req.headers.get('x-me-signature'),secret))throw new HttpError(401,'Assinatura inválida.');
 let event;try{event=JSON.parse(raw.toString('utf8'));}catch{throw new HttpError(400,'JSON inválido.');}
 return ok(await acceptSuperFreteOrderEvent(event));
}catch(e){return fail(e)}}
