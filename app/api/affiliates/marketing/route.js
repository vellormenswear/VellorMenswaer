import {requireAffiliateMarketing} from '@/lib/affiliate-marketing-service';
import {sql} from '@/lib/db';
import {ok,fail} from '@/lib/http';
import {readMarketingCatalog} from '@/lib/marketing-catalog-service';
import {marketingCatalog} from '@/lib/marketing-model.mjs';
import {youdrawShipping} from '@/lib/youdraw-rules.mjs';
export const runtime='nodejs',dynamic='force-dynamic';
// Read-only access to the existing storefront eligibility and actual current prices.
export async function GET(req){try{
 const coupon=await requireAffiliateMarketing(req);
 const [rows,campaign,shipping]=await Promise.all([
  readMarketingCatalog(),
  sql("SELECT id,theme,name,headline,message,decoration,intensity,updated_at FROM store_campaigns WHERE enabled AND starts_at<=now() AND ends_at>now() ORDER BY decoration DESC,starts_at DESC,id DESC LIMIT 1"),
  sql("SELECT p.id,p.supplier_id FROM products p JOIN suppliers s ON s.id=p.supplier_id WHERE s.integration_provider='youdraw' AND s.status='active' AND p.shipping='nacional' AND p.active AND NOT p.hidden")
 ]);
 const products=marketingCatalog(rows),eligibleIds=new Set(products.map(p=>p.id));
 // This is a read-only description of the already implemented freight rule.
 // Only advertise the existing Express shipping condition for selected shirts
 // belonging to the same YouDraw supplier (the checkout groups by supplier).
 const eligible=shipping.rows.filter(p=>eligibleIds.has(p.id));
 const supplierIds=new Set(eligible.map(p=>p.supplier_id));
 const freeShipping=supplierIds.size===1&&youdrawShipping([{qty:5}],100,{fallbackCents:null}).customer_shipping_cents===0;
 return ok({products,campaign:campaign.rows[0]||null,coupon,express:{free_shipping_products:freeShipping?eligible.map(p=>p.id):[]}});
}catch(e){return fail(e)}}
