import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {readSeoCatalog,unavailable} from '@/lib/seo-catalog.js';
import {eligible,validSlug,validSku,sizesFor,productHtml} from '@/lib/catalog-seo.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const missing=()=>new Response('Produto indisponível.',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
export async function GET(req,{params}){
 const {slug,sku}=await params;const size=new URL(req.url).searchParams.get('tamanho');
 if(!validSlug(slug)||!validSku(sku))return missing();
 try{
  const group=(await readSeoCatalog(slug)).filter(eligible),p=group.find(v=>v.slug===slug&&v.sku===sku);
  if(!p||(size!==null&&!sizesFor(p).includes(size)))return missing();
  const template=await readFile(path.join(process.cwd(),'public','vitrine.html'),'utf8');
  return new Response(productHtml(template,p,group,size,req.headers.get('x-nonce')||''),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 }catch(e){console.error('Product SEO unavailable',e?.message);return unavailable()}
}
