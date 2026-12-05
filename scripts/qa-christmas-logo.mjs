import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const req=createRequire(join(process.argv[2],'qa.cjs')), {chromium}=req('playwright-core');
process.env.AWS_EXECUTION_ENV='AWS_Lambda_nodejs20.x';
const binary=req('@sparticuz/chromium'),origin='http://127.0.0.1:4173';
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','4173'],{stdio:['ignore','inherit','inherit'],env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'}});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===59)throw Error('server not ready');await delay(250)}
 for(const width of [390,1350]){
  browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
  const ctx=await browser.newContext({viewport:{width,height:850}});
  let theme=null,rev=0;const errors=[];
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){await route.abort();return}
   if(u.pathname.startsWith('/api/')){const p=u.pathname.slice(5);let data={};if(p==='store/campaign')data={campaign:theme?{theme,decoration:true,intensity:'discreta',headline:theme==='natal'?'O presente perfeito para quem você ama está aqui — e o seu também!':'',message:''}:null,revision:String(rev)};else if(p==='catalog')data={products:[],categories:[],has_more:false};else if(p==='auth/me')data={user:null};await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});return}
   await route.continue();
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
  await page.locator('.site-header .vellor-fixed-logo').waitFor();for(let i=0;i<40;i++){if(await page.locator('.vellor-fixed-logo').evaluate(img=>img.complete&&img.naturalWidth>0))break;if(i===39)throw Error('original logo did not load');await page.waitForTimeout(250)}
  await page.waitForTimeout(450);
  const geometry=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.site-header,.site-header .brand,.site-header .brand img,.site-header .hd-left,.site-header .hd-right,.site-header .hd-right button,.site-header .hd-right a')).map(x=>{const r=x.getBoundingClientRect();return {tag:x.tagName,src:x.getAttribute('src'),rect:[r.x,r.y,r.width,r.height],color:getComputedStyle(x).color,transform:getComputedStyle(x).transform}}));
  const before=await geometry();
  const compare=(after,label)=>{assert.equal(after.length,before.length);const diff=[];for(let i=0;i<before.length;i++){const a=after[i],b=before[i];if(a.src!==b.src||a.tag!==b.tag||a.rect.some((n,j)=>Math.abs(n-b.rect[j])>.5))diff.push({i,b,a})}assert.ok(!diff.length,label+' '+JSON.stringify(diff))};
  assert.equal(await page.locator('.vll-christmas-decoration').count(),0);
  theme='natal';rev++;await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  await page.locator('.site-header .vll-christmas-logo-decoration[data-snow-ready]').waitFor({timeout:20000});
  const after=await geometry();compare(after,'original logo and controls moved');
  const banner=await page.locator('#vellor-campaign-announcement').evaluate(el=>({text:el.textContent,gradient:getComputedStyle(el).backgroundImage}));assert.equal(banner.text,'O presente perfeito para quem você ama está aqui — e o seu também!');assert.match(banner.gradient,/linear-gradient/);
  const info=await page.evaluate(()=>{const c=document.querySelector('.vll-christmas-logo-decoration'),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let white=0,green=0,red=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<128)continue;if(pixels[i]>165&&pixels[i+1]>180&&pixels[i+2]>180)white++;if(pixels[i+1]>pixels[i]+10&&pixels[i+1]>pixels[i+2]+10)green++;if(pixels[i]>pixels[i+1]+25&&pixels[i]>pixels[i+2]+25)red++}const p=document.querySelector('.vll-christmas-snow i'),b=c.getBoundingClientRect(),h=document.querySelector('.site-header').getBoundingClientRect();return {white,green,red,ratio:white/(c.width*c.height),animation:getComputedStyle(p).animationName,pointer:getComputedStyle(c).pointerEvents,contained:b.left>=h.left-.1&&b.right<=h.right+.1&&b.top>=h.top-.1&&b.bottom<=h.bottom+.1}});
  assert.ok(info.white>500&&info.ratio<.08,'snow caps absent or excessive '+JSON.stringify(info));assert.ok(info.green>100&&info.red>50,'holly absent');assert.equal(info.animation,'vll-christmas-header-snow');assert.equal(info.pointer,'none');assert.ok(info.contained);
  const snow=page.locator('.vll-christmas-snow i').first();const start=await snow.evaluate(x=>getComputedStyle(x).transform);await page.waitForTimeout(300);assert.notEqual(await snow.evaluate(x=>getComputedStyle(x).transform),start);
  assert.ok(await page.getByRole('button',{name:'Abrir carrinho'}).isEnabled());await page.getByRole('button',{name:'Abrir carrinho'}).click();await page.locator('#cart-page:not([hidden])').waitFor({timeout:10000});
  await page.getByRole('button',{name:'← Voltar à loja',exact:true}).click();await page.locator('#cart-page').waitFor({state:'hidden'});theme='reveillon';rev++;await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await page.locator('.vll-christmas-decoration').waitFor({state:'detached',timeout:20000});
  compare(await geometry(),'geometry after switching themes');
  console.log('[natal.logo.qa] PASS '+width+'px '+JSON.stringify(info)+' original asset, geometry, animated snow, cart, theme switch');
  assert.deepEqual(errors,[]);await ctx.close();await browser.close();browser=null;
 }
}finally{await browser?.close();server.kill('SIGTERM')}
