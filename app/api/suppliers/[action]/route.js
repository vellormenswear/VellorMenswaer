import {isLocalDelivery,LOCAL_DELIVERY_NAME} from '@/lib/local-delivery.mjs';
import {after} from 'next/server';
import {refreshClothingPhotosSafely} from '@/lib/clothing-photo-cache.mjs';
import {createSupplierAccount} from '@/lib/supplier-registration';
import {supplierListings,mutateSupplierListing,reviewSupplierListing} from '@/lib/supplier-listings';
import {sql,db,transaction,audit} from '@/lib/db';
import {applyMarketplaceMigrations} from '@/lib/marketplace-auto-schema.mjs';
import {requireUser,requireRole,publicUser} from '@/lib/auth';
import {ok,fail,body,originGuard,ensure,uuid,txt,email,HttpError} from '@/lib/http';
import {randomToken,sha256,passwordHash} from '@/lib/security';
import {isBrazilianDocument} from '@/lib/store-identity.mjs';
import {parseSupplierPix,supplierPixSummary} from '@/lib/supplier-pix.mjs';
import {supplierSubmissionView} from '@/lib/supplier-private-view.mjs';
import {ownsAcquisitionSource,orderAcquisitionSources,currentAcquisitionSources} from '@/lib/vellorsnekers-acquisition-sources.mjs';
import {SNECKERS_SUPPLIER_ID,SNECKERS_TERMS_KEY} from '@/lib/superfrete-config.mjs';
import {publicLabels} from '@/lib/superfrete-tracking.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const adminRoles=['admin','super_admin'];
// Somente o fornecedor dono do grupo visualiza os avisos. O marcador de leitura
// é independente do painel administrativo, que usa notifications.read_at.
async function supplierNotices(supplierId){
 const relation=await sql("SELECT to_regclass('public.supplier_notification_reads') AS table_ref");
 const ready=Boolean(relation.rows[0]?.table_ref);
 const selectRead=ready?'r.read_at':'NULL::timestamptz AS read_at';
 const joinRead=ready?'LEFT JOIN supplier_notification_reads r ON r.notification_id=n.id AND r.supplier_id=g.supplier_id':'';
 const result=await sql(`SELECT n.id,n.kind,n.created_at,n.title,n.payload,${selectRead},
  g.id AS group_id,g.supplier_amount_cents,g.fulfillment_status,g.payment_status,o.order_number
  FROM supplier_order_groups g
  JOIN orders o ON o.id=g.order_id
  JOIN notifications n ON n.order_id=g.order_id AND n.payload->>'group_id'=g.id::text
  ${joinRead}
  WHERE g.supplier_id=$1 AND n.kind IN ('supplier_payment_pending','supplier_paid','supplier_size_changed')
  ORDER BY n.created_at DESC LIMIT 80`,[supplierId]);
 return result.rows;
}

async function supplierOrders(supplierId){const result=await sql(`SELECT g.id,g.order_id,g.payment_status,g.fulfillment_status,g.supplier_amount_cents,g.preparation_days,g.delivery_days_min,g.delivery_days_max,g.tracking_code,g.carrier,g.created_at,g.paid_at,g.posted_at,(g.supplier_id='${SNECKERS_SUPPLIER_ID}'::uuid AND COALESCE(g.items_snapshot->0->'superfrete'->>'mode'='local_delivery',false)) AS local_delivery,(g.supplier_id='${SNECKERS_SUPPLIER_ID}'::uuid AND COALESCE(g.items_snapshot->0->'superfrete'->>'service_id' IN ('1','2','3','31','33'),false)) AS superfrete_managed,CASE WHEN (g.supplier_id='${SNECKERS_SUPPLIER_ID}'::uuid AND COALESCE(g.items_snapshot->0->'superfrete'->>'service_id' IN ('1','2','3','31','33'),false)) THEN (SELECT value->'labels' FROM store_settings WHERE key='superfrete_shipment:'||g.id::text AND sensitive=true) ELSE NULL END AS sf_labels,o.order_number,(SELECT n.id FROM notifications n WHERE n.order_id=g.order_id AND n.payload->>'group_id'=g.id::text AND n.kind='supplier_size_changed' ORDER BY n.created_at DESC,n.id DESC LIMIT 1) AS size_revision,CASE WHEN g.payment_status='approved' AND g.fulfillment_status<>'awaiting_payout' THEN o.recipient_snapshot ELSE NULL END AS recipient_snapshot,
   COALESCE(json_agg(json_build_object('id',i.id,'sku',i.sku_snapshot,'product_code',p.product_code,'product_slug',p.slug,'name',oi.product_name_snapshot,'variant',oi.variant_snapshot,'image_url',oi.image_url_snapshot,'size',i.size_snapshot,'qty',i.quantity,'cost_cents',i.unit_cost_cents)) FILTER(WHERE i.id IS NOT NULL),'[]') AS items FROM supplier_order_groups g JOIN orders o ON o.id=g.order_id LEFT JOIN supplier_order_items i ON i.group_id=g.id LEFT JOIN order_items oi ON oi.id=i.order_item_id AND oi.order_id=g.order_id LEFT JOIN product_variants v ON v.id=i.variant_id LEFT JOIN products p ON p.id=v.product_id WHERE g.supplier_id=$1 GROUP BY g.id,o.id ORDER BY g.created_at DESC LIMIT 150`,[supplierId]);
 if(ownsAcquisitionSource(supplierId)&&result.rows.length){const links=new Map((await orderAcquisitionSources(sql,{groupIds:result.rows.map(g=>g.id)})).map(x=>[x.supplier_item_id,x.source_url]));result.rows=result.rows.map(({sf_labels,...g})=>({...g,internal_acquisition:true,superfrete_shipments:publicLabels(Array.isArray(sf_labels)?sf_labels:[]),items:g.items.map(i=>links.has(i.id)?{...i,acquisition_url:links.get(i.id)}:i)}));}
 return result;}

