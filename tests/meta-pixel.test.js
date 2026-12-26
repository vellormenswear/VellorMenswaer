import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {browserPolicy} from '../lib/browser-policy.mjs';

const pixel = readFileSync(new URL('../public/meta-pixel.js', import.meta.url), 'utf8');
const storefront = readFileSync(new URL('../public/vitrine.html', import.meta.url), 'utf8');
const layout = readFileSync(new URL('../app/layout.jsx', import.meta.url), 'utf8');
const privacy = readFileSync(new URL('../lib/vellor-policies.mjs', import.meta.url), 'utf8');

function loadPixel(choice, pathname = '/') {
  const injected = [];
  const values = new Map();
  if (choice !== null) values.set('vellor-marketing-consent-v1', choice);
  const document = {
    readyState: 'loading',
    addEventListener() {},
    getElementsByTagName() {
      return [{parentNode: {insertBefore(node) { injected.push(node); }}}];
    },
    createElement() { return {}; }
  };
  const window = {};
  const context = {
    window,
    document,
    location: {pathname},
    localStorage: {
      getItem(key) { return values.get(key) ?? null; },
      setItem(key, value) { values.set(key, value); }
    }
  };
  runInNewContext(pixel, context);
  return {window, injected, values};
}

test('Meta Pixel is linked from both storefront entry points', () => {
  assert.match(storefront.slice(0, storefront.indexOf('</head>')), /meta-pixel\.js/);
  assert.match(layout, /meta-pixel\.js/);
  assert.match(pixel, /2695035374291959/);
});

test('Pixel loads and sends a single PageView only after previously saved opt-in', () => {
  const pending = loadPixel(null);
  const declined = loadPixel('declined');
  const accepted = loadPixel('accepted');
  assert.equal(pending.injected.length, 0);
  assert.equal(declined.injected.length, 0);
  assert.equal(accepted.injected.length, 1);
  assert.equal(accepted.injected[0].src, 'https://connect.facebook.net/en_US/fbevents.js');
  assert.equal(accepted.window.fbq.queue.filter(x => x[0] === 'track' && x[1] === 'PageView').length, 1);
  assert.equal(accepted.window.fbq.queue.find(x => x[0] === 'init')[1], '2695035374291959');
});

test('Admin pages do not start advertising tracking', () => {
  assert.equal(loadPixel('accepted', '/admin').injected.length, 0);
});

test('Security policy permits required Meta endpoints without opening arbitrary script hosts', () => {
  const policy = browserPolicy('testnonce');
  assert.match(policy, /script-src[^;]*https:\/\/connect\.facebook\.net/);
  assert.match(policy, /connect-src[^;]*https:\/\/www\.facebook\.com/);
  assert.doesNotMatch(policy, /script-src[^;]*\*/);
});

test('Privacy policy explains Meta measurement and preference controls', () => {
  assert.match(privacy, /Píxel da Meta/);
  assert.match(privacy, /Preferências de publicidade/);
});

test('commerce tracking respects current consent and deduplicates verified purchase IDs', () => {
  const pending=loadPixel(null);
  const denied=loadPixel('declined');
  assert.equal(pending.window.VellorMeta.track('AddToCart',{value:59.90}),false);
  assert.equal(denied.window.VellorMeta.track('Purchase',{value:59.90},'purchase-test'),false);
  const {window,values}=loadPixel('accepted');
  assert.equal(window.VellorMeta.track('ViewContent',{content_ids:['SKU'],currency:'BRL',value:59.9,cpf:'never'}),true);
  assert.equal(window.fbq.queue.find(x=>x[1]==='ViewContent')[2].cpf,undefined);
  assert.equal(window.VellorMeta.track('Purchase',{value:59.9,currency:'BRL'},'purchase-test'),true);
  assert.equal(window.VellorMeta.track('Purchase',{value:59.9,currency:'BRL'},'purchase-test'),false);
  assert.equal(window.fbq.queue.filter(x=>x[0]==='track'&&x[1]==='Purchase').length,1);
  assert.equal(window.fbq.queue.find(x=>x[1]==='Purchase')[3].eventID,'purchase-test');
  assert.equal(window.VellorMeta.wantsPurchase('test'),false);
  values.set('vellor-marketing-consent-v1','declined');
  assert.equal(window.VellorMeta.track('Search',{}),false);
});

test('supplier portal never starts advertising tracking',()=>{
  assert.equal(loadPixel('accepted','/fornecedor').injected.length,0);
});
