
const tr=(stage,meta)=>window.VellorTrace?.event(stage,meta||{});
const ts=(stage,meta)=>window.VellorTrace?.success(stage,meta||{});
const te=(stage,code,message,meta)=>window.VellorTrace?.error(stage,code,message,meta||{});
const tid=()=>window.VellorTrace?.id||null;
function metaProduct(name,p,qty=1){try{if(!available(p))return false;return window.VellorMeta?.track(name,{content_ids:[p.sku],content_type:'product',currency:'BRL',value:Math.round(p.price_brl*qty*100)/100,contents:[{id:p.sku,quantity:qty,item_price:p.price_brl}]})===true}catch{return false}}
let metaViewedSku=null;
window.addEventListener('vellor:meta-ready',()=>{try{if(productDetailVisible()&&selected&&metaViewedSku!==selected.sku&&metaProduct('ViewContent',selected))metaViewedSku=selected.sku}catch{}});
let categoryTree=DEFAULT_CATEGORY_TREE,categoryTreeReady=false;
const productPage=document.body.hasAttribute('data-vellor-product-page');
const productPath=(slug,sku)=>'/produto/'+encodeURIComponent(slug)+'/'+encodeURIComponent(sku);
const productDetailVisible=()=>productPage||document.getElementById('product-modal').open;
const routeSlug=location.pathname.match(/^\/([a-z0-9-]+)\/?$/)?.[1]||null;
const department=['masculino','feminino','unissex'].includes(new URLSearchParams(location.search).get('departamento'))?new URLSearchParams(location.search).get('departamento'):null;
function applyDepartmentTheme(value){
 const theme=['masculino','feminino'].includes(value)?value:'todos';
 document.documentElement.dataset.departmentTheme=theme;
 const brand=document.querySelector('.site-header .brand');
 if(brand)brand.setAttribute('aria-label',(theme==='feminino'?'VELLOR Woman Wear':theme==='masculino'?'VELLOR Menswear':'VellorWear')+' — página inicial');
}
function bindDepartmentTheme(){
 const deps=document.getElementById('vellor-departments'),nav=document.getElementById('vellor-root-nav');
 const links=[...deps.querySelectorAll('a[data-department]')],inside=el=>!!el&&(deps.contains(el)||nav.contains(el));
 const change=value=>{const next=['masculino','feminino','unissex'].includes(value)?value:null;if(menuDepartment!==next){menuDepartment=next;setCategoryMenu(null)}applyDepartmentTheme(next||department||'todos');renderDiscovery();if(productPage&&next&&!productMenuLoaded){if(!catalogRequest)refreshCatalog(true);else catalogRefreshQueued=true;}};
 const close=()=>{links.forEach(a=>delete a.dataset.touchOpened);change(null)};
 const leave=e=>{if(e.pointerType!=='touch'&&!inside(e.relatedTarget))close()};
 document.documentElement.setAttribute('data-department-initializing','');
 applyDepartmentTheme(department||'todos');
 requestAnimationFrame(()=>requestAnimationFrame(()=>document.documentElement.removeAttribute('data-department-initializing')));
 links.forEach(link=>{
  link.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){change(link.dataset.department);if(link.dataset.department==='todos')applyDepartmentTheme('todos')}});
  link.addEventListener('focus',()=>change(link.dataset.department));
  link.addEventListener('click',e=>{const value=link.dataset.department;if(!matchMedia('(hover: hover) and (pointer: fine)').matches&&value!=='todos'&&link.dataset.touchOpened!=='1'){e.preventDefault();links.forEach(a=>delete a.dataset.touchOpened);link.dataset.touchOpened='1';change(value)}});
 });
 const promotionLink=deps.querySelector('[data-promotion-link]');
 if(promotionLink){promotionLink.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')change(null)});promotionLink.addEventListener('focus',()=>change(null));}
 for(const el of [deps,nav]){el.addEventListener('pointerleave',leave);el.addEventListener('focusout',e=>{if(!inside(e.relatedTarget)&&!el.matches(':hover'))close()});el.addEventListener('keydown',e=>{if(e.key==='Escape'){close();e.preventDefault()}})}
 document.addEventListener('pointerdown',e=>{if(!inside(e.target))close()});
 window.addEventListener('pageshow',close);
}
const FASHION_STYLES=[['streetwear','Streetwear'],['casual','Casual'],['social','Social'],['esportivo','Esportivo'],['classico','Clássico']];
const selectedStyle=FASHION_STYLES.some(([id])=>id===new URLSearchParams(location.search).get('estilo'))?new URLSearchParams(location.search).get('estilo'):null;
let menuDepartment=null;
const styleMatches=(p,id)=>Array.isArray(p.fashion_styles)&&p.fashion_styles.includes(id);
const departmentSuffix=department?'?departamento='+department:'';
const departmentMatches=p=>!department||p.department===department;
const promotionView=routeSlug==='promocoes';
const promotionCategory=new URLSearchParams(location.search).get('categoria')||'';
const fullCatalog=promotionView||routeSlug==='produtos'||new URLSearchParams(location.search).get('catalogo')==='1';
let pageParent=null,pageLeaf=null;
function resolveCategoryRoute(){
 const entry=categoryTree.find(c=>c.slug===routeSlug);
 pageParent=routeSlug&&!fullCatalog?(entry?.parent_slug||routeSlug):null;
 pageLeaf=entry?.parent_slug&&!fullCatalog?entry.slug:null;
}
resolveCategoryRoute();
const featuredRanks=new Map();
function featuredRank(model){if(!featuredRanks.has(model.slug))featuredRanks.set(model.slug,Math.random());return featuredRanks.get(model.slug);}
const categoryUrl=(root,leaf,dept)=>'/'+encodeURIComponent(leaf&&leaf!=='todos'?leaf:root)+(dept===undefined?departmentSuffix:dept?'?departamento='+encodeURIComponent(dept):'');
const styleUrl=(id,dept)=>'/vestuario?'+new URLSearchParams({departamento:dept,estilo:id});
let PRODUCTS=[],catalogLoaded=false,catalogFailed=false,productMenuLoaded=false,catalogVerified=false;
let models=[];
const productsBySku=new Map(),productsBySlug=new Map();
function indexCatalog(products){productsBySku.clear();productsBySlug.clear();for(const p of products){productsBySku.set(p.sku,p);if(!productsBySlug.has(p.slug))productsBySlug.set(p.slug,[]);productsBySlug.get(p.slug).push(p)}models=Array.from(productsBySlug.values(),group=>group[group.length-1])}
const moneyFormatter=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const MONEY=n=>typeof n==='number'?moneyFormatter.format(n):'Preço a confirmar';
const htmlEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
let affiliateApproved=false,affiliateSessionSerial=0;
const affiliatePrice=n=>{const cents=Math.round(n*100);return (cents-Math.floor(cents/10))/100};
function affiliatePriceLabel(n,p){return affiliateApproved&&Number.isFinite(n)&&p?.affiliate_original===true?'<span class="affiliate-price">Afiliados: '+MONEY(affiliatePrice(n))+'</span>':''}
function syncAffiliateCoupon(){const field=document.querySelector('.coupon-field');if(field)field.hidden=affiliateApproved;if(affiliateApproved){coupon='';try{sessionStorage.removeItem('pg-goston-cupom')}catch{}}}
async function refreshAffiliateSession(){const serial=++affiliateSessionSerial;let approved=false;try{const r=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});if(r.ok){const u=(await r.json()).user;approved=u?.role==='customer'&&u.affiliate_approved===true;}}catch{}if(serial!==affiliateSessionSerial)return;if(affiliateApproved!==approved){affiliateApproved=approved;syncAffiliateCoupon();if(catalogLoaded){render();if(productDetailVisible()&&selected)renderModal();if(location.hash==='#carrinho')renderCart();}}}
let active=pageLeaf&&pageLeaf!=='todos'?pageLeaf:pageParent||'Todos',selected=null,selectedSize='',cart=[],galleryMap={},coupon='',quoteSerial=0;
try{const old=JSON.parse(localStorage.getItem('goston-cart-preview')||localStorage.getItem('vellor-modern-preview-cart')||'[]'); if(Array.isArray(old))cart=old;}catch{}
function save(){try{localStorage.setItem('goston-cart-preview',JSON.stringify(cart))}catch{};document.getElementById('cart-count').textContent=cart.reduce((n,x)=>n+x.qty,0)}
function groupFor(p){return productsBySlug.get(p.slug)||[]}
const backFirstShirts=new Set(["camiseta streetwear 30 1 vellorwear dark hannya geisha","camiseta oversized heavy 240 vellorwear jade emperor","camiseta oversized heavy boxy vellorwear dark hannya geisha","camiseta heavy oversized infantil vellorwear sunset blossoms","camiseta oversized cotton vellorwear dark hannya geisha","camiseta oversized essential vellorwear sunset blossoms","camiseta oversized heavy 240 vellorwear sunset blossoms","camiseta heavy oversized infantil vellorwear dark hannya geisha","camiseta oversized 30 1 premium 180g vellorwear sunset blossoms","camiseta streetwear 30 1 vellorwear fuji waves","camiseta oversized cotton vellorwear fuji waves","camiseta oversized suedine 220g vellorwear fuji waves","camiseta heavy oversized infantil vellorwear fuji waves","camiseta regular suedine vellorwear fuji waves","camiseta oversized essential vellorwear fuji waves","camiseta oversized vellorwear dark hannya geisha","camiseta oversized heavy 240 vellorwear fuji waves","camiseta oversized vellorwear fuji waves","camiseta oversized vellorwear oni sakura","camiseta oversized vellorwear amazonia edition jaguar","camiseta oversized vellorwear amazonia edition jaguar unisex","camiseta oversized vellorwear purple blue fuji","cropped lady back premium vellorwear jade emperor","cropped lady back premium vellorwear dark hannya geisha","cropped lady back premium vellorwear sunset blossoms"]);
function backFirstCard(p){const name=String(p.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();return backFirstShirts.has(name)&&p.back_image_url&&p.back_image_url!==p.image_url?{...p,image_url:p.back_image_url,back_image_url:p.image_url,back_photo_label:'Frente'}:null;}
function cardPhoto(model,display,filtered){const rear=backFirstCard(display);if(rear)return rear;const group=groupFor(model);const picked=(filtered?model.matching||[display]:group).find(v=>v.showcase_image_url&&(!filtered||v.showcase_kind!=='gallery'));if(picked){const url=picked.showcase_image_url,back=picked.showcase_kind==='back'||picked.showcase_kind==='extra'?picked.image_url:picked.showcase_kind==='front'?picked.back_image_url:null;return {...picked,image_url:url,back_image_url:back===url?null:back,back_photo_label:picked.showcase_kind==='back'||picked.showcase_kind==='extra'?'Frente':'Verso'};}if(filtered)return display;const first=group[0]||display;const url=first.model_cover_url||first.image_url;return group.find(v=>v.image_url===url)||{...first,image_url:url,back_image_url:null};}
function sizesFor(p){return Array.isArray(p.sizes)?p.sizes:(typeof p.sizes==='string'?p.sizes.split(',').map(s=>s.trim()).filter(Boolean):[])}
function available(p){return p&&p.stock_unavailable!==true&&typeof p.price_brl==='number'&&Number.isFinite(p.price_brl)&&p.price_brl>=0&&typeof p.image_url==='string'&&!!p.image_url}
function bySku(sku){return productsBySku.get(sku)}
// Only YouDraw clothing presentation URLs change; original catalog objects stay intact.
function clothingDisplayUrl(p,url,size){
 if((p.parent_slug||p.category_slug)!=='vestuario'||typeof url!=='string')return url;
 const host='https://cdn.youdraw.com.br/';
 if(!url.startsWith(host))return url;
 const source=url.slice(host.length);
 if(!/^(?:mockups\/[a-f0-9-]{36}\/[a-f0-9-]{36}|catalog-uploads\/mockups\/[A-Za-z0-9_-]{1,128})\.png$/.test(source))return url;
 return '/roupas-foto/v1/'+size+'/'+source.replace(/\.png$/,'.webp');
}
function clothingPhotoAttrs(p,url,size){
 const display=clothingDisplayUrl(p,url,size);
 return 'src="'+htmlEsc(display)+'"'+(display!==url?' data-vellor-original="'+htmlEsc(url)+'"':'');
}
function photo(p,withBack=false,priority=false){return `<div class="photo"><div class="photo-placeholder"><svg viewBox="0 0 50 50"><path d="M25 4 44 25 25 46 6 25 25 4ZM17 25h16M25 17v16"/></svg><span>Imagem do produto indisponível</span></div><img ${clothingPhotoAttrs(p,p.image_url,withBack?800:1200)} alt="${htmlEsc(p.name)} — ${htmlEsc(p.variant)}" loading="${priority?'eager':'lazy'}"${priority?' fetchpriority="high"':''} decoding="async" data-vellor-photo="product">${withBack&&p.back_image_url&&p.back_image_url!==p.image_url?`<img class="vellor-back-photo" ${clothingPhotoAttrs(p,p.back_image_url,800).replace(/^src=/,'data-vellor-deferred-src=')} fetchpriority="low" alt="${htmlEsc(p.name)} — ${htmlEsc(p.back_photo_label||'Verso')}" loading="lazy" decoding="async" data-vellor-photo="product">`:''}</div>`}
function requestCardReverse(photo){
 const img=photo?.querySelector('img.vellor-back-photo[data-vellor-deferred-src]');
 if(!img)return;
 const src=img.dataset.vellorDeferredSrc;delete img.dataset.vellorDeferredSrc;img.src=src;
}
function choose(category,top=false){if((pageParent||fullCatalog)&&category==='Todos'){location.assign('/'+departmentSuffix);return;}document.getElementById('max-price').value='';if(location.hash==='#carrinho'){location.hash='colecao';document.getElementById('catalog-page').hidden=false;document.getElementById('cart-page').hidden=true;}active=category;document.getElementById('search').value='';document.getElementById('color').value='';document.getElementById('size').value='';render();if(!top)document.getElementById('colecao').scrollIntoView({behavior:'auto',block:'start'});else scrollTo({top:0,behavior:'auto'})}
function toggleFilters(){const el=document.getElementById('filter-panel'),b=document.getElementById('filter-toggle');const open=el.classList.toggle('open');b.classList.toggle('active',open);b.setAttribute('aria-expanded',open)}
function resetFilters(){['max-price','color','size'].forEach(id=>document.getElementById(id).value='');document.getElementById('search').value='';render()}

/* Navegação textual de categorias, sem fotos promocionais. */
const slugOf=s=>normalize(s).trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function categoryKeys(p){
 const actual=p.category_slug||slugOf(p.category||'');
 if(categoryTreeReady)return {leaf:actual,root:p.parent_slug||actual};
 const leaf=DEFAULT_MODEL_CATEGORIES[p.slug]||actual;
 const entry=categoryTree.find(c=>c.slug===leaf);
 return {leaf,root:entry?.parent_slug||leaf};
}
function matchesCategory(p,slug){const keys=categoryKeys(p);return slug==='Todos'||keys.leaf===slug||keys.root===slug}
function browseCategory(category){location.assign(categoryUrl(category))}
let openCategory=null;
function setCategoryMenu(slug){
 openCategory=slug;
 document.querySelectorAll('#vellor-category-rail .vellor-menu-item').forEach(item=>{
  const on=item.dataset.category===slug;
  item.classList.toggle('is-open',on);
  item.querySelector('.vellor-menu-toggle').setAttribute('aria-expanded',String(on));
  item.querySelector('.vellor-mega-menu').hidden=!on;
 });
}
function bindCategoryMenu(){
 const nav=document.getElementById('vellor-root-nav');
 if(nav.dataset.bound)return;nav.dataset.bound='1';
 nav.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse'||!matchMedia('(hover: hover) and (pointer: fine)').matches)return;const item=e.target.closest('.vellor-menu-item');if(item)setCategoryMenu(item.dataset.category);});
 nav.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!nav.contains(document.activeElement))setCategoryMenu(null)});
 nav.addEventListener('click',e=>{const button=e.target.closest('.vellor-menu-toggle');if(!button)return;const slug=button.closest('.vellor-menu-item').dataset.category;setCategoryMenu(openCategory===slug?null:slug)});
 nav.addEventListener('focusout',e=>{if(!nav.contains(e.relatedTarget))setCategoryMenu(null)});
 nav.addEventListener('keydown',e=>{if(e.key==='Escape'&&openCategory){const trigger=nav.querySelector('.vellor-menu-toggle[aria-expanded="true"]');setCategoryMenu(null);trigger?.focus({preventScroll:true});e.preventDefault();e.stopPropagation();}});
 document.addEventListener('pointerdown',e=>{if(!nav.contains(e.target))setCategoryMenu(null)});
}
function renderDiscovery(){
 const nav=document.getElementById('vellor-root-nav'),categories=document.getElementById('vellor-category-rail'),panel=document.getElementById('vellor-subcategory-panel');
 if(!nav||!categories||!panel)return;
 const valid=models.filter(p=>menuDepartment&&p.department===menuDepartment&&groupFor(p).some(available));
 const roots=categoryTree.filter(c=>!c.parent_slug),parent=roots.find(c=>c.slug===pageParent),leaf=categoryTree.find(c=>c.slug===pageLeaf&&c.parent_slug===pageParent);
 const isCart=location.hash==='#carrinho',invalid=Boolean(pageParent&&(!parent||(pageLeaf&&pageLeaf!=='todos'&&!leaf)));
 const visible=c=>valid.some(p=>matchesCategory(p,c.slug));
 const markup=roots.filter(visible).map((root,i)=>{
  const children=categoryTree.filter(c=>c.parent_slug===root.slug&&visible(c));
  const id='vellor-menu-'+i,selected=pageParent===root.slug&&department===menuDepartment;
  const styleLinks=root.slug==='vestuario'?FASHION_STYLES.filter(([id])=>valid.some(p=>matchesCategory(p,root.slug)&&styleMatches(p,id))).map(([id,label])=>`<a href="${htmlEsc(styleUrl(id,menuDepartment))}">${htmlEsc(label)}</a>`).join(''):'';
  return `<li class="vellor-menu-item" data-category="${htmlEsc(root.slug)}"><a class="vellor-menu-trigger ${selected?'active':''}" href="${htmlEsc(categoryUrl(root.slug,'todos',menuDepartment))}"${selected&&!pageLeaf&&!selectedStyle?' aria-current="page"':''}>${htmlEsc(root.name)}</a><button type="button" class="vellor-menu-toggle" aria-label="Subcategorias de ${htmlEsc(root.name)}" aria-expanded="false" aria-controls="${id}"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><div class="vellor-mega-menu" id="${id}" hidden><div class="vellor-mega-inner"><div class="vellor-mega-label">${htmlEsc(root.name)}${styleLinks?`<div class="vellor-style-links">${styleLinks}</div>`:""}</div><div class="vellor-mega-links">${children.map(c=>`<a href="${htmlEsc(categoryUrl(root.slug,c.slug,menuDepartment))}">${htmlEsc(c.name)}</a>`).join('')}<a class="vellor-menu-all" href="${htmlEsc(categoryUrl(root.slug,'todos',menuDepartment))}">Ver tudo <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7"/></svg></a></div></div></div></li>`;
 }).join('');
 if(categories.dataset.markup!==markup){categories.innerHTML=markup;categories.dataset.markup=markup;setCategoryMenu(openCategory&&roots.some(c=>c.slug===openCategory&&visible(c))?openCategory:null);}
 bindCategoryMenu();
 nav.hidden=isCart||!menuDepartment||!markup||(productPage&&!productMenuLoaded);document.getElementById('vellor-departments').hidden=isCart;document.querySelectorAll('#vellor-departments a').forEach(a=>{if(promotionView?a.hasAttribute('data-promotion-link'):a.dataset.department===(department||'todos'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});document.getElementById('vellor-all-products').href='/produtos'+departmentSuffix;if(isCart)setCategoryMenu(null);
 panel.hidden=productPage||isCart||!invalid;
 document.getElementById('catalog-page').hidden=productPage||isCart||invalid;
 document.getElementById('vellor-category-breadcrumb').hidden=!pageParent||isCart;
 const crumb=document.getElementById('vellor-parent-crumb');crumb.textContent=parent?.name||'Categoria';crumb.href=parent?categoryUrl(parent.slug):'/';
 document.getElementById('vellor-leaf-crumb').textContent=pageLeaf?(leaf?.name||'Todos os produtos'):'';
 document.querySelector('#colecao h1').textContent=selectedStyle?(FASHION_STYLES.find(([id])=>id===selectedStyle)?.[1]||'Produtos'):pageParent?(leaf?.name||parent?.name||'Produtos'):'Produtos';
 if(invalid)document.getElementById('vellor-subcategory-title').textContent='Categoria não encontrada';
 const name=department==='masculino'?'VELLOR Menswear':department==='feminino'?'VELLOR Woman Wear':'VellorWear';
 if(productPage)return;
 if(promotionView)document.title='Promoções — VellorWear';else if(pageParent)document.title=(leaf?.name||parent?.name||'Categoria')+' — '+name;else document.title=name+' — Moda Masculina e Feminina';
}
function focusSearch(){if(productPage){location.assign('/#busca');return;}if(location.hash==='#carrinho'){location.hash='busca';}document.getElementById('search').focus();}
/* Busca por categoria: termo completo (singular/plural, com ou sem acento)
   mostra TODOS os produtos da categoria, mesmo sem o termo no título. */
const CATEGORY_SEARCH_ALIASES={'relogio':'relogios','relogios':'relogios','calcado':'calcados','calcados':'calcados','sapatos':'sapatos-sociais','acessorio':'acessorios','acessorios':'acessorios','vestuario':'vestuario','roupas':'vestuario','vestuario esportivo':'vestuario-esportivo','esportivo':'vestuario-esportivo','roupa esportiva':'vestuario-esportivo','roupas esportivas':'vestuario-esportivo','camiseta':'camisetas','camisa':'camisas','polo':'polos','calca':'calcas','tenis casual':'tenis-casuais','tenis esportivo':'tenis-esportivos','oculos':'oculos-de-sol','pulseira':'pulseiras','carteira':'carteiras','cinto':'cintos','anel':'aneis','mochila':'bolsas-e-mochilas'};
function categoryForSearch(raw){
 const term=normalize(raw).trim().replace(/\s+/g,' ');
 if(!term)return null;
 return categoryTree.find(c=>normalize(c.name)===term||c.slug===slugOf(term))?.slug||categoryTree.find(c=>c.slug===CATEGORY_SEARCH_ALIASES[term])?.slug||null;
}
function productMatchesSearch(p,all,search){
 if(!search)return true;
 const category=categoryForSearch(search);
 if(category)return matchesCategory(p,category);
 return normalize(p.name+' '+p.category+' '+(p.parent_category||'')+' '+all.map(x=>x.variant+' '+x.sku).join(' ')).includes(search);
}
// Promotions use only actual public prices already validated by the catalog API.
function hasPublicPromotion(v){
 return available(v)&&(v.quantity_promotion===true||(Number.isFinite(v.regular_price_brl)&&v.regular_price_brl>v.price_brl&&Number(v.promotion_discount_cents)>0)||(Number.isFinite(v.pix_price_brl)&&v.pix_price_brl>=0&&v.pix_price_brl<v.price_brl));
}
function promotionPrice(v){return Number.isFinite(v.pix_price_brl)&&v.pix_price_brl>=0&&v.pix_price_brl<v.price_brl?v.pix_price_brl:v.price_brl}
function promotionRoots(){return categoryTree.filter(c=>!c.parent_slug&&models.some(p=>departmentMatches(p)&&matchesCategory(p,c.slug)&&groupFor(p).some(hasPublicPromotion)))}
function renderPromotionCategories(){
 const nav=document.getElementById('vellor-promotion-categories');if(!nav)return;
 nav.hidden=!promotionView;if(!promotionView)return;
 const roots=promotionRoots(),current=roots.some(c=>c.slug===promotionCategory)?promotionCategory:'';
 const url=slug=>{const params=new URLSearchParams();if(department)params.set('departamento',department);if(slug)params.set('categoria',slug);return '/promocoes'+(params.size?'?'+params.toString():'')};
 const markup=roots.length?[{slug:'',name:'Todas'},...roots].map(c=>`<a href="${htmlEsc(url(c.slug))}"${current===c.slug?' aria-current="page"':''}>${htmlEsc(c.name)}</a>`).join(''):'';
 if(nav.dataset.markup!==markup){nav.innerHTML=markup;nav.dataset.markup=markup;}nav.hidden=!markup;
}
function promotionSavingsLabel(v){
 const regular=v.regular_price_brl,price=v.price_brl,pix=v.pix_price_brl;
 const labels=[];
 if(v.quantity_promotion===true&&v.quantity_promotion_label)labels.push(v.quantity_promotion_label);
 if(Number.isFinite(regular)&&regular>price&&Number(v.promotion_discount_cents)>0){const pct=Math.floor(100*(Math.round(regular*100)-Math.round(price*100))/Math.round(regular*100));if(pct>0)labels.push(pct+'% de desconto');}
 if(Number.isFinite(pix)&&pix>=0&&pix<price){const pct=Math.floor(100*(Math.round(price*100)-Math.round(pix*100))/Math.round(price*100));if(pct>0)labels.push(pct+'% de desconto no Pix');}
 return labels.map(label=>'<span class="vellor-promotion-saving">'+htmlEsc(label)+'</span>').join('');
}
function variantMatchesFilters(v,color,size,max){return available(v)&&(!color||normalize(v.variant).includes(color))&&(!size||sizesFor(v).includes(size))&&(!max||v.price_brl<=Number(max))}
function modelsSorted(){
 const max=document.getElementById('max-price').value,search=normalize(document.getElementById('search').value).trim(),color=normalize(document.getElementById('color').value),size=document.getElementById('size').value,searchCategory=categoryForSearch(search),sort=document.getElementById('sort').value;
 const entries=[],promoRoot=promotionView&&promotionRoots().some(c=>c.slug===promotionCategory)?promotionCategory:null;
 for(const p of models){
  if(!departmentMatches(p))continue;
  if(promoRoot&&!matchesCategory(p,promoRoot))continue;
  if(selectedStyle&&!styleMatches(p,selectedStyle))continue;
  if(!matchesCategory(p,searchCategory||active))continue;
  const all=groupFor(p);
  if(!productMatchesSearch(p,all,search))continue;
  const matching=all.filter(v=>promotionView?hasPublicPromotion(v)&&variantMatchesFilters(v,color,size,'')&&(!max||promotionPrice(v)<=Number(max)):variantMatchesFilters(v,color,size,max));
  if(!matching.length)continue;
  const display=promotionView?matching.reduce((best,v)=>promotionPrice(v)<promotionPrice(best)?v:best):null;
  const low=display?display.price_brl:matching.reduce((n,v)=>Math.min(n,v.price_brl),Infinity);
  entries.push({...p,matching,low,sortPrice:display?promotionPrice(display):low,displaySku:display?.sku});
 }
 if(sort==='low')entries.sort((p,q)=>p.sortPrice-q.sortPrice);else if(sort==='high')entries.sort((p,q)=>q.sortPrice-p.sortPrice);else if(sort==='az')entries.sort((p,q)=>p.name.localeCompare(q.name,'pt-BR'));
 return entries;
}
function selectFeatured(items,roots,rootOf,rank){
 // Give each available product type one slot per round; never truncate the catalog.
 const groups=new Map(),selected=[];
 for(const p of new Map(items.map(p=>[p.slug,p])).values()){
  const key=rootOf(p)||'';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);
 }
 for(const group of groups.values())group.sort((a,b)=>rank(a)-rank(b));
 let previousDepartment=null;
 while(groups.size){
  const remaining=new Set(groups.keys());
  while(remaining.size){
   const candidates=[...remaining].map(key=>{const group=groups.get(key),alternate=previousDepartment?group.findIndex(p=>p.department&&p.department!==previousDepartment):-1;return {key,index:alternate<0?0:alternate,alternate:alternate>=0,group};});
   const preferred=candidates.some(c=>c.alternate)?candidates.filter(c=>c.alternate):candidates;
   preferred.sort((a,b)=>rank(a.group[a.index])-rank(b.group[b.index]));
   const {key,index,group}=preferred[0],p=group.splice(index,1)[0];selected.push(p);previousDepartment=p.department||null;
   remaining.delete(key);if(!group.length)groups.delete(key);
  }
 }
 return selected;
}
function isFeaturedView(){return !selectedStyle&&!department&&!pageParent&&!fullCatalog&&active==='Todos'&&['search','max-price','color','size'].every(id=>!document.getElementById(id).value.trim())&&document.getElementById('sort').value==='featured'}
let firstCatalogPaint=true,catalogPaintGeneration=0;
// Keep the complete ordering established before painting. Append only, never reshuffle initial cards.
function paintCatalogCards(grid,markup,cards){
 const generation=++catalogPaintGeneration;grid.dataset.renderedMarkup=markup;
 if(!firstCatalogPaint||cards.length<=8){grid.innerHTML=markup;if(cards.length)firstCatalogPaint=false;return;}
 firstCatalogPaint=false;grid.innerHTML=cards.slice(0,8).join('');let index=8;
 const append=()=>{if(generation!==catalogPaintGeneration)return;const next=cards.slice(index,index+12);grid.insertAdjacentHTML('beforeend',next.join(''));index+=next.length;if(index<cards.length)setTimeout(append,16)};
 setTimeout(append,16);
}
function render(){if(productPage){renderDiscovery();save();return;}const featured=isFeaturedView(),allItems=modelsSorted(),items=featured?selectFeatured(allItems.filter(m=>groupFor(m).some(available)),categoryTree.filter(c=>!c.parent_slug).map(c=>c.slug),m=>categoryKeys(m).leaf,featuredRank):allItems;
const grid=document.getElementById('grid');grid.classList.toggle('vellor-featured-grid',featured);grid.setAttribute('aria-label',featured?'Destaques VELLOR':'Todos os produtos encontrados');
document.getElementById('count').textContent=`${items.length} ${items.length===1?'modelo':'modelos'}`;renderDiscovery();renderPromotionCategories();if(!pageParent)document.querySelector('#colecao h1').textContent=promotionView?'Promoções':department==='masculino'?'Masculino':department==='feminino'?'Feminino':department==='unissex'?'Unissex':featured?'Destaques':'Produtos';document.getElementById('vellor-all-products').hidden=!featured;document.getElementById('size-filter').hidden=['relogios','acessorios'].includes(categoryTree.find(c=>c.slug===active)?.parent_slug||active);const priorityCount=matchMedia('(max-width:760px)').matches?2:4;const filtered=promotionView||['color','size','max-price'].some(id=>document.getElementById(id).value.trim());const cards=items.length?items.map((m,i)=>{const group=m.matching,priced=group,price=m.low,display=priced.find(v=>m.displaySku?v.sku===m.displaySku:v.price_brl===price)||m,cover=promotionView?(backFirstCard(display)||display):cardPhoto(m,display,filtered);return `<article class="card"><a class="photo-wrap" style="position:relative;display:block;color:inherit;text-decoration:none" href="/produto/${encodeURIComponent(m.slug)}/${encodeURIComponent(display.sku)}" data-product-slug="${htmlEsc(m.slug)}" data-product-sku="${htmlEsc(display.sku)}" aria-label="Ver detalhes de ${htmlEsc(m.name)}">${photo(cover,true,i<priorityCount)}</a><div class="card-meta"><span class="card-category">${htmlEsc(m.category)}</span><h3 class="card-name" data-product-slug="${htmlEsc(m.slug)}" data-product-sku="${htmlEsc(display.sku)}"><a href="/produto/${encodeURIComponent(m.slug)}/${encodeURIComponent(display.sku)}" style="color:inherit;text-decoration:none">${htmlEsc(m.name)}</a></h3>${group.length>1?`<div class="card-variants">${group.length} opções disponíveis</div>`:''}<div class="card-price">${!promotionView&&priced.length&&group.length>1?'A partir de ':''}${display.promotion_discount_cents>0?`<del class="campaign-original-price">${MONEY(display.regular_price_brl)}</del> `:''}${display.promotion_discount_cents>0?`<span class="campaign-sale-price">${MONEY(price)}</span>`:MONEY(price)}</div>${affiliatePriceLabel(price,display)}${campaignPixLabel(display)}${promotionView?promotionSavingsLabel(display):''}${display.shipping_at_checkout?'<span class="card-variants">Frete grátis</span>':''}<button type="button" class="card-action" data-product-slug="${htmlEsc(m.slug)}" data-product-sku="${htmlEsc(display.sku)}">Ver detalhes ⟶</button></div></article>`}):[];const markup=cards.length?cards.join(''):'<div class="empty"><strong>'+(catalogFailed?'Catálogo temporariamente indisponível':!catalogLoaded?'Carregando catálogo...':promotionView?'Nenhuma promoção disponível':'Nenhum produto encontrado')+'</strong>'+(catalogFailed?'Atualize a página para tentar novamente.':!catalogLoaded?'':promotionView?'Confira novamente em breve ou ajuste os filtros.':'Experimente outra categoria ou ajuste os filtros.')+'</div>';if(grid.dataset.renderedMarkup!==markup)paintCatalogCards(grid,markup,cards);save()}
let previousProductFocus=null,swipedProductPhoto=null;
function showProduct(slug,sku){const group=productsBySlug.get(slug)||[];selected=group.find(p=>p.sku===sku)||group.find(available)||group[0];if(!selected){te('product.selected','PRODUCT_MISSING','Produto indisponivel no catalogo.');return}tr('product.selected',{sku:selected.sku});selectedSize='';renderModal()}
function campaignPixLabel(p){return typeof p.pix_price_brl==='number'&&Number.isFinite(p.pix_price_brl)&&p.pix_price_brl<p.price_brl?'<span class="campaign-pix-price">'+MONEY(p.pix_price_brl)+' no Pix</span>':''}
function listingColors(group){return [...new Set(group.map(v=>v.variant))].map(color=>group.find(v=>v.variant===color&&v.sku===selected?.sku)||group.find(v=>v.variant===color));}
function listingSizes(group,p){return [...new Set(group.filter(v=>v.variant===p.variant).flatMap(sizesFor))];}
function changeListingSize(size){if(!selected)return;selectedSize=size;if(size){const target=groupFor(selected).find(v=>v.variant===selected.variant&&sizesFor(v).includes(size)&&available(v));if(!target){selectedSize='';document.getElementById('modal-size').value='';return;}if(target.sku!==selected.sku){selected=target;renderModal();document.getElementById('modal-size')?.focus({preventScroll:true});}}if(productPage)syncVariantUrl();window.VellorTrace?.event('product.size',{sku:selected.sku});}
// Editorial copy is separate from the supplier's original technical description.
const VELLOR_ART_DESCRIPTIONS=Object.freeze({
 "Amazônia Edition Black Caiman": "O Black Caiman celebra a imponência da fauna amazônica. Uma expressão de força e identidade brasileira na coleção Amazônia Edition.",
 "Amazônia Edition Anaconda": "Inspirada na anaconda, a estampa traduz a força da natureza amazônica em uma proposta de streetwear autoral.",
 "Amazônia Edition Macaw": "Uma homenagem à arara e à riqueza da fauna amazônica, pensada para quem leva a identidade brasileira no estilo.",
 "Amazônia Edition Jaguar": "A presença do jaguar inspira uma composição de atitude e força, dentro da coleção Amazônia Edition.",
 "Sakura Jaguar": "A proposta Sakura Jaguar aproxima a delicadeza da sakura da imponência do jaguar, em uma identidade que une contraste e personalidade.",
 "Sakura Teddy": "Sakura Teddy explora o encontro entre delicadeza e personalidade, com uma proposta autoral inspirada no universo da sakura.",
 "Mystic Kitsune": "Uma interpretação streetwear inspirada na kitsune, figura do folclore japonês associada ao mistério e à transformação.",
 "Purple & Blue Fuji": "Uma proposta inspirada no Monte Fuji e na atmosfera cromática do roxo e do azul, que aproxima referências japonesas do streetwear.",
 "Spider Lily Memory": "Inspirada na spider lily, a estampa evoca memória, transitoriedade e uma atmosfera contemplativa.",
 "Dark Hannya Geisha": "O encontro entre a gueixa e a máscara Hannya, sob uma lua vermelha, traduz o contraste entre beleza e intensidade. Uma composição de inspiração japonesa com identidade urbana.",
 "Jade Emperor": "O dragão em tons de jade e dourado inspira uma composição de poder, imponência e personalidade, em uma leitura streetwear de referências orientais.",
 "Green Dragon": "Uma proposta de inspiração oriental centrada no simbolismo do dragão verde, entre força e identidade urbana.",
 "Sunset Blossoms": "O Monte Fuji, as cerejeiras e o sol vermelho compõem uma paisagem de inspiração japonesa que aproxima serenidade e expressão urbana.",
 "Mortal": "Uma reflexão visual sobre a mortalidade e a intensidade da existência, com uma proposta de streetwear de personalidade marcante.",
 "Peônia": "Inspirada na peônia, a proposta explora a expressão floral como elemento de identidade e contraste no vestuário.",
 "Heart and Skulls": "A ideia de unir coração e caveiras sugere um contraste entre vida, afeto e mortalidade, em uma proposta de estética urbana.",
 "Calavera de Azúcar": "Inspirada no simbolismo das calaveras de azúcar, a proposta celebra o diálogo entre memória, vida e expressão cultural.",
 "Sacred Fight": "Sacred Fight evoca a ideia de luta interior, determinação e resistência, traduzidas em uma proposta de identidade streetwear.",
 "Last Rider": "Last Rider evoca liberdade, movimento e espírito independente, com uma identidade voltada à expressão urbana.",
 "Dark Samurai": "Inspirada no imaginário dos samurais, a proposta evoca disciplina, força e uma atmosfera sombria.",
 "Venus in Bloom": "Uma proposta que aproxima a ideia de Vênus do florescimento, evocando beleza, transformação e expressão pessoal.",
 "VL": "A edição VL valoriza a identidade da VELLOR, com uma proposta voltada à expressão da marca no vestuário cotidiano.",
 "Greek Gods": "Inspirada no universo da mitologia grega, a proposta evoca a força e o simbolismo das divindades clássicas.",
 "Ouroboros": "Inspirada no símbolo do ouroboros, a estampa evoca ciclos, renovação e continuidade.",
 "Chaos": "Chaos explora a ideia de ruptura e imprevisibilidade, em uma proposta streetwear que valoriza a expressão individual.",
 "Holy Sin": "Holy Sin explora o contraste conceitual entre o sagrado e a transgressão, com uma identidade provocativa.",
 "End of The World": "Uma proposta que evoca o imaginário do fim do mundo, entre transformação, resistência e intensidade.",
 "Eden": "Inspirada na ideia de Éden, a proposta evoca natureza, origem e o imaginário do paraíso.",
 "Graphite": "Graphite propõe uma identidade urbana a partir da ideia de grafite, com foco em expressão e personalidade.",
 "Melted Paint": "Melted Paint explora a ideia de tinta em transformação, uma referência à liberdade expressiva e ao universo da arte."
});
function vellorArtDescription(p){
 const match=String(p?.name||'').match(/^.+ VellorWear\s+-\s+(.+?)(?:\s+\((?:F|unisex)\))?$/i);
 if(!match)return '';
 const key=Object.keys(VELLOR_ART_DESCRIPTIONS).find(k=>k.toLocaleLowerCase('pt-BR')===match[1].trim().toLocaleLowerCase('pt-BR'));
 return key?VELLOR_ART_DESCRIPTIONS[key]:'';
}
function productArtSection(p){
 const copy=vellorArtDescription(p);
 return copy?`<section class="vll-description-section"><h3>Sobre a estampa</h3><p>${htmlEsc(copy)}</p></section>`:p.description?`<p class="minor-note" style="white-space:pre-wrap;overflow-wrap:anywhere">${htmlEsc(p.description)}</p>`:'';
}
function productTechnicalSection(p){
 if(!p.description||!vellorArtDescription(p))return '';
 const copy=htmlEsc(p.description);
 return `<section class="vll-description-section vll-technical-description"><h3>Características da peça</h3><p>${copy}</p></section>`;
}
function renderModal(){const status=document.getElementById('vellor-product-status');if(status)status.hidden=true;const p=selected,group=groupFor(p),colors=listingColors(group),sizes=listingSizes(group,p),watchUnique=(p.parent_slug||p.category_slug)==='relogios'&&!['pulseiras-para-relogios','estojos-e-organizadores'].includes(p.category_slug)&&sizes.length===1&&String(sizes[0]).toUpperCase()==='ÚNICO';if(watchUnique)selectedSize=sizes[0];const markup=`<div class="vellor-detail-media"><div class="detail-photo">${photo(p,false,true)}${productFlipButton(p)}</div>${productGallery(p)}</div><div class="detail-info"><div class="detail-heading-row"><p class="eyebrow">${htmlEsc(p.category)} · VELLOR</p>${productPage?'<a href="/" class="vellor-product-back">Voltar à vitrine</a>':'<button type="button" class="close-btn modal-close" data-vellor-action="product-close" aria-label="Fechar">×</button>'}</div>${productPage?`<h1>${htmlEsc(p.name)}</h1>`:`<h2>${htmlEsc(p.name)}</h2>`}<div class="price">${p.promotion_discount_cents>0?`<del class="campaign-original-price">${MONEY(p.regular_price_brl)}</del> `:""}${p.promotion_discount_cents>0?`<span class="campaign-sale-price">${MONEY(p.price_brl)}</span>`:MONEY(p.price_brl)}</div>${affiliatePriceLabel(p.price_brl,p)}${campaignPixLabel(p)}${p.shipping_at_checkout?'<p class="minor-note">Frete grátis</p>':''}${colors.length>1?`<label>Escolha a cor / modelo</label><div class="variants-list">${colors.map(g=>`<button class="variant-pill ${g.variant===p.variant?'active':''}" type="button" aria-pressed="${g.variant===p.variant}" data-variant-sku="${htmlEsc(g.sku)}">${htmlEsc(g.variant)}</button>`).join('')}</div>`:''}${watchUnique?'<p class="minor-note">Tamanho único</p>':sizes.length?`<label for="modal-size">Tamanho</label><select class="size-select" id="modal-size" data-vellor-change="size"><option value="">Selecione seu tamanho</option>${sizes.map(s=>`<option value="${htmlEsc(s)}" ${selectedSize===s?'selected':''}>${htmlEsc(s)}</option>`).join('')}</select>`:''}<div class="modal-actions"><button type="button" class="primary-btn" ${available(p)?'':'disabled'} data-vellor-action="add">Adicionar ao carrinho</button><button type="button" class="buy-now" ${available(p)?'':'disabled'} data-vellor-action="buy">Comprar agora</button></div>${productArtSection(p)}${productTechnicalSection(p)}${productDisclaimer(p)}<p class="minor-note">${p.shipping_at_checkout?'Previsão de entrega calculada ao informar o endereço.':'Envio em até 3 dias após a confirmação do pagamento. '+htmlEsc(supplierDeadline(p).label)+'.'}</p><p class="sku">SKU: ${htmlEsc(p.sku)}</p></div>`;if(productPage){patchProductDetail(markup);const back=document.querySelector('.vellor-product-back'),state=readStorefrontReturn();if(back&&state)back.href=state.route;if(metaViewedSku!==p.sku&&metaProduct('ViewContent',p))metaViewedSku=p.sku;return;}document.getElementById('detail').innerHTML=markup;if(metaViewedSku!==p.sku&&metaProduct('ViewContent',p))metaViewedSku=p.sku;const modal=document.getElementById('product-modal');if(!modal.open){previousProductFocus=document.activeElement;modal.showModal();document.body.classList.add('lock');modal.querySelector('.modal-close')?.focus({preventScroll:true})}else modal.querySelector('.variant-pill.active')?.focus({preventScroll:true})}
// Preserve the image/gallery DOM when only price, stock or size changed.
let detailMediaMarkup='',detailInfoMarkup='';
function patchProductDetail(markup){
 const detail=document.getElementById('detail'),template=document.createElement('template');
 template.innerHTML=markup;
 const [media,info]=template.content.children;
 const mediaMarkup=media.outerHTML,infoMarkup=info.outerHTML;
 if(detailMediaMarkup!==mediaMarkup){detail.querySelector('.vellor-detail-media')?.replaceWith(media);detailMediaMarkup=mediaMarkup;}
 if(detailInfoMarkup!==infoMarkup){
  const old=detail.querySelector('.detail-info'),focus=document.activeElement;
  const wasSize=focus?.id==='modal-size',wasVariant=focus?.matches?.('[data-variant-sku]')&&old?.contains(focus);
  old?.replaceWith(info);detailInfoMarkup=infoMarkup;
  if(wasSize)detail.querySelector('#modal-size')?.focus({preventScroll:true});
  else if(wasVariant)detail.querySelector('.variant-pill.active')?.focus({preventScroll:true});
 }
}
function syncVariantUrl(){
 if(!productPage||!selected)return;
 const url=new URL(location.href);url.pathname=productPath(selected.slug,selected.sku);
 if(selectedSize)url.searchParams.set('tamanho',selectedSize);else url.searchParams.delete('tamanho');
 if(url.href!==location.href)history.replaceState(history.state,'',url.pathname+url.search+url.hash);
 const canonical=document.querySelector('link[rel="canonical"]');if(canonical){const canonicalUrl=new URL(canonical.href);canonicalUrl.pathname=url.pathname;canonicalUrl.search=selectedSize?'?'+new URLSearchParams({tamanho:selectedSize}):'';canonicalUrl.hash='';canonical.href=canonicalUrl.href;}
 document.title=selected.name+' — '+[selected.variant,selectedSize].filter(Boolean).join(' · ')+' | VellorWear';
 const ld=document.querySelector('script[type="application/ld+json"]');
 if(ld){try{const schema=JSON.parse(ld.textContent);if(schema['@type']==='Product'){schema.name=selected.name;schema.sku=selected.sku;schema.color=selected.variant;schema.description=selected.description||selected.name;schema.image=[...new Set([selected.image_url,selected.back_image_url,...(Array.isArray(selected.original_gallery)?selected.original_gallery:[])].filter(Boolean))].map(src=>new URL(src,url.origin).href);if(selectedSize)schema.size=selectedSize;else delete schema.size;schema.offers={...schema.offers,url:canonical?.href||url.href,price:selected.price_brl.toFixed(2),availability:'https://schema.org/InStock'};ld.textContent=JSON.stringify(schema);}}catch{}}
}
function productDisclaimer(p){
 const notes=[];
 if(p.reference_photo){notes.push(p.photo_disclaimer||'Imagem meramente ilustrativa das cores. Confirme a quantidade indicada na descrição da oferta.');}
 if(p.reference){notes.push('Referência estética: '+p.reference+'. Este item não é anunciado como produto da marca citada.');}
 return notes.map(x=>`<p class="minor-note">${htmlEsc(x)}</p>`).join('');
}
function productGallery(p){
  const variants=p.shipping_at_checkout&&Array.isArray(p.original_gallery)&&p.original_gallery.length?[...new Set([p.image_url,p.back_image_url,...p.original_gallery].filter(Boolean))].map((url,i)=>({url,label:'Foto '+(i+1)})):p.back_image_url&&p.back_image_url!==p.image_url?[{url:p.image_url,label:'Frente'},{url:p.back_image_url,label:'Verso'}]:Array.isArray(galleryMap[p.slug])?galleryMap[p.slug]:[];
  if(!variants.length)return '';
  return `<div class="detail-gallery" aria-label="Fotos adicionais do produto">${variants.map(x=>`<button type="button" class="${x.url===p.image_url?'selected':''}" title="${htmlEsc(x.label)}" data-gallery-url="${htmlEsc(x.url)}" aria-pressed="${x.url===p.image_url}"><img loading="lazy" ${clothingPhotoAttrs(p,x.url,800)} alt="${htmlEsc(x.label)}"></button>`).join('')}</div>`;
}
function productFlipButton(p){return (p.parent_slug||p.category_slug)==='vestuario'&&p.back_image_url&&p.back_image_url!==p.image_url?'<button type="button" class="detail-flip" data-gallery-flip aria-label="Ver costas" title="Ver costas"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></button>':''}
function selectGalleryImage(el,url){const target=document.querySelector('#detail .detail-photo img');if(!target)return;const display=clothingDisplayUrl(selected,url,1200);if(display!==url)target.dataset.vellorOriginal=url;else delete target.dataset.vellorOriginal;target.src=display;target.parentNode.classList.add('is-loaded');document.querySelectorAll('.detail-gallery button').forEach(b=>{b.classList.toggle('selected',b===el);b.setAttribute('aria-pressed',String(b===el));});const flip=document.querySelector('#detail [data-gallery-flip]');if(flip){const back=url===selected.back_image_url;flip.dataset.back=back?'true':'false';const label=back?'Ver frente':'Ver costas';flip.setAttribute('aria-label',label);flip.title=label;}}
function flipDetailPhoto(button){if(!selected)return;const target=button.dataset.back==='true'?selected?.image_url:selected?.back_image_url;const thumb=Array.from(document.querySelectorAll('#detail .detail-gallery button')).find(b=>b.dataset.galleryUrl===target);if(thumb)selectGalleryImage(thumb,target);}
function changeVariant(sku){
 const p=bySku(sku);
 if(!available(p)){te('product.variant','VARIANT_NOT_FOUND','Variacao indisponivel',{sku});return;}
 if(productPage){
  if(p.slug!==selected?.slug||p.sku===selected.sku)return;
  const sameSize=selectedSize&&sizesFor(p).includes(selectedSize);
  const target=sameSize?p:groupFor(p).find(v=>v.variant===p.variant&&sizesFor(v).includes(selectedSize)&&available(v))||p;
  selected=target;
  selectedSize=sizesFor(target).includes(selectedSize)?selectedSize:(sizesFor(target).length===1?sizesFor(target)[0]:'');
  syncVariantUrl();tr('product.variant',{sku:target.sku});renderModal();return;
 }
 selected=p;selectedSize='';tr('product.variant',{sku:p.sku});renderModal();
}
function closeProduct(){if(productPage)return;const modal=document.getElementById('product-modal');if(modal.open)modal.close()}
document.getElementById('product-modal').addEventListener('close',()=>{document.body.classList.remove('lock');if(previousProductFocus?.isConnected&&previousProductFocus.getClientRects().length)previousProductFocus.focus({preventScroll:true});previousProductFocus=null;if(/^\/produto\/[^/]+\/[^/]+\/?$/.test(location.pathname))history.replaceState(history.state,'','/'+location.hash)});
function addProduct(buy){const p=selected;if(!available(p)){te('cart.blocked','PRODUCT_NOT_AVAILABLE','Produto indisponivel.');return}const sizes=sizesFor(p).length>0;if(sizes&&(!selectedSize||!sizesFor(p).includes(selectedSize))){te('cart.blocked','SIZE_REQUIRED','Selecione um tamanho antes de adicionar ao carrinho.',{sku:p.sku});alert('Selecione um tamanho para continuar.');document.getElementById('modal-size')?.focus({preventScroll:true});return}if(buy){try{sessionStorage.setItem('vellor-direct-buy',JSON.stringify([{sku:p.sku,size:selectedSize,qty:1}]))}catch{alert('Não foi possível iniciar a compra. Tente novamente.');return}closeProduct();goDirectCheckout();return}const existed=cart.find(x=>x.sku===p.sku&&x.size===selectedSize);const added=!existed||existed.qty<10;if(existed){existed.qty=Math.min(existed.qty+1,10)}else cart.push({sku:p.sku,size:selectedSize,qty:1});save();if(added)metaProduct('AddToCart',p);ts('cart.added',{sku:p.sku,quantity:existed?existed.qty:1});closeProduct();openCart()}

// Supplier-owned delivery terms. Backend app uses preparation_days,
// delivery_days_min, delivery_days_max; never substitute old catalog estimates.
// The standalone HTML accepts live supplier data by SKU from a future backend adapter.
function supplierTerms(p){
  const live=(window.VELLOR_SUPPLIER_DELIVERY_DATA||{})[p.sku];
  if(live && typeof live==='object')return live;
  return p;
}
function supplierDeadline(p){
  const x=supplierTerms(p);
  const min=Number(x.delivery_days_min),max=Number(x.delivery_days_max);
  const exists=v=>v!==undefined && v!==null && String(v).trim()!=='';
  if(exists(x.delivery_days_min)&&exists(x.delivery_days_max)&&Number.isInteger(min)&&Number.isInteger(max)&&min>=1&&max>=min){
    const prep=exists(x.preparation_days)?Number(x.preparation_days):0;
    const prepDays=Number.isInteger(prep)&&prep>=0?prep:0;
    const from=prepDays+min,to=prepDays+max;
    return {pending:false,label:VellorDeliveryDate(from,to)};
  }
  // The API may already provide the complete [min,max] including preparation.
  if(Array.isArray(x.delivery_days)&&x.delivery_days.length>=2){
    const [a,b]=x.delivery_days.map(Number);
    if(Number.isInteger(a)&&Number.isInteger(b)&&a>=1&&b>=a){
      return {pending:false,label:VellorDeliveryDate(a,b)};
    }
  }
  return {pending:true,label:'Prazo em atualização'};
}
function deliveryIcon(){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h11v11H3zM14 10h4l3 3v4h-7M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>'}
function renderCart(){
 if(!catalogVerified||!catalogLoaded){document.getElementById('cart-list').textContent=catalogFailed?'Catálogo temporariamente indisponível. Atualize a página para recuperar seu carrinho.':'Carregando produtos do carrinho...';document.getElementById('finish-btn').disabled=true;return;}
  cart=cart.filter(i=>i&&typeof i.sku==='string'&&Number.isInteger(i.qty)&&i.qty>0&&i.qty<=10);
  const unavailable=cart.some(i=>!bySku(i.sku));
  let q=0,total=0;
  document.getElementById('cart-list').innerHTML=cart.length?cart.map((c,i)=>{
    const p=bySku(c.sku);if(!p){q+=c.qty;return `<article class="cart-row"><div class="cart-row-product"><div><h3 class="cart-row-name">Produto temporariamente indisponível</h3><p class="cart-row-var">SKU: ${htmlEsc(c.sku)} · ${c.qty} un.</p></div></div><button type="button" class="cart-remove" data-vellor-action="remove" data-vellor-index="${i}">Remover</button></article>`;}const unit=Number(p.price_brl)||0,lineTotal=unit*c.qty,dl=supplierDeadline(p);
    total+=lineTotal;q+=c.qty;
    const other=c.size?' · Tamanho: '+htmlEsc(c.size):'';
    return `<article class="cart-row" data-sku="${htmlEsc(p.sku)}">
      <div class="cart-row-product">
        <div class="cart-row-image"><img src="${htmlEsc(p.image_url)}" alt="${htmlEsc(p.name)}" data-vellor-photo="cart" loading="lazy"></div>
        <div><h3 class="cart-row-name">${htmlEsc(p.name)}</h3><p class="cart-row-var">${htmlEsc(p.variant)}${other}<br>SKU: ${htmlEsc(p.sku)}</p>
        <p class="cart-row-delivery ${dl.pending?'pending':''}">${deliveryIcon()}<span><strong>${htmlEsc(dl.label)}</strong></span></p></div>
      </div>
      <div class="cart-row-price"><span class="cart-mobile-label">Valor unitário</span>${MONEY(unit)}${affiliatePriceLabel(unit,p)}</div>
      <div class="cart-quantity-block"><span class="cart-mobile-label">Quantidade</span><div class="cart-qty"><button type="button" aria-label="Diminuir quantidade de ${htmlEsc(p.name)}" data-vellor-action="decrease" data-vellor-index="${i}">−</button><span>${c.qty}</span><button type="button" aria-label="Aumentar quantidade de ${htmlEsc(p.name)}" data-vellor-action="increase" data-vellor-index="${i}">+</button></div><button type="button" class="cart-remove" data-vellor-action="remove" data-vellor-index="${i}">Remover</button></div>
      <div class="cart-row-total"><span class="cart-mobile-label">Valor total</span>${MONEY(lineTotal)}</div>
    </article>`;
  }).join(''):`<div class="cart-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16l-1 12H5L4 8ZM8 8V6a4 4 0 0 1 8 0v2"/></svg><h2>Seu carrinho está vazio</h2><p>Explore a coleção VELLOR e selecione seus produtos.</p><button type="button" data-vellor-action="cart-close">Ver produtos</button></div>`;
  const noun=q===1?'produto':'produtos';
  document.getElementById('cart-heading-count').textContent=cart.length?`${q} ${noun} ${q===1?'selecionado':'selecionados'}`:'Confira os produtos selecionados.';
  document.getElementById('cart-quantity').textContent=String(q);
  document.getElementById('cart-subtotal').textContent=MONEY(total);
  document.getElementById('cart-total').textContent=MONEY(total);
  document.getElementById('finish-btn').disabled=!cart.length||unavailable;
  save();
  if(unavailable){++quoteSerial;document.getElementById('discount-line').hidden=true;document.getElementById('cart-total').textContent='A confirmar';document.getElementById('coupon-feedback').textContent='Remova os itens indisponíveis ou volte quando estiverem disponíveis.';}else checkQuote();
}
function removeCartItem(n){if(!cart[n])return;const sku=cart[n].sku;cart.splice(n,1);save();tr('cart.removed',{sku});renderCart()}
function quantity(n,d){if(!cart[n])return;const sku=cart[n].sku,added=d>0&&cart[n].qty<10;cart[n].qty+=d;if(cart[n].qty<=0)cart.splice(n,1);else cart[n].qty=Math.min(cart[n].qty,10);tr('cart.quantity',{sku,quantity:cart.find(x=>x.sku===sku)?.qty||0});save();if(added)metaProduct('AddToCart',bySku(sku));renderCart()}
let previousCartRoute=null;
function syncCartRoute(){
  const isCart=location.hash==='#carrinho',enteringCart=isCart&&previousCartRoute!==true;
  previousCartRoute=isCart;
  document.getElementById('cart-page').hidden=!isCart;
  renderDiscovery();
  document.body.classList.remove('lock');
  if(isCart)renderCart();
  if(location.hash==='#busca')document.getElementById('search').focus();
  else if(enteringCart)scrollTo({top:0,behavior:'instant'});
}
function openCart(){
  tr('cart.opened',{item_count:cart.length});if(productPage){location.assign('/#carrinho');return;}closeProduct();
  if(location.hash==='#carrinho')syncCartRoute();
  else location.hash='carrinho';
}
function closeCart(){
  if(location.hash==='#carrinho')location.hash='colecao';
  else syncCartRoute();
}

async function goCheckout(){
 if(!catalogVerified||!catalogLoaded||catalogFailed||cart.some(i=>!bySku(i.sku))){te('cart.blocked','PRODUCT_NOT_AVAILABLE','Há itens indisponíveis.');return}if(!cart.length){te('cart.blocked','EMPTY_CART','Carrinho vazio.');return}tr('checkout.opened',{item_count:cart.length});
 save();
 const button=document.getElementById('finish-btn');
 if(button){button.disabled=true;button.setAttribute('aria-busy','true');}
 try{
  const response=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});
  if(!response.ok){te('checkout.auth','AUTH_HTTP_ERROR','Falha ao verificar sessao.',{status:response.status});throw new Error('Não foi possível verificar a sessão.');}
  const session=await response.json();
  if(!session.user){tr('checkout.auth',{status:'login_required'});window.location.assign('/conta?next=%2Ffinalizar');return;}ts('checkout.auth',{status:'authenticated'});
  window.location.assign('/finalizar');
 }catch(e){
  te('checkout.auth','AUTH_CHECK_FAILED',e.message);
  // Se a sessão não puder ser verificada, mostrar primeiro login/cadastro.
  window.location.assign('/conta?next=%2Ffinalizar');
 }finally{
  if(button){button.disabled=false;button.removeAttribute('aria-busy');}
 }
}
function goDirectCheckout(){tr('checkout.opened',{item_count:1});window.location.assign('/finalizar?buy=1');}
function applyCoupon(){if(affiliateApproved)return;coupon=String(document.getElementById('cart-coupon').value||'').trim().toUpperCase().slice(0,70);try{sessionStorage.setItem('pg-goston-cupom',coupon)}catch{}checkQuote()}
function cartQuoteDisplay(q){
 const freightPending=q.total_cents===null;
 return {total_cents:freightPending?q.subtotal_cents-q.discount_cents:q.total_cents,freightPending};
}
function checkQuote(){
 syncAffiliateCoupon();
 const feedback=document.getElementById('coupon-feedback');
 if(!feedback)return;
 const code=document.getElementById('cart-coupon');
 if(document.activeElement!==code)code.value=coupon;
 const discount=document.getElementById('discount-line');
 if(!cart.length||cart.some(i=>!bySku(i.sku))){++quoteSerial;discount.hidden=true;feedback.textContent=cart.length?'Há itens indisponíveis no carrinho.':'';return}
 const seq=++quoteSerial;
 discount.hidden=true;
 const provisional=cart.reduce((sum,i)=>sum+Math.round(bySku(i.sku).price_brl*100)*i.qty,0);
 const eligibleSubtotal=cart.reduce((sum,i)=>{const p=bySku(i.sku);return sum+(p.affiliate_original===true?Math.round(p.price_brl*100)*i.qty:0)},0);
 document.getElementById('cart-total').textContent=MONEY(affiliateApproved?(provisional-Math.floor(eligibleSubtotal/10))/100:provisional/100);
 feedback.textContent='Confirmando os valores...';
 tr('cart.quote.started',{item_count:cart.length});
 fetch('/api/checkout/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:cart,coupon,trace_id:tid()})})
 .then(async r=>{const x=await r.json();if(!r.ok){te('cart.quote.failed',x.code||'QUOTE_HTTP_ERROR',x.error||'Falha ao validar carrinho.',{status:r.status});throw Error(x.error||'Não foi possível validar o carrinho')}return x.quote})
 .then(q=>{if(seq!==quoteSerial||location.hash!=='#carrinho')return;ts('cart.quote.success',{amount_cents:q.total_cents});
  const price=n=>MONEY(Number(n||0)/100);
  document.getElementById('cart-subtotal').textContent=price(q.subtotal_cents);
  const displayed=cartQuoteDisplay(q);
  document.getElementById('cart-total').textContent=price(displayed.total_cents);
  document.getElementById('cart-discount').textContent='− '+price(q.discount_cents);
  discount.hidden=!q.discount_cents;
  feedback.textContent=(q.coupon?'Cupom '+q.coupon.code+(q.coupon.card_only?' aplicado no cartão.':' aplicado.'):coupon&&q.discount_cents?'Cupom não aplicado; desconto por quantidade mais vantajoso.':'Valores confirmados pelo servidor.')+(displayed.freightPending?' Frete calculado ao informar o endereço.':'');
 }).catch(e=>{if(seq!==quoteSerial||location.hash!=='#carrinho')return;te('cart.quote.failed','QUOTE_UNAVAILABLE',e.message);discount.hidden=true;
  feedback.textContent=coupon?e.message:'Valores finais confirmados na próxima etapa.';
 });
}
function hydrateProducts(incoming,verified=true){
 if(!Array.isArray(incoming))return;
 // The real database is authoritative; an empty catalog is a valid state.
 catalogLoaded=true;catalogFailed=false;catalogVerified=verified;
 PRODUCTS=incoming.map(p=>({...p,image_url:p.image_url||p.image_data||null,
  sizes:Array.isArray(p.sizes)?p.sizes:(p.sizes||''),
  delivery_days:p.delivery_days||null})).filter(available);
 indexCatalog(PRODUCTS);
 save();render();
 if(location.hash==='#carrinho')renderCart();
}


// Keep the existing storefront actions compatible with an enforced CSP.
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-vellor-action]');if(!el||el.disabled)return;
 const n=Number(el.dataset.vellorIndex), valid=Number.isSafeInteger(n)&&n>=0;
 switch(el.dataset.vellorAction){
 case 'search':focusSearch();break;
 case 'cart-open':openCart();break;
 case 'cart-close':closeCart();break;
 case 'filters':toggleFilters();break;
 case 'reset':resetFilters();break;
 case 'coupon':applyCoupon();break;
 case 'checkout':goCheckout();break;
 case 'menu':document.getElementById('vellor-departments').scrollIntoView({behavior:'smooth'});document.querySelector('#vellor-departments a[data-department="'+(department||'masculino')+'"]')?.focus({preventScroll:true});break;
 case 'support':document.getElementById('vellor-support-toggle')?.click();break;
 case 'backdrop':if(e.target===el)closeProduct();break;
 case 'product-close':closeProduct();break;
 case 'add':addProduct(false);break;
 case 'buy':addProduct(true);break;
 case 'remove':if(valid)removeCartItem(n);break;
 case 'increase':if(valid)quantity(n,1);break;
 case 'decrease':if(valid)quantity(n,-1);break;
 }
});
document.addEventListener('change',e=>{const action=e.target.dataset.vellorChange;if(action==='render')render();else if(action==='size')changeListingSize(e.target.value);});
document.addEventListener('load',e=>{if(e.target.dataset?.vellorPhoto==='product'){if(e.target.classList.contains('vellor-back-photo'))e.target.classList.add('back-loaded');else e.target.parentNode.classList.add('is-loaded');}},true);
document.addEventListener('error',e=>{const img=e.target;if(img.dataset?.vellorOriginal){const original=img.dataset.vellorOriginal;delete img.dataset.vellorOriginal;img.src=original;return}if(img.dataset?.vellorPhoto)img.remove();},true);

