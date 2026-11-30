import {requireRole} from '@/lib/auth';
import {ok,fail,HttpError} from '@/lib/http';
import {youdrawDiagnostics} from '@/lib/youdraw-diagnostics.mjs';
import {YouDrawError} from '@/lib/youdraw-client.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req){try{
 await requireRole(req,['admin','super_admin']);
 try{return ok({...await youdrawDiagnostics(),webhook_configured:Boolean(process.env.YOUDRAW_WEBHOOK_SECRET)});}
 catch(e){if(e instanceof YouDrawError)throw new HttpError(502,'Não foi possível verificar a API YouDraw. Código HTTP '+e.status+'.');throw e;}
}catch(e){return fail(e);}}
