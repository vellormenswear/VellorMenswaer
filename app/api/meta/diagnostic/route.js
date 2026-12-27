import {META_PIXEL_ID,META_GRAPH_VERSION} from '@/lib/meta-conversions.mjs';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(req){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='test/meta-capi-20261227'||!process.env.VERCEL_URL||new URL(req.url).hostname!==process.env.VERCEL_URL||Date.now()>1798502400000)return reply({ok:false},404);
 const token=process.env.META_CAPI_ACCESS_TOKEN;
 if(!token)return reply({ok:false,reason:'missing_token'},503);
 const event={event_name:'VellorCAPITest',event_id:'vellor-diagnostic-TEST96522-20261227',event_time:Math.floor(Date.now()/1000),action_source:'website',event_source_url:'https://www.vellorwear.com.br/',user_data:{client_user_agent:'VellorWear/1.0 diagnostic',em:['e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855']}};
 try{
 const res=await fetch('https://graph.facebook.com/'+META_GRAPH_VERSION+'/'+META_PIXEL_ID+'/events',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({data:[event],test_event_code:'TEST96522'}),signal:AbortSignal.timeout(5000),cache:'no-store'});
 const body=await res.json();
 return reply({ok:res.ok&&Number(body.events_received)===1,http_status:res.status,events_received:Number(body.events_received)||0,error_code:body.error?.code??null,error_subcode:body.error?.error_subcode??null},res.ok?200:502);
 }catch{return reply({ok:false,reason:'network_error'},502)}
}
