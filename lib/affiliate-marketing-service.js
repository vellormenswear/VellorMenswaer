import {requireRole} from '@/lib/auth';
import {sql} from '@/lib/db';
import {ensure} from '@/lib/http';
import {AFFILIATE_COUPON_BPS} from '@/lib/affiliate-rules.mjs';
export async function requireAffiliateMarketing(req){
 const u=await requireRole(req,['customer']);
 const r=await sql("SELECT c.code,c.amount,c.discount_type FROM affiliate_accounts a JOIN coupons c ON c.id=a.coupon_id WHERE a.user_id=$1 AND a.status='approved' AND c.active AND (c.starts_at IS NULL OR c.starts_at<=now()) AND (c.expires_at IS NULL OR c.expires_at>now()) AND (c.max_uses IS NULL OR c.used_count<c.max_uses)",[u.id]);
 const c=r.rows[0];ensure(c&&c.discount_type==='percent'&&Number(c.amount)===AFFILIATE_COUPON_BPS,'Cupom de afiliado indisponível.',403);
 return {code:c.code};
}
