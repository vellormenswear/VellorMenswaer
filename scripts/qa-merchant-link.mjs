// Verify the published product deep-link in real Chromium using public catalog data.
// Network writes are blocked. The test operates against the compiled local site.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {packCatalog} from '../lib/catalog-wire.mjs';
const tmp=mkdtempSync(join(tmpdir(),'merchant-link-qa-'));
const origin='http://127.0.0.1:4187';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let browser,server;
try{
 const install=spawnSync('npm',['install','--prefix',tmp,'--no-audit','--no-fund','--no-save','--package-lock=false','playwright-core@1.49.1','@sparticuz/chromium@131.0.1'],{stdio:'inherit',timeout:180000});
 if(install.status!==0)throw Error('Browser QA install failed');
 const req=createRequire(join(tmp,'qa.cjs'));const {chromium}=req('playwright-core');process.env.AWS_EXECUTION_ENV='AWS_Lambda_nodejs20.x';const binary=req('@sparticuz/chromium');
 const items=[];let cursor=null;const seen=new Set();
 do{const params=new URLSearchParams({limit:'60'});if(cursor)params.set('cursor',cursor);const res=await fetch('https://www.vellorwear.com.br/api/catalog?'+params,{signal:AbortSignal.timeout(20000),redirect:'error'});assert(res.ok);const data=await res.json();assert(Array.isArray(data.products));items.push(...data.products);cursor=data.next_cursor??null;if(cursor){assert(!seen.has(cursor));seen.add(cursor)}}while(cursor);
 const valid=items.filter(p=>p.sizes?.length===1&&p.stock_unavailable!==true&&p.price_brl>0&&p.image_url);
 assert(valid.length>60);const samples=[valid[0],valid.at(-1)];
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','4187'],{stdio:['ignore','inherit','inherit'],env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'}});
 for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===79)throw Error('Next failed to start');await delay(250)}
 browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
 for(const width of [390,1440]){
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
  await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin){await r.abort();return;}if(u.pathname.startsWith('/api/')){if(r.request().method()!=='GET'){await r.abort();return;}if(u.pathname==='/api/catalog'){const offset=Number(u.searchParams.get('cursor')||0),page=items.slice(offset,offset+60),next=offset+60<items.length?String(offset+60):null;await r.fulfill({json:packCatalog(page,next)});return;}await r.fulfill({json:u.pathname==='/api/catalog/categories'?{hierarchy_ready:false,categories:[]}:u.pathname==='/api/auth/me'?{user:null}:u.pathname==='/api/store/status'?{orders_open:true}:{}});return;}await r.continue();});
  const page=await ctx.newPage();
  for(const p of samples){
   await page.goto(origin+'/?'+new URLSearchParams({sku:p.sku}),{waitUntil:'domcontentloaded'});
   await page.locator('#product-modal[open]').waitFor({timeout:30000});
   assert.equal(await page.locator('#detail .sku').innerText(),'SKU: '+p.sku);
   assert.equal(await page.locator('#detail h2').innerText(),p.name);
   const select=page.locator('#modal-size');if(await select.count())assert.equal(await select.inputValue(),p.sizes[0]);
   assert(await page.locator('#detail [data-vellor-action="add"]').isEnabled());
   assert(await page.locator('#detail [data-vellor-action="buy"]').isEnabled());
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log('[merchant-link-qa] PASS '+JSON.stringify({width,sku:p.sku,exactVariant:true}));
  }
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});await page.waitForTimeout(1500);assert.equal(await page.locator('#product-modal[open]').count(),0);
  await ctx.close();
 }
 console.log('[merchant-link-qa] COMPLETE');
}finally{if(browser)await browser.close();if(server)server.kill();rmSync(tmp,{recursive:true,force:true})}
