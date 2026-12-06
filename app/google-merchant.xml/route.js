import {readSeoCatalog,xmlResponse,unavailable} from '@/lib/seo-catalog.js';
import {merchantXml} from '@/lib/catalog-seo.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){try{return xmlResponse(merchantXml(await readSeoCatalog()))}catch(e){console.error('SEO catalog unavailable',e?.message);return unavailable()}}
