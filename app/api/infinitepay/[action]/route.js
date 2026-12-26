import {isLocalDelivery,localDeliveryTerms} from '@/lib/local-delivery.mjs';
import {isSneckersWatch} from '@/lib/superfrete-config.mjs';
import {isSneckers,acquisitionTerms} from '@/lib/superfrete-checkout.mjs';
import {applyProviderFreight} from '@/lib/youdraw-checkout.mjs';
import {buildYouDrawOrder} from '@/lib/youdraw-fulfillment.mjs';
import {normalizeRecipientCpf} from '@/lib/youdraw-rules.mjs';
import {recipientSnapshot} from '@/lib/address-recipient.mjs';
import {CAMPAIGN_JOIN,CAMPAIGN_PRICE,promoGroupSafe,CAMPAIGN_PIX_JOIN,CAMPAIGN_PIX_PRICE,pixPlan,CAMPAIGN_MARGIN_EXCEPTION} from '@/lib/campaign-pricing.mjs';
import {sql,transaction} from '@/lib/db';
import {approvedAffiliate} from '@/lib/affiliate-service';
import {affiliateOriginal} from '@/lib/affiliate-rules.mjs';
import {quoteCart,computeDiscount} from '@/lib/commerce';
import {readQuantityRule,planQuantityDiscount,quantityPlanSignature} from '@/lib/quantity-discount.mjs';
import {canPurchase} from '@/lib/purchase-role.mjs';
import {requireUser} from '@/lib/auth';
import {ok,fail,ensure,body,originGuard,HttpError,uuid} from '@/lib/http';
import {randomUUID} from 'node:crypto';
import {checkoutRequestHash,couponHasCapacity} from '@/lib/checkout-attempt.mjs';
import {validateReservedQuote} from '@/lib/checkout-consistency.mjs';
import {CATALOG_FROM,CATALOG_WHERE} from '@/lib/catalog-query.mjs';
import {infinitepayApi,infinitepayLink} from '@/lib/infinitepay-api';
import {infinitepayReady,buildInfinitepayCheckout,safeInfiniteRef} from '@/lib/infinitepay.mjs';
import {reconcileInfinitepayBatch} from '@/lib/infinitepay-reconcile';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
async function customer(req){const u=await requireUser(req);ensure(canPurchase(u),'Conta não autorizada a realizar compras.',403);return u}
async function createCheckout(batch,u){
 const existing=await sql('SELECT * FROM infinitepay_checkout_batches WHERE checkout_batch_id=$1 AND customer_id=$2',[batch,u.id]);
 if(existing.rowCount){const current=existing.rows[0];ensure(current.status==='pending'&&current.checkout_url,current.status==='creating'?'Criação da cobrança ainda não confirmada. Não gere outra cobrança; consulte o atendimento.':'Checkout encerrado. Consulte seus pedidos.',409);const valid=await sql("SELECT 1 FROM supplier_order_groups WHERE checkout_batch_id=$1 AND customer_id=$2 AND payment_status='pending' AND order_id IS NULL AND checkout_expires_at>now() LIMIT 1",[batch,u.id]);ensure(valid.rowCount,'Checkout expirado.',409);return{checkout_url:current.checkout_url,checkout_id:batch}}
 const groups=await sql("SELECT g.* FROM supplier_order_groups g WHERE g.checkout_batch_id=$1 AND g.customer_id=$2 AND g.payment_status='pending' AND g.order_id IS NULL ORDER BY g.id",[batch,u.id]);
 ensure(groups.rowCount&&groups.rows.every(g=>new Date(g.checkout_expires_at)>new Date()),'Checkout expirado ou itens indisponiveis.',409);
 // A retry without an already-issued link must meet the same CPF requirement.
 for(const group of groups.rows){const recipient=group.recipient_snapshot;ensure(uuid(recipient?.id),'Informe um CPF válido do destinatário antes de gerar o pagamento.',400);const document=(await sql('SELECT d.cpf FROM youdraw_recipient_documents d JOIN addresses a ON a.id=d.address_id WHERE d.address_id=$1 AND d.recipient_name=$2 AND a.user_id=$3',[recipient.id,recipient.recipient,u.id])).rows[0];ensure(normalizeRecipientCpf(document?.cpf),'Informe um CPF válido do destinatário antes de gerar o pagamento.',400);}
 const info=buildInfinitepayCheckout(groups.rows,{batchId:batch,site:process.env.SITE_URL.replace(/\/$/,''),
  expiresAt:groups.rows[0].checkout_expires_at});
 // Reserva idempotente ANTES da chamada externa: dois requests simultaneos
 // nao podem criar dois links diferentes para o mesmo lote.
 const reserved=await sql("INSERT INTO infinitepay_checkout_batches(checkout_batch_id,customer_id,order_nsu,total_cents,supplier_cents,status) VALUES($1,$2,$3,$4,$5,'creating') ON CONFLICT(checkout_batch_id) DO NOTHING RETURNING checkout_batch_id",
  [batch,u.id,batch,info.total_cents,info.supplier_cents]);
 if(!reserved.rowCount){
  const old=await sql('SELECT checkout_url,status FROM infinitepay_checkout_batches WHERE checkout_batch_id=$1 AND customer_id=$2',[batch,u.id]);
  ensure(old.rowCount&&old.rows[0].status==='pending'&&old.rows[0].checkout_url,
   'Checkout em preparacao; nao gere outra cobranca para este carrinho.',409);
  return {checkout_url:old.rows[0].checkout_url,checkout_id:batch};
 }
 // Falhas de rede podem deixar status=creating. Nao gerar novamente:
 // a InfinitePay nao permite recuperar ou cancelar links por order_nsu.
 let url;
 try{const result=await infinitepayApi('/links',{handle:process.env.INFINITEPAY_HANDLE,...info.payload});url=infinitepayLink(result);ensure(url,'InfinitePay nao retornou URL de checkout valida.',502);}catch(e){throw new HttpError(503,'Não foi possível confirmar a criação da cobrança. A tentativa foi preservada. Não gere outro pagamento; consulte o atendimento.');}
 await transaction(async c=>{
  const row=await c.query("UPDATE infinitepay_checkout_batches SET checkout_url=$1,status='pending',updated_at=now() WHERE checkout_batch_id=$2 AND customer_id=$3 AND status='creating' RETURNING checkout_batch_id",
   [url,batch,u.id]);
  ensure(row.rowCount,'Checkout alterado durante a criacao.',409);
  await c.query("UPDATE supplier_order_groups SET checkout_url=$1,updated_at=now() WHERE checkout_batch_id=$2 AND customer_id=$3 AND payment_status='pending'",[url,batch,u.id]);
 });
 return {checkout_url:url,checkout_id:batch};
}
export async function GET(req,{params}){try{
 const {action}=await params;ensure(action==='groups','Rota invalida.',404);const u=await customer(req);
 const q=new URL(req.url).searchParams;let batch=q.get('checkout_id');
 if(!batch&&uuid(q.get('order_id'))){const r=await sql('SELECT checkout_batch_id FROM supplier_order_groups WHERE order_id=$1 AND customer_id=$2 LIMIT 1',[q.get('order_id'),u.id]);batch=r.rows[0]?.checkout_batch_id}
 ensure(uuid(batch),'Checkout invalido.',400);
 const r=await sql('SELECT g.id,g.order_id,g.checkout_batch_id,g.amount_cents,g.payment_status,g.fulfillment_status,b.checkout_url,g.tracking_code,g.carrier,g.created_at,g.checkout_expires_at,o.order_number FROM supplier_order_groups g LEFT JOIN orders o ON o.id=g.order_id LEFT JOIN infinitepay_checkout_batches b ON b.checkout_batch_id=g.checkout_batch_id AND b.customer_id=g.customer_id WHERE g.checkout_batch_id=$1 AND g.customer_id=$2 ORDER BY g.created_at,g.id',[batch,u.id]);
 ensure(r.rowCount,'Nenhuma tentativa encontrada.',404);
 let meta_purchase=null;
 if(r.rows.every(g=>g.payment_status==='approved'&&g.order_id)&&req.headers.get('cookie')?.split(';').some(v=>v.trim()==='vellor_marketing_consent=accepted')){try{const m=await sql("SELECT b.paid_at,b.total_cents,i.sku_snapshot,i.quantity,i.unit_price_cents FROM infinitepay_checkout_batches b JOIN supplier_order_groups g ON g.checkout_batch_id=b.checkout_batch_id JOIN order_items i ON i.order_id=g.order_id WHERE b.checkout_batch_id=$1 AND b.customer_id=$2 AND b.status='approved' AND b.paid_at>now()-interval '24 hours'",[batch,u.id]);if(m.rows.length){meta_purchase={event_id:'purchase-'+batch,currency:'BRL',value:Number(m.rows[0].total_cents)/100,content_type:'product',content_ids:[...new Set(m.rows.map(i=>i.sku_snapshot))],contents:m.rows.map(i=>({id:i.sku_snapshot,quantity:i.quantity,item_price:i.unit_price_cents/100})),num_items:m.rows.reduce((s,i)=>s+Number(i.quantity),0)};}}catch{ /* Analytics must never block the checkout. */ }}
 return ok({checkout_id:batch,groups:r.rows,provider:'infinitepay',mode:'real_disabled_by_default',meta_purchase});
 }catch(e){return fail(e)}}