async function supplierDashboardRevision(supplierId){
 const r=await sql(`WITH own_groups AS (SELECT id,order_id,xmin FROM supplier_order_groups WHERE supplier_id=$1 AND order_id IS NOT NULL),
 own_products AS (SELECT id,xmin FROM products WHERE supplier_id=$1 AND launch_archived_at IS NULL)
 SELECT md5(jsonb_build_array(
  (SELECT s.xmin::text||':'||u.xmin::text FROM suppliers s JOIN users u ON u.id=s.user_id WHERE s.id=$1),
  (SELECT pix.xmin::text FROM supplier_pix_accounts pix WHERE pix.supplier_id=$1),
  (SELECT string_agg(p.id::text||':'||p.xmin::text,',' ORDER BY p.id) FROM own_products p),
  (SELECT string_agg(v.id::text||':'||v.xmin::text,',' ORDER BY v.id) FROM product_variants v JOIN own_products p ON p.id=v.product_id),
  (SELECT string_agg(s.id::text||':'||s.xmin::text,',' ORDER BY s.id) FROM supplier_submissions s WHERE s.supplier_id=$1 AND s.status<>'deleted'),
  (SELECT string_agg(g.id::text||':'||g.xmin::text,',' ORDER BY g.id) FROM own_groups g),
  (SELECT string_agg(sf.key||':'||sf.xmin::text,',' ORDER BY sf.key) FROM own_groups g JOIN store_settings sf ON sf.key='superfrete_shipment:'||g.id::text AND sf.sensitive=true WHERE $1::uuid='${SNECKERS_SUPPLIER_ID}'::uuid),
  (SELECT string_agg(sf.key||':'||sf.xmin::text,',' ORDER BY sf.key) FROM store_settings sf WHERE $1::uuid='${SNECKERS_SUPPLIER_ID}'::uuid AND sf.sensitive=true AND left(sf.key,length('vellorsnekers_source:'))='vellorsnekers_source:'),
  (SELECT string_agg(o.id::text||':'||o.xmin::text,',' ORDER BY o.id) FROM orders o JOIN own_groups g ON g.order_id=o.id),
  (SELECT string_agg(i.id::text||':'||i.xmin::text,',' ORDER BY i.id) FROM supplier_order_items i JOIN own_groups g ON g.id=i.group_id),
  (SELECT string_agg(oi.id::text||':'||oi.xmin::text,',' ORDER BY oi.id) FROM order_items oi JOIN supplier_order_items i ON i.order_item_id=oi.id JOIN own_groups g ON g.id=i.group_id),
  (SELECT string_agg(n.id::text||':'||n.xmin::text,',' ORDER BY n.id) FROM notifications n JOIN own_groups g ON n.order_id=g.order_id AND n.payload->>'group_id'=g.id::text WHERE n.kind IN ('supplier_payment_pending','supplier_paid','supplier_size_changed')),
  (SELECT string_agg(r.notification_id::text||':'||r.xmin::text,',' ORDER BY r.notification_id) FROM supplier_notification_reads r WHERE r.supplier_id=$1),
  (SELECT string_agg(r.id::text||':'||r.xmin::text,',' ORDER BY r.id) FROM supplier_price_requests r WHERE r.supplier_id=$1),
  (SELECT string_agg(c.id::text||':'||c.xmin::text,',' ORDER BY c.id) FROM categories c)
 )::text) AS revision`,[supplierId]);
 return r.rows[0].revision;
}

