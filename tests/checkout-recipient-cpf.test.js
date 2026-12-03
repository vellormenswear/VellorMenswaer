import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeRecipientCpf} from '../lib/youdraw-rules.mjs';
const page=readFileSync('app/finalizar/page.jsx','utf8');
const checkout=readFileSync('app/api/infinitepay/[action]/route.js','utf8');
const quote=readFileSync('app/api/checkout/[action]/route.js','utf8');
const commerce=readFileSync('lib/commerce.js','utf8');
test('CPF checksum: missing, malformed and repeated digits rejected; formatted or unformatted valid CPF accepted',()=>{
 for(const value of [undefined,null,'','12345678901','11111111111','529.982.247-24','123','foo52998224725'])assert.equal(normalizeRecipientCpf(value),null);
 assert.equal(normalizeRecipientCpf('529.982.247-25'),'52998224725');
 assert.equal(normalizeRecipientCpf('52998224725'),'52998224725');
});
test('all new checkouts require valid recipient CPF, including ordinary suppliers and idempotent retries',()=>{
 assert.match(commerce,/requires_recipient_cpf:true,requires_shipping_quote:hasYouDraw/);
 assert.ok(checkout.indexOf("ensure(recipientCpf,'Informe um CPF válido")<checkout.indexOf("const prior=await sql"));
 assert.ok(checkout.indexOf("ensure(recipientCpf,'Informe um CPF válido")<checkout.indexOf('const quote=await quoteCart'));
 assert.ok(checkout.indexOf("INSERT INTO youdraw_recipient_documents")<checkout.indexOf('for(const g of list)'));
 assert.match(checkout,/ensure\(normalizeRecipientCpf\(document\?\.cpf\)/);
 assert.match(quote,/recipientCpfSaved=Boolean\(normalizeRecipientCpf\(saved.rows\[0\]\?\.cpf\)\)/);
 assert.match(page,/recipientCpf.trim\(\)\?Boolean\(normalizeRecipientCpf\(recipientCpf\)\):quote.recipient_cpf_saved===true/);
 assert.match(page,/CPF do destinatário \(obrigatório\)/);
 assert.doesNotMatch(page,/requires_recipient_cpf/);
});
test('customer checkout shows delivery dates without naming the store or supplier, preserving freight calculation',()=>{
 assert.match(page,/VellorDeliveryDate\(quote\.delivery_days\)/);
 assert.doesNotMatch(page,/Prazo de entrega estipulado pela VellorWear/);
 assert.match(page,/Frete: \{quote\?\.requires_shipping_quote\?/);
 assert.doesNotMatch(page,/YouDraw/);
 assert.doesNotMatch(commerce,/HttpError\([^)]*YouDraw/);
 assert.doesNotMatch(checkout,/Cotação da YouDraw/);
 assert.match(commerce,/applyProviderFreight\(planQuantityDiscount/);
});
