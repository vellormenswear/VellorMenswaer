import {preserveYouDrawDraftPrices} from './youdraw-catalog.mjs';
// Keep the current gross margin on merchandise, using exact integer cents.
// Only a verified increase with a known positive baseline triggers repricing.
export function priceAfterYouDrawCostIncrease(oldPrice,oldCost,newCost){
 if(!Number.isSafeInteger(oldPrice)||oldPrice<1)throw Error('Invalid current retail price');
 if(!Number.isSafeInteger(oldCost)||oldCost<=0||!Number.isSafeInteger(newCost)||newCost<=oldCost)return oldPrice;
 const numerator=BigInt(oldPrice)*BigInt(newCost),denominator=BigInt(oldCost);
 const minimum=(numerator+denominator-1n)/denominator;
 const rounded=((minimum+9n)/100n)*100n+90n;
 if(rounded>100000000n)throw Error('Automatic retail price exceeds permitted limit');
 return Number(rounded);
}
// Called under the same listing lock as review and checkout reservation.
export async function syncApprovedYouDraw(c,sub,p){
 const rows=(await c.query("SELECT r.external_variant_id,r.external_sku,r.variant_id,v.price_cents,v.label,v.sizes,v.supplier_available,v.supplier_cost_cents,v.primary_image_url FROM youdraw_variant_refs r JOIN product_variants v ON v.id=r.variant_id WHERE r.external_product_id=$1 AND v.product_id=$2",[p.id,sub.product_id])).rows;
 const byRef=new Map(rows.map(r=>[r.external_variant_id,r]));
 const complete=p.source.media?.status==='ready';
 const next=[],keep=[],costIncreases=[];let changedAny=false;
 const imageRows=complete?(await c.query("SELECT variant_id,url FROM product_images WHERE product_id=$1 AND variant_id IS NOT NULL AND alt IN ('VELLOR:VERSO','VELLOR:YOUDRAW') ORDER BY sort_order,id",[sub.product_id])).rows:[];
 const imageMap=new Map();for(const row of imageRows){const urls=imageMap.get(row.variant_id)||[];urls.push(row.url);imageMap.set(row.variant_id,urls);}
 for(const v of preserveYouDrawDraftPrices(p.variants,sub.variants)){
  const current=byRef.get(v.provider_variant_id);
  const identity=current&&current.external_sku===v.sku;
  if(identity){
   keep.push(current.variant_id);
   const available=p.source.status==='Ativo'&&complete&&v.cost_cents>0&&v.provider_images.length>0;
   const photo=complete&&v.provider_images.length?v.provider_images[0]:current.primary_image_url;
   const price=priceAfterYouDrawCostIncrease(current.price_cents,current.supplier_cost_cents,v.cost_cents);
   const updated=await c.query("UPDATE product_variants SET supplier_available=$1,supplier_cost_cents=COALESCE($2,supplier_cost_cents),primary_image_url=$3,price_cents=$5,updated_at=now() WHERE id=$4 AND (supplier_available IS DISTINCT FROM $1 OR supplier_cost_cents IS DISTINCT FROM COALESCE($2,supplier_cost_cents) OR primary_image_url IS DISTINCT FROM $3 OR price_cents IS DISTINCT FROM $5)",[available,v.cost_cents,photo,current.variant_id,price]);
   if(updated.rowCount)changedAny=true;
   if(updated.rowCount&&Number.isSafeInteger(current.supplier_cost_cents)&&current.supplier_cost_cents>0&&Number.isSafeInteger(v.cost_cents)&&v.cost_cents>current.supplier_cost_cents){
    costIncreases.push({variant_id:current.variant_id,sku:current.external_sku,label:current.label,sizes:current.sizes,old_cost_cents:current.supplier_cost_cents,new_cost_cents:v.cost_cents,old_price_cents:current.price_cents,new_price_cents:price,price_cents:price});
   }
   if(complete&&v.provider_images.length){
    const old=imageMap.get(current.variant_id)||[];
    if(JSON.stringify(old)!==JSON.stringify(v.provider_images)){changedAny=true;
     await c.query("DELETE FROM product_images WHERE product_id=$1 AND variant_id=$2 AND alt IN ('VELLOR:VERSO','VELLOR:YOUDRAW')",[sub.product_id,current.variant_id]);
     await c.query("INSERT INTO product_images(product_id,variant_id,url,alt,sort_order) SELECT $1,$2,u.url,CASE WHEN u.n=2 THEN 'VELLOR:VERSO' ELSE 'VELLOR:YOUDRAW' END,(u.n-1)::int FROM unnest($3::text[]) WITH ORDINALITY AS u(url,n)",[sub.product_id,current.variant_id,v.provider_images]);
    }
   }
   next.push({...v,price_cents:price});
  }else next.push(v);
 }
 // Removed or identity-changed variants are never sold under guessed references.
 await c.query("UPDATE product_variants SET supplier_available=false,updated_at=now() WHERE product_id=$1 AND supplier_available AND NOT (id=ANY($2::uuid[]))",[sub.product_id,keep]);
 await c.query("UPDATE products SET name=$1,description=$2,updated_at=now() WHERE id=$3 AND (name IS DISTINCT FROM $1 OR description IS DISTINCT FROM $2)",[p.name,p.description,sub.product_id]);
 if(complete&&p.variants[0]?.provider_images?.[0]){
  const cover=p.variants[0].provider_images[0];
  const old=(await c.query("SELECT id,url FROM product_images WHERE product_id=$1 AND variant_id IS NULL AND sort_order=-1 ORDER BY id LIMIT 1",[sub.product_id])).rows[0];
  if(old&&old.url!==cover)await c.query("UPDATE product_images SET url=$1 WHERE id=$2",[cover,old.id]);
  else if(!old)await c.query("INSERT INTO product_images(product_id,url,alt,sort_order) VALUES($1,$2,$3,-1)",[sub.product_id,cover,p.name]);
 }
 const hasNew=p.variants.some(v=>!byRef.has(v.provider_variant_id)||byRef.get(v.provider_variant_id).external_sku!==v.sku);
 const status=hasNew?'pending':sub.status;
 const change=await c.query("UPDATE supplier_submissions SET name=$1,description=$2,variants=$3::jsonb,status=$4,revision=revision+1,updated_at=now() WHERE id=$5 AND (name IS DISTINCT FROM $1 OR description IS DISTINCT FROM $2 OR variants IS DISTINCT FROM $3::jsonb OR status IS DISTINCT FROM $4)",[p.name,p.description,JSON.stringify(next),status,sub.id]);
 // Persist the notice in the same transaction as the cost update: retries with identical costs cannot duplicate it.
 if(costIncreases.length)await c.query("INSERT INTO notifications(kind,title,payload) VALUES('supplier_cost_increased','Reajuste automático de preço — YouDraw',$1::jsonb)",[JSON.stringify({provider:'YouDraw',product_id:sub.product_id,product_name:p.name,variants:costIncreases})]);
 return changedAny||change.rowCount>0||costIncreases.length>0;
}
