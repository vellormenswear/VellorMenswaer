// Merchant attributes derived from the existing public listing, not fabricated identifiers.
export const verifiedPhotos=Object.freeze({
 'https://http2.mlstatic.com/D_Q_NP_2X_716743-MLB118787362353_102026-AB.webp':'https://http2.mlstatic.com/D_NQ_NP_2X_716743-MLB118787362353_102026-O.webp',
 'https://http2.mlstatic.com/D_Q_NP_742641-MLA106775601112_022026-R.webp':'https://http2.mlstatic.com/D_NQ_NP_2X_742641-MLA106775601112_022026-O.webp'
});
export const verifiedPhoto=url=>Object.hasOwn(verifiedPhotos,url)?verifiedPhotos[url]:url;
export function applyVerifiedPhotos(p){const x={...p};for(const k of ['image_url','model_cover_url','showcase_image_url','back_image_url'])if(typeof x[k]==='string')x[k]=verifiedPhoto(x[k]);if(Array.isArray(x.original_gallery))x.original_gallery=[...new Set(x.original_gallery.map(verifiedPhoto))];return x}
const validAge=new Set(['newborn','infant','toddler','kids','adult']);
const validGender=new Set(['male','female','unisex']);
const trim=s=>typeof s==='string'?s.trim():'';
const plain=s=>trim(s).replace(/<[^>]*>/g,'').trim();
const fold=s=>plain(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const combined=p=>fold([p.name,p.description,p.category,p.parent_category].filter(Boolean).join(' '));
const category=p=>p.parent_slug||p.category_slug;
const adultDepartment=p=>['masculino','feminino'].includes(p.department);
export function merchantAge(p){
 if(validAge.has(p.age_group))return p.age_group;
 const t=combined(p);if(/\b(recem.nascid[oa]s?|newborn)\b/.test(t))return 'newborn';
 if(/\b(infantil|infantis|criancas?|kids|juvenil|menina[ s]?|menino[ s]?|bebe[s]?)\b/.test(t))return null;
 if(/\b(adult[oa]s?|adult)\b/.test(t))return 'adult';
 // Existing adult departments sell men's/women's products, not exclusively children's products.
 if(adultDepartment(p)&&['vestuario','calcados','relogios'].includes(category(p)))return 'adult';
 return null;
}
export function merchantGender(p){
 if(validGender.has(p.gender))return p.gender;
 const name=fold(p.name),desc=fold(p.description);
 if(/\bunissex\b/.test(name))return 'unisex';
 if(/\bmasculin[oa]s?\b/.test(name))return 'male';
 if(/\bfeminin[oa]s?\b/.test(name))return 'female';
 if(/\bunissex\b/.test(desc))return 'unisex';
 return p.department==='masculino'?'male':p.department==='feminino'?'female':null;
}
export function merchantColor(p){
 const raw=plain(p.variant);
 const colors=raw.split(/,\s*|\s+e\s+|\s*\/\s*/i).map(x=>x.trim()).filter(Boolean);
 // Google allows at most three colors. Preserve the original label on the site.
 return [...new Set(colors)].slice(0,3).join('/')||null;
}
export function merchantBrand(p){
 const stated=trim(p.brand);if(stated)return stated;
 // affiliate_original is the existing verified ORIGINAL_VELLOR_SUPPLIER + clothing category rule.
 if(p.affiliate_original===true)return 'VellorWear';
 const n=plain(p.name);
 return /\bVellorWear\b/i.test(n)?'VellorWear':n.match(/^Tênis (Nike|PUMA|Adidas|Mormaii|QIX|Freeday|Rainha)\b/i)?.[1]||n.match(/^Relógio Masculino (POEDAGAR)\b/i)?.[1]||null;
}
export function verifiedGtin(value){
 const s=typeof value==='string'?value.trim():'';
 if(!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(s)||/^0+$/.test(s))return null;
 const digits=[...s].map(Number),check=digits.pop(),sum=digits.reverse().reduce((n,d,i)=>n+d*(i%2===0?3:1),0);
 return (10-sum%10)%10===check?s:null;
}
export function merchantIdentifiers(p){
 const gtin=verifiedGtin(p.gtin)||verifiedGtin(p.ean),mpn=trim(p.mpn)||null;
 // Absence in the database is not evidence that the manufacturer assigned no identifier.
 const none=!gtin&&!mpn&&(p.identifier_exists===false||p.identifier_exists==='false'||p.identifier_exists==='no');
 return {gtin,mpn,identifierExists:none?'no':null};
}
export function merchantCondition(p){
 if(['new','used','refurbished'].includes(p.condition))return p.condition;
 if(p.affiliate_original===true)return 'new'; // newly produced original garments
 return null;
}
// Official Google product taxonomy: only map categories whose meaning matches.
export function googleCategory(p){
 const map={'camisetas':'212','camisas':'212','polos':'212','tenis-casuais':'187','tenis-esportivos':'187','relogios-classicos':'201','relogios-esportivos':'201','relogios-digitais':'201'};
 if(Object.hasOwn(map,p.category_slug))return map[p.category_slug];
 if(category(p)==='vestuario')return '1604';if(category(p)==='calcados')return '187';return null;
}
export function merchantTitle(p,size=null){
 let n=plain(p.name);const gender=merchantGender(p),g=gender==='male'?'Masculina':gender==='female'?'Feminina':gender==='unisex'?'Unissex':null;
 // Keep the approved name and design; add only documented product attributes.
 if(g&&/^Camiseta\b/i.test(n)&&!/\b(masculin[oa]|feminin[oa]|unissex)\b/i.test(n))n=n.replace(/^Camiseta\b/i,'Camiseta '+g);
 if(/^Camiseta\b/i.test(n)&&/\b100%\s*algod[aã]o\b/i.test(p.description||'')&&!/\balgod[aã]o\b/i.test(n))n=n.replace(/\s+-\s+/,' de Algodão - ');
 const brand=merchantBrand(p);if(brand&&!fold(n).includes(fold(brand)))n+=' | '+brand;
 return [n,plain(p.variant),size].filter(Boolean).join(' — ').slice(0,150);
}
export function merchantDescription(p,size=null){
 const name=plain(p.name),details=[name,plain(p.variant)?'Cor/modelo: '+plain(p.variant):null,size?'Tamanho: '+size:null].filter(Boolean).join(' · ');
 const original=plain(p.description);
 return (details+(original?'\n\n'+original:'')).slice(0,5000);
}
export const shippingLabel=p=>p.shipping_at_checkout===true?'frete_gratis_padrao':'frete_calculado_por_cep';
