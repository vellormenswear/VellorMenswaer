import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
test('editor identifica produtos importados sem modificar a integração YouDraw ou regras comerciais',()=>{
 const ui=read('components/ProductEditor.jsx'),api=read('app/api/admin/[resource]/route.js'),svc=read('lib/admin-catalog-service.js'),edit=read('lib/supplier-api-admin-listing.js');
 assert.match(ui,/\['youdraw','api'\]\.includes\(initial.integration_provider\)/);
 assert.match(api,/sub.integration_provider=\\'api\\'/);
 assert.match(svc,/await updateYouDrawAdminListing\(c,u,x,row\);await saveFashionStyles\(c,u,row.id,x.product.fashion_styles\);return result;/);
 assert.match(svc,/await updateApiAdminListing\(c,u,x,api\);await saveFashionStyles\(c,u,api.id,x.product.fashion_styles\);return result;/);
 assert.match(edit,/JOIN supplier_api_variant_refs/);
 assert.match(edit,/UPDATE product_variants SET price_cents=/);
 assert.doesNotMatch(edit,/UPDATE product_variants SET (?:sku|supplier_cost_cents|stock|sizes|label)/);
 assert.match(edit,/saveShowcasePhoto/);
});
