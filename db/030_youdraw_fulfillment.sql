-- Durable YouDraw fulfillment records. Existing supplier flows are unchanged.
CREATE TABLE IF NOT EXISTS youdraw_order_jobs (
 group_id uuid PRIMARY KEY REFERENCES supplier_order_groups(id) ON DELETE RESTRICT,
 external_reference text NOT NULL UNIQUE,
 order_key uuid NOT NULL UNIQUE,
 pix_key uuid NOT NULL UNIQUE,
 request_payload jsonb NOT NULL,
 provider_order_id text UNIQUE,
 provider_order_code text UNIQUE,
 provider_payment_id text UNIQUE,
 provider_amount_cents integer CHECK(provider_amount_cents>0),
 provider_payment_status text CHECK(provider_payment_status IN ('processing','pending','paid','expired','canceled','failed')),
 provider_paid_at timestamptz,
 provider_order_status text,
 provider_shipping_cents integer CHECK(provider_shipping_cents>=0),
 pix_code text,
 pix_expires_at timestamptz,
 shipments jsonb NOT NULL DEFAULT '[]'::jsonb,
 last_error text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS youdraw_variant_refs (
 variant_id uuid PRIMARY KEY REFERENCES product_variants(id) ON DELETE RESTRICT,
 external_product_id text NOT NULL REFERENCES youdraw_catalog_products(external_product_id) ON DELETE RESTRICT,
 external_variant_id text NOT NULL UNIQUE,
 external_sku text NOT NULL UNIQUE,
 external_reference text
);
