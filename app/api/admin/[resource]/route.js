import {SNECKERS_SUPPLIER_ID,SNECKERS_TERMS_KEY} from '@/lib/superfrete-config.mjs';
import {adminOrderActions} from '@/lib/admin-order-actions.mjs';
import {createHash} from 'node:crypto';
import {sql,transaction,audit,auditTx} from '@/lib/db';import {requireRole,requirePermission,hasPermission} from '@/lib/auth';
import {ok,fail,body,originGuard,ensure,HttpError,txt,uuid,email} from '@/lib/http';import {passwordHash} from '@/lib/security';
import {normalizeIdentity,IDENTITY_FIELDS} from '@/lib/store-identity.mjs';
import {orderFilterPredicate,ADMIN_ORDER_PAGE_SIZE,ADMIN_ORDER_STATE_JOINS,ADMIN_ORDER_NOTICE_JOIN} from '@/lib/admin-order-filters.mjs';
import {saveAdminProduct,saveAdminVariant,saveAdminListing} from '@/lib/admin-catalog-service';
import {currentAcquisitionSources,orderAcquisitionSources} from '@/lib/vellorsnekers-acquisition-sources.mjs';
import {sizeChangeAllowed,availableSizes} from '@/lib/order-size-change.mjs';
import {shippingAlerts} from '@/lib/shipping-deadline.mjs';
import {catalogPublication} from '@/lib/catalog-publication.mjs';
import {cancelAdminOrder,confirmAdminRefund} from '@/lib/admin-order-cancel';
import {orderPayouts} from '@/lib/admin-order-payouts';
import {bindSuperFreteLabels,refreshSuperFreteGroup} from '@/lib/superfrete-shipments';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
const staffRoles=['employee','admin','super_admin'];
const allowedStatus={paid:['processing','cancel_requested'],processing:['packing','cancel_requested'],packing:['shipped','cancel_requested'],shipped:['delivered','return_requested'],delivered:['return_requested'],cancel_requested:['canceled','processing'],return_requested:['refunded','delivered'],awaiting_payment:['canceled'],payment_failed:['canceled']};
const privateUserColumns='id,full_name,email,phone,role,suspended_at,created_at';
export async function GET(req,{params}){try{const u=await requireRole(req,staffRoles);const {resource}=await params;const q=new URL(req.url).searchParams;
 if(resource==='dashboard'){
  ensure(await hasPermission(u,'orders.read'),'Sem permissão.',403);
  const [statuses,money,recent,requests]=await Promise.all([
  sql('SELECT status,COUNT(*)::int AS count FROM orders GROUP BY status'),
  sql(`SELECT COALESCE(SUM(total_cents) FILTER(WHERE payment_status='approved'),0)::int AS revenue,COALESCE(SUM(discount_cents) FILTER(WHERE payment_status='approved'),0)::int AS discounts,COUNT(*) FILTER(WHERE payment_status='pending')::int AS pending FROM orders`),
  sql('SELECT o.id,o.order_number,o.status,o.payment_status,o.total_cents,o.created_at,u.full_name FROM orders o JOIN users u ON u.id=o.customer_id ORDER BY o.created_at DESC LIMIT 12'),
  sql("SELECT COUNT(*)::int AS count FROM customer_requests WHERE status='open'")
  ]);return ok({status:statuses.rows,totals:money.rows[0],recent:recent.rows,requests:requests.rows[0]});
 }
 if(resource==='shipping-deadlines'){
  ensure(await hasPermission(u,'orders.read'),'Sem permissão de pedidos.',403);
  const r=await sql(`SELECT o.id,o.order_number,o.paid_at,o.created_at,o.status,o.payment_status,u.full_name AS customer_name,
   (SELECT count(*)::int FROM supplier_order_groups g WHERE g.order_id=o.id) AS shipment_count,
   (SELECT max((g.items_snapshot->0->'superfrete'->'terms'->>'max')::int) FROM supplier_order_groups g WHERE g.order_id=o.id AND g.items_snapshot->0->'superfrete' IS NOT NULL AND g.fulfillment_status NOT IN ('shipped','delivered','canceled') AND (g.posted_at IS NULL OR (g.supplier_id='${SNECKERS_SUPPLIER_ID}'::uuid AND COALESCE(g.items_snapshot->0->'superfrete'->>'service_id' IN ('1','2','3','31','33'),false)))) AS acquisition_dispatch_days,
   (SELECT count(*)::int FROM supplier_order_groups g
    WHERE g.order_id=o.id AND ((g.posted_at IS NOT NULL AND NOT (g.supplier_id='${SNECKERS_SUPPLIER_ID}'::uuid AND COALESCE(g.items_snapshot->0->'superfrete'->>'service_id' IN ('1','2','3','31','33'),false))) OR g.fulfillment_status IN ('shipped','delivered','canceled'))) AS shipments_finished
   FROM orders o JOIN users u ON u.id=o.customer_id
   WHERE o.payment_status='approved' AND o.paid_at IS NOT NULL
   AND o.status NOT IN ('canceled','refunded','delivered')
   ORDER BY o.paid_at ASC LIMIT 250`);
  const orders=shippingAlerts(r.rows);
  return ok({orders,totals:{all:orders.length,late:orders.filter(x=>x.shipping_sla.alert==='late').length,
   urgent:orders.filter(x=>x.shipping_sla.alert==='urgent').length,on_track:orders.filter(x=>x.shipping_sla.alert==='on_track').length},
   rule:'Até 72 horas corridas após a confirmação do pagamento, salvo prazo informado para produtos sob demanda',policy_href:'/entregas'});
 }
 if(resource==='orders'){
  ensure(await hasPermission(u,'orders.read'),'Sem permissão.',403);
  const filter=q.get('filter')||'all',predicate=orderFilterPredicate(filter);ensure(predicate,'Filtro inválido.',400);
  const page=Number(q.get('page')||1);ensure(Number.isSafeInteger(page)&&page>=1&&page<=100000,'Página inválida.',400);
  const flags=ADMIN_ORDER_STATE_JOINS+ADMIN_ORDER_NOTICE_JOIN;
  const [r,count]=await Promise.all([
   sql(`SELECT o.*,u.full_name AS customer_name,u.email AS customer_email,refund_flags.*,financial.financial_state,refund_notices.refund_notice_pending FROM orders o JOIN users u ON u.id=o.customer_id ${flags} WHERE ${predicate} ORDER BY o.created_at DESC,o.id DESC LIMIT $1 OFFSET $2`,[ADMIN_ORDER_PAGE_SIZE,(page-1)*ADMIN_ORDER_PAGE_SIZE]),
   sql(`SELECT COUNT(*)::int AS total FROM orders o ${flags} WHERE ${predicate}`)
  ]);return ok({orders:u.role==='employee'?r.rows.map(x=>({...x,customer_email:undefined})):r.rows,total:count.rows[0].total,page,page_size:ADMIN_ORDER_PAGE_SIZE,filter});
 }
 if(resource==='order'){
  ensure(await hasPermission(u,'orders.read'),'Sem permissão.',403);const id=q.get('id');ensure(uuid(id),'Pedido inválido.');const r=await sql(`SELECT o.*,u.full_name AS customer_name,u.email AS customer_email,refund_flags.*,financial.financial_state FROM orders o JOIN users u ON o.customer_id=u.id ${ADMIN_ORDER_STATE_JOINS} WHERE o.id=$1`,[id]);ensure(r.rowCount,'Pedido não encontrado.',404);
  const [items,history,payments,requests]=await Promise.all([sql(`SELECT i.*,p.product_code,p.slug AS product_slug,s.business_name AS supplier_name,v.sizes AS available_sizes,v.active AS variant_active,v.supplier_available,g.id AS group_id,g.payment_status AS group_payment_status,g.fulfillment_status AS group_status,g.posted_at AS group_posted_at,g.tracking_code AS group_tracking FROM order_items i LEFT JOIN product_variants v ON v.id=i.variant_id LEFT JOIN products p ON p.id=v.product_id LEFT JOIN supplier_order_items si ON si.order_item_id=i.id LEFT JOIN supplier_order_groups g ON g.id=si.group_id AND g.order_id=i.order_id LEFT JOIN suppliers s ON s.id=g.supplier_id WHERE i.order_id=$1 ORDER BY i.id`,[id]),sql('SELECT h.*,u.full_name AS actor FROM order_status_history h LEFT JOIN users u ON u.id=h.actor_id WHERE order_id=$1 ORDER BY created_at DESC',[id]),sql(`SELECT id,provider,status,payment_method,amount_cents,environment,created_at${['admin','super_admin'].includes(u.role)?", CASE WHEN status='refunded' AND raw_summary->>'refund_confirmation'='manual_provider_receipt' THEN raw_summary->>'refund_reference' END AS refund_reference":""} FROM payments WHERE order_id=$1 ORDER BY created_at DESC`,[id]),sql('SELECT * FROM customer_requests WHERE order_id=$1',[id])]);const refundInfo= u.role==='employee'?null:(await sql(`SELECT b.payment_method,b.total_cents,b.transaction_nsu,b.invoice_slug,b.order_nsu,b.status AS batch_status, (SELECT COUNT(*)::int FROM supplier_order_groups z WHERE z.checkout_batch_id=b.checkout_batch_id) AS group_count, (SELECT COUNT(*)::int FROM supplier_order_groups z WHERE z.checkout_batch_id=b.checkout_batch_id AND z.fulfillment_status='canceled' AND z.payment_status IN ('refund_pending','refund_failed')) AS canceled_count FROM supplier_order_groups g JOIN infinitepay_checkout_batches b ON b.checkout_batch_id=g.checkout_batch_id WHERE g.order_id=$1`,[id])).rows[0]||null;
  if(refundInfo?.order_nsu&&refundInfo.transaction_nsu&&refundInfo.invoice_slug){const key=createHash('sha256').update([refundInfo.order_nsu,refundInfo.transaction_nsu,refundInfo.invoice_slug,'refunded'].join('|')).digest('hex');const notice=(await sql("SELECT processed_at FROM infinitepay_webhook_events WHERE event_key=$1 AND event_type='refunded' AND status='requires_review'",[key])).rows[0];refundInfo.refund_notice=notice?{received_at:notice.processed_at,verified:false}:null;}
  const supplierGroups=['admin','super_admin'].includes(u.role)?(await sql(`SELECT g.id,g.fulfillment_status,g.payment_status,g.carrier,g.tracking_code,g.posted_at,s.business_name,s.integration_provider,g.items_snapshot->0->'superfrete' AS superfrete,(g.supplier_id='${SNECKERS_SUPPLIER_ID}'::uuid AND COALESCE(g.items_snapshot->0->'superfrete'->>'service_id' IN ('1','2','3','31','33'),false)) AS superfrete_managed,COALESCE(sf.value->'labels','[]'::jsonb) AS superfrete_labels,j.shipments AS provider_shipments,ce.error_message AS provider_cancel_error,ce.provider_response->>'provider_confirmed' AS provider_cancel_confirmed FROM supplier_order_groups g JOIN suppliers s ON s.id=g.supplier_id LEFT JOIN youdraw_order_jobs j ON j.group_id=g.id LEFT JOIN supplier_cancel_events ce ON ce.group_id=g.id LEFT JOIN store_settings sf ON (g.supplier_id='${SNECKERS_SUPPLIER_ID}'::uuid AND COALESCE(g.items_snapshot->0->'superfrete'->>'service_id' IN ('1','2','3','31','33'),false)) AND sf.key='superfrete_shipment:'||g.id::text AND sf.sensitive=true WHERE g.order_id=$1 ORDER BY g.id`,[id])).rows:[];
  const allowedActions=['admin','super_admin'].includes(u.role)?adminOrderActions(r.rows[0],refundInfo,supplierGroups,payments.rows):null;
  const privateSources=['admin','super_admin'].includes(u.role)?new Map((await orderAcquisitionSources(sql,{orderId:id})).map(x=>[x.order_item_id,x.source_url])):new Map();
  return ok({order:r.rows[0],items:items.rows.map(i=>privateSources.has(i.id)?{...i,acquisition_url:privateSources.get(i.id)}:i),history:history.rows,payments:payments.rows,requests:requests.rows,refund_info:refundInfo,supplier_groups:supplierGroups,allowed_actions:allowedActions,payouts:['admin','super_admin'].includes(u.role)?await orderPayouts(id):[]});
 }
 if(resource==='categories'){
  await requireRole(req,['admin','super_admin']);return ok({categories:(await sql('SELECT * FROM categories ORDER BY sort_order,name')).rows});
 }
 if(resource==='products'){
  ensure(await hasPermission(u,'products.read'),'Sem permissão.',403);
  const summary=q.get('view')==='summary',productId=q.get('product_id');ensure(productId===null||uuid(productId),'Produto inválido.');
  const [products,variants,categories,images,suppliers]=await Promise.all([sql('SELECT p.*,c.name AS category,s.business_name AS supplier_name,s.status AS supplier_status,CASE WHEN EXISTS(SELECT 1 FROM supplier_submissions sub WHERE sub.product_id=p.id AND sub.supplier_id=p.supplier_id AND sub.integration_provider=\'api\') THEN \'api\' ELSE s.integration_provider END AS integration_provider,s.launch_archived_at AS supplier_archived_at FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE ((p.launch_archived_at IS NULL AND p.supplier_listing_status IS DISTINCT FROM \'deleted\') OR $1::boolean) AND NOT (p.launch_archived_at IS NOT NULL AND p.supplier_listing_status IS NOT DISTINCT FROM \'deleted\') AND ($2::uuid IS NULL OR p.id=$2) ORDER BY p.created_at DESC',[['admin','super_admin'].includes(u.role),productId]),sql('SELECT '+(summary?'v.product_id,v.sku,v.active,v.supplier_available,v.price_cents,v.supplier_cost_cents,v.stock_mode,v.stock,v.primary_image_url':'v.*')+',COALESCE(NULLIF(NULLIF(v.primary_image_url,\'\'),\'/product-images/sem-foto.svg\'),cover.url,NULLIF(v.primary_image_url,\'\')) AS catalog_image_url FROM product_variants v JOIN products p ON p.id=v.product_id LEFT JOIN LATERAL (SELECT url FROM product_images WHERE product_id=p.id AND variant_id IS NULL ORDER BY sort_order,created_at DESC LIMIT 1) cover ON true WHERE p.launch_archived_at IS NULL AND v.supplier_retired_at IS NULL AND ($1::uuid IS NULL OR p.id=$1) ORDER BY v.created_at ASC',[productId]),sql('SELECT * FROM categories ORDER BY sort_order,name'),summary?sql('SELECT DISTINCT ON (product_id) product_id,variant_id,url FROM product_images WHERE variant_id IS NULL AND ($1::uuid IS NULL OR product_id=$1) ORDER BY product_id,created_at DESC',[productId]):sql('SELECT * FROM product_images WHERE ($1::uuid IS NULL OR product_id=$1) ORDER BY created_at DESC',[productId]),['admin','super_admin'].includes(u.role)?sql("SELECT s.id,s.business_name,s.status,s.integration_provider FROM suppliers s LEFT JOIN users su ON su.id=s.user_id WHERE s.launch_archived_at IS NULL AND (s.integration_provider='youdraw' OR (su.id IS NOT NULL AND su.launch_archived_at IS NULL AND su.suspended_at IS NULL)) ORDER BY s.business_name"):Promise.resolve({rows:[]})]);const byProduct=new Map();for(const v of variants.rows){if(!byProduct.has(v.product_id))byProduct.set(v.product_id,[]);byProduct.get(v.product_id).push(v)}const covers=new Map(images.rows.filter(i=>!i.variant_id).map(i=>[i.product_id,i.url]));
  const acquisition=!summary&&products.rows.some(p=>p.supplier_id===SNECKERS_SUPPLIER_ID)?(await sql('SELECT value FROM store_settings WHERE key=$1',[SNECKERS_TERMS_KEY])).rows[0]?.value||{}:{};
  const models=products.rows.map(p=>{const vars=byProduct.get(p.id)||[];return {...p,...(p.supplier_id===SNECKERS_SUPPLIER_ID&&!summary?{acquisition_terms:acquisition[p.id]||null}:{}),...catalogPublication(p,vars),...(summary?{variant_count:vars.length,cover_url:vars.find(v=>v.primary_image_url&&v.primary_image_url!=='/product-images/sem-foto.svg')?.primary_image_url||covers.get(p.id)||vars[0]?.primary_image_url||null}:{})}});
  const ownProductIds=new Set(products.rows.filter(p=>p.supplier_id===SNECKERS_SUPPLIER_ID).map(p=>p.id));
  const ownSources=!summary&&['admin','super_admin'].includes(u.role)?await currentAcquisitionSources(sql,SNECKERS_SUPPLIER_ID,variants.rows.filter(v=>ownProductIds.has(v.product_id)).map(v=>v.sku)):new Map();
  return ok({products:models,variants:summary?[]:variants.rows.map(v=>ownProductIds.has(v.product_id)&&ownSources.has(v.sku.toUpperCase())?{...v,acquisition_url:ownSources.get(v.sku.toUpperCase())}:v),categories:categories.rows,images:summary?[]:images.rows,suppliers:suppliers.rows})
 }
 if(resource==='coupons'){await requireRole(req,['admin','super_admin']);return ok({coupons:(await sql('SELECT c.* FROM coupons c WHERE NOT EXISTS(SELECT 1 FROM affiliate_accounts a WHERE a.coupon_id=c.id) ORDER BY c.created_at DESC')).rows})}
 if(resource==='customers'){await requireRole(req,['admin','super_admin']);return ok({customers:(await sql(`SELECT u.${privateUserColumns.replaceAll(',',',u.')},COUNT(o.id)::int AS orders FROM users u LEFT JOIN orders o ON o.customer_id=u.id WHERE u.role='customer' AND u.launch_archived_at IS NULL GROUP BY u.id ORDER BY u.created_at DESC LIMIT 200`)).rows})}
 if(resource==='team'){await requireRole(req,['admin','super_admin']);const team=await sql(`SELECT ${privateUserColumns},(SELECT array_agg(permission) FROM staff_permissions p WHERE p.user_id=users.id) AS permissions FROM users WHERE role IN ('employee','admin','super_admin') AND launch_archived_at IS NULL ORDER BY created_at DESC`);return ok({team:team.rows})}
 if(resource==='audit'){await requireRole(req,['admin','super_admin']);return ok({audit:(await sql('SELECT a.*,u.email AS actor_email FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY created_at DESC LIMIT 250')).rows})}
 if(resource==='notifications'){ensure(await hasPermission(u,'orders.read'),'Sem permissão.',403);return ok({notifications:(await sql("SELECT * FROM notifications WHERE ($1::boolean OR kind<>'supplier_cost_increased') ORDER BY created_at DESC LIMIT 100",[['admin','super_admin'].includes(u.role)])).rows})}
 if(resource==='settings'){await requireRole(req,['admin','super_admin']);const rows=await sql('SELECT key,value FROM store_settings WHERE sensitive=false ORDER BY key');return ok({settings:rows.rows,integrations:['admin','super_admin'].includes(u.role)?{neon:!!process.env.DATABASE_URL,infinitepay:!!process.env.INFINITEPAY_API_KEY&&!!process.env.INFINITEPAY_HANDLE,blob:!!process.env.BLOB_READ_WRITE_TOKEN,smtp2go:!!process.env.SMTP2GO_API_KEY}:undefined})}
 if(resource==='requests'){ensure(await hasPermission(u,'orders.read'),'Sem permissão.',403);return ok({requests:(await sql('SELECT r.*,o.order_number,u.full_name AS customer_name FROM customer_requests r JOIN orders o ON o.id=r.order_id JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 200')).rows})}
 if(resource==='reports'){await requireRole(req,['admin','super_admin']);const r=await sql(`SELECT date_trunc('day',created_at)::date AS day,COUNT(*)::int AS orders,COALESCE(SUM(total_cents),0)::int AS total_cents,COALESCE(SUM(discount_cents),0)::int AS discounts_cents FROM orders WHERE payment_status='approved' AND created_at>now()-interval'90 days' GROUP BY day ORDER BY day DESC`);return ok({report:r.rows})}
 throw new HttpError(404,'Recurso não encontrado.');
 }catch(e){return fail(e)}}
