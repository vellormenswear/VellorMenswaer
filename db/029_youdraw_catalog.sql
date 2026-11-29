-- Native API supplier; ordinary suppliers retain mandatory account and document.
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS integration_provider text;
ALTER TABLE suppliers ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE suppliers ALTER COLUMN document_number DROP NOT NULL;
ALTER TABLE suppliers ADD CONSTRAINT suppliers_identity_mode_check CHECK (
 CASE WHEN integration_provider IS NULL THEN user_id IS NOT NULL AND document_number IS NOT NULL
 ELSE integration_provider='youdraw' AND user_id IS NULL END
);
CREATE UNIQUE INDEX IF NOT EXISTS suppliers_integration_provider_uidx ON suppliers(integration_provider) WHERE integration_provider IS NOT NULL;
ALTER TABLE supplier_submissions ADD COLUMN IF NOT EXISTS integration_provider text;
ALTER TABLE supplier_submissions ALTER COLUMN department DROP NOT NULL;
ALTER TABLE supplier_submissions ADD CONSTRAINT supplier_submissions_department_mode_check CHECK(department IS NOT NULL OR integration_provider IS NOT DISTINCT FROM 'youdraw');
CREATE TABLE IF NOT EXISTS youdraw_catalog_products (
 external_product_id text PRIMARY KEY,
 submission_id uuid NOT NULL UNIQUE REFERENCES supplier_submissions(id) ON DELETE RESTRICT,
 external_reference text,
 source_payload jsonb NOT NULL,
 fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS youdraw_catalog_sync (
 provider text PRIMARY KEY CHECK(provider='youdraw'),
 last_attempt_at timestamptz,
 last_success_at timestamptz
);
