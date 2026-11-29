ALTER TABLE youdraw_order_jobs ADD COLUMN IF NOT EXISTS create_started_at timestamptz;
CREATE INDEX IF NOT EXISTS youdraw_job_due_idx ON youdraw_order_jobs(updated_at,group_id);
