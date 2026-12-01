// Archive means an explicit delete action, not the ordinary visibility switch.
export async function archivedYouDrawProduct(c,productId){
 if(!productId)return false;
 const row=(await c.query("SELECT p.active,p.hidden,(SELECT a.action FROM audit_logs a WHERE a.resource_type='product' AND a.resource_id=p.id::text AND a.action IN ('product.archive','product.upsert') ORDER BY a.id DESC LIMIT 1) AS last_action FROM products p WHERE p.id=$1 AND p.launch_archived_at IS NULL FOR UPDATE OF p",[productId])).rows[0];
 return row?.active===false&&row.hidden===true&&row.last_action==='product.archive';
}
export async function reopenYouDrawArchive(c,sub,source,{manual=false,sync}){
 if(sub.status==='rejected'||sub.status==='deleted')return false;
 if(sub.status!=='pending'&&!(manual&&sub.status==='approved'))return false;
 const reopened=sub.status!=='pending';
 // All available provider refs return for explicit review; no product is published here.
 const changed=await sync(c,sub,source);
 if(reopened)await c.query("UPDATE supplier_submissions SET status='pending',revision=revision+1,updated_at=now() WHERE id=$1 AND status<>'pending'",[sub.id]);
 return reopened||changed;
}
