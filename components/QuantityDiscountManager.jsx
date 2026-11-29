'use client';
import {useEffect,useState} from 'react';
import {campaignProductMatches} from '@/lib/campaign-product-selection.mjs';
export default function QuantityDiscountManager({rule,products,onSave}){
 const [form,setForm]=useState(null),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{if(rule)setForm({...rule,min_qty:String(rule.min_qty),percent:String(rule.bps/100)})},[rule]);
 if(!form)return null;
 const set=(k,v)=>setForm(f=>({...f,[k]:v}));
 const matches=campaignProductMatches(products,search,form.product_ids);
 async function save(e){e.preventDefault();if(busy)return;setBusy(true);setMessage('');
  try{await onSave({enabled:form.enabled,min_qty:Number(form.min_qty),bps:Math.round(Number(form.percent)*100),scope:form.scope,product_ids:form.product_ids});setMessage('Desconto por quantidade salvo.')}catch(e){setMessage(e.message)}finally{setBusy(false)}
 }
 return <section className="card"><h2>Desconto por quantidade</h2><form onSubmit={save}>
  <div className="formgrid"><label className="field">Quantidade mínima<input type="number" required min="1" step="1" value={form.min_qty} onChange={e=>set('min_qty',e.target.value)}/></label><label className="field">Desconto (%)<input type="number" required min="0" max="99.99" step="0.01" value={form.percent} onChange={e=>set('percent',e.target.value)}/></label>
  <label className="field">Aplicar a<select value={form.scope} onChange={e=>set('scope',e.target.value)}><option value="products">Produtos selecionados</option><option value="store">Toda a loja</option></select></label><label className="field"><span>Situação</span><span><input type="checkbox" checked={form.enabled} onChange={e=>set('enabled',e.target.checked)}/> Ativo</span></label></div>
  {form.scope==='products'&&<><label className="field">Buscar produto por nome ou SKU<input value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}} autoComplete="off"/></label>
  {matches.length>0&&<div className="tablewrap"><table><tbody>{matches.map(p=><tr key={p.id}><td>{p.name}<small> · {p.skus[0]}</small></td><td><button className="tiny" type="button" onClick={()=>{set('product_ids',[...form.product_ids,p.id]);setSearch('')}}>Selecionar</button></td></tr>)}</tbody></table></div>}
  {form.product_ids.length>0&&<div className="tablewrap"><table><tbody>{form.product_ids.map(id=><tr key={id}><td>{products.find(p=>p.id===id)?.name||id}</td><td><button className="tiny" type="button" onClick={()=>set('product_ids',form.product_ids.filter(i=>i!==id))}>Remover</button></td></tr>)}</tbody></table></div>}</>}
  {message&&<p className="small" role="status">{message}</p>}<button className="btn" disabled={busy} type="submit">{busy?'Salvando...':'Salvar alterações'}</button>
 </form></section>
}
