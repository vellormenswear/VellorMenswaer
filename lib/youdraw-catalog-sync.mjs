import {archivedYouDrawProduct,reopenYouDrawArchive} from './youdraw-reimport.mjs';
import {randomUUID} from 'node:crypto';
import {filterYouDrawRejections} from './youdraw-rejected-variants.mjs';
import {syncApprovedYouDraw} from './youdraw-approved-sync.mjs';
import {createYouDrawClient} from './youdraw-client.mjs';
import {fetchYouDrawCatalog,mapYouDrawProduct,preserveYouDrawDraftPrices} from './youdraw-catalog.mjs';
// The list API carries the supplier revision; avoid opening unchanged details.
// Never skip when supplier media, costs, availability or manual archive review may differ.
export function needsYouDrawDetail(item,old,{full=false,force=false}={}){
 if(full||!old)return true;
 const stamp=Date.parse(item?.updated_at??''),previous=Date.parse(old.source_updated??''),fetched=Date.parse(old.fetched_at??'');
 if(!Number.isFinite(stamp)||!(stamp===previous||(!old.source_updated&&stamp<=fetched)))return true;
 if(old.status!==item.status||old.media?.status!==item.media?.status||old.media?.updated_at!==item.media?.updated_at||old.media?.error_code!==item.media?.error_code)return true;
 for(const key of ['currency','min_amount_cents','max_amount_cents'])if(old.cost?.[key]!==item.production_cost?.[key])return true;
 if(force&&old.archived)return true;
 if(item.status==='Ativo'&&item.media?.status==='ready'&&old.unavailable)return true;
 return false;
}
// A durable database lease prevents overlap; each product is committed atomically.
export async function syncYouDrawCatalog(connect,{client=createYouDrawClient(),force=false,full=false}={}){
 const db=await connect();const token=randomUUID(),deadline=Date.now()+240000;let claimed=false,inTx=false,destroy=false;
 try{
  const claim=await db.query("INSERT INTO youdraw_catalog_sync(provider,last_attempt_at,claim_token,claim_until) VALUES('youdraw',now(),$1,clock_timestamp()+interval '2 minutes') ON CONFLICT(provider) DO UPDATE SET last_attempt_at=now(),claim_token=EXCLUDED.claim_token,claim_until=EXCLUDED.claim_until WHERE (youdraw_catalog_sync.claim_until IS NULL OR youdraw_catalog_sync.claim_until<=clock_timestamp()) AND ($2::boolean OR youdraw_catalog_sync.last_attempt_at IS NULL OR youdraw_catalog_sync.last_attempt_at<now()-interval '1 minute') RETURNING provider,last_success_at,last_attempt_at",[token,force]);
  if(!claim.rowCount){const state=(await db.query("SELECT COALESCE(claim_until>clock_timestamp(),false) AS busy FROM youdraw_catalog_sync WHERE provider='youdraw'")).rows[0];return state?.busy?{busy:true}:{recent:true};}
  claimed=true;
  const account=await client.account();
  if(account?.data?.livemode!==true||account.data.environment!=='live')throw Error('YouDraw account is not live');
  const started=new Date(claim.rows[0].last_attempt_at??Date.now());
  const previous=claim.rows[0].last_success_at?new Date(claim.rows[0].last_success_at):null;
  const incremental=!full&&previous&&Number.isFinite(previous.getTime())&&previous<=started&&previous.toISOString().slice(0,10)===started.toISOString().slice(0,10);
  const updatedSince=incremental?new Date(previous.getTime()-300000).toISOString():null;
  const catalog=await fetchYouDrawCatalog(client,{updatedSince});let created=0,updated=0,unchanged=0,failed=0,deferred=0;const changedProductIds=new Set();
  // Oldest and never-imported products first so a partial run cannot starve later entries.
  const seen=new Map((await db.query(`SELECT c.external_product_id,c.fetched_at,c.source_payload->>'updated_at' AS source_updated,c.source_payload->'media' AS media,c.source_payload->'production_cost' AS cost,c.source_payload->>'status' AS status,(p.active=false AND p.hidden=true) AS archived,EXISTS(SELECT 1 FROM youdraw_variant_refs r JOIN product_variants v ON v.id=r.variant_id WHERE r.external_product_id=c.external_product_id AND NOT v.supplier_available) AS unavailable FROM youdraw_catalog_products c JOIN supplier_submissions s ON s.id=c.submission_id LEFT JOIN products p ON p.id=s.product_id`)).rows.map(r=>[r.external_product_id,r]));
  catalog.sort((a,b)=>(Date.parse(seen.get(a.id)?.fetched_at)||0)-(Date.parse(seen.get(b.id)?.fetched_at)||0));
  const work=catalog.filter(item=>{const required=needsYouDrawDetail(item,seen.get(item.id),{full,force});if(!required)unchanged++;return required;});
  const supplier=(await db.query("INSERT INTO suppliers(business_name,user_id,document_number,integration_provider,default_stock_mode) VALUES('YouDraw',NULL,NULL,'youdraw','availability') ON CONFLICT(integration_provider) WHERE integration_provider IS NOT NULL DO UPDATE SET integration_provider=EXCLUDED.integration_provider RETURNING id")).rows[0];
  for(let offset=0;offset<work.length;offset+=4){
   if(Date.now()+12000>=deadline)break;
   const batch=work.slice(offset,offset+4);
   const details=await Promise.allSettled(batch.map(item=>client.product(item.id)));
   let throttled=false;
   for(let i=0;i<batch.length;i++){const item=batch[i];
   if(Date.now()+3000>=deadline)break;
   try{
    const renewal=await db.query("UPDATE youdraw_catalog_sync SET claim_until=clock_timestamp()+interval '2 minutes' WHERE provider='youdraw' AND claim_token=$1 RETURNING provider",[token]);if(!renewal.rowCount)throw Error('Catalog lease lost');
    if(details[i].status==='rejected')throw details[i].reason;
    const detail=details[i].value?.data;
    if(detail?.id!==item.id)throw Error('YouDraw detail ID mismatch');
    const p=mapYouDrawProduct({...detail,updated_at:item.updated_at??detail.updated_at});
    await db.query('BEGIN');inTx=true;
    await db.query("SET LOCAL idle_in_transaction_session_timeout = '15s'");
    const lock=(await db.query('SELECT pg_try_advisory_xact_lock(8033340) AS acquired')).rows[0];
    if(!lock.acquired){await db.query('ROLLBACK');inTx=false;failed++;continue;}
    const owner=(await db.query("SELECT claim_token FROM youdraw_catalog_sync WHERE provider='youdraw' FOR UPDATE")).rows[0];if(owner?.claim_token!==token)throw Error('Catalog lease lost');
    const old=(await db.query("SELECT c.submission_id,s.id,s.product_id,s.status,s.variants FROM youdraw_catalog_products c JOIN supplier_submissions s ON s.id=c.submission_id WHERE c.external_product_id=$1 FOR UPDATE OF c,s",[p.id])).rows[0];
    let operation;
    if(!old){
     const sub=(await db.query("INSERT INTO supplier_submissions(supplier_id,name,description,category_id,department,variants,status,integration_provider) VALUES($1,$2,$3,NULL,NULL,$4::jsonb,'pending','youdraw') RETURNING id",[supplier.id,p.name,p.description,JSON.stringify(p.variants)])).rows[0];
     await db.query("INSERT INTO youdraw_catalog_products(external_product_id,submission_id,external_reference,source_payload) VALUES($1,$2,$3,$4::jsonb)",[p.id,sub.id,p.external_reference,JSON.stringify(p.source)]);operation='created';
    }else{
     const archived=await archivedYouDrawProduct(db,old.product_id);
     const changed=archived?{rowCount:await reopenYouDrawArchive(db,old,p,{manual:force,sync:syncApprovedYouDraw})?1:0}:old.product_id&&['approved','pending'].includes(old.status)?{rowCount:await syncApprovedYouDraw(db,old,mapYouDrawProduct(await filterYouDrawRejections(db,p.source)))?1:0}:await db.query("UPDATE supplier_submissions SET name=$1,description=$2,variants=$3::jsonb,revision=revision+1,updated_at=now() WHERE id=$4 AND status='pending' AND (name IS DISTINCT FROM $1 OR description IS DISTINCT FROM $2 OR variants IS DISTINCT FROM $3::jsonb) RETURNING id",[p.name,p.description,JSON.stringify(preserveYouDrawDraftPrices(p.variants,old.variants)),old.submission_id]);
     await db.query("UPDATE youdraw_catalog_products SET external_reference=$1,source_payload=$2::jsonb,fetched_at=now() WHERE external_product_id=$3",[p.external_reference,JSON.stringify(p.source),p.id]);
     operation=changed.rowCount?'updated':'unchanged';
     if(old.product_id&&(changed.rowCount||(item.media?.status==='ready'&&item.media?.updated_at&&item.media.updated_at!==seen.get(item.id)?.media?.updated_at)))changedProductIds.add(old.product_id);
    }
    await db.query('COMMIT');inTx=false;
    if(operation==='created')created++;else if(operation==='updated')updated++;else unchanged++;
   }catch(e){if(inTx){await db.query('ROLLBACK');inTx=false;}failed++;console.warn('[youdraw.sync.item]',JSON.stringify({id:item.id,status:e?.status??null,code:e?.code??null,message:String(e?.message??'unknown').slice(0,180)}));if(e?.status===429)throttled=true;}
   }
   if(throttled)break;
  }
  deferred=Math.max(0,catalog.length-created-updated-unchanged-failed);
  if(!failed&&!deferred){await db.query('BEGIN');inTx=true;await db.query("SET LOCAL idle_in_transaction_session_timeout = '15s'");const lock=(await db.query('SELECT pg_try_advisory_xact_lock(8033340) AS acquired')).rows[0];if(!lock.acquired){await db.query('ROLLBACK');inTx=false;return {found:catalog.length,created,updated,unchanged,failed:1};}const owner=(await db.query("SELECT claim_token FROM youdraw_catalog_sync WHERE provider='youdraw' FOR UPDATE")).rows[0];if(owner?.claim_token!==token)throw Error('Catalog lease lost');if(!incremental)await db.query("UPDATE product_variants v SET supplier_available=false,updated_at=now() FROM youdraw_variant_refs r WHERE r.variant_id=v.id AND v.supplier_available AND NOT(r.external_product_id=ANY($1::text[]))",[catalog.map(p=>p.id)]);await db.query("UPDATE youdraw_catalog_sync SET last_success_at=$1 WHERE provider='youdraw'",[started.toISOString()]);await db.query('COMMIT');inTx=false;}
  console.info('[youdraw.sync.summary]',JSON.stringify({found:catalog.length,created,updated,unchanged,failed,deferred,incremental:!!incremental,elapsedMs:Date.now()-started.getTime()}));
  return {found:catalog.length,created,updated,unchanged,failed,deferred,changedProductIds:[...changedProductIds]};
 }finally{
  if(inTx)try{await db.query('ROLLBACK')}catch{destroy=true;}
  if(claimed)try{await db.query("UPDATE youdraw_catalog_sync SET claim_token=NULL,claim_until=NULL WHERE provider='youdraw' AND claim_token=$1",[token]);}catch{destroy=true;}
  db.release(destroy);
 }
}
