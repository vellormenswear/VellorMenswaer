'use client';
import {useState,useRef} from 'react';
import CategoryPicker from '@/components/CategoryPicker';
import VariantOptions from '@/components/VariantOptions';
import VariantGrid from '@/components/VariantGrid';
import GroupedVariants from '@/components/GroupedVariants';
import {patchRows,toggleListingColor,toggleListingSize,listingCoverPhotos} from '@/lib/grouped-variants.mjs';
import groupedStyles from './GroupedVariants.module.css';
import {availabilityFields} from '@/lib/stock-availability.mjs';
import {variantRootSlug,normalizeVariantSizes,validFootwearSizes,WATCH_SIZE} from '@/lib/variant-options.mjs';
import {reaisToCents,centsToReais,filterSuppliers,isGenericVariation,listingVariantLabel,SINGLE_VARIATION} from '@/lib/listing-editor.mjs';
import styles from './ProductEditor.module.css';
const blank=()=>({key:crypto.randomUUID(),label:'',cost:'',sale:'',stock:null,stock_mode:'availability',supplier_available:true,active:true,sizes:[],image_url:'',back_image_url:''});
const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export default function ProductEditor({initial,source,onClose,onSaved}){
 const [p,setP]=useState(()=>({name:initial.name||'',description:initial.description||'',category_id:initial.category_id||'',department:initial.department||'',supplier_id:initial.supplier_id||'',slug:initial.slug||'',shipping:initial.shipping||'nacional',active:initial.active!==false,hidden:!!initial.hidden,...(initial.id?{id:initial.id}:{})}));
 const [photos]=useState(()=>[...new Set((source.images||[]).filter(i=>i.product_id===initial.id&&!i.variant_id).sort((a,b)=>a.sort_order-b.sort_order).map(i=>i.url))]);
 const [vars,setVars]=useState(()=>{const all=(source.variants||[]).filter(v=>v.product_id===initial.id);return all.length?all.map(v=>({...v,key:v.id,label:v.label,cost:centsToReais(v.supplier_cost_cents),sale:centsToReais(v.price_cents),...availabilityFields(v),image_url:v.primary_image_url||photos[0]||'',back_image_url:(source.images||[]).find(i=>i.product_id===initial.id&&i.variant_id===v.id&&i.alt==='VELLOR:VERSO')?.url||'',sizes:v.sizes||[]})):[]});
 const [search,setSearch]=useState(''),[searchOpen,setSearchOpen]=useState(false),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState('');
 const locked=busy||uploading,lock=useRef(false);
 const field=(k,v)=>setP(old=>({...old,[k]:v})),change=(key,patch)=>setVars(old=>old.map(v=>v.key===key?{...v,...patch}:v));
 const suppliers=source.suppliers||[],selected=suppliers.find(s=>s.id===p.supplier_id),matches=filterSuppliers(suppliers,search,p.supplier_id);
 const root=variantRootSlug(source.categories||[],p.category_id);
 const options={root,limit:30,admin:true,fields:['cost','sale'],create:(seed)=>({...blank(),cost:seed?.cost||'',sale:seed?.sale||'',image_url:seed?.image_url||'',back_image_url:seed?.back_image_url||''})};
 const selectColor=label=>{try{setVars(toggleListingColor(vars,label,options));setError('')}catch(e){setError(e.message)}};
 const selectSize=(label,size)=>{try{setVars(toggleListingSize(vars,label,size,options));setError('')}catch(e){setError(e.message)}};
 async function upload(files,keys,field='image_url'){
  if(lock.current||!files.length)return;lock.current=true;setUploading(true);setError('');
  try{const list=Array.from(files);for(const f of list){if(!['image/png','image/webp','image/jpeg'].includes(f.type)||f.size>=4*1024*1024)throw Error('Envie JPG, PNG ou WebP de até 4 MB.');const form=new FormData();form.set('file',f);const r=await fetch('/api/admin/upload',{method:'POST',body:form});const j=await r.json();if(!r.ok||!j.url)throw Error(j.error||'Falha ao enviar foto.');setVars(old=>patchRows(old,keys,{[field]:j.url}));}}
  catch(e){setError(e.message)}finally{lock.current=false;setUploading(false)}
 }
 async function save(e){
  e.preventDefault();if(lock.current)return;setError('');
  if(!['masculino','feminino'].includes(p.department)){setError('Selecione o departamento.');return;}
  if(!p.category_id||!p.supplier_id){setError('Selecione a categoria e o fornecedor.');return;}
  let variants;try{if(!vars.length||vars.some(v=>v.draft))throw Error('Selecione uma cor ou variação única e os tamanhos disponíveis de cada cor.');variants=vars.map(v=>{const cost=reaisToCents(v.cost),sale=reaisToCents(v.sale),sizes=root==='relogios'&&!v.id?[WATCH_SIZE]:normalizeVariantSizes(v.sizes);if(typeof v.supplier_available!=='boolean')throw Error('Informe a disponibilidade de cada variação.');if(cost===null||sale===null||cost<=0||sale<=cost)throw Error('Informe o custo e um preço de venda maior em cada variação.');if(root==='calcados'&&!validFootwearSizes(sizes))throw Error('Selecione a numeração de cada variação de calçado.');if(vars.some(x=>!isGenericVariation(x.label))&&isGenericVariation(v.label))throw Error('Informe a cor ou modelo de cada variação.');return {...(v.id?{id:v.id}:{}),label:listingVariantLabel(v.label,vars.length),supplier_cost_cents:cost,price_cents:sale,stock:null,stock_mode:'availability',sizes,active:v.active!==false,supplier_available:v.supplier_available!==false,image_url:v.image_url||'',back_image_url:v.back_image_url||''};});if(!p.id&&p.active&&!p.hidden&&p.shipping==='nacional'&&!variants.some(v=>v.active&&v.supplier_available&&v.image_url))throw Error('Para anunciar na loja, informe foto, preço e disponibilidade de pelo menos uma variação. Você também pode salvar com a exibição desativada.');}catch(e){setError(e.message);return;}
  lock.current=true;setBusy(true);
  try{const r=await fetch('/api/admin/product-listing',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({product:p,photos:listingCoverPhotos(variants,photos),variants})});const j=await r.json();if(!r.ok)throw Error(j.error||'Não foi possível salvar.');await onSaved(j);}
  catch(e){setError(e.message)}finally{lock.current=false;setBusy(false)}
 }
 return <form className={styles.editor+' '+groupedStyles.scope} onSubmit={save}>
 <div className={styles.heading}><div><button type="button" className="tiny" disabled={locked} onClick={onClose}>← Voltar aos produtos</button><h2>{p.id?'Editar produto':'Novo produto'}</h2>{initial.product_code&&<span className={styles.muted}>{initial.product_code}</span>}</div></div>
 {error&&<p role="alert" className="notice error">{error}</p>}
 <fieldset disabled={locked} className={styles.fields}>
 <section className={styles.section}><h3>Informações do produto</h3><label className={styles.field}>Nome do produto<input required minLength={4} maxLength={240} value={p.name} onChange={e=>field('name',e.target.value)}/></label><label className={styles.field}>Descrição<textarea rows={3} value={p.description} onChange={e=>field('description',e.target.value)}/></label>
 <div className={styles.field}><label htmlFor="product-department">Departamento *</label><select id="product-department" required value={p.department} onChange={e=>field('department',e.target.value)}><option value="">Selecione</option><option value="masculino">Masculino</option><option value="feminino">Feminino</option></select></div>
 <CategoryPicker categories={source.categories||[]} value={p.category_id} onChange={v=>field('category_id',v)}/>
 <div className={styles.field}><label htmlFor="product-supplier">Fornecedor</label><input id="product-supplier" role="combobox" aria-expanded={searchOpen} aria-controls="supplier-results" autoComplete="off" placeholder="Buscar fornecedor pelo nome" value={searchOpen?search:selected?.business_name||(p.supplier_id?'Fornecedor indisponível':'')} onFocus={()=>{setSearch('');setSearchOpen(true)}} onChange={e=>{setSearch(e.target.value);setSearchOpen(true)}} onKeyDown={e=>{if(e.key==='Escape')setSearchOpen(false);if(e.key==='Enter'&&searchOpen){e.preventDefault();if(matches.length===1){field('supplier_id',matches[0].id);setSearchOpen(false)}}}}/>{searchOpen&&<div id="supplier-results" role="listbox" className={styles.results}>{matches.length?matches.map(s=><button key={s.id} type="button" role="option" aria-selected={p.supplier_id===s.id} onClick={()=>{field('supplier_id',s.id);setSearchOpen(false)}}>{s.business_name}{s.status!=='active'?' — inativo':''}</button>):<p>Nenhum fornecedor encontrado.</p>}<button type="button" onClick={()=>setSearchOpen(false)}>Fechar busca</button></div>}</div></section>
 <section className={styles.section}><h3>Preço, disponibilidade e variações</h3><VariantGrid key={root} root={root} rows={vars} onColor={selectColor} disabled={locked}/><GroupedVariants rows={vars} root={root} onSize={selectSize} watch={root==='relogios'} admin fields={[{key:'cost',label:'Preço de custo (R$)'},{key:'sale',label:'Preço de venda (R$)'}]} onPatch={(keys,patch)=>setVars(old=>patchRows(old,keys,patch))} onUpload={(rows,file,field)=>upload([file],rows.map(v=>v.key),field)} uploading={uploading} renderDetails={v=>v.id&&(v.sizes.length!==1||isGenericVariation(v.label))?<VariantOptions singleSize={!v.id} optionalLabel={vars.length===1} categories={source.categories||[]} categoryId={p.category_id} label={v.label} sizes={v.sizes} onLabel={label=>change(v.key,{label})} onSizes={sizes=>change(v.key,{sizes})}/>:null}/>{uploading&&<p role="status">Enviando foto…</p>}</section>
 <section className={styles.section}><h3>Publicação</h3><label className={styles.check}><input type="checkbox" checked={p.active&&!p.hidden&&p.shipping==='nacional'} disabled={p.shipping!=='nacional'} onChange={e=>setP(old=>({...old,active:e.target.checked,hidden:!e.target.checked}))}/> Exibir produto na loja</label><details><summary>Opções avançadas</summary><label className={styles.field}>Origem<select value={p.shipping} onChange={e=>field('shipping',e.target.value)}><option value="nacional">Nacional</option><option value="internacional">Internacional (arquivado)</option><option value="a_confirmar">A confirmar</option></select></label></details></section>
 </fieldset><div className={styles.footer}><button className="btn gold" disabled={locked}>{busy?'Salvando…':'Salvar produto'}</button></div></form>
}
