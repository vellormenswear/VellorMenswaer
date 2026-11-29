import assert from 'node:assert/strict';
import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {saveShowcasePhoto,SHOWCASE_IMAGE,SHOWCASE_KIND} from '../lib/showcase-photo.mjs';
if(process.env.VERCEL_ENV!=='preview'||!process.env.VERCEL_GIT_COMMIT_REF?.startsWith('vellor-validacao-'))process.exit(0);
const url=process.env.QA_COMPACT_DATABASE_URL;
if(!url){console.log('[showcase.qa] Dedicated QA database not configured on this branch; database test must be executed separately in isolated QA.');process.exit(0);}
const pool=new pg.Pool({connectionString:normalizePgConnectionString(url),ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:8000});
const db=await pool.connect();
const ensure=(v,m)=>{if(!v)throw Error(m)};
try{
 const marker=await db.query("SELECT 1 FROM products WHERE slug='qa-vellor-homologacao-20261125'");
 assert.equal(marker.rowCount,1,'QA marker absent; no writes');
 await db.query('CREATE TEMP TABLE products(id uuid PRIMARY KEY); CREATE TEMP TABLE product_variants(id uuid PRIMARY KEY,product_id uuid,primary_image_url text,supplier_retired_at timestamptz); CREATE TEMP TABLE product_images(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,variant_id uuid,url text,alt text,sort_order int DEFAULT 0,created_at timestamptz DEFAULT now())');
 await db.query(await readFile(new URL('../db/035_product_showcase.sql',import.meta.url),'utf8'));
 const p=randomUUID(),v=randomUUID(),p2=randomUUID(),v2=randomUUID(),front='https://example.com/front.jpg',back='https://example.com/back.jpg',next='https://example.com/new-back.jpg';
 await db.query('INSERT INTO pg_temp.products(id) VALUES($1),($2)',[p,p2]);
 await db.query('INSERT INTO pg_temp.product_variants(id,product_id,primary_image_url) VALUES($1,$2,$3),($4,$5,$6)',[v,p,front,v2,p2,'https://example.com/other.jpg']);
 await db.query("INSERT INTO pg_temp.product_images(product_id,variant_id,url,alt,sort_order) VALUES($1,$2,$3,'VELLOR:VERSO',1)",[p,v,back]);
 const image=async()=> (await db.query(`SELECT ${SHOWCASE_IMAGE} AS url,${SHOWCASE_KIND} AS kind,v.primary_image_url FROM pg_temp.products p JOIN pg_temp.product_variants v ON p.id=v.product_id WHERE p.id=$1`,[p])).rows[0];
 assert.equal((await image()).url,null);
 await assert.rejects(saveShowcasePhoto(db,p,'https://example.com/other.jpg',ensure),/não pertence/);
 await saveShowcasePhoto(db,p,back,ensure);assert.deepEqual(await image(),{url:back,kind:'back',primary_image_url:front});
 await db.query("UPDATE pg_temp.product_images SET url=$1 WHERE product_id=$2 AND variant_id=$3",[next,p,v]);
 assert.deepEqual(await image(),{url:next,kind:'back',primary_image_url:front});
 await db.query("DELETE FROM pg_temp.product_images WHERE product_id=$1 AND variant_id=$2",[p,v]);assert.equal((await image()).url,null);
 await saveShowcasePhoto(db,p,front,ensure);assert.equal((await image()).url,front);
 await saveShowcasePhoto(db,p,null,ensure);assert.equal((await image()).url,null);
 console.log('[showcase.qa] PostgreSQL isolated: real migration, ownership validation, back-photo refresh, removal fallback, front selection, reset and original image preserved OK');
}finally{db.release(true);await pool.end();}
