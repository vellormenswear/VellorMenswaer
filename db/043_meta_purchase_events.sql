-- Isolated advertising delivery metadata. No changes to orders or payments.
CREATE TABLE IF NOT EXISTS meta_purchase_events (
 checkout_batch_id uuid PRIMARY KEY REFERENCES infinitepay_checkout_batches(checkout_batch_id) ON DELETE CASCADE,
 consent_id uuid NOT NULL,
 user_agent text NOT NULL,
 fbp text,
 fbc text,
 consented_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','revoked','expired')),
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz,
 sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS meta_purchase_retry_idx ON meta_purchase_events(next_attempt_at) WHERE status IN ('pending','sending');
CREATE INDEX IF NOT EXISTS meta_purchase_consent_idx ON meta_purchase_events(consent_id);
CREATE TABLE IF NOT EXISTS meta_consent_revocations (
 consent_id uuid PRIMARY KEY,
 revoked_at timestamptz NOT NULL DEFAULT now()
);
