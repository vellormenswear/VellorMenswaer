import {validateConfig,envNames,catalogUrl,credentialHeaders,normalizeCatalogPage} from './supplier-api-config.mjs';
import {requestPublicJson} from './supplier-api-transport.mjs';
export async function inspectCatalog(id,raw,request=requestPublicJson,env=process.env){
 const config=validateConfig(raw);
 const headers=credentialHeaders(id,config,env);
 if(config.webhook&&!env[envNames(id,config.auth,true).webhook_secret])throw Error('Configure a variável de autenticação do webhook antes de homologar.');
 const first=config.pagination==='page'?config.first_page:undefined;
 const result=normalizeCatalogPage(await request(catalogUrl(config,first),headers),config,id);
 if(!result.products.length)throw Error('Catálogo vazio. Não foi possível validar os campos de um produto.');
 return {products:result.products.length,variants:result.products.reduce((n,p)=>n+p.variants.length,0)};
}
