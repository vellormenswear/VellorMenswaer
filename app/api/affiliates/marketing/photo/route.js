import {requireAffiliateMarketing} from '@/lib/affiliate-marketing-service';
import {ensure,uuid,fail,HttpError} from '@/lib/http';
import {readMarketingCatalog} from '@/lib/marketing-catalog-service';
import {marketingCatalog,resolveMarketingSelection} from '@/lib/marketing-model.mjs';
import {readMarketingImage,marketingImagePng} from '@/lib/marketing-image.mjs';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=30;
export async function GET(req){try{
 await requireAffiliateMarketing(req);const p=new URL(req.url).searchParams,product_id=p.get('product'),variant_id=p.get('variant'),url=p.get('photo');
 ensure(uuid(product_id)&&uuid(variant_id)&&typeof url==='string'&&url.length<=1000,'Seleção inválida.');
 let item;try{[item]=resolveMarketingSelection(marketingCatalog(await readMarketingCatalog(product_id,variant_id)),[{product_id,variant_id,url}])}catch(e){throw new HttpError(409,e.message)}
 let png;try{png=await marketingImagePng(await readMarketingImage(item.url))}catch{throw new HttpError(422,'Não foi possível carregar a fotografia original do catálogo.')}
 return new Response(png,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}catch(e){return fail(e)}}
