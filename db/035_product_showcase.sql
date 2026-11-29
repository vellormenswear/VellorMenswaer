-- Independent showcase selection; no change to variant images, orders or financial records.
ALTER TABLE products ADD COLUMN IF NOT EXISTS showcase_photo jsonb;
