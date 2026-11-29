import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../components/PendingProducts.jsx',import.meta.url),'utf8');
const route=readFileSync(new URL('../app/api/admin/youdraw/sync/route.js',import.meta.url),'utf8');
test('manual import triggers fresh authorized provider check',()=>{assert.ok(ui.includes('IMPORTAR DA YOUDRAW'));assert.ok(ui.includes("call('POST','admin/youdraw/sync',{manual:true})"));assert.ok(ui.includes("onClick={importYouDraw}"));assert.ok(route.includes('force:input.manual===true'));assert.ok(route.includes("requireRole(req,['admin','super_admin'])"));});
test('manual and automatic synchronization share lock and preserve polling',()=>{assert.ok(ui.includes("if(syncLock.current){setMsg"));assert.ok(ui.includes('if(syncLock.current||document.visibilityState'));assert.ok(ui.includes('setInterval(sync,60000)'));assert.ok(ui.includes('clearInterval(timer)'));});
