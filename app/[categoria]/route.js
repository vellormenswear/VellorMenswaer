import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {readSeoCategories} from '@/lib/seo-catalog.js';
import {categoryMeta,categoryHtml} from '@/lib/category-seo.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req,{params}){
 const {categoria}=await params;
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(categoria))return new Response('Not found',{status:404});
 const template=await readFile(path.join(process.cwd(),'public','vitrine.html'),'utf8');
 // Keep the same storefront and client-side category handling, including when metadata fails.
 let meta=null;try{meta=categoryMeta(categoria,new URL(req.url).searchParams,await readSeoCategories());}catch(e){console.error('Category SEO unavailable',e?.message);}
 return new Response(categoryHtml(template,meta,req.headers.get('x-nonce')||''),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',...(!meta?{'X-Robots-Tag':'noindex'}:{})}});
}
