import {sql,transaction,auditTx} from '@/lib/db';
import {requireRole} from '@/lib/auth';
import {ok,fail,originGuard,body,ensure,HttpError,uuid} from '@/lib/http';
import {validateConfig,envNames} from '@/lib/supplier-api-config.mjs';
import {publicHttpsUrl} from '@/lib/supplier-api-config.mjs';
import {requestPublicJson} from '@/lib/supplier-api-transport.mjs';
import {inspectOpenApi,suggestFromOpenApi} from '@/lib/supplier-openapi.mjs';
import {suggestWithFreeGemini,freeGeminiConfig,GEMINI_VARIABLES} from '@/lib/supplier-adapter-gemini.mjs';
import {inspectCatalog} from '@/lib/supplier-api-service.mjs';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=60;
const roles=['admin','super_admin'];
const safe=(row)=>{const config=row.draft;const names=envNames(row.supplier_id,config.auth,config.webhook);const {supplier_id,draft,draft_version,tested_version,tested_at,active_version,enabled,updated_at,last_attempt_at,last_success_at}=row;return {supplier_id,draft,draft_version,tested_version,tested_at,active_version,enabled,updated_at,last_attempt_at,last_success_at,variables:Object.entries(names).map(([purpose,name])=>({purpose,name,configured:Boolean(process.env[name])}))}};
async function eligible(c,id){const {rows}=await c.query("SELECT id FROM suppliers WHERE id=$1 AND integration_provider IS NULL AND user_id IS NOT NULL AND launch_archived_at IS NULL",[id]);ensure(rows.length,'Fornecedor não encontrado ou integração existente protegida.',404)}
export async function GET(req){try{
 await requireRole(req,roles);
 const r=await sql("SELECT i.* FROM supplier_api_integrations i JOIN suppliers s ON s.id=i.supplier_id WHERE s.integration_provider IS NULL AND s.launch_archived_at IS NULL ORDER BY i.updated_at DESC");
 return ok({integrations:r.rows.map(safe),gemini:{configured:!!freeGeminiConfig(),variables:GEMINI_VARIABLES}});
}catch(e){return fail(e)}}
export async function POST(req){try{
 originGuard(req);const user=await requireRole(req,roles),x=await body(req,150000);ensure(uuid(x.supplier_id),'Fornecedor inválido.');
 const id=x.supplier_id;
 if(x.action==='interpret'){
  await eligible({query:sql},id);
  try{const url=publicHttpsUrl(x.documentation_url);const schema=inspectOpenApi(await requestPublicJson(url));const standard=suggestFromOpenApi(schema);let ai=null;const required=['product_id','name','variants','variant_id','sku','label','size','cost','image_url','preparation_days','delivery_days_min','delivery_days_max'];if(!standard||required.some(k=>!standard.fields?.[k]))try{ai=await suggestWithFreeGemini(schema,{sql,transaction})}catch(e){ai={reason:e.message};}return ok({schema,suggestion:ai?.suggestion||standard,ai:ai?{cached:!!ai.cached,reason:ai.reason||null}:null})}
  catch(e){throw new HttpError(422,e.message)}
 }
 if(x.action==='save'){
  let config;try{config=validateConfig(x.config)}catch(e){throw new HttpError(422,e.message)}
  return ok(await transaction(async c=>{
   await eligible(c,id);
   const r=(await c.query("INSERT INTO supplier_api_integrations(supplier_id,draft) VALUES($1,$2::jsonb) ON CONFLICT(supplier_id) DO UPDATE SET draft=EXCLUDED.draft,draft_version=supplier_api_integrations.draft_version+1,tested_version=NULL,tested_at=NULL,updated_at=now() RETURNING *",[id,JSON.stringify(config)])).rows[0];
   await c.query("INSERT INTO supplier_api_integration_versions(supplier_id,version,config) VALUES($1,$2,$3::jsonb)",[id,r.draft_version,JSON.stringify(config)]);
   await auditTx(c,user.id,'supplier.api_config','supplier',id,null,{version:r.draft_version});return {integration:safe(r)};
  }));
 }
 await eligible({query:sql},id);
 const row=(await sql("SELECT * FROM supplier_api_integrations WHERE supplier_id=$1",[id])).rows[0];ensure(row,'Salve a configuração primeiro.',404);
 if(x.action==='test'){
  let result;try{result=await inspectCatalog(id,row.draft)}catch(e){throw new HttpError(422,e.message)}
  const r=(await sql("UPDATE supplier_api_integrations SET tested_version=draft_version,tested_at=now() WHERE supplier_id=$1 AND draft_version=$2 RETURNING *",[id,row.draft_version])).rows[0];ensure(r,'Configuração alterada durante o teste. Teste novamente.',409);
  return ok({integration:safe(r),sample:result});
 }
 if(x.action==='activate'){
  return ok(await transaction(async c=>{
   const r=(await c.query("UPDATE supplier_api_integrations SET active_version=draft_version,active_config=draft,enabled=true,updated_at=now() WHERE supplier_id=$1 AND tested_version=draft_version AND draft_version=$2 RETURNING *",[id,row.draft_version])).rows[0];
   ensure(r,'A configuração atual ainda não foi homologada.',409);await auditTx(c,user.id,'supplier.api_activate','supplier',id,null,{version:r.active_version});return {integration:safe(r)};
  }));
 }
 if(x.action==='deactivate'){
  const r=(await sql("UPDATE supplier_api_integrations SET enabled=false,updated_at=now() WHERE supplier_id=$1 RETURNING *",[id])).rows[0];return ok({integration:safe(r)});
 }
 throw new HttpError(400,'Ação inválida.');
}catch(e){return fail(e)}}
