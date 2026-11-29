-- Preserve conventional defaults and separate customer/supplier freight for API orders.
ALTER TABLE supplier_order_groups ADD COLUMN IF NOT EXISTS shipping_cents integer NOT NULL DEFAULT 0 CHECK(shipping_cents>=0);
ALTER TABLE supplier_order_groups ADD COLUMN IF NOT EXISTS supplier_shipping_cents integer NOT NULL DEFAULT 0 CHECK(supplier_shipping_cents>=0);
ALTER TABLE supplier_order_groups ALTER COLUMN preparation_days DROP NOT NULL;
CREATE TABLE IF NOT EXISTS youdraw_checkout_payloads (
 group_id uuid PRIMARY KEY REFERENCES supplier_order_groups(id) ON DELETE RESTRICT,
 request_payload jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
-- Only the server reads this table; never include document in customer or supplier order snapshots.
CREATE TABLE IF NOT EXISTS youdraw_recipient_documents (
 address_id uuid PRIMARY KEY REFERENCES addresses(id) ON DELETE CASCADE,
 recipient_name text NOT NULL,
 cpf text NOT NULL CHECK(cpf ~ '^[0-9]{11}$'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
