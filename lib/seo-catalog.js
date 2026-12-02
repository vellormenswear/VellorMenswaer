import {sql} from '@/lib/db';
import {CATALOG_FROM,CATALOG_WHERE,CATALOG_IMAGE} from './catalog-query.mjs';
import {CAMPAIGN_JOIN,CAMPAIGN_PRICE} from './campaign-pricing.mjs';
import {validSlug} from './seo-public.mjs';
export async function seoCatalog(slug=null){if(slug!==null&&!validSlug(slug))return [];const {rows}=await sql(`SELECT p.slug,p.name,p.description,v.sku,v.label AS variant,(${CAMPAIGN_PRICE})/100.0 AS price,${CATALOG_IMAGE} AS image FROM product_variants v JOIN products p ON p.id=v.product_id JOIN suppliers s ON s.id=p.supplier_id AND s.status='active' LEFT JOIN LATERAL (SELECT url FROM product_images WHERE product_id=p.id AND variant_id IS NULL ORDER BY sort_order,created_at DESC,id LIMIT 1) cover ON true ${CAMPAIGN_JOIN} WHERE ${CATALOG_WHERE} AND ($1::text IS NULL OR p.slug=$1) ORDER BY p.slug,v.id LIMIT 50000`,[slug]);return rows.filter(p=>validSlug(p.slug));}
