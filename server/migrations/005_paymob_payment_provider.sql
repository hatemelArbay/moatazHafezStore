ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS paymob_order_id VARCHAR(120),
  ADD COLUMN IF NOT EXISTS paymob_transaction_id VARCHAR(180),
  ADD COLUMN IF NOT EXISTS paymob_payment_key TEXT;

ALTER TABLE orders
  ALTER COLUMN payment_method SET DEFAULT 'paymob';
