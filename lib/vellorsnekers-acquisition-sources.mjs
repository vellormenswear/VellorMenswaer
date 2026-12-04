import {SNECKERS_SUPPLIER_ID} from './superfrete-config.mjs';
import {supplierUrl} from './supplier-public-fetch.mjs';
// Private source history: no new fields in public product/order records.
const prefix='vellorsnekers_source:';
export const ownsAcquisitionSource=supplierId=>supplierId===SNECKERS_SUPPLIER_ID;
export function acquisitionSourceKey(sku){return prefix+String(sku).trim().toUpperCase();}
export function normalizeAcquisitionSource(raw){
 if(raw===undefined)return undefined;
 if(typeof raw!=='string')throw new TypeError('Informe o link HTTPS do produto original.');
 return raw.trim()?supplierUrl(raw.trim()).href:null;
}
export async function recordAcquisitionSource(c,supplierId,sku,raw,actor){
 if(!ownsAcquisitionSource(supplierId)||raw===undefined)return false;
 const url=normalizeAcquisitionSource(raw),key=acquisitionSourceKey(sku);
 const result=await c.query(`INSERT INTO store_settings(key,value,sensitive,updated_by)
 VALUES($1,jsonb_build_array(jsonb_build_object('url',$2::text,'at',clock_timestamp(),'actor',$3::text)),true,$3::uuid)
 ON CONFLICT(key) DO UPDATE SET value=store_settings.value||EXCLUDED.value,sensitive=true,updated_at=now(),updated_by=$3::uuid
 WHERE store_settings.sensitive=true AND (store_settings.value->-1->>'url') IS DISTINCT FROM $2::text
 RETURNING key`,[key,url,actor]);
 return result.rowCount>0;
}
export async function currentAcquisitionSources(query,supplierId,skus){
 if(!ownsAcquisitionSource(supplierId)||!skus.length)return new Map();
 const keys=[...new Set(skus.map(acquisitionSourceKey))];
 const {rows}=await query("SELECT key,value->-1->>'url' AS source_url FROM store_settings WHERE sensitive=true AND key=ANY($1::text[])",[keys]);
 return new Map(rows.filter(r=>r.source_url).map(r=>[r.key.slice(prefix.length),r.source_url]));
}
// Read the most recent link at payment time, not a later edited link.
// Always restrict by the actual order-group owner and approved payment.
export async function orderAcquisitionSources(query,{orderId=null,groupIds=[]}={}){
 if(!orderId&&!groupIds.length)return [];
 const {rows}=await query(`SELECT si.id AS supplier_item_id,si.order_item_id,source.url AS source_url
 FROM supplier_order_items si
 JOIN supplier_order_groups g ON g.id=si.group_id
 JOIN orders o ON o.id=g.order_id
 JOIN store_settings ss ON ss.key=$1||upper(btrim(si.sku_snapshot)) AND ss.sensitive=true
 JOIN LATERAL (
  SELECT entry->>'url' AS url
  FROM jsonb_array_elements(ss.value) WITH ORDINALITY AS h(entry,idx)
  WHERE (entry->>'at')::timestamptz<=o.paid_at
  ORDER BY (entry->>'at')::timestamptz DESC,idx DESC LIMIT 1
 ) source ON source.url IS NOT NULL
 WHERE g.supplier_id=$2 AND o.payment_status='approved' AND g.payment_status='approved'
 AND ($3::uuid IS NULL OR o.id=$3)
 AND (cardinality($4::uuid[])=0 OR g.id=ANY($4::uuid[]))`,[prefix,SNECKERS_SUPPLIER_ID,orderId,groupIds]);
 return rows;
}
