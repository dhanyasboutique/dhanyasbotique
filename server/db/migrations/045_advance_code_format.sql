-- Advance order numbers in the new short format: DEP-20261214-4367 becomes DEP-2026-<5 digits>.
-- The 5 digits come from the row id (id * 48271 mod 100000 never repeats), and a number already taken is left as it was.
-- Bills made from an advance mention its number in their notes ("Advance order DEP-…"): those are renamed too.
CREATE TEMP TABLE adv_code_map AS
  SELECT a.id, a.code AS old_code,
         'DEP-' || substr(a.code, 5, 4) || '-' || lpad(((a.id * 48271) % 100000)::text, 5, '0') AS new_code
  FROM pos_advances a
  WHERE a.code ~ '^DEP-[0-9]{8}-[0-9]{4}$';
DELETE FROM adv_code_map m WHERE EXISTS (SELECT 1 FROM pos_advances x WHERE x.code = m.new_code);
UPDATE pos_sales s SET notes = replace(s.notes, m.old_code, m.new_code) FROM adv_code_map m WHERE s.notes LIKE '%' || m.old_code || '%';
UPDATE pos_advances a SET code = m.new_code FROM adv_code_map m WHERE a.id = m.id;
DROP TABLE adv_code_map;
