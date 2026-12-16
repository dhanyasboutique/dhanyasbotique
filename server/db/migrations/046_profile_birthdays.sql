-- One-time copy: birthdays customers saved in My Profile before they were shared with the shop's customer list (Date of Birth page).
-- The mobile number is the profile's, or the one on their latest order. A date or name the shop already holds is never changed.
INSERT INTO pos_customers (name, phone, dob)
SELECT DISTINCT ON (phone) name, phone, birthday FROM (
  SELECT COALESCE(p.full_name, '') AS name, p.birthday, p.id,
    right(regexp_replace(COALESCE(NULLIF(p.phone, ''), (SELECT o.shipping_address_snapshot ->> 'phone' FROM orders o WHERE o.user_id = p.id ORDER BY o.id DESC LIMIT 1), ''), '\D', '', 'g'), 10) AS phone
  FROM profiles p WHERE p.birthday IS NOT NULL AND p.role = 'customer') x
WHERE length(phone) >= 7
ORDER BY phone, id DESC
ON CONFLICT (phone) DO UPDATE SET dob = EXCLUDED.dob, name = COALESCE(NULLIF(pos_customers.name, ''), EXCLUDED.name), updated_at = now()
  WHERE pos_customers.dob IS NULL;
