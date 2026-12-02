CREATE INDEX IF NOT EXISTS product_images_product_cover_idx ON product_images (product_id, sort_order, created_at DESC) WHERE variant_id IS NULL;
CREATE INDEX IF NOT EXISTS product_images_product_created_idx ON product_images (product_id, created_at DESC);
