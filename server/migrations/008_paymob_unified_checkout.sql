ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS paymob_intention_id VARCHAR(180);

CREATE INDEX IF NOT EXISTS idx_orders_paymob_intention_id
  ON orders(paymob_intention_id)
  WHERE paymob_intention_id IS NOT NULL;
