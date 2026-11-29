import {db,sql} from '@/lib/db';
import {secureCompare} from '@/lib/security';
import {ok,fail,HttpError} from '@/lib/http';
import {syncSupplierApi,syncProviders} from '@/lib/supplier-api-catalog.mjs';
export const runtime='nodejs',dynamic='force-dynamic',maxDuration=300;
export async function GET(req){try{
 const secret=process.env.CRON_SECRET;if(!secret||!secureCompare(req.headers.get('authorization')||'','Bearer '+secret))throw new HttpError(401,'Não autorizado.');
 const providers=(await sql("SELECT i.supplier_id AS id,s.business_name AS name FROM supplier_api_integrations i JOIN suppliers s ON s.id=i.supplier_id WHERE i.enabled AND s.status='active' AND s.launch_archived_at IS NULL ORDER BY i.last_attempt_at NULLS FIRST")).rows;
 const result=await syncProviders(providers,(p,deadline)=>syncSupplierApi(()=>db().connect(),p.id,{deadline}));return ok(result,result.failed?503:200);
}catch(e){return fail(e)}}
