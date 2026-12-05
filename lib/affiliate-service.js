import {sql,transaction,auditTx} from '@/lib/db';
import {ensure,HttpError,email,txt,uuid} from '@/lib/http';
import {randomToken,sha256,passwordHash} from '@/lib/security';
import {normalizeAffiliateCoupon} from '@/lib/affiliate-rules.mjs';
import {CONTRACT_TEXT,CONTRACT_VERSION,affiliateApplicant,affiliateContractWithApplicant} from '@/lib/affiliate-contract.mjs';
export async function affiliateContract(query=sql){
 const r=await query("SELECT key,value FROM store_settings WHERE key IN ('legal_name','legal_document')");
 const v=Object.fromEntries(r.rows.map(x=>[x.key,x.value]));
 const identity=[v.legal_name,v.legal_document].filter(Boolean).join(' — ');
 const text=CONTRACT_TEXT+'\n\nContratante: '+(identity||'VellorWear — identificação legal a confirmar')+'\nwww.vellorwear.com.br';
 return {version:CONTRACT_VERSION,text,hash:sha256(text),complete:true};
}
export async function approvedAffiliate(userId,query=sql,{lock=false}={}){
 if(!userId)return false;
 const r=await query("SELECT user_id FROM affiliate_accounts WHERE user_id=$1 AND status='approved'"+(lock?' FOR SHARE':''),[userId]);
 return Boolean(r.rowCount);
}
export async function inviteAffiliate(actor){
 const token=randomToken();
 await sql('INSERT INTO affiliate_invites(token_hash,created_by) VALUES($1,$2)',[sha256(token),actor.id]);
 return {path:'/afiliados/cadastro?convite='+encodeURIComponent(token)};
}
export async function registerAffiliate(x,user){
 const token=String(x.token||'');ensure(/^[A-Za-z0-9_-]{43}$/.test(token),'Convite inválido.');
 let code;try{code=normalizeAffiliateCoupon(x.code)}catch{throw new HttpError(400,'Código do cupom inválido.')}
 const pix=txt(x.pix,200);ensure(pix,'Informe a chave Pix.');
 const contract=await affiliateContract();
 ensure(x.accept===true&&x.contract_hash===contract.hash,'Leia e aceite o contrato atualizado.');
 const mail=email(x.email),name=txt(x.name,120);
 if(user)ensure(user.role==='customer','Use uma conta de cliente.',403);
 else ensure(name.length>=3&&/^\S+@\S+\.\S+$/.test(mail)&&typeof x.password==='string'&&x.password.length>=12&&x.password.length<=128,'Dados de cadastro inválidos.');
 const applicant=affiliateApplicant(x,user);
 ensure(applicant.complete,'Informe CPF ou CNPJ válido e endereço do afiliado.');
 const signedText=affiliateContractWithApplicant(contract.text,applicant);
 const signedHash=sha256(signedText);
 const hash=user?null:await passwordHash(x.password);
 try{return await transaction(async c=>{
  const invite=(await c.query('SELECT id FROM affiliate_invites WHERE token_hash=$1',[sha256(token)])).rows[0];ensure(invite,'Convite inválido.',404);
  const current=await affiliateContract((q,p)=>c.query(q,p));ensure(current.hash===contract.hash,'Contrato atualizado. Leia novamente.',409);
  ensure(!(await c.query('SELECT 1 FROM coupons WHERE code=$1',[code])).rowCount,'Nome do cupom indisponível.',409);
  const uid=user?.id||(await c.query("INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,'customer') RETURNING id",[name,mail,hash])).rows[0].id;
  await c.query('INSERT INTO affiliate_accounts(user_id,invite_id,desired_code,pix_key,contract_version,contract_sha256,contract_accepted_at,contract_text) VALUES($1,$2,$3,$4,$5,$6,now(),$7)',[uid,invite.id,code,pix,contract.version,signedHash,signedText]);
  return {id:uid};
 })}catch(e){if(e.code==='23505')throw new HttpError(409,'E-mail, conta ou cupom já cadastrado.');throw e}
}
export async function reviewAffiliate(actor,id,approve){
 ensure(uuid(id)&&typeof approve==='boolean','Solicitação inválida.');
 return transaction(async c=>{
  const a=(await c.query("SELECT * FROM affiliate_accounts WHERE user_id=$1 AND status='pending' FOR UPDATE",[id])).rows[0];ensure(a,'Cadastro pendente não encontrado.',404);
  const user=(await c.query("SELECT id FROM users WHERE id=$1 AND role='customer' AND suspended_at IS NULL AND launch_archived_at IS NULL FOR UPDATE",[id])).rows[0];ensure(user,'Conta indisponível.',409);
  let couponId=null;
  if(approve){try{couponId=(await c.query("INSERT INTO coupons(code,discount_type,amount,active,created_by) VALUES($1,'percent',500,true,$2) RETURNING id",[a.desired_code,actor.id])).rows[0].id}catch(e){if(e.code==='23505')throw new HttpError(409,'Nome do cupom indisponível.');throw e}}
  await c.query('UPDATE affiliate_accounts SET status=$1,coupon_id=$2,reviewed_by=$3,reviewed_at=now() WHERE user_id=$4',[approve?'approved':'rejected',couponId,actor.id,id]);
  await auditTx(c,actor.id,approve?'affiliate.approve':'affiliate.reject','affiliate',id,null,{status:approve?'approved':'rejected',coupon_id:couponId});
  return {ok:true};
 })
}
// The checkout already records the actual coupon and final product/freight values.
// A commission is derived per paid order and freezes when a real Pix is recorded.
const salesSql=`SELECT a.user_id AS affiliate_id,a.desired_code AS code,o.id AS order_id,o.order_number,u.full_name AS customer_name,o.paid_at,o.subtotal_cents,o.discount_cents,o.shipping_cents,
 COALESCE(ac.product_base_cents,eligible.base_cents)::int AS product_base_cents,
 COALESCE(ac.commission_cents,(eligible.base_cents::bigint*1000/10000)::int) AS commission_cents,
 d.delivered_at,d.delivered_at+interval '240 hours' AS due_at,
 ac.paid_at AS commission_paid_at,ac.commission_cents AS paid_commission_cents,
 CASE WHEN ac.paid_at IS NOT NULL THEN 'paid'
 WHEN o.payment_status<>'approved' OR o.status IN ('canceled','refunded','cancel_requested') OR d.returned THEN 'canceled'
 WHEN eligible.base_cents<10 THEN 'not_eligible'
 WHEN o.status='return_requested' THEN 'return_review'
 WHEN d.delivered_at IS NULL THEN 'awaiting_delivery'
 WHEN d.delivered_at+interval '240 hours'>now() THEN 'waiting'
 ELSE 'available' END AS commission_status
 FROM affiliate_accounts a JOIN orders o ON o.coupon_id=a.coupon_id JOIN users u ON u.id=o.customer_id
 LEFT JOIN affiliate_commissions ac ON ac.order_id=o.id
 LEFT JOIN LATERAL (
  SELECT COALESCE(floor(GREATEST(0,o.total_cents-o.shipping_cents)::numeric * SUM(CASE WHEN item->'affiliate_original'='true'::jsonb THEN (item->>'line_cents')::numeric ELSE 0 END) / NULLIF(SUM((item->>'line_cents')::numeric),0)),0)::int AS base_cents
  FROM supplier_order_groups g CROSS JOIN LATERAL jsonb_array_elements(g.items_snapshot) item WHERE g.order_id=o.id
 ) eligible ON true
 LEFT JOIN LATERAL (
 SELECT CASE WHEN count(*)>0 AND bool_and(g.fulfillment_status='delivered' AND g.delivered_at IS NOT NULL) THEN max(g.delivered_at) END AS delivered_at,
 COALESCE(bool_or(g.payment_status<>'approved' OR g.fulfillment_status IN ('canceled','refunded','returned','cancel_requested')),false) AS returned
 FROM supplier_order_groups g WHERE g.order_id=o.id
 ) d ON true
 WHERE a.status='approved' AND o.customer_id<>a.user_id AND o.paid_at IS NOT NULL`;
