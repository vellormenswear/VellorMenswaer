// Real Chromium geometry and interaction checks on compiled application. All API requests use synthetic fixtures.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {packCatalog} from '../lib/catalog-wire.mjs';
import assert from 'node:assert/strict';
const req=createRequire(join(process.argv[2],'qa.cjs'));
const {chromium}=req('playwright-core');
// The Vercel build uses AL2023; explicitly select the bundled compatible libraries.
process.env.AWS_EXECUTION_ENV='AWS_Lambda_nodejs20.x';
const binary=req('@sparticuz/chromium');
const origin='http://127.0.0.1:4173';
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','4173'],{stdio:['ignore','inherit','inherit'],env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'}});
const png=await sharp({create:{width:200,height:300,channels:4,background:{r:213,g:19,b:57,alpha:1}}}).png().toBuffer();
const fontDir=join(process.argv[2],'node_modules','@fontsource');
const draftFaces=[...[[600,'normal'],[700,'normal'],[800,'normal'],[900,'normal'],[700,'italic'],[900,'italic']].map(([weight,style])=>({family:'Montserrat',weight,style,path:'montserrat/files/montserrat-latin-'+weight+'-'+style+'.woff2'})),{family:'Road Rage',weight:400,style:'normal',path:'road-rage/files/road-rage-latin-400-normal.woff2'}];
const fontFiles=await Promise.all(draftFaces.map(async f=>({...f,bytes:await readFile(join(fontDir,f.path))})));const fontCss=fontFiles.map((f,i)=>'@font-face{font-family:"'+f.family+'";font-style:'+f.style+';font-weight:'+f.weight+';src:url("https://fonts.gstatic.com/vellor-qa/'+i+'.woff2") format("woff2");}').join('');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const uid='11111111-1111-4111-8111-111111111111',pid='22222222-2222-4222-8222-222222222222',sid='33333333-3333-4333-8333-333333333333',cid='44444444-4444-4444-8444-444444444444';
const long='Camiseta oversized premium com estampa exclusiva frente e costas VellorWear — edição de teste responsivo';
const desc='Descrição longa para simular conteúdo real. '+('Modelagem confortável, acabamento cuidadoso, algodão e estampa nas costas. ').repeat(7);
const photo='/product-images/sem-foto.svg';
const cats=[{id:cid,name:'Vestuário',slug:'vestuario',parent_slug:null},{id:'leaf',name:'Camisetas',slug:'camisetas',parent_slug:'vestuario',parent_id:cid},{id:'r',name:'Relógios',slug:'relogios',parent_slug:null}];
const products=Array.from({length:84},(_,i)=>({sku:'QA-'+i,name:long+' '+i,slug:'qa-produto-'+i,category:i%3===0?'Relógios':'Camisetas',category_slug:i%3===0?'relogios':'camisetas',parent_slug:i%3===0?null:'vestuario',department:i%2?'feminino':'masculino',variant:'Preto',description:desc,price_brl:79.9,regular_price_brl:99.9,promotion_discount_cents:2000,pix_price_brl:69.9,base_price_brl:99.9,image_url:photo,back_image_url:'/logo-vellor-wear.svg',showcase_image_url:i%3===0?null:'/logo-vellor-wear.svg',showcase_kind:'back',sizes:i%3===0?['ÚNICO']:['P','M','G','GG'],delivery_days:[3,8]}));
const product={id:pid,name:long,slug:'qa-produto-0',description:desc,department:'masculino',active:true,hidden:false,category_id:cid,supplier_id:sid,supplier_listing_status:'approved',shipping:'nacional',product_code:'CAM-000001'};
const v={id:uid,variant_id:uid,product_id:pid,sku:'QA-0',label:'Preto',sizes:['P','M','G'],active:true,stock_mode:'availability',supplier_available:true,stock:null,supplier_cost_cents:3000,cost_cents:3000,price_cents:7990,primary_image_url:photo,image_url:photo,back_image_url:'/logo-vellor-wear.svg',preparation_days:2,delivery_days_min:3,delivery_days_max:6,name:long};
const supplier={id:sid,business_name:'Fornecedor de homologação com nome extenso',user_id:uid,status:'active',address_text:'Endereço de teste',integration_provider:null};
const address={id:uid,label:'Residência com complemento extenso',recipient:'Cliente Teste',street:'Rua de homologação',number:'123',neighborhood:'Bairro teste',city:'Rio de Janeiro',state:'RJ',cep:'21900000',is_default:true};
const config={documentation_url:'https://example.com/openapi.json',base_url:'https://api.example.com',catalog_path:'/products',auth:'api_key',auth_header:'X-API-Key',items_path:'data',cost_unit:'cents',pagination:'page',page_param:'page',next_path:'next',first_page:1,request_interval_ms:0,webhook:true,signature_header:'X-Signature',event_path:'type',catalog_events:['catalog.updated'],fields:{product_id:'id',name:'name',variants:'variants',variant_id:'id',sku:'sku',label:'color',size:'size',cost:'cost',stock:'stock',image_url:'image'}};
const order={id:pid,order_number:'QA-1',customer_name:'Cliente de homologação com nome longo',full_name:'Cliente Teste',created_at:'2026-01-01T00:00:00Z',status:'paid',payment_status:'approved',total_cents:7990};
const widths=[320,390,768,1024,1440,1920],results=[],issues=[],crashes=[],stress=[];
const order2={...order,id:'55555555-5555-4555-8555-555555555555',order_number:'QA-2',status:'cancel_requested'};
const pending=[{id:pid,supplier_id:sid,name:long,description:desc,business_name:supplier.business_name,status:'pending',revision:1,department:'masculino',category_id:cid,integration_provider:'api',variants:[v]},{id:order2.id,supplier_id:sid,name:'Segundo produto — '+long,description:desc,business_name:supplier.business_name,status:'pending',revision:1,department:'feminino',category_id:cid,integration_provider:'api',variants:[{...v,sku:'QA-SECOND'}]}];
let browser;
function fixture(path,url,role,state){
 const user={id:uid,name:'Administrador de homologação',email:'qa@example.com',role:role==='affiliate'?'customer':role,affiliate_approved:role==='affiliate',permissions:[]};
 if(path==='auth/me')return {user:role==='guest'?null:user};
 if(path==='affiliates/contract')return {version:'qa',text:'Contrato de afiliação QA',hash:'qa-contract',complete:false};
 if(path==='affiliates/admin')return {affiliates:[{user_id:uid,full_name:'Afiliado QA',email:'qa@example.invalid',desired_code:'QA-CUPOM',pix_key:'qa@example.invalid',status:'pending'}],sales:[]};
 if(path==='affiliates/mine')return {affiliate:{desired_code:'QA-CUPOM',pix_key:'qa@example.invalid',status:'approved'},sales:[]};
 if(path==='catalog/categories')return {hierarchy_ready:true,categories:cats};
 if(path==='catalog'){const next=url.searchParams.has('cursor'),page=next?products.slice(48):products.slice(0,48),cursor=next?null:'qa-next';return url.searchParams.get('format')==='compact'?packCatalog(page,cursor):{products:page,next_cursor:cursor};}
 if(path==='store/campaign')return {campaign:null};
 if(path==='store/status')return {orders_open:true};
 if(path==='account/addresses')return {addresses:[address]};
 if(path==='account/orders')return {orders:[],notifications:[]};
 if(path==='checkout/quote')return {quote:{items:[{name:long,variant:'Preto',size:'M',qty:1,sku:'QA-0',line_cents:7990}],subtotal_cents:7990,total_cents:7990,pix_total_cents:6990,discount_cents:0,shipping_cents:0,recipient_cpf_saved:true,delivery_days:8,requires_shipping_quote:false}};
 if(path==='admin/marketplace-status')return {ready:true,missing_migrations:[],missing_tables:[]};
 if(path==='admin/dashboard')return {totals:{revenue:1234567,discounts:1000,pending:1},status:[{status:'paid',count:20}],recent:[order]};
 if(path==='admin/shipping-deadlines')return {totals:{late:1,urgent:2,on_track:3},orders:[]};
 if(path==='admin/orders')return {orders:[order,order2],total:2,page_size:50};
 if(path==='admin/order')return {order:{...(url.searchParams.get('id')===order2.id?order2:order),recipient_snapshot:address,subtotal_cents:7990},refund_info:url.searchParams.get('id')===order2.id?{payment_method:'pix',total_cents:7990,transaction_nsu:'QA-PIX',group_count:1,canceled_count:0}:null,items:[{id:uid,product_name_snapshot:long,variant_snapshot:'Preto',size_snapshot:'M',quantity:1,line_total_cents:7990,sku_snapshot:'QA-0'}],payments:[],payouts:[],supplier_groups:[],history:[]};
 if(path==='admin/campaigns')return {campaigns:[],reminders:[],products:[{id:pid,name:long,skus:['QA-0'],department:'masculino'}],quantity_discount:{enabled:false,min_qty:2,bps:0,scope:'store',product_ids:[]}};
 if(path==='admin/support')return {ready:true,threads:[]};
 if(path==='admin/marketing')return {products:[{id:pid,name:long,description:desc,category:'Vestuário',department:'masculino',variants:[{id:uid,sku:'QA-0',label:'Preto',sizes:['M'],price_cents:6000,regular_price_cents:8000,promotion_discount_cents:2000,photos:[{url:'/product-images/qa-original.png',kinds:['front']},{url:'/product-images/qa-back.png',kinds:['back']}]}]}],campaign:{id:'qa-natal',theme:'natal',name:'Natal'}};
 if(path==='admin/products')return {products:[product],variants:[v],images:[{product_id:pid,variant_id:uid,url:v.back_image_url,alt:'VELLOR:VERSO'}],categories:cats,suppliers:[supplier]};
 if(path==='admin/categories')return {categories:cats};
 if(path==='suppliers/admin-list')return {suppliers:[supplier],categories:cats,invites:[],queue:state.queue,unlinked_variants:[]};
 if(path==='suppliers/admin-legacy')return {variants:[],unlinked_variants:[],products:[]};
 if(path==='suppliers/admin-price-requests')return {requests:[]};
 if(path==='admin/supplier-integrations')return {integrations:[{supplier_id:sid,draft:config,draft_version:1,tested_version:1,active_version:1,enabled:true,variables:[{name:'VELLOR_SUPPLIER_33333333333343338333333333333333_API_KEY',configured:true},{name:'VELLOR_SUPPLIER_33333333333343338333333333333333_WEBHOOK_SECRET',configured:false}]}],gemini:{configured:false,variables:['VELLOR_GEMINI_FREE_API_KEY','VELLOR_GEMINI_FREE_CONFIRMED','VELLOR_GEMINI_FREE_RPM','VELLOR_GEMINI_FREE_RPD','VELLOR_GEMINI_FREE_TPM']}};
 if(path==='admin/supplier-integrations/sync')return {created:0,updated:0,unchanged:1,failed:0,providers:[]};
 if(path==='suppliers/dashboard')return {revision:'qa1',user,supplier,products:[v],categories:cats,listings:[],orders:[],notifications:[],pix_account:null};
 return {items:[],requests:[],notifications:[],campaigns:[],reminders:[],threads:[],messages:[],settings:[],products:[],orders:[],categories:cats};
}
async function inspect(page,screen,width){
 await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(100);
 const data=await page.evaluate(()=>{
  const doc=document.documentElement,issues=[],measure=[];
  const visible=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&!el.closest('[hidden]')};
  const rect=el=>el.getBoundingClientRect(),label=el=>(el.getAttribute('aria-label')||el.innerText||el.textContent||el.className||el.tagName).trim().replace(/\s+/g,' ').slice(0,90);
  const scrolling=el=>{for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)&&p.scrollWidth>p.clientWidth+2)return true;}return false;};
  if(doc.scrollWidth>innerWidth+2)issues.push('document overflow: '+doc.scrollWidth+' > '+innerWidth);
  const controls=[...document.querySelectorAll('main button,main input:not([type=hidden]),main textarea,main select,main h1,main h2,main h3,main label,main p,main .card-action,.cart-page button,.cart-page p,#detail button,#detail label,#detail h2,#detail p')].filter(visible);
  for(const el of controls){const r=rect(el),s=getComputedStyle(el);if(!scrolling(el)&&(r.left<-2||r.right>innerWidth+2))issues.push('outside viewport: '+label(el));
   if(el.matches('button, a.card-action')&&el.scrollWidth>el.clientWidth+2&&s.overflowX!=='hidden'&&s.overflowX!=='clip')issues.push('control text overflow: '+label(el));
   if(el.matches('h1,h2,h3,p,label')&&parseFloat(s.lineHeight)>0&&parseFloat(s.lineHeight)<parseFloat(s.fontSize))issues.push('line-height below font size: '+label(el));
  }
  for(const field of [...document.querySelectorAll('.field,.filter-col')].filter(visible)){const a=field.querySelector(':scope > label'),b=field.querySelector(':scope > input:not([type=checkbox]),:scope > select,:scope > textarea');if(a&&b&&visible(a)&&visible(b)){const r=rect(a),s=rect(b);const gap=s.top-r.bottom;if(gap<-1&&Math.min(r.right,s.right)-Math.max(r.left,s.left)>2)issues.push('label/control overlap: '+label(a));measure.push(gap);}}
  const parents=[...document.querySelectorAll('.card-meta,.detail-info,.detail-heading-row,.modal-actions,.flexrow,.rowitems,.formgrid,.navtabs,.filters-row,.vll-catalog-heading,.vll-address-title,.app-admin-heading,.cart-summary,.card')].filter(visible);
  for(const p of parents){const children=[...p.children].filter(el=>visible(el)&&!['absolute','fixed'].includes(getComputedStyle(el).position)&&getComputedStyle(el).display!=='contents'&&!el.matches('script,style,svg'));for(let i=0;i<children.length;i++)for(let j=i+1;j<children.length;j++){const a=children[i],b=children[j];if(a.matches('.spacer')||b.matches('.spacer'))continue;const r=rect(a),s=rect(b),x=Math.min(r.right,s.right)-Math.max(r.left,s.left),y=Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top);if(x>3&&y>3)issues.push('sibling overlap '+Math.round(x)+'x'+Math.round(y)+': '+label(a)+' / '+label(b));}}
  return {issues:[...new Set(issues)].slice(0,24),controls:controls.length,fields:measure.length,minLabelGap:measure.length?Math.round(Math.min(...measure)*10)/10:null,scrollWidth:doc.scrollWidth};
 });
 results.push({screen,width,controls:data.controls,fields:data.fields,minLabelGap:data.minLabelGap});for(const issue of data.issues)issues.push({screen,width,issue});
 console.log('[browser.qa] '+JSON.stringify({screen,width,...data}));
}
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===39)throw Error('Compiled Next server did not start');await delay(250)}
 for(const width of widths){
  browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});let role='guest';const state={queue:structuredClone(pending),approvals:[],concurrent:0,maxConcurrent:0};
  await ctx.route('**/*',async r=>{const url=new URL(r.request().url());if(url.hostname==='fonts.googleapis.com'&&url.href.includes('Montserrat')){await r.fulfill({status:200,contentType:'text/css',body:fontCss,headers:{'Access-Control-Allow-Origin':'*'}});return;}if(url.hostname==='fonts.gstatic.com'&&url.pathname.startsWith('/vellor-qa/')){const i=Number(url.pathname.split('/').at(-1).split('.')[0]);await r.fulfill({status:200,contentType:'font/woff2',body:fontFiles[i].bytes,headers:{'Access-Control-Allow-Origin':'*'}});return;}if(url.origin!==origin){await r.abort();return;}if(url.pathname.startsWith('/api/')){const path=url.pathname.slice(5);if(path==='admin/marketing/photo'){await r.fulfill({status:200,contentType:'image/png',body:png});return;}if(/infinitepay\/checkout-create|payout|refund|cancel-order|payment-confirm/.test(path)){await r.abort();throw Error('Financial request forbidden in QA');}if(path==='affiliates/register'){const x=r.request().postDataJSON();assert.equal(x.document,'52998224725');assert.equal(x.address,'Rua QA, 1, Rio de Janeiro');assert.equal(x.contract_hash,'qa-contract');assert.equal(x.accept,true);await r.fulfill({status:201,contentType:'application/json',body:JSON.stringify({created:true})});return;}if(path==='suppliers/admin-review'){const input=r.request().postDataJSON();state.concurrent++;state.maxConcurrent=Math.max(state.maxConcurrent,state.concurrent);state.approvals.push(input.id);await delay(600);state.queue=state.queue.map(x=>x.id===input.id?{...x,status:'approved'}:x);state.concurrent--;await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status:'approved'})});return;}if(path==='admin/order')await delay(url.searchParams.get('id')===pid?650:100);await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(fixture(path,url,role,state))});return;}if(url.pathname.startsWith('/product-images/qa-')){await r.fulfill({status:200,contentType:'image/png',body:png});return;}await r.continue();});
  const page=await ctx.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>{const error={width,url:page.url(),message:e.message.slice(0,200)};crashes.push(error);console.log('[browser.qa] PAGEERROR '+JSON.stringify(error))});
  try{
   await page.goto(origin);await page.locator('#grid .card').first().waitFor({timeout:15000});await page.evaluate(()=>{window.__initialCatalogCard=document.querySelector('#grid .card')});await page.locator('#grid .card').nth(83).waitFor({timeout:15000});assert.equal(await page.evaluate(()=>window.__initialCatalogCard===document.querySelector('#grid .card')),true);assert.equal(await page.locator('#grid .card').count(),84);assert.ok(await page.locator('#grid .card img[fetchpriority=high]').count()>0);
   await inspect(page,'home',width);
   await page.locator('#filter-toggle').click();await inspect(page,'home-filtros',width);await page.locator('#filter-toggle').click();
   await page.evaluate(()=>scrollTo(0,document.body.scrollHeight/2));assert.ok(await page.evaluate(()=>scrollY)>0);
   const oldScroll=await page.evaluate(()=>{window.__qaCard=document.querySelector('#grid .card');window.dispatchEvent(new Event('vellor:campaignchange'));return scrollY});await page.waitForTimeout(350);assert.equal(await page.evaluate(()=>document.querySelector('#grid .card')===window.__qaCard),true);assert.ok(Math.abs(await page.evaluate(()=>scrollY)-oldScroll)<=2);
   assert.equal(await page.locator('#grid').evaluate(el=>getComputedStyle(el).overflowY),'visible');
   await page.locator('#grid .card-action[data-product-slug="qa-produto-1"]').click();await page.locator('#product-modal[open]').waitFor();await inspect(page,'produto',width);
   await page.locator('#modal-size').selectOption('M');await page.locator('[data-vellor-action="add"]').click();await page.locator('#cart-page:not([hidden])').waitFor();await inspect(page,'carrinho',width);
   role='customer';await page.goto(origin+'/finalizar');await page.locator('#recipient-cpf').waitFor();await page.getByText('Resumo dos itens',{exact:true}).waitFor();await page.waitForTimeout(600);await inspect(page,'checkout',width);
   await page.goto(origin+'/conta');await page.getByRole('heading',{name:'Minha conta',exact:true}).waitFor();await page.waitForTimeout(250);await inspect(page,'minha-conta',width);
   await page.getByRole('button',{name:'Meus endereços',exact:true}).click();await page.getByRole('button',{name:'Adicionar endereço'}).click();await inspect(page,'conta-endereco',width);
   role='admin';await page.goto(origin+'/admin');await page.getByRole('heading',{name:'Visão geral',exact:true}).waitFor();await page.waitForTimeout(300);await page.locator('.sidebar button').filter({hasText:'Produtos'}).waitFor();await inspect(page,'adm-dashboard',width);
   await page.locator('.sidebar button').filter({hasText:'Produtos'}).click();await page.getByRole('button',{name:'Novo produto'}).waitFor();await page.waitForTimeout(250);await inspect(page,'adm-produtos',width);
   await page.getByRole('button',{name:'Novo produto'}).click();await page.locator('legend').filter({hasText:'Imagem de destaque na vitrine'}).waitFor();await inspect(page,'adm-cadastro',width);
   await page.getByRole('button',{name:'Marketing',exact:true}).click();await page.locator('#marketing-product').selectOption(pid);await page.getByRole('button',{name:'Costas',exact:true}).click();await page.getByRole('button',{name:'Adicionar produto'}).click();await page.getByRole('button',{name:'Frente',exact:true}).click();await page.getByRole('button',{name:'Adicionar produto'}).click();await page.getByRole('button',{name:'Adicionar produto'}).click();
   await page.locator('#marketing-title').fill('CAMISETAS');await page.locator('#marketing-subtitle').fill('OVERSIZED');await page.locator('#marketing-freight').fill('Informação de frete de teste');await page.locator('#marketing-delivery').fill('Entrega de teste');await page.locator('#marketing-benefit-0').fill('Benefício de teste');await page.locator('#marketing-theme').selectOption('standard');await page.getByRole('button',{name:'Pré-visualizar'}).click();await page.getByRole('img',{name:'Arte publicitária em homologação'}).waitFor({timeout:18000});await page.getByRole('img',{name:'Arte publicitária em homologação'}).evaluate(img=>img.decode());await inspect(page,'adm-marketing',width);
   const preview=page.getByRole('img',{name:'Arte publicitária em homologação'});assert.equal(await preview.evaluate(img=>img.naturalWidth),2496);assert.equal(await preview.evaluate(img=>img.naturalHeight),2496);
   if([390,1440].includes(width)){const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Exportar PNG'}).click()]);assert.equal(download.suggestedFilename(),'vellorwear-marketing.png');const file=await download.path();const actual=await readFile(file);const expected=Buffer.from((await preview.getAttribute('src')).split(',')[1],'base64');assert.deepEqual(actual,expected);}
   await page.locator('#marketing-theme').selectOption('natal');await page.getByRole('button',{name:'Pré-visualizar'}).click();await preview.waitFor({timeout:18000});await preview.evaluate(img=>img.decode());assert.equal(await preview.evaluate(img=>img.naturalWidth),2496);
   if(width===1440){
    await page.getByRole('button',{name:'Subir produto 2',exact:true}).click();await page.getByRole('button',{name:'Remover',exact:true}).first().click();await page.getByRole('button',{name:'Remover',exact:true}).first().click();
    await page.locator('#marketing-title').fill('');await page.locator('#marketing-subtitle').fill('');await page.locator('#marketing-description').fill('');await page.locator('#marketing-freight').fill('');await page.locator('#marketing-delivery').fill('');await page.locator('#marketing-benefit-0').fill('');await page.getByLabel('Mostrar preço real do catálogo').uncheck();await page.locator('#marketing-theme').selectOption('standard');await page.getByRole('button',{name:'Pré-visualizar'}).click();await preview.waitFor({timeout:18000});
    for(let i=0;i<5;i++)await page.getByRole('button',{name:'Adicionar produto'}).click();
    await page.locator('#marketing-title').fill('Título longo de homologação com seis itens e informações proporcionais');await page.locator('#marketing-subtitle').fill('ESTILO VELLOR');await page.getByLabel('Mostrar preço real do catálogo').check();
    for(const theme of ['reveillon','carnaval','pascoa','maes','namorados','pais','halloween','blackfriday','natal']){await page.locator('#marketing-theme').selectOption(theme);await page.getByRole('button',{name:'Pré-visualizar'}).click();await preview.waitFor({timeout:18000});assert.equal(await preview.evaluate(img=>img.naturalWidth),2496);console.log('[marketing.qa] '+theme+' six selected photos rendered');}
   }
   await page.getByRole('button',{name:'Pendentes',exact:true}).click();await page.getByRole('button',{name:'IMPORTAR PRODUTOS'}).waitFor();await inspect(page,'adm-pendentes',width);
   if([390,1440].includes(width)){
    const buttons=page.getByRole('button',{name:'APROVAR E PUBLICAR',exact:true});assert.equal(await buttons.count(),2);await buttons.first().click();assert.equal(await buttons.count(),1);assert.equal(await buttons.first().isEnabled(),true);await buttons.first().click();await page.getByText('Nenhum anúncio aguardando.',{exact:true}).waitFor();assert.deepEqual(state.approvals,[pid,order2.id]);assert.equal(state.maxConcurrent,1);stress.push({width,test:'concurrent approvals queued without blocking other listing'});
   }
   await page.locator('.sidebar button').filter({hasText:'Categorias'}).click();await page.getByRole('button',{name:'+ Nova categoria',exact:true}).waitFor();await page.getByRole('button',{name:'+ Nova categoria',exact:true}).click();await inspect(page,'adm-categorias',width);
   await page.locator('.sidebar button').filter({hasText:'Campanhas e Promoções'}).click();await page.getByRole('heading',{name:'Campanhas e Promoções',exact:true}).last().waitFor();await page.waitForTimeout(200);await inspect(page,'adm-campanhas',width);
   await page.locator('.sidebar button').filter({hasText:'Solicitações'}).click();await page.getByRole('heading',{name:'Conversas do chat da loja'}).waitFor();await page.waitForTimeout(200);await inspect(page,'adm-atendimento',width);
   await page.locator('.sidebar button').filter({hasText:'Pedidos'}).click();await page.getByRole('heading',{name:'Todos os pedidos'}).waitFor();await page.waitForTimeout(200);await inspect(page,'adm-pedidos',width);
   const details=page.getByRole('button',{name:'DETALHES',exact:true});await details.first().click();await details.nth(1).click();await page.getByRole('heading',{name:'Pedido #QA-2',exact:true}).waitFor();await page.waitForTimeout(700);assert.equal(await page.getByRole('heading',{name:'Pedido #QA-1',exact:true}).count(),0);await inspect(page,'adm-detalhe-pedido',width);const receipt=page.getByRole('button',{name:'CONFIRMAR ESTORNO REALIZADO',exact:true});await receipt.waitFor();assert.equal(await receipt.isEnabled(),true);let dialogMessage='';page.once('dialog',async d=>{dialogMessage=d.message();await d.dismiss()});await receipt.click();assert.match(dialogMessage,/comprovante oficial de estorno/);stress.push({width,test:'Pix receipt dialog restored without financial request'});stress.push({width,test:'late order response cannot overwrite selected order'});
   await page.getByRole('button',{name:'Afiliados',exact:true}).click();await page.getByText('Afiliado QA',{exact:false}).waitFor();await inspect(page,'adm-afiliados',width);
   role='affiliate';await page.goto(origin+'/conta');await page.getByRole('button',{name:'Cupons',exact:true}).click();await page.getByText('QA-CUPOM',{exact:true}).waitFor();await inspect(page,'conta-cupons',width);
   role='guest';await page.goto(origin+'/afiliados/cadastro?convite=QA');await page.getByRole('heading',{name:'Cadastro de afiliado'}).waitFor();await page.getByLabel('Nome do cupom').waitFor();await page.getByLabel('Nome completo').fill('Afiliado Teste');await page.getByLabel('E-mail',{exact:true}).fill('afiliado@example.invalid');await page.getByLabel('Senha (mínimo 12 caracteres)').fill('qa-password-123');await page.getByLabel('CPF ou CNPJ').fill('52998224725');await page.getByLabel('Endereço completo').fill('Rua QA, 1, Rio de Janeiro');await page.getByLabel('Chave Pix').fill('afiliado@example.invalid');await page.getByLabel('Nome do cupom').fill('QA-CUPOM');await page.getByLabel('Li e aceito o contrato.').check();await inspect(page,'cadastro-afiliado',width);const register=page.getByRole('button',{name:'Solicitar cadastro'});assert.equal(await register.isEnabled(),true);await register.click();await page.getByText('Cadastro enviado para aprovação do ADM.').waitFor();role='admin';
   await page.goto(origin+'/admin/fornecedores');await page.getByRole('button',{name:'Configurar API'}).click();await page.locator('#api-supplier').selectOption(sid);await page.locator('#api-base_url').waitFor();await inspect(page,'adm-integracoes',width);
   role='supplier';await page.goto(origin+'/fornecedor');await page.getByRole('heading',{name:'Portal do fornecedor'}).waitFor();await page.getByText('Disponibilidade dos produtos aprovados',{exact:true}).waitFor();await inspect(page,'fornecedor',width);
  }catch(e){issues.push({width,screen:'flow',issue:String(e.message).slice(0,500)});console.log('[browser.qa] flow failed '+width+' '+String(e.message).slice(0,500));console.log('[browser.qa] page text '+(await page.locator('body').innerText({timeout:1000}).catch(()=>'' )).slice(0,350))}
  finally{await ctx.close().catch(()=>{});await browser.close().catch(()=>{});browser=null}
 }
 console.log('[browser.qa] SUMMARY '+JSON.stringify({screens:results.length,widths,issues:issues.length,pageErrors:crashes.length,stress,examples:issues.slice(0,25),crashes:crashes.slice(0,10)}));
 if(issues.length||crashes.length||results.length!==widths.length*22||stress.length!==widths.length*2+2)process.exitCode=1;
}finally{await browser?.close();server.kill('SIGTERM')}
