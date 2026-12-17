import {after} from 'next/server';
import {refreshClothingPhotosSafely} from '@/lib/clothing-photo-cache.mjs';
import {db,sql} from '@/lib/db';
import {ok,fail,originGuard,body} from '@/lib/http';
import {requireRole} from '@/lib/auth';
import {syncYouDrawCatalog} from '@/lib/youdraw-catalog-sync.mjs';
import {syncSupplierApi,syncProviders} from '@/lib/supplier-api-catalog.mjs';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=300;
export async function POST(req){try{
 originGuard(req);await requireRole(req,['admin','super_admin']);const input=await body(req,1000);
 const exists=(await sql("SELECT to_regclass('public.supplier_api_integrations') AS tbl")).rows[0]?.tbl;
 const other=exists?(await sql("SELECT i.supplier_id AS id,s.business_name AS name FROM supplier_api_integrations i JOIN suppliers s ON s.id=i.supplier_id WHERE i.enabled AND s.status='active' AND s.launch_archived_at IS NULL ORDER BY i.last_attempt_at NULLS FIRST")).rows:[];
 const all=[{name:'YouDraw',id:'youdraw'},...other];
 const started=Date.now();const result=await syncProviders(all,(p,deadline)=>p.id==='youdraw'?syncYouDrawCatalog(()=>db().connect(),{force:input.manual===true}):syncSupplierApi(()=>db().connect(),p.id,{force:input.manual===true,deadline}));
 if((result.created||result.updated||result.providers.some(p=>p.changedProductIds?.length))&&process.env.VELLOR_IMAGES_S3_ENDPOINT)after(async()=>{const deadline=Math.min(started+285000,Date.now()+40000);const ids=result.providers.flatMap(p=>p.changedProductIds||[]);if(result.providers.some(p=>p.name!=='YouDraw'&&(p.created||p.updated)))await refreshClothingPhotosSafely(sql,{deadline});else for(const productId of ids){if(Date.now()>=deadline)break;await refreshClothingPhotosSafely(sql,{productId,deadline});}});
 return ok(result);
}catch(e){return fail(e)}}
