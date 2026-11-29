// Declarative adapter. No executable scripts and no user-provided environment variable names.
import {createHash} from 'node:crypto';
const check=(b,m)=>{if(!b)throw Error(m)};
const own=(x,k)=>x!==null&&typeof x==='object'&&Object.hasOwn(x,k);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const allowedPath=/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/;
const forbidden=new Set(['__proto__','prototype','constructor']);
export const mappingFields=['product_id','name','description','variants','variant_id','sku','label','size','cost','stock','available','image_url','back_image_url','preparation_days','delivery_days_min','delivery_days_max'];
export function readPath(obj,path){
 if(path==='$')return obj;
 if(typeof path!=='string'||path.length>240||!allowedPath.test(path)||path.split('.').some(x=>forbidden.has(x)))throw Error('Caminho de campo inválido.');
 for(const key of path.split('.')){if(!own(obj,key))return undefined;obj=obj[key];}
 return obj;
}
export function publicHttpsUrl(raw){
 let u;try{u=new URL(raw)}catch{throw Error('Informe uma URL HTTPS válida.')}
 check(u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!u.search&&(!u.port||u.port==='443')&&!u.hostname.endsWith('.')&&u.hostname.includes('.')&&!u.hostname.endsWith('.local'),'Use URL HTTPS pública, sem credenciais ou parâmetros.');
 return u;
}
export function envNames(id,auth,webhook=false){
 check(typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),'Fornecedor inválido.');
 const p='VELLOR_SUPPLIER_'+id.replaceAll('-','').toUpperCase();
 return {...(auth==='api_key'?{api_key:p+'_API_KEY'}:auth==='bearer'?{token:p+'_ACCESS_TOKEN'}:auth==='basic'?{username:p+'_USERNAME',password:p+'_PASSWORD'}:{}),...(webhook?{webhook_secret:p+'_WEBHOOK_SECRET'}:{})};
}
export function validateConfig(raw){
 check(plain(raw),'Configuração inválida.');
 const base=publicHttpsUrl(raw.base_url),doc=raw.documentation_url?publicHttpsUrl(raw.documentation_url).href:'';
 const catalog=String(raw.catalog_path||'');
 check(/^\/[a-zA-Z0-9_./~-]+$/.test(catalog)&&!catalog.startsWith('//')&&!catalog.split('/').some(x=>x==='..'||x==='.'),'Endpoint GET inválido. Informe o caminho documentado, sem domínio ou parâmetros.');
 check(['none','api_key','bearer','basic'].includes(raw.auth),'Autenticação não suportada por este adaptador.');
 let header='';
 if(raw.auth==='api_key'){header=String(raw.auth_header||'');check(/^[a-zA-Z0-9-]{1,80}$/.test(header)&&!['host','connection','content-length','transfer-encoding','cookie','proxy-authorization','forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-proto','upgrade','te','trailer','expect'].includes(header.toLowerCase()),'Cabeçalho de autenticação inválido.');}
 const fields={};check(plain(raw.fields),'Informe o mapeamento dos campos.');
 for(const key of mappingFields){const p=raw.fields[key];if(p!==undefined&&p!==''){readPath({},p);fields[key]=p}}
 for(const key of ['product_id','name','variants','variant_id','sku','label','size','cost','image_url','preparation_days','delivery_days_min','delivery_days_max'])check(fields[key],'Mapeamento obrigatório ausente: '+key);
 check(fields.available||fields.stock,'Mapeie disponibilidade ou estoque informado pelo fornecedor.');
 check(['cents','reais'].includes(raw.cost_unit),'Informe se o custo documentado está em centavos ou reais.');
 const items_path=raw.items_path||'$';readPath({},items_path);
 const pagination=raw.pagination||'none';check(['none','page','cursor'].includes(pagination),'Paginação não suportada.');
 let page_param='',next_path='',first_page=null;
 if(pagination!=='none'){
  page_param=String(raw.page_param||'');check(/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(page_param),'Parâmetro de paginação inválido.');
  next_path=String(raw.next_path||'');readPath({},next_path);
  if(pagination==='page'){first_page=Number(raw.first_page);check(Number.isSafeInteger(first_page)&&first_page>=0,'Informe a primeira página documentada.');}
 }
 const request_interval_ms=Number(raw.request_interval_ms);check(raw.request_interval_ms!==''&&raw.request_interval_ms!==undefined&&Number.isSafeInteger(request_interval_ms)&&request_interval_ms>=0,'Informe o intervalo entre requisições conforme a documentação (ms).');
 const webhook=raw.webhook===true;
 const signature_header=webhook?String(raw.signature_header||''):'';
 let event_path='',catalog_events=[];
 if(webhook){check(/^[A-Za-z0-9-]{1,80}$/.test(signature_header),'Informe o cabeçalho HMAC-SHA256 documentado.');event_path=String(raw.event_path||'');readPath({},event_path);check(Array.isArray(raw.catalog_events)&&raw.catalog_events.length>0&&raw.catalog_events.every(x=>typeof x==='string'&&x.trim()&&x.length<=200),'Informe os eventos de catálogo documentados.');catalog_events=[...new Set(raw.catalog_events)];}
 return {base_url:base.href,documentation_url:doc,catalog_path:catalog,auth:raw.auth,auth_header:header,items_path,fields,cost_unit:raw.cost_unit,pagination,page_param,next_path,first_page,request_interval_ms,webhook,signature_header,event_path,catalog_events};
}
export function catalogUrl(config,cursor){
 const base=new URL(config.base_url),u=new URL(base.pathname.replace(/\/$/,'')+config.catalog_path,base.origin);
 check(u.origin===base.origin,'Destino não autorizado.');
 if(cursor!==undefined&&config.pagination!=='none')u.searchParams.set(config.page_param,String(cursor));
 return u;
}
export function credentialHeaders(id,config,env=process.env){
 const names=envNames(id,config.auth,config.webhook),get=k=>{const v=env[names[k]];check(typeof v==='string'&&v.length>0&&!/[\r\n]/.test(v),'Variável de ambiente ausente ou inválida: '+names[k]);return v;};
 if(config.auth==='api_key')return {[config.auth_header]:get('api_key')};
 if(config.auth==='bearer')return {Authorization:'Bearer '+get('token')};
 if(config.auth==='basic')return {Authorization:'Basic '+Buffer.from(get('username')+':'+get('password')).toString('base64')};
 return {};
}
function string(v,k,limit){check((typeof v==='string'||typeof v==='number'&&Number.isSafeInteger(v))&&String(v).trim()&&String(v).length<=limit,'Campo incompatível: '+k);return String(v);}
function integer(v,k,min,max){check(typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max,'Campo incompatível: '+k);return v;}
function photo(v,k,required=false){if((v==null||v==='')&&!required)return '';check(typeof v==='string'&&v.length<=1000&&v.startsWith('https://'),'Imagem HTTPS inválida: '+k);const u=new URL(v);check(!u.username&&!u.password&&u.protocol==='https:','Imagem inválida: '+k);return v;}
export function localSku(id,product,variant){return 'VL-'+createHash('sha256').update(JSON.stringify([id,product,variant])).digest('hex').slice(0,32).toUpperCase()}
export function normalizeCatalogPage(payload,config,id){
 const products=readPath(payload,config.items_path);check(Array.isArray(products),'Resposta não contém a lista de produtos documentada.');
 const pids=new Set();
 const data=products.map(p=>{
  const field=k=>config.fields[k]?readPath(p,config.fields[k]):undefined;
  const external_id=string(field('product_id'),'product_id',500);check(!pids.has(external_id),'Produto duplicado na resposta.');pids.add(external_id);
  const name=string(field('name'),'name',220);check(name.trim().length>=4,'Nome de produto inválido.');
  const desc=field('description');check(desc==null||typeof desc==='string'&&desc.length<=4000,'Descrição incompatível.');
  const rows=field('variants');check(Array.isArray(rows)&&rows.length>0&&rows.length<=120,'Variações incompatíveis com o cadastro existente.');
  const vids=new Set(),combos=new Set();
  const variants=rows.map(v=>{
   const f=k=>config.fields[k]?readPath(v,config.fields[k]):undefined;
   const external_variant_id=string(f('variant_id'),'variant_id',500),external_sku=string(f('sku'),'sku',500);
   check(!vids.has(external_variant_id),'Variação duplicada na resposta.');vids.add(external_variant_id);
   const label=string(f('label'),'label',120),size=string(f('size'),'size',30);
   const combo=JSON.stringify([label.trim().toLowerCase(),size.trim().toUpperCase()]);check(!combos.has(combo),'Combinação de cor e tamanho duplicada.');combos.add(combo);
   const rawCost=f('cost');check(typeof rawCost==='number'&&Number.isFinite(rawCost),'Custo incompatível.');
   const cost=integer(config.cost_unit==='reais'?Math.round(rawCost*100):rawCost,'cost',1,100000000);
   const stock=config.fields.stock?integer(f('stock'),'stock',0,2147483647):null;
   const reported=config.fields.available?f('available'):stock>0;check(typeof reported==='boolean','Disponibilidade incompatível.');const available=reported&&(stock===null||stock>0);
   const prep=integer(f('preparation_days'),'preparation_days',0,90),min=integer(f('delivery_days_min'),'delivery_days_min',1,120),max=integer(f('delivery_days_max'),'delivery_days_max',min,180);
   return {external_variant_id,external_sku,sku:localSku(id,external_id,external_variant_id),label,sizes:[size],cost_cents:cost,stock,stock_mode:stock===null?'availability':'quantity',supplier_available:available,image_url:photo(f('image_url'),'image_url'),back_image_url:photo(f('back_image_url'),'back_image_url'),preparation_days:prep,delivery_days_min:min,delivery_days_max:max};
  });
  return {external_id,name,description:desc||'',variants};
 });
 const next=config.pagination==='none'?null:readPath(payload,config.next_path);
 if(config.pagination!=='none')check(next!==undefined&&(next===null||next===false||typeof next==='string'||Number.isSafeInteger(next)||next===true&&config.pagination==='page'),'Continuação de paginação incompatível.');
 return {products:data,next};
}
