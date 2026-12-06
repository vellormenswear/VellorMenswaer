import {readSeoCatalog,readSeoCategories,xmlResponse,unavailable} from '@/lib/seo-catalog.js';
import {sitemapXml} from '@/lib/catalog-seo.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){try{return xmlResponse(sitemapXml(await readSeoCatalog(),await readSeoCategories()))}catch(e){console.error('SEO catalog unavailable',e?.message);return unavailable()}}
