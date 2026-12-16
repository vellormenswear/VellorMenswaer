import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root=process.cwd();
const read=x=>fs.readFileSync(path.join(root,x),'utf8');
const storefront=read('public/vellor-approved.js');
const source=storefront.slice(storefront.indexOf('async function goCheckout(){'),storefront.indexOf('function applyCoupon(){'));
assert.ok(source.startsWith('async function goCheckout()'));

async function attempt(user,fetchOk=true,available=true,verified=true){
 let destination='',stored=0;
 const button={disabled:false,setAttribute(){},removeAttribute(){}};
 const context={tr(){},ts(){},te(){},trOk(){},trError(){},cart:[{sku:'ITEM-1',qty:1}],catalogLoaded:true,catalogVerified:verified,catalogFailed:false,bySku(){return available?{sku:'ITEM-1'}:undefined},save(){stored++},document:{getElementById(){return button}},window:{location:{assign(v){destination=v}}},fetch:async()=>({ok:fetchOk,json:async()=>({user})})};
 vm.runInNewContext(source,context);
 await vm.runInNewContext('goCheckout()',context);
 return {destination,stored,button};
}

test('checkout envia visitante sem login para cadastro/login mantendo o carrinho',async()=>{
 const result=await attempt(null);
 assert.equal(result.destination,'/conta?next=%2Ffinalizar');
 assert.equal(result.stored,1);
 assert.equal(result.button.disabled,false);
});
test('checkout envia cliente já autenticado diretamente para finalizar',async()=>{
 assert.equal((await attempt({role:'customer'})).destination,'/finalizar');
});
test('falha na verificação envia primeiro ao login, nunca ao checkout',async()=>{
 assert.equal((await attempt(null,false)).destination,'/conta?next=%2Ffinalizar');
 assert.ok(read('app/finalizar/page.jsx').includes("window.location.replace('/conta?next='+encodeURIComponent(destination))"));
 assert.ok(read('app/api/infinitepay/[action]/route.js').includes('await requireUser(req)'));
});
test('comprar agora usa checkout isolado que verifica sessão; adicionar ao carrinho não exige login',()=>{
 let destination='';const context={tr(){},window:{location:{assign(v){destination=v}}}};vm.runInNewContext(source+';goDirectCheckout()',context);assert.equal(destination,'/finalizar?buy=1');
 assert.match(storefront,/closeProduct\(\);goDirectCheckout\(\);return/);assert.match(storefront,/closeProduct\(\);openCart\(\)/);
 assert.match(read('app/finalizar/page.jsx'),/fetch\('\/api\/auth\/me'/);
});
test('login e registro retomam checkout após sessão criada, com destino fixo interno',()=>{
 const account=read('app/conta/page.jsx');
 const start=account.indexOf('const checkoutDestination='),end=account.indexOf('const returnToCheckout=',start);assert.ok(start>=0&&end>start);
 for(const [next,expected] of [['/finalizar','/finalizar'],['/finalizar?buy=1','/finalizar?buy=1'],['https://example.invalid',null],['//example.invalid',null]]){const context={URLSearchParams,window:{location:{search:'?next='+encodeURIComponent(next)}}};assert.equal(vm.runInNewContext(account.slice(start,end)+';checkoutDestination()',context),expected);}
 assert.ok(account.includes("window.location.replace(checkoutDestination())"));
 assert.ok(account.includes("if(['register','login'].includes(a))"));
});
test('Inter carrega com fonte variável sem alterar tamanhos CSS da última versão',()=>{
 const styles=[read('public/vellor-approved.css'),read('app/globals.css')];
 for(const css of styles)assert.ok(css.includes('font-optical-sizing:auto'));
 assert.ok(styles[1].includes('fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap'));
 assert.match(read('public/vitrine.html'),/href="https:\/\/fonts\.googleapis\.com\/css2\?family=Inter:wght@100\.\.900&amp;display=swap" rel="stylesheet"/);
 assert.ok(read('public/vitrine.html').includes('fonts.gstatic.com'));
});

test('checkout não redireciona se o produto deixou de estar disponível',async()=>{const result=await attempt({role:'customer'},true,false);assert.equal(result.destination,'');assert.equal(result.stored,0)});

test('checkout bloqueia catálogo restaurado até verificar dados atuais',async()=>{const result=await attempt({role:'customer'},true,true,false);assert.equal(result.destination,'');assert.equal(result.stored,0);});
