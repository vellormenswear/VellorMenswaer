import {isSneckersWatch} from '@/lib/superfrete-config.mjs';
import {quoteSneckers,publicSneckersQuote} from '@/lib/superfrete-checkout.mjs';
import {CAMPAIGN_JOIN,CAMPAIGN_PRICE,CAMPAIGN_DISCOUNT,CAMPAIGN_PIX_JOIN,CAMPAIGN_PIX_PRICE,CAMPAIGN_MARGIN_EXCEPTION} from '@/lib/campaign-pricing.mjs';
import {readQuantityRule,planQuantityDiscount} from '@/lib/quantity-discount.mjs';
import {approvedAffiliate} from '@/lib/affiliate-service';
import {affiliateOriginal} from '@/lib/affiliate-rules.mjs';
import {sql} from '@/lib/db';import {HttpError,ensure} from '@/lib/http';
import {stockAllowsQuantity} from '@/lib/stock-availability.mjs';
import {applyProviderFreight,quoteProviderFreight} from '@/lib/youdraw-checkout.mjs';
import {CATALOG_IMAGE,CATALOG_FROM,CATALOG_WHERE} from '@/lib/catalog-query.mjs';
export function money(cents){return Number(cents/100).toFixed(2)}
export function computeDiscount(subtotal,coupon){if(!coupon)return 0;let amount=coupon.discount_type==='percent'?Math.floor(subtotal*Number(coupon.amount)/10000):Number(coupon.amount);return Math.max(0,Math.min(amount,subtotal))}
export async function quoteCart(items,couponCode='',{includeInternal=false,address=null,query=sql,providerClient,userId=null,shippingService,superfreteClient}={}){
 ensure(Array.isArray(items)&&items.length>0&&items.length<=30,'Seu carrinho deve conter entre 1 e 30 itens.');
 const lines=[],skuSet=new Set(),requested=[];
 for(const item of items){
 ensure(item&&typeof item.sku==='string'&&item.sku.length>0&&item.sku.length<=120,'SKU inválido.');
 const sku=item.sku,qty=Number(item.qty),size=String(item.size||'').trim().slice(0,30),key=JSON.stringify([sku,size]);
 ensure(!skuSet.has(key),'Produtos repetidos no carrinho.');skuSet.add(key);
 ensure(Number.isInteger(qty)&&qty>=1&&qty<=10,'Quantidade inválida.');
 requested.push({sku,qty,size});
 }
 const skus=[...new Set(requested.map(i=>i.sku))];
 const r=await query(`SELECT v.id,p.id AS product_id,v.sku,v.label,(${CAMPAIGN_PRICE}) AS price_cents,${CAMPAIGN_DISCOUNT} AS promotion_discount_cents,${CAMPAIGN_MARGIN_EXCEPTION} AS christmas_margin_exception,(${CAMPAIGN_PIX_PRICE}) AS pix_unit_cents,p.supplier_id,p.category_id,s.integration_provider,yr.external_sku AS source_sku,v.original_price_cents,v.sizes,v.stock,v.stock_mode,v.active,v.supplier_available,v.supplier_cost_cents,${CATALOG_IMAGE} AS primary_image_url,p.name,p.shipping,p.active AS product_active,p.hidden ${CATALOG_FROM} LEFT JOIN youdraw_variant_refs yr ON yr.variant_id=v.id ${CAMPAIGN_JOIN} ${CAMPAIGN_PIX_JOIN} WHERE ${CATALOG_WHERE} AND v.sku=ANY($1::text[])`,[skus]);
 const bySku=new Map(r.rows.map(p=>[p.sku,p])),quantities=new Map();
 for(const {sku,qty,size} of requested){
 const p=bySku.get(sku);ensure(p&&p.product_active&&p.active&&p.supplier_available&&!p.hidden&&p.shipping==='nacional','Produto indisponível no catálogo.',409);
 ensure(Number.isInteger(p.price_cents)&&p.price_cents>0&&Number.isInteger(p.supplier_cost_cents)&&p.supplier_cost_cents>0&&p.price_cents>p.supplier_cost_cents&&p.primary_image_url,'Produto indisponível para venda.',409);
 if(p.sizes.length)ensure(p.sizes.includes(size),'Escolha um tamanho disponível.',400);
 ensure(stockAllowsQuantity(p.stock_mode,p.stock,qty),'Produto indisponível.',409);

 const totalQty=(quantities.get(p.id)||0)+qty;quantities.set(p.id,totalQty);
 ensure(stockAllowsQuantity(p.stock_mode,p.stock,totalQty),'Produto indisponível.',409);
 if(p.integration_provider==='youdraw')ensure(p.source_sku,'Referência de fornecimento indisponível.',409);
 lines.push({sku,qty,size,affiliate_original:affiliateOriginal(p),sneckers_watch:isSneckersWatch(p),category_id:p.category_id,integration_provider:p.integration_provider,source_sku:p.source_sku,variant_id:p.id,product_id:p.product_id,name:p.name,variant:p.label,unit_cents:p.price_cents,pix_unit_cents:p.pix_unit_cents,supplier_id:p.supplier_id,cost_cents:p.supplier_cost_cents,promotion_discount_cents:p.promotion_discount_cents,christmas_margin_exception:p.christmas_margin_exception===true,line_cents:qty*p.price_cents,image:p.primary_image_url});
 }
 const subtotal=lines.reduce((s,x)=>s+x.line_cents,0);let coupon=null;
 const affiliate=await approvedAffiliate(userId,query);ensure(!affiliate||!String(couponCode||'').trim(),'Contas de afiliados não podem utilizar cupons.',400);
 if(couponCode){const c=await query(`SELECT * FROM coupons WHERE code=$1 AND active AND (starts_at IS NULL OR starts_at<=now()) AND (expires_at IS NULL OR expires_at>now())`,[String(couponCode).trim().toUpperCase()]);coupon=c.rows[0]||null;ensure(coupon,'Cupom inválido ou expirado.',400);ensure(subtotal>=coupon.min_subtotal_cents,'Valor mínimo não atingido.',400);ensure(coupon.max_uses===null||coupon.used_count<coupon.max_uses,'Cupom esgotado.',409)}
 const baseRule=await readQuantityRule(query);
 const affiliateCoupon=coupon?Boolean((await query('SELECT 1 FROM affiliate_accounts WHERE coupon_id=$1 AND status=\'approved\'',[coupon.id])).rowCount):false;
 const rule=affiliate||affiliateCoupon?{...baseRule,enabled:false}:baseRule;
 const groups=new Map();for(const i of lines){const g=groups.get(i.supplier_id)||{supplier_id:i.supplier_id,integration_provider:i.integration_provider,items:[],subtotal:0,cost:0};g.items.push(i);g.subtotal+=i.line_cents;g.cost+=i.cost_cents*i.qty;groups.set(i.supplier_id,g)}
 let shippingBySupplier,sneckers,shippingStage='youdraw';try{shippingBySupplier=await quoteProviderFreight([...groups.values()],address,{client:providerClient});shippingStage='superfrete';sneckers=await quoteSneckers([...groups.values()],address,{service:shippingService,query,client:superfreteClient});if(sneckers)shippingBySupplier[sneckers.group_id]=sneckers.freight;}catch(e){console.warn('[shipping.quote.failed]',{provider:shippingStage,status:Number.isInteger(e?.status)?e.status:null,reason:['credential_missing','invalid_environment','network_failure','http_failure','no_valid_services'].includes(e?.reason)?e.reason:['package_reference_unavailable','acquisition_terms_missing','invalid_quantity'].includes(e?.message)?e.message:'provider_quote_failed'});if(e.reason==='no_valid_services')throw new HttpError(422,'Nenhuma opção de frete disponível para este endereço. Confira o CEP ou consulte nosso atendimento.');if(e.message==='package_reference_unavailable')throw new HttpError(422,'Não foi possível cotar a embalagem desta quantidade. Consulte o atendimento.');if(e.message==='acquisition_terms_missing')throw new HttpError(503,'Prazo de aquisição em atualização.');throw new HttpError(503,'Não foi possível consultar o frete. Tente novamente.');}
 const plan=applyProviderFreight(planQuantityDiscount([...groups.values()],rule,computeDiscount(subtotal,coupon),Boolean(coupon),{affiliatePurchase:affiliate}),shippingBySupplier);
 const hasYouDraw=[...groups.values()].some(g=>g.integration_provider==='youdraw');
 const ydDays=hasYouDraw?Object.values(shippingBySupplier).find(q=>q&&!q.superfrete)?.delivery_days??null:null;
 const sf=sneckers?.freight;
 const dates=sf?{delivery_days_min:Math.max(sf.delivery_days_min,ydDays??0),delivery_days_max:Math.max(sf.delivery_days_max,ydDays??0)}:{};
 const publicLines=lines.map(({supplier_id,cost_cents,product_id,category_id,integration_provider,source_sku,christmas_margin_exception,...i})=>includeInternal?{...i,product_id,integration_provider,source_sku,christmas_margin_exception}:i);
 const appliedCoupon=plan.kind==='coupon'&&coupon?{id:coupon.id,code:coupon.code,discount_type:coupon.discount_type,...(plan.coupon_card_only?{card_only:true}:{})}:null;
 return {items:publicLines,pix_total_cents:plan.pix_total_cents,subtotal_cents:subtotal,discount_cents:plan.discount_cents,shipping_cents:plan.shipping_cents,total_cents:plan.total_cents,requires_recipient_cpf:true,requires_shipping_quote:hasYouDraw||Boolean(sneckers),delivery_days:sneckers?null:ydDays,...dates,...(sneckers?{shipping_options:publicSneckersQuote(sneckers)}:{}),coupon:appliedCoupon,affiliate_approved:affiliate,...(includeInternal?{_quantity_rule:rule,_affiliate_approved:affiliate,_affiliate_coupon:affiliateCoupon,_coupon_candidate:coupon,_shipping_by_supplier:shippingBySupplier}: {})};
}
