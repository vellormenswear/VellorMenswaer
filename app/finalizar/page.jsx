'use client';
import '@/public/vellor-delivery-date.js';
import {canPurchase} from '@/lib/purchase-role.mjs';
import {normalizeRecipientCpf} from '@/lib/youdraw-rules.mjs';
import {useEffect,useState,useRef} from 'react';import Frame from '@/components/Frame';
const brl=n=>Number((n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const trace=(stage,meta)=>{if(typeof window!=='undefined')window.VellorTrace?.event(stage,meta||{})};
const traceOk=(stage,meta)=>{if(typeof window!=='undefined')window.VellorTrace?.success(stage,meta||{})};
const traceError=(stage,code,message,meta)=>{if(typeof window!=='undefined')window.VellorTrace?.error(stage,code,message,meta||{})};
const traceId=()=>typeof window!=='undefined'?window.VellorTrace?.id||null:null;
async function api(path,body,signal){const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});const x=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(x.error||'Falha ao preparar a compra.');e.code=x.code||null;e.status=r.status;throw e;}return x}
export default function Checkout(){const [user,setUser]=useState(null),[ordersOpen,setOrdersOpen]=useState(false),[loading,setLoading]=useState(true),[cart,setCart]=useState([]),[coupon,setCoupon]=useState(''),[quote,setQuote]=useState(null),[addresses,setAddresses]=useState([]),[address,setAddress]=useState(''),[message,setMessage]=useState(''),[errorCode,setErrorCode]=useState(''),[sending,setSending]=useState(false);
 const attemptRef=useRef(null),sendingRef=useRef(false),directRef=useRef(false),metaCheckoutRef=useRef(false);
 const [checkoutPath,setCheckoutPath]=useState('/finalizar');
 const [recipientCpf,setRecipientCpf]=useState('');
 const [shippingService,setShippingService]=useState(null);
 const [baseQuote,setBaseQuote]=useState(null),[quoteError,setQuoteError]=useState(''),[quoteRetry,setQuoteRetry]=useState(0),[quoteLoading,setQuoteLoading]=useState(false);
 useEffect(()=>{
  trace('checkout.opened',{phase:'page_initialized'});let cancelled=false,sessionVerified=false;
  const direct=new URLSearchParams(window.location.search).get('buy')==='1';directRef.current=direct;const destination=direct?'/finalizar?buy=1':'/finalizar';setCheckoutPath(destination);
  try{const saved=JSON.parse((direct?sessionStorage.getItem('vellor-direct-buy'):localStorage.getItem('goston-cart-preview'))||'[]');setCart(Array.isArray(saved)&&(!direct||saved.length===1)?saved:[]);setCoupon(sessionStorage.getItem('pg-goston-cupom')||'')}catch{}
  async function init(){
   try{
    const authResponse=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});
    if(!authResponse.ok){window.location.replace('/conta?next='+encodeURIComponent(destination));return;}
    const session=await authResponse.json();
    if(cancelled)return;
    if(!session.user){window.location.replace('/conta?next='+encodeURIComponent(destination));return;}
    sessionVerified=true;setUser(session.user);if(session.user.affiliate_approved){setCoupon('');try{sessionStorage.removeItem('pg-goston-cupom')}catch{}}traceOk('checkout.auth',{status:'authenticated',session_role:session.user.role});
    const [addressResponse,statusResponse]=await Promise.all([fetch('/api/account/addresses',{cache:'no-store'}),fetch('/api/store/status',{cache:'no-store'})]);
    if(!addressResponse.ok||!statusResponse.ok)throw new Error('Não foi possível carregar os dados do checkout.');
    const [addressesData,statusData]=await Promise.all([addressResponse.json(),statusResponse.json()]);
    if(cancelled)return;
    const list=addressesData.addresses||[];
    setOrdersOpen(Boolean(statusData.orders_open));setAddresses(list);
    const requested=new URLSearchParams(window.location.search).get('address');setAddress(list.find(x=>x.id===requested)?.id||list.find(x=>x.is_default)?.id||list[0]?.id||'');traceOk('checkout.address',{status:list.length?'available':'missing'});
   }catch(e){if(!cancelled){if(!sessionVerified){window.location.replace('/conta?next='+encodeURIComponent(destination));return;}traceError('checkout.address','CHECKOUT_INITIALIZATION_FAILED',e.message);setMessage(e.message||'Erro ao consultar os dados do checkout.');}}
   finally{if(!cancelled)setLoading(false)}
  }
  init();
  return()=>{cancelled=true};
 },[]);
 useEffect(()=>{
  setQuote(null);setQuoteError('');if(!cart.length){setBaseQuote(null);setQuoteLoading(false);return;}
  setQuoteLoading(true);
  let cancelled=false;const controller=new AbortController();
  const timer=setTimeout(async()=>{try{
   trace('checkout.quote.started',{item_count:cart.length});
   const x=await api('checkout/quote',{items:cart,coupon,address_id:address||undefined,...(shippingService?{shipping_service:shippingService}:{}),trace_id:traceId()},controller.signal);
   if(cancelled)return;
   const result={...x.quote,requestCoupon:coupon,requestCart:JSON.stringify(cart),requestAddress:address,requestShippingService:shippingService};setQuote(result);setBaseQuote(result);setMessage('');setErrorCode('');traceOk('checkout.quote.success',{amount_cents:x.quote?.total_cents});
  }catch(e){if(cancelled)return;setQuote(null);setQuoteError(e.message);traceError('checkout.quote.failed',e.code||'QUOTE_FAILED',e.message,{status:e.status});
   if(address){try{const fallback=await api('checkout/quote',{items:cart,coupon,trace_id:traceId()},controller.signal);if(!cancelled)setBaseQuote({...fallback.quote,requestCoupon:coupon,requestCart:JSON.stringify(cart)});}catch{if(!cancelled)setBaseQuote(null);}}
  }finally{if(!cancelled)setQuoteLoading(false)}},350);
  return()=>{cancelled=true;clearTimeout(timer);controller.abort()};
 },[cart,coupon,address,shippingService,quoteRetry]);
 useEffect(()=>{if(metaCheckoutRef.current||!user||!quote?.items?.length||!Number.isSafeInteger(quote.total_cents))return;const items=quote.items;const send=()=>{if(!metaCheckoutRef.current&&window.VellorMeta?.track('InitiateCheckout',{currency:'BRL',value:quote.total_cents/100,content_type:'product',content_ids:items.map(i=>i.sku),contents:items.map(i=>({id:i.sku,quantity:i.qty,item_price:i.unit_cents/100})),num_items:items.reduce((s,i)=>s+i.qty,0)}))metaCheckoutRef.current=true};send();window.addEventListener('vellor:meta-ready',send);return()=>window.removeEventListener('vellor:meta-ready',send)},[user,quote]);
 async function finalize(){if(!ready||sendingRef.current)return;sendingRef.current=true;try{setSending(true);setMessage('');setErrorCode('');trace('checkout.create.started',{item_count:cart.length});
  const fingerprint=JSON.stringify([user.id,address,coupon,...(quote.shipping_options?.selected?['superfrete',quote.shipping_options.selected]:[]),...(directRef.current?['direct']:[]),cart.map(i=>[i.sku,i.size||'',i.qty]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
  let previous=attemptRef.current;try{if(!previous)previous=JSON.parse(sessionStorage.getItem('vellor-checkout-attempt')||'null')}catch{}
  const attempt=previous?.fingerprint===fingerprint?previous:{fingerprint,key:crypto.randomUUID()};attemptRef.current=attempt;try{sessionStorage.setItem('vellor-checkout-attempt',JSON.stringify(attempt))}catch{}
  const r=await api('infinitepay/checkout-create',{items:cart,coupon,address_id:address,...(quote.shipping_options?.selected?{shipping_service:quote.shipping_options.selected}:{}),...(recipientCpf.trim()?{recipient_cpf:recipientCpf}:{}),trace_id:traceId(),idempotency_key:attempt.key,expected_total_cents:quote.total_cents,expected_pix_total_cents:quote.pix_total_cents??quote.total_cents});
  if(!r.checkout_id||!r.checkout_url||r.provider!=='infinitepay')throw new Error('Não foi possível abrir os pagamentos.');
  traceOk('checkout.create.success',{group_count:Number(r.group_count)||0});try{sessionStorage.setItem('vellor-last-checkout-id',r.checkout_id);
  // A compra NÃO foi concluída ainda: o carrinho é preservado até a confirmação de TODOS os pagamentos.
  if(directRef.current)sessionStorage.removeItem('vellor-last-checkout-cart');else sessionStorage.setItem('vellor-last-checkout-cart',localStorage.getItem('goston-cart-preview')||'[]');sessionStorage.setItem('vellor-checkout-attempt',JSON.stringify({...attempt,checkout_id:r.checkout_id}));}catch{}
  if(!/^https:\/\/([a-z0-9-]+\.)*infinitepay\.(io|com\.br)\//i.test(r.checkout_url||''))throw new Error('Link oficial da InfinitePay não foi gerado.');
  window.location.assign(r.checkout_url)
 }catch(e){traceError('checkout.create.failed',e.code||'CHECKOUT_CREATE_FAILED',e.message,{status:e.status});setMessage(e.message);setErrorCode(e.code||'');setSending(false);sendingRef.current=false}}
 const summary=quote||(baseQuote?.requestCart===JSON.stringify(cart)&&baseQuote?.requestCoupon===coupon?baseQuote:null);
 const ready=ordersOpen&&canPurchase(user)&&quote&&quote.requestCoupon===coupon&&quote.requestCart===JSON.stringify(cart)&&quote.requestAddress===address&&quote.requestShippingService===shippingService&&(!quote.shipping_options||Boolean(quote.shipping_options.selected))&&(recipientCpf.trim()?Boolean(normalizeRecipientCpf(recipientCpf)):quote.recipient_cpf_saved===true)&&quote.total_cents!==null&&address&&cart.length>0&&!sending;
 return <Frame user={user}><main className="page checkoutbox"><h1>Finalizar pedido · VellorWear</h1>{!loading&&user&&!ordersOpen&&<div className="notice"><b>Finalização temporariamente indisponível.</b> Você pode conferir produtos e manter seu carrinho.</div>}{message&&<p role="alert" className="notice error">{message}{errorCode&&<span className="small"> · Código: {errorCode}</span>} · Rastreamento: <code>{traceId()||'indisponivel'}</code></p>}
 {loading?<p>Carregando...</p>:!user?<section className="card"><h2>Identifique-se</h2><p>Entre ou crie sua conta para salvar o pedido e receber atualizações.</p><a className="btn gold" href={"/conta?next="+encodeURIComponent(checkoutPath)}>ENTRAR / CADASTRAR</a></section>:!canPurchase(user)?<p className="notice">Esta conta não está autorizada a realizar compras.</p>:<><section className="card"><h2>Endereço de entrega</h2>{addresses.length?<><div className="field"><label>Escolha seu endereço</label><select value={address} onChange={e=>{setAddress(e.target.value);setShippingService(null);setRecipientCpf('');trace('checkout.address',{status:'selected'})}}>{addresses.map(a=><option key={a.id} value={a.id}>{a.label||'Endereço'} — {a.recipient} — {a.street}, {a.number} — {a.city}/{a.state}</option>)}</select></div>{address&&<div className="field"><label htmlFor="recipient-cpf">CPF do destinatário (obrigatório)</label><input id="recipient-cpf" required={!quote?.recipient_cpf_saved} inputMode="numeric" maxLength={14} autoComplete="off" value={recipientCpf} placeholder={quote?.recipient_cpf_saved?'CPF já cadastrado':'000.000.000-00'} onChange={e=>{setRecipientCpf(e.target.value);attemptRef.current=null;try{sessionStorage.removeItem('vellor-checkout-attempt')}catch{}}}/></div>}<p className="small">O endereço selecionado será registrado na tentativa de pagamento e no pedido somente após a aprovação.</p></>:<p>Você ainda não tem endereço cadastrado. <a href={"/conta?tab=enderecos&next="+encodeURIComponent(checkoutPath)}>Cadastrar endereço</a>.</p>}</section>

 {address&&(quote?.shipping_options||quoteError)&&<section className="card"><h2>Frete</h2>{quoteError?<p role="alert" className="notice error">{quoteError} <button type="button" className="btn" disabled={quoteLoading||sending} onClick={()=>setQuoteRetry(n=>n+1)}>Tentar novamente</button></p>:quote.shipping_options.options.map(o=><label className="rowitems" key={o.service_id}><span><input type="radio" name="shipping-service" checked={quote.shipping_options.selected===o.service_id} onChange={()=>setShippingService(o.service_id)} disabled={sending}/> {o.service_name} · {globalThis.VellorDeliveryDate(o.delivery_days_min,o.delivery_days_max)}</span><b>{o.shipping_cents===0?'Grátis':brl(o.shipping_cents)}</b></label>)}</section>}
 <section className="card"><h2>Resumo dos itens</h2>{summary?.items?.map((i,n)=><div className="rowitems" key={n}><span>{i.name} — {i.variant}<br/><small>{i.size||'Sem tamanho'} · {i.qty} un. · {i.sku}</small></span><div><b>{brl(i.line_cents)}</b>{quote&&quote.affiliate_approved&&i.affiliate_original===true&&<span style={{display:'block',color:'#17683b',fontWeight:600}}>Afiliados: {brl(i.unit_cents-Math.floor(i.unit_cents/10))} / un.</span>}</div></div>)||<p>{quoteLoading?'Carregando preços oficiais...':quoteError?'Não foi possível carregar os preços oficiais. Tente novamente.':'Aguardando preços oficiais.'}</p>}{coupon&&<p className="small">Cupom: {coupon}{quote&&!quote.coupon?' (não aplicado)':quote?.coupon?.card_only?' (cartão)':''} · <a href="/#carrinho">Editar no carrinho</a></p>}<p>Subtotal: {summary?brl(summary.subtotal_cents):'A confirmar'}<br/>{quote?.affiliate_approved?'Desconto de afiliado':'Desconto'}: {summary?brl(summary.discount_cents):'A confirmar'}<br/>Frete: {quote?.requires_shipping_quote?(quote.shipping_cents===null?'A calcular':quote.shipping_cents===0?'Grátis':brl(quote.shipping_cents)):quote?'incluído no preço':'A confirmar'}{quote?.delivery_days_min!=null?<><br/>{globalThis.VellorDeliveryDate(quote.delivery_days_min,quote.delivery_days_max)}</>:quote?.delivery_days!=null&&<><br/>{globalThis.VellorDeliveryDate(quote.delivery_days)}</>}<br/><b>Total: {!quote||quote.total_cents===null?'A confirmar':brl(quote.total_cents)}</b>{quote?.pix_total_cents<quote?.total_cents&&<><br/><b>Total no Pix: {brl(quote.pix_total_cents)}</b></>}</p><p className="help">Preços e descontos são validados no servidor. Pagamento processado pela InfinitePay. Seu pedido será confirmado após a aprovação oficial do pagamento. A VELLOR providencia o envio em até 3 dias após a confirmação; o prazo de entrega varia conforme o produto e o endereço. Confira nossas políticas de entrega, trocas e devoluções.</p><p className="small">Antes de pagar, leia <a href="/entregas">Entrega e prazos</a>, <a href="/trocas-e-devolucoes">Trocas e devoluções</a> e <a href="/termos-de-compra">Termos de compra</a>.</p><button className="btn gold" disabled={!ready} onClick={finalize}>{sending?'PREPARANDO CHECKOUT...':'CONTINUAR PARA PAGAMENTO'}</button>{!ready&&!sending&&<p className="small">{!ordersOpen?'Finalização temporariamente indisponível.':!address?'Cadastre ou selecione o endereço de entrega.':!cart.length?'Seu carrinho está vazio.':!quote?(quoteError?'Consulte o frete novamente.':'Aguardando a confirmação dos valores.'):!(recipientCpf.trim()?normalizeRecipientCpf(recipientCpf):quote.recipient_cpf_saved)?'Informe um CPF válido do destinatário.':''}</p>}</section></>}</main></Frame>
}
