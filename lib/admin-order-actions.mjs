import {adminOrderFinancialState} from './admin-order-filters.mjs';
import {showRefundReceipt} from './admin-pix-refund-flow.mjs';
const CANCELABLE=['paid','processing','packing','cancel_requested','payment_failed','awaiting_payment'];
const REVIEW=['refunded','partial_refund','refund_review'];
export function adminOrderActions(order,info,groups=[],payments=[]){
 const financial=adminOrderFinancialState(order);
 const posted=groups.some(g=>g.posted_at||['shipped','delivered'].includes(g.fulfillment_status));
 const recorded=payments.some(p=>['refunded','partial_refund'].includes(p.status));
 const blocked=REVIEW.includes(financial)||posted||recorded||groups.some(g=>g.payment_status==='refunded');
 const cancel=CANCELABLE.includes(order.status)&&!blocked&&(order.payment_status==='approved'||(order.payment_status==='rejected'&&!groups.some(g=>['pending','approved','refund_pending'].includes(g.payment_status))));
 const amount=info?.payment_method==='credit_card'?Number(info.total_cents):Number(order.total_cents);
 const cardBlocked=info?.payment_method==='credit_card'&&Number(info.canceled_count)!==Number(info.group_count);
 const compatible=groups.length===1&&groups.every(g=>order.status==='cancel_requested'?['approved','refund_pending','refund_failed'].includes(g.payment_status):g.fulfillment_status==='canceled'&&['refund_pending','refund_failed'].includes(g.payment_status));
 const approvedPayment=payments.filter(p=>p.provider==='infinitepay'&&p.status==='approved'&&Number(p.amount_cents)===Number(order.total_cents)).length===1;
 const refund=Boolean(info&&info.batch_status==='approved'&&['pix','credit_card'].includes(info.payment_method)&&Number.isSafeInteger(amount)&&amount>0&&approvedPayment&&compatible&&!blocked&&!cardBlocked&&showRefundReceipt(order,info)&&(order.status==='canceled'||cancel));
 return {cancel,refund,refund_amount_cents:Number.isSafeInteger(amount)&&amount>0?amount:null,card_blocked:cardBlocked,blocked_reason:posted?'Pedido já postado. Utilize o fluxo de devolução.':blocked?'Registro financeiro exige conciliação.':order.payment_status==='pending'?'Cobrança em aberto. Confira a situação no provedor.':null};
}
