import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {CHRISTMAS_CAMPAIGN_ID} from '../lib/christmas-campaign.mjs';
import {validCampaign} from '../lib/campaigns.mjs';
const req=createRequire(join(process.argv[2],'qa.cjs'));
const {chromium}=req('playwright-core');
process.env.AWS_EXECUTION_ENV='AWS_Lambda_nodejs20.x';
const binary=req('@sparticuz/chromium');
const origin='http://127.0.0.1:4173';
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','4173'],{stdio:['ignore','inherit','inherit'],env:{PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'}});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}if(i===59)throw Error('local compiled server did not start');await delay(250)}
 for(const width of [390,1280]){
  browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
  const ctx=await browser.newContext({viewport:{width,height:900}});
  const product_discounts=Object.fromEntries(Array.from({length:11},(_,i)=>[id(i+1),1000]));
  const pix_product_discounts=Object.fromEntries(Array.from({length:5},(_,i)=>[id(i+12),1000]));
  const products=Array.from({length:16},(_,i)=>({id:id(i+1),name:(i<11?'Tênis ':'Relógio ')+(i+1),department:'masculino',skus:['QA-'+i]}));
  const christmas_combos=[{product_ids:[id(17)],unit_cents:5990,tiers:[{quantity:4,total_cents:19990},{quantity:2,total_cents:10990}]},{product_ids:[id(18)],unit_cents:11190,tiers:[{quantity:2,total_cents:19990}]}];
  let draft={id:CHRISTMAS_CAMPAIGN_ID,name:'Natal 2026',theme:'natal',headline:'O melhor presente é estar presente.',message:'',decoration:true,intensity:'discreta',enabled:false,store_bps:0,pix_bps:0,product_discounts,pix_product_discounts,pix_accumulate:false};
  let activation=0,disable=0;
  await ctx.route('**/*',async route=>{
   const url=new URL(route.request().url());if(url.origin!==origin){await route.abort();return}
   if(!url.pathname.startsWith('/api/')){await route.continue();return}
   const path=url.pathname.slice(5);let result={};
   if(path==='auth/me')result={user:{id:id(99),role:'admin',name:'Admin QA',email:'qa@example.invalid',permissions:[]}};
   else if(path==='admin/campaigns'){
    if(route.request().method()==='POST'){
     const x=route.request().postDataJSON();
     assert.equal(x.id,CHRISTMAS_CAMPAIGN_ID);
     if(x.action==='disable'){assert.equal(x.theme,'natal');draft={...draft,enabled:false};disable++;result={saved:true}}
     else {assert.equal(x.enabled,true);assert.equal(x.theme,'natal');const v=validCampaign(x);assert.deepEqual(v.product_discounts,product_discounts);assert.deepEqual(v.pix_product_discounts,pix_product_discounts);draft={...draft,...v};activation++;result={campaign:draft,saved:true,blocked:[]}}
    }else result={campaigns:draft.enabled?[draft]:[],reminders:[],products,christmas_draft:draft,christmas_combos,quantity_discount:{enabled:false,min_qty:4,bps:1000,scope:'products',product_ids:[]}};
   }else if(path==='store/campaign')result={campaign:null};
   else if(route.request().method()!=='GET'){await route.abort();throw Error('Non-fixture write forbidden: '+path)}
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
  });
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin?tab=campaigns');
  await page.getByRole('heading',{name:'Combos de Natal',exact:true}).waitFor({timeout:20000});
  assert.equal(await page.getByText('Oversized de R$ 59,90',{exact:true}).count(),2);
  await page.getByText('Situação: Desativada',{exact:true}).waitFor();
  assert.equal(await page.locator('input[aria-label$=" desconto"]').count(),16);
  assert.equal(await page.locator('input[aria-label$=" Pix"]').count(),16);
  for(const label of ['Tênis 1 desconto','Tênis 11 desconto','Relógio 12 Pix','Relógio 16 Pix'])assert.equal(await page.getByLabel(label,{exact:true}).inputValue(),'10');
  assert.match(await page.getByRole('heading',{name:'Combos de Natal'}).locator('..').innerText(),/199,90/);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);assert.equal(overflow,false,'document overflow '+width);
  await page.getByRole('button',{name:'Ativar campanha',exact:true}).click();
  await page.getByText('Situação: Ativa',{exact:true}).waitFor();
  assert.equal(activation,1);
  await page.getByRole('button',{name:'Desativar campanha',exact:true}).click();
  await page.getByText('Situação: Desativada',{exact:true}).waitFor();
  assert.equal(disable,1);
  await page.reload();
  await page.getByText('Situação: Desativada',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'Combos de Natal',exact:true}).waitFor();
  assert.equal(await page.getByLabel('Tênis 1 desconto',{exact:true}).inputValue(),'10');
  await page.getByRole('button',{name:'Ativar campanha',exact:true}).click();
  await page.getByText('Situação: Ativa',{exact:true}).waitFor();
  assert.equal(activation,2);
  assert.deepEqual(errors,[]);
  console.log('[natal.browser.qa] PASS '+width+'px: draft, exact discounts, activation, deactivation, reload and reactivation; fixture API only');
  await ctx.close();await browser.close();browser=null;
 }
}finally{await browser?.close();server.kill('SIGTERM')}
