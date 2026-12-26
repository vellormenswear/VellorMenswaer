import {SNECKERS_SUPPLIER_ID} from '@/lib/superfrete-config.mjs';
import {after} from 'next/server';
import {scheduleMetaPurchase} from '@/lib/meta-purchase';
import {runYouDrawJobs} from '@/lib/youdraw-runner';
import {randomUUID} from 'node:crypto';
import {pixPlan,allocatePixDiscount} from '@/lib/campaign-pricing.mjs';
import {sql,transaction} from '@/lib/db';
import {ensure} from '@/lib/http';
import {infinitepayApi} from '@/lib/infinitepay-api';
import {verifiedInfinitepayPayment,safeInfiniteRef} from '@/lib/infinitepay.mjs';
import {couponHasCapacity} from '@/lib/checkout-attempt.mjs';
import {couponUsedForPayment} from '@/lib/quantity-discount.mjs';
import {paymentRequiresReview} from '@/lib/payment-lifecycle.mjs';
const moneyCents=n=>Math.round(Number(n)*100);
function scheduleYouDraw(batchId){after(async()=>{try{await runYouDrawJobs({batchId,force:true})}catch{console.warn('[youdraw] paid-order reconciliation pending')}});}

export async function reconcileInfinitepayBatch(batchId,refs){
 const r=await sql('SELECT * FROM infinitepay_checkout_batches WHERE checkout_batch_id=$1',[batchId]);
 ensure(r.rowCount===1,'Checkout nao encontrado.',404);
 const batch=r.rows[0];
 if(batch.status==='approved'){scheduleMetaPurchase(batchId);scheduleYouDraw(batchId);return {result:'ALREADY_APPROVED',confirmed:true};}
 if(batch.status==='refunded')return {result:'ALREADY_REFUNDED',confirmed:false};
 const transactionNsu=String(refs?.transaction_nsu||batch.transaction_nsu||'');
 const slug=String(refs?.invoice_slug||batch.invoice_slug||'');
 ensure(safeInfiniteRef(transactionNsu)&&safeInfiniteRef(slug),'Referencias InfinitePay invalidas.',400);
 if(batch.transaction_nsu&&batch.transaction_nsu!==transactionNsu)return {result:'TRANSACTION_MISMATCH',confirmed:false};
 if(batch.invoice_slug&&batch.invoice_slug!==slug)return {result:'INVOICE_MISMATCH',confirmed:false};
 const paid=await infinitepayApi('/payment_check',{handle:process.env.INFINITEPAY_HANDLE,order_nsu:batch.order_nsu,transaction_nsu:transactionNsu,slug});
 const snapshot=(await sql('SELECT * FROM supplier_order_groups WHERE checkout_batch_id=$1 ORDER BY id',[batchId])).rows;
 const pix=paid?.capture_method==='pix'&&snapshot.length?pixPlan(snapshot):{floor:0,ceil:0};
 if(!verifiedInfinitepayPayment(paid,batch.total_cents,pix))return {result:'AWAITING_PAYMENT',confirmed:false};
 const paidId=transactionNsu;
 const result=await transaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock_shared(8033340)');
  const current=(await c.query('SELECT * FROM infinitepay_checkout_batches WHERE checkout_batch_id=$1 FOR UPDATE',[batchId])).rows[0];
  ensure(current,'Checkout nao encontrado.',404);
  if(current.status==='approved')return {result:'ALREADY_APPROVED',confirmed:true};
  if(current.status==='refunded')return {result:'ALREADY_REFUNDED',confirmed:false};
  ensure(['creating','pending','failed'].includes(current.status),'Checkout encerrado.',409);
  ensure(!current.transaction_nsu||current.transaction_nsu===paidId,'Transacao divergente.',409);
  ensure(!current.invoice_slug||current.invoice_slug===slug,'Fatura divergente.',409);
  const groups=(await c.query('SELECT * FROM supplier_order_groups WHERE checkout_batch_id=$1 ORDER BY id FOR UPDATE',[batchId])).rows;
  ensure(groups.length>0&&groups.every(g=>!g.order_id&&(g.payment_status==='pending'||(current.status==='failed'&&g.payment_status==='rejected'))),'Grupos de pagamento inconsistentes.',409);
  const requiresReview=paymentRequiresReview(current.status,groups,Date.now());
  ensure(groups.reduce((s,g)=>s+g.amount_cents,0)===current.total_cents,'Total divergente no banco.',409);
  const plan=paid.capture_method==='pix'?pixPlan(groups):null;
  const pixDiscount=plan?.bps?current.total_cents-Number(paid.paid_amount):0;
  const savings=plan?allocatePixDiscount(plan,pixDiscount):new Map();
  for(const g of groups)ensure(Array.isArray(g.items_snapshot)&&g.items_snapshot.length>0,'Pedido sem itens.',409);
  const eligibility=await c.query("SELECT 1 FROM users WHERE id=$1 AND launch_archived_at IS NULL",[current.customer_id]);
  const allVariantIds=[...new Set(groups.flatMap(g=>g.items_snapshot.map(i=>i.variant_id)))];
  const saleable=await c.query("SELECT v.id FROM product_variants v JOIN products p ON p.id=v.product_id JOIN suppliers s ON s.id=p.supplier_id WHERE v.id=ANY($1::uuid[]) AND p.launch_archived_at IS NULL AND s.launch_archived_at IS NULL AND COALESCE(p.supplier_listing_status,'approved')='approved' AND v.supplier_retired_at IS NULL",[allVariantIds]);
  const couponIds=[...new Set(groups.filter(g=>couponUsedForPayment(g,paid.capture_method)).map(g=>g.coupon_id))];
  ensure(couponIds.length<=1,'Cupons inconsistentes no lote.',409);
  let couponOk=true;
  if(couponIds.length){const coupon=(await c.query('SELECT max_uses,used_count FROM coupons WHERE id=$1 FOR UPDATE',[couponIds[0]])).rows[0];couponOk=!!coupon&&couponHasCapacity(coupon,0);}
  const stockOk=!requiresReview&&couponOk&&eligibility.rowCount===1&&saleable.rowCount===allVariantIds.length;
  const orderIds=[];
  for(const g of groups){
   const extra=savings.get(g.id)||0;
   if(g.coupon_id&&!couponUsedForPayment(g,paid.capture_method)){
    g.coupon_id=null;g.coupon_code_snapshot=null;
    await c.query('UPDATE supplier_order_groups SET coupon_id=NULL,coupon_code_snapshot=NULL WHERE id=$1',[g.id]);
   }
   g.amount_cents-=extra;g.discount_cents+=extra;g.marketplace_fee_cents-=extra;
   const inserted=await c.query("INSERT INTO orders(customer_id,recipient_snapshot,status,payment_status,subtotal_cents,discount_cents,shipping_cents,total_cents,coupon_id,coupon_code_snapshot,paid_at) VALUES($1,$2,$3,'approved',$4,$5,$9,$6,$7,$8,now()) RETURNING id,order_number",
    [g.customer_id,JSON.stringify(g.recipient_snapshot),stockOk?'paid':'cancel_requested',g.subtotal_cents,g.discount_cents,g.amount_cents,g.coupon_id,g.coupon_code_snapshot,g.shipping_cents||0]);
   const order=inserted.rows[0];
   orderIds.push(order.id);
   for(const item of g.items_snapshot){
    const line=await c.query("INSERT INTO order_items(order_id,variant_id,sku_snapshot,product_name_snapshot,variant_snapshot,size_snapshot,image_url_snapshot,quantity,unit_price_cents,line_total_cents) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
     [order.id,item.variant_id,item.sku,item.name,item.variant,item.size,item.image,item.qty,item.unit_cents,item.line_cents]);
    await c.query("INSERT INTO supplier_order_items(group_id,order_item_id,variant_id,sku_snapshot,size_snapshot,quantity,unit_cost_cents,supplier_line_cents) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
     [g.id,line.rows[0].id,item.variant_id,item.sku,item.size,item.qty,item.cost_cents,item.qty*item.cost_cents]);
   }
   await c.query("UPDATE supplier_order_groups SET order_id=$1,payment_status=$2,fulfillment_status=$3,paid_at=now(),updated_at=now(),amount_cents=$5,discount_cents=$6,marketplace_fee_cents=$7 WHERE id=$4",
    [order.id,stockOk?'approved':'refund_pending',stockOk?'awaiting_payout':'cancel_requested',g.id,g.amount_cents,g.discount_cents,g.marketplace_fee_cents]);
   await c.query("INSERT INTO payments(order_id,provider,provider_order_id,status,payment_method,amount_cents,environment,raw_summary) VALUES($1,'infinitepay',$2,'approved',$3,$4,'production',$5) ON CONFLICT(provider_order_id) DO NOTHING",
    [order.id,'INFINITEPAY-'+paidId+'-'+g.id,paid.capture_method,g.amount_cents,JSON.stringify({order_nsu:batch.order_nsu,transaction_nsu:paidId,invoice_slug:slug,status:'paid',paid_amount:paid.paid_amount,pix_discount_cents:extra,original_checkout_total_cents:current.total_cents})]);
   if(stockOk){await c.query("INSERT INTO youdraw_order_jobs(group_id,external_reference,order_key,pix_key,request_payload) SELECT cp.group_id,cp.request_payload->>'external_reference',$2,$3,cp.request_payload FROM youdraw_checkout_payloads cp WHERE cp.group_id=$1 ON CONFLICT(group_id) DO NOTHING",[g.id,randomUUID(),randomUUID()]);}
   await c.query('INSERT INTO order_status_history(order_id,from_status,to_status,note) VALUES($1,$2,$3,$4)',
    [order.id,null,stockOk?'paid':'cancel_requested',stockOk?(g.supplier_id===SNECKERS_SUPPLIER_ID?'Pagamento InfinitePay confirmado via payment_check; aguardando aquisição.':'Pagamento InfinitePay confirmado via payment_check; fornecedor aguarda Pix manual.'):'Pagamento recebido; checkout expirado ou inconsistência de disponibilidade/cupom. Análise e reembolso manual necessários.']);
   await c.query('INSERT INTO notifications(order_id,kind,title,payload) VALUES($1,$2,$3,$4)',[order.id,stockOk?'supplier_payment_pending':'supplier_refund_required',
    stockOk?(g.supplier_id===SNECKERS_SUPPLIER_ID?'Pedido pago — aguardando aquisição':'Pedido pago — aguardando repasse Pix da VELLOR'):'Pagamento recebido: reembolso necessario',JSON.stringify({group_id:g.id,supplier_id:g.supplier_id,checkout_id:batchId})]);
   if(g.coupon_id&&stockOk){
    const redemption=await c.query("INSERT INTO checkout_coupon_redemptions(checkout_batch_id,coupon_id,order_id) VALUES($1,$2,$3) ON CONFLICT(checkout_batch_id) DO NOTHING RETURNING checkout_batch_id",[batchId,g.coupon_id,order.id]);
    if(redemption.rowCount)await c.query('UPDATE coupons SET used_count=used_count+1 WHERE id=$1',[g.coupon_id]);
   }
  }
  if(stockOk){
   await c.query("UPDATE supplier_stock_reservations SET status='committed',updated_at=now() WHERE group_id=ANY($1::uuid[]) AND status='held'",[groups.map(g=>g.id)]);
  }else await c.query("UPDATE supplier_stock_reservations SET status='released',updated_at=now() WHERE group_id=ANY($1::uuid[]) AND status='held'",[groups.map(g=>g.id)]);
  await c.query("UPDATE infinitepay_checkout_batches SET status='approved',transaction_nsu=$1,invoice_slug=$2,payment_method=$3,paid_at=now(),updated_at=now(),total_cents=$5 WHERE checkout_batch_id=$4",[paidId,slug,paid.capture_method,batchId,current.total_cents-pixDiscount]);
  return {result:stockOk?'APPROVED':'REFUND_REVIEW_REQUIRED',confirmed:true,requires_refund:!stockOk,order_count:orderIds.length};
 });
 if(result.confirmed&&!result.requires_refund){scheduleMetaPurchase(batchId);scheduleYouDraw(batchId);}
 return result;
}

export async function expireInfinitepayBatch(batchId){
 return transaction(async c=>{
  const b=(await c.query('SELECT status FROM infinitepay_checkout_batches WHERE checkout_batch_id=$1 FOR UPDATE',[batchId])).rows[0];
  if(!b||b.status!=='pending')return false;
  await c.query("UPDATE infinitepay_checkout_batches SET status='failed',updated_at=now() WHERE checkout_batch_id=$1",[batchId]);
  const g=await c.query("UPDATE supplier_order_groups SET payment_status='rejected',updated_at=now() WHERE checkout_batch_id=$1 AND payment_status='pending' RETURNING id",[batchId]);
  if(g.rowCount)await c.query("UPDATE supplier_stock_reservations SET status='released',updated_at=now() WHERE group_id=ANY($1::uuid[]) AND status='held'",[g.rows.map(x=>x.id)]);
  return true;
 });
}
