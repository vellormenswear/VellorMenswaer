-- Durable leases work with both direct and transaction-pooled PostgreSQL connections.
ALTER TABLE youdraw_order_jobs ADD COLUMN IF NOT EXISTS claim_token uuid;
ALTER TABLE youdraw_order_jobs ADD COLUMN IF NOT EXISTS claim_until timestamptz;
ALTER TABLE youdraw_catalog_sync ADD COLUMN IF NOT EXISTS claim_token uuid;
ALTER TABLE youdraw_catalog_sync ADD COLUMN IF NOT EXISTS claim_until timestamptz;
