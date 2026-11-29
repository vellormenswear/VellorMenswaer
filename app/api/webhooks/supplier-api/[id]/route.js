import {sql,db} from '@/lib/db';
import {ok,fail,ensure,uuid,HttpError} from '@/lib/http';
import {envNames,readPath} from '@/lib/supplier-api-config.mjs';
import {verifySupplierSignature,supplierEventHash} from '@/lib/supplier-api-webhook.mjs';
import {syncSupplierApi} from '@/lib/supplier-api-catalog.mjs';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=300;
export async function POST(req,{params}){try{
 const {id}=await params;ensure(uuid(id),'Fornecedor inválido.',404);
 const row=(await sql("SELECT i.active_config FROM supplier_api_integrations i JOIN suppliers s ON s.id=i.supplier_id WHERE i.supplier_id=$1 AND i.enabled AND s.status='active' AND s.launch_archived_at IS NULL",[id])).rows[0];
 const config=row?.active_config;ensure(config?.webhook,'Webhook não configurado.',404);
 const secret=process.env[envNames(id,config.auth,true).webhook_secret];
 const reader=req.body?.getReader();ensure(reader,'Corpo ausente.',400);
 let size=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();throw new HttpError(413,'Corpo excede o limite técnico.');}chunks.push(Buffer.from(value));}
 const raw=Buffer.concat(chunks);ensure(verifySupplierSignature(raw,req.headers.get(config.signature_header),secret),'Assinatura inválida.',401);
 let event;try{event=readPath(JSON.parse(raw.toString('utf8')),config.event_path)}catch{throw new HttpError(400,'Evento inválido.');}
 if(!config.catalog_events.includes(event))return ok({received:true,ignored:true});
 const hash=supplierEventHash(raw),known=await sql("SELECT 1 FROM supplier_api_webhook_events WHERE supplier_id=$1 AND event_hash=$2",[id,hash]);if(known.rowCount)return ok({received:true,duplicate:true});
 // A webhook only requests a read-only catalog refresh; never trust it for prices, orders or payments.
 const result=await syncSupplierApi(()=>db().connect(),id);
 if(result.failed)throw new HttpError(503,'Catálogo não sincronizado.');
 if(result.recent)return ok({received:true,recent:true},202);
 await sql("INSERT INTO supplier_api_webhook_events(supplier_id,event_hash) VALUES($1,$2) ON CONFLICT DO NOTHING",[id,hash]);
 return ok({received:true,refreshed:true});
}catch(e){return fail(e)}}
