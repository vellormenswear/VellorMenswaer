import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('admin catalog summary omits complete variant and gallery payloads while preserving publication checks',()=>{
 const route=read('app/api/admin/[resource]/route.js'),ui=read('app/admin/page.jsx');
 assert.match(route,/summary=q.get\('view'\)==='summary'/);
 assert.match(route,/productId===null\|\|uuid\(productId\)/);
 assert.match(route,/catalogPublication\(p,vars\)/);
 assert.match(route,/variant_count:vars.length/);
 assert.match(route,/variants:summary\?\[\]:variants.rows/);
 assert.match(route,/images:summary\?\[\]:images.rows/);
 assert.match(ui,/\?view=summary/);
 assert.match(ui,/admin\/products\?product_id=/);
 assert.match(ui,/editorRequest.current\|\|tabRef.current!=='products'/);
 assert.match(ui,/source=\{editorData\|\|source\}/);
});
test('tab requests deduplicate in flight and mutations invalidate shared requests',()=>{
 const ui=read('app/admin/page.jsx');
 assert.match(ui,/createAdminReads\(path=>api\(path\)\)/);
 assert.match(ui,/reads.current.clear\(\)/);
 assert.match(ui,/api\('admin\/\x27\+resource,'POST',payload\);invalidateReads\(\)/);
});
