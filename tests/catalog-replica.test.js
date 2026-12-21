import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogReplicaKey} from '../lib/catalog-replica.mjs';

test('public catalog key ignores hostname and irrelevant tracking query strings',()=>{
 const a=catalogReplicaKey('https://www.vellorwear.com.br/api/catalog?limit=240&format=compact&view=listing');
 const b=catalogReplicaKey('https://preview.vercel.app/api/catalog?view=listing&format=compact&limit=240&utm_source=test');
 assert.equal(a,b);
});
test('catalog cache isolates distinct slugs and pages',()=>{
 const a=catalogReplicaKey('https://vellor.local/api/catalog?slug=produto-a');
 const b=catalogReplicaKey('https://vellor.local/api/catalog?slug=produto-b');
 const c=catalogReplicaKey('https://vellor.local/api/catalog?slug=produto-a&cursor=2026-12-01');
 assert.notEqual(a,b);
 assert.notEqual(a,c);
});
test('categories cache is independent of product listing',()=>{
 assert.notEqual(catalogReplicaKey('https://vellor.local/api/catalog/categories'),catalogReplicaKey('https://vellor.local/api/catalog'));
});
test('do not cache private or unrelated endpoints',()=>{
 assert.throws(()=>catalogReplicaKey('https://vellor.local/api/auth/me'),/public catalog/);
 assert.throws(()=>catalogReplicaKey('https://vellor.local/api/admin/products'),/public catalog/);
});
