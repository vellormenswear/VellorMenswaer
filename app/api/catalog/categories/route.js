import {sql} from '@/lib/db';import {fail} from '@/lib/http';
import {NextResponse,after} from 'next/server';
import {readCatalogReplica,saveCatalogReplica} from '@/lib/catalog-replica.mjs';
export const dynamic='force-dynamic';
export async function GET(){try{
 const {rows:[row]}=await sql(`SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='categories' AND column_name='parent_id') AS ready,
 COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.sort_order,q.name) FROM (
 SELECT c.id,c.name,c.slug,c.sort_order,to_jsonb(c)->>'parent_id' AS parent_id,to_jsonb(c)->>'image_url' AS image_url,p.slug AS parent_slug
 FROM categories c LEFT JOIN categories p ON p.id=(to_jsonb(c)->>'parent_id')::uuid WHERE c.active AND (p.id IS NULL OR p.active)
 ) q),'[]'::jsonb) AS categories`);
 const data={hierarchy_ready:row.ready,categories:row.categories};
 if(Array.isArray(data.categories)&&data.categories.length)after(()=>saveCatalogReplica('https://vellor.local/api/catalog/categories',data));
 return NextResponse.json(data,{headers:{'Cache-Control':'public, s-maxage=600, stale-while-revalidate=86400','X-Vellor-Catalog-Source':'canonical'}});
}catch(e){
 const fallback=await readCatalogReplica('https://vellor.local/api/catalog/categories');
 if(fallback)return NextResponse.json(fallback,{headers:{'Cache-Control':'public, s-maxage=600, stale-while-revalidate=86400','X-Vellor-Catalog-Source':'replica'}});
 return fail(e);
}}
