/* VellorWear Meta Pixel: public ID only. Advertising tracking starts after opt-in. */
(function () {
  'use strict';
  if (window.__vellorMetaPixelBootstrapped) return;
  window.__vellorMetaPixelBootstrapped = true;
  if (/^\/(?:admin|api|fornecedor)(?:\/|$)/.test(location.pathname)) return;

  var PIXEL_ID = '2695035374291959';
  var STORAGE_KEY = 'vellor-marketing-consent-v1';
  var enabled = false;
  var initialized = false;
  var sent = new Set();
  function syncConsentCookie(choice){try{var suffix='; Path=/; Max-Age=15552000; SameSite=Lax; Secure';document.cookie='vellor_marketing_consent='+(choice==='accepted'?'accepted':'declined')+suffix;if(choice==='accepted'){var id=localStorage.getItem('vellor-marketing-id-v1');if(!id&&window.crypto&&window.crypto.randomUUID){id=window.crypto.randomUUID();localStorage.setItem('vellor-marketing-id-v1',id)}if(id)document.cookie='vellor_marketing_id='+id+suffix}}catch(_){}}
  function revokeServer(){try{var id=(document.cookie||'').split(';').map(function(x){return x.trim()}).find(function(x){return x.indexOf('vellor_marketing_id=')===0});if(id&&typeof fetch==='function')fetch('/api/meta/revoke',{method:'POST',credentials:'same-origin',keepalive:true}).then(function(r){if(r.ok&&savedChoice()!=='accepted'&&(document.cookie||'').split(';').map(function(x){return x.trim()}).includes(id))document.cookie='vellor_marketing_id=; Path=/; Max-Age=0; SameSite=Lax; Secure'}).catch(function(){});localStorage.removeItem('vellor-marketing-id-v1')}catch(_){}}
  function permitted(){return !/^\\/(?:admin|api|fornecedor)(?:\\/|$)/.test(location.pathname)}
  function wantsPurchase(batch){try{return enabled&&savedChoice()==='accepted'&&permitted()&&(!batch||!localStorage.getItem('vellor-meta-event:purchase-'+batch))}catch(_){return false}}
  function ready(){try{window.dispatchEvent(new Event('vellor:meta-ready'))}catch(_){}}
  var allowed = new Set(['ViewContent','Search','AddToCart','InitiateCheckout','Purchase']);
  function track(name, data, eventId) {
    try {
      if (!enabled || !permitted() || savedChoice() !== 'accepted' || !allowed.has(name) || typeof window.fbq !== 'function') return false;
      if(eventId && sent.has(eventId)) return false;
      if(eventId && name==='Purchase'){try{if(localStorage.getItem('vellor-meta-event:'+eventId))return false}catch(_){}}
      var payload = {};
      ['content_ids','content_type','value','currency','num_items','contents','search_string'].forEach(function(k){ if (data && Object.prototype.hasOwnProperty.call(data,k)) payload[k]=data[k]; });
      if(eventId) window.fbq('track',name,payload,{eventID:eventId}); else window.fbq('track',name,payload);
      if(eventId){sent.add(eventId); if(name==='Purchase')try{localStorage.setItem('vellor-meta-event:'+eventId,'1')}catch(_){}}
      return true;
    } catch (_) { return false; }
  }
  window.VellorMeta = {track:track,wantsPurchase:wantsPurchase};

  function savedChoice() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (_) { return null; }
  }

  function saveChoice(value) {
    try { localStorage.setItem(STORAGE_KEY, value); } catch (_) { /* Private mode. */ }
  }

  function enablePixel() {
    if (enabled || !permitted()) return;
    enabled = true;
    if (!window.fbq) {
      !function (f, b, e, v, n, t, s) {
        if (f.fbq) return;
        n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
        if (!f._fbq) f._fbq = n;
        n.push = n;
        n.loaded = true;
        n.version = '2.0';
        n.queue = [];
        t = b.createElement(e);
        t.async = true;
        t.src = v;
        s = b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t, s);
      }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    }
    if (!initialized) { window.fbq('set','autoConfig',false,PIXEL_ID); window.fbq('init', PIXEL_ID); initialized = true; }
    window.fbq('consent', 'grant');
    window.fbq('track', 'PageView');
    ready();
  }

  function revokePixel() {
    if (!enabled || typeof window.fbq !== 'function') return;
    window.fbq('consent', 'revoke');
    enabled = false;
    // Remove the first-party Meta identifiers when consent is withdrawn.
    ['_fbp', '_fbc'].forEach(function (name) {
      document.cookie = name + '=; Max-Age=0; Path=/; SameSite=Lax';
      document.cookie = name + '=; Max-Age=0; Path=/; Domain=.vellorwear.com.br; SameSite=Lax';
    });
  }

  function css() {
    if (document.getElementById('vellor-meta-consent-style')) return;
    var node = document.createElement('style');
    node.id = 'vellor-meta-consent-style';
    node.textContent = '#vellor-marketing-consent{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;max-width:720px;margin:auto;box-sizing:border-box;background:linear-gradient(145deg,#092e25,#183b2e 60%,#253a2b);color:#fff;border:2px solid transparent;background:var(--vll-brand-gradient,linear-gradient(90deg,#10362c 0%,#242326 50%,#401328 100%)) padding-box,linear-gradient(90deg,#183b2e,#9a855a 45%,#f1ddaa 55%,#12392c) border-box;border-radius:12px;box-shadow:0 12px 32px #0005;padding:16px;font:14px/1.45 system-ui,-apple-system,sans-serif}#vellor-marketing-consent p{margin:0 0 12px}#vellor-marketing-consent a{color:#fff;text-decoration:underline}#vellor-marketing-consent .vellor-meta-actions{display:flex;flex-wrap:wrap;gap:8px}#vellor-marketing-consent button{font:600 14px/1.2 system-ui,-apple-system,sans-serif;border-radius:8px;border:1px solid #fff;padding:10px 16px;cursor:pointer;min-height:40px}#vellor-meta-accept{background:#fff;color:#092f25}#vellor-meta-decline{background:transparent;color:#fff}#vellor-meta-preferences{display:inline-block;background:transparent;color:inherit;font:inherit;text-decoration:underline;border:0;padding:5px 0;cursor:pointer}@media(max-width:480px){#vellor-marketing-consent{left:8px;right:8px;bottom:8px;padding:14px}}';
    document.head.appendChild(node);
  }

  function closeBanner() {
    var banner = document.getElementById('vellor-marketing-consent');
    if (banner) banner.remove();
  }

  function choose(accepted) {
    saveChoice(accepted ? 'accepted' : 'declined');
    syncConsentCookie(accepted?'accepted':'declined');
    if (accepted) enablePixel();
    else { revokePixel(); revokeServer(); }
    closeBanner();
  }

  function banner() {
    if (document.getElementById('vellor-marketing-consent')) return;
    css();
    var el = document.createElement('section');
    el.id = 'vellor-marketing-consent';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Preferências de privacidade');
    var message = document.createElement('p');
    message.appendChild(document.createTextNode('Podemos usar cookies e medições opcionais da Meta, inclusive de compras confirmadas, para melhorar nossos anúncios? Você pode recusar e continuar comprando normalmente. '));
    var policy = document.createElement('a');
    policy.href = '/privacidade';
    policy.textContent = 'Política de privacidade';
    message.appendChild(policy);
    var actions = document.createElement('div');
    actions.className = 'vellor-meta-actions';
    var accept = document.createElement('button');
    accept.id = 'vellor-meta-accept';
    accept.type = 'button';
    accept.textContent = 'Aceitar';
    accept.addEventListener('click', function () { choose(true); });
    var decline = document.createElement('button');
    decline.id = 'vellor-meta-decline';
    decline.type = 'button';
    decline.textContent = 'Recusar';
    decline.addEventListener('click', function () { choose(false); });
    actions.appendChild(accept);
    actions.appendChild(decline);
    el.appendChild(message);
    el.appendChild(actions);
    document.body.appendChild(el);
  }

  function preferencesLink() {
    if (document.getElementById('vellor-meta-preferences')) return;
    css();
    var control = document.createElement('button');
    control.id = 'vellor-meta-preferences';
    control.type = 'button';
    control.textContent = 'Preferências de publicidade';
    control.addEventListener('click', banner);
    var footer = document.querySelector('footer');
    (footer || document.body).appendChild(control);
  }

  function setup() {
    preferencesLink();
    if (!savedChoice()) banner();
  }

  syncConsentCookie(savedChoice());
  if (savedChoice() === 'accepted') enablePixel();
  else revokeServer();
  if(typeof window.addEventListener==='function')window.addEventListener('storage',function(e){if(e.key===STORAGE_KEY){syncConsentCookie(savedChoice());if(savedChoice()==='accepted'&&permitted())enablePixel();else {revokePixel();revokeServer();}}});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true });
  else setup();
})();