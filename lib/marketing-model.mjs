// The approved square poster is the sole geometry reference. No financial writes.
import {THEMES} from './campaigns.mjs';
import {affiliateCouponDiscount,normalizeAffiliateCoupon} from './affiliate-rules.mjs';
import {validShowcaseUrl} from './showcase-photo.mjs';
export const POSTER_SIZE=1248;
export const MARKETING_THEMES=Object.freeze(['reveillon','maes','namorados','pais','halloween','blackfriday','natal','carnaval','pascoa'].filter(id=>Object.hasOwn(THEMES,id)));
const validImage=url=>validShowcaseUrl(url);
export function marketingPhotos(row){
 const photos=new Map();
 for(const [kind,url] of [['showcase',row.showcase_image_url],['front',row.image_url],['back',row.back_image_url],['gallery',row.model_cover_url],...(row.gallery||[]).map(url=>['gallery',url])]){
  if(validImage(url)){const old=photos.get(url);if(old)old.kinds.push(kind);else photos.set(url,{url,kinds:[kind]});}
 }
 return [...photos.values()];
}
export function marketingCatalog(rows){
 const models=new Map();
 for(const row of rows){
  const photos=marketingPhotos(row);
  if(!photos.length||!Number.isSafeInteger(row.price_cents)||row.price_cents<=0)continue;
  if(!models.has(row.id))models.set(row.id,{id:row.id,name:row.name,description:row.description,category:row.category,department:row.department,variants:[]});
  models.get(row.id).variants.push({id:row.variant_id,sku:row.sku,label:row.label,sizes:row.sizes,price_cents:row.price_cents,regular_price_cents:row.regular_price_cents,promotion_discount_cents:Math.max(0,row.regular_price_cents-row.price_cents),promotion_campaign_id:row.promotion_campaign_id||null,photos});
 }
 return [...models.values()];
}
export function resolveMarketingSelection(models,selection){
 if(!Array.isArray(selection))throw Error('Seleção inválida.');
 const lookup=new Map(models.map(p=>[p.id,p]));
 return selection.map(s=>{
  const p=lookup.get(s.product_id),v=p?.variants.find(v=>v.id===s.variant_id),photo=v?.photos.find(p=>p.url===s.url);
  if(!p||!v||!photo)throw Error('Produto, variação ou fotografia não consta no catálogo atual.');
  return {product_id:p.id,variant_id:v.id,sku:v.sku,name:p.name,description:p.description,category:p.category,label:v.label,url:photo.url,price_cents:v.price_cents,regular_price_cents:v.regular_price_cents,promotion_discount_cents:v.promotion_discount_cents,promotion_campaign_id:v.promotion_campaign_id};
 });
}
export function marketingOffer(items,activeCampaign,theme){
 const price=items.length?Math.min(...items.map(i=>i.price_cents)):null;
 // Only a verified current catalog discount is reported. No coupon or Pix terms inferred.
 const discounted=items.filter(i=>i.promotion_discount_cents>0&&i.price_cents<i.regular_price_cents);
 return {price_cents:price,from:items.some(i=>i.price_cents!==price),discounted:discounted.length,theme_campaign:activeCampaign?.id&&activeCampaign.theme===theme&&discounted.length>0&&discounted.every(i=>i.promotion_campaign_id===activeCampaign.id)?activeCampaign.name:null};
}
export function marketingTheme(active,override){
 const id=override==='standard'?null:override||active?.theme||null;
 return id&&MARKETING_THEMES.includes(id)?THEMES[id]:null;
}
// Geometry only. Typography and asset composition are not assumed from the PNG.
export function marketingGeometry(count,{title=true,subtitle=true,price=true,description=false,delivery=true,benefits=true}={}){
 if(!Number.isSafeInteger(count)||count<1)throw Error('Selecione ao menos um produto.');
 const blocks=[];let bottom=1200;
 for(const [kind,present,height] of [['benefits',benefits,76],['delivery',delivery,112],['price',price,172],['description',description,78],['subtitle',subtitle,88],['title',title,108]]){
  if(!present)continue;blocks.unshift({kind,x:76,y:bottom-height,width:1096,height});bottom-=height+8;
 }
 const top=140,end=bottom,columns=count<=3?count:Math.ceil(Math.sqrt(count*1.7)),rows=Math.ceil(count/columns),gap=12,w=(1168-gap*(columns-1))/columns,h=(end-top-gap*(rows-1))/rows;
 if(w<=0||h<=0)throw Error('A seleção excede o espaço útil da matriz.');
 const cells=Array.from({length:count},(_,i)=>{const row=Math.floor(i/columns),col=i%columns,n=Math.min(columns,count-row*columns);return {x:(POSTER_SIZE-(n*w+(n-1)*gap))/2+col*(w+gap),y:top+row*(h+gap),width:w,height:h}});
 return {size:POSTER_SIZE,logo:{x:350,y:30,width:548,height:108},cells,blocks};
}

export function affiliateMarketingOffer(items,coupon){
 const code=normalizeAffiliateCoupon(coupon?.code);
 const prices=items.map(i=>({normal_cents:i.price_cents,coupon_cents:i.price_cents-affiliateCouponDiscount(i.price_cents)}));
 return {code,prices,uniform:prices.every(p=>p.normal_cents===prices[0]?.normal_cents)};
}
