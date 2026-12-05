import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readMarketingImage,marketingImagePng} from '../lib/marketing-image.mjs';
import {THEMES} from '../lib/campaigns.mjs';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='vellor-artes-natal-20261205')throw Error('Isolated art render only');
const items=[{"product_id":"aa02e681-59e9-4d04-90b7-e63a5d30a440","variant_id":"0094fd87-aad3-437e-b18e-fc8f2f849796","name":"Camiseta Oversized VellorWear - Sunset Blossoms","label":"Off-White","front":"https://cdn.youdraw.com.br/mockups/7844f31a-f793-4b9d-971a-4090d2778e88/f8a99f82-6831-497b-bc7b-5155cc6fe0f8.png","back":"https://cdn.youdraw.com.br/mockups/7844f31a-f793-4b9d-971a-4090d2778e88/a0c09bd3-a7e1-47a5-83b8-015aa7aec9f0.png","price_cents":5990,"regular_price_cents":5990,"promotion_discount_cents":0},{"product_id":"56644851-08e8-4b0a-8a0f-c46e3601546d","variant_id":"1b930e64-87d6-45fd-9b0d-5b849fa92ca1","name":"Camiseta Oversized VellorWear - Spider Lily Memory","label":"Branca","front":"https://cdn.youdraw.com.br/mockups/7844f31a-f793-4b9d-971a-4090d2778e88/664173cc-5386-4373-86bf-ab9a009fba83.png","back":"https://cdn.youdraw.com.br/mockups/7844f31a-f793-4b9d-971a-4090d2778e88/6a7d2bca-8899-484a-be63-3acfc3936fbe.png","price_cents":5990,"regular_price_cents":5990,"promotion_discount_cents":0},{"product_id":"45da3699-aaa3-473e-80cb-6daab61c6be6","variant_id":"211abbb4-e476-4e82-8762-4f8be91e29e3","name":"Camiseta Oversized VellorWear - Peônia","label":"Chocolate","front":"https://cdn.youdraw.com.br/mockups/7844f31a-f793-4b9d-971a-4090d2778e88/ffeda734-c13e-4e48-9bd3-f2dd0519849b.png","back":"https://cdn.youdraw.com.br/mockups/7844f31a-f793-4b9d-971a-4090d2778e88/aad6a0e5-4928-431a-9cda-83d3df3ce21f.png","price_cents":5990,"regular_price_cents":5990,"promotion_discount_cents":0}];
const dir=mkdtempSync(join(tmpdir(),'vellor-arte-'));
let browser;
try{
 const i=spawnSync('npm',['install','--prefix',dir,'--no-audit','--no-fund','--no-save','--package-lock=false','playwright-core@1.49.1','@sparticuz/chromium@131.0.1','@fontsource/montserrat@5.2.8','@fontsource/road-rage@5.2.7'],{stdio:'inherit',timeout:180000});if(i.status!==0)throw Error('Render dependencies failed');
 process.env.AWS_EXECUTION_ENV='AWS_Lambda_nodejs20.x';
 const req=createRequire(join(dir,'qa.cjs'));const {chromium}=req('playwright-core'),binary=req('@sparticuz/chromium');
 const assets=new Map();
 const fontCSS=[];
 for(const [pkg,weight,style] of [['montserrat',600,'normal'],['montserrat',700,'italic'],['montserrat',800,'normal'],['montserrat',900,'normal'],['montserrat',900,'italic'],['road-rage',400,'normal']]){
  const name=pkg==='montserrat'?'Montserrat':'Road Rage',file=pkg+'-latin-'+weight+'-'+style+'.woff2';
  assets.set('/fonts/'+file,{body:readFileSync(join(dir,'node_modules','@fontsource',pkg,'files',file)),contentType:'font/woff2'});
  fontCSS.push('@font-face{font-family:"'+name+'";font-weight:'+weight+';font-style:'+style+';src:url("/fonts/'+file+'") format("woff2")}');
 }
 for(const [k,item] of items.entries())for(const side of ['front','back']){const png=await marketingImagePng(await readMarketingImage(item[side]));assets.set('/photo/'+k+'/'+side,{body:png,contentType:'image/png'});console.log('[arte] original photo',item.name,item.label,side,png.length);}
 for(const filename of ['logo-vellor-wear.svg','campaign-christmas.svg','campaign-christmas-right.svg'])assets.set('/'+filename,{body:readFileSync(join('public',filename)),contentType:'image/svg+xml'});
 assets.set('/',{body:'<!doctype html><meta charset="utf-8"><style>'+fontCSS.join('\n')+'</style><canvas id="poster"></canvas>',contentType:'text/html'});
 browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});const page=await browser.newPage({viewport:{width:1248,height:1248}});
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!=='http://render.local')return route.abort();const asset=assets.get(u.pathname);if(asset)return route.fulfill({status:200,...asset});if(/^\/lib\/[a-zA-Z0-9_-]+\.mjs$/.test(u.pathname))return route.fulfill({status:200,contentType:'text/javascript',body:readFileSync(resolve('.'+u.pathname),'utf8')});return route.fulfill({status:404,body:''});});
 await page.goto('http://render.local/');
 mkdirSync('public/artes-natal-2026',{recursive:true});
 for(const side of ['back','front']){
  const output=await page.evaluate(async ({items,side})=>{
   const {paintMarketingPoster,DRAFT_FONTS}=await import('/lib/marketing-render.mjs');
   const fontQueries=['italic 900 40px "Montserrat"','400 40px "Road Rage"','600 24px "Montserrat"','900 40px "Montserrat"','800 40px "Montserrat"','italic 700 40px "Montserrat"'];const loaded=await Promise.all(fontQueries.map(f=>document.fonts.load(f)));if(loaded.some(f=>!f.length||f.some(x=>x.status!=='loaded')))throw Error('Official studio fonts did not load');
   const load=url=>new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(Error('Failed to load '+url));i.src=url});
   const [logo,images,ornaments]=await Promise.all([load('/logo-vellor-wear.svg'),Promise.all(items.map((_,k)=>load('/photo/'+k+'/'+side))),Promise.all([load('/campaign-christmas.svg'),load('/campaign-christmas-right.svg')])]);
   const canvas=document.getElementById('poster');paintMarketingPoster(canvas,{items,images,logo,ornaments,campaign:{id:'02b7156c-3579-4020-b8eb-ab850c4553de',theme:'natal',name:'Natal 2026'},themeOverride:'natal',fields:{title:'CAMISETAS',subtitle:'OVERSIZED',description:'NATAL: 2 POR R$ 109,90  •  4 POR R$ 199,90',price:true,priceLabel:'VALOR UNITÁRIO',freight:'FRETE GRÁTIS NO COMBO DE 4 CAMISETAS',delivery:'ENTREGA PARA TODO O BRASIL',benefits:[{icon:'shirt',text:'MODELAGEM OVERSIZED'},{icon:'shield',text:'COMPRA SEGURA'}]},fonts:DRAFT_FONTS});
   return {png:canvas.toDataURL('image/png').split(',')[1],width:canvas.width,height:canvas.height,photos:images.map(x=>[x.naturalWidth,x.naturalHeight])};
  },{items,side});
  assert.equal(output.width,2496);assert.equal(output.height,2496);assert.ok(output.photos.every(x=>x[0]>0&&x[1]>0));const path='public/artes-natal-2026/'+(side==='back'?'camisetas-costas':'camisetas-frente')+'.png';const buf=Buffer.from(output.png,'base64');assert.ok(buf.length>50000);writeFileSync(path,buf);console.log('[arte] PASS',path,output.width,output.height,buf.length);
 }
}finally{await browser?.close();rmSync(dir,{recursive:true,force:true})}