async function currentSupplier(req){const u=await requireUser(req);ensure(u.role==='supplier','Somente fornecedores podem acessar esta operação.',403);const r=await sql('SELECT * FROM suppliers WHERE user_id=$1 AND launch_archived_at IS NULL',[u.id]);ensure(r.rowCount&&r.rows[0].status==='active','Fornecedor não habilitado.',403);return {user:u,supplier:r.rows[0]}}
const activeSupplier=async(id)=>{const r=await sql("SELECT id FROM suppliers WHERE id=$1 AND status='active' AND integration_provider IS NULL",[id]);ensure(r.rowCount,'Fornecedor indisponível.',409)};
export async function GET(req,{params}){try{const {action}=await params;const q=new URL(req.url).searchParams;
 if(action==='invite-check'){const token=txt(q.get('token'),200);const r=await sql('SELECT email,expires_at FROM supplier_invites WHERE token_hash=$1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>now()',[sha256(token)]);ensure(r.rowCount,'Convite inválido, vencido ou utilizado.',404);return ok({invite:r.rows[0]})}
 if(action.startsWith('admin-')){const admin=await requireRole(req,adminRoles);
  if(action==='admin-review-status'){
   const id=q.get('id'),revision=Number(q.get('revision')),decision=q.get('decision');ensure(uuid(id)&&Number.isSafeInteger(revision)&&revision>0&&['approved','rejected'].includes(decision),'Revisão inválida.');
   const allowed=decision==='rejected'?['rejected','reject_new_variants']:['approved'];
   const result=(await sql("SELECT after_data->>'decision' AS decision,after_data->>'productId' AS product_id FROM audit_logs WHERE actor_id=$1 AND action='supplier.review' AND resource_type='supplier_submission' AND resource_id=$2 AND after_data->>'revision'=$3 AND after_data->>'decision'=ANY($4::text[]) ORDER BY id DESC LIMIT 1",[admin.id,id,String(revision),allowed])).rows[0];
   return ok({confirmed:!!result,...(result?{productId:result.product_id,new_variants_rejected:result.decision==='reject_new_variants'}:{})});
  }
  if(action==='admin-list'){
   const view=q.get('view'),registryOnly=view==='registry',pendingOnly=view==='pending';
   const [suppliers,invites,queue,categories,unlinked]=await Promise.all([
    pendingOnly?sql("SELECT s.id,s.business_name,s.integration_provider FROM suppliers s LEFT JOIN users u ON u.id=s.user_id WHERE s.launch_archived_at IS NULL AND (s.integration_provider='youdraw' OR (u.id IS NOT NULL AND u.launch_archived_at IS NULL)) ORDER BY s.created_at DESC"):sql(`SELECT s.*,u.full_name,u.email,EXISTS(SELECT 1 FROM supplier_pix_accounts pix WHERE pix.supplier_id=s.id) AS pix_registered FROM suppliers s LEFT JOIN users u ON u.id=s.user_id WHERE s.launch_archived_at IS NULL AND (s.integration_provider='youdraw' OR (u.id IS NOT NULL AND u.launch_archived_at IS NULL)) ORDER BY s.created_at DESC`),
    pendingOnly?null:sql('SELECT id,email,expires_at,used_at,revoked_at,created_at FROM supplier_invites ORDER BY created_at DESC LIMIT 70'),
    registryOnly?null:sql(`SELECT sub.*,s.business_name,to_jsonb(p)->'showcase_photo' AS showcase_photo FROM supplier_submissions sub JOIN suppliers s ON s.id=sub.supplier_id LEFT JOIN products p ON p.id=sub.product_id WHERE sub.status<>'deleted' ORDER BY (sub.status='pending') DESC,sub.created_at DESC LIMIT 100`),
    registryOnly?null:sql('SELECT c.id,c.name,c.slug,c.parent_id FROM categories c LEFT JOIN categories root ON root.id=c.parent_id WHERE c.active AND COALESCE(root.active,true) ORDER BY c.name'),
    registryOnly?null:sql(`SELECT COUNT(*)::int AS total FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.supplier_id IS NULL AND p.launch_archived_at IS NULL`)
   ]);if(queue){const own=queue.rows.filter(s=>ownsAcquisitionSource(s.supplier_id));const sources=await currentAcquisitionSources(sql,own[0]?.supplier_id,own.flatMap(s=>(s.variants||[]).map(v=>v.sku)));const terms=own.length?(await sql('SELECT value FROM store_settings WHERE key=$1',[SNECKERS_TERMS_KEY])).rows[0]?.value||{}:{};queue.rows=queue.rows.map(s=>ownsAcquisitionSource(s.supplier_id)?{...s,acquisition_terms:terms[s.product_id]||null,variants:(s.variants||[]).map(v=>sources.has(String(v.sku).toUpperCase())?{...v,acquisition_url:sources.get(String(v.sku).toUpperCase())}:v)}:s);}
  return ok({suppliers:suppliers.rows,...(invites?{invites:invites.rows}:{}),...(queue?{queue:queue.rows}:{}),...(categories?{categories:categories.rows}:{}),...(unlinked?{unlinked_variants:unlinked.rows[0].total}:{})})
  }
  if(action==='admin-cancellations'){
   const r=await sql(`SELECT g.id,g.supplier_id,g.order_id,g.provider_payment_id,g.payment_status,g.fulfillment_status,g.canceled_reason,s.business_name,ce.error_message FROM supplier_order_groups g JOIN suppliers s ON s.id=g.supplier_id LEFT JOIN supplier_cancel_events ce ON ce.group_id=g.id WHERE g.fulfillment_status='cancel_requested' OR g.payment_status IN ('refund_failed','refund_pending') ORDER BY g.updated_at DESC LIMIT 100`);return ok({groups:r.rows})
  }
  if(action==='admin-shipped'){
   const r=await sql(`SELECT g.id,g.order_id,g.supplier_id,s.business_name,g.carrier,g.tracking_code,g.posted_at,g.payment_status FROM supplier_order_groups g JOIN suppliers s ON s.id=g.supplier_id WHERE g.fulfillment_status='shipped' AND g.payment_status='approved' ORDER BY g.posted_at DESC LIMIT 100`);return ok({groups:r.rows})
  }
  if(action==='admin-overdue'){
   const r=await sql(`SELECT g.id,g.order_id,g.supplier_id,s.business_name,g.paid_at,g.preparation_days,g.fulfillment_status,g.payment_status,g.posted_at FROM supplier_order_groups g JOIN suppliers s ON s.id=g.supplier_id WHERE g.payment_status='approved' AND g.fulfillment_status IN ('paid','preparing') ORDER BY g.paid_at ASC LIMIT 300`);return ok({groups:r.rows})
  }
  if(action==='admin-price-requests'){return ok({requests:(await sql("SELECT r.*,s.business_name,v.sku,v.label,v.price_cents,v.supplier_cost_cents FROM supplier_price_requests r JOIN suppliers s ON s.id=r.supplier_id JOIN product_variants v ON v.id=r.variant_id ORDER BY (r.status='pending') DESC,r.created_at DESC LIMIT 150")).rows})}
  if(action==='admin-legacy'){const r=await sql(`SELECT v.id AS variant_id,v.sku,v.label,v.price_cents,v.supplier_cost_cents,p.name,p.id AS product_id,p.supplier_id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.launch_archived_at IS NULL AND (p.supplier_id IS NULL OR v.supplier_cost_cents IS NULL) ORDER BY p.created_at,v.created_at LIMIT 200`);return ok({variants:r.rows})}
  if(action==='admin-finance'){
   const [groups,extras,totals,allAdjustments]=await Promise.all([
    sql(`SELECT g.id,g.order_id,g.supplier_id,s.business_name,g.amount_cents,COALESCE(j.provider_amount_cents,g.supplier_amount_cents) AS supplier_amount_cents,CASE WHEN j.provider_amount_cents IS NOT NULL THEN g.amount_cents-j.provider_amount_cents ELSE g.marketplace_fee_cents END AS marketplace_fee_cents,g.mp_fee_cents,g.payment_status,g.fulfillment_status,g.created_at FROM supplier_order_groups g JOIN suppliers s ON s.id=g.supplier_id LEFT JOIN youdraw_order_jobs j ON j.group_id=g.id ORDER BY g.created_at DESC LIMIT 300`),
    sql('SELECT * FROM finance_adjustments ORDER BY created_at DESC LIMIT 200'),
    sql("SELECT COALESCE(SUM(amount_cents) FILTER(WHERE payment_status='approved'),0)::bigint AS revenue,COALESCE(SUM(CASE WHEN j.provider_amount_cents IS NOT NULL THEN g.amount_cents-j.provider_amount_cents ELSE g.marketplace_fee_cents END) FILTER(WHERE g.payment_status='approved'),0)::bigint AS commissions,COUNT(*) FILTER(WHERE payment_status='approved' AND mp_fee_cents IS NULL)::int AS fees_unreconciled,COALESCE(SUM(amount_cents) FILTER(WHERE payment_status IN ('refund_pending','refund_failed')),0)::bigint AS pending_refund_risk FROM supplier_order_groups g LEFT JOIN youdraw_order_jobs j ON j.group_id=g.id"),
    sql("SELECT COALESCE(SUM(amount_cents) FILTER(WHERE kind='expense'),0)::bigint AS expenses,COALESCE(SUM(amount_cents) FILTER(WHERE kind='loss'),0)::bigint AS losses,COALESCE(SUM(amount_cents) FILTER(WHERE kind='recovery'),0)::bigint AS recoveries FROM finance_adjustments")
   ]);return ok({groups:groups.rows,adjustments:extras.rows,totals:totals.rows[0],adjustment_totals:allAdjustments.rows[0],reserve_percent:20})
  }
  throw new HttpError(404,'Ação desconhecida.');
 }
 const {supplier,user}=await currentSupplier(req);
 if(action==='notifications'){const [notifications,orders]=await Promise.all([supplierNotices(supplier.id),supplierOrders(supplier.id)]);return ok({notifications,orders:orders.rows});}
 if(action==='listings')return ok({listings:await supplierListings(supplier.id)});
 if(action==='dashboard'){
  const revision=await supplierDashboardRevision(supplier.id);
  if(q.get('revision')===revision)return ok({unchanged:true,revision});
  const portalOnly=q.get('view')==='portal';
  const [subs,products,orders,changes,notices,pixAccount,listings,categories]=await Promise.all([
   portalOnly?null:sql('SELECT * FROM supplier_submissions WHERE supplier_id=$1 AND status<>\'deleted\' ORDER BY created_at DESC LIMIT 100',[supplier.id]),
   sql(`SELECT p.id,p.name,p.slug,p.product_code,p.active,p.hidden,v.id AS variant_id,v.sku,v.label,v.sizes,v.stock,v.stock_mode,v.supplier_available,v.reported_stock,v.supplier_cost_cents,v.primary_image_url,v.preparation_days,v.delivery_days_min,v.delivery_days_max FROM products p JOIN product_variants v ON v.product_id=p.id WHERE p.supplier_id=$1 AND p.launch_archived_at IS NULL AND COALESCE(p.supplier_listing_status,'approved')='approved' AND v.supplier_retired_at IS NULL ORDER BY p.created_at DESC LIMIT 200`,[supplier.id]),
   supplierOrders(supplier.id),
   portalOnly?null:sql('SELECT id,variant_id,requested_cost_cents,status,created_at FROM supplier_price_requests WHERE supplier_id=$1 ORDER BY created_at DESC LIMIT 100',[supplier.id]),
   supplierNotices(supplier.id),
   sql('SELECT pix_type,pix_key,holder_name,updated_at FROM supplier_pix_accounts WHERE supplier_id=$1',[supplier.id]),
   supplierListings(supplier.id),
   sql(`SELECT c.id,c.name,c.slug,c.sort_order,to_jsonb(c)->>'parent_id' AS parent_id,to_jsonb(c)->>'image_url' AS image_url,p.slug AS parent_slug FROM categories c LEFT JOIN categories p ON p.id=(to_jsonb(c)->>'parent_id')::uuid WHERE c.active AND (p.id IS NULL OR p.active) ORDER BY c.sort_order,c.name`)]);
  return ok({revision,user:publicUser(user),listings,categories:categories.rows,supplier,...(subs?{submissions:subs.rows.map(supplierSubmissionView)}:{}),products:products.rows,orders:orders.rows,internal_acquisition:ownsAcquisitionSource(supplier.id),pix_account:ownsAcquisitionSource(supplier.id)?null:supplierPixSummary(pixAccount.rows[0]),...(changes?{price_requests:changes.rows}:{}),notifications:notices})
 }
 throw new HttpError(404,'Recurso desconhecido.');
 }catch(e){return fail(e)}}
