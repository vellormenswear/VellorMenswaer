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

import {campaignApprovedPrice,promotionalPrice,promoGroupSafe} from '../lib/campaign-pricing.mjs';
test('10% autorizado para os 11 tênis: exceção à estimativa somente neste Natal e nos valores aprovados',()=>{
 const prices=[["6849e30d-d780-4343-9a11-3b7a08f79b67",59990,44999],["9fa9216e-3de5-4e51-9a53-b61941dae55f",59990,44999],["39d90deb-74f4-483d-8398-33e5de36eb8a",63990,49999],["71cb4044-dd40-4bbd-a646-29ea5d0ec98c",46990,32998],["88742eee-c04c-463a-a380-e91fe921e9f9",51990,37999],["67c198c5-08cd-4bb6-88ad-731f7e0d954d",48990,35061],["5284f9d9-fd44-47ed-b1cf-1a765d39c9a7",56990,42749],["012e5285-db53-4ad3-b7d4-2f7a53ddc21d",53990,39999],["35bb4578-54f4-41d9-bc26-a7d36cc6a4ad",53990,39999],["aff29c63-412c-439e-b802-e3f9ea862b80",48990,34999],["70f322d4-0a5b-4afa-bae5-79575113cfb0",60990,46990]];
 for(const [id,price,cost] of prices)assert.equal(campaignApprovedPrice(price,cost,1000,CHRISTMAS_CAMPAIGN_ID,id),price-Math.floor(price/10));
 const [id,price,cost]=prices[2];
 assert.equal(promotionalPrice(price,cost,1000),price);
 assert.equal(campaignApprovedPrice(price,cost,1000,'outro',id),price);
 assert.equal(campaignApprovedPrice(price,cost+1,1000,CHRISTMAS_CAMPAIGN_ID,id),price);
 assert.equal(campaignApprovedPrice(price,cost,1100,CHRISTMAS_CAMPAIGN_ID,id),price);
 const line={product_id:id,unit_cents:57591,cost_cents:49999,qty:1,promotion_discount_cents:6399,christmas_margin_exception:true};
 assert.equal(promoGroupSafe(57591,51999,[line],0),true);
 assert.equal(promoGroupSafe(57591,57591,[line],0),false);
 assert.equal(promoGroupSafe(57591,51999,[{...line,christmas_margin_exception:false}],0),false);
 assert.equal(promoGroupSafe(57591,51999,[line],1),false);
 assert.equal(promoGroupSafe(57591+10000,51999+9500,[line],0),true);
 assert.equal(promoGroupSafe(67591,66500,[line],0),false);
});
