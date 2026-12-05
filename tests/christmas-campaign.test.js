import test from 'node:test';
import assert from 'node:assert/strict';
import {CHRISTMAS_CAMPAIGN_ID,parseChristmasFamilies,christmasCombosDiscount,readChristmasFamilies} from '../lib/christmas-campaign.mjs';
import {DEFAULT_QUANTITY_RULE,planQuantityDiscount} from '../lib/quantity-discount.mjs';
const shirt='11111111-1111-4111-8111-111111111111',hood='22222222-2222-4222-8222-222222222222',excluded='33333333-3333-4333-8333-333333333333',watch='44444444-4444-4444-8444-444444444444';
const draft={campaign_id:CHRISTMAS_CAMPAIGN_ID,scope_status:'approved_oversized_regular_5990_only',families:[{product_ids:[shirt],unit_cents:5990,tiers:[{quantity:4,total_cents:19990},{quantity:2,total_cents:10990}]},{product_ids:[hood],unit_cents:11190,tiers:[{quantity:2,total_cents:19990}]}]};
const families=parseChristmasFamilies(draft),rule={...DEFAULT_QUANTITY_RULE,enabled:true,legacy_enabled:false,christmas_combos:families};
const item=(id,qty,price,cost,pix=price)=>({product_id:id,qty,unit_cents:price,line_cents:qty*price,cost_cents:cost,pix_unit_cents:pix});
const group=(supplier_id,items)=>({supplier_id,items,subtotal:items.reduce((n,i)=>n+i.line_cents,0),cost:items.reduce((n,i)=>n+i.qty*i.cost_cents,0)});
const s=(n)=>item(shirt,n,5990,3403),h=(n)=>item(hood,n,11190,6648);
test('Natal: 2 e 4 Oversized de 59,90, 2 Hoodies e unidades excedentes',()=>{
 for(const [n,total] of [[1,5990],[2,10990],[3,16980],[4,19990],[5,25980],[6,30980],[8,39980]])assert.equal(planQuantityDiscount([group('a',[s(n)])],rule).groups[0].total,total);
 assert.equal(planQuantityDiscount([group('a',[h(2)])],rule).groups[0].total,19990);
 assert.equal(planQuantityDiscount([group('a',[s(4),h(2)])],rule).groups[0].total,39980);
});
test('Oversized de 77,90 não entra e preço alterado não ativa combo de 59,90',()=>{
 assert.equal(planQuantityDiscount([group('a',[item(excluded,4,7790,5434)])],rule).discount_cents,0);
 assert.equal(planQuantityDiscount([group('a',[item(shirt,4,7790,5434)])],rule).discount_cents,0);
 assert.equal(planQuantityDiscount([group('a',[s(2),item(excluded,2,7790,5434)])],rule).discount_cents,990);
});
test('desativação não aplica combos; preserva regra anterior e exclusão afiliado',()=>{
 assert.equal(planQuantityDiscount([group('a',[s(4)])],{...rule,enabled:false}).discount_cents,0);
 assert.equal(planQuantityDiscount([group('a',[s(4)])],{...DEFAULT_QUANTITY_RULE}).discount_cents,0);
});
test('combo de roupa não consome Pix independente de relógio de outro fornecedor',()=>{
 const p=planQuantityDiscount([group('clothes',[s(4)]),group('watch',[item(watch,1,19990,10600,17991)])],rule);
 assert.equal(p.discount_cents,3970);
 assert.equal(p.groups[0].total,19990);assert.equal(p.groups[1].total,19990);
 assert.ok(p.pix_total_cents<=39980-1990&&p.pix_total_cents>=39980-1999);
});
test('consulta exige campanha ativa e escopo autorizado',async()=>{
 assert.deepEqual(await readChristmasFamilies(async(q,p)=>{assert.match(q,/c.enabled AND c.starts_at<=now/);assert.equal(p[1],CHRISTMAS_CAMPAIGN_ID);return {rows:[]}}),[]);
 assert.throws(()=>parseChristmasFamilies({...draft,families:[{...draft.families[0],unit_cents:7790},draft.families[1]]}));
 assert.deepEqual(await readChristmasFamilies(async()=>({rows:[{value:draft}]})),families);
});
