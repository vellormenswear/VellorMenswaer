-- Only public documentation summaries and quota reservations. No customer or supplier credentials.
CREATE TABLE IF NOT EXISTS supplier_adapter_ai_cache (
 cache_key text PRIMARY KEY,
 suggestion jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS supplier_adapter_ai_quota (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 requested_at timestamptz NOT NULL DEFAULT now(),
 input_tokens integer NOT NULL CHECK(input_tokens>=0)
);
CREATE INDEX IF NOT EXISTS supplier_adapter_ai_quota_time ON supplier_adapter_ai_quota(requested_at);
