ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS customer_pending_email_sent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS customer_pending_email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS customer_completed_email_sent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS customer_completed_email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS owner_notification_email_sent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS owner_notification_email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_last_error TEXT;

UPDATE orders
SET customer_completed_email_sent = true,
    customer_completed_email_sent_at = COALESCE(customer_completed_email_sent_at, updated_at, NOW())
WHERE download_email_sent = true
  AND customer_completed_email_sent = false;
