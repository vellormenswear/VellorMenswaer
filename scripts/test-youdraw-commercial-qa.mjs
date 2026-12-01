import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='youdraw-comercial-20261129')process.exit(0);
const url=process.env.QA_COMPACT_DATABASE_URL;
assert.ok(url,'Dedicated QA database required');
const pool=new pg.Pool({connectionString:normalizePgConnectionString(url),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
const c=await pool.connect();
let began=false;
try{
 const marker=(await c.query("SELECT p.category_id,p.supplier_id,u.id AS actor FROM products p CROSS JOIN users u WHERE p.slug='qa-vellor-homologacao-20261125' AND u.email='qa-vellor-20261125-admin@example.invalid'")).rows;
 assert.equal(marker.length,1,'Exclusive QA marker required before any writes');
 await c.query('BEGIN');began=true;
 await c.query("SET LOCAL statement_timeout='25000ms'");
 for(const file of ['028_youdraw_event_inbox.sql','029_youdraw_catalog.sql','030_youdraw_fulfillment.sql','031_youdraw_checkout.sql','032_youdraw_attempts.sql','033_youdraw_review_and_expiry.sql','034_youdraw_leases.sql']){
  if(!(await c.query('SELECT 1 FROM schema_migrations WHERE version=$1',[file])).rowCount)await c.query(await readFile(new URL('../db/'+file,import.meta.url),'utf8'));
 }
 const {reviewYouDrawListing}=await import('../lib/youdraw-review.js');
 const {mapYouDrawProduct}=await import('../lib/youdraw-catalog.mjs');
 const {syncApprovedYouDraw}=await import('../lib/youdraw-approved-sync.mjs');
 const {quoteCart}=await import('../lib/commerce.js');
 const {processYouDrawJob,enqueueYouDrawOrder}=await import('../lib/youdraw-order-jobs.mjs');
 const {CAMPAIGN_JOIN,CAMPAIGN_PRICE,CAMPAIGN_PIX_JOIN,CAMPAIGN_PIX_PRICE}=await import('../lib/campaign-pricing.mjs');
 const {CATALOG_FROM,CATALOG_WHERE}=await import('../lib/catalog-query.mjs');
 const {validateReservedQuote}=await import('../lib/checkout-consistency.mjs');
 const {buildInfinitepayCheckout}=await import('../lib/infinitepay.mjs');
 const {category_id,actor,supplier_id}=marker[0];
 const uid=randomUUID(),productId='qa-p-'+uid,sourceSku='QA-Sku-'+uid,sourceVariant='qa-v-'+uid;
 const supplier=(await c.query("INSERT INTO suppliers(business_name,document_number,user_id,integration_provider,default_stock_mode) VALUES('QA YouDraw',NULL,NULL,'youdraw','availability') ON CONFLICT(integration_provider) WHERE integration_provider IS NOT NULL DO UPDATE SET integration_provider=EXCLUDED.integration_provider RETURNING id")).rows[0];
 const raw={id:productId,external_reference:'QA-'+uid,name:'QA camiseta via API',description:'QA sem produção',status:'Ativo',media:{status:'ready'},variants:[{id:sourceVariant,sku:sourceSku,color:{name:'Preto'},size:'M',production_cost:{amount_cents:4000,currency:'BRL'},images:['https://example.invalid/front.jpg','https://example.invalid/back.jpg']}]};
 const sub=(await c.query("INSERT INTO supplier_submissions(supplier_id,name,description,variants,status,integration_provider) VALUES($1,$2,$3,$4::jsonb,'pending','youdraw') RETURNING *",[supplier.id,raw.name,raw.description,JSON.stringify(mapYouDrawProduct(raw).variants)])).rows[0];
 await c.query("INSERT INTO youdraw_catalog_products(external_product_id,submission_id,external_reference,source_payload) VALUES($1,$2,$3,$4::jsonb)",[raw.id,sub.id,raw.external_reference,JSON.stringify(raw)]);
 const approved=await reviewYouDrawListing(c,{id:actor},sub,{department:'masculino',category_id,prices:{[sourceSku]:10000}});
 const variants=(await c.query("SELECT v.*,r.external_variant_id,r.external_sku FROM product_variants v JOIN youdraw_variant_refs r ON r.variant_id=v.id WHERE v.product_id=$1",[approved.productId])).rows;
 assert.equal(variants.length,1);const v=variants[0];assert.equal(v.external_sku,sourceSku);assert.equal(v.external_variant_id,sourceVariant);assert.equal(v.price_cents,10000);assert.equal(v.preparation_days,null);
 assert.equal((await c.query("SELECT count(*)::int AS n FROM product_images WHERE variant_id=$1",[v.id])).rows[0].n,2);
 const refreshed={...raw,variants:[{...raw.variants[0],production_cost:{amount_cents:4500,currency:'BRL'}}]};
 await syncApprovedYouDraw(c,{...sub,product_id:approved.productId,status:'approved'},mapYouDrawProduct(refreshed));
 const updated=(await c.query('SELECT price_cents,supplier_cost_cents FROM product_variants WHERE id=$1',[v.id])).rows[0];assert.equal(updated.price_cents,11290);assert.equal(updated.supplier_cost_cents,4500);
 const notices=(await c.query("SELECT payload FROM notifications WHERE kind='supplier_cost_increased' AND payload->>'product_id'=$1",[approved.productId])).rows;assert.equal(notices.length,1);assert.equal(notices[0].payload.variants[0].old_price_cents,10000);assert.equal(notices[0].payload.variants[0].new_price_cents,11290);
 await syncApprovedYouDraw(c,{...sub,product_id:approved.productId,status:'approved'},mapYouDrawProduct(refreshed));assert.equal((await c.query("SELECT count(*)::int AS n FROM notifications WHERE kind='supplier_cost_increased' AND payload->>'product_id'=$1",[approved.productId])).rows[0].n,1);
 const quoteClient={shippingQuote:async(cep,items)=>{assert.equal(cep,'01001000');assert.equal(items[0].sku,sourceSku);return{data:{amount_cents:2000,currency:'BRL',delivery_days:8,destination:{postal_code:cep}}}}};
 const recipient={cep:'01001000',recipient:'QA Pessoa',street:'Rua Teste',number:'1',neighborhood:'Centro',city:'São Paulo',state:'SP'};
 const options={includeInternal:true,address:recipient,query:(...args)=>c.query(...args),providerClient:quoteClient};
 for(const qty of [1,2,3,4]){
  const q=await quoteCart([{sku:v.sku,size:'M',qty}],'',options);assert.equal(q.shipping_cents,qty>=4?0:2000);assert.equal(q.total_cents,q.subtotal_cents-q.discount_cents+q.shipping_cents);assert.equal(q.items[0].source_sku,sourceSku);assert.equal(q.delivery_days,8);
 }
 const noAddress=await quoteCart([{sku:v.sku,size:'M',qty:1}],'',{...options,address:null});assert.equal(noAddress.total_cents,null);
 const pub=await quoteCart([{sku:v.sku,size:'M',qty:1}],'',{...options,includeInternal:false});assert.equal(pub.items[0].source_sku,undefined);
 // Exercise the actual checkout row-lock SQL, not just a string check.
 const route=await readFile(new URL('../app/api/infinitepay/[action]/route.js',import.meta.url),'utf8');
 const match=route.match(/const locked=await c\.query\(`([\s\S]+?)`,\[ids\]\)/);assert.ok(match);
 const fragments={CATALOG_FROM,CATALOG_WHERE,CAMPAIGN_JOIN,CAMPAIGN_PRICE,CAMPAIGN_PIX_JOIN,CAMPAIGN_PIX_PRICE};
 const lockedSql=match[1].replace(/\$\{([A-Z_]+)\}/g,(_,key)=>fragments[key]??'');
 const locked=(await c.query(lockedSql,[[v.id]])).rows;assert.equal(locked.length,1);assert.equal(locked[0].source_sku,sourceSku);
 const q=await quoteCart([{sku:v.sku,size:'M',qty:1}],'',options);
 assert.equal(validateReservedQuote([{supplier_id:supplier.id,integration_provider:'youdraw',items:[q.items[0]]}],locked),false,'locked quote requires supplier cost snapshot');
 assert.equal(validateReservedQuote([{supplier_id:supplier.id,integration_provider:'youdraw',items:[{...q.items[0],cost_cents:4500}]}],locked),true);
 // Simulated paid local order. Never call the actual InfinitePay or YouDraw write APIs.
 const batch=randomUUID(),group=(await c.query("INSERT INTO supplier_order_groups(supplier_id,customer_id,checkout_batch_id,recipient_snapshot,items_snapshot,subtotal_cents,discount_cents,amount_cents,supplier_amount_cents,marketplace_fee_cents,shipping_cents,supplier_shipping_cents,preparation_days,delivery_days_min,delivery_days_max,checkout_expires_at) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,10000,0,12000,6500,5500,2000,2000,NULL,8,8,now()+interval '2 hours') RETURNING *",[supplier.id,actor,batch,JSON.stringify(recipient),JSON.stringify([{...q.items[0],cost_cents:4500}])])).rows[0];
 const link=buildInfinitepayCheckout([group],{batchId:batch,site:'https://example.invalid',expiresAt:group.checkout_expires_at});assert.equal(link.total_cents,12000);assert.equal(link.supplier_cents,6500);
 const order=(await c.query("INSERT INTO orders(customer_id,recipient_snapshot,status,payment_status,subtotal_cents,discount_cents,shipping_cents,total_cents) VALUES($1,$2::jsonb,'paid','approved',10000,0,2000,12000) RETURNING id",[actor,JSON.stringify(recipient)])).rows[0];
 await c.query("UPDATE supplier_order_groups SET order_id=$1,payment_status='approved',fulfillment_status='awaiting_payout' WHERE id=$2",[order.id,group.id]);
 await c.query("INSERT INTO payments(order_id,provider,provider_order_id,status,amount_cents,environment) VALUES($1,'infinitepay',$2,'approved',12000,'production')",[order.id,'QA-'+uid]);
 assert.equal(await enqueueYouDrawOrder(c,{groupId:group.id,recipient,cpf:'52998224725',lines:[{source_sku:sourceSku,qty:1}]}),true);
 assert.equal(await enqueueYouDrawOrder(c,{groupId:group.id,recipient,cpf:'52998224725',lines:[{source_sku:sourceSku,qty:1}]}),false);
 // All the actual worker statements execute on the QA schema, with nested transaction
 // boundaries as savepoints so the outer transaction can be rolled back.
 const connect=async()=>({query:async(sql,args)=>{if(sql==='BEGIN')return c.query('SAVEPOINT worker_qa');if(sql==='COMMIT')return c.query('RELEASE SAVEPOINT worker_qa');if(sql==='ROLLBACK'){await c.query('ROLLBACK TO SAVEPOINT worker_qa');return c.query('RELEASE SAVEPOINT worker_qa');}return c.query(sql,args)},release:()=>{}});
 let creates=0,pixes=0,reads=0,paid=false,remoteStatus='pending_payment',shipments=[];
 const remote={id:'qa-order-'+uid,public_code:'QA-YD-'+uid,channel:'api',external_reference:'vellor-'+group.id,items:[{sku:sourceSku,quantity:1}],amounts:{subtotal_cents:4500,shipping_cents:2000,total_cents:6500,currency:'BRL'}};
 const payment={id:'qa-payment-'+uid,order_id:remote.id,method:'pix',environment:'live',livemode:true,currency:'BRL',amount_cents:6500,pix:{copy_paste:'QA-NOT-PAYABLE',expires_at:'2099-01-01T00:00:00Z'}};
 const client={createOrder:async(payload,key)=>{creates++;assert.equal(payload.items[0].sku,sourceSku);assert.ok(key);return{data:{...remote,status:remoteStatus,shipments}}},order:async()=>({data:{...remote,status:remoteStatus,shipments}}),createPix:async(ref,key)=>{pixes++;assert.equal(ref,remote.public_code);assert.ok(key);return{data:{...payment,status:'pending'}}},payment:async()=>{reads++;return{data:{...payment,status:paid?'paid':'pending',paid_at:paid?'2026-11-29T00:00:00Z':null}}}};
 const run=()=>processYouDrawJob(connect,group.id,{client});
 const first=await run();assert.equal(first.error,undefined,JSON.stringify(first));assert.equal(first.confirmed,false);
 let job=(await c.query('SELECT provider_payment_status,pix_code FROM youdraw_order_jobs WHERE group_id=$1',[group.id])).rows[0];assert.equal(job.provider_payment_status,'pending');assert.equal(job.pix_code,'QA-NOT-PAYABLE');
 assert.equal((await c.query('SELECT fulfillment_status FROM supplier_order_groups WHERE id=$1',[group.id])).rows[0].fulfillment_status,'awaiting_payout');
 paid=true;remoteStatus='paid';assert.equal((await run()).confirmed,true);
 assert.equal((await c.query('SELECT fulfillment_status FROM supplier_order_groups WHERE id=$1',[group.id])).rows[0].fulfillment_status,'paid');
 remoteStatus='shipped';shipments=[{tracking_code:'QA-TRACK-A',carrier:'QA',tracking_url:'https://example.invalid/track/A'},{tracking_code:'QA-TRACK-B',carrier:'QA',tracking_url:'https://example.invalid/track/B'}];assert.equal((await run()).confirmed,true);
 assert.equal((await c.query('SELECT status FROM orders WHERE id=$1',[order.id])).rows[0].status,'shipped');assert.equal((await c.query('SELECT shipments FROM youdraw_order_jobs WHERE group_id=$1',[group.id])).rows[0].shipments.length,2);
 remoteStatus='paid';await run();assert.equal((await c.query('SELECT status FROM orders WHERE id=$1',[order.id])).rows[0].status,'shipped');assert.equal(creates,1);assert.equal(pixes,1);assert.ok(reads>=1);
 console.log('[youdraw.commercial.qa] PostgreSQL actual schema: accountless approval, exact refs, photos, margin-preserving ,90 repricing and one cost notice, real SQL freight quote and reservation, verified payment fixture, one order and Pix, two shipments, no rollback of status OK');
}finally{if(began)await c.query('ROLLBACK');c.release(true);await pool.end();}
