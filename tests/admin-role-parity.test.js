import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const read=p=>readFileSync(p,'utf8');
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);}
test('administrative routes never require just one administrative label',()=>{for(const p of walk('app/api').filter(p=>p.endsWith('.js'))){const s=read(p);assert.doesNotMatch(s,/requireRole\(req,\s*\[\s*['"](?:admin|super_admin)['"]\s*\]/,p);assert.doesNotMatch(s,/\brole\s*===\s*['"]super_admin['"]/,p);}});
test('the two admin labels have the same sidebar and staff, legal and audit access',()=>{const s=read('app/admin/page.jsx');assert.ok(s.includes("adm=['admin','super_admin'].includes(role)"));assert.doesNotMatch(s,/\bsa&&|role==='super_admin'/);assert.match(s,/tab==='audit'&&adm/);assert.match(s,/tab==='settings'&&adm/);assert.match(s,/tab==='team'&&adm/);assert.ok(s.includes("allowed=(v)=>role!=='employee'"));});
test('staff access protects the final active administrator irrespective of label',()=>{const s=read('app/api/admin/[resource]/route.js');assert.ok(s.includes("role IN ('admin','super_admin') AND suspended_at IS NULL AND launch_archived_at IS NULL FOR UPDATE"));assert.ok(s.includes("!['admin','super_admin'].includes(role)||x.suspended"));assert.ok(s.includes("SELECT count(*)::int AS n FROM users WHERE role IN ('admin','super_admin')"));assert.match(s,/rr.rows\[0\].n>1/);assert.match(s,/x.id!==u.id/);assert.match(s,/pg_advisory_xact_lock/);assert.match(s,/DELETE FROM sessions WHERE user_id/);});
test('existing financial checks remain independent from role label',()=>{const s=read('app/api/admin/infinitepay/route.js');assert.equal(s.match(/requireRole\(req,\['admin','super_admin'\]\)/g)?.length,2);assert.match(s,/reconcileInfinitepayBatch/);assert.match(s,/group.payment_status==='approved'/);assert.match(s,/payment.rowCount/);assert.match(s,/recipient.updated_at/);});
test('bootstrap cannot bypass an existing administrator',()=>{assert.ok(read('scripts/bootstrap-admin.mjs').includes("WHERE role IN ('admin','super_admin')"));});
