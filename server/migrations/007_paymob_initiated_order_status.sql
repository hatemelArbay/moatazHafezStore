ALTER TABLE orders
  DROP CONSTRAINT IF EXISTS orders_payment_status_check,
  DROP CONSTRAINT IF EXISTS orders_order_status_check;

ALTER TABLE orders
  ADD CONSTRAINT orders_payment_status_check
    CHECK (payment_status IN ('initiated', 'pending', 'paid', 'failed', 'refunded', 'cancelled')),
  ADD CONSTRAINT orders_order_status_check
    CHECK (order_status IN ('initiated', 'pending', 'paid', 'completed', 'cancelled', 'refunded'));

UPDATE orders
SET payment_status = 'initiated',
    order_status = 'initiated'
WHERE payment_method = 'paymob'
  AND payment_status = 'pending'
  AND order_status = 'pending'
  AND paymob_transaction_id IS NULL;
