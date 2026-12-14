import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('freight consultation stays in original checkout layout, with no new storefront or cart sections',()=>{
 const storefront=read('../public/vellor-approved.js'),route=read('../app/api/checkout/[action]/route.js'),checkout=read('../app/finalizar/page.jsx');
 assert.doesNotMatch(storefront,/freightPreviewMarkup|data-freight-preview|checkout\/freight-preview/);
 assert.doesNotMatch(route,/action==='freight-preview'/);
 assert.equal((checkout.match(/<h2>Frete<\/h2>/g)||[]).length,1);
 assert.match(checkout,/quote\.shipping_options\.options\.map/);
 assert.match(checkout,/quote&&quote\.requestCoupon===coupon/);
 assert.match(checkout,/summary\?\.items\?\.map/);
});
