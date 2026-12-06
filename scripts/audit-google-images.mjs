// Read-only Merchant image auditor. Run independently of checkout and catalog publication.
import sharp from 'sharp';
import {writeFile} from 'node:fs/promises';
import {applyVerifiedPhotos} from '../lib/merchant-fields.mjs';
import {secureImage,SITE} from '../lib/catalog-seo.mjs';
const products=[],cursors=new Set();let cursor=null;
do{const url=new URL('/api/catalog',SITE);url.searchParams.set('limit','60');if(cursor)url.searchParams.set('cursor',cursor);const r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Catalog HTTP '+r.status);const data=await r.json();if(!Array.isArray(data.products))throw Error('Invalid catalog');products.push(...data.products.map(applyVerifiedPhotos));cursor=data.next_cursor;if(cursor){if(cursors.has(cursor))throw Error('Repeated catalog cursor');cursors.add(cursor)}}while(cursor);
const refs=new Map();for(const p of products){const images=[p.image_url,p.back_image_url,...(Array.isArray(p.original_gallery)?p.original_gallery:[])];for(const [i,raw] of images.entries()){if(!raw)continue;const url=secureImage(raw)||raw;if(!refs.has(url))refs.set(url,{url,primary:new Set(),additional:new Set()});refs.get(url)[i===0?'primary':'additional'].add(p.sku)}}
const entries=[...refs.values()];let next=0;const results=[];
async function worker(){while(next<entries.length){const {url,primary,additional}=entries[next++],row={url,primary:[...primary],additional:[...additional]};try{
 if(!secureImage(url))throw Error('Invalid HTTPS image URL');
 const response=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('HTTP '+response.status);
 const max=20*1024*1024,reader=response.body.getReader();let n=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max)throw Error('Image exceeds audit read limit');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 const m=await sharp(Buffer.concat(chunks),{limitInputPixels:80000000}).metadata();row.width=m.width;row.height=m.height;row.format=m.format;row.status=m.width>=500&&m.height>=500?'ok':'small';
 }catch(e){row.status='unverified';row.reason=e.message;}results.push(row);}}
await Promise.all(Array.from({length:6},worker));
const report={checkedAt:new Date().toISOString(),products:products.length,images:entries.length,ok:results.filter(r=>r.status==='ok').length,small:results.filter(r=>r.status==='small').length,unverified:results.filter(r=>r.status==='unverified').length,issues:results.filter(r=>r.status!=='ok')};
const output=process.argv[2]||'/tmp/vellor-merchant-image-audit.json';await writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify({products:report.products,images:report.images,ok:report.ok,small:report.small,unverified:report.unverified,output}));
