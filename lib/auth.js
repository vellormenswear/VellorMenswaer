import {sql} from '@/lib/db';import {randomToken,sha256} from '@/lib/security';import {HttpError,ensure} from '@/lib/http';
const COOKIE='pg_goston_sid';
export function cookieValue(req){const line=req.headers.get('cookie')||'';return line.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||''}
export async function getUser(req){const t=cookieValue(req);if(!t)return null;const r=await sql(`SELECT u.id,u.full_name,u.email,u.phone,u.role,u.suspended_at,EXISTS(SELECT 1 FROM affiliate_accounts a WHERE a.user_id=u.id AND a.status='approved') AS affiliate_approved FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.suspended_at IS NULL AND u.launch_archived_at IS NULL LIMIT 1`,[sha256(t)]);return r.rows[0]||null}
export async function requireUser(req){const u=await getUser(req);if(!u)throw new HttpError(401,'Entre na sua conta para continuar.');return u}
export async function requireRole(req,roles){const u=await requireUser(req);ensure(roles.includes(u.role),'Acesso não autorizado.',403);return u}
export async function hasPermission(u,permission){if(u.role==='super_admin'||u.role==='admin')return true;if(u.role!=='employee')return false;const r=await sql('SELECT 1 FROM staff_permissions WHERE user_id=$1 AND permission=$2',[u.id,permission]);return r.rowCount>0}
export async function requirePermission(req,permission){const u=await requireUser(req);if(!(await hasPermission(u,permission)))throw new HttpError(403,'Permissão insuficiente.');return u}
export async function issueSession(userId,res,userAgent=''){const t=randomToken();await sql('INSERT INTO sessions(user_id,token_hash,expires_at,user_agent) VALUES($1,$2,now()+interval\'7 days\',$3)',[userId,sha256(t),userAgent.slice(0,180)]);
 res.cookies.set(COOKIE,t,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:60*60*24*7});return res;}
export async function revoke(req,res){const t=cookieValue(req);if(t)await sql('DELETE FROM sessions WHERE token_hash=$1',[sha256(t)]);res.cookies.set(COOKIE,'',{httpOnly:true,path:'/',sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:0});}
export const publicUser=u=>u&&({id:u.id,name:u.full_name,email:u.email,phone:u.phone,role:u.role,affiliate_approved:u.affiliate_approved===true});
