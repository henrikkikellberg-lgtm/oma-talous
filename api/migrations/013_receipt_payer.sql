-- Migraatio 013 — Kuitin maksaja (v1.34.1)
--
-- payer: 'oma' (oletus) = Henrikin oma ostos; 'muu' = joku muu maksoi, mutta kuitti tuli
--        Henrikin S-Etukortille/Plussalle bonusten takia (esim. äidin käteis- tai korttiostot).
-- payer_note: vapaa selite. Analyyseissä rajataan WHERE payer = 'oma'.
--
-- AJETTU suoraan D1:een 9.12.2026 (Claude, d1_database_query) — älä aja uudelleen.
-- Uuteen kantaan aja kerran:
--   cd api && wrangler d1 execute oma-talous-db --remote --file=migrations/013_receipt_payer.sql
-- ALTER kaatuu duplicate columniin jos ajetaan uudelleen.

ALTER TABLE store_receipts ADD COLUMN payer TEXT NOT NULL DEFAULT 'oma';
ALTER TABLE store_receipts ADD COLUMN payer_note TEXT;

UPDATE store_receipts SET payer = 'muu', payer_note = 'Äidin maksama (polttoaine), bonukset Henrikin kortille'
 WHERE receipt_id = '617819_61125990';
UPDATE store_receipts SET payer = 'muu', payer_note = 'Äidin maksama käteisellä, bonukset Henrikin kortille'
 WHERE receipt_id = '617880_66973928';

DROP VIEW IF EXISTS v_purchase_items;
CREATE VIEW v_purchase_items AS
SELECT
  p.id, p.receipt_id, p.line_no, p.date, substr(p.date, 1, 7) AS month, p.store, r.source, r.transaction_id,
  r.payer,
  p.name, p.kind, p.product_group,
  COALESCE(m.category, CASE p.kind
    WHEN 'fuel' THEN 'polttoaine' WHEN 'deposit' THEN 'pantit ja palautukset' WHEN 'return' THEN 'pantit ja palautukset'
    WHEN 'service' THEN 'ravintola ja palvelut' WHEN 'discount' THEN 'alennukset' ELSE 'muut' END) AS category,
  p.qty, p.unit, p.unit_price, p.amount, p.normal_price, p.discount, p.discount_type,
  m.size_value, m.size_unit,
  CASE WHEN p.unit IN ('kg', 'l') THEN p.qty
       WHEN m.size_value IS NOT NULL THEN p.qty * m.size_value END AS base_qty,
  CASE WHEN p.unit IN ('kg', 'l') THEN p.unit ELSE m.size_unit END AS base_unit
FROM purchase_items p
JOIN store_receipts r USING (receipt_id)
LEFT JOIN product_map m ON m.name = p.name;
