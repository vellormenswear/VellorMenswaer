import {db} from '@/lib/db';
import {secureCompare} from '@/lib/security';
import {ok,fail,HttpError} from '@/lib/http';
import {syncYouDrawCatalog} from '@/lib/youdraw-catalog-sync.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=300;
export async function GET(req){try{
 const secret=process.env.CRON_SECRET;if(!secret||!secureCompare(req.headers.get('authorization')||'','Bearer '+secret))throw new HttpError(401,'Não autorizado.');
 const result=await syncYouDrawCatalog(()=>db().connect());
 return ok(result,result.failed?503:200);
}catch(e){return fail(e)}}
