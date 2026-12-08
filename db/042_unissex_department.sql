-- Add Unissex as a third department; preserve every existing classification.
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_department_check, ADD CONSTRAINT products_department_check CHECK (department IN ('masculino','feminino','unissex'));
ALTER TABLE supplier_submissions DROP CONSTRAINT IF EXISTS supplier_submissions_department_check, ADD CONSTRAINT supplier_submissions_department_check CHECK (department IN ('masculino','feminino','unissex'));
