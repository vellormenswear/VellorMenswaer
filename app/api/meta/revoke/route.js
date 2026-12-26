import {originGuard,ok,fail} from '@/lib/http';
import {revokeMetaConsent} from '@/lib/meta-purchase';
import {revokedConsent} from '@/lib/meta-conversions.mjs';
import {limitRequest} from '@/lib/rate-limit';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req){try{originGuard(req);if(process.env.VERCEL_ENV==='production'&&revokedConsent(req.headers)){await limitRequest(req,'telemetry');await revokeMetaConsent(req.headers);}return ok({ok:true})}catch(e){return fail(e)}}