export async function POST(req,{params}){try{originGuard(req);const {action}=await params;const x=await body(req,120000);
 if(action.startsWith('admin-')){const u=await requireRole(req,adminRoles);
  if(action==='admin-create'){
   const mail=email(x.email),name=txt(x.name,120),business=txt(x.business_name,160),document=txt(x.document,30).replace(/\D/g,''),pix=parseSupplierPix(x);
   ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)&&name.length>=3&&business.length>=3&&isBrazilianDocument(document),'Informe nome, empresa, e-mail e CPF/CNPJ válido.',400);
   ensure(typeof x.password==='string'&&x.password.length>=12&&x.password.length<=128,'A senha inicial deve conter entre 12 e 128 caracteres.',400);
   ensure(pix,'Informe uma chave Pix válida e o nome do titular.',400);
   await applyMarketplaceMigrations(()=>db().connect());
   const hashed=await passwordHash(x.password);
   try{
    const result=await transaction(async c=>{
     const exists=await c.query('SELECT id FROM users WHERE lower(email)=$1',[mail]);
     ensure(!exists.rowCount,'Já existe uma conta com este e-mail. Nenhuma conta existente será alterada.',409);
     const account=await createSupplierAccount(c,{name,mail,hashed,phone:txt(x.phone,30),business,document,address:txt(x.address,600),pix});
     const id=account.supplier_id;
     await c.query('INSERT INTO audit_logs(actor_id,action,resource_type,resource_id,after_data) VALUES($1,$2,$3,$4,$5)',[u.id,'supplier.admin_created','supplier',id,JSON.stringify({registration:'manual',pix_type:pix.pix_type})]);
     return {supplier_id:id};
    });
    return ok({created:true,...result},201);
   }catch(e){if(e.code==='23505')throw new HttpError(409,'Já existe uma conta com os dados informados.');throw e;}
  }
  if(action==='admin-invite'){
   await applyMarketplaceMigrations(()=>db().connect());
   const token=randomToken();
   await sql("INSERT INTO supplier_invites(email,token_hash,created_by,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",['',sha256(token),u.id]);
   await audit(u.id,'supplier.invite','supplier_invite',null,null,{delivery:'manual_link'});
   const invitePath='/fornecedor/cadastro?token='+encodeURIComponent(token);return ok({invite_path:invitePath,invite_url:new URL(invitePath,new URL(req.url).origin).href,expires_days:7},201)
  }
  if(action==='admin-invite-revoke'){ensure(uuid(x.id),'Convite inválido.');await sql('UPDATE supplier_invites SET revoked_at=now() WHERE id=$1 AND used_at IS NULL',[x.id]);await audit(u.id,'supplier.invite_revoke','supplier_invite',x.id);return ok({revoked:true})}
  if(action==='admin-suspend'){ensure(uuid(x.id),'Fornecedor inválido.');const status=x.suspended?'suspended':'active';const r=await sql('UPDATE suppliers SET status=$1,updated_at=now() WHERE id=$2 AND launch_archived_at IS NULL RETURNING user_id',[status,x.id]);ensure(r.rowCount,'Fornecedor inexistente.',404);await sql('UPDATE users SET suspended_at=$1 WHERE id=$2',[x.suspended?new Date():null,r.rows[0].user_id]);if(x.suspended)await sql('DELETE FROM sessions WHERE user_id=$1',[r.rows[0].user_id]);await audit(u.id,'supplier.status','supplier',x.id,null,{status});return ok({status})}
  if(action==='admin-review'){const reviewed=await reviewSupplierListing(u,x);if(x.decision==='approved'&&reviewed.productId&&process.env.VELLOR_IMAGES_S3_ENDPOINT)after(()=>refreshClothingPhotosSafely(sql,{productId:reviewed.productId,deadline:Date.now()+40000}));return ok(reviewed);}
  if(action==='admin-assign-legacy'){
   ensure(uuid(x.supplier_id)&&uuid(x.variant_id),'Identificador inválido.');const cost=Number(x.cost_cents);ensure(Number.isInteger(cost)&&cost>=1,'Preço de fornecimento inválido.');await activeSupplier(x.supplier_id);
   const v=await transaction(async c=>{const r=await c.query(`SELECT v.*,p.supplier_id,p.id AS product_id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=$1 FOR UPDATE`,[x.variant_id]);ensure(r.rowCount,'Variação inexistente.',404);const p=r.rows[0];ensure(!p.supplier_id||p.supplier_id===x.supplier_id,'Produto atribuído a outro fornecedor.',409);ensure(p.price_cents!==null,'Preço final ainda não definido.',409);
    await c.query('UPDATE products SET supplier_id=$1 WHERE id=$2',[x.supplier_id,p.product_id]);await c.query('UPDATE product_variants SET supplier_cost_cents=$1,stock_mode=$2,stock=NULL,supplier_available=true WHERE id=$3',[cost,'availability',x.variant_id]);return p});
   await audit(u.id,'supplier.legacy_assign','variant',x.variant_id,null,{supplier_id:x.supplier_id,cost_cents:cost});return ok({updated:true,product_id:v.product_id})
  }
  if(action==='admin-refund-retry'){
    ensure(uuid(x.group_id),'Pedido inválido.',400);
    const item=await sql("SELECT id,payment_status FROM supplier_order_groups WHERE id=$1 AND payment_status IN ('refund_pending','refund_failed')",[x.group_id]);
    ensure(item.rowCount,'Não há reembolso pendente.',409);
    return ok({requires_admin:true,refund_pending:true,refund_confirmed:false,
     message:'Reembolso exige conferência administrativa no provedor original. Nenhum valor foi devolvido automaticamente.'});
   }
   if(action==='admin-delivered'){
   ensure(uuid(x.group_id)&&txt(x.proof,500).length>=8,'Informe o comprovante de entrega.',400);
   const r=await sql(`UPDATE supplier_order_groups SET fulfillment_status='delivered',delivered_at=now(),updated_at=now() WHERE id=$1 AND fulfillment_status='shipped' AND payment_status='approved' AND NOT EXISTS(SELECT 1 FROM suppliers s WHERE s.id=supplier_order_groups.supplier_id AND s.integration_provider='youdraw') RETURNING id,order_id,items_snapshot->0->'superfrete' AS sf`,[x.group_id]);ensure(r.rowCount,'Pedido ainda não está postado ou não pode ser encerrado.',409);
   if(isLocalDelivery(r.rows[0].sf))await sql("UPDATE orders o SET status='delivered',updated_at=now() WHERE o.id=$1 AND o.payment_status='approved' AND o.status='shipped' AND NOT EXISTS(SELECT 1 FROM supplier_order_groups g WHERE g.order_id=o.id AND g.fulfillment_status<>'delivered')",[r.rows[0].order_id]);
   await audit(u.id,'supplier.order_delivered','supplier_group',x.group_id,null,{proof:txt(x.proof,500)});return ok({updated:true});
  }
  if(action==='admin-price-review'){
   ensure(uuid(x.id)&&['approved','rejected'].includes(x.decision),'Dados inválidos.');
   const r=await transaction(async c=>{const z=await c.query('SELECT * FROM supplier_price_requests WHERE id=$1 FOR UPDATE',[x.id]);ensure(z.rowCount&&z.rows[0].status==='pending','Solicitação indisponível.',409);const item=z.rows[0];if(x.decision==='approved')await c.query('UPDATE product_variants SET supplier_cost_cents=$1,updated_at=now() WHERE id=$2',[item.requested_cost_cents,item.variant_id]);await c.query('UPDATE supplier_price_requests SET status=$1,note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$4',[x.decision,txt(x.note,500),u.id,x.id]);return item});
   await audit(u.id,'supplier.price_review','supplier_price_request',x.id,null,{decision:x.decision});return ok({updated:true})
  }
  if(action==='admin-finance-adjustment'){
   ensure(['expense','loss','recovery'].includes(x.kind),'Tipo inválido.');const amount=Number(x.amount_cents);ensure(Number.isInteger(amount)&&amount>0&&amount<100000000,'Valor inválido.');const note=txt(x.note,600);ensure(note.length>=5,'Informe o motivo.');const g=uuid(x.group_id)?x.group_id:null;
   const r=await sql('INSERT INTO finance_adjustments(group_id,kind,amount_cents,note,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id',[g,x.kind,amount,note,u.id]);await audit(u.id,'finance.adjustment','finance_adjustment',r.rows[0].id,null,{kind:x.kind,amount_cents:amount});return ok({id:r.rows[0].id})
  }
  throw new HttpError(404,'Ação desconhecida.');
 }
 const {user,supplier}=await currentSupplier(req);
 if(action==='address'){
  ensure(typeof x.address==='string'&&x.address.trim().length>0&&x.address.length<=600,'Informe o endereço comercial.',400);
  const address=txt(x.address,600);
  await sql('UPDATE suppliers SET address_text=$2,updated_at=now() WHERE id=$1 AND user_id=$3',[supplier.id,address,user.id]);
  await audit(user.id,'supplier.address_updated','supplier',supplier.id,null,{address_updated:true});
  return ok({updated:true});
 }
 if(action==='pix-account'){
  ensure(!ownsAcquisitionSource(supplier.id),'Fornecedor interno não recebe repasse Pix.',409);
  const pix=await transaction(async c=>{
   const current=(await c.query('SELECT pix_type,pix_key,holder_name FROM supplier_pix_accounts WHERE supplier_id=$1 FOR UPDATE',[supplier.id])).rows[0];
   const rawKey=String(x.pix_key||'').trim();
   if(!rawKey)ensure(current&&x.pix_type===current.pix_type,'Informe a nova chave Pix.',400);
   const next=parseSupplierPix({...x,pix_key:rawKey||current?.pix_key});
   ensure(next,'Informe dados Pix válidos.',400);
   const result=await c.query(`INSERT INTO supplier_pix_accounts(supplier_id,pix_type,pix_key,holder_name)
    VALUES($1,$2,$3,$4) ON CONFLICT(supplier_id)
    DO UPDATE SET pix_type=$2,pix_key=$3,holder_name=$4,updated_at=now()
    RETURNING pix_type,pix_key,holder_name,updated_at`,[supplier.id,next.pix_type,next.pix_key,next.holder_name]);
   return result.rows[0];
  });
  await audit(user.id,'supplier.pix_updated','supplier',supplier.id,null,{pix_type:pix.pix_type});
  return ok({updated:true,pix_account:supplierPixSummary(pix)});
 }
 if(action==='notification-read'){
  ensure(uuid(x.notification_id),'Aviso inválido.',400);
  // Prova de titularidade usando o grupo de pedido e o ID do aviso (nunca user_id do cliente).
  const found=await sql(`SELECT n.id FROM notifications n
    JOIN supplier_order_groups g ON g.order_id=n.order_id AND n.payload->>'group_id'=g.id::text
    WHERE n.id=$1 AND g.supplier_id=$2 AND n.kind IN ('supplier_payment_pending','supplier_paid','supplier_size_changed')`,
    [x.notification_id,supplier.id]);
  ensure(found.rowCount===1,'Aviso não pertence ao fornecedor.',403);
  await sql('INSERT INTO supplier_notification_reads(supplier_id,notification_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
    [supplier.id,x.notification_id]);
  return ok({read:true});
 }
 if(action==='request-price'||action==='leadtime')throw new HttpError(409,'Edite o anúncio para solicitar a alteração.');
 if(['submit','edit','deactivate','reactivate','delete'].includes(action))return ok(await mutateSupplierListing(user,supplier,action,x),action==='submit'?201:200);
 if(action==='inventory'){
  ensure(uuid(x.variant_id),'Variação inválida.');ensure(typeof x.available==='boolean','Informe a disponibilidade.');const mode='availability';const qty=null;
  const r=await transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock_shared(8033340)');return c.query(`UPDATE product_variants v SET stock_mode=$1::text,stock=CASE WHEN $1::text='availability' THEN NULL ELSE $2::integer END,supplier_available=$3::boolean,updated_at=now() FROM products p WHERE v.product_id=p.id AND p.supplier_id=$4 AND v.id=$5 AND p.launch_archived_at IS NULL AND COALESCE(p.supplier_listing_status,'approved')='approved' AND v.supplier_retired_at IS NULL AND ($1::text='availability' OR cardinality(v.sizes)=1) RETURNING v.id`,[mode,qty,x.available&&(x.stock_mode!=='quantity'||Number.isSafeInteger(Number(x.stock))&&Number(x.stock)>0),supplier.id,x.variant_id])});ensure(r.rowCount,'Variação não encontrada.',404);await audit(user.id,'supplier.inventory','variant',x.variant_id);return ok({updated:true})
 }
 if(action==='ship'){
  ensure(uuid(x.group_id),'Pedido inválido.');let carrier=txt(x.carrier,120),tracking=txt(x.tracking,150);
  const r=await transaction(async c=>{const group=await c.query("SELECT id,order_id,items_snapshot->0->'superfrete' AS sf FROM supplier_order_groups WHERE id=$1 AND supplier_id=$2 FOR UPDATE",[x.group_id,supplier.id]);ensure(group.rowCount,'Pedido indisponível.',404);ensure(!ownsAcquisitionSource(supplier.id)||![1,2,3,31,33].includes(Number(group.rows[0].sf?.service_id)),'A postagem deste pedido é confirmada pela SuperFrete.',409);
   const local=supplier.id===SNECKERS_SUPPLIER_ID&&isLocalDelivery(group.rows[0].sf);if(local){carrier=LOCAL_DELIVERY_NAME;tracking=null;}else ensure(carrier.length>=2&&tracking.length>=4,'Transportadora e rastreamento são obrigatórios.');
   const revisions=await c.query("SELECT n.id,EXISTS(SELECT 1 FROM supplier_notification_reads r WHERE r.supplier_id=$2 AND r.notification_id=n.id) AS acknowledged FROM notifications n WHERE n.order_id=$1 AND n.payload->>'group_id'=$3 AND n.kind='supplier_size_changed' ORDER BY n.created_at DESC,n.id DESC",[group.rows[0].order_id,supplier.id,x.group_id]);
   ensure(!revisions.rowCount||(String(x.size_revision||'')===revisions.rows[0].id&&revisions.rows.every(n=>n.acknowledged)),'O tamanho foi atualizado. Confira os avisos, confirme as alterações e atualize o pedido antes da postagem.',409);
   const result=await c.query(`UPDATE supplier_order_groups g SET fulfillment_status='shipped',carrier=$1,tracking_code=$2,posted_at=now(),updated_at=now() WHERE id=$3 AND supplier_id=$4 AND g.payment_status='approved' AND g.fulfillment_status IN ('paid','preparing') RETURNING id,order_id`,[carrier,tracking,x.group_id,supplier.id]);if(local&&result.rowCount){await c.query("UPDATE orders o SET status='shipped',updated_at=now() WHERE o.id=$1 AND o.payment_status='approved' AND o.status IN ('paid','processing','packing') AND NOT EXISTS(SELECT 1 FROM supplier_order_groups g WHERE g.order_id=o.id AND g.fulfillment_status NOT IN ('shipped','delivered'))",[result.rows[0].order_id]);}return result;});ensure(r.rowCount,'Pedido indisponível para postagem.',409);await audit(user.id,'supplier.order_shipped','supplier_group',x.group_id);return ok({updated:true})
 }
 if(action==='preparing'){
  ensure(uuid(x.group_id),'Pedido inválido.');const r=await sql(`UPDATE supplier_order_groups SET fulfillment_status='preparing',updated_at=now() WHERE id=$1 AND supplier_id=$2 AND payment_status='approved' AND fulfillment_status='paid' RETURNING id`,[x.group_id,supplier.id]);ensure(r.rowCount,'Pedido não pode ser preparado.',409);return ok({updated:true})
 }
 if(action==='cancel'){
  ensure(uuid(x.group_id),'Pedido inválido.');const reason=txt(x.reason,400);ensure(reason.length>=8,'Informe o motivo do cancelamento.');
  const r=await transaction(async c=>{const z=await c.query('SELECT * FROM supplier_order_groups WHERE id=$1 AND supplier_id=$2 FOR UPDATE',[x.group_id,supplier.id]);ensure(z.rowCount,'Pedido não encontrado.',404);const g=z.rows[0];
   ensure(['paid','preparing'].includes(g.fulfillment_status)&&g.payment_status==='approved'&&(!ownsAcquisitionSource(supplier.id)||!g.posted_at),'Cancelamento permitido apenas antes da postagem e após pagamento confirmado.',409);
   await c.query("UPDATE supplier_order_groups SET fulfillment_status='cancel_requested',payment_status='refund_pending',canceled_reason=$1,updated_at=now() WHERE id=$2",[reason,g.id]);
   await c.query('INSERT INTO notifications(order_id,kind,title,payload) VALUES($1,$2,$3,$4)',[g.order_id,'supplier_cancel','Fornecedor cancelou um pedido; reembolso pendente',JSON.stringify({group_id:g.id,reason,supplier_id:supplier.id})]);return g;
  });
  await audit(user.id,'supplier.order_cancel','supplier_group',x.group_id,null,{reason});
  // O reembolso exige conferência administrativa do pagamento original.
   // Não iniciar estorno parcial sem validar o impacto sobre todos os fornecedores.
   return ok({cancel_requested:true,refund_pending:true,requires_admin:true,group_id:r.id,
    message:'Reembolso pendente de análise administrativa.'});
 }
 throw new HttpError(404,'Recurso não encontrado.');
 }catch(e){return fail(e)}}
