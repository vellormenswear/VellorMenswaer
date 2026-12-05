import {sql,transaction,auditTx} from '@/lib/db';import {requireRole} from '@/lib/auth';import {ok,fail,ensure,body,originGuard,uuid,HttpError} from '@/lib/http';import {THEMES,validCampaign,calendarReminders,FEE_BUFFER_BPS} from '@/lib/campaigns.mjs';import {CATALOG_FROM,CATALOG_WHERE} from '@/lib/catalog-query.mjs';import {promotionalPrice,campaignApprovedPrice} from '@/lib/campaign-pricing.mjs';
import {QUANTITY_RULE_KEY,readQuantityRule,parseQuantityRule} from '@/lib/quantity-discount.mjs';
import {CHRISTMAS_CAMPAIGN_ID,readChristmasFamilies} from '@/lib/christmas-campaign.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req){try{const u=await requireRole(req,['admin','super_admin']);const campaigns=(await sql('SELECT * FROM store_campaigns WHERE enabled AND starts_at<=now() AND ends_at>now() ORDER BY updated_at DESC,id DESC')).rows.map(c=>({...c,enabled:c.enabled&&new Date(c.starts_at)<=new Date()&&new Date(c.ends_at)>new Date()}));const decisions=(await sql('SELECT * FROM campaign_reminder_decisions WHERE user_id=$1',[u.id])).rows;
 const reminders=calendarReminders().filter(e=>!decisions.some(d=>d.theme===e.id&&d.event_year===e.year&&(d.decision==='ignore'||(d.stage===e.stage&&Date.now()-Date.parse(d.updated_at)<2*86400000)))&&!campaigns.some(c=>c.theme===e.id&&c.enabled));
 const products=(await sql("SELECT p.id,p.name,p.department,array_agg(v.sku ORDER BY v.sku) skus FROM products p JOIN product_variants v ON v.product_id=p.id WHERE p.launch_archived_at IS NULL AND p.active AND NOT p.hidden GROUP BY p.id ORDER BY p.name,p.id LIMIT 5000")).rows;
 const quantity_discount=await readQuantityRule(sql,{includeChristmas:false});
 const christmas_draft=(await sql("SELECT * FROM store_campaigns WHERE id=$1 AND theme='natal'",[CHRISTMAS_CAMPAIGN_ID])).rows[0]||null;
 const christmas_combos=christmas_draft?await readChristmasFamilies(sql,{activeOnly:false}):[];
 return ok({campaigns,reminders,products,quantity_discount,christmas_draft,christmas_combos,fee_buffer_bps:FEE_BUFFER_BPS,pix_ready:true,activation_mode:'manual'});
}catch(e){return fail(e)}}
export async function POST(req){try{originGuard(req);const u=await requireRole(req,['admin','super_admin']);const x=await body(req);
 if(x.action==='quantity_discount'){
  let rule;try{rule=parseQuantityRule(x.rule)}catch(e){throw new HttpError(400,e.message)}
  return ok(await transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock(8033340)');
   if(rule.scope==='products'&&rule.product_ids.length){const p=await c.query('SELECT id FROM products WHERE id=ANY($1::uuid[]) AND launch_archived_at IS NULL',[rule.product_ids]);ensure(p.rowCount===rule.product_ids.length,'Há produtos inválidos na promoção.');}
   const before=await readQuantityRule((q,p)=>c.query(q,p),{includeChristmas:false});
   await c.query('INSERT INTO store_settings(key,value,sensitive,updated_by) VALUES($1,$2,false,$3) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()',[QUANTITY_RULE_KEY,JSON.stringify(rule),u.id]);
   await auditTx(c,u.id,'quantity_discount.save','setting',QUANTITY_RULE_KEY,before,rule);return {saved:true,quantity_discount:rule};
  }));
 }
 if(x.action==='reminder'){ensure(Object.hasOwn(THEMES,x.theme)&&Number.isInteger(x.year)&&['later','ignore'].includes(x.decision)&&['month','week'].includes(x.stage),'Lembrete inválido.');ensure(calendarReminders().some(r=>r.id===x.theme&&r.year===x.year&&r.stage===x.stage),'Lembrete indisponível.');await sql("INSERT INTO campaign_reminder_decisions(user_id,theme,event_year,decision,stage) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,theme,event_year) DO UPDATE SET decision=excluded.decision,stage=excluded.stage,updated_at=now()",[u.id,x.theme,x.year,x.decision,x.stage]);return ok({saved:true})}
 if(x.action==='disable'){ensure(uuid(x.id),'Campanha inválida.');return ok(await transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(8033340)');const old=(await c.query('SELECT * FROM store_campaigns WHERE id=$1 FOR UPDATE',[x.id])).rows[0];ensure(old,'Campanha não encontrada.',404);const rows=x.theme===old.theme?(await c.query('SELECT * FROM store_campaigns WHERE theme=$1 AND (enabled OR id=$2) FOR UPDATE',[old.theme,x.id])).rows:[old];for(const row of rows){await c.query('UPDATE store_campaigns SET enabled=false,updated_by=$2,updated_at=now() WHERE id=$1',[row.id,u.id]);await auditTx(c,u.id,'campaign.disable','campaign',row.id,row,{enabled:false});}return {saved:true}}))}
 let v;try{v=validCampaign(x)}catch(e){throw new HttpError(400,e.message)}
 ensure(v.enabled,'Ative a campanha para aplicar as alterações.');

 const ids=[...new Set([...Object.keys(v.product_discounts),...Object.keys(v.pix_product_discounts)])];
 return ok(await transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(8033340)');
 if(ids.length){const p=await c.query('SELECT id FROM products WHERE id=ANY($1::uuid[]) AND launch_archived_at IS NULL',[ids]);ensure(p.rowCount===ids.length,'Há produtos inválidos na campanha.');}
 let old=null;if(x.id){ensure(uuid(x.id),'Campanha inválida.');old=(await c.query('SELECT * FROM store_campaigns WHERE id=$1 FOR UPDATE',[x.id])).rows[0];ensure(old&&old.theme===v.theme,'Campanha não encontrada.',404)}else{old=(await c.query('SELECT * FROM store_campaigns WHERE theme=$1 ORDER BY enabled DESC,updated_at DESC,id DESC LIMIT 1 FOR UPDATE',[v.theme])).rows[0]||null}
 if(old?.id===CHRISTMAS_CAMPAIGN_ID){const families=await readChristmasFamilies((q,p)=>c.query(q,p),{activeOnly:false});ensure(families.length===2,'Combos de Natal não configurados.',409);}
 const variants=(await c.query("SELECT p.id AS product_id,v.sku,v.price_cents,v.supplier_cost_cents "+CATALOG_FROM+" WHERE "+CATALOG_WHERE)).rows;
 const blocked=variants.filter(p=>{const pct=Math.max(v.store_bps,v.product_discounts[p.product_id]||0),pix=Math.max(v.pix_bps,v.pix_product_discounts[p.product_id]||0);if(pct>0&&campaignApprovedPrice(p.price_cents,p.supplier_cost_cents,pct,old?.id,p.product_id)===p.price_cents)return true;if(!pix)return false;const normal=campaignApprovedPrice(p.price_cents,p.supplier_cost_cents,pct,old?.id,p.product_id),base=v.pix_accumulate?normal:p.price_cents;return base-Math.floor(base*pix/10000)<base&&promotionalPrice(base,p.supplier_cost_cents,pix)===base;}).map(p=>p.sku);
 ensure(!v.enabled||!blocked.length,'Desconto incompatível com a margem estimada de '+blocked.length+' variação(ões): '+blocked.slice(0,5).join(', ')+'. Reduza o percentual.',409);
 const start=old?.enabled&&v.enabled&&Date.parse(old.starts_at)<=Date.now()&&Date.parse(old.ends_at)>Date.now()?old.starts_at:v.starts_at;
 const vals=[v.name,v.theme,v.headline,v.message,start,v.ends_at,v.enabled,v.decoration,v.intensity,v.store_bps,JSON.stringify(v.product_discounts),v.pix_bps,JSON.stringify(v.pix_product_discounts),v.pix_accumulate,u.id];
 const r=old?await c.query('UPDATE store_campaigns SET name=$1,theme=$2,headline=$3,message=$4,starts_at=$5,ends_at=$6,enabled=$7,decoration=$8,intensity=$9,store_bps=$10,product_discounts=$11,pix_bps=$12,pix_product_discounts=$13,pix_accumulate=$14,updated_by=$15,updated_at=now() WHERE id=$16 RETURNING *',[...vals,old.id]):await c.query('INSERT INTO store_campaigns(name,theme,headline,message,starts_at,ends_at,enabled,decoration,intensity,store_bps,product_discounts,pix_bps,pix_product_discounts,pix_accumulate,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15) RETURNING *',vals);
 await auditTx(c,u.id,'campaign.save','campaign',r.rows[0].id,old,r.rows[0]);
 // Only one effective record per theme. Retain history, do not delete records.
 const duplicates=(await c.query('SELECT * FROM store_campaigns WHERE theme=$1 AND enabled AND id<>$2 FOR UPDATE',[v.theme,r.rows[0].id])).rows;for(const row of duplicates){await c.query('UPDATE store_campaigns SET enabled=false,updated_by=$2,updated_at=now() WHERE id=$1',[row.id,u.id]);await auditTx(c,u.id,'campaign.disable','campaign',row.id,row,{enabled:false})}
 return {campaign:r.rows[0],blocked, saved:true};
 }));
}catch(e){return fail(e)}}
