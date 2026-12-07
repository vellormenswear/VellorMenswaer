import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../public/vellor-approved.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../public/vitrine.html',import.meta.url),'utf8');
const section=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b)};
const roots=[{slug:'relogios',name:'Relógios',parent_slug:null},{slug:'classicos',parent_slug:'relogios'},{slug:'vestuario',name:'Vestuário',parent_slug:null},{slug:'camisetas',parent_slug:'vestuario'},{slug:'calcados',name:'Calçados',parent_slug:null}];
const make=(slug,category_slug,parent_slug,props={})=>({slug,sku:slug,category_slug,parent_slug,department:'masculino',price_brl:100,regular_price_brl:100,variant:'Preto',sizes:['M'],image_url:'/foto.jpg',...props});
const pix=make('pix','classicos','relogios',{pix_price_brl:90});
const sale=make('sale','camisetas','vestuario',{price_brl:80,promotion_discount_cents:2000});
const full=make('full','classicos','relogios');
const unavailable=make('unavailable','calcados','calcados',{pix_price_brl:90,stock_unavailable:true});
const women=make('women','camisetas','vestuario',{pix_price_brl:90,department:'feminino'});
function fixture(opts={}){
 const models=opts.models||[pix,sale,full,unavailable,women],fields={search:'',color:'',size:'', 'max-price':'',sort:'featured',...opts.fields};
 const ctx=vm.createContext({models,categoryTree:roots,categoryTreeReady:true,department:opts.department||null,promotionView:opts.promotionView??true,promotionCategory:opts.promotionCategory||'',active:opts.active||'Todos',selectedStyle:null,document:{getElementById:id=>({value:fields[id]})},htmlEsc:String,normalize:s=>String(s).toLowerCase(),slugOf:s=>s,available:v=>v.stock_unavailable!==true&&Number.isFinite(v.price_brl)&&!!v.image_url,groupFor:p=>opts.groups?.[p.slug]||[p],departmentMatches:p=>!opts.department||p.department===opts.department,categoryForSearch:s=>roots.some(c=>c.slug===s)?s:null,productMatchesSearch:()=>true,styleMatches:()=>true,sizesFor:v=>v.sizes});
 vm.runInContext(section('function categoryKeys','function browseCategory')+section('function hasPublicPromotion','function selectFeatured'),ctx);
 return (expr)=>vm.runInContext(expr,ctx);
}
test('storefront JavaScript parses and public promotion entry is linked',()=>{
 assert.doesNotThrow(()=>new vm.Script(source));
 assert.match(html,/href="\/promocoes" data-promotion-link/);
 assert.match(source,/<a class="vellor-menu-trigger[^\n]+categoryUrl\(root.slug,'todos',menuDepartment\)/);
 assert.match(source,/class="vellor-menu-toggle"[^\n]+aria-expanded="false"/);
 assert.match(source,/pointerover/);
 assert.match(source,/categoryUrl\(root.slug,c.slug,menuDepartment\)/);
});
test('promotion list includes actual public Pix and campaign discounts, not regular or unavailable items',()=>{
 const run=fixture();
 assert.equal(run('modelsSorted().map(p=>p.slug).join(",")'),'pix,sale,women');
 assert.equal(run('promotionRoots().map(c=>c.slug).join(",")'),'relogios,vestuario');
 assert.match(run('promotionSavingsLabel(models[0])'),/10% de desconto no Pix/);
 assert.match(run('promotionSavingsLabel(models[1])'),/20% de desconto/);
});
test('category and department scopes, normal catalog, and removed discounts',()=>{
 assert.equal(fixture({department:'masculino',promotionCategory:'relogios'})('modelsSorted().map(p=>p.slug).join(",")'),'pix');
 assert.equal(fixture({promotionView:false,active:'relogios'})('modelsSorted().map(p=>p.slug).join(",")'),'pix,full');
 assert.equal(fixture({promotionView:false,active:'classicos'})('modelsSorted().map(p=>p.slug).join(",")'),'pix,full');
 assert.equal(fixture({models:[full]})('modelsSorted().length'),0);
});
test('discounted variant is selected and max-price respects the Pix price',()=>{
 const base=make('multi','classicos','relogios'),discount={...base,sku:'promo',price_brl:120,regular_price_brl:120,pix_price_brl:84};
 const run=fixture({models:[base],groups:{multi:[base,discount]},fields:{'max-price':'90'}});
 assert.equal(run('modelsSorted()[0].displaySku'),'promo');
 assert.equal(run('modelsSorted()[0].sortPrice'),84);
 assert.equal(run('modelsSorted()[0].low'),120);
});