let searchTimer,metaSearchTimer,metaLastSearch='';document.getElementById('search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(render,250);clearTimeout(metaSearchTimer);metaSearchTimer=setTimeout(()=>{try{const q=document.getElementById('search').value.trim();if(!q){metaLastSearch='';return}if(q.length>=2&&q.length<=80&&q!==metaLastSearch&&window.VellorMeta?.track('Search',{content_type:'product'}))metaLastSearch=q}catch{}},500)});
document.getElementById('grid').addEventListener('pointerover',event=>{if(event.pointerType==='mouse'||event.pointerType==='pen')requestCardReverse(event.target.closest('.card .photo'));},{passive:true});
document.getElementById('grid').addEventListener('focusin',event=>requestCardReverse(event.target.closest('.photo-wrap')?.querySelector('.photo')));
document.getElementById('grid').addEventListener('click',event=>{const trigger=event.target.closest('[data-product-slug]');if(trigger){if(trigger.classList.contains('photo-wrap')&&swipedProductPhoto?.link===trigger&&performance.now()-swipedProductPhoto.at<500&&event.detail!==0){event.preventDefault();swipedProductPhoto=null;return}if(event.target.closest('a[href]')){if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault()}rememberStorefront();location.assign(productPath(trigger.dataset.productSlug,trigger.dataset.productSku))}});
 document.getElementById('detail').addEventListener('click',event=>{const back=event.target.closest('.vellor-product-back');if(back&&productPage){const d=readStorefrontReturn();if(d){try{sessionStorage.setItem(storefrontReturnKey+'-restore','1')}catch{}back.href=d.route;const ref=safeStorefrontPath(document.referrer);if(ref===d.route&&history.length>1&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0){event.preventDefault();history.back();}}return;}const variant=event.target.closest('[data-variant-sku]');if(variant){changeVariant(variant.dataset.variantSku);return}const flip=event.target.closest('[data-gallery-flip]');if(flip){flipDetailPhoto(flip);return}const image=event.target.closest('[data-gallery-url]');if(image&&selected)selectGalleryImage(image,image.dataset.galleryUrl)});
document.getElementById('product-modal').addEventListener('cancel',()=>{document.body.classList.remove('lock')});
window.addEventListener('hashchange',syncCartRoute);
try{coupon=sessionStorage.getItem('pg-goston-cupom')||''}catch{}
// Reuse only public catalog fields in this tab; never persist customer/session data.
const catalogSessionKey='vellor-public-catalog-v4',storefrontReturnKey='vellor-storefront-return-v3',sessionMaxAge=30*60*1000;
let catalogSessionSaved=false;
const listingFields=['sku','name','slug','department','fashion_styles','category','category_slug','parent_slug','parent_category','variant','price_brl','pix_price_brl','regular_price_brl','promotion_discount_cents','quantity_promotion','quantity_promotion_label','sizes','shipping_at_checkout','preparation_days','delivery_days_min','delivery_days_max','delivery_days','image_url','model_cover_url','showcase_image_url','showcase_kind','back_image_url','shipping','affiliate_original','stock_unavailable'];
function packSessionCatalog(rows){
 const columns=listingFields.map(k=>{const values=[],indexes=[],map=new Map();for(const p of rows){const v=p[k]??null,key=JSON.stringify(v);if(!map.has(key)){map.set(key,values.length);values.push(v);}indexes.push(map.get(key));}return {values,indexes};});
 return {format:'vellor-catalog-columns-v1',count:rows.length,fields:listingFields,columns};
}
function saveCatalogSession(){
 if(productPage||!catalogVerified||!categoryTreeReady)return;
 try{const raw=JSON.stringify({at:Date.now(),packed:packSessionCatalog(PRODUCTS),categories:categoryTree,ranks:[...featuredRanks]});if(raw.length<=3500000){sessionStorage.setItem(catalogSessionKey,raw);catalogSessionSaved=true;}}catch{}
}
function readCatalogSession(){
 try{const raw=sessionStorage.getItem(catalogSessionKey);if(!raw||raw.length>3500000)return null;const d=JSON.parse(raw);if(!Number.isFinite(d.at)||Date.now()-d.at>sessionMaxAge||d.at>Date.now()||!Array.isArray(d.categories)||!Array.isArray(d.ranks))return null;const rows=decodeCatalogPage(d.packed).products;if(rows.some(p=>!p||typeof p.sku!=='string'||typeof p.slug!=='string'||!available(p)))return null;return {...d,rows};}catch{return null;}
}
function safeStorefrontPath(value){
 try{const url=new URL(value,location.origin);if(url.origin!==location.origin||!/^\/(?:[a-z0-9-]+)?\/?$/.test(url.pathname)||['/conta','/admin','/finalizar','/fornecedor'].includes(url.pathname)||url.hash==='#carrinho')return null;return url.pathname+url.search;}catch{return null;}
}
function rememberStorefront(){
 if(productPage||location.hash==='#carrinho')return;
 try{const route=safeStorefrontPath(location.pathname+location.search);if(!route)return;const filters=Object.fromEntries(['search','max-price','color','size','sort'].map(id=>[id,document.getElementById(id).value]));sessionStorage.setItem(storefrontReturnKey,JSON.stringify({route,filters,y:scrollY,active,at:Date.now()}));}catch{}
}
function readStorefrontReturn(){
 try{const d=JSON.parse(sessionStorage.getItem(storefrontReturnKey)||'null');if(d&&Number.isFinite(d.at)&&Date.now()-d.at<sessionMaxAge&&safeStorefrontPath(d.route)===d.route)return d;}catch{}return null;
}
function restoreStorefrontState(){
 const d=readStorefrontReturn();let returning=performance.getEntriesByType('navigation')[0]?.type==='back_forward';try{const key=storefrontReturnKey+'-restore';returning=returning||sessionStorage.getItem(key)==='1';sessionStorage.removeItem(key);}catch{}
 if(!returning||!d||d.route!==location.pathname+location.search||location.hash==='#carrinho'||location.hash==='#busca')return 0;
 for(const id of ['search','max-price','color','size','sort']){const el=document.getElementById(id);if(el&&typeof d.filters?.[id]==='string')el.value=d.filters[id];}
 if(d.active==='Todos'||categoryTree.some(c=>c.slug===d.active))active=d.active;
 return Number.isFinite(d.y)?Math.max(0,d.y):0;
}
function restoreCatalogScroll(y){
 if(y<=0)return;
 let frames=0,cancelled=false;const cancel=()=>{cancelled=true;};
 window.addEventListener('pointerdown',cancel,{once:true,passive:true});window.addEventListener('wheel',cancel,{once:true,passive:true});window.addEventListener('touchstart',cancel,{once:true,passive:true});
 function step(){if(!cancelled){if(document.documentElement.scrollHeight-window.innerHeight>=y||++frames>=90)scrollTo({top:y,behavior:'instant'});else{requestAnimationFrame(step);return;}}window.removeEventListener('pointerdown',cancel);window.removeEventListener('wheel',cancel);window.removeEventListener('touchstart',cancel);}
 requestAnimationFrame(step);
}
function restoreCachedCatalog(){
 const d=readCatalogSession();if(!d)return false;
 categoryTree=d.categories;categoryTreeReady=true;resolveCategoryRoute();active=pageLeaf||pageParent||'Todos';
 for(const pair of d.ranks)if(Array.isArray(pair)&&typeof pair[0]==='string'&&Number.isFinite(pair[1]))featuredRanks.set(pair[0],pair[1]);
 const y=restoreStorefrontState();hydrateProducts(d.rows,false);restoreCatalogScroll(y);return true;
}

bindDepartmentTheme();
const restoredCatalog=!productPage&&restoreCachedCatalog();
if(!restoredCatalog)render();syncCartRoute();
if(productPage){const state=readStorefrontReturn();if(state){const back=document.querySelector('.vellor-product-back');if(back)back.href=state.route;}}

const landingProduct=location.pathname.match(/^\/produto\/([^/]+)\/([^/]+)\/?$/);
if(productPage&&landingProduct){try{const initialGroup=JSON.parse(document.getElementById('catalog').textContent);hydrateProducts(initialGroup);const p=bySku(decodeURIComponent(landingProduct[2]));if(p&&p.slug===decodeURIComponent(landingProduct[1])){selected=p;const sizes=sizesFor(p),size=new URLSearchParams(location.search).get('tamanho')||(sizes.length===1?sizes[0]:'');selectedSize=sizes.includes(size)?size:'';renderModal();}}catch{}}

function decodeCatalogPage(page){
 if(Array.isArray(page.products))return page;
 if(page.format!=='vellor-catalog-columns-v1'||!Number.isSafeInteger(page.count)||page.count<0||!Array.isArray(page.fields)||!Array.isArray(page.columns)||page.fields.length!==page.columns.length||new Set(page.fields).size!==page.fields.length||page.fields.some(k=>typeof k!=='string'||['__proto__','constructor','prototype'].includes(k)))throw Error('Resposta de catálogo inválida');
 if(page.count&&(!page.fields.includes('sku')||!page.fields.includes('slug')))throw Error('Resposta de catálogo inválida');
 for(const c of page.columns)if(!Array.isArray(c.values)||!Array.isArray(c.indexes)||c.indexes.length!==page.count||c.indexes.some(i=>!Number.isSafeInteger(i)||i<0||i>=c.values.length))throw Error('Resposta de catálogo inválida');
 return {...page,products:Array.from({length:page.count},(_,i)=>Object.fromEntries(page.fields.map((key,j)=>[key,page.columns[j].values[page.columns[j].indexes[i]]])))};
}
async function fetchInitialCatalogResource(url,initial=false){
 const pending=initial?window.__vellorInitialRequests?.[url]:null;
 if(pending){delete window.__vellorInitialRequests[url];const response=await pending;if(response?.ok)return response;}
 return fetch(url,{cache:'no-store'});
}
async function fetchCatalogPages(initial=false,slug=null){
 const products=[],seen=new Set();let cursor=null;
 do{
  const params=new URLSearchParams({limit:productPage?'60':'240',format:'compact'});if(!productPage)params.set('view','listing');if(slug)params.set('slug',slug);if(cursor)params.set('cursor',cursor);
  const r=await fetchInitialCatalogResource('/api/catalog?'+params,initial&&!cursor);if(!r.ok)throw Error('Catálogo indisponível');
  const page=decodeCatalogPage(await r.json());
  products.push(...page.products);
  cursor=page.next_cursor||null;
  if(cursor){if(typeof cursor!=='string'||seen.has(cursor))throw Error('Paginação inválida');seen.add(cursor)}
 }while(cursor);
 return {products};
}
let catalogRequest=null,catalogRefreshQueued=false;
function refreshCatalog(initial=false){
 if(catalogRequest){catalogRefreshQueued=true;return catalogRequest;}
 catalogRequest=(async()=>{
  try{
   const wantFull=!productPage||productMenuLoaded||!!menuDepartment;
   const slug=productPage&&!wantFull?decodeURIComponent(location.pathname.split('/')[2]):null;
   const [data,cats]=await Promise.all([fetchCatalogPages(initial,slug),(initial||productPage&&wantFull&&!categoryTreeReady)?fetchInitialCatalogResource('/api/catalog/categories',true).then(r=>r.ok?r.json():null).catch(()=>null):null]);
   if(productPage&&wantFull)productMenuLoaded=true;
   if(cats?.hierarchy_ready&&Array.isArray(cats.categories)){categoryTree=cats.categories;categoryTreeReady=true;resolveCategoryRoute();if(!catalogLoaded)active=pageLeaf||pageParent||'Todos';}
   const previous=selected;hydrateProducts(data.products);if(!productPage){catalogSessionSaved=false;const persist=()=>saveCatalogSession();if('requestIdleCallback' in window)requestIdleCallback(persist,{timeout:1500});else setTimeout(persist,0);}if(productPage){const updated=bySku(previous?.sku||decodeURIComponent(location.pathname.split('/')[3]));if(updated){selected=updated;if(!sizesFor(updated).includes(selectedSize))selectedSize='';syncVariantUrl();renderModal();}else{selected=null;const status=document.getElementById('vellor-product-status');status.hidden=false;status.textContent='Produto temporariamente indisponível.';document.querySelectorAll('#detail .modal-actions button,#detail [data-variant-sku],#detail #modal-size').forEach(b=>b.disabled=true);}return;}if(initial){ts('catalog.loaded',{item_count:data.products.length});const params=new URLSearchParams(location.search),landing=location.pathname.match(/^\/produto\/([^/]+)\/([^/]+)\/?$/),slug=landing?decodeURIComponent(landing[1]):params.get('produto'),sku=landing?decodeURIComponent(landing[2]):params.get('sku');if(slug&&productsBySlug.get(slug)?.some(p=>p.sku===sku)){if(!landing){location.replace(productPath(slug,sku));return;}showProduct(slug,sku);if(landing){const sizes=sizesFor(selected),size=params.get('tamanho')||(sizes.length===1?sizes[0]:'');if(sizes.includes(size)){selectedSize=size;renderModal();}}}}
  }catch(e){if(!catalogVerified){catalogFailed=true;if(location.hash==='#carrinho')renderCart();}if(!catalogLoaded){catalogFailed=true;if(productPage){const status=document.getElementById('vellor-product-status');if(status){status.hidden=false;status.textContent='Não foi possível atualizar a disponibilidade. Recarregue a página para comprar.';}}render();if(location.hash==='#carrinho')renderCart();te('catalog.failed','CATALOG_LOAD_FAILED',e.message);}}
 })().finally(()=>{catalogRequest=null;if(catalogRefreshQueued){catalogRefreshQueued=false;refreshCatalog(false)}});
 return catalogRequest;
}
window.__vellorCatalogStarted=true;
if(!productPage||!selected){if(restoredCatalog)requestAnimationFrame(()=>setTimeout(()=>refreshCatalog(true),0));else refreshCatalog(true);}
refreshAffiliateSession();
window.addEventListener('pageshow',e=>{if(e.persisted){try{const stored=JSON.parse(localStorage.getItem('goston-cart-preview')||'[]');if(Array.isArray(stored))cart=stored;}catch{}catalogVerified=false;affiliateApproved=false;syncAffiliateCoupon();if(catalogLoaded){render();if(selected&&productDetailVisible())renderModal();if(location.hash==='#carrinho')renderCart();}refreshAffiliateSession();refreshCatalog(false);}});
window.addEventListener('vellor:campaignchange',()=>refreshCatalog(false));
window.addEventListener('pagehide',()=>{if(!productPage){rememberStorefront();if(!catalogSessionSaved)saveCatalogSession();}});

 // On touch devices, horizontal gestures switch the two images; vertical scrolling is unaffected.
 let photoTouch=null;
 const viewportZoomed=()=> (window.visualViewport?.scale||1)>1.01;
 const syncProductZoom=()=>document.documentElement.classList.toggle('vellor-product-zoom',productDetailVisible()&&viewportZoomed());
 window.visualViewport?.addEventListener('resize',syncProductZoom,{passive:true});
 document.getElementById('product-modal').addEventListener('close',syncProductZoom);
 new MutationObserver(syncProductZoom).observe(document.getElementById('product-modal'),{attributes:true,attributeFilter:['open']});
 document.addEventListener('touchstart',e=>{const el=e.target.closest('.card .photo, #detail .detail-photo .photo');if(el&&e.touches.length===1&&!viewportZoomed()){swipedProductPhoto=null;const t=e.touches[0];photoTouch={el,x:t.clientX,y:t.clientY}}else photoTouch=null;},{passive:true});
 document.addEventListener('touchcancel',()=>{photoTouch=null;},{passive:true});
 document.addEventListener('touchend',e=>{const start=photoTouch;photoTouch=null;const t=e.changedTouches[0];if(!start||!t||!start.el.isConnected||viewportZoomed())return;const dx=t.clientX-start.x,dy=t.clientY-start.y;if(Math.abs(dx)<35||Math.abs(dx)<Math.abs(dy)*1.5)return;if(start.el.closest('.card')){swipedProductPhoto={link:start.el.closest('.photo-wrap'),at:performance.now()};if(start.el.querySelector('.vellor-back-photo')){if(dx<0)requestCardReverse(start.el);start.el.classList.toggle('show-back',dx<0);}}else{const buttons=document.querySelectorAll('#detail .detail-gallery button');if(buttons.length===2){const b=buttons[dx<0?1:0];selectGalleryImage(b,b.dataset.galleryUrl);}}},{passive:true});
