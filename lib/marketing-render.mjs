// Deterministic canvas composition. Photos are drawn without reconstruction, retouching or crop.
import {marketingGeometry,marketingOffer,marketingTheme,POSTER_SIZE,affiliateMarketingOffer} from './marketing-model.mjs';
const size=POSTER_SIZE,cream='#f3e5c9';
export const DRAFT_FONTS={title:'Montserrat',subtitle:'Road Rage',body:'Montserrat'};
const font=(family,weight,style,n)=>style+' '+weight+' '+n+'px "'+family+'"';
function contained(ctx,img,r){const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,k=Math.min(r.width/w,r.height/h);ctx.drawImage(img,r.x+(r.width-w*k)/2,r.y+(r.height-h*k)/2,w*k,h*k)}
function text(ctx,value,r,{family,weight=600,style='normal',max=56,min=12,align='center'}){
 const v=String(value||'').trim();if(!v)return;
 let n=max,lines;const width=r.width-16;
 do{ctx.font=font(family,weight,style,n);lines=[];let line='';for(const word of v.split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>width&&line){lines.push(line);line=word}else line=next;}if(line)lines.push(line);if(lines.every(l=>ctx.measureText(l).width<=width)&&lines.length*n*1.12<=r.height-4)break;n-=2;}while(n>=min);
 if(n<min)throw Error('O texto não cabe no espaço da matriz. Reduza o conteúdo.');
 ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=cream;const x=align==='left'?r.x+8:r.x+r.width/2,start=r.y+r.height/2-(lines.length-1)*n*1.12/2;
 for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],x,start+i*n*1.12);
}
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
function icon(ctx,kind,x,y,s){ctx.save();ctx.translate(x,y);ctx.scale(s/64,s/64);ctx.strokeStyle=cream;ctx.lineWidth=3;ctx.lineJoin='round';ctx.lineCap='round';ctx.beginPath();
 if(kind==='freight'){ctx.rect(4,13,33,30);ctx.moveTo(37,23);ctx.lineTo(48,23);ctx.lineTo(59,34);ctx.lineTo(59,43);ctx.lineTo(37,43);ctx.moveTo(18,43);ctx.arc(12,47,6,0,2*Math.PI);ctx.moveTo(54,43);ctx.arc(48,47,6,0,2*Math.PI);}
 else if(kind==='delivery'){ctx.moveTo(5,20);ctx.lineTo(32,6);ctx.lineTo(59,20);ctx.lineTo(59,47);ctx.lineTo(32,60);ctx.lineTo(5,47);ctx.closePath();ctx.moveTo(5,20);ctx.lineTo(32,34);ctx.lineTo(59,20);ctx.moveTo(32,34);ctx.lineTo(32,60);}
 else if(kind==='shield'){ctx.moveTo(32,5);ctx.lineTo(56,15);ctx.lineTo(53,40);ctx.quadraticCurveTo(49,53,32,60);ctx.quadraticCurveTo(15,53,11,40);ctx.lineTo(8,15);ctx.closePath();ctx.moveTo(21,31);ctx.lineTo(29,39);ctx.lineTo(44,24);}
 else if(kind==='layers'){for(let i=0;i<3;i++){let y=8+i*14;ctx.moveTo(5,y+12);ctx.lineTo(32,y);ctx.lineTo(59,y+12);ctx.lineTo(32,y+24);ctx.closePath();}}
 else if(kind==='shirt'){ctx.moveTo(5,20);ctx.lineTo(22,8);ctx.quadraticCurveTo(32,20,42,8);ctx.lineTo(59,20);ctx.lineTo(50,35);ctx.lineTo(43,31);ctx.lineTo(43,56);ctx.lineTo(21,56);ctx.lineTo(21,31);ctx.lineTo(14,35);ctx.closePath();}
 else{ctx.arc(32,26,19,0,2*Math.PI);ctx.moveTo(22,43);ctx.lineTo(17,59);ctx.lineTo(32,51);ctx.lineTo(47,59);ctx.lineTo(42,43);}
 ctx.stroke();ctx.restore();
}
export function paintMarketingPoster(canvas,{items,images,logo,ornaments=[],campaign,themeOverride,fields={},fonts=DRAFT_FONTS,scale=2,affiliateCoupon=null}){
 if(!items.length||images.length!==items.length)throw Error('Fotografias incompletas.');
 const theme=marketingTheme(campaign,themeOverride),offer=marketingOffer(items,campaign,theme?.id),colors=theme?[theme.left,theme.middle,theme.right]:['#10362c','#242326','#401328'],accent=theme?.accent||'#e4d1a5';
 const affiliate=affiliateCoupon?affiliateMarketingOffer(items,affiliateCoupon):null;
 const money=c=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(c/100);
 const benefits=(fields.benefits||[]).filter(b=>b.text?.trim()),delivery=!!(fields.freight?.trim()||fields.delivery?.trim()),promo=offer.discounted>0&&fields.price!==false;
 const geometry=marketingGeometry(items.length,{title:!!fields.title?.trim(),subtitle:!!fields.subtitle?.trim(),description:!!fields.description?.trim(),price:fields.price!==false,delivery,benefits:benefits.length>0});
 canvas.width=size*scale;canvas.height=size*scale;const ctx=canvas.getContext('2d');ctx.scale(scale,scale);
 const g=ctx.createLinearGradient(0,0,size,size*.25);colors.forEach((c,i)=>g.addColorStop(i/2,c));ctx.fillStyle=g;ctx.fillRect(0,0,size,size);
 const shade=ctx.createRadialGradient(size/2,size*.35,50,size/2,size*.35,size*.9);shade.addColorStop(0,'rgba(0,0,0,.18)');shade.addColorStop(1,'rgba(0,0,0,.75)');ctx.fillStyle=shade;ctx.fillRect(0,0,size,size);
 // Fixed deterministic surface texture and diagonal corner accents, derived from the reference.
 let seed=91;ctx.fillStyle='rgba(255,255,255,.035)';for(let i=0;i<19000;i++){seed=(seed*16807)%2147483647;const x=seed%size;seed=(seed*16807)%2147483647;ctx.fillRect(x,seed%size,1.5,1.5)}
 ctx.lineWidth=2;ctx.strokeStyle=accent;ctx.beginPath();ctx.moveTo(136,80);ctx.lineTo(334,80);ctx.moveTo(914,80);ctx.lineTo(1112,80);ctx.stroke();
 if(theme){for(const [i,img] of ornaments.entries())contained(ctx,img,{x:i?1078:8,y:12,width:160,height:102});}
 contained(ctx,logo,geometry.logo);
 for(let i=0;i<images.length;i++){ctx.save();ctx.shadowColor='rgba(0,0,0,.50)';ctx.shadowBlur=14;ctx.shadowOffsetY=10;const cell=geometry.cells[i];const separate=affiliate&&!affiliate.uniform;const strip=separate?Math.min(88,cell.height*.38):0;contained(ctx,images[i],{...cell,height:cell.height-strip});ctx.restore();if(separate){const p=affiliate.prices[i],r={x:cell.x,y:cell.y+cell.height-strip,width:cell.width,height:strip/2};text(ctx,'De '+money(p.normal_cents),r,{family:fonts.body,max:28,min:10});text(ctx,'Por '+money(p.coupon_cents),{...r,y:r.y+r.height},{family:fonts.title,weight:900,max:38,min:10});}}
 for(const r of geometry.blocks){
  if(r.kind==='title')text(ctx,fields.title.toLocaleUpperCase('pt-BR'),r,{family:fonts.title,weight:900,style:'italic',max:104});
  if(r.kind==='subtitle'){ctx.save();ctx.fillStyle=colors[2];const x=r.x+r.width*.12,w=r.width*.76;ctx.beginPath();if(affiliate){const y=r.y,h=r.height;for(const [i,pt] of [[0,[.02,.30]],[1,[.12,.21]],[2,[.07,.15]],[3,[.30,.14]],[4,[.62,.04]],[5,[.97,.03]],[6,[.95,.13]],[7,[1,.16]],[8,[.97,.27]],[9,[.99,.35]],[10,[.94,.40]],[11,[.96,.52]],[12,[.92,.59]],[13,[.94,.68]],[14,[.70,.73]],[15,[.39,.92]],[16,[.13,.99]],[17,[.15,.89]],[18,[.02,.96]],[19,[.06,.83]],[20,[0,.78]],[21,[.08,.66]],[22,[.01,.62]],[23,[.10,.51]],[24,[.04,.47]]]){const px=x+pt[0]*w,py=y+pt[1]*h;if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}}else{ctx.moveTo(x,r.y+20);ctx.lineTo(x+w,r.y+4);ctx.lineTo(x+w-22,r.y+r.height-17);ctx.lineTo(x+15,r.y+r.height);}ctx.closePath();ctx.fill();ctx.restore();text(ctx,fields.subtitle.toLocaleUpperCase('pt-BR'),r,{family:fonts.subtitle,weight:400,max:100});}
  if(r.kind==='description')text(ctx,fields.description,r,{family:fonts.body,max:29});
  if(r.kind==='price'&&affiliate){
   // Exactly the original price-zone frame and caption coordinates.
   // The original value becomes the reference price, with the real coupon price
   // highlighted inside the same box. Mixed prices keep per-photo values.
   const p=affiliate.prices.reduce((a,b)=>a.coupon_cents<=b.coupon_cents?a:b);
   text(ctx,'USE O CUPOM: '+affiliate.code,{...r,height:42},{family:fonts.body,weight:700,style:'italic',max:31});
   const box={x:357,y:r.y+44,width:534,height:r.height-48};rounded(ctx,box.x,box.y,box.width,box.height,23);ctx.strokeStyle=cream;ctx.lineWidth=4;ctx.stroke();
   text(ctx,(affiliate.uniform?'De ':'A partir de ')+money(p.normal_cents),{...box,y:box.y+4,height:32},{family:fonts.body,weight:700,style:'italic',max:26});
   text(ctx,money(p.coupon_cents),{...box,y:box.y+36,height:box.height-40},{family:fonts.title,weight:900,max:72});
  }
  if(r.kind==='price'&&!affiliate){
   const promoLabel=offer.discounted===items.length?(offer.theme_campaign?'OFERTA '+offer.theme_campaign.toLocaleUpperCase('pt-BR'):'OFERTA'):offer.theme_campaign?'OFERTAS '+offer.theme_campaign.toLocaleUpperCase('pt-BR')+' EM ITENS SELECIONADOS':'OFERTAS EM ITENS SELECIONADOS';
   const caption=[promo?promoLabel:'',offer.from?'A PARTIR DE':fields.priceLabel||''].filter(Boolean).join(' · ');
   if(caption)text(ctx,caption,{...r,height:42},{family:fonts.body,weight:700,style:'italic',max:31});
   const box={x:357,y:r.y+44,width:534,height:r.height-48};rounded(ctx,box.x,box.y,box.width,box.height,23);ctx.strokeStyle=cream;ctx.lineWidth=4;ctx.stroke();
   text(ctx,new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(offer.price_cents/100),box,{family:fonts.title,weight:900,max:96});
  }
  if(r.kind==='delivery'){
   rounded(ctx,r.x,r.y,r.width,r.height,22);const border=ctx.createLinearGradient(r.x,0,r.x+r.width,0);border.addColorStop(0,theme?accent:'#a2f2e6');border.addColorStop(1,theme?accent:'#e6a4e9');ctx.strokeStyle=border;ctx.lineWidth=3;ctx.stroke();
   const labels=[['freight',fields.freight],['delivery',fields.delivery]].filter(x=>x[1]?.trim());const w=r.width/labels.length;labels.forEach(([kind,value],i)=>{const x=r.x+i*w;if(i){ctx.strokeStyle=cream;ctx.beginPath();ctx.moveTo(x,r.y+16);ctx.lineTo(x,r.y+r.height-16);ctx.stroke()}icon(ctx,kind,x+20,r.y+24,64);text(ctx,value.toLocaleUpperCase('pt-BR'),{x:x+96,y:r.y,width:w-106,height:r.height},{family:fonts.body,weight:800,max:32,align:'left'})});
  }
  if(r.kind==='benefits'){const w=r.width/benefits.length;benefits.forEach((b,i)=>{const x=r.x+w*i;if(i){ctx.strokeStyle=cream;ctx.beginPath();ctx.moveTo(x,r.y+6);ctx.lineTo(x,r.y+r.height-6);ctx.stroke()}icon(ctx,b.icon,x+10,r.y+10,Math.min(52,w*.24));text(ctx,b.text.toLocaleUpperCase('pt-BR'),{x:x+Math.min(70,w*.30),y:r.y,width:w-Math.min(70,w*.30)-6,height:r.height},{family:fonts.body,weight:600,max:20,align:'left'})});}
 }
 return canvas;
}
