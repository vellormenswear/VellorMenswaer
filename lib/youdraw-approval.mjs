import {randomUUID} from 'node:crypto';
import {mapYouDrawProduct} from './youdraw-catalog.mjs';
import {generatedSupplierSku} from './marketplace-rules.mjs';
import {listingKey} from './supplier-listing-rules.mjs';
const check=(condition,message)=>{if(!condition)throw new Error(message)};
export function prepareYouDrawApproval(source,sub,input){
 check(source?.status==='Ativo'&&source?.media?.status==='ready','A YouDraw ainda não disponibilizou os mockups finais deste produto.');
 const p=mapYouDrawProduct(source);
 check(p.variants.length>0,'Produto sem variantes da YouDraw.');
 check(Array.isArray(sub.variants)&&p.variants.length===sub.variants.length,'Catálogo atualizado. Importe novamente antes de aprovar.');
 const prices=input.prices;
 check(prices&&typeof prices==='object'&&!Array.isArray(prices)&&Object.keys(prices).length===p.variants.length,'Informe o preço de cada variação.');
 check(['masculino','feminino','unissex'].includes(input.department),'Selecione Masculino, Feminino ou Unissex.');
 check(typeof input.category_id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.category_id),'Selecione uma categoria.');
 const drafts=new Map(sub.variants.map(v=>[v.provider_variant_id,v]));
 const combos=new Set();
 const variants=p.variants.map(v=>{
  const old=drafts.get(v.provider_variant_id),price=Object.hasOwn(prices,v.sku)?prices[v.sku]:null;
  check(old?.sku===v.sku&&old.cost_cents===v.cost_cents&&old.label===v.label&&old.sizes?.[0]===v.sizes[0],'Referência alterada. Atualize a importação.');
  check(v.provider_images.length>0,'A variante ainda não possui fotos finais.');
  check(Number.isInteger(v.cost_cents)&&v.cost_cents>0&&Number.isInteger(price)&&price>v.cost_cents&&price<=100000000,'Informe o preço de venda superior ao custo de cada variação.');
  const key=listingKey(v.label,v.sizes[0]);check(!combos.has(key),'A YouDraw retornou uma combinação duplicada.');combos.add(key);
  return {...v,local_sku:generatedSupplierSku(randomUUID()),price_cents:price};
 });
 return {name:p.name,description:p.description,category_id:input.category_id,department:input.department,external_product_id:p.id,external_reference:p.external_reference,variants};
}
