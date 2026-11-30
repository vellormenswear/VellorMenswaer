// The official detail endpoint accepts the public code and the legacy numeric ID.
// Retry only an HTTP 404, and validate the returned identity in either case.
export async function readYouDrawCancellationOrder(client,job,validate){
 const reference=job.provider_order_code||job.provider_order_id;
 let result;
 try{result=await client.order(reference);}
 catch(e){
  if(e?.status!==404||!job.provider_order_id||reference===job.provider_order_id)throw e;
  result=await client.order(job.provider_order_id);
 }
 return validate(result?.data,job.request_payload,job.provider_order_id);
}
