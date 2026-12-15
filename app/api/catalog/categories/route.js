import {sql} from '@/lib/db';import {ok,fail} from '@/lib/http';
export const dynamic='force-dynamic';
export async function GET(){try{
 const {rows:[row]}=await sql(`SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='categories' AND column_name='parent_id') AS ready,
 COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.sort_order,q.name) FROM (
 SELECT c.id,c.name,c.slug,c.sort_order,to_jsonb(c)->>'parent_id' AS parent_id,to_jsonb(c)->>'image_url' AS image_url,p.slug AS parent_slug
 FROM categories c LEFT JOIN categories p ON p.id=(to_jsonb(c)->>'parent_id')::uuid WHERE c.active AND (p.id IS NULL OR p.active)
 ) q),'[]'::jsonb) AS categories`);
 return ok({hierarchy_ready:row.ready,categories:row.categories});
}catch(e){return fail(e)}}
