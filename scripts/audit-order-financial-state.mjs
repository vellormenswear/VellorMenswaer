// Read-only financial audit. Never prints connection strings, customer data or receipt references.
import pg from 'pg';
import {normalizePgConnectionString} from '../lib/postgres-ssl.mjs';
import {ADMIN_ORDER_STATE_JOINS,ADMIN_ORDER_NOTICE_JOIN} from '../lib/admin-order-filters.mjs';
const previewOnly=process.argv.includes('--preview');
if(previewOnly&&(process.env.VERCEL_ENV!=='preview'||!process.env.VERCEL_GIT_COMMIT_REF?.startsWith('vellor-fix-order-state-')))process.exit(0);
if(!process.env.DATABASE_URL){console.log('[order-financial-audit] skipped: database not configured');process.exit(0)}
const pool=new pg.Pool({connectionString:normalizePgConnectionString(process.env.DATABASE_URL),max:1,connectionTimeoutMillis:8000,ssl:{rejectUnauthorized:true}});
let client;
try{
 client=await pool.connect();
 await client.query('BEGIN READ ONLY');
 await client.query("SET LOCAL statement_timeout='10s'");
 const joins=ADMIN_ORDER_STATE_JOINS+ADMIN_ORDER_NOTICE_JOIN;
 const totals=(await client.query(`SELECT financial.financial_state,COUNT(*)::int AS count FROM orders o ${joins} GROUP BY financial.financial_state ORDER BY financial.financial_state`)).rows;
 const inconsistent=(await client.query(`SELECT COUNT(*)::int AS requires_review,COUNT(*) FILTER(WHERE o.payment_status='refunded' AND (refund_flags.group_refund_pending OR refund_flags.group_refund_failed OR NOT refund_flags.payment_refund_recorded))::int AS refunded_with_conflicting_evidence FROM orders o ${joins} WHERE financial.financial_state='refund_review' OR (o.payment_status='refunded' AND (refund_flags.group_refund_pending OR refund_flags.group_refund_failed OR NOT refund_flags.payment_refund_recorded))`)).rows[0];
 const order6=(await client.query(`SELECT o.order_number,o.status,o.payment_status,financial.financial_state,refund_notices.refund_notice_pending FROM orders o ${joins} WHERE o.order_number=$1`,[6])).rows[0]||null;
 await client.query('ROLLBACK');
 console.log('[order-financial-audit] '+JSON.stringify({environment:process.env.VERCEL_ENV||'local',states:totals,conflicts:inconsistent,order6}));
}catch(e){
 if(client)try{await client.query('ROLLBACK')}catch{}
 console.error('[order-financial-audit] failed: '+(e?.code||'DATABASE_UNAVAILABLE'));
 process.exitCode=1;
}finally{client?.release();await pool.end()}
