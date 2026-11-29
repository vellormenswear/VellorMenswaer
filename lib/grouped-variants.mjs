import {combinationKey} from './variant-grid.mjs';
import {normalizeVariantSizes,validFootwearSizes,WATCH_SIZE} from './variant-options.mjs';
import {isGenericVariation,SINGLE_VARIATION} from './listing-editor.mjs';
// Presentation-only grouping. Never merge SKUs, infer sizes or overwrite existing prices/photos on load.
export function colorGroups(rows){
 const groups=new Map();
 for(const [i,row] of rows.entries()){
  const color=String(row.label??'').trim(),key=color?combinationKey(color,''):'unlabeled:'+(row.key??row.id??i);
  if(!groups.has(key))groups.set(key,{key,label:color,rows:[]});
  groups.get(key).rows.push(row);
 }
 return [...groups.values()];
}
export function sharedValue(rows,field){
 const values=[...new Set(rows.map(r=>String(r[field]??'')))];
 return {value:values.length===1?values[0]:'',mixed:values.length>1,values};
}
export function patchRows(rows,keys,patch){
 const chosen=new Set(keys);return rows.map(row=>chosen.has(row.key)?{...row,...patch}:row);
}
export function initialPriceMode(rows,fields){return fields.every(f=>!sharedValue(rows,f).mixed)?'unique':'color';}
export function effectivePriceMode(rows,fields,mode){return mode==='unique'&&fields.every(f=>!sharedValue(rows,f).mixed)?'unique':'color';}

// Color-first editing: drafts are UI-only and existing SKU rows are never deleted by toggling.
export const colorKey=label=>combinationKey(isGenericVariation(label)?SINGLE_VARIATION:label,'');
export const sameColor=(a,b)=>colorKey(a)===colorKey(b);
export const isAvailableRow=v=>v.active!==false&&v.supplier_available===true;
function defaults(rows,group,fields){
 const seed={...(group[0]||rows[0]||{})};
 for(const f of fields)seed[f]=sharedValue(group.length?group:rows,f).value;
 seed.image_url=group.length?sharedValue(group,'image_url').value:'';
 seed.back_image_url=group.length?sharedValue(group,'back_image_url').value:'';
 return seed;
}
export function toggleListingColor(rows,label,{root,limit,create,fields=[]}){
 const name=String(label??'').trim();if(!name||name.length>120)throw Error('Informe uma cor ou modelo válido.');
 const group=rows.filter(v=>sameColor(v.label,name));
 if(group.length){if(group.some(v=>v.id||v.sku))return rows;return rows.filter(v=>!sameColor(v.label,name));}
 if(rows.length>=limit)throw Error('Limite de '+limit+' variações por produto.');
 if(rows.some(v=>isGenericVariation(v.label)!==isGenericVariation(name)&&!v.id&&!v.sku))return rows;
 const unique=root==='relogios'||isGenericVariation(name)&&!['vestuario','calcados'].includes(root);
 return [...rows,{...create(defaults(rows,[],fields),{color:name}),label:name,sizes:unique?[WATCH_SIZE]:[],draft:!unique,supplier_available:true}];
}
export function toggleListingSize(rows,label,size,{root,limit,create,fields=[],admin=false}){
 const normalized=normalizeVariantSizes([size]);if(!normalized.length||root==='calcados'&&!validFootwearSizes(normalized))throw Error('Selecione uma numeração ou tamanho válido.');
 if(root==='relogios')return rows;
 const group=rows.filter(v=>sameColor(v.label,label));if(!group.length)return rows;
 const existing=group.find(v=>normalizeVariantSizes(v.sizes).some(s=>combinationKey('',s)===combinationKey('',normalized[0])));
 if(existing){
  if(existing.id||existing.sku||existing.sizes.length>1)return rows.map(v=>v.key!==existing.key?v:{...v,supplier_available:!isAvailableRow(v),...(admin&&!isAvailableRow(v)?{active:true}:{})});
  if(group.length===1)return rows.map(v=>v.key!==existing.key?v:{...v,sizes:[],draft:true,supplier_available:true});
  return rows.filter(v=>v.key!==existing.key);
 }
 const draft=group.find(v=>v.draft&&!v.id&&!v.sku);
 if(draft)return rows.map(v=>v.key===draft.key?{...v,sizes:normalized,draft:false,supplier_available:true}:v);
 if(rows.length>=limit)throw Error('Limite de '+limit+' variações por produto.');
 return [...rows,{...create(defaults(rows,group,fields),{color:label}),label:group[0].label,sizes:normalized,draft:false,supplier_available:true}];
}
export function listingCoverPhotos(rows,legacy=[]){
 const cover=rows.find(v=>v.image_url)?.image_url;
 const existing=[...new Set(legacy)];
 // Preserve the full historical gallery if its existing 30 slots are occupied.
 return cover&&(existing.includes(cover)||existing.length<30)?[cover,...existing.filter(url=>url!==cover)]:existing;
}

// The provider sends an ordered list of image URLs, without a documented front/back label.
// Show every original image within its color group, without repeating it for each size.
export function providerColorPhotos(rows){
 const urls=new Set();
 for(const row of rows){
  if(!Array.isArray(row.provider_images))continue;
  for(const url of row.provider_images){
   if(typeof url==='string'&&url.startsWith('https://'))urls.add(url);
  }
 }
 return [...urls];
}
