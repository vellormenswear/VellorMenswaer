ALTER TABLE products ADD COLUMN IF NOT EXISTS fashion_styles text[] NOT NULL DEFAULT ARRAY[]::text[];
