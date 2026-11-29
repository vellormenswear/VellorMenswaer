import {publicHttpsUrl} from './supplier-api-config.mjs';
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
function resolve(doc,s,depth=0){
 if(!obj(s)||depth>12)return {};
 if(typeof s.$ref==='string'){
  if(!s.$ref.startsWith('#/'))return {};
  let target=doc;for(const key of s.$ref.slice(2).split('/').map(k=>k.replaceAll('~1','/').replaceAll('~0','~'))){if(!obj(target)||!Object.hasOwn(target,key))return {};target=target[key];}
  return resolve(doc,target,depth+1);
 }
 return s;
}
function schemaPaths(doc,s,prefix='',depth=0){
 if(depth>7)return [];
 const schema=resolve(doc,s);if(!obj(schema.properties))return [];
 return Object.entries(schema.properties).flatMap(([k,v])=>{
  if(!/^[A-Za-z0-9_-]+$/.test(k)||['constructor','__proto__','prototype'].includes(k))return [];
  const path=prefix?prefix+'.'+k:k,child=resolve(doc,v);
  return [{path,type:child.type||'',format:child.format||'',items:child.type==='array'?schemaPaths(doc,child.items,'',depth+1):undefined},...(child.type==='object'||child.properties?schemaPaths(doc,child,path,depth+1):[])];
 });
}
function authOptions(doc,op){
 const sec=op.security??doc.security??[],schemes=doc.components?.securitySchemes??doc.securityDefinitions??{};
 if(!sec.length)return [{auth:'none'}];
 return sec.flatMap(s=>{
  if(!obj(s))return [];const names=Object.keys(s);if(!names.length)return [{auth:'none'}];if(names.length!==1)return [];
  const a=resolve(doc,schemes[names[0]]);
  if(a.type==='apiKey'&&a.in==='header')return [{auth:'api_key',auth_header:a.name}];
  if(a.type==='http'&&a.scheme==='bearer')return [{auth:'bearer'}];
  if(a.type==='basic'||a.type==='http'&&a.scheme==='basic')return [{auth:'basic'}];
  return [];
 });
}
// Only schemas and operation names, never examples, descriptions, tokens or executable content.
export function inspectOpenApi(doc){
 if(!obj(doc)||!(typeof doc.openapi==='string'&&doc.openapi.startsWith('3.')||doc.swagger==='2.0')||!obj(doc.paths))throw Error('A URL precisa retornar uma especificação OpenAPI/Swagger em JSON.');
 const servers=(doc.servers||[]).map(x=>x.url);
 if(doc.swagger==='2.0'&&doc.host&&(doc.schemes||[]).includes('https'))servers.push('https://'+doc.host+(doc.basePath||''));
 const base_urls=[...new Set(servers.flatMap(x=>{try{return [publicHttpsUrl(x).href]}catch{return []}}))];
 const endpoints=[];
 for(const [path,entry] of Object.entries(doc.paths)){
  const op=entry?.get;if(!op||!/^[\/]([a-zA-Z0-9_./~-]+)$/.test(path))continue;
  const res=resolve(doc,op.responses?.['200']??op.responses?.['201']);
  const schema=resolve(doc,res.content?.['application/json']?.schema??res.schema);
  const fields=schemaPaths(doc,schema);
  const arrays=schema.type==='array'?[{path:'$',type:'array',items:schemaPaths(doc,schema.items)}]:fields.filter(x=>x.type==='array');
  if(!arrays.length)continue;
  const params=[...(entry.parameters||[]),...(op.parameters||[])].map(x=>resolve(doc,x)).filter(x=>x.in==='query'&&typeof x.name==='string').map(x=>({name:x.name,required:!!x.required}));
  endpoints.push({path,authentication:authOptions(doc,op),arrays,fields:fields.map(({path,type})=>({path,type})),parameters:params});
 }
 return {base_urls,endpoints};
}
const aliases={product_id:['product_id','id'],name:['name','title'],description:['description'],variants:['variants','variations'],variant_id:['variant_id','id'],sku:['sku'],label:['color','label'],size:['size'],cost:['cost','cost_cents','supplier_cost_cents'],stock:['stock','quantity'],available:['available','in_stock'],image_url:['image_url','image'],back_image_url:['back_image_url','back_image'],preparation_days:['preparation_days'],delivery_days_min:['delivery_days_min'],delivery_days_max:['delivery_days_max']};
function match(fields,k){
 const matches=fields.filter(x=>aliases[k].includes(x.path.split('.').at(-1).toLowerCase()));
 return matches.length===1?matches[0]:null;
}
export function suggestFromOpenApi(summary){
 // Never choose an ambiguous endpoint, auth scheme, array or unit.
 const candidates=summary.endpoints.flatMap(e=>e.arrays.filter(a=>match(a.items,'product_id')&&match(a.items,'name')&&match(a.items,'variants')?.type==='array').map(a=>({e,a})));
 if(candidates.length!==1)return null;
 const {e,a}=candidates[0],v=match(a.items,'variants'),fields={};
 for(const key of ['product_id','name','description','variants']){const x=match(a.items,key);if(x)fields[key]=x.path}
 for(const key of ['variant_id','sku','label','size','cost','stock','available','image_url','back_image_url','preparation_days','delivery_days_min','delivery_days_max']){const x=match(v.items||[],key);if(x)fields[key]=x.path}
 const result={catalog_path:e.path,items_path:a.path,fields};
 if(summary.base_urls.length===1)result.base_url=summary.base_urls[0];
 if(e.authentication.length===1)Object.assign(result,e.authentication[0]);
 if(fields.cost?.endsWith('_cents'))result.cost_unit='cents';
 if(e.parameters.length===0)result.pagination='none';
 return result;
}
