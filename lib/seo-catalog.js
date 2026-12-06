import {GET as catalogGET} from '../app/api/catalog/route.js';
import {SITE} from './catalog-seo.mjs';
// Reuse the exact public catalog query and campaign pricing; never read private supplier data.
export async function readSeoCatalog(slug=null,read=catalogGET){
 const products=[],seen=new Set();let cursor=null;
 do{
  const url=new URL('/api/catalog',SITE);url.searchParams.set('limit','60');if(slug)url.searchParams.set('slug',slug);if(cursor)url.searchParams.set('cursor',cursor);
  const response=await read(new Request(url));
  if(!response.ok)throw Error('Public catalog unavailable');
  const page=await response.json();if(!Array.isArray(page.products))throw Error('Invalid catalog');
  products.push(...page.products);cursor=page.next_cursor||null;
  if(cursor){if(typeof cursor!=='string'||seen.has(cursor))throw Error('Invalid catalog cursor');seen.add(cursor)}
 }while(cursor);
 return products;
}
export const xmlResponse=body=>new Response(body,{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'no-store'}});
export const unavailable=()=>new Response('Catálogo temporariamente indisponível.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Retry-After':'60'}});
