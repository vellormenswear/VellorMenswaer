'use client';
import {useState} from 'react';
import {quickColors,paletteSection} from '@/lib/variant-options.mjs';
import {isGenericVariation,SINGLE_VARIATION} from '@/lib/listing-editor.mjs';
import {sameColor} from '@/lib/grouped-variants.mjs';
export default function VariantGrid({root,rows,onColor,disabled=false}){
 const [customColor,setCustomColor]=useState('');
 const palette=quickColors(root);
 const selected=rows.map(v=>v.label),generic=rows.some(v=>isGenericVariation(v.label)),colored=rows.some(v=>!isGenericVariation(v.label)),newGeneric=rows.some(v=>isGenericVariation(v.label)&&!v.id&&!v.sku);
 const colorChoices=[...palette,...[...new Set(selected.filter(v=>!isGenericVariation(v)&&!palette.some(([n])=>sameColor(n,v))))].map(v=>[v,null])];
 const chosen=name=>rows.filter(v=>sameColor(v.label,name));
 const add=()=>{const v=customColor.trim();if(v){if(!chosen(v).length)onColor(v);setCustomColor('')}};
 return <fieldset className="vll-variant-options field" disabled={disabled}><legend>Cores</legend>
 <div className="vll-option-grid" role="group" aria-label="Selecionar várias cores">{colorChoices.map(([name,hex],i)=>[...(paletteSection(root,i)?[<span key={'palette-heading-'+i} className="small" style={{flexBasis:'100%',gridColumn:'1 / -1'}}>{paletteSection(root,i)}</span>]:[]),<button key={name} type="button" className="vll-option-chip" aria-label={name} aria-pressed={chosen(name).length>0} disabled={newGeneric||chosen(name).some(v=>v.id||v.sku)} onClick={()=>onColor(name)}>{hex&&<span className="vll-color-swatch" style={{background:hex}} aria-hidden="true"/>}{name}</button>])}
 <button type="button" className="vll-option-chip" aria-pressed={generic} disabled={colored||chosen(SINGLE_VARIATION).some(v=>v.id||v.sku)} onClick={()=>onColor(SINGLE_VARIATION)}>Sem variação de cor</button></div>
 <div className="flexrow"><input className="form" aria-label="Outra cor" placeholder="Outra cor" maxLength={120} disabled={newGeneric} value={customColor} onChange={e=>setCustomColor(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/><button type="button" className="tiny" disabled={newGeneric} onClick={add}>Adicionar cor</button></div>
 </fieldset>;
}
