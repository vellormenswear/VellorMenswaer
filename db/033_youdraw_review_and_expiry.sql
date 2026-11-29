-- Immutable references to rejected new variants and expired provider payment attempts.
CREATE TABLE IF NOT EXISTS youdraw_variant_rejections (
 external_product_id text NOT NULL REFERENCES youdraw_catalog_products(external_product_id) ON DELETE RESTRICT,
 external_variant_id text NOT NULL, external_sku text NOT NULL,
 rejected_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(external_product_id,external_variant_id,external_sku)
);
CREATE TABLE IF NOT EXISTS youdraw_expired_payments (
 group_id uuid NOT NULL REFERENCES youdraw_order_jobs(group_id) ON DELETE RESTRICT,
 payment_id text PRIMARY KEY, idempotency_key uuid NOT NULL UNIQUE,
 expired_at timestamptz NOT NULL DEFAULT now()
);
