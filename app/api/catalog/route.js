import {applyVerifiedPhotos} from '@/lib/merchant-fields.mjs';
import {affiliateOriginal} from '@/lib/affiliate-rules.mjs';
import {SNECKERS_SUPPLIER_ID} from '@/lib/superfrete-checkout.mjs';
import {SHOWCASE_IMAGE,SHOWCASE_KIND} from '@/lib/showcase-photo.mjs';
import {backPhotoSelect} from '@/lib/variant-back-photo.mjs';
import {CAMPAIGN_JOIN,CAMPAIGN_PRICE,CAMPAIGN_DISCOUNT,CAMPAIGN_PIX_JOIN,CAMPAIGN_PIX_PRICE,pixPlan} from '@/lib/campaign-pricing.mjs';
import {catalogDepartment} from '@/lib/departments.mjs';
import {sql} from '@/lib/db';import {ok,fail,HttpError} from '@/lib/http';
import {CATALOG_IMAGE,CATALOG_FROM,CATALOG_WHERE,CATALOG_SORT_TIME,CATALOG_CURSOR_TIME,parseCatalogPage} from '@/lib/catalog-query.mjs';
import {packCatalog} from '@/lib/catalog-wire.mjs';
// Read the same gallery choices once per product/variant, not once for each repeated join.
const FAST_FROM=CATALOG_FROM.replace(/LEFT JOIN LATERAL \(SELECT url FROM product_images[\s\S]+?cover ON true/,'LEFT JOIN catalog_covers cover ON cover.product_id=p.id');
const FAST_SHOWCASE=SHOWCASE_IMAGE.replace(backPhotoSelect,'catalog_back.url');
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req){try{
 let page,department,slug;const seoFormat=new URL(req.url).searchParams.get('format')==='seo';try{const params=new URL(req.url).searchParams;page=parseCatalogPage(params);department=catalogDepartment(params.get('department'));slug=params.get('slug');if(slug!==null&&(!slug||slug.length>200||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)))throw Error('Produto inválido.')}catch(e){throw new HttpError(400,e.message)}
 const r=await sql(`WITH catalog_covers AS MATERIALIZED (
  SELECT DISTINCT ON (product_id) product_id,url FROM product_images WHERE variant_id IS NULL ORDER BY product_id,sort_order,created_at DESC,id
 ), catalog_backs AS MATERIALIZED (
  SELECT DISTINCT ON (product_id,variant_id) product_id,variant_id,url FROM product_images WHERE alt='VELLOR:VERSO' ORDER BY product_id,variant_id,sort_order,created_at DESC,id
 ), eligible_models AS (
  SELECT DISTINCT p.id,${CATALOG_SORT_TIME} AS sort_at
  ${FAST_FROM}
  WHERE ${CATALOG_WHERE}
    AND ($5::text IS NULL OR p.department=$5)
    AND ($6::text IS NULL OR p.slug=$6)
    AND ($1::timestamptz IS NULL OR (${CATALOG_SORT_TIME},p.id)>($1::timestamptz,$2::uuid))
  ORDER BY sort_at,p.id LIMIT $3
 ), selected_models AS (
  SELECT id,sort_at FROM eligible_models ORDER BY sort_at,id LIMIT $4
 )
 SELECT p.supplier_id AS _affiliate_supplier,p.category_id AS _affiliate_category,v.sku,p.name,p.slug,p.description,p.department,COALESCE(to_jsonb(p)->'fashion_styles','[]'::jsonb) AS fashion_styles,c.name AS category,c.slug AS category_slug,root.slug AS parent_slug,root.name AS parent_category,v.label AS variant,(${CAMPAIGN_PRICE}) / 100.0 AS price_brl,(${CAMPAIGN_PIX_PRICE}) AS _pix_cents,(${CAMPAIGN_PRICE}) AS _unit_cents,v.supplier_cost_cents AS _cost_cents,v.price_cents / 100.0 AS regular_price_brl,${CAMPAIGN_DISCOUNT} AS promotion_discount_cents,CASE WHEN v.original_price_cents IS NULL THEN null ELSE v.original_price_cents/100.0 END AS base_price_brl,v.sizes,(p.supplier_id=$7::uuid) AS shipping_at_checkout,CASE WHEN p.supplier_id=$7::uuid THEN NULL ELSE v.preparation_days END AS preparation_days,CASE WHEN p.supplier_id=$7::uuid THEN NULL ELSE v.delivery_days_min END AS delivery_days_min,CASE WHEN p.supplier_id=$7::uuid THEN NULL ELSE v.delivery_days_max END AS delivery_days_max,${CATALOG_IMAGE} AS image_url,cover.url AS model_cover_url,${FAST_SHOWCASE} AS showcase_image_url,${SHOWCASE_KIND} AS showcase_kind,catalog_back.url AS back_image_url,CASE WHEN p.supplier_id=$7::uuid THEN COALESCE((SELECT jsonb_agg(pi.url ORDER BY pi.sort_order,pi.id) FROM product_images pi WHERE pi.product_id=p.id AND pi.variant_id=v.id AND pi.alt='VELLOR:ORIGINAL'),'[]'::jsonb) ELSE NULL END AS original_gallery,p.shipping,
  CASE WHEN $8::boolean THEN jsonb_build_object('gtin',to_jsonb(v)->>'gtin','ean',to_jsonb(v)->>'ean','mpn',to_jsonb(v)->>'mpn','brand',to_jsonb(p)->>'brand','age_group',to_jsonb(p)->>'age_group','gender',to_jsonb(p)->>'gender','condition',COALESCE(to_jsonb(v)->>'condition',to_jsonb(p)->>'condition'),'identifier_exists',COALESCE(to_jsonb(v)->>'identifier_exists',to_jsonb(p)->>'identifier_exists')) ELSE NULL END AS _seo_attributes,
  p.id AS _model_id,to_char(page.sort_at AT TIME ZONE 'UTC','${CATALOG_CURSOR_TIME}') AS _cursor_time,
  (SELECT count(*)>$4 FROM eligible_models) AS _has_more
 ${FAST_FROM} LEFT JOIN catalog_backs catalog_back ON catalog_back.product_id=v.product_id AND catalog_back.variant_id=v.id
 JOIN selected_models page ON page.id=p.id
 ${CAMPAIGN_JOIN} ${CAMPAIGN_PIX_JOIN}
 LEFT JOIN categories c ON c.id=p.category_id
 LEFT JOIN categories root ON root.id=(to_jsonb(c)->>'parent_id')::uuid
 WHERE ${CATALOG_WHERE}
 ORDER BY page.sort_at,page.id,v.created_at,v.id`,[page.time,page.id,page.limit+1,page.limit,department,slug,SNECKERS_SUPPLIER_ID,seoFormat]);
 const last=r.rows.at(-1),next_cursor=last?._has_more?last._cursor_time+'|'+last._model_id:null;
 const products=r.rows.map(({_model_id,_cursor_time,_has_more,_affiliate_supplier,_affiliate_category,_pix_cents,_unit_cents,_cost_cents,_seo_attributes,...x})=>{const plan=_pix_cents<_unit_cents&&_unit_cents>_cost_cents?pixPlan([{total:_unit_cents,subtotal:_unit_cents,cost:_cost_cents,items:[{unit_cents:_unit_cents,pix_unit_cents:_pix_cents,qty:1}]}]):{floor:0};const photos=applyVerifiedPhotos(x);return {...photos,...(seoFormat&&_seo_attributes||{}),affiliate_original:affiliateOriginal({supplier_id:_affiliate_supplier,category_id:_affiliate_category}),pix_price_brl:plan.floor>0?(_unit_cents-plan.floor)/100:null,regular_price_brl:Number(x.regular_price_brl),price_brl:x.price_brl===null?null:Number(x.price_brl),base_price_brl:x.base_price_brl===null?null:Number(x.base_price_brl),image_data:photos.image_url||null,delivery_days:x.delivery_days_min===null||x.delivery_days_max===null?null:[Number(x.preparation_days||0)+Number(x.delivery_days_min),Number(x.preparation_days||0)+Number(x.delivery_days_max)]}});
 return ok(new URL(req.url).searchParams.get('format')==='compact'?packCatalog(products,next_cursor):{products,next_cursor,has_more:!!next_cursor});
}catch(e){return fail(e)}}
