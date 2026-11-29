import {lookup} from 'node:dns/promises';
import https from 'node:https';
import {isIP} from 'node:net';
// Pin the public address used for the TLS connection. Never follow redirects or log response bodies.
export function isPublicIPv4(ip){
 if(isIP(ip)!==4)return false;
 const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
export async function requestPublicJson(url,headers={},deps={}){
 const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.hash||u.port&&u.port!=='443')throw Error('Destino HTTPS inválido.');
 const records=await (deps.lookup||lookup)(u.hostname,{family:4,all:true});
 if(!records.length||records.some(x=>!isPublicIPv4(x.address)))throw Error('Destino não possui endereço IPv4 público autorizado.');
 const address=records[0].address;
 return await new Promise((resolve,reject)=>{
  const req=(deps.request||https.request)(u,{method:'GET',headers:{Accept:'application/json',...headers},agent:false,family:4,lookup:(_host,opts,cb)=>opts?.all?cb(null,[{address,family:4}]):cb(null,address,4)},res=>{
   if(res.statusCode<200||res.statusCode>=300){res.resume();reject(Error('API respondeu HTTP '+res.statusCode+'.'));return;}
   let bytes=0;const chunks=[];res.on('data',chunk=>{bytes+=chunk.length;if(bytes>8*1024*1024){res.destroy(Error('Resposta excedeu o limite técnico de processamento.'));return;}chunks.push(chunk);});res.on('error',()=>reject(Error('Falha ao ler resposta da API.')));res.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))}catch{reject(Error('Resposta não é JSON válido.'))}});
  });
  const timer=setTimeout(()=>req.destroy(Error('Tempo de consulta excedido.')),20000);req.on('close',()=>clearTimeout(timer));req.on('error',()=>reject(Error('Não foi possível consultar a API.')));req.end();
 });
}
