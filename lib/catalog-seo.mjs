// Public SEO output is derived only from the existing approved catalog.
import {merchantAge,merchantGender,merchantBrand,merchantColor,merchantIdentifiers,merchantCondition,googleCategory,merchantTitle,merchantDescription,shippingLabel} from './merchant-fields.mjs';
import {categoryUrls} from './category-seo.mjs';
export const SITE='https://www.vellorwear.com.br';
const clean=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\uFFFE\uFFFF]/g,'');
export const esc=value=>clean(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=value=>clean(value).replace(/<[^>]*>/g,'').trim();
export const validSlug=s=>typeof s==='string'&&s.length<=200&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
export const validSku=s=>typeof s==='string'&&s.length<=100&&/^[A-Za-z0-9_-]+$/.test(s);
export const sizesFor=p=>Array.isArray(p.sizes)?[...new Set(p.sizes.filter(s=>typeof s==='string'&&s.trim()))]:typeof p.sizes==='string'?p.sizes.split(',').map(s=>s.trim()).filter(Boolean):[];
export function secureImage(value){try{const raw=String(value||'');if(!raw.startsWith('/')&&!raw.startsWith('https://'))return null;const u=new URL(raw,SITE);return u.protocol==='https:'&&!u.username&&!u.password&&!u.pathname.endsWith('/sem-foto.svg')?u.href:null}catch{return null}}
export function eligible(p){return p&&validSlug(p.slug)&&validSku(p.sku)&&typeof p.name==='string'&&p.name.trim()&&Number.isFinite(p.price_brl)&&p.price_brl>0&&p.stock_unavailable!==true&&secureImage(p.image_url)}
export function productUrl(p,size=null){return SITE+'/produto/'+encodeURIComponent(p.slug)+'/'+encodeURIComponent(p.sku)+(size?'?tamanho='+encodeURIComponent(size):'')}
const money=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n);
const sale=p=>p.promotion_discount_cents>0&&Number.isFinite(p.regular_price_brl)&&p.regular_price_brl>p.price_brl;
const pix=p=>Number.isFinite(p.pix_price_brl)&&p.pix_price_brl>0&&p.pix_price_brl<p.price_brl;
export const brandFor=merchantBrand;
const gender=merchantGender;
const ageGroup=merchantAge;
function sizeFor(p,size){const sizes=sizesFor(p);return size===null?(sizes.length===1?sizes[0]:null):sizes.includes(size)?size:null}
function colorFor(p){return text(p.variant)}
function description(p,size){return text(p.description)||[text(p.name),colorFor(p),size].filter(Boolean).join(' — ')}
function images(p){return [...new Set([p.image_url,p.back_image_url,...(Array.isArray(p.original_gallery)?p.original_gallery:[])].map(secureImage).filter(Boolean))]}
export function productSchema(p,size=null){const chosen=sizeFor(p,size),brand=brandFor(p),color=colorFor(p),age=ageGroup(p),sex=gender(p),ids=merchantIdentifiers(p),condition=merchantCondition(p);return {'@context':'https://schema.org','@type':'Product',name:p.name,description:description(p,chosen),sku:p.sku,image:images(p),...(brand?{brand:{'@type':'Brand',name:brand}}:{}),...(color?{color}:{}),...(chosen?{size:chosen}:{}),...(ids.gtin?{['gtin'+ids.gtin.length]:ids.gtin}:{}),...(ids.mpn?{mpn:ids.mpn}:{}),...(age||sex?{audience:{'@type':'PeopleAudience',...(age?{suggestedMinAge:age==='adult'?13:undefined}:{}),...(sex?{suggestedGender:sex}:{})}}:{}),inProductGroupWithID:p.slug,offers:{'@type':'Offer',url:productUrl(p,size),priceCurrency:'BRL',price:p.price_brl.toFixed(2),availability:'https://schema.org/InStock',...(condition?{itemCondition:'https://schema.org/'+({new:'NewCondition',used:'UsedCondition',refurbished:'RefurbishedCondition'}[condition])}:{}),...(p.shipping_at_checkout===true?{shippingDetails:{'@type':'OfferShippingDetails',shippingDestination:{'@type':'DefinedRegion',addressCountry:'BR'},shippingRate:{'@type':'MonetaryAmount',value:0,currency:'BRL'}}}:{})}}}
const jsonForHtml=data=>JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const sizeOptions=(group,p)=>[...new Set(group.filter(v=>v.variant===p.variant).flatMap(sizesFor))];
const uniqueWatch=(p,sizes)=>(p.parent_slug||p.category_slug)==='relogios'&&!['pulseiras-para-relogios','estojos-e-organizadores'].includes(p.category_slug)&&sizes.length===1&&sizes[0].toUpperCase()==='ÚNICO';
export function productHtml(template,p,group,size=null,nonce=''){
 const chosen=sizeFor(p,size),url=productUrl(p,size),title=merchantTitle(p,chosen)+(merchantTitle(p,chosen).includes('VellorWear')?'':' | VellorWear');
 const head='<link rel="canonical" href="'+esc(url)+'"/><script type="application/ld+json"'+(nonce?' nonce="'+esc(nonce)+'"':'')+'>'+jsonForHtml(productSchema(p,size))+'</script>';
 const colors=[...new Map(group.map(v=>[v.variant,v])).values()],sizes=sizeOptions(group,p),watch=uniqueWatch(p,sizes);
 const original=sale(p)?'<del class="campaign-original-price">'+money(p.regular_price_brl)+'</del> ':'';
 const price=sale(p)?'<span class="campaign-sale-price">'+money(p.price_brl)+'</span>':money(p.price_brl);
 const photo='<div class="detail-photo"><div class="photo is-loaded"><img src="'+esc(secureImage(p.image_url))+'" alt="'+esc(p.name+' — '+p.variant)+'" loading="eager" decoding="async"/></div></div>';
 const detail=photo+'<div class="detail-info"><div class="detail-heading-row"><p class="eyebrow">'+esc(p.category)+' · VELLOR</p><button type="button" class="close-btn modal-close" data-vellor-action="product-close" aria-label="Fechar">×</button></div><h2>'+esc(p.name)+'</h2><div class="price">'+original+price+'</div>'+(pix(p)?'<span class="campaign-pix-price">'+money(p.pix_price_brl)+' no Pix</span>':'')+(p.shipping_at_checkout?'<p class="minor-note">Frete grátis</p>':'')+(p.description?'<p class="minor-note" style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(p.description)+'</p>':'')+(colors.length>1?'<label>Escolha a cor / modelo</label><div class="variants-list">'+colors.map(v=>'<button class="variant-pill '+(v.variant===p.variant?'active':'')+'" type="button" disabled>'+esc(v.variant)+'</button>').join('')+'</div>':'')+(watch?'<p class="minor-note">Tamanho único</p>':sizes.length?'<label for="modal-size">Tamanho</label><select class="size-select" id="modal-size" disabled><option value="">Selecione seu tamanho</option>'+sizes.map(s=>'<option value="'+esc(s)+'" '+(chosen===s?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select>':'')+'<div class="modal-actions"><button type="button" class="primary-btn" disabled>Adicionar ao carrinho</button><button type="button" class="buy-now" disabled>Comprar agora</button></div><p class="sku">SKU: '+esc(p.sku)+'</p></div>';
 const marker='<dialog class="modal-overlay" id="product-modal" aria-label="Detalhes do produto" data-vellor-action="backdrop"><article class="detail-modal" id="detail"></article></dialog>';
 if(!template.includes(marker))throw Error('Product template mismatch');
 return template.replace(/<title>[^<]*<\/title>/,()=>'<title>'+esc(title)+'</title>').replace(/<meta content="[^"]*" name="description"\/>/,()=>'<meta content="'+esc(merchantDescription(p,chosen).replace(/\s+/g,' ').slice(0,300))+'" name="description"/>').replace('</head>',()=>head+'</head>').replace(marker,()=>marker.replace('<dialog ','<dialog open style="background:rgba(7,18,13,.67)" ').replace('id="detail"></article>','id="detail">'+detail+'</article>'));
}
const staticPaths=['/','/privacidade','/termos-de-compra','/entregas','/trocas-e-devolucoes'];
export function sitemapXml(products,categories=[]){const urls=new Set([...staticPaths.map(path=>SITE+path),...categoryUrls(products.filter(eligible),categories)]);for(const p of products.filter(eligible)){urls.add(productUrl(p));if(sizesFor(p).length>1)for(const size of sizesFor(p))urls.add(productUrl(p,size))}return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...urls].map(url=>'<url><loc>'+esc(url)+'</loc></url>').join('')+'</urlset>'}
const tag=(name,value)=>value===null||value===undefined||value===''?'':'<g:'+name+'>'+esc(value)+'</g:'+name+'>';
export function merchantXml(products){
 const items=[],seen=new Set();
 for(const p of products.filter(eligible)){const sizes=sizesFor(p),variants=sizes.length?sizes:[null];for(const size of variants){const multiple=sizes.length>1,id=p.sku+(multiple?'-'+encodeURIComponent(size):'');if(seen.has(id)||id.length>50)continue;seen.add(id);const groupId=p.slug.length<=50?p.slug:null;const title=merchantTitle(p,size),ids=merchantIdentifiers(p);
 const regular=sale(p)?p.regular_price_brl:p.price_brl,price=regular.toFixed(2)+' BRL',salePrice=sale(p)?p.price_brl.toFixed(2)+' BRL':null;
 items.push('<item>'+tag('id',id)+tag('title',title)+tag('description',merchantDescription(p,size))+tag('link',productUrl(p,multiple?size:null))+tag('image_link',secureImage(p.image_url))+images(p).slice(1,11).map(u=>tag('additional_image_link',u)).join('')+tag('availability','in_stock')+tag('price',price)+tag('sale_price',salePrice)+tag('brand',brandFor(p))+tag('gtin',ids.gtin)+tag('mpn',ids.mpn)+tag('identifier_exists',ids.identifierExists)+tag('condition',merchantCondition(p))+tag('google_product_category',googleCategory(p))+tag('color',merchantColor(p))+tag('size',size)+tag('gender',gender(p))+tag('age_group',ageGroup(p))+tag('item_group_id',groupId)+tag('item_group_title',groupId?p.name:null)+tag('shipping_label',shippingLabel(p))+(p.shipping_at_checkout===true?'<g:shipping>'+tag('country','BR')+tag('service','Entrega padrão')+tag('price','0.00 BRL')+'</g:shipping>':'')+tag('product_type',[p.parent_category,p.category].filter(Boolean).join(' > '))+'</item>');
 }}
 return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>VellorWear</title><link>'+SITE+'/</link><description>Catálogo de produtos VellorWear</description>'+items.join('')+'</channel></rss>';
}
