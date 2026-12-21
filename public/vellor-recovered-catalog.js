/* VellorWear public catalog continuity. This is a read-only catalog, never a checkout source. */
(function(){
 'use strict';
 const SNAPSHOT='/vellor-recovery-snapshot.json';
 let products=[],active=false;
 const $=id=>document.getElementById(id);
 const escapeHtml=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const normal=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const roots=['vestuario','relogios','calcados'];
 const rootLabels={vestuario:'Vestuário',relogios:'Relógios',calcados:'Calçados'};
 const categoryLabels={camisetas:'Camisetas',camisas:'Camisas','casacos-e-jaquetas':'Casacos e jaquetas',calcas:'Calças','bermudas-e-shorts':'Bermudas e shorts','ternos-e-alfaiataria':'Ternos e alfaiataria','relogios-classicos':'Relógios clássicos','relogios-digitais':'Relógios digitais','tenis-casuais':'Tênis casuais','tenis-esportivos':'Tênis esportivos'};
 const styleNames={streetwear:'Streetwear',casual:'Casual',social:'Social',esportivo:'Esportivo',classico:'Clássico'};
 const photoPlaceholder='<div class="photo-placeholder"><svg viewBox="0 0 50 50" aria-hidden="true"><path d="M25 4 44 25 25 46 6 25 25 4ZM17 25h16M25 17v16"/></svg><span>Imagem em revisão</span></div>';
 const allowedImage=url=>typeof url==='string'&&/^https:\/\/cdn\.youdraw\.com\.br\/mockups\/[a-z0-9/-]+\.png(?:\?.*)?$/i.test(url)?url:null;
 const priceKnown=p=>p.price_confirmed===true&&Number.isFinite(p.price_brl)&&p.price_brl>0;
 const tag=p=>p.source==='drive'?'Item em revisão':'Catálogo em atualização';
 const safeProducts=items=>items.filter(p=>p&&p.purchase_enabled===false&&typeof p.name==='string'&&p.name.length>0&&roots.includes(p.root)&&typeof p.category==='string').map(p=>({...p, image_url:allowedImage(p.image_url),back_image_url:allowedImage(p.back_image_url), colors:Array.isArray(p.colors)?p.colors.filter(x=>typeof x==='string').slice(0,15):[], sizes:Array.isArray(p.sizes)?p.sizes.filter(x=>typeof x==='string').slice(0,25):[]}));
 const api={
  get active(){return active},
  async activate(){
   if(active)return true;
   try{
    const r=await fetch(SNAPSHOT,{cache:'force-cache'});
    if(!r.ok)throw new Error('snapshot unavailable');
    const data=await r.json();
    if(data.format!=='vellor-safe-recovery-v1'||data.read_only!==true||!Array.isArray(data.products)||data.products.length<100)throw new Error('snapshot invalid');
    products=safeProducts(data.products);
    if(products.length<100)throw new Error('snapshot incomplete');
    active=true;
    return true;
   }catch(e){console.warn('[vellor.catalog] static recovery unavailable',e.message);return false;}
  },
  deactivate(){active=false;products=[];const note=$('vellor-recovery-notice');if(note)note.remove();},
  renderNavigation(dept){
   if(!active)return;
   const nav=$('vellor-root-nav'),list=$('vellor-category-rail'),section=$('catalog-page'),panel=$('vellor-subcategory-panel');
   if(!nav||!list||!section)return;
   const params=new URLSearchParams(location.search),chosen=dept||params.get('departamento');
   const eligible=products.filter(p=>!chosen||p.department===chosen);
   const availableRoots=roots.filter(root=>eligible.some(p=>p.root===root));
   const link=(cat)=>'/'+encodeURIComponent(cat)+(chosen?'?departamento='+encodeURIComponent(chosen):'');
   const markup=availableRoots.map((root,i)=>{
    const children=[...new Set(eligible.filter(p=>p.root===root).map(p=>p.category))].sort((a,b)=>(categoryLabels[a]||a).localeCompare(categoryLabels[b]||b,'pt-BR'));
    const id='vellor-recovery-menu-'+i,links=children.map(c=>'<a href="'+escapeHtml(link(c))+'">'+escapeHtml(categoryLabels[c]||c)+'</a>').join('');
    return '<li class="vellor-menu-item" data-category="'+escapeHtml(root)+'"><a class="vellor-menu-trigger" href="'+escapeHtml(link(root))+'">'+escapeHtml(rootLabels[root])+'</a><button type="button" class="vellor-menu-toggle" aria-label="Subcategorias de '+escapeHtml(rootLabels[root])+'" aria-expanded="false" aria-controls="'+id+'"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><div class="vellor-mega-menu" id="'+id+'" hidden><div class="vellor-mega-inner"><div class="vellor-mega-label">'+escapeHtml(rootLabels[root])+'</div><div class="vellor-mega-links">'+links+'<a class="vellor-menu-all" href="'+escapeHtml(link(root))+'">Ver tudo</a></div></div></div></li>';
   }).join('');
   if(list.dataset.markup!==markup){list.innerHTML=markup;list.dataset.markup=markup;}
   nav.hidden=!markup||location.hash==='#carrinho';
   const slug=location.pathname.replace(/^\/|\/$/g,'');
   const root=roots.find(r=>r===slug)||products.find(p=>p.category===slug)?.root;
   const crumb=$('vellor-category-breadcrumb');
   if(crumb){crumb.hidden=!root||location.hash==='#carrinho';if(root){const parent=$('vellor-parent-crumb'),leaf=$('vellor-leaf-crumb');parent.href='/'+root;parent.textContent=rootLabels[root];leaf.textContent=slug===root?'':categoryLabels[slug]||'';}}
   if(panel)panel.hidden=true;
   section.hidden=location.hash==='#carrinho';
   $('vellor-departments').hidden=location.hash==='#carrinho';
   const all=$('vellor-all-products');if(all)all.href='/produtos'+(chosen?'?departamento='+encodeURIComponent(chosen):'');
   document.querySelectorAll('#vellor-departments a').forEach(a=>{if(a.dataset.department===(params.get('departamento')||'todos'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  },
  render(){
   if(!active)return;
   const params=new URLSearchParams(location.search),dept=params.get('departamento'),slug=location.pathname.replace(/^\/|\/$/g,'');
   const search=normal($('search')?.value).trim(),color=normal($('color')?.value),size=$('size')?.value||'',max=$('max-price')?.value||'',sort=$('sort')?.value||'featured';
   const selection=products.filter(p=>(!dept||p.department===dept)&&(!slug||['produtos','promocoes'].includes(slug)||p.root===slug||p.category===slug));
   const isHome=location.pathname==='/'&&!dept&&!search&&!color&&!size&&!max&&sort==='featured';
   let items=selection.filter(p=>!isHome||p.home_feature===true);
   if(slug==='promocoes')items=[];
   if(search){items=items.filter(p=>normal(p.name+' '+p.category_label+' '+p.colors.join(' ')+' '+p.sizes.join(' ')).includes(search));}
   if(color)items=items.filter(p=>p.colors.some(c=>normal(c).includes(color)));
   if(size)items=items.filter(p=>p.sizes.includes(size));
   if(max)items=items.filter(p=>priceKnown(p)&&p.price_brl<=Number(max));
   const style=params.get('estilo');
   if(style){items=items.filter(p=>{const n=normal(p.name+' '+p.category_label);return style==='streetwear'?/oversized|streetwear|heavy/.test(n):style==='social'?/social|alfaiataria|camisa/.test(n):style==='esportivo'?/esportivo/.test(n):style==='casual'?/casual|camiseta|vestido/.test(n):style==='classico'?/classico/.test(n):false;});}
   items.sort((a,b)=>{if(sort==='low'||sort==='high'){const ap=priceKnown(a)?a.price_brl:Infinity,bp=priceKnown(b)?b.price_brl:Infinity;if(Number.isFinite(ap)!==Number.isFinite(bp))return Number.isFinite(ap)?-1:1;if(Number.isFinite(ap)&&ap!==bp)return sort==='low'?ap-bp:bp-ap;}if(sort==='az')return a.name.localeCompare(b.name,'pt-BR');return String(b.updated_at||'').localeCompare(String(a.updated_at||''))||a.name.localeCompare(b.name,'pt-BR');});
   const noteId='vellor-recovery-notice',heading=$('colecao'),grid=$('grid');
   if(!grid||!heading)return;
   let note=$(noteId);if(!note){note=document.createElement('p');note.id=noteId;note.className='vellor-recovery-notice';note.setAttribute('role','status');heading.insertAdjacentElement('afterend',note);}
   note.textContent='Catálogo de contingência: produtos visíveis, com compras temporariamente indisponíveis enquanto validamos preços e estoque.';
   const title=heading.querySelector('h1');
   if(title)title.textContent=isHome?'Oversized — R$ 59,90':slug==='promocoes'?'Promoções':categoryLabels[slug]||rootLabels[slug]||(dept==='masculino'?'Masculino':dept==='feminino'?'Feminino':dept==='unissex'?'Unissex':'Produtos');
   const all=$('vellor-all-products');if(all)all.hidden=!isHome;
   const count=$('count');if(count)count.textContent=items.length+' '+(items.length===1?'modelo':'modelos');
   grid.classList.toggle('vellor-featured-grid',isHome);
   grid.setAttribute('aria-label','Catálogo VellorWear em contingência');
   const placeholder=photoPlaceholder;
   const cards=items.map((p,i)=>{
    const url=p.image_url;
    const image=url?'<img src="'+escapeHtml(url)+'" alt="'+escapeHtml(p.name)+'" loading="'+(i<4?'eager':'lazy')+'" decoding="async" data-vellor-photo="product">':'';
    const variation=Number(p.variant_count)>0?p.variant_count+' combinações no fornecedor':p.sizes.length?'Tamanhos: '+p.sizes.map(escapeHtml).join(', '):'Variações em validação';
    const details=p.colors.length||p.sizes.length?'<details class="vellor-recovery-details"><summary>Ver cores e tamanhos</summary><p>'+(p.colors.length?'<strong>Cores:</strong> '+p.colors.map(escapeHtml).join(', ')+' ':'')+(p.sizes.length?'<strong>Tamanhos:</strong> '+p.sizes.map(escapeHtml).join(', '):'')+'</p></details>':'';
    return '<article class="card vellor-recovery-card"><div class="photo-wrap"><div class="photo">'+placeholder+image+'</div></div><div class="card-meta"><span class="card-category">'+escapeHtml(categoryLabels[p.category]||p.category_label)+'</span><h3 class="card-name">'+escapeHtml(p.name)+'</h3><div class="card-variants">'+escapeHtml(variation)+'</div><div class="card-price">'+(priceKnown(p)?money.format(p.price_brl):'Preço a confirmar')+'</div><span class="vellor-recovery-status">'+tag(p)+'</span>'+details+'<span class="card-action" aria-label="Compra indisponível">Compra temporariamente indisponível</span></div></article>';
   });
   grid.innerHTML=cards.length?cards.join(''):'<div class="empty"><strong>'+escapeHtml(slug==='promocoes'?'Promoções aguardando validação':'Nenhum produto encontrado')+'</strong>Ajuste os filtros ou consulte outra categoria.</div>';
   this.renderNavigation();
  }
 };
 window.VellorRecoveredCatalog=api;
})();