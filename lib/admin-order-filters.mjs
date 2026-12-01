// Financial state is computed from Vellor's persisted payment record, not provider payout flags.
// Group refund flags describe pending work; they never override a completed customer refund.
export const ADMIN_ORDER_FILTERS=Object.freeze([
 ['all','Todos'],['approved','Pagamento aprovado'],['refund_pending','Estorno pendente'],['refunded','Estornado'],['partial_refund','Estorno parcial'],['refund_failed','Falha no estorno'],['refund_review','Revisão financeira'],['refund_notice','Avisos de estorno'],['canceled','Cancelado'],['awaiting_payment','Aguardando pagamento'],['payment_failed','Pagamento não aprovado'],['processing','Em preparação'],['packing','Em separação'],['shipped','Enviado'],['delivered','Entregue'],['cancel_requested','Cancelamento solicitado'],['return_requested','Devolução solicitada']
]);
const FINANCIAL_STATES=new Set(['refunded','refund_review','partial_refund','refund_failed','refund_pending','approved','pending','rejected']);
export function adminOrderFinancialState(o){
 if(FINANCIAL_STATES.has(o.financial_state))return o.financial_state;
 if(o.payment_status==='refunded')return 'refunded';
 // Legacy operational state is not proof that money was returned.
 if(o.status==='refunded')return 'refund_review';
 if(o.payment_status==='partial_refund')return 'partial_refund';
 if(o.payment_refund_recorded===true||o.group_refunded===true)return 'refund_review';
 if(o.payment_status==='refund_failed'||o.group_refund_failed===true)return 'refund_failed';
 if(o.payment_status==='refund_pending'||(o.status==='canceled'&&o.payment_status==='approved')||o.group_refund_pending===true)return 'refund_pending';
 return o.payment_status;
}
export const pendingRefund=o=>adminOrderFinancialState(o)==='refund_pending';
export const failedRefund=o=>adminOrderFinancialState(o)==='refund_failed';
export function adminOrderPaymentLabel(o,fallback){
 const state=adminOrderFinancialState(o);
 return ({refunded:'Estornado',refund_review:'Revisão financeira',partial_refund:'Estorno parcial',refund_pending:'Estorno pendente',refund_failed:'Falha no estorno'})[state]||fallback(state);
}
// Both detail and list/count SQL must use this same projection. All fragments are static.
export const ADMIN_ORDER_REFUND_FLAGS_SQL=" CROSS JOIN LATERAL (SELECT COALESCE(bool_or(g.payment_status='refund_pending'),false) AS group_refund_pending,COALESCE(bool_or(g.payment_status='refund_failed'),false) AS group_refund_failed,COALESCE(bool_or(g.payment_status='refunded'),false) AS group_refunded,EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.status='refunded') AS payment_refund_recorded FROM supplier_order_groups g WHERE g.order_id=o.id) refund_flags ";
export const ADMIN_ORDER_FINANCIAL_STATE_SQL=`CASE
 WHEN o.payment_status='refunded' THEN 'refunded'
 WHEN o.status='refunded' THEN 'refund_review'
 WHEN o.payment_status='partial_refund' THEN 'partial_refund'
 WHEN refund_flags.payment_refund_recorded OR refund_flags.group_refunded THEN 'refund_review'
 WHEN o.payment_status='refund_failed' OR refund_flags.group_refund_failed THEN 'refund_failed'
 WHEN o.payment_status='refund_pending' OR (o.status='canceled' AND o.payment_status='approved') OR refund_flags.group_refund_pending THEN 'refund_pending'
 ELSE o.payment_status::text END`;
export const ADMIN_ORDER_STATE_JOINS=ADMIN_ORDER_REFUND_FLAGS_SQL+` CROSS JOIN LATERAL (SELECT ${ADMIN_ORDER_FINANCIAL_STATE_SQL} AS financial_state) financial `;
// The event key is derived from the stored checkout references. No webhook payload is trusted as a receipt.
export const ADMIN_ORDER_NOTICE_JOIN=` CROSS JOIN LATERAL (SELECT EXISTS(
 SELECT 1 FROM supplier_order_groups g JOIN infinitepay_checkout_batches b ON b.checkout_batch_id=g.checkout_batch_id
 JOIN infinitepay_webhook_events e ON e.event_key=encode(sha256(convert_to(b.order_nsu::text||'|'||b.transaction_nsu||'|'||b.invoice_slug||'|refunded','UTF8')),'hex')
 WHERE g.order_id=o.id AND e.event_type='refunded' AND e.status='requires_review'
 ) AND financial.financial_state<>'refunded' AS refund_notice_pending) refund_notices `;
export const ORDER_FILTER_SQL=Object.freeze({
 all:'TRUE',
 approved:"financial.financial_state='approved'",
 refund_pending:"financial.financial_state='refund_pending'",
 refunded:"financial.financial_state='refunded'",
 partial_refund:"financial.financial_state='partial_refund'",
 refund_failed:"financial.financial_state='refund_failed'",
 refund_review:"financial.financial_state='refund_review'",
 refund_notice:'refund_notices.refund_notice_pending',
 canceled:"o.status='canceled'",
 awaiting_payment:"o.status='awaiting_payment'",
 payment_failed:"(o.status='payment_failed' OR financial.financial_state='rejected')",
 processing:"o.status='processing'",packing:"o.status='packing'",shipped:"o.status='shipped'",delivered:"o.status='delivered'",cancel_requested:"o.status='cancel_requested'",return_requested:"o.status='return_requested'"
});
export function orderFilterPredicate(filter){return Object.hasOwn(ORDER_FILTER_SQL,filter)?ORDER_FILTER_SQL[filter]:null}
export const ADMIN_ORDER_PAGE_SIZE=50;
