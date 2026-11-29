-- External catalog references are independent of existing order/payment routing.
ALTER TABLE supplier_submissions DROP CONSTRAINT IF EXISTS supplier_submissions_department_mode_check;
ALTER TABLE supplier_submissions ADD CONSTRAINT supplier_submissions_department_mode_check CHECK(department IS NOT NULL OR COALESCE(integration_provider IN ('youdraw','api'),false));
ALTER TABLE supplier_api_integrations ADD COLUMN IF NOT EXISTS claim_token uuid;
ALTER TABLE supplier_api_integrations ADD COLUMN IF NOT EXISTS claim_until timestamptz;
ALTER TABLE supplier_api_integrations ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;
ALTER TABLE supplier_api_integrations ADD COLUMN IF NOT EXISTS last_success_at timestamptz;
CREATE TABLE IF NOT EXISTS supplier_api_catalog_products (
 supplier_id uuid NOT NULL REFERENCES supplier_api_integrations(supplier_id),
 external_product_id text NOT NULL,
 submission_id uuid NOT NULL UNIQUE REFERENCES supplier_submissions(id),
 source_payload jsonb NOT NULL,
 rejected_variants jsonb NOT NULL DEFAULT '[]'::jsonb,
 fetched_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(supplier_id,external_product_id)
);
CREATE TABLE IF NOT EXISTS supplier_api_variant_refs (
 supplier_id uuid NOT NULL,
 external_product_id text NOT NULL,
 external_variant_id text NOT NULL,
 external_sku text NOT NULL,
 variant_id uuid NOT NULL UNIQUE REFERENCES product_variants(id) ON DELETE CASCADE,
 PRIMARY KEY(supplier_id,external_product_id,external_variant_id),
 FOREIGN KEY(supplier_id,external_product_id) REFERENCES supplier_api_catalog_products(supplier_id,external_product_id)
);
CREATE TABLE IF NOT EXISTS supplier_api_webhook_events (
 supplier_id uuid NOT NULL REFERENCES supplier_api_integrations(supplier_id),
 event_hash text NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(supplier_id,event_hash)
);
