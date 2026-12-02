import {seoCatalog} from '@/lib/seo-catalog';
import {ORIGIN,productUrl} from '@/lib/seo-public.mjs';
export const dynamic='force-dynamic';
export default async function sitemap(){const pages=['/','/produtos','/contato','/entregas','/trocas-e-devolucoes','/privacidade','/termos-de-compra'].map(path=>({url:ORIGIN+path}));const rows=await seoCatalog();return [...pages,...Array.from(new Set(rows.map(p=>p.slug))).map(slug=>({url:productUrl(slug)}))].slice(0,50000);}
