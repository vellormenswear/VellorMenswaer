import {lookup} from 'node:dns/promises';
import https from 'node:https';
import {readFile,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import sharp from 'sharp';
import {isPublicIPv4} from './supplier-api-transport.mjs';
export async function readMarketingImage(url,deps={}){
 if(url.startsWith('/product-images/')){
  if(!/^\/product-images\/[a-zA-Z0-9_./%~-]+$/.test(url))throw Error('Foto local inválida.');
  const base=resolve(process.cwd(),'public/product-images'),path=resolve(process.cwd(),'public',decodeURIComponent(url).slice(1));
  if(!path.startsWith(base+sep))throw Error('Foto local inválida.');
  const actual=await realpath(path),root=await realpath(base);if(!actual.startsWith(root+sep))throw Error('Foto local inválida.');
  return readFile(actual);
 }
 const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.hash||u.port&&u.port!=='443')throw Error('Foto HTTPS inválida.');
 const records=await (deps.lookup||lookup)(u.hostname,{family:4,all:true});
 if(!records.length||records.some(x=>!isPublicIPv4(x.address)))throw Error('Destino da foto não autorizado.');
 const address=records[0].address;
 return new Promise((resolve,reject)=>{
  const req=(deps.request||https.request)(u,{method:'GET',headers:{Accept:'image/png,image/jpeg,image/webp,image/avif'},agent:false,family:4,lookup:(_host,opts,cb)=>opts?.all?cb(null,[{address,family:4}]):cb(null,address,4)},res=>{
   if(res.statusCode!==200||!/^image\/(png|jpeg|webp|avif)(?:;|$)/i.test(res.headers['content-type']||'')){res.resume();reject(Error('Fotografia indisponível ou formato incompatível.'));return;}
   let bytes=0;const chunks=[];res.on('data',chunk=>{bytes+=chunk.length;if(bytes>12*1024*1024){res.destroy(Error('Foto muito grande.'));return;}chunks.push(chunk);});res.on('error',reject);res.on('end',()=>resolve(Buffer.concat(chunks)));
  });const timer=setTimeout(()=>req.destroy(Error('Tempo de consulta da foto excedido.')),15000);req.on('close',()=>clearTimeout(timer));req.on('error',reject);req.end();
 });
}
export async function marketingImagePng(bytes){
 const image=sharp(bytes,{limitInputPixels:24000000,failOn:'error'}),meta=await image.metadata();
 if(!['png','jpeg','webp','avif','heif'].includes(meta.format)||meta.pages>1)throw Error('Formato de fotografia incompatível.');
 return image.rotate().resize({width:1024,height:1024,fit:'inside',withoutEnlargement:true}).png().toBuffer();
}
