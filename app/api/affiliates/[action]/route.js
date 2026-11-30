import {getUser,requireUser,requireRole,issueSession} from '@/lib/auth';
import {ok,fail,originGuard,body,ensure,HttpError,email} from '@/lib/http';
import {limitRequest} from '@/lib/rate-limit';
import {affiliateContract,registerAffiliate,affiliateAccount,affiliateAdmin,inviteAffiliate,reviewAffiliate,recordAffiliatePayment} from '@/lib/affiliate-service';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req,{params}){try{const {action}=await params;
 if(action==='contract')return ok(await affiliateContract());
 if(action==='mine')return ok(await affiliateAccount(await requireUser(req)));
 if(action==='admin'){await requireRole(req,['admin','super_admin']);return ok(await affiliateAdmin())}
 throw new HttpError(404,'Recurso não encontrado.');
}catch(e){return fail(e)}}
export async function POST(req,{params}){try{originGuard(req);const {action}=await params;const x=await body(req);
 if(action==='register'){const u=await getUser(req);await limitRequest(req,'register',{identity:u?.email||email(x.email)});const r=await registerAffiliate(x,u);const res=ok({created:true},201);return u?res:issueSession(r.id,res,req.headers.get('user-agent')||'')}
 const actor=await requireRole(req,['admin','super_admin']);
 if(action==='invite')return ok(await inviteAffiliate(actor));
 if(action==='review')return ok(await reviewAffiliate(actor,x.id,x.approve));
 if(action==='paid'){ensure(x.confirmed===true,'Confirme que o Pix foi realizado.');return ok(await recordAffiliatePayment(actor,x.id))}
 throw new HttpError(404,'Recurso não encontrado.');
}catch(e){return fail(e)}}
