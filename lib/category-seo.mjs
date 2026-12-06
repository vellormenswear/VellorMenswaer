const SITE='https://www.vellorwear.com.br';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const styles=Object.freeze({streetwear:'Streetwear',casual:'Casual',social:'Social',esportivo:'Esportivo',classico:'Clássico'});
const validDept=d=>['masculino','feminino'].includes(d);
const validSlug=s=>typeof s==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)&&s.length<=200;
const match=(p,slug)=>p.category_slug===slug||p.parent_slug===slug;
export function categoryUrl(slug,dept=null,style=null){const u=new URL('/'+slug,SITE);if(validDept(dept))u.searchParams.set('departamento',dept);if(style&&Object.hasOwn(styles,style)&&slug==='vestuario')u.searchParams.set('estilo',style);return u.href}
export function categoryUrls(products,categories){
 const urls=new Set();if(!products.length)return [];
 urls.add(categoryUrl('produtos'));
 for(const d of ['masculino','feminino'])if(products.some(p=>p.department===d))urls.add(categoryUrl('produtos',d));
 for(const c of categories){if(!validSlug(c.slug))continue;const items=products.filter(p=>match(p,c.slug));if(!items.length)continue;urls.add(categoryUrl(c.slug));for(const d of ['masculino','feminino'])if(items.some(p=>p.department===d))urls.add(categoryUrl(c.slug,d));}
 for(const d of ['masculino','feminino'])for(const style of Object.keys(styles))if(products.some(p=>p.department===d&&match(p,'vestuario')&&p.fashion_styles?.includes(style)))urls.add(categoryUrl('vestuario',d,style));
 return [...urls];
}
export function categoryMeta(slug,params,categories){
 const entry=categories.find(c=>c.slug===slug);if(!entry&&slug!=='produtos')return null;
 const dept=validDept(params.get('departamento'))?params.get('departamento'):null;
 const rawStyle=params.get('estilo'),style=slug==='vestuario'&&Object.hasOwn(styles,rawStyle)?rawStyle:null;
 // Other search/filters are preserved in the browser but omitted from canonical URLs.
 const canonical=categoryUrl(slug,dept,style),label=style?styles[style]:entry?.name||'Todos os produtos',audience=dept==='masculino'?'Moda masculina':dept==='feminino'?'Moda feminina':'Moda masculina e feminina';
 const title=label+' | '+audience+' | VellorWear',description='Confira '+label.toLocaleLowerCase('pt-BR')+' na VellorWear. '+audience+' com modelos, preços, cores e tamanhos disponíveis no catálogo.';
 const parent=entry?.parent_slug?categories.find(c=>c.slug===entry.parent_slug):null;
 const crumbs=[{name:'VellorWear',item:SITE+'/'},...(parent?[{name:parent.name,item:categoryUrl(parent.slug,dept)}]:[]),{name:label,item:canonical}];
 return {canonical,title,description,crumbs};
}
export function categoryHtml(template,meta,nonce=''){
 if(!meta)return template;
 const crumbs={'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:meta.crumbs.map((c,i)=>({'@type':'ListItem',position:i+1,name:c.name,item:c.item}))};
 const json=JSON.stringify(crumbs).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 return template.replace(/<title>[^<]*<\/title>/,()=>'<title>'+esc(meta.title)+'</title>').replace(/<meta content="[^"]*" name="description"\/>/,()=>'<meta content="'+esc(meta.description)+'" name="description"/>').replace('</head>',()=>'<link rel="canonical" href="'+esc(meta.canonical)+'"/><script type="application/ld+json"'+(nonce?' nonce="'+esc(nonce)+'"':'')+'>'+json+'</script></head>');
}