export async function POST(req,{params}){try{
 originGuard(req);const {action}=await params;const u=await customer(req);
 const x=await body(req,120000);
 if(action==='recheck-payment'){
  ensure(uuid(x.checkout_id),'Identificador invalido.',400);
  const found=await sql('SELECT status,transaction_nsu,invoice_slug FROM infinitepay_checkout_batches WHERE checkout_batch_id=$1 AND customer_id=$2',[x.checkout_id,u.id]);
  ensure(found.rowCount,'Checkout nao pertence ao cliente.',403);const current=found.rows[0];
  if(current.status==='approved')return ok({result:'ALREADY_APPROVED',confirmed:true});
  if(current.status==='refunded')return ok({result:'ALREADY_REFUNDED',confirmed:false});
  const transactionNsu=current.transaction_nsu||x.transaction_nsu,slug=current.invoice_slug||x.slug;
  if(!transactionNsu||!slug)return ok({result:'AWAITING_PROVIDER_REFERENCES',confirmed:false});
  ensure(safeInfiniteRef(transactionNsu)&&safeInfiniteRef(slug),'Referencias invalidas.',400);return ok(await reconcileInfinitepayBatch(x.checkout_id,{transaction_nsu:transactionNsu,invoice_slug:slug}));
 }
 // Confirmar uma venda ja realizada continua possivel, mesmo que o checkout comercial seja desligado.
 ensure(infinitepayReady(process.env,u),'Checkout InfinitePay bloqueado ate homologacao.',503);
 if(action==='retry-checkout'){
  ensure(uuid(x.checkout_id),'Identificador invalido.',400);
  return ok(await createCheckout(x.checkout_id,u));
 }
 ensure(action==='checkout-create','Ação desconhecida.',404);
 ensure(uuid(x.address_id),'Endereco invalido.',400);
 ensure(uuid(x.idempotency_key),'Atualize a página para iniciar uma tentativa de pagamento válida.',400);
 ensure(Number.isSafeInteger(x.expected_total_cents)&&x.expected_total_cents>=100,'Atualize a cotação para confirmar o valor da compra.',400);
 let requestHash;try{requestHash=checkoutRequestHash(x)}catch{throw new HttpError(400,'Carrinho inválido.');}
 const addr=await sql('SELECT * FROM addresses WHERE id=$1 AND user_id=$2',[x.address_id,u.id]);
 ensure(addr.rowCount,'Endereco nao encontrado.',404);
 const recipient=recipientSnapshot(addr.rows[0],u.full_name);
 const saved=(await sql('SELECT cpf FROM youdraw_recipient_documents WHERE address_id=$1 AND recipient_name=$2',[recipient.id,recipient.recipient])).rows[0];
 const recipientCpf=normalizeRecipientCpf(x.recipient_cpf??saved?.cpf);
 ensure(recipientCpf,'Informe um CPF válido do destinatário.',400);
 const prior=await sql('SELECT checkout_batch_id,request_hash FROM checkout_attempts WHERE customer_id=$1 AND idempotency_key=$2',[u.id,x.idempotency_key]);
 if(prior.rowCount){const row=prior.rows[0];ensure(row.request_hash===requestHash,'A tentativa pertence a outro carrinho. Atualize os dados.',409);const created=await createCheckout(row.checkout_batch_id,u);return ok({...created,provider:'infinitepay',mode:'real_disabled_by_default'});}
 const quote=await quoteCart(x.items,x.coupon,{includeInternal:true,address:recipient,userId:u.id,shippingService:x.shipping_service});
 ensure((x.expected_pix_total_cents??quote.total_cents)===quote.pix_total_cents,'Desconto Pix alterado. Atualize a cotação.',409);
 ensure(quote.total_cents===x.expected_total_cents,'O valor da compra mudou. Atualize a cotação antes de pagar.',409);
 ensure(quote.items.length&&quote.items.length<=60&&Number.isSafeInteger(quote.shipping_cents)&&quote.shipping_cents>=0,'Itens ou frete invalidos.',409);
 const ids=quote.items.map(i=>i.variant_id);
 const found=await sql('SELECT v.id,v.supplier_cost_cents,p.supplier_id,p.category_id,s.status,v.stock_mode,v.stock,v.supplier_available,v.preparation_days,v.delivery_days_min,v.delivery_days_max,s.integration_provider,yr.external_sku AS source_sku FROM product_variants v JOIN products p ON p.id=v.product_id JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN youdraw_variant_refs yr ON yr.variant_id=v.id WHERE v.id=ANY($1::uuid[])',[ids]);
 const byId=new Map(found.rows.map(v=>[v.id,v]));const grouped=new Map();
 for(const item of quote.items){
  const v=byId.get(item.variant_id);
  ensure(v?.supplier_id&&v.status==='active'&&v.supplier_available&&Number.isSafeInteger(v.supplier_cost_cents)&&v.supplier_cost_cents>0,'Fornecedor sem cadastro ou produto indisponivel.',409);
  ensure(item.affiliate_original===affiliateOriginal(v)&&item.sneckers_watch===isSneckersWatch(v),'Elegibilidade do produto alterada. Atualize a cotação.',409);
  const g=grouped.get(v.supplier_id)||{supplier_id:v.supplier_id,integration_provider:v.integration_provider,items:[],subtotal:0,cost:0};
  const yd=v.integration_provider==='youdraw',freight=quote._shipping_by_supplier[v.supplier_id];
  if(yd)ensure(v.source_sku&&v.source_sku===item.source_sku&&freight,'Cotação do frete alterada. Atualize a página.',409);
  if(isSneckers(g))ensure(freight?.superfrete,'Selecione o frete antes de pagar.',409);
  g.items.push({...item,...(isSneckers(g)?{superfrete:freight.superfrete}:{}),cost_cents:v.supplier_cost_cents,stock_mode:'availability',preparation_days:yd?null:v.preparation_days||2,delivery_days_min:yd?freight.delivery_days:v.delivery_days_min||5,delivery_days_max:yd?freight.delivery_days:v.delivery_days_max||15});
  g.subtotal+=item.line_cents;g.cost+=v.supplier_cost_cents*item.qty;grouped.set(v.supplier_id,g);
 }
 const basePlan=planQuantityDiscount([...grouped.values()],quote._quantity_rule,computeDiscount(quote.subtotal_cents,quote._coupon_candidate),Boolean(quote._coupon_candidate),{affiliatePurchase:quote._affiliate_approved});
 const plan=applyProviderFreight(basePlan,quote._shipping_by_supplier);
 const list=plan.groups;
 ensure(plan.discount_cents===quote.discount_cents&&plan.pix_total_cents===quote.pix_total_cents,'Desconto alterado. Atualize a cotação.',409);
 ensure(list.every(g=>g.total>g.cost&&(!g.items.some(i=>i.promotion_discount_cents>0)||promoGroupSafe(g.total,g.cost,g.items,g.discount)))&&list.length<=20,'Valor insuficiente para os fornecedores e taxas.',409);
 ensure(quote.total_cents-pixPlan(list).floor===quote.pix_total_cents,'Desconto Pix alterado. Atualize a cotação.',409);
 const batch=randomUUID();
 const reservedBatch=await transaction(async c=>{
  const attempt=await c.query('INSERT INTO checkout_attempts(customer_id,idempotency_key,checkout_batch_id,request_hash) VALUES($1,$2,$3,$4) ON CONFLICT(customer_id,idempotency_key) DO NOTHING RETURNING checkout_batch_id',[u.id,x.idempotency_key,batch,requestHash]);
  if(!attempt.rowCount){const existing=await c.query('SELECT checkout_batch_id,request_hash FROM checkout_attempts WHERE customer_id=$1 AND idempotency_key=$2',[u.id,x.idempotency_key]);ensure(existing.rows[0]?.request_hash===requestHash,'A tentativa pertence a outro carrinho.',409);return existing.rows[0].checkout_batch_id;}
  await c.query('SELECT pg_advisory_xact_lock_shared(8033340)');
  const locked=await c.query(`SELECT v.id,p.id AS product_id,v.sku,v.label,v.sizes,(${CAMPAIGN_PRICE}) AS price_cents,(${CAMPAIGN_PIX_PRICE}) AS pix_unit_cents,${CAMPAIGN_MARGIN_EXCEPTION} AS christmas_margin_exception,v.supplier_cost_cents,v.stock,v.stock_mode,v.supplier_available,v.active,v.preparation_days,v.delivery_days_min,v.delivery_days_max,p.supplier_id,p.category_id,p.name,s.integration_provider,yr.external_sku AS source_sku ${CATALOG_FROM} LEFT JOIN youdraw_variant_refs yr ON yr.variant_id=v.id LEFT JOIN users su ON su.id=s.user_id ${CAMPAIGN_JOIN} ${CAMPAIGN_PIX_JOIN} WHERE ${CATALOG_WHERE} AND (s.integration_provider='youdraw' OR (su.id IS NOT NULL AND su.suspended_at IS NULL AND su.launch_archived_at IS NULL)) AND v.id=ANY($1::uuid[]) ORDER BY v.id FOR UPDATE OF v FOR SHARE OF p,s`,[ids]);
  const conventional=[...grouped.values()].filter(g=>g.integration_provider!=='youdraw').map(g=>g.supplier_id);
  if(conventional.length){const owners=await c.query("SELECT su.id FROM suppliers s JOIN users su ON su.id=s.user_id WHERE s.id=ANY($1::uuid[]) AND su.suspended_at IS NULL AND su.launch_archived_at IS NULL FOR SHARE OF su",[conventional]);ensure(owners.rowCount===conventional.length,'Fornecedor indisponível.',409);}
  ensure(validateReservedQuote(list,locked.rows),'Produto, preço, custo ou disponibilidade mudou. Atualize a cotação antes de pagar.',409);
  for(const g of list.filter(isSneckers)){const current=isLocalDelivery(g.items[0].superfrete)?localDeliveryTerms(g.items):await acquisitionTerms((q,p)=>c.query(q,p),g.items,{lock:true});ensure(JSON.stringify(current)===JSON.stringify(g.items[0].superfrete.terms),'Prazo de aquisição alterado. Atualize a cotação.',409);}
  const fresh=new Map(locked.rows.map(v=>[v.id,v]));ensure(quote.items.every(i=>i.affiliate_original===affiliateOriginal(fresh.get(i.variant_id))&&i.sneckers_watch===isSneckersWatch(fresh.get(i.variant_id))&&Boolean(i.christmas_margin_exception)===Boolean(fresh.get(i.variant_id)?.christmas_margin_exception)),'Elegibilidade do produto alterada. Atualize a cotação.',409);const quantities=new Map();
  for(const item of quote.items)quantities.set(item.variant_id,(quantities.get(item.variant_id)||0)+item.qty);
  for(const [id,n] of quantities){
   const v=fresh.get(id);ensure(v?.supplier_available&&v.active,'Produto indisponivel.',409);
  }
  let coupon=null;
  if(quote._coupon_candidate){
   coupon=(await c.query('SELECT id,active,discount_type,amount,max_uses,used_count,min_subtotal_cents,starts_at,expires_at FROM coupons WHERE id=$1 FOR UPDATE',[quote._coupon_candidate.id])).rows[0];
   ensure(coupon?.active&&(!coupon.starts_at||new Date(coupon.starts_at)<=new Date())&&(!coupon.expires_at||new Date(coupon.expires_at)>new Date())&&quote.subtotal_cents>=coupon.min_subtotal_cents,'Cupom indisponível.',409);
   if(quote.coupon){
   const held=(await c.query("SELECT COUNT(DISTINCT checkout_batch_id)::int AS n FROM supplier_order_groups WHERE coupon_id=$1 AND payment_status='pending' AND order_id IS NULL AND checkout_expires_at>now()",[coupon.id])).rows[0].n;
   ensure(couponHasCapacity(coupon,held),'Limite de utilização do cupom atingido. Tente novamente após a expiração de outras reservas.',409);
   }
  }
  const liveAffiliate=await approvedAffiliate(u.id,(q,p)=>c.query(q,p),{lock:true});ensure(liveAffiliate===quote._affiliate_approved,'Desconto alterado. Atualize a cotação.',409);
  const liveAffiliateCoupon=coupon?Boolean((await c.query("SELECT 1 FROM affiliate_accounts WHERE coupon_id=$1 AND status='approved'",[coupon.id])).rowCount):false;ensure(liveAffiliateCoupon===quote._affiliate_coupon,'Cupom alterado. Atualize a cotação.',409);
  const liveRule=await readQuantityRule((q,p)=>c.query(q,p));const freshRule=liveAffiliate||liveAffiliateCoupon?{...liveRule,enabled:false}:liveRule;
  const freshPlan=planQuantityDiscount([...grouped.values()],freshRule,computeDiscount(quote.subtotal_cents,coupon),Boolean(coupon),{affiliatePurchase:liveAffiliate});
  ensure(quantityPlanSignature(basePlan)===quantityPlanSignature(freshPlan),'Desconto alterado. Atualize a cotação.',409);
  await c.query('INSERT INTO youdraw_recipient_documents(address_id,recipient_name,cpf) VALUES($1,$2,$3) ON CONFLICT(address_id) DO UPDATE SET recipient_name=EXCLUDED.recipient_name,cpf=EXCLUDED.cpf,updated_at=now()',[recipient.id,recipient.recipient,recipientCpf]);
  for(const g of list){
   const r=await c.query("INSERT INTO supplier_order_groups(checkout_batch_id,customer_id,recipient_snapshot,items_snapshot,subtotal_cents,discount_cents,coupon_id,coupon_code_snapshot,checkout_expires_at,supplier_id,amount_cents,supplier_amount_cents,marketplace_fee_cents,preparation_days,delivery_days_min,delivery_days_max,shipping_cents,supplier_shipping_cents) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '2 hours',$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id",
    [batch,u.id,JSON.stringify(recipient),JSON.stringify(g.items),g.subtotal,g.discount,quote.coupon?.id||null,quote.coupon?.code||null,g.supplier_id,g.total,g.cost,g.total-g.cost,g.integration_provider==='youdraw'||isSneckers(g)?null:Math.max(...g.items.map(i=>i.preparation_days)),isSneckers(g)?quote._shipping_by_supplier[g.supplier_id].delivery_days_min:Math.max(...g.items.map(i=>i.delivery_days_min)),isSneckers(g)?quote._shipping_by_supplier[g.supplier_id].delivery_days_max:Math.max(...g.items.map(i=>i.delivery_days_max)),g.shipping_cents||0,g.supplier_shipping_cents||0]);
   if(g.integration_provider==='youdraw'){const groupId=r.rows[0].id;let payload;try{payload=buildYouDrawOrder({externalReference:'vellor-'+groupId,recipient,cpf:recipientCpf,email:u.email,phone:recipient.phone||u.phone,lines:g.items});}catch{throw new HttpError(400,'Revise o CPF e endereço do destinatário.');}
    await c.query('INSERT INTO youdraw_checkout_payloads(group_id,request_payload) VALUES($1,$2::jsonb)',[groupId,JSON.stringify(payload)]);
   }
  }
  return batch;
 });
 const created=await createCheckout(reservedBatch,u);
 return ok({checkout_id:reservedBatch,checkout_url:created.checkout_url,provider:'infinitepay',mode:'real_disabled_by_default'},201);
 }catch(e){return fail(e)}}
