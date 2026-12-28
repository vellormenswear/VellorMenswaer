/* Portable SVG scene renderer; animated CSS fallback if inline SVG fails. */
(function(){'use strict';
if(window.__vellorSeasonalScenes)return;window.__vellorSeasonalScenes=true;
var assets={reveillon:'balls',carnaval:'confetti',pascoa:'eggs',maes:'flowers',namorados:'hearts',pais:'stars',halloween:'pumpkins',blackfriday:'tags',natal:'christmas'};
var allowed=['svg','defs','radialGradient','linearGradient','stop','filter','feDropShadow','mask','rect','g','ellipse','path','circle','image','text'];
var cache={},seq=0,scenes=[],scheduled=false,root=document.documentElement;
var arr=function(x){return Array.prototype.slice.call(x)};
var has=function(k){return Object.prototype.hasOwnProperty.call(assets,k)};
function parse(source){
 var d=new DOMParser().parseFromString(source,'image/svg+xml'),svg=d.documentElement;
 if(svg.localName!=='svg'||svg.namespaceURI!=='http://www.w3.org/2000/svg'||d.getElementsByTagName('parsererror').length)throw Error('Invalid seasonal SVG');
 var prefix='vll-season-'+(++seq)+'-';
 [svg].concat(arr(svg.querySelectorAll('*'))).forEach(function(el){
  if(allowed.indexOf(el.localName)<0||el.namespaceURI!==svg.namespaceURI)throw Error('Invalid seasonal artwork tag');
  arr(el.attributes).forEach(function(a){
   if(a.name==='href'&&el.localName==='image'&&a.value==='/logo-vellor-wear.svg'){el.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',a.value);return}
   if(/^on/i.test(a.name)||/^(?:href|xlink:href|style|src)$/i.test(a.name))throw Error('Invalid seasonal artwork attribute');
   if(a.value.indexOf('url(')!==-1&&!/^url\(#[\w-]+\)$/.test(a.value))throw Error('Invalid seasonal artwork reference');
   if(a.name==='id')el.setAttribute('id',prefix+a.value);
   else if(a.value.indexOf('url(#')===0)el.setAttribute(a.name,a.value.replace('url(#','url(#'+prefix));
  });
 });
 svg.removeAttribute('aria-hidden');svg.setAttribute('role','group');svg.setAttribute('aria-label','Decoração comemorativa interativa');svg.setAttribute('focusable','false');svg.setAttribute('class','campaign-scene-art');
 return document.importNode(svg,true);
}
function load(theme,side,done){
 var key=theme+':'+side;if(typeof cache[key]==='string'){done(null,cache[key]);return}
 if(Array.isArray(cache[key])){cache[key].push(done);return}
 cache[key]=[done];var xhr=new XMLHttpRequest();
 function finish(err){var listeners=cache[key];if(!Array.isArray(listeners))return;if(err)delete cache[key];else cache[key]=xhr.responseText;listeners.forEach(function(cb){cb(err,err?null:xhr.responseText)})}
 xhr.open('GET','/campaign-'+assets[theme]+(side==='right'?'-right':'')+'.svg?v=7',true);xhr.timeout=12000;
 xhr.onload=function(){finish(xhr.status>=200&&xhr.status<300?null:Error('Seasonal art unavailable'))};xhr.onerror=xhr.ontimeout=function(){finish(Error('Seasonal art unavailable'))};try{xhr.send()}catch(e){finish(e)}
}
function clear(host){while(host.firstChild)host.removeChild(host.firstChild)}
function attached(host){return root.contains(host)}
function fallback(host,theme){
 clear(host);host.removeAttribute('data-scene-ready');host.setAttribute('data-scene-fallback','');
 var layer=document.createElement('span');layer.className='campaign-fallback-atmosphere';layer.setAttribute('aria-hidden','true');
 var kinds={natal:'snow',halloween:'bat',blackfriday:'coupon',maes:'petal',namorados:'petal',carnaval:'confetti',pais:'confetti',reveillon:'spark',pascoa:'spark'};
 var kind=kinds[theme]||'spark';for(var i=0;i<9;i++){var p=document.createElement('i');p.className='campaign-fallback-particle '+kind;p.style.left=((i*37)%88+3)+'%';p.style.animationDelay=(-i*.71)+'s';if(kind==='coupon')p.textContent='%';layer.appendChild(p)}host.appendChild(layer)
}
function measure(host){
 var parent=host.parentNode;if(!parent||!parent.getBoundingClientRect)return;
 var logo=null;for(var i=0;i<parent.children.length;i++){var child=parent.children[i];if(child.classList.contains('brand')||child.classList.contains('vll-brand')||child.tagName==='IMG'){logo=child;break}}
 if(!logo)return;var a=parent.getBoundingClientRect(),b=logo.getBoundingClientRect(),left=host.classList.contains('left');
 if(a.width<1||b.width<1)return;
 var gap=a.width<=760?4:10;const edge=0;
 var available=Math.floor((left?b.left-a.left:a.right-b.right)-edge-gap);
 var target=a.width<=760?Math.min(70,Math.max(34,a.width*.12)):Math.min(168,Math.max(72,a.width*.11));
 var intensity=parent.getAttribute('data-season-intensity')||root.getAttribute('data-season-intensity');
 if(intensity==='moderada')target=a.width<=760?Math.min(83,Math.max(42,a.width*.14)):Math.min(190,Math.max(90,a.width*.13));
 if(intensity==='festiva')target=a.width<=760?Math.min(94,Math.max(48,a.width*.16)):Math.min(218,Math.max(112,a.width*.15));
 if(parent.classList.contains('campaign-admin-preview'))target=Math.min(135,a.width*(intensity==='festiva'?0.23:intensity==='moderada'?0.19:0.15));
 var w=Math.max(0,Math.min(available,target,a.height*160/88));host.style.width=w+'px';host.style.setProperty('height',(w*88/160)+'px','important');
 if(available<24)host.setAttribute('data-no-space','');else host.removeAttribute('data-no-space')
}
function render(host,state){
 var theme=host.getAttribute('data-theme'),side=host.classList.contains('right')?'right':'left';
 if(!has(theme)){clear(host);host.removeAttribute('data-scene-ready');return}
 var rev=++state.rev;fallback(host,theme);measure(host);
 load(theme,side,function(err,source){
  if(!attached(host)||state.rev!==rev)return;
  if(err){if(++state.failures<=2)state.timer=setTimeout(function(){if(attached(host)&&state.rev===rev)render(host,state)},state.failures*2500);return}
  try{var svg=parse(source);
   arr(svg.querySelectorAll('[data-motion]')).forEach(function(item){
    item.setAttribute('role','button');item.setAttribute('tabindex','0');item.setAttribute('aria-label',item.getAttribute('data-label')||'Animar enfeite');
    var timer;function activate(){clearTimeout(timer);item.classList.remove('is-active');void item.getBoundingClientRect();item.classList.add('is-active');timer=setTimeout(function(){item.classList.remove('is-active')},1300)}
    item.addEventListener(window.PointerEvent?'pointerenter':'mouseenter',function(e){if(!e.pointerType||e.pointerType==='mouse')activate()});
    item.addEventListener('click',function(e){e.stopPropagation();activate()});
    item.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '||e.keyCode===13||e.keyCode===32){e.preventDefault();activate()}});
   });
   clear(host);host.appendChild(svg);host.removeAttribute('data-scene-fallback');host.setAttribute('data-scene-ready','');measure(host)
  }catch(e){/* The independent fallback stays visible and animated. */}
 })
}
// Campaign activation is controlled only by the administration panel.
root.removeAttribute('data-season-motion');
try{localStorage.removeItem('vellor-season-motion')}catch(e){}
var resize=window.ResizeObserver?new ResizeObserver(function(){scenes.forEach(function(s){measure(s.host)})}):null;
function scan(){scheduled=false;scenes=scenes.filter(function(s){if(attached(s.host))return true;clearTimeout(s.timer);s.rev++;if(resize&&s.parent&&!attached(s.parent))resize.unobserve(s.parent);return false});
 arr(document.querySelectorAll('vellor-seasonal-scene.campaign-ornament')).forEach(function(host){var s=null;for(var i=0;i<scenes.length;i++)if(scenes[i].host===host){s=scenes[i];break}
 if(!s){s={host:host,parent:host.parentNode,rev:0,failures:0,theme:null};scenes.push(s);if(resize&&s.parent)resize.observe(s.parent)}
 var theme=host.getAttribute('data-theme');if(s.theme!==theme){s.theme=theme;s.failures=0;clearTimeout(s.timer);render(host,s)}measure(host)})}
function schedule(){if(scheduled)return;scheduled=true;(window.requestAnimationFrame||function(f){setTimeout(f,16)})(scan)}
if(window.MutationObserver){var observer=new MutationObserver(schedule);if(!document.getElementById('grid'))observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-theme','data-season','data-season-intensity','hidden']});else{observer.observe(root,{attributes:true,attributeFilter:['data-season','data-season-intensity']});arr(document.querySelectorAll('.site-header,.vll-site-header,.campaign-admin-preview')).forEach(function(host){observer.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['data-theme','data-season','data-season-intensity','hidden']})});}}else setInterval(schedule,1500);
window.addEventListener('resize',schedule);window.addEventListener('load',schedule);window.addEventListener('pageshow',schedule);document.addEventListener('visibilitychange',function(){if(!document.hidden)schedule()});
schedule()
})();

/* Natal: decorative overlay only. Original logo source, geometry and controls stay intact. */
(function(){'use strict';
if(window.__vellorChristmasDecoration)return;window.__vellorChristmasDecoration=true;
var root=document.documentElement,queued=false,records=[];
function schedule(){if(queued)return;queued=true;(window.requestAnimationFrame||function(fn){setTimeout(fn,16)})(scan)}
function active(host){return (host.getAttribute('data-season')||(host.classList.contains('site-header')?root.getAttribute('data-season'):null))==='natal'}
function visibleLogo(host){var list=host.querySelectorAll('.brand img,.vll-brand img,.campaign-admin-preview > img');for(var i=0;i<list.length;i++){var img=list[i],r=img.getBoundingClientRect();if(r.width>0&&r.height>0&&getComputedStyle(img).display!=='none'&&getComputedStyle(img).opacity!=='0')return img}return null}
function create(host){var layer=document.createElement('span');layer.className='vll-christmas-decoration';layer.setAttribute('aria-hidden','true');var snow=document.createElement('span');snow.className='vll-christmas-snow';
 for(var i=0;i<32;i++){var flake=document.createElement('i');flake.style.setProperty('--flake-x',((i*37+7)%100)+'%');flake.style.setProperty('--flake-size',(1.4+(i%4)*.65)+'px');flake.style.setProperty('--flake-time',(5.1+(i%7)*.58)+'s');flake.style.setProperty('--flake-delay',(-i*.79)+'s');flake.style.setProperty('--flake-drift',((i%2?1:-1)*(7+i%6*3))+'px');snow.appendChild(flake)}
 var canvas=document.createElement('canvas');canvas.className='vll-christmas-logo-decoration';layer.appendChild(snow);layer.appendChild(canvas);host.appendChild(layer);return {host:host,layer:layer,canvas:canvas,img:null,key:'',painted:false}}
function decorate(record,img){var host=record.host,canvas=record.canvas,rect=img.getBoundingClientRect(),parent=host.getBoundingClientRect(),w=img.naturalWidth,h=img.naturalHeight;if(!img.complete||!w||!h||!rect.width||!rect.height)return;
 // CSS object-fit:contain can letterbox the original logo. Match its rendered pixels.
 var scale=Math.min(rect.width/w,rect.height/h),rw=w*scale,rh=h*scale;
 canvas.style.left=(rect.left-parent.left+(rect.width-rw)/2)+'px';canvas.style.top=(rect.top-parent.top+(rect.height-rh)/2)+'px';canvas.style.width=rw+'px';canvas.style.height=rh+'px';
 var key=img.currentSrc||img.src;if(record.key===key&&record.painted)return;
 record.key=key;record.painted=false;
 try{
 var source=document.createElement('canvas');source.width=1000;source.height=Math.round(1000*h/w);var sw=source.width,sh=source.height,ctx=source.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,sw,sh);
 var rgba=ctx.getImageData(0,0,sw,sh).data,top=[],minY=sh,maxX=0,minX=sw;
 for(var x=0;x<sw;x++){var found=-1;for(var y=0;y<Math.floor(sh*.64);y++){if(rgba[(y*sw+x)*4+3]>145){found=y;break}}top[x]=found;if(found>=0){minY=Math.min(minY,found);minX=Math.min(minX,x);maxX=Math.max(maxX,x)}}
 if(minX>=maxX)return;
 canvas.width=sw;canvas.height=sh;var g=canvas.getContext('2d');var cap=Math.max(5,sh*.037);
 // Accumulation follows the alpha contour of the actual image, not a recreated font.
 // Only nearly horizontal, upper-facing ridges receive a narrow snow cap.
 var grad=g.createLinearGradient(0,0,0,sh*.65);grad.addColorStop(0,'#fffef9');grad.addColorStop(.65,'#e9f4fa');grad.addColorStop(1,'#b9d1e0');
 g.fillStyle=grad;g.shadowColor='rgba(12,24,31,.28)';g.shadowBlur=2;g.shadowOffsetY=1;
 var run=[];function flush(){if(run.length>=9){g.beginPath();for(var j=0;j<run.length;j++){var pt=run[j],xx=pt[0],yy=pt[1]-cap*.66-Math.sin(j*.55)*cap*.14;if(j===0)g.moveTo(xx,yy);else g.lineTo(xx,yy)}for(var j=run.length-1;j>=0;j--){var pt=run[j];g.lineTo(pt[0],pt[1]+cap*.25+Math.sin(j*.31)*cap*.11)}g.closePath();g.fill()}run=[]}
 for(var x=3;x<sw-3;x++){var y=top[x],near=top[x-3],far=top[x+3];if(y>=0&&y<minY+sh*.33&&near>=0&&far>=0&&Math.abs(near-far)<cap*1.35){if(run.length&&Math.abs(y-run[run.length-1][1])>cap*.7)flush();run.push([x,y])}else flush()}flush();
 g.shadowBlur=0;g.shadowOffsetY=0;
 // Small holly sprig at the bottom-left of VL; never covers the wordmark.
 var hx=minX+Math.min(55,(maxX-minX)*.06),hy=sh*.71;g.save();g.translate(hx,hy);var k=sh/236;g.scale(k,k);
 function leaf(angle){g.save();g.rotate(angle);g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-10,-8,-7,-15);g.lineTo(-15,-24);g.lineTo(-7,-25);g.lineTo(-5,-36);g.lineTo(1,-28);g.lineTo(9,-32);g.lineTo(8,-21);g.lineTo(15,-17);g.quadraticCurveTo(12,-4,0,0);g.fillStyle='#315f37';g.fill();g.strokeStyle='#a5b777';g.lineWidth=1.15;g.stroke();g.beginPath();g.moveTo(0,0);g.lineTo(0,-27);g.stroke();g.restore()}
 leaf(-57*Math.PI/180);leaf(36*Math.PI/180);leaf(105*Math.PI/180);
 [[-3,-3],[7,-1],[2,7]].forEach(function(p){var r=g.createRadialGradient(p[0]-2,p[1]-2,0,p[0],p[1],5);r.addColorStop(0,'#ffad9c');r.addColorStop(.38,'#cf3137');r.addColorStop(1,'#791921');g.fillStyle=r;g.beginPath();g.arc(p[0],p[1],5,0,Math.PI*2);g.fill()});g.restore();
 // Restrained festive glints on either side of the wordmark.
 g.fillStyle='#efd69f';[[minX+sh*.19,minY+sh*.15],[maxX-sh*.06,minY+sh*.17],[maxX-sh*.12,sh*.69]].forEach(function(p,i){var r=sh*(i===0?.027:.017);g.beginPath();g.moveTo(p[0],p[1]-r);g.lineTo(p[0]+r*.22,p[1]-r*.22);g.lineTo(p[0]+r,p[1]);g.lineTo(p[0]+r*.22,p[1]+r*.22);g.lineTo(p[0],p[1]+r);g.lineTo(p[0]-r*.22,p[1]+r*.22);g.lineTo(p[0]-r,p[1]);g.lineTo(p[0]-r*.22,p[1]-r*.22);g.closePath();g.fill()});
 record.painted=true;canvas.setAttribute('data-snow-ready','');
 }catch(e){canvas.removeAttribute('data-snow-ready');}
}
function scan(){queued=false;
 records=records.filter(function(r){if(root.contains(r.host)&&active(r.host))return true;if(r.layer.parentNode)r.layer.parentNode.removeChild(r.layer);return false});
 var hosts=document.querySelectorAll('.site-header,.vll-site-header,.campaign-admin-preview');
 for(var i=0;i<hosts.length;i++){var host=hosts[i];if(!active(host))continue;var r=null;for(var j=0;j<records.length;j++)if(records[j].host===host){r=records[j];break}if(!r){r=create(host);records.push(r)}var img=visibleLogo(host);if(img){if(r.img!==img){r.img=img;img.addEventListener('load',schedule,{once:true})}decorate(r,img)}}
}
if(window.MutationObserver){var observer=new MutationObserver(schedule);if(!document.getElementById('grid'))observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-season','data-season-intensity','data-department-theme','src','hidden']});else{observer.observe(root,{attributes:true,attributeFilter:['data-season','data-season-intensity','data-department-theme']});var observed=document.querySelectorAll('.site-header,.vll-site-header,.campaign-admin-preview');for(var i=0;i<observed.length;i++)observer.observe(observed[i],{childList:true,subtree:true,attributes:true,attributeFilter:['data-season','data-season-intensity','src','hidden']});}}
window.addEventListener('resize',schedule);window.addEventListener('load',schedule);window.addEventListener('pageshow',schedule);schedule();
})();

/* Reveillon: realistic rising rockets and fading ballistic trails. */
(function(){'use strict';
if(window.__vellorNewYear2027)return;window.__vellorNewYear2027=true;
var root=document.documentElement,target=Date.parse('2027-01-01T00:00:00-03:00'),end=Date.parse('2027-01-06T00:00:00-03:00'),records=[],timer=null, reduced=matchMedia('(prefers-reduced-motion: reduce)');
function active(h){return (h.getAttribute('data-season')||root.getAttribute('data-season'))==='reveillon'&&Date.now()<end}
function make(h){var c=document.createElement('canvas');c.setAttribute('aria-hidden','true');c.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;display:block;max-width:none;max-height:none;opacity:1';h.appendChild(c);var clock=document.createElement('div');clock.setAttribute('role','timer');clock.className='vll-newyear-clock';clock.style.cssText='position:absolute;top:50%;transform:translateY(-50%);z-index:2;text-align:center;color:#fff4d6;font:400 20px "Arial Narrow","Roboto Condensed","Liberation Sans Narrow",Arial,sans-serif;white-space:nowrap;pointer-events:none;text-shadow:0 1px 2px #000;font-stretch:condensed;line-height:1';h.appendChild(clock);return {host:h,canvas:c,clock:clock,ctx:c.getContext('2d'),bursts:[],next:0}}
function bounds(r){var h=r.host,p=h.getBoundingClientRect(),logo=h.querySelector('.brand,.vll-brand'),b=logo&&logo.getBoundingClientRect(),l=h.querySelector('.hd-left,.vll-header-left'),rr=h.querySelector('.hd-right,.vll-header-right'),lc=l?Array.from(l.querySelectorAll('button,a')).filter(function(e){return e.getClientRects().length}):[],rc=rr?Array.from(rr.querySelectorAll('button,a')).filter(function(e){return e.getClientRects().length}):[],left=lc.length?Math.max.apply(null,lc.map(function(e){return e.getBoundingClientRect().right-p.left}))+8:40,right=rc.length?Math.min.apply(null,rc.map(function(e){return e.getBoundingClientRect().left-p.left}))-8:p.width-90;return [Math.max(0,left),b?b.left-p.left:p.width*.35,b?b.right-p.left:p.width*.65,Math.min(p.width,right)]}
function tick(){records=records.filter(function(r){if(root.contains(r.host)&&active(r.host))return true;r.canvas.remove();r.clock.remove();return false});document.querySelectorAll('.site-header,.vll-site-header').forEach(function(h){if(active(h)&&!records.some(function(r){return r.host===h}))records.push(make(h))});var s=Math.max(0,Math.ceil((target-Date.now())/1000)),pad=function(n){return String(n).padStart(2,'0')};records.forEach(function(r){var b=bounds(r),space=b[1]-b[0];r.clock.style.left=(b[0]+space*.5)+'px';r.clock.style.transform='translate(-50%,-50%)';r.clock.style.fontSize=Math.max(10,Math.min(42,space/6.5,r.host.clientHeight*.48))+'px';r.clock.style.maxWidth=Math.max(0,space-6)+'px';r.clock.style.overflow='hidden';r.clock.style.visibility=space<55?'hidden':'visible';var label=s?pad(Math.floor(s/86400))+'d '+pad(Math.floor(s/3600)%24)+'h '+pad(Math.floor(s/60)%60)+'m '+pad(s%60)+'s':'Feliz 2027!';if(r.clock.dataset.value!==label){r.clock.dataset.value=label;r.clock.replaceChildren();if(s){var heading=document.createElement('div');heading.textContent='CONTAGEM PARA 2027';heading.style.cssText='font-size:.27em;letter-spacing:.14em;margin-bottom:4px';r.clock.appendChild(heading);var line=document.createElement('div');line.style.cssText='display:flex;justify-content:center;gap:.32em;font-variant-numeric:tabular-nums';[Math.floor(s/86400),Math.floor(s/3600)%24,Math.floor(s/60)%60,s%60].forEach(function(n,i){var cell=document.createElement('span'),unit=document.createElement('small');cell.textContent=pad(n);unit.textContent=['DIAS','HORAS','MIN','SEG'][i];unit.style.cssText='display:block;font-size:.25em;letter-spacing:.05em';cell.appendChild(unit);line.appendChild(cell)});r.clock.appendChild(line)}else r.clock.textContent=label}})}
function paint(){var now=performance.now();records.forEach(function(r){var c=r.canvas,g=r.ctx,w=c.clientWidth,h=c.clientHeight;if(!g||!w||!h)return;if(c.width!==w||c.height!==h){c.width=w;c.height=h}g.clearRect(0,0,w,h);var b=bounds(r);
if(now>r.next){r.next=now+230;[0,2,0,2].forEach(function(side){var lo=side===0?0:b[2],hi=side===0?b[1]:w;if(hi-lo<22)return;var fan=Math.random()<.32,x=lo+(hi-lo)*(.08+Math.random()*.84),y=fan?h*.96:h*(.12+Math.random()*.68),color=['#ffcf68','#ff508e','#59d9ff','#b584ff','#76ffad','#ff9850'][Math.floor(Math.random()*6)],ps=[],scale=Math.min(h*(.45+Math.random()*.65),(hi-lo)*.45),n=fan?28:48;for(var i=0;i<n;i++){var a=fan?(-Math.PI*.94+Math.PI*.88*i/n):i*Math.PI*2/n+Math.random()*.13,v=scale*(.48+Math.random()*.65);ps.push([Math.cos(a)*v,Math.sin(a)*v,Math.random(),Math.random()*.3])}r.bursts.push({x:x,y:y,start:now,color:color,ps:ps,lo:lo,hi:hi,fan:fan})})}
r.bursts=r.bursts.filter(function(f){return now-f.start<2100});g.globalCompositeOperation='lighter';r.bursts.forEach(function(f){g.save();g.beginPath();g.rect(f.lo,0,f.hi-f.lo,h);g.clip();var t=(now-f.start)/1000;g.strokeStyle=f.color;g.shadowColor=f.color;g.shadowBlur=0;
if(!f.fan&&t<.28){var y=h+(f.y-h)*t/.28;g.globalAlpha=.85;g.beginPath();g.moveTo(f.x,y+15);g.lineTo(f.x,y);g.stroke()}else{var u=t-(f.fan?0:.28);if(u<.08){g.globalAlpha=.5*(1-u/.08);g.fillStyle='#fff8dc';g.beginPath();g.arc(f.x,f.y,3,0,Math.PI*2);g.fill()}
f.ps.forEach(function(p){var age=u-p[3];if(age<0)return;var fade=Math.max(0,1-age/1.65);if(!fade)return;g.lineWidth=.45+p[2]*.55;for(var j=0;j<5;j++){var q=Math.max(0,age-j*.045),prev=Math.max(0,q-.045),d=1-Math.exp(-q*2.2),old=1-Math.exp(-prev*2.2);g.globalAlpha=fade*(1-j/5)*(.65+.35*p[2]);g.strokeStyle=j===0&&p[2]>.8?'#fff5d6':f.color;g.beginPath();g.moveTo(f.x+p[0]*old,f.y+p[1]*old+h*.20*prev*prev);g.lineTo(f.x+p[0]*d,f.y+p[1]*d+h*.20*q*q);g.stroke()}if(p[2]>.78&&Math.sin(age*45+p[2]*30)>.2){g.globalAlpha=fade;g.fillStyle='#fff';g.fillRect(f.x+p[0]*(1-Math.exp(-age*2.2)),f.y+p[1]*(1-Math.exp(-age*2.2))+h*.20*age*age,1,1)}})}g.restore()});g.globalAlpha=1;g.globalCompositeOperation='source-over'})}
function frame(){if(!records.length||document.hidden){timer=null;return}paint();timer=requestAnimationFrame(frame)}
function refresh(){tick();if(!timer&&records.length&&!document.hidden)frame();if(reduced.matches&&document.hidden)records.forEach(function(r){var g=r.ctx,c=r.canvas;if(!g)return;c.width=c.clientWidth;c.height=c.clientHeight;var b=bounds(r);[0,2].forEach(function(i){var x=(b[i]+b[i+1])/2,y=c.height*.42,rad=Math.min(c.height*.36,(b[i+1]-b[i])*.35);g.strokeStyle=i?'#ffad69':'#70dfff';g.shadowColor=g.strokeStyle;g.shadowBlur=4;for(var j=0;j<48;j++){var a=j*Math.PI/24;g.beginPath();g.moveTo(x+Math.cos(a)*rad*.3,y+Math.sin(a)*rad*.3);g.lineTo(x+Math.cos(a)*rad,y+Math.sin(a)*rad);g.stroke()}})})}
setInterval(refresh,1000);document.addEventListener('visibilitychange',refresh);refresh();
})();