export async function POST(req,{params}){try{originGuard(req);const u=await requireRole(req,staffRoles);const {resource}=await params;const x=await body(req,100000);
 if(resource==='cancel-order'||resource==='confirm-refund'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.id),'Pedido inválido.');
  if(resource==='cancel-order'){const reason=txt(x.reason,400);ensure(reason.length>=5,'Informe o motivo do cancelamento.');return ok(await cancelAdminOrder({id:x.id,actor:u.id,reason}));}
  return ok(await confirmAdminRefund({id:x.id,actor:u.id,reference:txt(x.reference,150),amount:x.amount_cents,confirmed:x.confirmed}));
 }
 if(resource==='superfrete-link'||resource==='superfrete-refresh'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.group_id),'Remessa inválida.');
  return ok(resource==='superfrete-link'?await bindSuperFreteLabels({groupId:x.group_id,ids:x.ids,actor:u.id}):await refreshSuperFreteGroup(x.group_id,{force:true}));
 }
 if(resource==='confirm-acquisition'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.group_id),'Pedido inválido.');
  return ok(await transaction(async c=>{
   const order=(await c.query("SELECT o.id,o.status,o.payment_status FROM orders o JOIN supplier_order_groups g ON g.order_id=o.id WHERE g.id=$1 AND g.supplier_id=$2 FOR UPDATE OF o",[x.group_id,SNECKERS_SUPPLIER_ID])).rows[0];
   ensure(order,'Pedido interno não encontrado.',404);
   const groups=(await c.query("SELECT id,supplier_id,payment_status,fulfillment_status,posted_at,tracking_code FROM supplier_order_groups WHERE order_id=$1 ORDER BY id FOR UPDATE",[order.id])).rows;
   const g=groups.find(g=>g.id===x.group_id);ensure(g&&g.supplier_id===SNECKERS_SUPPLIER_ID,'Pedido interno não encontrado.',404);
   ensure(order.payment_status==='approved'&&g.payment_status==='approved'&&['paid','processing','packing'].includes(order.status)&&g.fulfillment_status==='awaiting_payout'&&!g.posted_at&&!g.tracking_code,'Aquisição indisponível.',409);
   const payment=await c.query("SELECT 1 FROM payments WHERE order_id=$1 AND provider='infinitepay' AND status='approved'",[order.id]);
   const conflicts=await c.query("SELECT 1 WHERE EXISTS(SELECT 1 FROM payments WHERE order_id=$1 AND status IN ('refunded','partial_refund')) OR EXISTS(SELECT 1 FROM supplier_manual_payouts WHERE group_id=$2)",[order.id,g.id]);
   ensure(payment.rowCount&&!conflicts.rowCount,'Pagamento não conciliado ou em disputa.',409);
   await c.query("UPDATE supplier_order_groups SET fulfillment_status='preparing',updated_at=now() WHERE id=$1",[g.id]);
   if(groups.every(row=>row.id===g.id||['preparing','shipped','delivered'].includes(row.fulfillment_status))){
    await c.query("UPDATE orders SET status='packing',updated_at=now() WHERE id=$1",[order.id]);
    await c.query("INSERT INTO order_status_history(order_id,from_status,to_status,actor_id,note) VALUES($1,$2,'packing',$3,$4)",[order.id,order.status,u.id,'Aquisição dos itens confirmada — Em separação.']);
   }
   await auditTx(c,u.id,'supplier.acquisition_confirmed','supplier_group',g.id,{fulfillment_status:g.fulfillment_status},{fulfillment_status:'preparing',order_id:order.id});
   return {recorded:true};
  }));
 }
 if(resource==='order-size'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.id)&&uuid(x.item_id),'Pedido ou item inválido.');const size=txt(x.size,30),expected=txt(x.expected_size,30);ensure(size,'Informe o novo tamanho.');
  const changed=await transaction(async c=>{
   const r=await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE',[x.id]);ensure(r.rowCount,'Pedido não encontrado.',404);const o=r.rows[0];
   const g=await c.query('SELECT g.* FROM supplier_order_groups g JOIN supplier_order_items si ON si.group_id=g.id WHERE g.order_id=$1 AND si.order_item_id=$2 FOR UPDATE OF g',[o.id,x.item_id]);ensure(g.rowCount===1&&sizeChangeAllowed(o,g.rows[0]),'Alteração disponível somente em pedidos pagos e ainda não postados.',409);const group=g.rows[0];
   const line=await c.query('SELECT i.*,v.sizes,v.active,v.supplier_available FROM order_items i JOIN product_variants v ON v.id=i.variant_id WHERE i.id=$1 AND i.order_id=$2 FOR UPDATE OF i,v',[x.item_id,o.id]);ensure(line.rowCount,'Item não encontrado.',404);const i=line.rows[0];
   ensure((i.size_snapshot||'')===expected,'O tamanho já foi alterado. Atualize o pedido.',409);
   ensure(i.active&&i.supplier_available&&availableSizes(i.sizes,i.size_snapshot).includes(size),'Tamanho não disponível para esta variação.',409);
   const si=await c.query('UPDATE supplier_order_items SET size_snapshot=$1 WHERE group_id=$2 AND order_item_id=$3 AND size_snapshot IS NOT DISTINCT FROM $4 RETURNING id',[size,group.id,i.id,i.size_snapshot]);ensure(si.rowCount===1,'Item de envio inconsistente.',409);
   await c.query('UPDATE order_items SET size_snapshot=$1 WHERE id=$2 AND order_id=$3',[size,i.id,o.id]);
   await c.query('UPDATE supplier_order_groups SET updated_at=now() WHERE id=$1',[group.id]);
   const note='Tamanho alterado: '+i.product_name_snapshot+' ('+i.sku_snapshot+') de '+(i.size_snapshot||'padrão')+' para '+size+'.';
   await c.query('INSERT INTO order_status_history(order_id,from_status,to_status,actor_id,note) VALUES($1,$2,$2,$3,$4)',[o.id,o.status,u.id,note]);
   const payload={group_id:group.id,order_number:o.order_number,sku:i.sku_snapshot,old_size:i.size_snapshot,new_size:size,quantity:i.quantity};
   await c.query("INSERT INTO notifications(order_id,kind,title,payload) VALUES($1,'supplier_size_changed','Alteração de tamanho — confira antes da postagem',$2),($1,'customer_order_size_changed','Tamanho do pedido atualizado',$2)",[o.id,JSON.stringify(payload)]);
   await c.query('INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,before_data,after_data) VALUES($1,$2,$3,$4,$5,$6)',[u.id,'order.size_change','order',o.id,JSON.stringify({item_id:i.id,size:i.size_snapshot}),JSON.stringify({item_id:i.id,size})]);return {updated:true,size};
  });return ok(changed);
 }
 if(resource==='order-status'){
  ensure(await hasPermission(u,'orders.process'),'Sem permissão operacional.',403);const id=x.id,to=txt(x.status,30);ensure(uuid(id),'Pedido inválido.');
  ensure(to!=='canceled','Utilize CANCELAR PEDIDO para bloquear o envio e tratar o estorno.',409);
  const row=await transaction(async c=>{const rr=await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE',[id]);ensure(rr.rowCount,'Pedido não encontrado.',404);const p=rr.rows[0];ensure((allowedStatus[p.status]||[]).includes(to),'Transição de status não permitida.',409);
  if(['processing','packing','shipped','delivered'].includes(to)){ensure(p.payment_status==='approved','Pedido não possui pagamento confirmado.',409);const conflict=await c.query("SELECT 1 WHERE EXISTS(SELECT 1 FROM supplier_order_groups g WHERE g.order_id=$1 AND g.payment_status IN ('refund_pending','refund_failed','refunded','partial_refund')) OR EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=$1 AND pay.status IN ('refunded','partial_refund'))",[id]);ensure(!conflict.rowCount,'Pedido possui pendência ou registro de estorno. Revise a conciliação antes de processar.',409);const yd=await c.query("SELECT 1 FROM supplier_order_groups g JOIN suppliers s ON s.id=g.supplier_id WHERE g.order_id=$1 AND s.integration_provider='youdraw'",[id]);ensure(!yd.rowCount,'A situação de envio da YouDraw é atualizada pela API oficial.',409);}
  if(['packing','shipped','delivered'].includes(to)&&p.status!=='return_requested'){const sf=await c.query("SELECT 1 FROM supplier_order_groups WHERE order_id=$1 AND supplier_id=$2 AND items_snapshot->0->'superfrete'->>'service_id' IN ('1','2','3','31','33')",[id,SNECKERS_SUPPLIER_ID]);ensure(!sf.rowCount,'Aquisição e postagem são atualizadas pelo fluxo da Vellorsnekers.',409);}
  if(to==='shipped'){ensure(txt(x.tracking,120).length>3,'Código de rastreio obrigatório.',400);const hold=await c.query("SELECT 1 FROM supplier_order_groups g JOIN notifications n ON n.order_id=g.order_id AND n.payload->>'group_id'=g.id::text WHERE g.order_id=$1 AND n.kind='supplier_size_changed' AND g.fulfillment_status NOT IN ('shipped','delivered') LIMIT 1",[id]);ensure(!hold.rowCount,'Aguarde o fornecedor confirmar a postagem com o tamanho atualizado.',409);}
  if(to==='refunded')throw new HttpError(403,'Reembolso deve ser confirmado pelo provedor, não por alteração manual.');
  await c.query('UPDATE orders SET status=$1,tracking_code=COALESCE($2,tracking_code),shipping_carrier=COALESCE($3,shipping_carrier),operational_note=COALESCE($4,operational_note),updated_at=now() WHERE id=$5',[to,to==='shipped'?txt(x.tracking,120):null,to==='shipped'?txt(x.carrier,100):null,txt(x.note,1500)||null,id]);
  await c.query('INSERT INTO order_status_history(order_id,from_status,to_status,actor_id,note) VALUES($1,$2,$3,$4,$5)',[id,p.status,to,u.id,txt(x.note,1500)]);return p});
  await audit(u.id,'order.status', 'order',id,{status:row.status},{status:to,tracking:txt(x.tracking,120)||undefined});return ok({updated:true});
 }
 if(resource==='order-note'){ensure(await hasPermission(u,'orders.process'),'Sem permissão.',403);ensure(uuid(x.id),'Pedido inválido.');const note=txt(x.note,2000);ensure(note,'Observação vazia.');const r=await sql('UPDATE orders SET operational_note=$1 WHERE id=$2 RETURNING id',[note,x.id]);ensure(r.rowCount,'Pedido não encontrado.',404);await audit(u.id,'order.note','order',x.id,null,{note});return ok({updated:true})}
 if(resource==='notifications-read'){ensure(await hasPermission(u,'orders.read'),'Sem permissão.',403);ensure(uuid(x.id),'Notificação inválida.');await sql("UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND ($2::boolean OR kind<>'supplier_cost_increased')",[x.id,['admin','super_admin'].includes(u.role)]);return ok({updated:true})}
 if(resource==='category'){
  await requireRole(req,['admin','super_admin']);
  const name=txt(x.name,100),slug=txt(x.slug,120).toLowerCase(),parent=x.parent_id||null,image=txt(x.image_url,1000),position=Number(x.sort_order||0),id=x.id||null;
  ensure(name.length>=2&&/^[a-z0-9-]+$/.test(slug)&&(!id||uuid(id))&&(!parent||uuid(parent))&&Number.isInteger(position)&&position>=0&&position<=9999,'Categoria inválida.');
  ensure(!image||image.startsWith('https://')||image.startsWith('/product-images/'),'Imagem inválida.');
  ensure(!['admin','api','conta','finalizar','fornecedor','pagamento','produtos','categorias','politicas','privacidade','termos','trocas','entrega','contato','suporte','carrinho','login','cadastro','todos','_next','favicon','robots','sitemap','checkout'].includes(slug),'Este identificador está reservado para uma página do site.',409);
  const saved=await transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock($1)',[8033332]);
   if(parent){ensure(parent!==id,'Categoria não pode ser sua própria superior.');const p=await c.query('SELECT id,parent_id FROM categories WHERE id=$1 FOR UPDATE',[parent]);ensure(p.rowCount&&!p.rows[0].parent_id,'Selecione uma categoria principal válida.');}
   if(id&&parent){const children=await c.query('SELECT 1 FROM categories WHERE parent_id=$1 LIMIT 1',[id]);ensure(!children.rowCount,'Uma categoria com subcategorias não pode virar subcategoria.',409);}
   const conflict=await c.query('SELECT id FROM categories WHERE slug=$1 AND ($2::uuid IS NULL OR id<>$2)',[slug,id]);ensure(!conflict.rowCount,'Identificador já utilizado.',409);
   let r;if(id)r=await c.query('UPDATE categories SET name=$1,slug=$2,parent_id=$3,image_url=$4,sort_order=$5,active=$6 WHERE id=$7 RETURNING id',[name,slug,parent,image||null,position,x.active!==false,id]);else r=await c.query('INSERT INTO categories(name,slug,parent_id,image_url,sort_order,active) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[name,slug,parent,image||null,position,x.active!==false]);
   ensure(r.rowCount,'Categoria não encontrada.',404);
   await c.query('INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,after_data) VALUES($1,$2,$3,$4,$5)',[u.id,'category.upsert','category',r.rows[0].id,JSON.stringify({name,slug,parent_id:parent,sort_order:position})]);return r.rows[0].id;
  });return ok({id:saved});
 }
 if(resource==='product-delete'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.id),'Produto inválido.');
  const result=await transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock(8033340)');
   const p=(await c.query('SELECT id,name,active,hidden,launch_archived_at,supplier_listing_status FROM products WHERE id=$1 FOR UPDATE',[x.id])).rows[0];ensure(p,'Produto não encontrado.',404);
   const permanent=x.permanent===true;
   if(p.launch_archived_at&&p.supplier_listing_status==='deleted')return {deleted:true,archived:false,history_preserved:true};
   if(permanent)ensure(p.launch_archived_at||p.supplier_listing_status==='deleted'||(!p.active&&p.hidden&&!['pending','rejected'].includes(p.supplier_listing_status)),'Arquive o produto antes da exclusão definitiva.',409);
   else ensure(!p.launch_archived_at,'Produto não encontrado.',404);
   const variants=(await c.query('SELECT id FROM product_variants WHERE product_id=$1 ORDER BY id FOR UPDATE',[x.id])).rows.map(v=>v.id);
   const refs=await c.query(`SELECT EXISTS(SELECT 1 FROM order_items WHERE variant_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM supplier_order_items WHERE variant_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM supplier_stock_reservations WHERE variant_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM supplier_price_requests WHERE variant_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM supplier_submissions WHERE product_id=$2) OR EXISTS(SELECT 1 FROM supplier_order_groups g CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(g.items_snapshot)='array' THEN g.items_snapshot ELSE '[]'::jsonb END) item WHERE item->>'variant_id'=ANY($3::text[])) AS used`,[variants,x.id,variants]);
   let archived=refs.rows[0].used;
   if(!archived){
    await c.query('SAVEPOINT product_remove');
    try{await c.query('DELETE FROM products WHERE id=$1',[x.id]);await c.query('RELEASE SAVEPOINT product_remove');}
    catch(e){await c.query('ROLLBACK TO SAVEPOINT product_remove');await c.query('RELEASE SAVEPOINT product_remove');if(e.code!=='23503')throw e;archived=true;}
   }
   if(archived&&permanent){
    // A tombstone removes the whole listing from the catalog without breaking historical FKs.
    // Keeping the supplier mapping and closing its submission prevents automatic reimport.
    await c.query("UPDATE products SET active=false,hidden=true,launch_archived_at=COALESCE(launch_archived_at,now()),supplier_listing_status='deleted',supplier_listing_changed_at=now(),updated_at=now() WHERE id=$1",[x.id]);
    await c.query('UPDATE product_variants SET active=false,supplier_available=false,updated_at=now() WHERE product_id=$1',[x.id]);
    await c.query("UPDATE supplier_submissions SET status='deleted',deleted_at=COALESCE(deleted_at,now()),revision=revision+1,updated_at=now() WHERE product_id=$1 AND status<>'deleted'",[x.id]);
   }else if(archived){await c.query('UPDATE products SET active=false,hidden=true,updated_at=now() WHERE id=$1',[x.id]);await c.query('UPDATE product_variants SET active=false,updated_at=now() WHERE product_id=$1',[x.id]);}
   await c.query('INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,after_data) VALUES($1,$2,$3,$4,$5)',[u.id,archived?(permanent?'product.delete_archived':'product.archive'):'product.delete','product',x.id,JSON.stringify({name:p.name,archived,permanent,history_preserved:archived})]);
   return {deleted:!archived||permanent,archived:archived&&!permanent,history_preserved:archived};
  });return ok(result);
 }
 if(resource==='product-listing'){await requireRole(req,['admin','super_admin']);return ok(await saveAdminListing(u,x));}
 if(resource==='product'){await requireRole(req,['admin','super_admin']);return ok(await saveAdminProduct(u,x));}
 if(resource==='variant'){await requireRole(req,['admin','super_admin']);return ok(await saveAdminVariant(u,x));}
 if(resource==='image'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.product_id),'Produto inválido.');const img=txt(x.url,1000);ensure(img.startsWith('https://')||img.startsWith('/product-images/'),'Endereço da imagem inválido.');
  return await transaction(async c=>{const rr=await c.query('INSERT INTO product_images(product_id,variant_id,url,alt,source_filename,sort_order) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[x.product_id,uuid(x.variant_id)?x.variant_id:null,img,txt(x.alt,200),txt(x.filename,200),Number(x.sort_order)||0]);await auditTx(c,u.id,'image.add','image',rr.rows[0].id,null,{url:img});return ok({id:rr.rows[0].id});});
 }
 if(resource==='image-delete'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.id),'Imagem inválida.');return await transaction(async c=>{const r=await c.query('DELETE FROM product_images WHERE id=$1 RETURNING id,product_id,url',[x.id]);ensure(r.rowCount,'Imagem não encontrada.',404);await auditTx(c,u.id,'image.unlink','image',x.id,{url:r.rows[0].url},null);return ok({deleted:true});});
 }
 if(resource==='coupon'){
  await requireRole(req,['admin','super_admin']);const code=txt(x.code,40).toUpperCase();ensure(/^[A-Z0-9_-]{3,40}$/.test(code),'Código do cupom inválido.');const kind=x.discount_type,amount=Number(x.amount),max=x.max_uses===null||x.max_uses===''?null:Number(x.max_uses);
  ensure(['percent','fixed'].includes(kind)&&Number.isInteger(amount)&&amount>0&&(kind==='percent'?amount<=10000:amount<=10000000),'Desconto inválido.');ensure(max===null||(Number.isInteger(max)&&max>=1),'Limite inválido.');
  const min=Math.max(0,Number(x.min_subtotal_cents)||0);ensure(Number.isInteger(min),'Valor mínimo inválido.');
  let id=uuid(x.id)?x.id:null;
  const vals=[code,kind,amount,min,max,x.starts_at||null,x.expires_at||null,Boolean(x.active)];
  return await transaction(async c=>{if(id){ensure(!(await c.query('SELECT 1 FROM affiliate_accounts WHERE coupon_id=$1',[id])).rowCount,'Cupom vinculado ao programa de afiliados.',409);const r=await c.query('UPDATE coupons SET code=$1,discount_type=$2,amount=$3,min_subtotal_cents=$4,max_uses=$5,starts_at=$6,expires_at=$7,active=$8 WHERE id=$9 RETURNING id',[...vals,id]);ensure(r.rowCount,'Cupom não encontrado.',404)}else{const r=await c.query('INSERT INTO coupons(code,discount_type,amount,min_subtotal_cents,max_uses,starts_at,expires_at,active,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[...vals,u.id]);id=r.rows[0].id}
  await auditTx(c,u.id,'coupon.upsert','coupon',id,null,{code,kind,amount,active:x.active});return ok({id});});
 }
 if(resource==='staff-profile'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.id),'Funcionário inválido.');
  const full_name=txt(x.name,120),phone=txt(x.phone,24);
  ensure(full_name.length>=3,'Nome inválido.');
  const r=await sql("UPDATE users SET full_name=$1,phone=$2,updated_at=now() WHERE id=$3 AND role='employee' RETURNING id",[full_name,phone,x.id]);
  ensure(r.rowCount,'O alvo deve ser uma conta de Funcionário.',403);
  await audit(u.id,'staff.profile','user',x.id,null,{name:full_name,phone});return ok({updated:true});
 }
 if(resource==='staff'){
  await requireRole(req,['admin','super_admin']);const role=x.role;ensure(role==='employee','Somente funcionários podem ser cadastrados ou gerenciados pelo painel.',403);
  if(!x.id){const mail=email(x.email),name=txt(x.name,120);ensure(/^\S+@\S+\.\S+$/.test(mail)&&name.length>=3,'Dados inválidos.');const hash=await passwordHash(x.password);const r=await transaction(async c=>{const rr=await c.query('INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id',[name,mail,hash,role]);if(role==='employee'){const perms=Array.isArray(x.permissions)?x.permissions.filter(p=>['orders.read','orders.process','products.read'].includes(p)):[];for(const perm of perms)await c.query('INSERT INTO staff_permissions(user_id,permission) VALUES($1,$2)',[rr.rows[0].id,perm]);}return rr});await audit(u.id,'staff.create','user',r.rows[0].id,null,{role,mail});return ok({id:r.rows[0].id})}
  ensure(uuid(x.id)&&x.id!==u.id,'Não pode modificar seu próprio acesso.',403);
  const perms=role==='employee'&&Array.isArray(x.permissions)?[...new Set(x.permissions.filter(p=>['orders.read','orders.process','products.read'].includes(p)))]:[];
  await transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock($1)',[8033339]);
   const actor=await c.query("SELECT id FROM users WHERE id=$1 AND role IN ('admin','super_admin') AND suspended_at IS NULL AND launch_archived_at IS NULL FOR UPDATE",[u.id]);ensure(actor.rowCount,'Sem permissão.',403);
   const existing=await c.query('SELECT id,role,suspended_at FROM users WHERE id=$1 AND launch_archived_at IS NULL FOR UPDATE',[x.id]);ensure(existing.rowCount,'Usuário inválido.',404);
   ensure(existing.rows[0].role==='employee','Contas administrativas são protegidas e não podem ser alteradas pelo painel.',403);
   const previous=existing.rows[0];
   await c.query("UPDATE users SET role=$1,suspended_at=$2,updated_at=now() WHERE id=$3 AND role='employee'",[role,x.suspended?new Date():null,x.id]);
   await c.query('DELETE FROM staff_permissions WHERE user_id=$1',[x.id]);for(const p of perms)await c.query('INSERT INTO staff_permissions(user_id,permission) VALUES($1,$2)',[x.id,p]);
   await c.query('DELETE FROM sessions WHERE user_id=$1',[x.id]);
   await c.query('INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,before_data,after_data) VALUES ($1,$2,$3,$4,$5,$6)',[u.id,'staff.update','user',x.id,JSON.stringify({role:previous.role,suspended:Boolean(previous.suspended_at)}),JSON.stringify({role,suspended:Boolean(x.suspended),permissions:perms})]);
  });return ok({updated:true});
 }
 if(resource==='legal-identity'){
  await requireRole(req,['admin','super_admin']);
  const identity=normalizeIdentity(x);
  ensure(identity.complete,'Informe nome legal, CPF/CNPJ válido, endereço comercial completo e e-mail de contato.',400);
  await transaction(async c=>{
   for(const key of IDENTITY_FIELDS){
    await c.query(`INSERT INTO store_settings(key,value,sensitive,updated_by) VALUES($1,$2,false,$3)
      ON CONFLICT(key) DO UPDATE SET value=$2,sensitive=false,updated_by=$3,updated_at=now()`,
     [key,JSON.stringify(identity[key]),u.id]);
   }
  });
  // Auditoria sem incluir documento ou endereço nos logs.
  await audit(u.id,'store.legal_identity.updated','setting','legal_identity',null,{complete:true});
  return ok({updated:true,complete:true});
 }
 if(resource==='settings'){
  await requireRole(req,['admin','super_admin']);const key=txt(x.key,80);const allowedGeneral=['store_name','support_email','support_whatsapp'];const sensitive=['shipping_flat_cents','storefront_sales_enabled'];
  ensure(allowedGeneral.includes(key)||(['admin','super_admin'].includes(u.role)&&sensitive.includes(key)),'Configuração restrita.',403);let value=x.value;
  if(key==='shipping_flat_cents')ensure(value===null||(Number.isInteger(value)&&value>=0),'Frete inválido.');
  if(key==='storefront_sales_enabled')ensure(value===false,'Vendas reais estão bloqueadas neste pacote. O sandbox é obrigatório.',403);
  if(allowedGeneral.includes(key)){value=txt(value,200)}
  await sql('INSERT INTO store_settings(key,value,updated_by) VALUES($1,$2,$3) ON CONFLICT(key) DO UPDATE SET value=$2,updated_by=$3,updated_at=now()',[key,JSON.stringify(value),u.id]);await audit(u.id,'settings.update','setting',key,null,{value});return ok({updated:true});
 }
 if(resource==='request'){
  await requireRole(req,['admin','super_admin']);ensure(uuid(x.id)&&['open','under_review','approved','rejected','resolved'].includes(x.status),'Solicitação inválida.');
  await transaction(async c=>{const current=await c.query('SELECT status FROM customer_requests WHERE id=$1 FOR UPDATE',[x.id]);ensure(current.rowCount,'Solicitação não encontrada.',404);if(current.rows[0].status===x.status)return;
  const labels={open:'Aberta',under_review:'Em análise',approved:'Aprovada para tratamento',rejected:'Rejeitada',resolved:'Resolvida'};
  await c.query("UPDATE customer_requests SET status=$1,admin_note=$2,resolved_at=CASE WHEN $1 IN ('resolved','rejected') THEN now() ELSE NULL END WHERE id=$3",[x.status,txt(x.note,1200),x.id]);
  await c.query("INSERT INTO customer_request_messages(request_id,sender_kind,sender_user_id,body) VALUES($1,'admin',$2,$3)",[x.id,u.id,'Situação da solicitação: '+labels[x.status]+'.']);
  await c.query('INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,after_data) VALUES($1,$2,$3,$4,$5)',[u.id,'request.update','request',x.id,JSON.stringify({status:x.status})]);});return ok({updated:true});
 }
 throw new HttpError(404,'Recurso não encontrado.');
 }catch(e){return fail(e)}}
