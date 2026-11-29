-- Configurations only; no financial routing, credentials or automatic commercial activation.
CREATE TABLE IF NOT EXISTS supplier_api_integrations (
 supplier_id uuid PRIMARY KEY REFERENCES suppliers(id) ON DELETE CASCADE,
 draft jsonb NOT NULL,
 draft_version integer NOT NULL DEFAULT 1,
 tested_version integer,
 tested_at timestamptz,
 active_version integer,
 active_config jsonb,
 enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (NOT enabled OR (active_version IS NOT NULL AND active_config IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS supplier_api_integration_versions (
 supplier_id uuid NOT NULL REFERENCES supplier_api_integrations(supplier_id) ON DELETE CASCADE,
 version integer NOT NULL,
 config jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(supplier_id,version)
);
