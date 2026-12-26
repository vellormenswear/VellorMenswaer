import {originGuard,ok,fail} from '@/lib/http';
import {revokeMetaConsent} from '@/lib/meta-purchase';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req){try{originGuard(req);await revokeMetaConsent(req.headers);return ok({ok:true})}catch(e){return fail(e)}}
