// Isolated manual campaign: the prepared draft is never an active promotion by itself.
import {distributeDiscount} from './marketplace-rules.mjs';
export const CHRISTMAS_CAMPAIGN_ID='02b7156c-3579-4020-b8eb-ab850c4553de';
export const CHRISTMAS_DRAFT_KEY='christmas_2026_promotion_draft';
const ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const expected=[{unit_cents:5990,tiers:[{quantity:4,total_cents:19990},{quantity:2,total_cents:10990}]},{unit_cents:11190,tiers:[{quantity:2,total_cents:19990}]}];
export function parseChristmasFamilies(draft){
 if(draft?.campaign_id!==CHRISTMAS_CAMPAIGN_ID||draft.scope_status!=='approved_oversized_regular_5990_only'||!Array.isArray(draft.families)||draft.families.length!==expected.length)throw Error('Configuração dos combos de Natal inválida.');
 const seen=new Set();
 return expected.map((e,index)=>{
  const f=draft.families[index];
  if(f?.unit_cents!==e.unit_cents||JSON.stringify(f.tiers?.map(t=>[t.quantity,t.total_cents]))!==JSON.stringify(e.tiers.map(t=>[t.quantity,t.total_cents]))||!Array.isArray(f.product_ids)||!f.product_ids.length)throw Error('Configuração dos combos de Natal inválida.');
  for(const id of f.product_ids){if(typeof id!=='string'||!ID.test(id)||seen.has(id))throw Error('Produto dos combos de Natal inválido.');seen.add(id);}
  return {...e,product_ids:[...f.product_ids]};
 });
}
export async function readChristmasFamilies(query,{activeOnly=true}={}){
 const r=await query("SELECT st.value FROM store_settings st JOIN store_campaigns c ON c.id::text=st.value->>'campaign_id' WHERE st.key=$1 AND c.id=$2::uuid AND c.theme='natal'"+(activeOnly?" AND c.enabled AND c.starts_at<=now() AND c.ends_at>now()":""),[CHRISTMAS_DRAFT_KEY,CHRISTMAS_CAMPAIGN_ID]);
 return r.rows.length?parseChristmasFamilies(r.rows[0].value):[];
}
export function christmasCombosDiscount(groups,families){
 const allocation=new Map();
 for(const family of families){
  const ids=new Set(family.product_ids);
  const participants=groups.map(g=>({...g,subtotal:g.items.reduce((n,i)=>n+(ids.has(i.product_id)&&i.unit_cents===family.unit_cents?i.qty*family.unit_cents:0),0)})).filter(g=>g.subtotal>0);
  let count=participants.reduce((n,g)=>n+g.subtotal/family.unit_cents,0),discount=0;
  for(const t of family.tiers){const packs=Math.floor(count/t.quantity);discount+=packs*(t.quantity*family.unit_cents-t.total_cents);count-=packs*t.quantity;}
  if(!discount)continue;
  for(const g of distributeDiscount(participants,discount))allocation.set(g.supplier_id,(allocation.get(g.supplier_id)||0)+g.discount);
 }
 return allocation;
}
