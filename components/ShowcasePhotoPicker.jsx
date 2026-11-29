'use client';
import {showcaseCandidates,currentShowcaseUrl} from '@/lib/showcase-photo.mjs';
import styles from './ShowcasePhotoPicker.module.css';
export default function ShowcasePhotoPicker({variants,gallery=[],preference,value,onChange,disabled=false}){
 const candidates=showcaseCandidates(variants,gallery);
 const selected=value===undefined?currentShowcaseUrl(preference,candidates):value||'';
 return <fieldset className={styles.picker} disabled={disabled}><legend>Imagem de destaque na vitrine</legend>
 <div className={styles.options}><button type="button" aria-pressed={!selected} className={styles.option} onClick={()=>onChange(null)}>Automática</button>
 {candidates.map(p=><button type="button" aria-pressed={selected===p.url} className={styles.option} key={p.url} onClick={()=>onChange(p.url)}><img src={p.url} alt="" loading="lazy"/><span>{p.label}</span></button>)}
 </div></fieldset>;
}
