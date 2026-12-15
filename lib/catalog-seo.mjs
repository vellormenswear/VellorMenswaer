// Public SEO output is derived only from the existing approved catalog.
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
// Names that explicitly identify a brand in the existing public catalog. Unknown brands are omitted.
export function brandFor(p){if(typeof p.brand==='string'&&p.brand.trim())return p.brand.trim();const n=String(p.name);return /\bVellorWear\b/i.test(n)?'VellorWear':n.match(/^Tênis (Nike|PUMA|Adidas|Mormaii|QIX|Freeday|Rainha)\b/i)?.[1]||n.match(/^Relógio Masculino (POEDAGAR)\b/i)?.[1]||null}
function gender(p){return p.department==='unissex'||/\bunissex\b/i.test(p.name)?'unisex':p.department==='masculino'?'male':p.department==='feminino'?'female':null}
function ageGroup(p){if(['newborn','infant','toddler','kids','adult'].includes(p.age_group))return p.age_group;const n=p.name+' '+(p.description||'');return /\b(adult[oa]s?|adult)\b/i.test(n)?'adult':/\binfantil\b/i.test(n)?'kids':null}
function sizeFor(p,size){const sizes=sizesFor(p);return size===null?(sizes.length===1?sizes[0]:null):sizes.includes(size)?size:null}
function colorFor(p){return text(p.variant)}
function description(p,size){return text(p.description)||[text(p.name),colorFor(p),size].filter(Boolean).join(' — ')}
function images(p){return [...new Set([p.image_url,p.back_image_url,...(Array.isArray(p.original_gallery)?p.original_gallery:[])].map(secureImage).filter(Boolean))]}
export function productSchema(p,size=null){const chosen=sizeFor(p,size),brand=brandFor(p),color=colorFor(p);return {'@context':'https://schema.org','@type':'Product',name:p.name,description:description(p,chosen),sku:p.sku,image:images(p),...(brand?{brand:{'@type':'Brand',name:brand}}:{}),...(color?{color}:{}),...(chosen?{size:chosen}:{}),inProductGroupWithID:p.slug,offers:{'@type':'Offer',url:productUrl(p,size),priceCurrency:'BRL',price:p.price_brl.toFixed(2),availability:'https://schema.org/InStock'}}}
const jsonForHtml=data=>JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const sizeOptions=(group,p)=>[...new Set(group.filter(v=>v.variant===p.variant).flatMap(sizesFor))];
const uniqueWatch=(p,sizes)=>(p.parent_slug||p.category_slug)==='relogios'&&!['pulseiras-para-relogios','estojos-e-organizadores'].includes(p.category_slug)&&sizes.length===1&&sizes[0].toUpperCase()==='ÚNICO';
export function productHtml(template,p,group,size=null,nonce=''){
 const chosen=sizeFor(p,size),url=productUrl(p,size),title=p.name+' — '+[colorFor(p),chosen].filter(Boolean).join(' · ')+' | VellorWear';
 const head='<link rel="canonical" href="'+esc(url)+'"/><script type="application/ld+json"'+(nonce?' nonce="'+esc(nonce)+'"':'')+'>'+jsonForHtml(productSchema(p,size))+'</script>';
 const colors=[...new Map(group.map(v=>[v.variant,v])).values()],sizes=sizeOptions(group,p),watch=uniqueWatch(p,sizes);
 const original=sale(p)?'<del class="campaign-original-price">'+money(p.regular_price_brl)+'</del> ':'';
 const price=sale(p)?'<span class="campaign-sale-price">'+money(p.price_brl)+'</span>':money(p.price_brl);
 const photo='<div class="detail-photo"><div class="photo is-loaded"><img fetchpriority="high" src="'+esc(secureImage(p.image_url))+'" alt="'+esc(p.name+' — '+p.variant)+'" loading="eager" decoding="async"/></div></div>';
 const gallery=images(p);const thumbs=gallery.length>1?'<div class="detail-gallery" aria-label="Fotos adicionais do produto">'+gallery.map((u,i)=>'<button type="button" disabled aria-label="Foto '+(i+1)+'"><img loading="lazy" src="'+esc(u)+'" alt="Foto '+(i+1)+'"/></button>').join('')+'</div>':'';
 const detail='<div class="vellor-detail-media">'+photo+thumbs+'</div><div class="detail-info"><div class="detail-heading-row"><p class="eyebrow">'+esc(p.category)+' · VELLOR</p><a href="/" class="vellor-product-back">Voltar à vitrine</a></div><h1>'+esc(p.name)+'</h1><div class="price">'+original+price+'</div>'+(pix(p)?'<span class="campaign-pix-price">'+money(p.pix_price_brl)+' no Pix</span>':'')+(p.shipping_at_checkout?'<p class="minor-note">Frete grátis</p>':'')+(p.description?'<p class="minor-note" style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(p.description)+'</p>':'')+(colors.length>1?'<label>Escolha a cor / modelo</label><div class="variants-list">'+colors.map(v=>'<button class="variant-pill '+(v.variant===p.variant?'active':'')+'" type="button" disabled>'+esc(v.variant)+'</button>').join('')+'</div>':'')+(watch?'<p class="minor-note">Tamanho único</p>':sizes.length?'<label for="modal-size">Tamanho</label><select class="size-select" id="modal-size" disabled><option value="">Selecione seu tamanho</option>'+sizes.map(s=>'<option value="'+esc(s)+'" '+(chosen===s?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select>':'')+'<div class="modal-actions"><button type="button" class="primary-btn" disabled>Adicionar ao carrinho</button><button type="button" class="buy-now" disabled>Comprar agora</button></div><p class="sku">SKU: '+esc(p.sku)+'</p></div>';
 const marker='<dialog class="modal-overlay" id="product-modal" aria-label="Detalhes do produto" data-vellor-action="backdrop"><article class="detail-modal" id="detail"></article></dialog>';
 if(!template.includes(marker))throw Error('Product template mismatch');
 const breadcrumb='<nav class="vellor-product-crumb" aria-label="Localização"><a href="/">Início</a><span aria-hidden="true">/</span>'+(validSlug(p.category_slug)?'<a href="/'+esc(p.category_slug)+'">'+esc(p.category)+'</a><span aria-hidden="true">/</span>':'')+'<span aria-current="page">'+esc(p.name)+'</span></nav>';
 const page='<main class="vellor-product-page container" id="product-modal" aria-label="Detalhes do produto">'+breadcrumb+'<p id="vellor-product-status" role="status" hidden></p><article class="detail-modal" id="detail">'+detail+'</article></main>';
 return template.replace('<body>','<body data-vellor-product-page>').replace('<main class="container" id="catalog-page">','<main class="container" id="catalog-page" hidden>').replace('<footer class="site-footer"',()=>page+'<footer class="site-footer"').replace(/<title>[^<]*<\/title>/,()=>'<title>'+esc(title)+'</title>').replace(/<meta content="[^"]*" name="description"\/>/,()=>'<meta content="'+esc(description(p,chosen).slice(0,300))+'" name="description"/>').replace('</head>',()=>head+'</head>').replace(marker,'').replace('<script id="catalog" type="application/json">[]</script>',()=>'<script id="catalog" type="application/json"'+(nonce?' nonce="'+esc(nonce)+'"':'')+'>'+jsonForHtml(group)+'</script>');
}
const staticPaths=['/','/privacidade','/termos-de-compra','/entregas','/trocas-e-devolucoes'];
export function sitemapXml(products){const urls=new Set(staticPaths.map(path=>SITE+path));for(const p of products.filter(eligible)){urls.add(productUrl(p));if(sizesFor(p).length>1)for(const size of sizesFor(p))urls.add(productUrl(p,size))}return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...urls].map(url=>'<url><loc>'+esc(url)+'</loc></url>').join('')+'</urlset>'}
const tag=(name,value)=>value===null||value===undefined||value===''?'':'<g:'+name+'>'+esc(value)+'</g:'+name+'>';
export function merchantXml(products){
 const items=[],seen=new Set();
 for(const p of products.filter(eligible)){const sizes=sizesFor(p),variants=sizes.length?sizes:[null];for(const size of variants){const multiple=sizes.length>1,id=p.sku+(multiple?'-'+encodeURIComponent(size):'');if(seen.has(id)||id.length>50)continue;seen.add(id);const groupId=p.slug.length<=50?p.slug:null;const title=[p.name,colorFor(p),size].filter(Boolean).join(' — ').slice(0,150);
 const regular=sale(p)?p.regular_price_brl:p.price_brl,price=regular.toFixed(2)+' BRL',salePrice=sale(p)?p.price_brl.toFixed(2)+' BRL':null;
 items.push('<item>'+tag('id',id)+tag('title',title)+tag('description',description(p,size).slice(0,5000))+tag('link',productUrl(p,multiple?size:null))+tag('image_link',secureImage(p.image_url))+images(p).slice(1,11).map(u=>tag('additional_image_link',u)).join('')+tag('availability','in_stock')+tag('price',price)+tag('sale_price',salePrice)+tag('brand',brandFor(p))+tag('color',colorFor(p).replace(/,\s*|\s+e\s+|\s*\/\s*/gi,'/'))+tag('size',size)+tag('gender',gender(p))+tag('age_group',ageGroup(p))+tag('item_group_id',groupId)+tag('product_type',[p.parent_category,p.category].filter(Boolean).join(' > '))+'</item>');
 }}
 return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>VellorWear</title><link>'+SITE+'/</link><description>Catálogo de produtos VellorWear</description>'+items.join('')+'</channel></rss>';
}
