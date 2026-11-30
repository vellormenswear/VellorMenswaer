import {requireAffiliateMarketing} from '@/lib/affiliate-marketing-service';
import {sql} from '@/lib/db';
import {ok,fail} from '@/lib/http';
import {readMarketingCatalog} from '@/lib/marketing-catalog-service';
import {marketingCatalog} from '@/lib/marketing-model.mjs';
export const runtime='nodejs',dynamic='force-dynamic';
// Read-only access to the existing storefront eligibility and actual current prices.
export async function GET(req){try{
 const coupon=await requireAffiliateMarketing(req);
 const [rows,campaign]=await Promise.all([
  readMarketingCatalog(),
  sql("SELECT id,theme,name,headline,message,decoration,intensity,updated_at FROM store_campaigns WHERE enabled AND starts_at<=now() AND ends_at>now() ORDER BY decoration DESC,starts_at DESC,id DESC LIMIT 1")
 ]);
 return ok({products:marketingCatalog(rows),campaign:campaign.rows[0]||null,coupon});
}catch(e){return fail(e)}}
