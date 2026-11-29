import {sql} from '@/lib/db';
import {CATALOG_FROM,CATALOG_WHERE,CATALOG_IMAGE} from '@/lib/catalog-query.mjs';
import {CAMPAIGN_JOIN,CAMPAIGN_PRICE} from '@/lib/campaign-pricing.mjs';
import {SHOWCASE_IMAGE} from '@/lib/showcase-photo.mjs';
import {backPhotoSelect} from '@/lib/variant-back-photo.mjs';


export async function readMarketingCatalog(productId=null,variantId=null){
 const rows=await sql(`SELECT p.id,p.name,p.description,p.department,c.name AS category,v.id AS variant_id,v.sku,v.label,v.sizes,v.price_cents AS regular_price_cents,${CAMPAIGN_PRICE} AS price_cents,NULLIF(NULLIF(v.primary_image_url,''),'/product-images/sem-foto.svg') AS image_url,CASE WHEN (to_jsonb(p)->'showcase_photo'->>'kind')='gallery' AND (SELECT count(*) FROM product_variants z WHERE z.product_id=p.id AND z.supplier_retired_at IS NULL)>1 THEN NULL ELSE ${SHOWCASE_IMAGE} END AS showcase_image_url,${backPhotoSelect} AS back_image_url,
  CASE WHEN (SELECT count(*) FROM product_variants z WHERE z.product_id=p.id AND z.supplier_retired_at IS NULL)=1 THEN cover.url ELSE NULL END AS model_cover_url,
  CASE WHEN active_visual.id IS NOT NULL AND promotion.bps>0 AND GREATEST(active_visual.store_bps,COALESCE((active_visual.product_discounts->>p.id::text)::int,0))=promotion.bps AND (${CAMPAIGN_PRICE})<v.price_cents THEN active_visual.id ELSE NULL END AS promotion_campaign_id,
  ARRAY(SELECT pi.url FROM product_images pi WHERE pi.product_id=p.id AND (pi.variant_id=v.id OR (pi.variant_id IS NULL AND (SELECT count(*) FROM product_variants z WHERE z.product_id=p.id AND z.supplier_retired_at IS NULL)=1)) ORDER BY pi.sort_order,pi.id) AS gallery
  ${CATALOG_FROM} ${CAMPAIGN_JOIN} LEFT JOIN LATERAL (SELECT id,store_bps,product_discounts FROM store_campaigns WHERE enabled AND starts_at<=now() AND ends_at>now() ORDER BY decoration DESC,starts_at DESC,id DESC LIMIT 1) active_visual ON true LEFT JOIN categories c ON c.id=p.category_id WHERE ${CATALOG_WHERE} AND ($1::uuid IS NULL OR p.id=$1) AND ($2::uuid IS NULL OR v.id=$2) ORDER BY p.name,p.id,v.created_at,v.id`,[productId,variantId]);
 return rows.rows;
}
