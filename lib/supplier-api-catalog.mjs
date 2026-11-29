import {randomUUID} from 'node:crypto';
import {validateConfig,credentialHeaders,catalogUrl,normalizeCatalogPage} from './supplier-api-config.mjs';
import {requestPublicJson} from './supplier-api-transport.mjs';
import {saveVariantBackPhoto} from './variant-back-photo.mjs';
import {variantAvailable} from './stock-availability.mjs';
export async function fetchSupplierCatalog(id,raw,{request=requestPublicJson,env=process.env,deadline=Date.now()+210000,renew=async()=>{}}={}){
 const config=validateConfig(raw),headers=credentialHeaders(id,config,env);
 let cursor=config.pagination==='page'?config.first_page:undefined;
 const pages=new Set(),products=new Map();
 do{
  if(Date.now()>=deadline)throw Error('Consulta do catálogo não concluída.');
  const key=JSON.stringify(cursor??null);if(pages.has(key))throw Error('Paginação repetida.');pages.add(key);
  await renew();
  const data=normalizeCatalogPage(await request(catalogUrl(config,cursor),headers),config,id);
  for(const p of data.products){if(products.has(p.external_id))throw Error('Produto repetido entre páginas.');products.set(p.external_id,p);}
  if(data.next===null||data.next===false||data.next==='')break;
  if(config.pagination==='page'){
   const next=data.next===true?cursor+1:Number(data.next);
   if(!Number.isSafeInteger(next)||next<=cursor)throw Error('Próxima página incompatível.');
   cursor=next;
  }else if(config.pagination==='cursor'&&typeof data.next==='string')cursor=data.next;
  else throw Error('Cursor incompatível.');
  // The provider rate limit is configured explicitly; a complete snapshot is required before writes.
  if(config.request_interval_ms>0){
   if(Date.now()+config.request_interval_ms>=deadline)throw Error('Catálogo excede a janela técnica de sincronização.');
   await new Promise(resolve=>setTimeout(resolve,config.request_interval_ms));
  }
 }while(true);
 return [...products.values()];
}
export const identity=v=>JSON.stringify([v.external_variant_id,v.external_sku]);
export function planSupplierVariants(source,existing,rejected=[],priorSource=[]){
 const prior=new Map(priorSource.map(v=>[v.external_variant_id,v]));
 const normalizeColor=v=>String(v??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
 const normalizeSize=v=>String(v??'').normalize('NFKC').trim().toLocaleUpperCase('pt-BR');
 const byId=new Map(existing.map(v=>[v.external_variant_id,v])),denied=new Set(rejected),keep=[],additions=[],next=[];
 for(const v of source){
  const old=byId.get(v.external_variant_id);
  if(old){
   const before=prior.get(v.external_variant_id)||old;
   if(old.external_sku!==v.external_sku||old.sku!==v.sku||normalizeColor(before.label)!==normalizeColor(v.label)||normalizeSize(before.sizes[0])!==normalizeSize(v.sizes[0]))throw Error('Referência, cor ou tamanho de variante existente mudou. Revise o adaptador.');
   if(old.supplier_retired_at)continue;
   keep.push({source:v,existing:old});next.push({...v,price_cents:old.price_cents,id:old.variant_id});
  }else if(!denied.has(identity(v))){additions.push(v);next.push(v);}
 }
 return {keep,additions,next,missing:existing.filter(v=>!v.supplier_retired_at&&!keep.some(k=>k.existing.variant_id===v.variant_id))};
}
async function persistProduct(c,id,p){
 const old=(await c.query("SELECT a.*,s.product_id,s.status FROM supplier_api_catalog_products a JOIN supplier_submissions s ON s.id=a.submission_id WHERE a.supplier_id=$1 AND a.external_product_id=$2 FOR UPDATE OF a,s",[id,p.external_id])).rows[0];
 if(!old){
  const sub=(await c.query("INSERT INTO supplier_submissions(supplier_id,name,description,category_id,department,variants,status,integration_provider) VALUES($1,$2,$3,NULL,NULL,$4::jsonb,'pending','api') RETURNING id",[id,p.name,p.description,JSON.stringify(p.variants)])).rows[0];
  await c.query("INSERT INTO supplier_api_catalog_products(supplier_id,external_product_id,submission_id,source_payload) VALUES($1,$2,$3,$4::jsonb)",[id,p.external_id,sub.id,JSON.stringify(p)]);
  return 'created';
 }
 let changed=0;
 if(old.product_id&&['pending','approved'].includes(old.status)){
  const product=(await c.query("SELECT id,supplier_listing_status,launch_archived_at FROM products WHERE id=$1 AND supplier_id=$2 FOR UPDATE",[old.product_id,id])).rows[0];
  if(!product||product.launch_archived_at||product.supplier_listing_status!=='approved')return 'unchanged';
  const existing=(await c.query("SELECT r.external_variant_id,r.external_sku,r.variant_id,v.sku,v.label,v.sizes,v.price_cents,v.supplier_retired_at FROM supplier_api_variant_refs r JOIN product_variants v ON v.id=r.variant_id WHERE r.supplier_id=$1 AND r.external_product_id=$2 AND v.product_id=$3",[id,p.external_id,old.product_id])).rows;
  const plan=planSupplierVariants(p.variants,existing,old.rejected_variants,old.source_payload?.variants||[]);
  for(const {source:v,existing:e} of plan.keep){
   const update=await c.query("UPDATE product_variants SET supplier_available=$1,reported_stock=$2,supplier_cost_cents=$3,primary_image_url=COALESCE(NULLIF($4,''),primary_image_url),updated_at=now() WHERE id=$5 AND (supplier_available IS DISTINCT FROM $1 OR reported_stock IS DISTINCT FROM $2 OR supplier_cost_cents IS DISTINCT FROM $3 OR primary_image_url IS DISTINCT FROM COALESCE(NULLIF($4,''),primary_image_url))",[variantAvailable(v),v.stock,v.cost_cents,v.image_url,e.variant_id]);changed+=update.rowCount;
   if(v.back_image_url)await saveVariantBackPhoto(c,old.product_id,e.variant_id,v.back_image_url);
  }
  if(plan.missing.length)changed+=(await c.query("UPDATE product_variants SET supplier_available=false,updated_at=now() WHERE id=ANY($1::uuid[]) AND supplier_available",[plan.missing.map(v=>v.variant_id)])).rowCount;
  const status=plan.additions.length?'pending':'approved';
  changed+=(await c.query("UPDATE supplier_submissions SET variants=$1::jsonb,status=$2,revision=revision+1,updated_at=now() WHERE id=$3 AND (variants IS DISTINCT FROM $1::jsonb OR status IS DISTINCT FROM $2)",[JSON.stringify(plan.next),status,old.submission_id])).rowCount;
 }else if(old.status==='pending'){
  changed=(await c.query("UPDATE supplier_submissions SET name=$1,description=$2,variants=$3::jsonb,revision=revision+1,updated_at=now() WHERE id=$4 AND (name IS DISTINCT FROM $1 OR description IS DISTINCT FROM $2 OR variants IS DISTINCT FROM $3::jsonb)",[p.name,p.description,JSON.stringify(p.variants),old.submission_id])).rowCount;
 }
 await c.query("UPDATE supplier_api_catalog_products SET source_payload=$1::jsonb,fetched_at=now() WHERE supplier_id=$2 AND external_product_id=$3",[JSON.stringify(p),id,p.external_id]);
 return changed?'updated':'unchanged';
}
export async function syncSupplierApi(connect,id,{force=false,request=requestPublicJson,env=process.env,deadline=Date.now()+240000}={}){
 const c=await connect(),token=randomUUID();let claimed=false,inTx=false,destroy=false;
 try{
  if(Date.now()+20000>=deadline)return {failed:1,deferred:true};
  const row=(await c.query("UPDATE supplier_api_integrations i SET claim_token=$2,claim_until=clock_timestamp()+interval '2 minutes',last_attempt_at=now() FROM suppliers s WHERE i.supplier_id=$1 AND s.id=i.supplier_id AND s.status='active' AND s.integration_provider IS NULL AND s.launch_archived_at IS NULL AND i.enabled AND (i.claim_until IS NULL OR i.claim_until<=clock_timestamp()) AND ($3::boolean OR i.last_attempt_at IS NULL OR i.last_attempt_at<now()-interval '1 minute') RETURNING i.active_config,i.active_version",[id,token,force])).rows[0];
  if(!row)return {recent:true};
  claimed=true;
  const renew=async()=>{if(!(await c.query("UPDATE supplier_api_integrations SET claim_until=clock_timestamp()+interval '2 minutes' WHERE supplier_id=$1 AND claim_token=$2 AND enabled AND active_version=$3",[id,token,row.active_version])).rowCount)throw Error('Integração alterada durante a consulta.');};
  const catalog=await fetchSupplierCatalog(id,row.active_config,{request,env,deadline:deadline-20000,renew});
  let created=0,updated=0,unchanged=0,failed=0;
  for(const p of catalog){
   if(Date.now()>=deadline){failed+=catalog.length-created-updated-unchanged-failed;break;}
   try{
    await renew();await c.query('BEGIN');inTx=true;
    await c.query("SET LOCAL idle_in_transaction_session_timeout='15s'");
    if(!(await c.query('SELECT pg_try_advisory_xact_lock(8033340) AS acquired')).rows[0].acquired)throw Error('Revisão em andamento.');
    const owner=(await c.query("SELECT claim_token FROM supplier_api_integrations WHERE supplier_id=$1 AND enabled AND active_version=$2 FOR UPDATE",[id,row.active_version])).rows[0];if(owner?.claim_token!==token)throw Error('Integração alterada.');
    const result=await persistProduct(c,id,p);await c.query('COMMIT');inTx=false;
    if(result==='created')created++;else if(result==='updated')updated++;else unchanged++;
   }catch{if(inTx){await c.query('ROLLBACK');inTx=false;}failed++;}
  }
  // An absent product is not proof of unavailability unless the provider documents that meaning.
  // Preserve existing listings; explicit availability and complete per-product variants drive updates.
  if(!failed)await c.query("UPDATE supplier_api_integrations SET last_success_at=now() WHERE supplier_id=$1 AND claim_token=$2",[id,token]);
  return {found:catalog.length,created,updated,unchanged,failed};
 }finally{
  if(inTx)try{await c.query('ROLLBACK')}catch{destroy=true;}
  if(claimed)try{await c.query('UPDATE supplier_api_integrations SET claim_token=NULL,claim_until=NULL WHERE supplier_id=$1 AND claim_token=$2',[id,token])}catch{destroy=true;}
  c.release(destroy);
 }
}
export async function syncProviders(providers,run){
 const totals={found:0,created:0,updated:0,unchanged:0,failed:0,busy:false,recent:false,providers:[]};
 // Two catalog workers keep independent providers moving while reserving DB capacity for the store.
 let cursor=0;const result=[];const deadline=Date.now()+240000;
 async function worker(){while(cursor<providers.length){const i=cursor++,p=providers[i];try{result[i]={name:p.name,...await run(p,deadline)}}catch{result[i]={name:p.name,failed:1}}}}
 await Promise.all([worker(),worker()]);
 for(const r of result){totals.providers.push(r);for(const k of ['found','created','updated','unchanged','failed'])totals[k]+=Number(r[k]||0);if(r.busy)totals.busy=true;if(r.recent)totals.recent=true;}
 return totals;
}
