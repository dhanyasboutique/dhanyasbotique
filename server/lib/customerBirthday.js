// A birthday the customer gives on the website (checkout or My Profile) also goes to the shop's customer list, which the
// Date of Birth page uses for birthday offers.
import { z } from 'zod';
import { one } from '../db/index.js';
import { normPhone } from './pos.js';

const real = d => { const t = new Date(d + 'T00:00:00Z'); return !isNaN(t) && t.toISOString().slice(0, 10) === d }; // refuses dates like 31 February
export const birthday = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date of birth')
  .refine(d => real(d) && Date.parse(d) < Date.now() && Date.parse(d) > Date.parse('1900-01-01'), 'Enter a valid date of birth');

// `previous` is the birthday this account had before. The mobile number typed on the website is not verified, so details the shop already
// holds are kept: a date is only filled in when missing, or changed (or cleared) when it is the one this same account gave earlier.
export async function shareBirthday(db, { userId, name, phone, dob, previous = null }) {
  let p = normPhone(phone);
  if (!p) p = normPhone((await one(db, "SELECT shipping_address_snapshot ->> 'phone' AS phone FROM orders WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [userId]))?.phone);
  if (!p) return false;
  if (!dob) { if (previous) await db.query('UPDATE pos_customers SET dob = NULL, updated_at = now() WHERE phone = $1 AND dob = $2::date', [p, previous]); return true }
  await db.query(`INSERT INTO pos_customers (name, phone, dob) VALUES ($1, $2, $3::date)
    ON CONFLICT (phone) DO UPDATE SET name = COALESCE(NULLIF(pos_customers.name, ''), EXCLUDED.name),
      dob = CASE WHEN pos_customers.dob IS NULL OR pos_customers.dob = $4::date THEN EXCLUDED.dob ELSE pos_customers.dob END, updated_at = now()`, [name || '', p, dob, previous]);
  return true;
}
