'use client';
import {useEffect,useState,useRef} from 'react';
import GroupedReview from '@/components/GroupedReview';
import ShowcasePhotoPicker from '@/components/ShowcasePhotoPicker';
import {suggestCategory} from '@/lib/category-suggestion.mjs';
import groupedStyles from './GroupedVariants.module.css';
import {variantAvailable} from '@/lib/stock-availability.mjs';
import {parseRetailPriceCents} from '@/lib/marketplace-rules.mjs';
import {createReviewGate,createReviewQueue} from '@/lib/review-gate.mjs';
import {SNECKERS_SUPPLIER_ID,validAcquisitionTerms} from '@/lib/superfrete-config.mjs';
const brl=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const call=async(method,path,data,signal)=>{const r=await fetch('/api/'+path,{method,signal,headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,cache:'no-store'});const j=await r.json().catch(()=>null);if(!r.ok||!j)throw Object.assign(Error(j?.error||'Falha na comunicação com o servidor.'),{status:r.status});return j};
export default function PendingProducts({onChanged,refreshToken}){
 const [data,setData]=useState(null),[legacy,setLegacy]=useState(null),[changes,setChanges]=useState([]),[msg,setMsg]=useState(''),[prices,setPrices]=useState({}),[slugs,setSlugs]=useState({}),[supplierId,setSupplierId]=useState(''),[legacyCost,setLegacyCost]=useState({}),[busy,setBusy]=useState(false),[reviewNotice,setReviewNotice]=useState({}),[loading,setLoading]=useState(true);
 const request=useRef(0),lock=useRef(false),syncLock=useRef(false),syncTask=useRef(null),reviews=useRef(null),dispatch=useRef(null),mounted=useRef(false);
 if(!reviews.current)reviews.current=createReviewGate();
 if(!dispatch.current)dispatch.current=createReviewQueue();
 const [importing,setImporting]=useState(false),[classification,setClassification]=useState({}),[showcases,setShowcases]=useState({}),[acquisitions,setAcquisitions]=useState({});
 const termsFor=s=>acquisitions[s.id]||s.acquisition_terms||{};
 async function load(){
  if(reviews.current.activeCount)return false;
  const current=++request.current;setLoading(true);
  try{
   const diag=await call('POST','admin/marketplace-status',{});
   if(!diag.ready)throw Error('Banco de dados ainda não preparado para o marketplace. Falta aplicar: '+diag.missing_migrations.join(', '));
   const [s,l,c]=await Promise.all([call('GET','suppliers/admin-list?view=pending'),call('GET','suppliers/admin-legacy'),call('GET','suppliers/admin-price-requests')]);
   if(current!==request.current)return false;
   reviews.current.reconcile(s.queue);setData(s);setLegacy(l);setChanges(c.requests||[]);setSupplierId(old=>s.suppliers.some(supplier=>!supplier.integration_provider&&supplier.id===old)?old:(s.suppliers.find(supplier=>!supplier.integration_provider)?.id||''));return true;
  }catch(e){if(current===request.current){setMsg(e.message)}return false}
  finally{if(current===request.current)setLoading(false)}
 }
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current++}},[]);
 useEffect(()=>{load();return()=>{request.current++}},[refreshToken]);
 useEffect(()=>{
  let live=true;
  async function sync(){
   if(syncLock.current||document.visibilityState==='hidden'||lock.current||reviews.current.activeCount)return;
   syncLock.current=true;
   const task=call('POST','admin/supplier-integrations/sync',{},AbortSignal.timeout(310000));syncTask.current=task;
   try{const r=await task;if(live&&(r.created||r.updated)&&!lock.current&&!reviews.current.activeCount)await load();}catch{/* Existing listings remain available on a supplier outage. */}finally{if(syncTask.current===task){syncTask.current=null;syncLock.current=false;}}
  }
  sync();const timer=setInterval(sync,60000);
  return()=>{live=false;clearInterval(timer)};
 },[]);
 async function importAllSuppliers(){
  if(lock.current||reviews.current.activeCount)return;
  lock.current=true;setImporting(true);setBusy(true);setMsg('');
  try{
   if(syncTask.current){setMsg('Aguardando a consulta automática para iniciar sua importação...');try{await syncTask.current}catch{}}
   if(!mounted.current)return;
   syncLock.current=true;setMsg('Importando produtos dos fornecedores...');
   const r=await call('POST','admin/supplier-integrations/sync',{manual:true},AbortSignal.timeout(310000));
   if(r.busy&&!r.created&&!r.updated&&!r.unchanged&&!r.failed){await load();setMsg('O fornecedor está sendo sincronizado em outra sessão. Aguarde a conclusão e tente novamente.');return;}
   const refreshed=await load();
   if(refreshed)setMsg((r.providers||[]).map(p=>p.name+': '+(p.busy?'em andamento':p.recent?'consulta recente':(p.created||0)+' novo(s), '+(p.updated||0)+' atualizado(s), '+(p.unchanged||0)+' sem alteração'+(p.failed?', '+p.failed+' com falha':''))).join(' · '));
  }catch(e){setMsg(e.message)}
  finally{syncLock.current=false;lock.current=false;setImporting(false);setBusy(false)}
 }
 async function post(action,payload){
  if(lock.current||reviews.current.activeCount)return null;lock.current=true;setBusy(true);setMsg('');
  try{const r=await call('POST','suppliers/'+action,payload);const refreshed=await load();if(refreshed)setMsg('Operação registrada.');await onChanged?.();return r}
  catch(e){setMsg(e.message);return null}finally{lock.current=false;setBusy(false)}
 }
 const categoryFor=s=>classification[s.id]?.category_id??(s.category_id||suggestCategory(s.name,data?.categories||[]));
 async function reviewSubmission(s,decision,note=''){
  if(lock.current||!reviews.current.begin(s.id,s.revision))return;
  request.current++;
  setReviewNotice(prev=>({...prev,[s.id]:{status:'processing',revision:s.revision,text:decision==='approved'?'Aprovando anúncio...':'Rejeitando anúncio...'}}));
  try{
   const payload={id:s.id,decision,note,revision:s.revision};
   if(decision==='approved'){
    payload.slug=slugs[s.id]||'';
    if(s.supplier_id===SNECKERS_SUPPLIER_ID){const t=termsFor(s);const terms=Object.fromEntries(['min','max','handling'].map(k=>[k,t[k]===undefined||t[k]===null||String(t[k]).trim()===''?null:Number(t[k])]));if(!validAcquisitionTerms(terms))throw Error('Informe os prazos reais de aquisição e preparação em dias úteis.');payload.acquisition_terms=terms;}
    if(Object.hasOwn(showcases,s.id+':'+s.revision))payload.showcase_photo_url=showcases[s.id+':'+s.revision];
    if(['youdraw','api'].includes(s.integration_provider)){payload.category_id=categoryFor(s);payload.department=classification[s.id]?.department||s.department||'';}
    payload.prices=Object.fromEntries(s.variants.map(v=>[v.sku,parseRetailPriceCents(prices[s.id+':'+s.revision]?.[v.sku]??(Number.isInteger(v.price_cents)?(v.price_cents/100).toFixed(2):''))]));
   }
   const reviewed=await dispatch.current(async()=>{
    try{return await call('POST','suppliers/admin-review',payload)}catch(error){
     if(error.status&&error.status>=400&&error.status<500)throw error;
     // Transport errors are ambiguous: inspect the committed revision, never blindly repeat the write.
     try{const result=await call('GET','suppliers/admin-review-status?'+new URLSearchParams({id:payload.id,revision:String(payload.revision),decision:payload.decision}));if(result.confirmed)return result;}catch{}
     throw Error('Não foi possível confirmar a análise. Confira o estado do anúncio antes de tentar novamente.');
    }
   });
   const noPhoto=s.variants.some(v=>!String(v.image_url||'').trim());
   const soldOut=s.variants.every(v=>!variantAvailable(v));
   const text=decision==='rejected'?(reviewed.new_variants_rejected?'Novas variações rejeitadas. Anúncio anterior preservado.':'Anúncio rejeitado.'):
    'Anúncio aprovado e publicado.'+(noPhoto?' Foi aplicada a imagem provisória.':'')+
    (soldOut?' Todas as variações estão indisponíveis e não aparecerão na vitrine até a disponibilidade ser confirmada.':'');
   reviews.current.markSuccess(s.id,s.revision);
   if(mounted.current)setReviewNotice(prev=>({...prev,[s.id]:{status:'success',revision:s.revision,text}}));
  }catch(error){
   if(mounted.current)setReviewNotice(prev=>({...prev,[s.id]:{status:'error',revision:s.revision,text:error?.message||'Não foi possível concluir a análise.'}}));
  }finally{
   if(reviews.current.finish(s.id)&&mounted.current){const refreshed=await load();if(refreshed)await onChanged?.();}
  }
 }
 return <div className={groupedStyles.scope} aria-label="Gestão de produtos pendentes">
 {msg&&<p role="status" aria-live="polite" className="notice">{msg}</p>}
 {loading&&!data?<section className="card"><p role="status">Carregando produtos pendentes...</p></section>:!data?<section className="card"><p>Não foi possível carregar as pendências.</p><button type="button" className="btn ghost" onClick={load}>Tentar novamente</button></section>:<><section className="card"><div className="flexrow"><h2>Anúncios para revisão</h2><span className="spacer"/><button type="button" className="btn gold" disabled={busy||importing||reviews.current.activeCount>0} onClick={importAllSuppliers}>{importing?'IMPORTANDO...':'IMPORTAR PRODUTOS'}</button></div>{data.queue.filter(s=>s.status==='pending').length===0&&<p>Nenhum anúncio aguardando.</p>}{data.queue.filter(s=>s.status==='pending').map(s=><div className="card" key={s.id}><div className="flexrow"><b>{s.name}</b><small>{s.business_name} · {({pending:'Aguardando aprovação',approved:'Aprovado',rejected:'Rejeitado',inactive:'Inativo'}[s.status]||s.status)}</small></div><p className="small">{s.description}</p>{s.status==='pending'?<><div className="field"><label>Slug público (opcional)</label><input value={slugs[s.id]||''} placeholder="Gerado automaticamente" onChange={e=>setSlugs(v=>({...v,[s.id]:e.target.value}))}/></div>{['youdraw','api'].includes(s.integration_provider)&&<div className="formgrid"><div className="field"><label>Departamento</label><select value={classification[s.id]?.department||s.department||''} onChange={e=>setClassification(old=>({...old,[s.id]:{...old[s.id],department:e.target.value}}))}><option value="">Selecione</option><option value="masculino">Masculino</option><option value="feminino">Feminino</option><option value="unissex">Unissex</option></select></div><div className="field"><label>Categoria</label><select value={categoryFor(s)} onChange={e=>setClassification(old=>({...old,[s.id]:{...old[s.id],category_id:e.target.value}}))}><option value="">Selecione</option>{(data.categories||[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div></div>}{s.supplier_id===SNECKERS_SUPPLIER_ID&&<div className="formgrid">{[['min','Aquisição mínima'],['max','Aquisição máxima'],['handling','Conferência, embalagem e postagem']].map(([key,label])=><div className="field" key={key}><label htmlFor={'acquisition-'+s.id+'-'+key}>{label}</label><input id={'acquisition-'+s.id+'-'+key} type="number" min="0" step="1" value={termsFor(s)[key]??''} onChange={e=>setAcquisitions(old=>({...old,[s.id]:{...termsFor(s),[key]:e.target.value}}))}/></div>)}</div>}{[...new Map((s.variants||[]).filter(v=>v.acquisition_url).map(v=>[v.acquisition_url,v.label])).entries()].map(([url,label])=><p className="small" key={url}><a href={url} target="_blank" rel="noopener noreferrer">{label} — Conferir produto original</a></p>)}<GroupedReview key={s.id+':'+s.revision} variants={s.variants} prices={prices[s.id+':'+s.revision]||{}} onPrices={patch=>setPrices(old=>({...old,[s.id+':'+s.revision]:{...(old[s.id+':'+s.revision]||{}),...patch}}))}/><ShowcasePhotoPicker variants={s.variants} preference={s.showcase_photo} value={showcases[s.id+':'+s.revision]} onChange={value=>setShowcases(old=>({...old,[s.id+':'+s.revision]:value}))} disabled={busy||reviews.current.blocked(s.id,s.revision)}/><div className="flexrow"><button type="button" className="btn gold" disabled={busy||reviews.current.blocked(s.id,s.revision)} onClick={()=>reviewSubmission(s,'approved')}>{reviewNotice[s.id]?.status==='processing'&&reviewNotice[s.id]?.revision===s.revision?'PROCESSANDO...':'APROVAR E PUBLICAR'}</button><button type="button" className="btn ghost" disabled={busy||reviews.current.blocked(s.id,s.revision)} onClick={()=>{const note=prompt('Motivo da reprovação:');if(note!==null)reviewSubmission(s,'rejected',note)}}>REJEITAR</button></div></>:<p className="small">{s.admin_note||'Análise finalizada.'}</p>}{reviewNotice[s.id]&&<p role="status" aria-live="polite" className="notice">{reviewNotice[s.id].text}</p>}</div>)}{data.queue.some(s=>s.status!=='pending')&&<details><summary>Histórico de análises concluídas</summary>{data.queue.filter(s=>s.status!=='pending').map(s=><div className="card" key={s.id}><div className="flexrow"><b>{s.name}</b><small>{s.business_name} · {({approved:'Aprovado',rejected:'Rejeitado',inactive:'Inativo'}[s.status]||s.status)}</small></div><p className="small">{s.description}</p><p className="small">{s.admin_note||'Análise finalizada.'}</p>{reviewNotice[s.id]&&<p role="status" aria-live="polite" className="notice">{reviewNotice[s.id].text}</p>}</div>)}</details>}</section><section className="card"><h2>Solicitações de alteração de preço do fornecedor</h2>{changes.filter(x=>x.status==='pending').length===0&&<p>Sem solicitações pendentes.</p>}{changes.filter(x=>x.status==='pending').map(c=><div key={c.id} className="rowitems"><span><b>{c.business_name}</b><br/>{c.sku} — {c.label}<br/>Atual: {brl(c.supplier_cost_cents)} → Novo: {brl(c.requested_cost_cents)}<br/><small>Venda: {brl(c.price_cents)}</small></span><div><button className="tiny" disabled={busy||reviews.current.activeCount>0} onClick={()=>post('admin-price-review',{id:c.id,decision:'approved'})}>APROVAR</button> <button className="tiny danger" disabled={busy||reviews.current.activeCount>0} onClick={()=>post('admin-price-review',{id:c.id,decision:'rejected'})}>REJEITAR</button></div></div>)}</section><section className="card"><h2>Associar anúncios antigos a fornecedores</h2><p className="small">Há {data.unlinked_variants} variações sem fornecedor. Os 104 anúncios históricos não são alterados automaticamente.</p><div className="field"><label>Fornecedor</label><select value={supplierId} onChange={e=>setSupplierId(e.target.value)}>{data.suppliers.filter(s=>!s.integration_provider).map(s=><option value={s.id} key={s.id}>{s.business_name}</option>)}</select></div><div className="tablewrap"><table><thead><tr><th>Produto / SKU</th><th>Venda</th><th>Fornecimento R$</th><th>Vincular</th></tr></thead><tbody>{(legacy?.variants||[]).map(v=><tr key={v.variant_id}><td>{v.name} — {v.sku}</td><td>{brl(v.price_cents)}</td><td><input className="form" style={{width:110}} placeholder="Ex.: 80,00" value={legacyCost[v.variant_id]||''} onChange={e=>setLegacyCost(z=>({...z,[v.variant_id]:e.target.value}))}/></td><td><button className="tiny" disabled={busy||reviews.current.activeCount>0||!supplierId} onClick={()=>post('admin-assign-legacy',{supplier_id:supplierId,variant_id:v.variant_id,cost_cents:Math.round(Number(String(legacyCost[v.variant_id]||'').replace(',','.'))*100),stock_mode:'availability'})}>VINCULAR</button></td></tr>)}</tbody></table></div></section></>}
 </div>
}
