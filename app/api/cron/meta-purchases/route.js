import {secureCompare} from '@/lib/security';
import {ok,fail,HttpError} from '@/lib/http';
import {retryMetaPurchases} from '@/lib/meta-purchase';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(req){try{const secret=process.env.CRON_SECRET;if(!secret||!secureCompare(req.headers.get('authorization')||'','Bearer '+secret))throw new HttpError(401,'Não autorizado.');return ok(await retryMetaPurchases())}catch(e){return fail(e)}}
