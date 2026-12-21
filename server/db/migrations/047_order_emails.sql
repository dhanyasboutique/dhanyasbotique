-- One row per website order whose confirmation email (with the invoice attached) was sent, so a customer never gets it twice:
-- the browser and Razorpay's webhook both report the same payment.
CREATE TABLE IF NOT EXISTS order_emails (
  order_id   INT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  error      TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
