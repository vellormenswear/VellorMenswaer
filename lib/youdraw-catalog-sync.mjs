import {filterYouDrawRejections} from './youdraw-rejected-variants.mjs';
import {syncApprovedYouDraw} from './youdraw-approved-sync.mjs';
import {createYouDrawClient} from './youdraw-client.mjs';
import {fetchYouDrawCatalog,mapYouDrawProduct} from './youdraw-catalog.mjs';
// A database-level session lock prevents overlap; each product is committed atomically.
export async function syncYouDrawCatalog(connect,{client=createYouDrawClient(),force=false}={}){
 const db=await connect();let locked=false,inTx=false,destroy=false;
 try{
  locked=(await db.query('SELECT pg_try_advisory_lock(8033341) AS locked')).rows[0]?.locked===true;
  if(!locked)return {busy:true};
  const state=(await db.query("SELECT last_attempt_at FROM youdraw_catalog_sync WHERE provider='youdraw'")).rows[0];
  if(!force&&state?.last_attempt_at&&Date.now()-Date.parse(state.last_attempt_at)<60000)return {recent:true};
  await db.query("INSERT INTO youdraw_catalog_sync(provider,last_attempt_at) VALUES('youdraw',now()) ON CONFLICT(provider) DO UPDATE SET last_attempt_at=now()");
  const account=await client.account();
  if(account?.data?.livemode!==true||account.data.environment!=='live')throw Error('YouDraw account is not live');
  const catalog=await fetchYouDrawCatalog(client);let created=0,updated=0,unchanged=0,failed=0;
  const supplier=(await db.query("INSERT INTO suppliers(business_name,user_id,document_number,integration_provider,default_stock_mode) VALUES('YouDraw',NULL,NULL,'youdraw','availability') ON CONFLICT(integration_provider) WHERE integration_provider IS NOT NULL DO UPDATE SET integration_provider=EXCLUDED.integration_provider RETURNING id")).rows[0];
  for(const item of catalog){
   try{
    const detail=(await client.product(item.id))?.data;
    if(detail?.id!==item.id)throw Error('YouDraw detail ID mismatch');
    const p=mapYouDrawProduct(detail);
    await db.query('BEGIN');inTx=true;
    await db.query('SELECT pg_advisory_xact_lock(8033340)');
    const old=(await db.query("SELECT c.submission_id,s.id,s.product_id,s.status FROM youdraw_catalog_products c JOIN supplier_submissions s ON s.id=c.submission_id WHERE c.external_product_id=$1 FOR UPDATE OF c,s",[p.id])).rows[0];
    let operation;
    if(!old){
     const sub=(await db.query("INSERT INTO supplier_submissions(supplier_id,name,description,category_id,department,variants,status,integration_provider) VALUES($1,$2,$3,NULL,NULL,$4::jsonb,'pending','youdraw') RETURNING id",[supplier.id,p.name,p.description,JSON.stringify(p.variants)])).rows[0];
     await db.query("INSERT INTO youdraw_catalog_products(external_product_id,submission_id,external_reference,source_payload) VALUES($1,$2,$3,$4::jsonb)",[p.id,sub.id,p.external_reference,JSON.stringify(p.source)]);operation='created';
    }else{
     const changed=old.product_id&&['approved','pending'].includes(old.status)?{rowCount:await syncApprovedYouDraw(db,old,mapYouDrawProduct(await filterYouDrawRejections(db,p.source)))?1:0}:await db.query("UPDATE supplier_submissions SET name=$1,description=$2,variants=$3::jsonb,revision=revision+1,updated_at=now() WHERE id=$4 AND status='pending' AND (name IS DISTINCT FROM $1 OR description IS DISTINCT FROM $2 OR variants IS DISTINCT FROM $3::jsonb) RETURNING id",[p.name,p.description,JSON.stringify(p.variants),old.submission_id]);
     await db.query("UPDATE youdraw_catalog_products SET external_reference=$1,source_payload=$2::jsonb,fetched_at=now() WHERE external_product_id=$3",[p.external_reference,JSON.stringify(p.source),p.id]);
     operation=changed.rowCount?'updated':'unchanged';
    }
    await db.query('COMMIT');inTx=false;
    if(operation==='created')created++;else if(operation==='updated')updated++;else unchanged++;
   }catch(e){if(inTx){await db.query('ROLLBACK');inTx=false;}failed++;if(e?.status===429)break;}
  }
  if(!failed){await db.query('BEGIN');inTx=true;await db.query('SELECT pg_advisory_xact_lock(8033340)');await db.query("UPDATE product_variants v SET supplier_available=false,updated_at=now() FROM youdraw_variant_refs r WHERE r.variant_id=v.id AND v.supplier_available AND NOT(r.external_product_id=ANY($1::text[]))",[catalog.map(p=>p.id)]);await db.query("UPDATE youdraw_catalog_sync SET last_success_at=now() WHERE provider='youdraw'");await db.query('COMMIT');inTx=false;}
  return {found:catalog.length,created,updated,unchanged,failed};
 }finally{
  if(inTx)try{await db.query('ROLLBACK')}catch{destroy=true;}
  if(locked)try{await db.query('SELECT pg_advisory_unlock(8033341)')}catch{destroy=true;}
  db.release(destroy);
 }
}
