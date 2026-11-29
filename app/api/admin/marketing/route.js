import {requireRole} from '@/lib/auth';
import {sql} from '@/lib/db';
import {ok,fail} from '@/lib/http';
import {CATALOG_FROM,CATALOG_WHERE,CATALOG_IMAGE} from '@/lib/catalog-query.mjs';
import {CAMPAIGN_JOIN,CAMPAIGN_PRICE} from '@/lib/campaign-pricing.mjs';
import {SHOWCASE_IMAGE} from '@/lib/showcase-photo.mjs';
import {backPhotoSelect} from '@/lib/variant-back-photo.mjs';
import {marketingCatalog} from '@/lib/marketing-model.mjs';
export const runtime='nodejs',dynamic='force-dynamic';
// Read-only access to the existing storefront eligibility and actual current prices.
export async function GET(req){try{
 await requireRole(req,['admin','super_admin']);
 const [rows,campaign]=await Promise.all([
  sql(`SELECT p.id,p.name,p.description,p.department,c.name AS category,v.id AS variant_id,v.sku,v.label,v.sizes,v.price_cents AS regular_price_cents,${CAMPAIGN_PRICE} AS price_cents,${CATALOG_IMAGE} AS image_url,${SHOWCASE_IMAGE} AS showcase_image_url,${backPhotoSelect} AS back_image_url,cover.url AS model_cover_url,
  ARRAY(SELECT pi.url FROM product_images pi WHERE pi.product_id=p.id AND (pi.variant_id=v.id OR pi.variant_id IS NULL) ORDER BY pi.sort_order,pi.id) AS gallery
  ${CATALOG_FROM} ${CAMPAIGN_JOIN} LEFT JOIN categories c ON c.id=p.category_id WHERE ${CATALOG_WHERE} ORDER BY p.name,p.id,v.created_at,v.id`),
  sql("SELECT id,theme,name,headline,message,decoration,intensity,updated_at FROM store_campaigns WHERE enabled AND starts_at<=now() AND ends_at>now() ORDER BY decoration DESC,starts_at DESC,id DESC LIMIT 1")
 ]);
 return ok({products:marketingCatalog(rows.rows),campaign:campaign.rows[0]||null});
}catch(e){return fail(e)}}
