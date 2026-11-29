import {secureCompare} from '@/lib/security';
import {runYouDrawJobs,processYouDrawInbox} from '@/lib/youdraw-runner';
import {ok,fail,HttpError} from '@/lib/http';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(req){try{
 const secret=process.env.CRON_SECRET;
 if(!secret||!secureCompare(req.headers.get('authorization')||'','Bearer '+secret))throw new HttpError(401,'Não autorizado.');
 const inbox=await processYouDrawInbox();const jobs=await runYouDrawJobs();
 return ok({inbox,jobs});
}catch(e){return fail(e)}}
