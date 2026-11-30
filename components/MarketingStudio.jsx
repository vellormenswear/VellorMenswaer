'use client';
import {useEffect,useState,useRef} from 'react';
import {MARKETING_THEMES,marketingTheme,resolveMarketingSelection} from '@/lib/marketing-model.mjs';
import {THEMES} from '@/lib/campaigns.mjs';
import {affiliateExpressFields} from '@/lib/affiliate-express.mjs';
import {paintMarketingPoster,DRAFT_FONTS} from '@/lib/marketing-render.mjs';
import styles from './MarketingStudio.module.css';
const empty={title:'',subtitle:'',description:'',price:true,priceLabel:'',freight:'',delivery:'',benefits:[]};
const photoLabel=p=>p.kinds.map(k=>({showcase:'Destaque',front:'Frente',back:'Costas',gallery:'Galeria'}[k])).join(' / ');
function loadImage(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Não foi possível carregar uma fotografia ou decoração original.'));img.src=url})}
const photoUrl=(s,endpoint)=>endpoint+'/photo?'+new URLSearchParams({product:s.product_id,variant:s.variant_id,photo:s.url});
export default function MarketingStudio({refreshToken=0,affiliate=false}){
 const endpoint=affiliate?'/api/affiliates/marketing':'/api/admin/marketing';
 const [data,setData]=useState(null),[productId,setProductId]=useState(''),[variantId,setVariantId]=useState(''),[selectedPhoto,setSelectedPhoto]=useState(''),[selection,setSelection]=useState([]),[fields,setFields]=useState(empty),[theme,setTheme]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState(null);
 const [query,setQuery]=useState('');const seq=useRef(0),canvas=useRef(null);
 useEffect(()=>{let alive=true;fetch(endpoint,{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error);if(alive)setData(j)}).catch(e=>{if(alive)setError(e.message)});return()=>{alive=false}},[refreshToken,endpoint]);
 useEffect(()=>{seq.current++;setPreview(null);setBusy(false);},[selection,fields,theme,data]);
 const p=data?.products.find(p=>p.id===productId),v=p?.variants.find(v=>v.id===variantId);
 const chooseProduct=id=>{setProductId(id);const variant=data.products.find(p=>p.id===id)?.variants[0];setVariantId(variant?.id||'');setSelectedPhoto(variant?.photos[0]?.url||'')};
 const chooseVariant=id=>{setVariantId(id);setSelectedPhoto(p?.variants.find(v=>v.id===id)?.photos[0]?.url||'')};
 const field=(k,value)=>setFields(f=>({...f,[k]:value}));
 const move=(i,step)=>setSelection(old=>{const next=[...old];[next[i],next[i+step]]=[next[i+step],next[i]];return next});
 async function generate(){
  if(busy||!selection.length)return;const token=++seq.current;setBusy(true);setError('');setPreview(null);
  try{
   const r=await fetch(endpoint,{cache:'no-store'}),fresh=await r.json();if(!r.ok)throw Error(fresh.error);
   if(affiliate&&!fresh.coupon?.code)throw Error('Cupom de afiliado indisponível.');
   const items=resolveMarketingSelection(fresh.products,selection),season=marketingTheme(fresh.campaign,theme);
   // Exact typefaces are pending approval; this candidate preview never claims they are original.
   const loaded=await Promise.all([document.fonts.load('italic 900 40px "Montserrat"'),document.fonts.load('400 40px "Road Rage"'),document.fonts.load('600 24px "Montserrat"'),document.fonts.load('900 40px "Montserrat"'),document.fonts.load('800 40px "Montserrat"'),document.fonts.load('italic 700 40px "Montserrat"')]);
   if(loaded.some(f=>!f.length||f.some(face=>face.status!=='loaded')))throw Error('Fontes da proposta indisponíveis.');
   const [logo,images,ornaments]=await Promise.all([loadImage('/logo-vellor-wear.svg'),Promise.all(selection.map(s=>loadImage(photoUrl(s,endpoint)))),season?Promise.all([loadImage('/campaign-'+season.ornament+'.svg'),loadImage('/campaign-'+season.ornament+'-right.svg')]):[]]);
   if(token!==seq.current)return;
   const out=document.createElement('canvas');paintMarketingPoster(out,{items,images,logo,ornaments,campaign:fresh.campaign,themeOverride:theme,fields:affiliate?affiliateExpressFields(items,fresh.express):fields,fonts:DRAFT_FONTS,affiliateCoupon:affiliate?fresh.coupon:null});
   canvas.current=out;setPreview(out.toDataURL('image/png'));
  }catch(e){if(token===seq.current)setError(e.message)}finally{if(token===seq.current)setBusy(false)}
 }
 function download(){if(!preview||!canvas.current)return;canvas.current.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='vellorwear-marketing.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)},'image/png')}
 const items=selection.map((s,i)=>{const product=data?.products.find(p=>p.id===s.product_id),variant=product?.variants.find(v=>v.id===s.variant_id);return {s,i,product,variant}});
 const input=(key,label)=><div className="field"><label htmlFor={'marketing-'+key}>{label}</label><input id={'marketing-'+key} value={fields[key]} onChange={e=>field(key,e.target.value)}/></div>;
 return <section className="card"><h2>Estúdio de Marketing</h2>{!affiliate&&<p className="small">Homologação visual — tipografia proposta: Montserrat Black Italic e Road Rage. Aguardando aprovação da equivalência à matriz oficial.</p>}{error&&<p role="alert" className="notice">{error}</p>}
 {!data?<p>Carregando catálogo...</p>:<div className={styles.layout}>
 <div className={styles.controls}>
 <div className="field"><label htmlFor="marketing-search">Buscar produto</label><input id="marketing-search" value={query} onChange={e=>setQuery(e.target.value)}/></div>
 <div className="field"><label htmlFor="marketing-product">Produto</label><select id="marketing-product" value={productId} onChange={e=>chooseProduct(e.target.value)}><option value="">Selecione</option>{data.products.filter(p=>p.id===productId||p.name.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
 {p&&<div className="field"><label htmlFor="marketing-variant">Variação</label><select id="marketing-variant" value={variantId} onChange={e=>chooseVariant(e.target.value)}>{p.variants.map(v=><option key={v.id} value={v.id}>{affiliate?[p.name,v.label,(v.sizes||[]).join(', ')].filter(Boolean).join(' · '):`${v.label} · ${(v.sizes||[]).join(', ')} · ${v.sku}`}</option>)}</select></div>}
 {v&&<div className={styles.photos}>{v.photos.map(ph=><button type="button" key={ph.url} aria-pressed={selectedPhoto===ph.url} onClick={()=>setSelectedPhoto(ph.url)}><img alt="" src={ph.url}/><span>{photoLabel(ph)}</span></button>)}</div>}
 <button className="btn gold" type="button" disabled={!productId||!variantId||!selectedPhoto} onClick={()=>setSelection(old=>[...old,{product_id:productId,variant_id:variantId,url:selectedPhoto}])}>Adicionar produto</button>
 <div className={styles.selected}>{items.map(({s,i,product,variant})=><div key={i} className={styles.item}><img src={s.url} alt=""/><div><b>{product?.name||'Produto atualizado'}</b><small>{affiliate?[variant?.label,(variant?.sizes||[]).join(', ')].filter(Boolean).join(' · '):`${variant?.label||''} · ${variant?.sku||''}`}</small></div><div className={styles.actions}><button className="tiny" type="button" aria-label={'Subir produto '+(i+1)} disabled={!i} onClick={()=>move(i,-1)}>↑</button><button className="tiny" type="button" aria-label={'Descer produto '+(i+1)} disabled={i===items.length-1} onClick={()=>move(i,1)}>↓</button><button className="tiny" type="button" onClick={()=>setSelection(old=>old.filter((_,k)=>k!==i))}>Remover</button></div></div>)}</div>
 <div className="field"><label htmlFor="marketing-theme">Tema</label><select id="marketing-theme" value={theme} onChange={e=>setTheme(e.target.value)}><option value="">Campanha ativa ({data.campaign?.name||'Padrão VellorWear'})</option><option value="standard">Padrão VellorWear</option>{MARKETING_THEMES.map(k=><option key={k} value={k}>{THEMES[k].name}</option>)}</select></div>
 {!affiliate&&<>{input('title','Título principal')}{input('subtitle','Subtítulo')}<div className="field"><label htmlFor="marketing-description">Descrição</label><textarea id="marketing-description" value={fields.description} onChange={e=>field('description',e.target.value)}/></div>
 <label className={styles.check}><input type="checkbox" checked={fields.price} onChange={e=>field('price',e.target.checked)}/> Mostrar preço real do catálogo</label>{fields.price&&input('priceLabel','Texto de destaque do preço')}{input('freight','Informações de frete')}{input('delivery','Informações de entrega')}
 <h3>Benefícios</h3>{['shirt','award','layers','shield'].map((icon,i)=><div className="field" key={icon}><label htmlFor={'marketing-benefit-'+i}>Benefício {i+1}</label><input id={'marketing-benefit-'+i} value={fields.benefits.find(b=>b.icon===icon)?.text||''} onChange={e=>field('benefits',[...fields.benefits.filter(b=>b.icon!==icon),{icon,text:e.target.value}].sort((a,b)=>['shirt','award','layers','shield'].indexOf(a.icon)-['shirt','award','layers','shield'].indexOf(b.icon)))}/></div>)}
 </>}
 <div className={styles.actions}><button className="btn gold" type="button" disabled={busy||!selection.length} onClick={generate}>{busy?'Gerando...':'Pré-visualizar'}</button><button className="btn gold" type="button" disabled={!preview||busy} onClick={download}>Exportar PNG</button></div>
 </div><div className={styles.preview}>{preview?<img src={preview} alt="Arte publicitária em homologação"/>:<div className={styles.placeholder}>Pré-visualização da propaganda</div>}</div>
 </div>}</section>
}
