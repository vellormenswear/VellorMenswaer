-- Additive inbox for signed YouDraw deliveries; never changes an order or payment.
CREATE TABLE IF NOT EXISTS youdraw_event_inbox (
 delivery_id text PRIMARY KEY,
 event_id text NOT NULL UNIQUE,
 event_type text NOT NULL CHECK(event_type IN ('order.created','order.status_changed','order.tracking_updated','payment.paid','payment.expired')),
 order_ref text,
 external_ref text,
 payment_ref text,
 received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz
);
CREATE INDEX IF NOT EXISTS youdraw_event_pending_idx ON youdraw_event_inbox(received_at) WHERE processed_at IS NULL;
