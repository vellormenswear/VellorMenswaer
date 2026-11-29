'use client';
import {useState} from 'react';
import {colorGroups,sharedValue,initialPriceMode,isAvailableRow} from '@/lib/grouped-variants.mjs';
import {CLOTHING_COLORS,WATCH_COLORS,SHOE_SIZES,normalizeVariantSizes} from '@/lib/variant-options.mjs';
import {combinationKey} from '@/lib/variant-grid.mjs';
import {reaisToCents,isGenericVariation,suggestedSalePrice} from '@/lib/listing-editor.mjs';
import styles from './GroupedVariants.module.css';

const money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function ColorHeading({label,count}){
 const swatch=[...CLOTHING_COLORS,...WATCH_COLORS].find(([name])=>combinationKey(name,'')===combinationKey(label,''))?.[1];
 return <div className={styles.colorHead}>{swatch&&<span className="vll-color-swatch" style={{background:swatch}} aria-hidden="true"/>}<strong>{label||'Variação única'}</strong><small>{count} {count===1?'variação':'variações'}</small></div>;
}
export function PriceMode({mode,onChange}){
 return <div className={styles.mode} role="group" aria-label="Modo de preço">{[['unique','Preço único'],['color','Preço por variação']].map(([key,label])=><button type="button" className="vll-option-chip" key={key} aria-label={label} aria-pressed={mode===key} onClick={()=>onChange(key)}>{label}</button>)}</div>;
}
export function GroupPrices({rows,fields,onChange,scope,margin=false,errors}){
 const suggested=fields.some(f=>f.key==='sale')?suggestedSalePrice(sharedValue(rows,'cost').value):'';
 return <div className={styles.prices}>{fields.map(({key,label})=>{const value=sharedValue(rows,key),err=errors?.(rows,key);return <label key={key} className="field" data-field={err?.name}><span>{label}</span><input aria-label={label+' — '+scope} inputMode="decimal" placeholder={value.mixed?'Valores diferentes já cadastrados':key==='sale'&&suggested?suggested:'0,00'} value={value.value} aria-invalid={!!err} onChange={e=>onChange(rows,{[key]:e.target.value})}/>{err&&<small role="alert" className={styles.error}>{err.message}</small>}{value.mixed&&<small className="small">Valores atuais: {value.values.filter(Boolean).join(' / ')||'—'}</small>}</label>})}{margin&&(()=>{const c=sharedValue(rows,'cost'),s=sharedValue(rows,'sale'),cost=reaisToCents(c.value),sale=reaisToCents(s.value);return cost!==null&&sale!==null?<div className={styles.margin}><span>Lucro bruto <b>{money(sale-cost)}</b></span><span>Margem bruta <b>{sale>0?((sale-cost)/sale*100).toFixed(1).replace('.',','):'0'}%</b></span><small>Antes de taxas e impostos.</small></div>:null})()}</div>;
}
function SizePicker({group,root,name,onSize,errors}){
 const [custom,setCustom]=useState('');
 const actual=group.rows.flatMap(v=>normalizeVariantSizes(v.sizes));
 const legacy=group.rows.filter(v=>v.sizes?.length>1);
 const presets=root==='calcados'?SHOE_SIZES:root==='vestuario'?['PP','P','M','G','GG','XG','XXG','Único']:['Único','P','M','G'];
 const choices=[...new Map([...presets,...actual].map(s=>[combinationKey('',s),s])).values()].filter(s=>!legacy.some(v=>v.sizes.some(x=>combinationKey('',x)===combinationKey('',s))));
 const add=()=>{if(custom.trim()){onSize(group.label,custom);setCustom('')}};
 return <><span className={styles.availabilityLabel}>{root==='calcados'?'Numerações disponíveis':'Tamanhos disponíveis'}</span><div className={styles.sizes} role="group" aria-label={'Disponibilidade — '+name}>{choices.map(size=>{const row=group.rows.find(v=>v.sizes?.some(s=>combinationKey('',s)===combinationKey('',size))),available=!!row&&isAvailableRow(row);return <button key={size} type="button" className={styles.size} aria-label={name+' '+size+' — '+(available?'Disponível':'Indisponível')} aria-pressed={available} onClick={()=>onSize(group.label,size)}><b>{size}</b><span aria-hidden="true" className={styles.stateMark}>{available?'✓':'×'}</span></button>})}</div><div className={'flexrow '+styles.sizeCustom}><input className="form" aria-label={'Outro tamanho — '+name} placeholder={root==='calcados'?'Outra numeração':'Outro tamanho'} maxLength={root==='calcados'?2:30} value={custom} onChange={e=>setCustom(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><button type="button" className="tiny" onClick={add}>Adicionar {root==='calcados'?'número':'tamanho'}</button></div>{group.rows.map(v=>{const err=errors?.([v],'sizes');return err?<small key={v.key} className={styles.error} data-field={err.name} role="alert">{err.message}</small>:null})}</>;
}
function ColorPhoto({group,name,field,label,onUpload,patch,errors,uploading}){
 const photo=sharedValue(group.rows,field),err=errors?.(group.rows,field);
 return <div className={styles.photo}>
 <label className={styles.upload} data-field={err?.name}>{photo.value?(field==='image_url'?<img src={photo.value} alt={'Foto — '+name}/>:<img src={photo.value} alt={'Verso — '+name}/>):<><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6M16 7h4m-2-2v4"/></svg><strong>{label}</strong></>}<input type="file" aria-label={field==='image_url'?'Adicionar foto — '+name:'Adicionar verso — '+name} accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={e=>{const file=e.target.files?.[0];if(file)onUpload(group.rows,file,field);e.target.value=''}}/></label>
 <small className="small">{label}</small>
 {photo.value&&<button type="button" className="tiny" disabled={uploading} onClick={()=>patch(group.rows,{[field]:''})}>{field==='image_url'?'Remover foto':'Remover verso'}</button>}
 {photo.mixed&&<small className="small">Fotos anteriores diferentes serão mantidas até substituir a foto desta cor.</small>}
 {err&&<small role="alert" className={styles.error}>{err.message}</small>}
 </div>;
}
export default function GroupedVariants({rows,fields,onPatch,onUpload,onRemove,canRemove,renderDetails,errors,uploading,admin=false,watch=false,root,onSize}){
 const [mode,setMode]=useState(()=>initialPriceMode(rows,fields.map(f=>f.key)));
 const groups=colorGroups(rows);
 if(!rows.length)return null;
 const patch=(list,data)=>onPatch(list.map(v=>v.key),data);
 return <div className={styles.panel} data-grouped-variants>
  <PriceMode mode={mode} onChange={setMode}/>
  {mode==='unique'&&<GroupPrices rows={rows} fields={fields} onChange={patch} scope="Todas as variações" margin={admin} errors={errors}/>}
  <div className={styles.groups}>
  {groups.map(group=>{
   const single=watch||isGenericVariation(group.label)&&!['calcados','vestuario'].includes(root),name=group.label||'Variação única';
   return <section className={styles.color} key={group.key} data-color-group={name}>
    <ColorHeading label={group.label} count={group.rows.filter(v=>!v.draft).length}/>
    <div className={styles.content+' '+styles.twoSidedContent}>
     <div className={styles.photoPair}><ColorPhoto group={group} name={name} field="image_url" label="Frente" onUpload={onUpload} patch={patch} errors={errors} uploading={uploading}/><ColorPhoto group={group} name={name} field="back_image_url" label="Verso (opcional)" onUpload={onUpload} patch={patch} errors={errors} uploading={uploading}/></div>
     <div className={styles.controls}>
     {mode==='color'&&<GroupPrices rows={group.rows} fields={fields} onChange={patch} scope={name} margin={admin} errors={errors}/>}
     {!single&&onSize&&<SizePicker group={group} root={root} name={name} onSize={onSize} errors={errors}/>}
     {(single||!onSize||group.rows.some(v=>v.sizes?.length>1))&&<><span className={styles.availabilityLabel}>Disponibilidade</span><div className={styles.sizes} role="group" aria-label={(single||!onSize?'Disponibilidade — ':'Disponibilidade anterior — ')+name}>
      {group.rows.filter(v=>single||!onSize||v.sizes?.length>1).map(v=>{const size=watch&&!v.id?'Único':v.sizes?.join(', ')||'Único',available=v.active!==false&&v.supplier_available===true,err=errors?.([v],'supplier_available');return <div key={v.key} className={styles.sizeWrap} data-field={err?.name}><button type="button" className={styles.size} aria-label={name+' '+size+' — '+(available?'Disponível':'Indisponível')} aria-pressed={available} onClick={()=>patch([v],{supplier_available:!available,...(admin&&!available?{active:true}:{})})}><b>{size}</b><span aria-hidden="true" className={styles.stateMark}>{available?'✓':'×'}</span><small className={styles.srOnly}>{available?'Disponível':'Indisponível'}</small></button>{err&&<small className={styles.error} role="alert">{err.message}</small>}</div>})}
     </div></>}
     {renderDetails&&group.rows.some(v=>renderDetails(v,rows.indexOf(v))!=null)&&<details className={styles.details}><summary>Detalhes das variações</summary>{group.rows.filter(v=>renderDetails(v,rows.indexOf(v))!=null).map(v=><div key={v.key} className={styles.detailRow}><div className={styles.detailHead}><b>{v.sizes?.join(', ')||'Variação única'}</b>{canRemove?.(v)&&<button type="button" className="tiny danger" onClick={()=>onRemove(v.key)}>Remover</button>}</div>{renderDetails(v,rows.indexOf(v))}</div>)}</details>}
    </div></div>
   </section>;
  })}</div>
 </div>;
}
