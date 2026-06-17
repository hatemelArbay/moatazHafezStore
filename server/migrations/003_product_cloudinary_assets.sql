ALTER TABLE products
  ADD COLUMN IF NOT EXISTS image_public_id TEXT,
  ADD COLUMN IF NOT EXISTS ebook_public_id TEXT;

CREATE TABLE IF NOT EXISTS cloudinary_cleanup_jobs (
  id BIGSERIAL PRIMARY KEY,
  public_id TEXT NOT NULL,
  resource_type VARCHAR(20) NOT NULL CHECK (resource_type IN ('image', 'raw', 'video')),
  delivery_type VARCHAR(30) NOT NULL CHECK (delivery_type IN ('upload', 'private', 'authenticated')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cloudinary_cleanup_jobs_pending
  ON cloudinary_cleanup_jobs(public_id, resource_type, delivery_type)
  WHERE completed_at IS NULL;

ALTER TABLE cloudinary_cleanup_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cloudinary_cleanup_jobs FROM anon;
REVOKE ALL ON cloudinary_cleanup_jobs FROM authenticated;
REVOKE ALL ON SEQUENCE cloudinary_cleanup_jobs_id_seq FROM anon;
REVOKE ALL ON SEQUENCE cloudinary_cleanup_jobs_id_seq FROM authenticated;

DROP TRIGGER IF EXISTS set_cloudinary_cleanup_jobs_updated_at ON cloudinary_cleanup_jobs;
CREATE TRIGGER set_cloudinary_cleanup_jobs_updated_at
  BEFORE UPDATE ON cloudinary_cleanup_jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
