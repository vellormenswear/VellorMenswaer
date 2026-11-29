import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {syncSupplierApi} from '../lib/supplier-api-catalog.mjs';
import {reviewApiListing} from '../lib/supplier-api-review.js';
import {updateApiAdminListing} from '../lib/supplier-api-admin-listing.js';
import {SHOWCASE_IMAGE} from '../lib/showcase-photo.mjs';
if(process.env.VERCEL_ENV!=='preview'||!process.env.VERCEL_GIT_COMMIT_REF?.startsWith('vellor-qa-browser-db-'))process.exit(0);
assert.ok(process.env.QA_COMPACT_DATABASE_URL,'Dedicated QA credential missing; no writes.');
const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.QA_COMPACT_DATABASE_URL),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
const c=await pool.connect(),q=(s,p=[])=>c.query(s,p);
const first=async(s,p=[])=> (await q(s,p)).rows[0];
const tx=async fn=>{await q('BEGIN');try{const r=await fn();await q('COMMIT');return r}catch(e){await q('ROLLBACK');throw e}};
const provider=randomUUID(),actor=randomUUID(),category=randomUUID(),user={id:actor};
const config={base_url:'https://api.example.com',catalog_path:'/products',auth:'none',items_path:'data',cost_unit:'cents',pagination:'none',request_interval_ms:0,fields:{product_id:'id',name:'name',description:'description',variants:'variants',variant_id:'id',sku:'sku',label:'color',size:'size',cost:'cost',stock:'stock',image_url:'image',back_image_url:'back',preparation_days:'prep',delivery_days_min:'min',delivery_days_max:'max'}};
const raw=(id,color,cost,stock,back='https://example.com/back.jpg')=>({id,sku:'EXT-'+id,color,size:'M',cost,stock,image:'https://example.com/front-'+id+'.jpg',back,prep:1,min:2,max:5});
const a=raw('A','Preto',3000,10),b=raw('B','Branco',3500,5),d=raw('C','Azul',3000,2);
let source=[a];
const mock=async()=>({data:[{id:'P1',name:'Camisa QA integrada',description:'Fixture isolada',variants:source}]});
const sync=()=>syncSupplierApi(async()=>({query:q,release:()=>{}}),provider,{force:true,request:mock});
const sub=()=>first("SELECT * FROM supplier_submissions WHERE supplier_id=$1",[provider]);
const variants=async p=>(await q("SELECT v.*,r.external_sku,r.external_variant_id FROM product_variants v JOIN supplier_api_variant_refs r ON r.variant_id=v.id WHERE v.product_id=$1 ORDER BY r.external_variant_id",[p])).rows;
const cover=async p=>(await first("SELECT "+SHOWCASE_IMAGE+" AS image FROM products p JOIN product_variants v ON v.product_id=p.id WHERE p.id=$1 AND "+SHOWCASE_IMAGE+" IS NOT NULL",[p]))?.image;
async function review(decision,extra={}){return tx(async()=>{const s=await sub();assert.equal(s.status,'pending');return reviewApiListing(c,user,s,{decision,revision:s.revision,category_id:category,department:'masculino',prices:Object.fromEntries(s.variants.map(v=>[v.sku,v.price_cents??7990])),...extra})})}
try{
 const marker=await first("SELECT EXISTS(SELECT 1 FROM public.products WHERE slug='qa-vellor-homologacao-20261125') AS ok");
 assert.equal(marker.ok,true,'QA marker absent; no writes.');
 await q("SET search_path=pg_temp,pg_catalog");
 // Every relation used by the tested functions is temporary. No fallback to public schema.
 await q(`CREATE TEMP TABLE users(id uuid PRIMARY KEY,launch_archived_at timestamptz,suspended_at timestamptz);
 CREATE TEMP TABLE suppliers(id uuid PRIMARY KEY,user_id uuid,status text,launch_archived_at timestamptz,integration_provider text);
 CREATE TEMP TABLE categories(id uuid PRIMARY KEY,name text,slug text,parent_id uuid,active boolean);
 CREATE TEMP TABLE products(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL,slug text UNIQUE NOT NULL,description text,category_id uuid,supplier_id uuid,department text,shipping text,active boolean,hidden boolean,supplier_listing_status text,product_code text NOT NULL DEFAULT ('QA-'||gen_random_uuid()::text),created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),launch_archived_at timestamptz);
 CREATE TEMP TABLE product_variants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,sku text UNIQUE,label text,price_cents int,sizes text[],stock int,stock_mode text,supplier_available boolean,supplier_cost_cents int,primary_image_url text,active boolean,preparation_days int,delivery_days_min int,delivery_days_max int,reported_stock int,supplier_retired_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TEMP TABLE product_images(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,variant_id uuid,url text,alt text,sort_order int DEFAULT 0,created_at timestamptz DEFAULT now());
 CREATE TEMP TABLE supplier_submissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),supplier_id uuid,product_id uuid,name text,description text,category_id uuid,department text,variants jsonb,status text,revision int DEFAULT 1,reviewed_revision int,reviewed_by uuid,reviewed_at timestamptz,admin_note text,updated_at timestamptz DEFAULT now(),integration_provider text,CONSTRAINT supplier_submissions_department_mode_check CHECK(department IS NOT NULL OR integration_provider IS NOT DISTINCT FROM 'youdraw'));
 CREATE TEMP TABLE audit_logs(id bigint GENERATED ALWAYS AS IDENTITY,actor_id uuid,action text,resource_type text,resource_id text,before_data jsonb,after_data jsonb);`);
 for(const name of ['035_product_showcase.sql','036_supplier_api_integrations.sql','037_supplier_api_catalog.sql','038_gemini_adapter_quota.sql']){
  const migration=(await readFile(new URL('../db/'+name,import.meta.url),'utf8')).replaceAll('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE IF NOT EXISTS');
  await q(migration);
 }
 await q('INSERT INTO users(id) VALUES($1)',[actor]);await q("INSERT INTO suppliers(id,user_id,status) VALUES($1,$2,'active')",[provider,actor]);await q("INSERT INTO categories VALUES($1,'Vestuário','vestuario',NULL,true)",[category]);
 await q("INSERT INTO supplier_api_integrations(supplier_id,draft,active_config,draft_version,tested_version,active_version,enabled) VALUES($1,$2,$2,1,1,1,true)",[provider,JSON.stringify(config)]);
 assert.equal((await sync()).created,1);assert.equal((await sub()).status,'pending');assert.equal((await q('SELECT 1 FROM products')).rowCount,0);assert.equal((await sync()).unchanged,1);assert.equal((await q('SELECT 1 FROM supplier_submissions')).rowCount,1);
 const approved=await review('approved',{showcase_photo_url:a.back});const p=approved.productId;let rows=await variants(p);assert.equal(rows.length,1);const id=rows[0].id,sku=rows[0].sku;
 assert.equal(rows[0].external_sku,'EXT-A');assert.equal(rows[0].price_cents,7990);assert.equal(rows[0].reported_stock,10);assert.equal(await cover(p),a.back);assert.equal(rows[0].primary_image_url,a.image);
 source=[{...a,cost:3200,stock:3,back:'https://example.com/back-updated.jpg'},b];
 const changed=await sync();assert.equal(changed.updated,1);assert.equal((await sub()).status,'pending');rows=await variants(p);
 assert.equal(rows.length,1);assert.equal(rows[0].id,id);assert.equal(rows[0].sku,sku);assert.equal(rows[0].price_cents,7990);assert.equal(rows[0].supplier_cost_cents,3200);assert.equal(rows[0].reported_stock,3);assert.equal(await cover(p),source[0].back);
 assert.equal((await sync()).unchanged,1);
 await review('approved');rows=await variants(p);assert.equal(rows.length,2);assert.equal(rows[0].id,id);assert.equal(rows[1].external_sku,'EXT-B');
 const before=await first('SELECT * FROM products WHERE id=$1',[p]);
 await tx(()=>updateApiAdminListing(c,user,{product:{...before,slug:before.slug},variants:rows.map(v=>({id:v.id,price_cents:v.external_variant_id==='A'?8990:v.price_cents})),showcase_photo_url:a.image},before));
 rows=await variants(p);assert.equal(rows[0].price_cents,8990);assert.equal(rows[0].external_sku,'EXT-A');assert.equal(await cover(p),a.image);
 source=[...source,d];await sync();assert.equal((await sub()).status,'pending');await review('rejected');assert.equal((await sub()).status,'approved');await sync();assert.equal((await sub()).status,'approved');assert.equal((await variants(p)).length,2);
 await assert.rejects(syncSupplierApi(async()=>({query:q,release:()=>{}}),provider,{force:true,request:async()=>{throw Error('fixture outage')}}),/fixture outage/);
 assert.equal((await variants(p))[0].price_cents,8990);assert.equal((await variants(p))[0].supplier_available,true);
 source=[b];await sync();rows=await variants(p);assert.equal(rows[0].supplier_available,false);assert.equal(rows[0].price_cents,8990);assert.equal(rows[1].supplier_available,true);
 console.log('[supplier-api.qa] Actual PostgreSQL temporary tables: import, deduplication, approval, SKU identity, cost and stock sync, showcase refresh, new variant approval/rejection, admin retail edit, and outage preservation PASSED');
}finally{c.release(true);await pool.end()}
