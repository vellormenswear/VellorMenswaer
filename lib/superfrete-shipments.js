import {sql,transaction,auditTx} from '@/lib/db';
import {ensure,HttpError,uuid} from '@/lib/http';
import {SNECKERS_SUPPLIER_ID,superfreteCarrierName} from '@/lib/superfrete-config.mjs';
import {createSuperFreteTrackingClient,validLabelId,verifyLabelRecipient,mergeLabel,summarizeLabels,publicLabels,normalizeLabel} from '@/lib/superfrete-tracking.mjs';
export const SUPERFRETE_LABEL_PREFIX='superfrete_shipment:';
const key=id=>SUPERFRETE_LABEL_PREFIX+id;
const managed=g=>g?.supplier_id===SNECKERS_SUPPLIER_ID&&[1,2,3,31,33].includes(Number(g.sf?.service_id));
const eligible=g=>managed(g)&&g.payment_status==='approved'&&g.order_payment_status==='approved'&&['preparing','shipped','delivered'].includes(g.fulfillment_status)&&['paid','processing','packing','shipped','delivered','return_requested'].includes(g.order_status);
const selectGroup="SELECT g.id,g.order_id,g.supplier_id,g.payment_status,g.fulfillment_status,g.posted_at,g.delivered_at,g.tracking_code,g.items_snapshot->0->'superfrete' AS sf,o.status AS order_status,o.payment_status AS order_payment_status,o.recipient_snapshot,o.paid_at FROM supplier_order_groups g JOIN orders o ON o.id=g.order_id WHERE g.id=$1 AND g.supplier_id=$2";
async function group(query,id){return (await query(selectGroup,[id,SNECKERS_SUPPLIER_ID])).rows[0];}
async function lockedGroup(c,id){
 const order=(await c.query("SELECT o.id FROM orders o JOIN supplier_order_groups g ON g.order_id=o.id WHERE g.id=$1 AND g.supplier_id=$2 FOR UPDATE OF o",[id,SNECKERS_SUPPLIER_ID])).rows[0];
 if(!order)return null;
 return (await c.query(selectGroup+' FOR UPDATE OF g',[id,SNECKERS_SUPPLIER_ID])).rows[0];
}
async function load(query,id,lock=false){const r=await query("SELECT value,updated_at FROM store_settings WHERE key=$1 AND sensitive=true"+(lock?' FOR UPDATE':''),[key(id)]);return r.rows[0]||null;}
function labelsOf(row){return Array.isArray(row?.value?.labels)?row.value.labels:[];}
async function save(c,id,labels,actor=null){
 const saved=await c.query("INSERT INTO store_settings(key,value,sensitive,updated_by) VALUES($1,$2::jsonb,true,$3) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,sensitive=true,updated_at=now(),updated_by=COALESCE(EXCLUDED.updated_by,store_settings.updated_by) WHERE store_settings.sensitive=true",[key(id),JSON.stringify({labels}),actor]);
 ensure(saved.rowCount===1,'Não foi possível registrar as etiquetas com segurança.',409);
}
async function applyOperationalState(c,g,labels,actor=null){
 const stage=summarizeLabels(labels),carrier=superfreteCarrierName(labels[0]?.carrier);
 // A paid/generated label is not a posted parcel. The first physical posting preserves the existing cancellation guard.
 const next=g.fulfillment_status==='delivered'?'delivered':stage.allDelivered?'delivered':stage.allPosted?'shipped':g.fulfillment_status;
 const tracking=stage.allPosted&&labels.length===1?labels[0].tracking_code||null:null;
 if(stage.posted_at||next!==g.fulfillment_status){
  await c.query("UPDATE supplier_order_groups SET fulfillment_status=$2,posted_at=COALESCE(posted_at,$3::timestamptz),delivered_at=COALESCE(delivered_at,$4::timestamptz),carrier=CASE WHEN $3::timestamptz IS NOT NULL THEN $5 ELSE carrier END,tracking_code=COALESCE($6,tracking_code),updated_at=now() WHERE id=$1",[g.id,next,stage.posted_at,stage.delivered_at,carrier,tracking]);
 }
 if(next!==g.fulfillment_status)await auditTx(c,actor,'superfrete.shipment_state','supplier_group',g.id,{fulfillment_status:g.fulfillment_status},{fulfillment_status:next});
 if(!['paid','processing','packing','shipped'].includes(g.order_status))return;
 const rows=(await c.query("SELECT fulfillment_status,payment_status FROM supplier_order_groups WHERE order_id=$1",[g.order_id])).rows;
 if(!rows.length||!rows.every(r=>r.payment_status==='approved'))return;
 const orderNext=rows.every(r=>r.fulfillment_status==='delivered')?'delivered':rows.every(r=>['shipped','delivered'].includes(r.fulfillment_status))?'shipped':null;
 if(!orderNext||orderNext===g.order_status)return;
 await c.query("UPDATE orders SET status=$2,updated_at=now() WHERE id=$1",[g.order_id,orderNext]);
 await c.query("INSERT INTO order_status_history(order_id,from_status,to_status,actor_id,note) VALUES($1,$2,$3,$4,$5)",[g.order_id,g.order_status,orderNext,actor,'Situação de envio confirmada pela SuperFrete.']);
}
export async function bindSuperFreteLabels({groupId,ids,actor},{client}={}){
 ensure(uuid(groupId)&&Array.isArray(ids)&&ids.length>0&&ids.every(validLabelId)&&new Set(ids).size===ids.length,'Informe os IDs distintos das etiquetas SuperFrete.');
 const initial=await group(sql,groupId);
 ensure(eligible(initial)&&initial.fulfillment_status==='preparing','Confirme a aquisição antes de vincular as etiquetas.',409);
 ensure(Array.isArray(initial.sf.packages)&&initial.sf.packages.length===ids.length,'Informe uma etiqueta para cada caixa da cotação.',409);
 const carrierClient=client||createSuperFreteTrackingClient();let fetched;
 try{fetched=await Promise.all(ids.map(id=>carrierClient.bind(id)));}catch{throw new HttpError(422,'Não foi possível verificar as etiquetas na SuperFrete.');}
 return transaction(async c=>{
  const g=await lockedGroup(c,groupId);ensure(eligible(g)&&g.fulfillment_status==='preparing'&&g.sf.packages.length===ids.length,'Pedido alterado. Atualize os detalhes.',409);
  // The external ID must belong to this recipient, carrier and order; do not accept arbitrary tracking strings.
  ensure(fetched.every(r=>verifyLabelRecipient(r.info,g.recipient_snapshot,Number(g.sf.service_id),g.paid_at)),'Etiqueta incompatível com destinatário, transportadora ou pedido.',409);
  await c.query("SELECT pg_advisory_xact_lock(hashtext('vellor_superfrete_label_assignment'))");
  const previous=labelsOf(await load(c.query.bind(c),g.id,true));
  ensure(previous.every(l=>ids.includes(l.id)||l.status==='canceled'),'Uma etiqueta vinculada ainda está em uso.',409);
  const conflict=await c.query("SELECT 1 FROM store_settings WHERE sensitive=true AND left(key,length($1))=$1 AND key<>$2 AND EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(value->'labels')='array' THEN value->'labels' ELSE '[]'::jsonb END) label WHERE label->>'id'=ANY($3::text[])) LIMIT 1",[SUPERFRETE_LABEL_PREFIX,key(g.id),ids]);
  ensure(!conflict.rowCount,'Etiqueta já vinculada a outro pedido.',409);
  const labels=fetched.map(r=>{const old=previous.find(l=>l.id===r.label.id);return old?mergeLabel(old,r.label):r.label;});
  await save(c,g.id,labels,actor);
  await auditTx(c,actor,'superfrete.labels_bound','supplier_group',g.id,{labels:previous.map(l=>l.id)},{labels:ids});
  await applyOperationalState(c,g,labels,actor);
  return {updated:true,shipments:publicLabels(labels)};
 });
}
export async function refreshSuperFreteGroup(groupId,{force=false,client}={}){
 const claim=await transaction(async c=>{
  const g=await lockedGroup(c,groupId);if(!eligible(g))return null;
  const row=await load(c.query.bind(c),groupId,true),labels=labelsOf(row);
  if(!labels.length||(!force&&Date.now()-new Date(row.updated_at).getTime()<3600000))return null;
  await c.query("UPDATE store_settings SET updated_at=now() WHERE key=$1 AND sensitive=true",[key(groupId)]);
  return labels.filter(l=>l.status!=='canceled'&&(l.status!=='delivered'||!l.delivered_at));
 });
 if(!claim?.length)return {checked:false};
 const provider=client||createSuperFreteTrackingClient();
 const next=await Promise.allSettled(claim.map(l=>provider.refresh(l.id,l.carrier)));
 return transaction(async c=>{
  const g=await lockedGroup(c,groupId);if(!eligible(g))return {checked:false};
  const row=await load(c.query.bind(c),groupId,true),old=labelsOf(row);
  if(!old.length)return {checked:false};
  const updates=next.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
  const labels=old.map(l=>{const n=updates.find(r=>r.id===l.id);return n?mergeLabel(l,n):l;});
  await save(c,g.id,labels);await applyOperationalState(c,g,labels);
  return {checked:true,completed:updates.length,shipments:publicLabels(labels)};
 });
}
export async function refreshDueSuperFreteGroups(){
 if(!process.env.SUPERFRETE_TOKEN)return {checked:0,completed:0};
 const r=await sql("SELECT g.id FROM store_settings sf JOIN supplier_order_groups g ON sf.key=$1||g.id::text JOIN orders o ON o.id=g.order_id WHERE sf.sensitive=true AND g.supplier_id=$2 AND g.payment_status='approved' AND o.payment_status='approved' AND (g.fulfillment_status IN ('preparing','shipped') OR (g.fulfillment_status='delivered' AND g.delivered_at IS NULL)) AND sf.updated_at<=now()-interval '1 hour' ORDER BY sf.updated_at LIMIT 3",[SUPERFRETE_LABEL_PREFIX,SNECKERS_SUPPLIER_ID]);
 const results=await Promise.allSettled(r.rows.map(g=>refreshSuperFreteGroup(g.id)));
 return {checked:r.rows.length,completed:results.filter(x=>x.status==='fulfilled'&&x.value.checked).length};
}
const webhookStatuses=Object.freeze({'order.created':'pending','order.released':'released','order.generated':'released','order.posted':'posted','order.delivered':'delivered','order.cancelled':'canceled'});
export async function acceptSuperFreteOrderEvent(event){
 const id=event?.data?.id,status=webhookStatuses[event?.event];
 if(!status||!validLabelId(id)||event.data.status!==({pending:'created',canceled:'cancelled'}[status]|| (event.event==='order.generated'?'generated':status)))return {accepted:false};
 const match=(await sql("SELECT key FROM store_settings WHERE sensitive=true AND left(key,length($1))=$1 AND EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(value->'labels')='array' THEN value->'labels' ELSE '[]'::jsonb END) l WHERE l->>'id'=$2) LIMIT 1",[SUPERFRETE_LABEL_PREFIX,id])).rows[0];
 if(!match)return {accepted:true,linked:false};
 const groupId=match.key.slice(SUPERFRETE_LABEL_PREFIX.length);
 if(!uuid(groupId))return {accepted:false};
 return transaction(async c=>{
  const g=await lockedGroup(c,groupId);if(!eligible(g))return {accepted:true,linked:false};
  const old=labelsOf(await load(c.query.bind(c),groupId,true)),label=old.find(l=>l.id===id);
  if(!label)return {accepted:true,linked:false};
  const next=normalizeLabel({...event.data,id,status,posted_at:event.data.posted_at||label.posted_at,delivered_at:event.data.delivered_at||label.delivered_at},label.carrier,id);
  const labels=old.map(l=>l.id===id?mergeLabel(l,next):l);
  await save(c,g.id,labels);await applyOperationalState(c,g,labels);
  return {accepted:true,linked:true};
 });
}
