import pg from 'pg';
import {notFound} from 'next/navigation';
import {normalizePgConnectionString} from '@/lib/postgres-ssl.mjs';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const metadata={
 title:'Catálogo recuperado | Prévia VellorWear',
 robots:{index:false,follow:false},
};

async function recoveredItems(){
 const url=process.env.COMERCIAL_DATABASE_URL;
 if(!url)throw new Error('COMERCIAL_DATABASE_URL não configurada');
 const connectionString=normalizePgConnectionString(url);
 const pool=new pg.Pool({connectionString,max:2,connectionTimeoutMillis:4000,
  ssl:connectionString.includes('localhost')?false:{rejectUnauthorized:true}});
 try{
  const [supplier,drive]=await Promise.all([
   pool.query("SELECT supplier_product_id AS id, supplier_detail->>'name' AS name, supplier_detail->>'base_product' AS kind, supplier_detail->'images'->>0 AS image_url, jsonb_array_length(supplier_detail->'variants') AS variants FROM public.catalog_recovery_staging WHERE supplier_detail IS NOT NULL AND supplier_detail->'media'->>'status'='ready' ORDER BY supplier_detail->>'name'"),
   pool.query("SELECT source_id AS id, source_title AS name, category AS kind, source_payload->>'brand' AS brand FROM public.catalog_drive_recovery_staging WHERE approval_status='pending_validation' ORDER BY category,source_title")
  ]);
  return {supplier:supplier.rows,drive:drive.rows};
 }finally{await pool.end();}
}
function ItemCard({name,image,description}){
 return <article style={{border:'1px solid #303030',borderRadius:10,overflow:'hidden',background:'#151515'}}>
  {image?<img src={image} alt={name} loading="lazy" decoding="async" style={{width:'100%',aspectRatio:'1 / 1',objectFit:'contain',background:'#f3f3f3'}}/>:
    <div aria-label="Imagem pendente" style={{width:'100%',aspectRatio:'1 / 1',display:'grid',placeItems:'center',color:'#b5b5b5',background:'#252525'}}>Imagem pendente</div>}
  <div style={{padding:12}}>
   <p style={{fontSize:14,fontWeight:600,margin:'0 0 6px'}}>{name}</p>
   <p style={{fontSize:12,color:'#bdbdbd',margin:0}}>{description}</p>
  </div>
 </article>;
}
export default async function RecoveredCatalogPage(){
 // Source records are not a sale catalog; never expose this page in Production.
 if(process.env.VERCEL_ENV!=='preview')notFound();
 let data,error=null;
 try{data=await recoveredItems();}catch(e){error='Não foi possível ler o catálogo de recuperação.';console.error('[vellor.catalog-recovery]',e?.message);}
 return <main style={{background:'#090909',color:'#f5f5f5',minHeight:'100vh',padding:'32px max(18px,calc((100vw - 1240px)/2))',fontFamily:'Arial,sans-serif'}}>
  <header style={{marginBottom:28}}>
   <p style={{fontSize:12,textTransform:'uppercase',letterSpacing:2,color:'#aaa'}}>VellorWear · homologação</p>
   <h1 style={{fontSize:28,margin:'4px 0 12px'}}>Catálogo recuperado</h1>
   <p style={{color:'#c4c4c4',maxWidth:750}}>Prévia dos registros encontrados no YouDraw e no Drive. Preços, frete e disponibilidade comercial ainda exigem validação; esta página não permite compras.</p>
  </header>
  {error?<p role="alert">{error}</p>:<>
   <h2 style={{fontSize:20}}>YouDraw — {data.supplier.length} modelos</h2>
   <p style={{color:'#bdbdbd'}}>Imagens originais recuperadas e quantidade de variações cadastradas no fornecedor.</p>
   <section aria-label="Produtos recuperados do YouDraw" style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:14,margin:'20px 0 40px'}}>
    {data.supplier.map(p=><ItemCard key={p.id} name={p.name} image={p.image_url} description={p.variants+' variações · preço em validação'}/>)}
   </section>
   <h2 style={{fontSize:20}}>Outros produtos no Drive — {data.drive.length} registros</h2>
   <p style={{color:'#bdbdbd'}}>Imagens e condições comerciais pendentes não são inventadas ou substituídas por referências de fornecedores.</p>
   <section aria-label="Produtos encontrados no Drive" style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:14,margin:'20px 0 40px'}}>
    {data.drive.map(p=><ItemCard key={p.id} name={p.brand&&p.kind!=='feminino'?p.brand+' — '+p.name:p.name} description={p.kind==='tenis'?'Tênis · em validação':p.kind==='relogio'?'Relógio · em validação':'Moda feminina · em validação'}/>)}
   </section>
  </>}
 </main>;
}
