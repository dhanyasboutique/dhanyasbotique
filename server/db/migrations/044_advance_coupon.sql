-- Advance orders remember the coupon used at booking, so the receipt and the final bill show "Coupon (CODE)" instead of a manual discount.
ALTER TABLE pos_advances ADD COLUMN IF NOT EXISTS coupon_code TEXT;
