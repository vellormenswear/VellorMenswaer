import {db} from '@/lib/db';
import {ok,fail,originGuard,HttpError} from '@/lib/http';
import {requireRole} from '@/lib/auth';
import {syncYouDrawCatalog} from '@/lib/youdraw-catalog-sync.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function POST(req){try{
 originGuard(req);await requireRole(req,['admin','super_admin']);
 if(!process.env.YOUDRAW_API_KEY)throw new HttpError(503,'YouDraw não configurada.');
 const result=await syncYouDrawCatalog(()=>db().connect());
 return ok(result);
}catch(e){return fail(e)}}
