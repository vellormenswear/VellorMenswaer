import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {syncYouDrawCatalog} from '../lib/youdraw-catalog-sync.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='youdraw-catalogo-20261129')process.exit(0);
const url=process.env.QA_COMPACT_DATABASE_URL;
if(!url)throw Error('Dedicated QA DB not configured');
const pool=new pg.Pool({connectionString:normalizePgConnectionString(url),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
const db=await pool.connect();
try{
 const marker=await db.query("SELECT 1 FROM products WHERE slug='qa-vellor-homologacao-20261125'");
 assert.equal(marker.rowCount,1,'QA marker absent; no writes');
 // All writes occur in temporary tables isolated to this single connection. No application records are touched.
 await db.query("CREATE TEMP TABLE suppliers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE NOT NULL,document_number text NOT NULL,business_name text NOT NULL,default_stock_mode text NOT NULL)");
 await db.query("CREATE TEMP TABLE supplier_submissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),supplier_id uuid NOT NULL REFERENCES suppliers(id),product_id uuid,name text NOT NULL,description text NOT NULL,category_id uuid,department text NOT NULL,status text NOT NULL,variants jsonb NOT NULL,revision int NOT NULL DEFAULT 1,updated_at timestamptz DEFAULT now())");
 // Apply actual migration against temp tables only, replacing new table creation with temp table creation.
 const migration=(await readFile(new URL('../db/029_youdraw_catalog.sql',import.meta.url),'utf8')).replaceAll('CREATE TABLE IF NOT EXISTS youdraw_catalog_','CREATE TEMP TABLE IF NOT EXISTS youdraw_catalog_');
 await db.query(migration);
 await db.query('ALTER TABLE youdraw_catalog_sync ADD COLUMN claim_token uuid,ADD COLUMN claim_until timestamptz');
 await db.query('CREATE TEMP TABLE product_variants(id uuid PRIMARY KEY,supplier_available boolean NOT NULL DEFAULT false,updated_at timestamptz DEFAULT now());CREATE TEMP TABLE youdraw_variant_refs(variant_id uuid,external_product_id text)');
 const connect=async()=>({query:(...a)=>db.query(...a),release:()=>{}});
 const raw={id:'p-Original',name:'QA camiseta',description:'Teste',external_reference:'ref-original',status:'Ativo',images:[],variants:[{id:'v-Case',sku:'yd-MIXED',color:{name:'Preto'},size:'M',production_cost:{amount_cents:3063,currency:'BRL'},images:['https://example.com/front.jpg','https://example.com/back.jpg']}]};
 const detail={...raw};let other=false;
 const client={account:async()=>({data:{environment:'live',livemode:true}}),products:async()=>({data:[{id:raw.id},...(other?[{id:'p-second'}]:[])],meta:{current_page:1,last_page:1}}),product:async id=>({data:id===raw.id?detail:{...raw,id:'p-second',name:'QA outro',variants:[]}})};
 const run=()=>syncYouDrawCatalog(connect,{client,force:true});
 assert.deepEqual(await run(),{found:1,created:1,updated:0,unchanged:0,failed:0});
 assert.equal((await db.query('SELECT count(*)::int AS n FROM pg_temp.suppliers WHERE user_id IS NULL AND document_number IS NULL')).rows[0].n,1);
 assert.deepEqual(await run(),{found:1,created:0,updated:0,unchanged:1,failed:0});
 detail.variants=[{...raw.variants[0],production_cost:{amount_cents:3500,currency:'BRL'}}];other=true;
 assert.deepEqual(await run(),{found:2,created:1,updated:1,unchanged:0,failed:0});
 const rows=(await db.query("SELECT s.*,c.external_product_id,c.source_payload FROM pg_temp.supplier_submissions s JOIN pg_temp.youdraw_catalog_products c ON c.submission_id=s.id ORDER BY c.external_product_id")).rows;
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.status==='pending'));assert.equal(rows[0].variants[0].sku,'yd-MIXED');assert.deepEqual(rows[0].variants[0].provider_images,raw.variants[0].images);assert.equal(rows[0].variants[0].cost_cents,3500);assert.equal(rows[0].revision,2);assert.equal(rows[1].variants.length,0);
 await db.query("UPDATE pg_temp.supplier_submissions SET status='rejected' WHERE id=$1",[rows[0].id]);
 detail.name='Changed';await run();
 const after=(await db.query("SELECT status,name,revision FROM pg_temp.supplier_submissions WHERE id=$1",[rows[0].id])).rows[0];assert.equal(after.status,'rejected');assert.equal(after.name,'QA camiseta');assert.equal(after.revision,2);
 console.log('[youdraw.catalog.qa] PostgreSQL: supplier without user, pending inserts, exact SKU, revision, cost update, second product, rejection preserved, zero duplicates OK');
}finally{db.release(true);await pool.end();}
