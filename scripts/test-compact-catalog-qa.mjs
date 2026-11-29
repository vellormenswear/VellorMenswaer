import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {chromium as playwright} from 'playwright-core';
import chromium from '@sparticuz/chromium';
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='qa/catalogo-compacto-relogios-20261128'||!process.env.QA_COMPACT_DATABASE_URL)throw Error('Dedicated manual catalog QA required');
process.env.DATABASE_URL=process.env.QA_COMPACT_DATABASE_URL;
const {db,sql,transaction}=await import('../lib/db.js');
const {mutateSupplierListing,reviewSupplierListing,supplierListings}=await import('../lib/supplier-listings.js');
const {quoteCart}=await import('../lib/commerce.js');
const base='http://127.0.0.1:4183';let browser,server;
try{
 const marks=(await sql("SELECT p.category_id,p.supplier_id,u.id AS admin,s.user_id AS supplier_user FROM products p JOIN suppliers s ON s.id=p.supplier_id CROSS JOIN users u WHERE p.slug='qa-vellor-homologacao-20261125' AND u.email='qa-vellor-20261125-admin@example.invalid' AND s.status='active'")).rows;assert.equal(marks.length,1,'QA marker absent');const m=marks[0];
 const migration=await readFile(new URL('../db/027_manual_product_availability.sql',import.meta.url),'utf8');
 await transaction(async c=>{
  const before=(await c.query("SELECT v.id,v.sku,v.price_cents,v.supplier_available AND COALESCE(v.stock,0)>0 AS available FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.launch_archived_at IS NULL AND v.supplier_retired_at IS NULL AND v.stock_mode='quantity' ORDER BY v.id")).rows;
  await c.query(migration);
  const after=(await c.query("SELECT id,sku,price_cents,supplier_available AS available FROM product_variants WHERE id=ANY($1::uuid[]) ORDER BY id",[before.map(x=>x.id)])).rows;
  assert.deepEqual(after,before);
  assert.equal((await c.query("SELECT count(*)::int AS n FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.launch_archived_at IS NULL AND v.supplier_retired_at IS NULL AND v.stock_mode='quantity'")).rows[0].n,0);
  console.log('[manual.qa] PASS legacy conversion, exact availability and identifiers preserved, rows='+before.length);
 });
 const name='QA manual '+randomUUID(),supplier={id:m.supplier_id},user={id:m.supplier_user},admin={id:m.admin};
 const variant={key:randomUUID(),label:'Preto',sizes:['39'],cost_cents:6000,stock:null,stock_mode:'availability',supplier_available:true,reported_stock:999,preparation_days:2,delivery_days_min:5,delivery_days_max:15,image_url:'/product-images/sem-foto.svg'};
 const submit=await mutateSupplierListing(user,supplier,'submit',{name,description:'Manual QA',department:'masculino',category_id:m.category_id,request_id:randomUUID(),source_url:'https://example.invalid/no-external-call',variants:[variant,{...variant,key:randomUUID(),label:'Azul',sizes:['40'],supplier_available:false}]});
 assert.equal(submit.status,'pending');
 const pending=(await sql('SELECT variants FROM supplier_submissions WHERE id=$1',[submit.id])).rows[0].variants;
 assert.equal(pending.length,2);assert.ok(pending.every(v=>v.stock===null&&v.stock_mode==='availability'&&!Object.hasOwn(v,'reported_stock')));
 assert.equal((await sql('SELECT 1 FROM supplier_product_sources WHERE submission_id=$1',[submit.id])).rowCount,0);
 const reviewed=await reviewSupplierListing(admin,{id:submit.id,revision:submit.revision,decision:'approved',prices:Object.fromEntries(pending.map(v=>[v.sku,10000]))});
 const p=(await sql('SELECT id,slug FROM products WHERE name=$1',[name])).rows[0];assert.ok(p);
 const rows=(await sql('SELECT id,sku,label,sizes,stock_mode,stock,supplier_available,reported_stock FROM product_variants WHERE product_id=$1',[p.id])).rows;assert.equal(rows.length,2);assert.ok(rows.every(v=>v.stock===null&&v.stock_mode==='availability'&&v.reported_stock===null));
 const black=rows.find(v=>v.label==='Preto'),blue=rows.find(v=>v.label==='Azul');
 assert.equal((await quoteCart([{sku:black.sku,size:'39',qty:2}])).total_cents,20000);await assert.rejects(quoteCart([{sku:blue.sku,size:'40',qty:1}]),/indisponível/);
 assert.equal((await sql('SELECT 1 FROM supplier_product_sources WHERE product_id=$1',[p.id])).rowCount,0);
 const list=await supplierListings(supplier.id);assert.ok(list.some(x=>x.product_id===p.id));
 console.log('[manual.qa] PASS supplier submission, admin approval, boolean availability, no quantity, no source, cart respects selected variation');
 const tokens={};for(const [role,id] of [['admin',m.admin],['supplier',m.supplier_user]]){const t=randomBytes(32).toString('hex');tokens[role]=t;await sql("INSERT INTO sessions(user_id,token_hash,expires_at,user_agent) VALUES($1,$2,now()+interval '20 minutes','manual-catalog QA')",[id,createHash('sha256').update(t).digest('hex')]);}
 server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p','4183','-H','127.0.0.1'],{env:{...process.env,DATABASE_URL:process.env.QA_COMPACT_DATABASE_URL,SITE_URL:base},stdio:['ignore','ignore','pipe']});server.stderr.on('data',b=>{const s=String(b);if(!/postgresql:|DATABASE_URL|Bearer /.test(s))console.log('[manual.qa.server]',s.slice(0,250))});
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break}catch{}if(i===59)throw Error('server unavailable');await new Promise(r=>setTimeout(r,500));}
 const request=async(path,role,data)=>{const r=await fetch(base+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...(role?{Cookie:'pg_goston_sid='+tokens[role]}:{})},body:JSON.stringify(data)});return {status:r.status,body:await r.json()}};
 assert.equal((await request('/api/product-import','admin',{url:'https://example.invalid/item'})).status,410);
 const sync=await request('/api/supplier-stock-sync',null,{slug:p.slug});assert.equal(sync.status,200);assert.equal(sync.body.products.length,1);assert.equal(sync.body.products[0].sku,black.sku);
 const upd=await request('/api/suppliers/inventory','supplier',{variant_id:blue.id,stock_mode:'availability',available:true,reported_stock:123});assert.equal(upd.status,200,JSON.stringify(upd.body));
 assert.equal((await quoteCart([{sku:blue.sku,size:'40',qty:1}])).total_cents,10000);
 assert.equal((await sql('SELECT reported_stock FROM product_variants WHERE id=$1',[blue.id])).rows[0].reported_stock,null);
 await request('/api/suppliers/inventory','supplier',{variant_id:blue.id,stock_mode:'availability',available:false});
 browser=await playwright.launch({executablePath:await chromium.executablePath(),args:chromium.args.filter(x=>x!=='--single-process'),headless:true});


 // Quantity-discount verification on the explicitly identified QA database.
 {
  const {DEFAULT_QUANTITY_RULE}=await import('../lib/quantity-discount.mjs');
  const oldRule=(await sql("SELECT value FROM store_settings WHERE key='quantity_discount'")).rows[0]?.value;
  let couponId,campaignId;
  const adminRequest=async rule=>request('/api/admin/campaigns','admin',{action:'quantity_discount',rule});
  const restore=async()=>{if(oldRule===undefined)await sql("DELETE FROM store_settings WHERE key='quantity_discount'");else await sql("UPDATE store_settings SET value=$1 WHERE key='quantity_discount'",[JSON.stringify(oldRule)])};
  try{
   const disabled={...DEFAULT_QUANTITY_RULE,product_ids:[]};
   assert.equal((await adminRequest(disabled)).status,200);
   for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    const ctx=await browser.newContext({viewport});await ctx.addCookies([{name:'pg_goston_sid',value:tokens.admin,url:base,httpOnly:true,sameSite:'Lax'}]);
    const page=await ctx.newPage();
    try{
     await page.goto(base+'/admin',{waitUntil:'domcontentloaded'});
     await page.getByRole('button',{name:'Campanhas e Promoções',exact:true}).click();
     const panel=page.locator('section.card').filter({has:page.getByRole('heading',{name:'Desconto por quantidade',exact:true})});
     await panel.waitFor({state:'visible'});
     assert.equal(await panel.getByLabel('Quantidade mínima').inputValue(),'4');
     assert.equal(await panel.getByLabel('Desconto (%)').inputValue(),'10');
     await panel.getByLabel('Aplicar a').selectOption('products');
     const stored=(await sql("SELECT value FROM store_settings WHERE key='quantity_discount'")).rows[0].value;
     if(!stored.product_ids.includes(p.id)){
      await panel.getByLabel('Buscar produto por nome ou SKU').fill(black.sku);
      await panel.getByRole('button',{name:'Selecionar',exact:true}).click();
     }
     await panel.getByRole('checkbox').check();
     await panel.getByRole('button',{name:'Salvar alterações'}).click();
     await panel.getByRole('status').filter({hasText:'Desconto por quantidade salvo.'}).waitFor();
     const saved=(await sql("SELECT value FROM store_settings WHERE key='quantity_discount'")).rows[0].value;
     assert.deepEqual(saved,{enabled:true,min_qty:4,bps:1000,scope:'products',product_ids:[p.id]});
     const rect=await panel.boundingBox();assert.ok(rect&&rect.x>=0&&rect.x+rect.width<=viewport.width+2,'Painel excede a largura');
     await page.reload({waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Campanhas e Promoções',exact:true}).click();
     await panel.waitFor({state:'visible'});assert.equal(await panel.getByRole('checkbox').isChecked(),true);
     console.log('[quantity.qa] PASS admin settings saved/reloaded viewport='+viewport.width);
    }finally{await ctx.close()}
   }
   const active={...disabled,enabled:true,product_ids:[p.id]};
   assert.equal((await request('/api/admin/campaigns','supplier',{action:'quantity_discount',rule:active})).status,403);
   assert.equal((await request('/api/admin/campaigns',null,{action:'quantity_discount',rule:active})).status,401);
   assert.equal((await adminRequest({...active,min_qty:0})).status,400);
   assert.equal((await quoteCart([{sku:black.sku,size:'39',qty:3}])).total_cents,30000);
   const cart=[{sku:black.sku,size:'39',qty:4}];
   assert.equal((await quoteCart(cart)).total_cents,36000);
   assert.equal((await request('/api/suppliers/inventory','supplier',{variant_id:blue.id,stock_mode:'availability',available:true})).status,200);
   assert.equal((await quoteCart([{sku:black.sku,size:'39',qty:2},{sku:blue.sku,size:'40',qty:2}])).total_cents,36000);
   await request('/api/suppliers/inventory','supplier',{variant_id:blue.id,stock_mode:'availability',available:false});
   const code='QAQUANT'+randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
   couponId=(await sql("INSERT INTO coupons(code,discount_type,amount,active,created_by) VALUES($1,'percent',500,true,$2) RETURNING id",[code,m.admin])).rows[0].id;
   let q=await quoteCart(cart,code);assert.equal(q.total_cents,36000);assert.equal(q.coupon,null);
   await sql('UPDATE coupons SET amount=1500 WHERE id=$1',[couponId]);q=await quoteCart(cart,code);assert.equal(q.total_cents,34000);assert.equal(q.coupon.code,code);
   campaignId=(await sql("INSERT INTO store_campaigns(name,theme,starts_at,ends_at,enabled,decoration,pix_product_discounts,created_by) VALUES($1,'custom',now()-interval '1 minute',now()+interval '5 minutes',true,false,$2,$3) RETURNING id",['QA quantity pix '+randomUUID(),JSON.stringify({[p.id]:2000}),m.admin])).rows[0].id;
   q=await quoteCart(cart,code);assert.equal(q.total_cents,34000);assert.ok(q.pix_total_cents>=32000&&q.pix_total_cents<=32004);assert.equal(q.coupon.card_only,true);
   const pub=await request('/api/checkout/quote',null,{items:cart,coupon:code});assert.equal(pub.status,200);assert.equal(pub.body.quote.pix_total_cents,q.pix_total_cents);assert.ok(!('_quantity_rule' in pub.body.quote)&&!('product_id' in pub.body.quote.items[0]));
   // Invoke the actual reservation and reconciliation handlers in this process.
   // Provider responses are synthetic; no external requests or payment are made.
   const originalFetch=globalThis.fetch,keys=['SITE_URL','INFINITEPAY_API_KEY','INFINITEPAY_HANDLE','INFINITEPAY_CHECKOUT_ENABLED','STORE_OPEN_FOR_ORDERS'],oldEnv=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
   const address=(await sql("INSERT INTO addresses(user_id,recipient,cep,street,number,neighborhood,city,state) VALUES($1,'QA','00000000','QA','1','QA','QA','SP') RETURNING id",[m.admin])).rows[0].id;
   // The QA clone contains historical order numbers but its sequence is independent.
   // Align only this isolated fixture sequence before inserting simulated orders.
   await transaction(async c=>{
    await c.query('LOCK TABLE orders IN SHARE ROW EXCLUSIVE MODE');
    const seq=(await c.query("SELECT pg_get_serial_sequence('orders','order_number') AS name")).rows[0].name;
    assert.ok(seq,'QA order sequence not found');
    await c.query("SELECT setval($1::regclass,GREATEST(COALESCE((SELECT max(order_number) FROM orders),1),COALESCE(pg_sequence_last_value($1::regclass),1)),true)",[seq]);
   });
   let sent,paid,providerCalls=0;
   try{
    Object.assign(process.env,{SITE_URL:'https://qa.example.invalid',INFINITEPAY_API_KEY:'inchk_qa_synthetic_only_12345',INFINITEPAY_HANDLE:'qa-synthetic',INFINITEPAY_CHECKOUT_ENABLED:'true',STORE_OPEN_FOR_ORDERS:'true'});
    globalThis.fetch=async(url,init)=>{
     if(String(url)==='https://api.checkout.infinitepay.io/links'){sent=JSON.parse(init.body);providerCalls++;return new Response(JSON.stringify({url:'https://checkout.infinitepay.io/qa-synthetic'}),{status:200})}
     if(String(url)==='https://api.checkout.infinitepay.io/payment_check'){providerCalls++;return new Response(JSON.stringify(paid),{status:200})}
     throw Error('External fetch blocked in payment QA');
    };
    const {POST}=await import('../app/api/infinitepay/[action]/route.js');
    const {reconcileInfinitepayBatch}=await import('../lib/infinitepay-reconcile.js');
    const create=async(expectedTotal,expectedPix)=>POST(new Request('https://qa.example.invalid/api/infinitepay/checkout-create',{method:'POST',headers:{Origin:'https://qa.example.invalid','Content-Type':'application/json',Cookie:'pg_goston_sid='+tokens.admin},body:JSON.stringify({items:cart,coupon:code,address_id:address,idempotency_key:randomUUID(),expected_total_cents:expectedTotal,expected_pix_total_cents:expectedPix})}),{params:Promise.resolve({action:'checkout-create'})});
    const rejected=await create(q.total_cents+1,q.pix_total_cents);assert.equal(rejected.status,409);assert.equal(providerCalls,0);
    const result=await create(q.total_cents,q.pix_total_cents);const json=await result.json();assert.equal(result.status,201,JSON.stringify(json));assert.equal(providerCalls,1);
    assert.equal(sent.items.reduce((s,i)=>s+i.price*i.quantity,0),q.total_cents);assert.ok(sent.options.discounts.pix>0);
    const batches=(await sql('SELECT * FROM supplier_order_groups WHERE checkout_batch_id=$1',[json.checkout_id])).rows;
    assert.equal(batches[0].discount_cents,6000);assert.equal(batches[0].supplier_amount_cents,24000);
    assert.equal(batches[0].items_snapshot[0].quantity_coupon_card_only,true);
    paid={success:true,paid:true,amount:q.total_cents,paid_amount:q.pix_total_cents,capture_method:'pix'};
    const confirmed=await reconcileInfinitepayBatch(json.checkout_id,{transaction_nsu:'qa-'+randomUUID(),invoice_slug:'qa-'+randomUUID()});
    assert.equal(confirmed.result,'APPROVED');assert.equal((await sql('SELECT used_count FROM coupons WHERE id=$1',[couponId])).rows[0].used_count,0);
    const order=(await sql('SELECT o.total_cents,o.discount_cents,o.coupon_id,g.supplier_amount_cents FROM orders o JOIN supplier_order_groups g ON g.order_id=o.id WHERE g.checkout_batch_id=$1',[json.checkout_id])).rows[0];
    assert.equal(order.total_cents,q.pix_total_cents);assert.equal(order.discount_cents,40000-q.pix_total_cents);assert.equal(order.coupon_id,null);assert.equal(order.supplier_amount_cents,24000);
    // Same discount policy on card: the valid winning coupon is redeemed once.
    const card=await create(q.total_cents,q.pix_total_cents),cardJson=await card.json();assert.equal(card.status,201,JSON.stringify(cardJson));
    paid={success:true,paid:true,amount:q.total_cents,paid_amount:q.total_cents,capture_method:'credit_card'};
    const cardConfirmed=await reconcileInfinitepayBatch(cardJson.checkout_id,{transaction_nsu:'qa-'+randomUUID(),invoice_slug:'qa-'+randomUUID()});
    assert.equal(cardConfirmed.result,'APPROVED');assert.equal((await sql('SELECT used_count FROM coupons WHERE id=$1',[couponId])).rows[0].used_count,1);
    console.log('[quantity.qa] PASS actual reservation, mock card/Pix provider, reconciliation, exact supplier payout and coupon use, stale quote rejected');
   }finally{globalThis.fetch=originalFetch;for(const k of keys){if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k]}}
   console.log('[quantity.qa] PASS threshold, variants, admin authorization, real QA persistence, best coupon/Pix without stacking');
  }finally{
   if(campaignId)await sql('UPDATE store_campaigns SET enabled=false WHERE id=$1',[campaignId]);
   if(couponId)await sql('UPDATE coupons SET active=false WHERE id=$1',[couponId]);
   await restore();
  }
 }
 const tag='QA agrupado '+randomUUID();
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  for(const role of ['admin','supplier']){
   const ctx=await browser.newContext({viewport,deviceScaleFactor:1});await ctx.addCookies([{name:'pg_goston_sid',value:tokens[role],url:base,httpOnly:true,sameSite:'Lax'}]);
   const page=await ctx.newPage();const name=tag+' '+role+' '+viewport.width;let uploadCount=0;
   await page.route('**/api/'+(role==='admin'?'admin':'suppliers')+'/upload',async route=>{uploadCount++;await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({url:'https://example.invalid/qa-'+uploadCount+'.png'})})});
   await page.route('https://example.invalid/**',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64')}));
   await page.goto(base+(role==='admin'?'/admin':'/fornecedor'),{waitUntil:'domcontentloaded'});
   if(role==='admin'){await page.getByRole('button',{name:/^Produtos$/}).first().click();await page.getByRole('button',{name:/Novo produto/i}).first().click();}
   else{await page.getByRole('button',{name:/Novo anúncio/i}).first().click();}
   const grid=page.getByRole('group',{name:'Selecionar várias cores'});await grid.waitFor({state:'visible'});
   assert.equal(await page.getByRole('button',{name:/importar produto/i}).count(),0);
   await page.getByRole('textbox',{name:'Nome do produto',exact:true}).fill(name);
   const dept=role==='admin'?page.locator('#product-department'):page.locator('#listing-department');await dept.selectOption('masculino');
   // CategoryPicker uses a two-level selector. Choose known category by its option values.
   const clothing=(await sql("SELECT id FROM categories WHERE slug='vestuario' AND active")).rows[0];assert.ok(clothing);
   await page.getByLabel('Categoria principal',{exact:true}).selectOption(clothing.id);
   await grid.getByRole('button',{name:'Preto',exact:true}).click();
   await grid.getByRole('button',{name:'Branco',exact:true}).click();
   const blackClothes=page.getByRole('group',{name:'Disponibilidade — Preto',exact:true}),whiteClothes=page.getByRole('group',{name:'Disponibilidade — Branco',exact:true});
   await blackClothes.getByRole('button',{name:'Preto P — Indisponível',exact:true}).click();
   await whiteClothes.getByRole('button',{name:'Branco G — Indisponível',exact:true}).click();
   assert.equal(await blackClothes.getByRole('button',{name:'Preto G — Indisponível',exact:true}).getAttribute('aria-pressed'),'false');
   assert.equal(await whiteClothes.getByRole('button',{name:'Branco P — Indisponível',exact:true}).getAttribute('aria-pressed'),'false');
   await grid.getByRole('button',{name:'Preto',exact:true}).click();await grid.getByRole('button',{name:'Branco',exact:true}).click();
   await grid.getByRole('button',{name:'Sem variação de cor',exact:true}).click();
   assert.equal(await page.locator('[data-color-group]').count(),1);assert.equal(await page.locator('input[type=file]').count(),2);
   await grid.getByRole('button',{name:'Sem variação de cor',exact:true}).click();assert.equal(await page.locator('[data-color-group]').count(),0);
   const cats=(await sql('SELECT id,name,parent_id FROM categories WHERE id=$1',[m.category_id])).rows[0];
   const parent=String(cats.parent_id||cats.id),child=String(cats.id);
   const selectParent=page.locator('select').filter({has:page.locator('option[value="'+parent+'"]')}).first();await selectParent.selectOption(parent);
   if(parent!==child){const sub=page.locator('select').filter({has:page.locator('option[value="'+child+'"]')}).last();await sub.selectOption(child);}
   if(role==='admin'){const supplierName=(await sql('SELECT business_name FROM suppliers WHERE id=$1',[m.supplier_id])).rows[0].business_name;await page.getByRole('combobox',{name:'Fornecedor'}).click();await page.getByRole('option',{name:supplierName,exact:true}).click();}
   assert.equal(await grid.getByRole('button').count(),22);for(const color of ['Chumbo','Azul-marinho','Verde-militar','Estampado','Multicolorido'])assert.equal(await grid.getByRole('button',{name:color,exact:true}).count(),1);
   assert.equal(await page.locator('[data-color-group]').count(),0);await grid.getByRole('button',{name:'Preto',exact:true}).click();assert.equal(await page.locator('[data-color-group]').count(),1);await grid.getByRole('button',{name:'Azul',exact:true}).click();assert.equal(await page.locator('[data-color-group]').count(),2);
   assert.equal(await page.getByRole('group',{name:'Selecionar vários tamanhos'}).count(),0);assert.equal(await page.getByRole('button',{name:/^Gerar .*variações$/}).count(),0);
   const preto=page.getByRole('group',{name:'Disponibilidade — Preto',exact:true}),azul=page.getByRole('group',{name:'Disponibilidade — Azul',exact:true});
   await preto.getByRole('button',{name:'Preto 39 — Indisponível',exact:true}).click();await preto.getByRole('button',{name:'Preto 40 — Indisponível',exact:true}).click();
   await azul.getByRole('button',{name:'Azul 41 — Indisponível',exact:true}).click();await azul.getByRole('button',{name:'Azul 42 — Indisponível',exact:true}).click();
   assert.equal(await azul.getByRole('button',{name:'Azul 39 — Indisponível',exact:true}).getAttribute('aria-pressed'),'false');assert.equal(await preto.getByRole('button',{name:'Preto 41 — Indisponível',exact:true}).getAttribute('aria-pressed'),'false');
   assert.equal(await page.locator('input[type=file]').count(),4);
   const panel=page.locator('[data-grouped-variants]');assert.equal(await panel.locator('[data-color-group]').count(),2);assert.equal(await panel.locator('input[type=file]').count(),4);assert.equal(await panel.locator('input[inputmode=decimal]:visible').count(),role==='admin'?2:1);
   const cost=role==='admin'?'Preço de custo (R$)':'Preço do fornecedor (R$)';
   await panel.getByRole('textbox',{name:cost+' — Todas as variações',exact:true}).fill('60,00');
   if(role==='admin'){const sale=panel.getByRole('textbox',{name:'Preço de venda (R$) — Todas as variações',exact:true});assert.equal(await sale.getAttribute('placeholder'),'120,00');assert.equal(await sale.inputValue(),'');await sale.fill('100,00');const costInput=panel.getByRole('textbox',{name:cost+' — Todas as variações',exact:true});await costInput.fill('50,25');assert.equal(await sale.getAttribute('placeholder'),'100,50');assert.equal(await sale.inputValue(),'100,00');await costInput.fill('60,00');}
   await panel.getByRole('button',{name:'Preço por variação',exact:true}).click();
   await panel.getByRole('textbox',{name:cost+' — Azul',exact:true}).fill('65,00');
   if(role==='admin'){const sale=panel.getByRole('textbox',{name:'Preço de venda (R$) — Azul',exact:true}),blackSale=panel.getByRole('textbox',{name:'Preço de venda (R$) — Preto',exact:true});assert.equal(await sale.getAttribute('placeholder'),'130,00');assert.equal(await blackSale.getAttribute('placeholder'),'120,00');await sale.fill('');assert.equal(await sale.inputValue(),'');await sale.fill('110,00');}
   const file={name:'qa.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64')};
   await panel.getByLabel('Adicionar foto — Preto',{exact:true}).setInputFiles(file);await panel.getByAltText('Foto — Preto',{exact:true}).waitFor({state:'visible'});
   await panel.getByLabel('Adicionar foto — Azul',{exact:true}).setInputFiles(file);await panel.getByAltText('Foto — Azul',{exact:true}).waitFor({state:'visible'});
   await panel.getByLabel('Adicionar verso — Preto',{exact:true}).setInputFiles(file);await panel.getByAltText('Verso — Preto',{exact:true}).waitFor({state:'visible'});
   await panel.getByLabel('Adicionar verso — Azul',{exact:true}).setInputFiles(file);await panel.getByAltText('Verso — Azul',{exact:true}).waitFor({state:'visible'});
   assert.equal(uploadCount,4);
   await panel.getByRole('button',{name:'Preto 40 — Disponível',exact:true}).click();assert.equal(await panel.getByRole('button',{name:'Preto 40 — Indisponível',exact:true}).getAttribute('aria-pressed'),'false');
   assert.equal(await panel.getByRole('button',{name:'Preto 39 — Disponível',exact:true}).getAttribute('aria-pressed'),'true');
   const box=await panel.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=viewport.width+1);
   const actual=await panel.getByRole('button',{name:'Preço por variação',exact:true}).evaluate(el=>getComputedStyle(el).backgroundImage);assert.equal(actual,'none');const action=page.getByRole('button',{name:role==='admin'?'Salvar produto':'Enviar para aprovação',exact:true});assert.match(await action.evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/);const uploadBox=await panel.getByLabel('Adicionar foto — Preto',{exact:true}).boundingBox();assert.ok(uploadBox.width<=102&&Math.abs(uploadBox.width-uploadBox.height)<=3);const sizeBox=await panel.getByRole('button',{name:'Preto 39 — Disponível',exact:true}).boundingBox();assert.ok(sizeBox.width<=80);
   const request=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith(role==='admin'?'/api/admin/product-listing':'/api/suppliers/submit'));
   await page.getByRole('button',{name:role==='admin'?'Salvar produto':'Enviar para aprovação',exact:true}).click();
   const response=await request;assert.equal(response.status(),role==='admin'?200:201,JSON.stringify(await response.json()).slice(0,500));const saved=await response.json();
   const values=role==='admin'?(await sql('SELECT label,sizes,sku,primary_image_url AS image_url,supplier_cost_cents AS cost_cents,price_cents,supplier_available FROM product_variants WHERE product_id=$1',[saved.id])).rows:(await sql('SELECT variants FROM supplier_submissions WHERE id=$1',[saved.id])).rows[0].variants;
   assert.equal(values.length,3);assert.equal(new Set(values.map(v=>v.sku)).size,3);assert.deepEqual(values.map(v=>v.label+' '+v.sizes[0]).sort(),['Azul 41','Azul 42','Preto 39']);for(const v of values){assert.equal(v.image_url,v.label==='Preto'?'https://example.invalid/qa-1.png':'https://example.invalid/qa-2.png');assert.equal(v.cost_cents,v.label==='Preto'?6000:6500);assert.equal(v.supplier_available,true);if(role==='admin')assert.equal(v.price_cents,v.label==='Preto'?10000:11000);}
   if(role==='supplier')assert.ok(values.every(v=>v.back_image_url===(v.label==='Preto'?'https://example.invalid/qa-3.png':'https://example.invalid/qa-4.png')));
   if(role==='admin'){const backs=(await sql("SELECT v.label,i.url FROM product_images i JOIN product_variants v ON v.id=i.variant_id WHERE i.product_id=$1 AND i.alt='VELLOR:VERSO'",[saved.id])).rows;assert.equal(backs.length,3);assert.ok(backs.every(v=>v.url===(v.label==='Preto'?'https://example.invalid/qa-3.png':'https://example.invalid/qa-4.png')));}
   if(role==='admin'){const cover=(await sql('SELECT url FROM product_images WHERE product_id=$1 AND variant_id IS NULL ORDER BY sort_order,created_at DESC LIMIT 1',[saved.id])).rows[0];assert.equal(cover?.url,'https://example.invalid/qa-1.png');const product=(await sql('SELECT slug FROM products WHERE id=$1',[saved.id])).rows[0];const cat=await(await fetch(base+'/api/catalog?slug='+product.slug)).json();assert.ok(cat.products.every(v=>v.model_cover_url===cover.url));}
   console.log('[grouped.qa.visual]',JSON.stringify({role,viewport,groups:2,uploads:uploadCount,variants:values.length,clothingIndependent:true,singlePhoto:true,gradient:actual}));
   await ctx.close();
  }
 }
 console.log('[grouped.qa] PASS desktop/mobile both roles, unique/color prices, front and back per color, independent size availability, independent color-size selection and real saves');
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,deviceScaleFactor:1});
  await ctx.addCookies([{name:'pg_goston_sid',value:tokens.admin,url:base,httpOnly:true,sameSite:'Lax'}]);
  const page=await ctx.newPage();
  // Use an approved seasonal theme response, without changing real campaign configuration.
  await page.route('**/api/store/campaign',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({campaign:{theme:'natal',decoration:true,intensity:'discreta'},revision:'qa'})}));
  await page.goto(base+'/admin',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Produtos',exact:true}).first().click();
  await page.getByRole('button',{name:'Pendentes',exact:true}).click();
  const name=tag+' supplier '+viewport.width;
  const heading=page.getByText(name,{exact:true});
  await heading.waitFor({state:'visible'});
  const card=heading.locator('xpath=../..');
  const groups=card.locator('[data-color-group]');
  assert.equal(await groups.count(),2);assert.equal(await card.getByAltText('Verso — Preto',{exact:true}).count(),1);assert.equal(await card.getByAltText('Verso — Azul',{exact:true}).count(),1);
  const black=groups.filter({has:page.getByText('Preto',{exact:true})});
  const blue=groups.filter({has:page.getByText('Azul',{exact:true})});
  assert.equal(await black.getByText('Indisponível',{exact:true}).count(),0);assert.equal(await black.getByText('Disponível',{exact:true}).count(),1);
  assert.equal(await blue.getByText('Disponível',{exact:true}).count(),2);
  const mode=card.getByRole('button',{name:'Preço único',exact:true});
  await mode.waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('.vll-layout-content')?.dataset.season==='natal');
  assert.equal(await mode.evaluate(el=>getComputedStyle(el).backgroundImage),'none');const gradient=await card.getByRole('button',{name:'APROVAR E PUBLICAR',exact:true}).evaluate(el=>getComputedStyle(el).backgroundImage);
  assert.equal(gradient,'linear-gradient(90deg, rgb(16, 59, 44) 0%, rgb(48, 37, 42) 50%, rgb(102, 32, 43) 100%)');
  await card.getByRole('textbox',{name:'Preço VELLOR (R$) — Todas as variações',exact:true}).fill('100,00');
  await card.getByRole('button',{name:'Preço por variação',exact:true}).click();
  await card.getByRole('textbox',{name:'Preço VELLOR (R$) — Azul',exact:true}).fill('110,00');
  assert.equal(await black.getByRole('textbox',{name:'Preço VELLOR (R$) — Preto',exact:true}).inputValue(),'100,00');
  for(const group of await groups.all()){const box=await group.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=viewport.width+1);}
  const response=page.waitForResponse(r=>r.url().endsWith('/api/suppliers/admin-review')&&r.request().method()==='POST');
  await card.getByRole('button',{name:'APROVAR E PUBLICAR',exact:true}).click();
  const r=await response;assert.equal(r.status(),200,JSON.stringify(await r.json()).slice(0,400));
  const product=(await sql('SELECT id,slug FROM products WHERE name=$1',[name])).rows[0];assert.ok(product);
  const rows=(await sql('SELECT label,sizes,sku,price_cents,supplier_cost_cents,primary_image_url,supplier_available FROM product_variants WHERE product_id=$1',[product.id])).rows;
  assert.equal(rows.length,3);assert.equal(new Set(rows.map(v=>v.sku)).size,3);assert.deepEqual(rows.map(v=>v.label+' '+v.sizes[0]).sort(),['Azul 41','Azul 42','Preto 39']);
  for(const v of rows){assert.equal(v.price_cents,v.label==='Preto'?10000:11000);assert.equal(v.supplier_cost_cents,v.label==='Preto'?6000:6500);assert.equal(v.primary_image_url,v.label==='Preto'?'https://example.invalid/qa-1.png':'https://example.invalid/qa-2.png');assert.equal(v.supplier_available,true);}
  const catalog=await(await fetch(base+'/api/catalog?slug='+product.slug)).json();
  assert.equal(catalog.products.length,3);assert.equal(new Set(catalog.products.map(v=>v.slug)).size,1);assert.ok(catalog.products.every(v=>v.model_cover_url==='https://example.invalid/qa-1.png'));assert.ok(catalog.products.every(v=>v.back_image_url===(v.variant==='Preto'?'https://example.invalid/qa-3.png':'https://example.invalid/qa-4.png')));
  const shop=await ctx.newPage();await shop.route('https://example.invalid/**',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64')}));
  await shop.goto(base+'/produtos',{waitUntil:'domcontentloaded'});
  const item=shop.locator('.card').filter({has:shop.getByText(name,{exact:true})});
  await item.waitFor({state:'visible'});
  const front=item.locator('.photo img:not(.vellor-back-photo)'),back=item.locator('.vellor-back-photo');
  await back.scrollIntoViewIfNeeded();await shop.waitForFunction(el=>el.classList.contains('back-loaded'),await back.elementHandle());
  assert.equal(await front.getAttribute('src'),'https://example.invalid/qa-1.png');assert.equal(await back.getAttribute('src'),'https://example.invalid/qa-3.png');
  if(viewport.width>760){await item.locator('.photo-wrap').hover();await shop.waitForFunction(el=>Number(getComputedStyle(el).opacity)===1,await back.elementHandle());}
  else {await item.locator('.photo').evaluate(el=>{const t=(x)=>new Touch({identifier:1,target:el,clientX:x,clientY:100});el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[t(100)]}));el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,changedTouches:[t(30)]}));});assert.equal(await item.locator('.photo').evaluate(el=>el.classList.contains('show-back')),true);}
  await item.getByRole('button',{name:'Ver detalhes',exact:false}).click();
  await shop.locator('#detail .detail-gallery button[title="Verso"]').click();assert.equal(await shop.locator('#detail .detail-photo img').getAttribute('src'),'https://example.invalid/qa-3.png');
  await shop.locator('#detail').getByRole('button',{name:'Azul',exact:true}).click();assert.equal(await shop.locator('#detail .detail-photo img').getAttribute('src'),'https://example.invalid/qa-2.png');
  await shop.locator('#detail .detail-gallery button[title="Verso"]').click();assert.equal(await shop.locator('#detail .detail-photo img').getAttribute('src'),'https://example.invalid/qa-4.png');await shop.close();
  console.log('[front.back.qa] PASS card cover, hover/swipe and selected color, viewport='+viewport.width);
  console.log('[grouped.qa.review]',JSON.stringify({viewport,groups:2,variants:rows.length,publicModelCount:1,gradient}));
  await ctx.close();
 }
 console.log('[grouped.qa] PASS real admin review and seasonal gradient in desktop/mobile, one published product');
 const watchCat=(await sql("SELECT id,parent_id FROM categories WHERE slug='relogios-classicos' AND active")).rows[0];assert.ok(watchCat);
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  for(const role of ['admin','supplier']){
   const ctx=await browser.newContext({viewport});await ctx.addCookies([{name:'pg_goston_sid',value:tokens[role],url:base,httpOnly:true,sameSite:'Lax'}]);
   const page=await ctx.newPage(),name=tag+' relogio '+role+' '+viewport.width;
   await page.goto(base+(role==='admin'?'/admin':'/fornecedor'),{waitUntil:'domcontentloaded'});
   if(role==='admin'){await page.getByRole('button',{name:'Produtos',exact:true}).first().click();await page.getByRole('button',{name:/Novo produto/i}).first().click();}
   else await page.getByRole('button',{name:/Novo anúncio/i}).first().click();
   await page.getByRole('textbox',{name:'Nome do produto',exact:true}).fill(name);
   await (role==='admin'?page.locator('#product-department'):page.locator('#listing-department')).selectOption('masculino');
   await page.locator('select').filter({has:page.locator('option[value="'+watchCat.parent_id+'"]')}).first().selectOption(watchCat.parent_id);
   await page.locator('select').filter({has:page.locator('option[value="'+watchCat.id+'"]')}).last().selectOption(watchCat.id);
   if(role==='admin'){const supplierName=(await sql('SELECT business_name FROM suppliers WHERE id=$1',[m.supplier_id])).rows[0].business_name;await page.getByRole('combobox',{name:'Fornecedor'}).click();await page.getByRole('option',{name:supplierName,exact:true}).click();}
   const colors=page.getByRole('group',{name:'Selecionar várias cores'});await colors.getByRole('button',{name:'Prata / Preto',exact:true}).click();await colors.getByRole('button',{name:'Dourado / Azul',exact:true}).click();
   assert.equal(await colors.getByRole('button').count(),27);
   assert.equal(await colors.getByText('Cores únicas',{exact:true}).count(),1);assert.equal(await colors.getByText('Combinações de cores',{exact:true}).count(),1);
   for(const name of ['Prata / Preto','Dourado / Azul']){const button=colors.getByRole('button',{name,exact:true});const swatch=button.locator('.vll-color-swatch');assert.match(await swatch.evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/);const box=await button.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=viewport.width+1);}
   assert.equal(await page.getByRole('group',{name:'Selecionar vários tamanhos'}).count(),0);
   assert.equal(await page.getByRole('textbox',{name:'Outro tamanho',exact:true}).count(),0);
   assert.equal(await colors.getByRole('button',{name:'Prata / Preto',exact:true}).evaluate(el=>getComputedStyle(el).backgroundImage),'none');
   assert.equal(await page.getByRole('button',{name:/^Gerar .*variações$/}).count(),0);
   const panel=page.locator('[data-grouped-variants]');assert.equal(await panel.locator('[data-color-group]').count(),2);
   assert.equal(await panel.getByRole('button',{name:'Prata / Preto Único — Disponível',exact:true}).count(),1);
   assert.equal(await panel.getByRole('button',{name:'Dourado / Azul Único — Disponível',exact:true}).count(),1);
   assert.equal(await panel.locator('input[type=file]').count(),4);assert.equal(await panel.getByText('URL da imagem (opcional)',{exact:true}).count(),0);
   const cost=role==='admin'?'Preço de custo (R$)':'Preço do fornecedor (R$)';
   await panel.getByRole('textbox',{name:cost+' — Todas as variações',exact:true}).fill('70,00');
   if(role==='admin')await panel.getByRole('textbox',{name:'Preço de venda (R$) — Todas as variações',exact:true}).fill('125,00');
   // A fixture upload verifies the existing handler without using production storage.
   const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64');
   await page.route('**/api/'+(role==='admin'?'admin':'suppliers')+'/upload',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({url:'/product-images/sem-foto.svg'})}));
   for(const color of ['Prata / Preto','Dourado / Azul']){await panel.getByLabel('Adicionar foto — '+color,{exact:true}).setInputFiles({name:'qa.png',mimeType:'image/png',buffer:png});await panel.getByAltText('Foto — '+color,{exact:true}).waitFor({state:'visible'});}
   const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith(role==='admin'?'/api/admin/product-listing':'/api/suppliers/submit'));
   await page.getByRole('button',{name:role==='admin'?'Salvar produto':'Enviar para aprovação',exact:true}).click();
   const r=await response;assert.equal(r.status(),role==='admin'?200:201,JSON.stringify(await r.json()).slice(0,500));const saved=await r.json();
   const values=role==='admin'?(await sql('SELECT label,sizes,sku FROM product_variants WHERE product_id=$1',[saved.id])).rows:(await sql('SELECT variants FROM supplier_submissions WHERE id=$1',[saved.id])).rows[0].variants;
   assert.equal(values.length,2);assert.ok(values.every(v=>v.sizes.length===1&&v.sizes[0]==='ÚNICO'));
   let product=role==='admin'?(await sql('SELECT id,slug FROM products WHERE id=$1',[saved.id])).rows[0]:null;
   if(role==='supplier'){await reviewSupplierListing(admin,{id:saved.id,revision:saved.revision,decision:'approved',prices:Object.fromEntries(values.map(v=>[v.sku,12500]))});product=(await sql('SELECT id,slug FROM products WHERE name=$1',[name])).rows[0];}
   const catalog=await(await fetch(base+'/api/catalog?slug='+product.slug)).json();assert.equal(catalog.products.length,2);assert.equal(new Set(catalog.products.map(v=>v.slug)).size,1);assert.ok(catalog.products.every(v=>!v.back_image_url));
   const quote=await quoteCart([{sku:values[0].sku,size:'ÚNICO',qty:1}]);assert.equal(quote.total_cents,12500);
   console.log('[compact.qa.watch]',JSON.stringify({role,viewport,colors:values.map(v=>v.label),sizes:values.map(v=>v.sizes),publicModels:1,quote:quote.total_cents}));
   await ctx.close();
  }
 }
 console.log('[compact.qa] PASS watch-specific palette, unique size, both editors, actual persistence, approval and cart quote');



}finally{await browser?.close().catch(()=>{});server?.kill('SIGTERM');await db().end()}