export async function affiliateSales(owner=null,query=sql){return (await query(salesSql+(owner?' AND a.user_id=$1':'')+' ORDER BY o.paid_at DESC',owner?[owner]:[])).rows}
export async function affiliateAdmin(){const [a,s]=await Promise.all([sql("SELECT a.user_id,a.desired_code,a.pix_key,a.status,a.created_at,a.reviewed_at,u.full_name,u.email FROM affiliate_accounts a JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC"),affiliateSales()]);return {affiliates:a.rows,sales:s}}
export async function affiliateAccount(user){ensure(user.role==='customer','Acesso não autorizado.',403);const a=(await sql("SELECT desired_code,pix_key,status FROM affiliate_accounts WHERE user_id=$1 AND status='approved'",[user.id])).rows[0];ensure(a,'Afiliação não aprovada.',403);return {affiliate:a,sales:await affiliateSales(user.id)}}
export async function recordAffiliatePayment(actor,id){
 ensure(uuid(id),'Pedido inválido.');
 return transaction(async c=>{
  const o=(await c.query('SELECT id FROM orders WHERE id=$1 FOR UPDATE',[id])).rows[0];ensure(o,'Pedido não encontrado.',404);
  const s=(await c.query(salesSql+' AND o.id=$1',[id])).rows[0];ensure(s?.commission_status==='available','Comissão não disponível para pagamento.',409);
  const a=(await c.query('SELECT coupon_id FROM affiliate_accounts WHERE user_id=$1 FOR SHARE',[s.affiliate_id])).rows[0];
  const r=await c.query('INSERT INTO affiliate_commissions(order_id,affiliate_user_id,coupon_id,product_base_cents,commission_cents,delivered_at,due_at,paid_at,paid_by) VALUES($1,$2,$3,$4,$5,$6,$7,now(),$8) ON CONFLICT(order_id) DO NOTHING RETURNING order_id',[id,s.affiliate_id,a.coupon_id,s.product_base_cents,s.commission_cents,s.delivered_at,s.due_at,actor.id]);ensure(r.rowCount,'Pagamento já registrado.',409);
  await auditTx(c,actor.id,'affiliate.payout','order',id,null,{commission_cents:s.commission_cents});return {ok:true};
 })
}
