CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_paymob_transaction_unique
  ON payments (provider, provider_transaction_id)
  WHERE provider = 'paymob' AND provider_transaction_id IS NOT NULL;
