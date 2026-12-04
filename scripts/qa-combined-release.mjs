import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {packCatalog} from '../lib/catalog-wire.mjs';
import {THEMES} from '../lib/campaigns.mjs';
const defaultColors=['#10362c','#242326','#401328'];
const themeColors=theme=>theme?[THEMES[theme].left,THEMES[theme].middle,THEMES[theme].right]:defaultColors;
async function checkGradient(page,selector,theme){const bg=await page.locator(selector).first().evaluate(el=>getComputedStyle(el).backgroundImage);assert.match(bg,/linear-gradient/);for(const hex of themeColors(theme)){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ');assert.ok(bg.includes('rgb('+rgb+')'),selector+' '+theme+' '+bg+' lacks '+rgb);}}

const dir=mkdtempSync(join(tmpdir(),'vellor-combined-'));
let server,browser;
try{
 const result=spawnSync('npm',['install','--prefix',dir,'--no-audit','--no-fund','--no-save','--package-lock=false','playwright-core@1.49.1','@sparticuz/chromium@131.0.1'],{stdio:'inherit',timeout:180000});assert.equal(result.status,0);
 const req=createRequire(join(dir,'qa.cjs'));process.env.AWS_EXECUTION_ENV='AWS_Lambda_nodejs20.x';const binary=req('@sparticuz/chromium');const {chromium}=req('playwright-core');
 const origin='http://127.0.0.1:4187';
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','4187'],{stdio:'inherit',env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'}});
 for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===59)throw Error('Server unavailable');await new Promise(r=>setTimeout(r,250));}
 const id='11111111-1111-4111-8111-111111111111',user={id,name:'Cliente QA',role:'customer',email:'qa@example.invalid'};
 const address={id,label:'Casa',recipient:'Cliente QA',street:'Rua QA',number:'1',city:'Rio de Janeiro',state:'RJ',cep:'21900000',is_default:true};
 const product={sku:'QA-SELECTED',name:'Produto selecionado QA',slug:'qa-selected',category:'Camisetas',category_slug:'camisetas',parent_slug:'vestuario',department:'masculino',variant:'Preto',description:'QA',price_brl:59.9,regular_price_brl:59.9,image_url:'/logo-vellor-wear.svg',sizes:['M','G'],delivery_days:[5,10]};
 const other={...product,sku:'QA-OTHER',slug:'qa-other',name:'Outro produto QA'};
 const cart=[{sku:other.sku,size:'G',qty:2},{sku:product.sku,size:'M',qty:3}];
 const cats=[{id,name:'Vestuário',slug:'vestuario',parent_slug:null},{id:'leaf',name:'Camisetas',slug:'camisetas',parent_slug:'vestuario',parent_id:id}];
 const order={id,order_number:'QA-1',created_at:'2026-12-01T12:00:00Z',status:'shipped',payment_status:'approved',total_cents:5990};
 for(const width of [390,1440]){
  browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  let logged=false,quotes=[],errors=[],financialCalls=0,campaign=null,shoeMode=false,adminMode=false;
  await ctx.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());if(url.origin!==origin)return route.abort();
   if(!url.pathname.startsWith('/api/'))return route.continue();
   const path=url.pathname.slice(5);let data={};
   if(/infinitepay|payout|refund|cancel-order|payment-confirm/.test(path)){financialCalls++;return route.abort();}
   if(path==='auth/me')data={user:logged?(adminMode?{...user,role:'admin'}:user):null};
   else if(path==='catalog')data=url.searchParams.get('format')==='compact'?packCatalog([product,other],null):{products:[product,other],next_cursor:null};
   else if(path==='catalog/categories')data={hierarchy_ready:true,categories:cats};
   else if(path==='store/status')data={orders_open:true};
   else if(path==='store/campaign')data={campaign,revision:campaign?.theme||'default'};
   else if(path==='admin/campaigns')data={campaigns:[],products:[],reminders:[]};
   else if(path==='admin/dashboard')data={totals:{},status:[],recent:[],requests:[]};
   else if(path==='admin/shipping-deadlines')data={orders:[],totals:{all:0,late:0,urgent:0,on_track:0}};
   else if(path==='admin/products')data={products:[],variants:[],images:[],categories:cats,suppliers:[{id:'032f0d63-b791-40c4-a004-4da59aca10b0',business_name:'Vellorsnekers',status:'active',integration_provider:null},{id:'22222222-2222-4222-8222-222222222222',business_name:'Fornecedor QA',status:'active',integration_provider:null}]};
   else if(path==='account/addresses')data={addresses:[address]};
   else if(path==='checkout/quote'){const body=request.postDataJSON();quotes.push(body.items);if(shoeMode){const options=[{service_id:3,service_name:'Jadlog',shipping_cents:0,delivery_days_min:10,delivery_days_max:12},{service_id:31,service_name:'Loggi',shipping_cents:3500,delivery_days_min:6,delivery_days_max:8}];const selected=options.find(o=>o.service_id===body.shipping_service);data={quote:{items:body.items.map(i=>({...i,name:'Tênis QA',variant:'Preto',unit_cents:10000,line_cents:10000*i.qty})),subtotal_cents:50000,discount_cents:0,total_cents:selected?50000+selected.shipping_cents:null,pix_total_cents:selected?50000+selected.shipping_cents:null,shipping_cents:selected?selected.shipping_cents:null,recipient_cpf_saved:true,requires_shipping_quote:true,shipping_options:{options,selected:selected?.service_id||null},...(selected?{delivery_days_min:selected.delivery_days_min,delivery_days_max:selected.delivery_days_max}:{})}};}else data={quote:{items:body.items.map(i=>({...i,name:i.sku===product.sku?product.name:other.name,variant:'Preto',unit_cents:5990,line_cents:5990*i.qty})),subtotal_cents:5990,total_cents:5990,pix_total_cents:5990,discount_cents:0,shipping_cents:0,recipient_cpf_saved:true,delivery_days:8,requires_shipping_quote:false}}}
   else if(path==='account/orders')data={orders:[order],notifications:[]};
   else if(path==='account/order')data={order,items:[],history:[]};
   else if(path==='account/tracking')data={shipments:[{group_id:id,integration_provider:'youdraw',provider_status:'shipped',tracking_code:'QA123456BR',provider_shipments:[{carrier:'Correios',tracking_code:'QA123456BR'}],snapshot:{courier:'correios',status:'in_transit',events:[{description:'Recebido no centro logístico',timestamp:'2026-12-02T12:00:00Z',location:{city:'Franca',state:'SP',facility:'Centro QA'}}]},next_attempt_at:'2099-01-01T00:00:00Z'}]};
   else data={items:[],requests:[],threads:[],messages:[],notifications:[]};
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error('QA_BROWSER_ERROR',width,e.message)});
  try{
   await page.goto(origin);await page.locator('.card-action[data-product-sku="QA-SELECTED"]').first().waitFor({timeout:20000});
   await page.evaluate(c=>localStorage.setItem('goston-cart-preview',JSON.stringify(c)),cart);
   await checkGradient(page,'.site-header',null);await checkGradient(page,'.vellor-support-fab',null);
   campaign={theme:'natal',decoration:true,intensity:'discreta'};
   await page.reload();await page.locator('html[data-season="natal"]').waitFor({state:'attached'});await page.locator('.card-action[data-product-sku="QA-SELECTED"]').first().click();await page.locator('#modal-size').selectOption('M');
   assert.match(await page.locator('#detail').innerText(),/Previsão de entrega entre \d{2}\/\d{2}\/\d{4} e \d{2}\/\d{2}\/\d{4}/);
   for(const theme of Object.keys(THEMES)){await page.evaluate(t=>document.documentElement.dataset.season=t,theme);for(const selector of ['.site-header','.site-footer','.modal-actions .primary-btn','.modal-actions .buy-now','.vellor-support-fab'])await checkGradient(page,selector,theme);}
   await page.evaluate(()=>document.documentElement.dataset.season='natal');
   await page.locator('[data-vellor-action="buy"]').click();await page.waitForURL(u=>u.pathname==='/conta'&&u.searchParams.get('next')==='/finalizar?buy=1');
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('goston-cart-preview'))),cart);
   logged=true;await page.reload();await page.waitForURL(u=>u.pathname==='/finalizar'&&u.searchParams.get('buy')==='1');await page.getByText('Resumo dos itens',{exact:true}).waitFor();await page.getByText(/Previsão de entrega: \d{2}\/\d{2}\/\d{4}/).waitFor();
   await page.locator('html[data-season="natal"]').waitFor({state:'attached'});await checkGradient(page,'.vll-site-header','natal');await checkGradient(page,'.vellor-support-fab','natal');
   assert.deepEqual(quotes.at(-1),[{sku:product.sku,size:'M',qty:1}]);assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('goston-cart-preview'))),cart);
   assert.equal(await page.locator('.rowitems').filter({hasText:other.name}).count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   await page.goto(origin+'/finalizar');await page.getByText('Resumo dos itens',{exact:true}).waitFor();await page.getByText(/Previsão de entrega: \d{2}\/\d{2}\/\d{4}/).waitFor();assert.deepEqual(quotes.at(-1),cart);
   shoeMode=true;await page.goto(origin+'/finalizar');await page.getByRole('radio',{name:/Jadlog/}).waitFor();await page.getByRole('radio',{name:/Jadlog/}).check();await page.getByText(/Total: R\$\s*500,00/).waitFor();await page.getByRole('radio',{name:/Loggi/}).check();await page.getByText(/Total: R\$\s*535,00/).waitFor();assert.equal(await page.getByRole('radio',{name:/Loggi/}).isChecked(),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);console.log('SUPERFRETE_BROWSER_PASS',width);shoeMode=false;
   campaign={theme:'reveillon',decoration:true,intensity:'discreta'};await page.goto(origin+'/conta');await page.locator('html[data-season="reveillon"]').waitFor({state:'attached'});await checkGradient(page,'.vll-site-header','reveillon');await checkGradient(page,'.vellor-support-fab','reveillon');await page.getByRole('button',{name:'Meus pedidos',exact:true}).click();await page.getByRole('button',{name:'Detalhes',exact:true}).click();await page.getByText(/Franca\/SP.*Centro QA/).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
   campaign=null;await page.goto(origin);await page.locator('.card-action').first().waitFor();await checkGradient(page,'.site-header',null);await checkGradient(page,'.vellor-support-fab',null);assert.equal(await page.getByText(/Quando as compras estiverem habilitadas/).count(),0);assert.equal(financialCalls,0);assert.deepEqual(errors,[]);
   console.log('COMBINED_BROWSER_PASS',width);
   adminMode=true;await page.goto(origin+'/admin');await page.getByRole('button',{name:'Produtos',exact:true}).click();await page.getByRole('button',{name:'Novo produto',exact:true}).click();await page.getByRole('combobox',{name:'Fornecedor'}).click();await page.getByRole('option',{name:'Vellorsnekers',exact:true}).click();await page.getByLabel('Aquisição mínima',{exact:true}).fill('3');await page.getByLabel('Aquisição máxima',{exact:true}).fill('5');await page.getByLabel('Conferência, embalagem e postagem',{exact:true}).fill('1');assert.equal(await page.getByLabel('Aquisição máxima',{exact:true}).inputValue(),'5');await page.getByRole('combobox',{name:'Fornecedor'}).click();await page.getByRole('option',{name:'Fornecedor QA',exact:true}).click();assert.equal(await page.getByLabel('Aquisição mínima',{exact:true}).count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);assert.equal(financialCalls,0);assert.deepEqual(errors,[]);console.log('SUPERFRETE_ADMIN_EDITOR_PASS',width);
  }finally{await ctx.close().catch(()=>{});await browser.close().catch(()=>{});browser=null;}
 }
}finally{await browser?.close().catch(()=>{});server?.kill('SIGTERM');rmSync(dir,{recursive:true,force:true});}
