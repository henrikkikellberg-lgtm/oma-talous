-- Migraatio 012 — Tuotteiden normalisointi (v1.34.0)
--
-- product_map: kuittirivin nimi → product_group (esim. 'maito rasvaton'), category (esim. 'maitotuotteet')
--              ja pakkauskoko (size_value + size_unit 'l'/'kg'; size_source 'name' = luettu nimestä,
--              'default' = ryhmän oletus). Täytetään scripts/product_rules.py:n säännöillä;
--              käsin korjatut rivit säilyvät (importit käyttävät INSERT OR IGNORE).
-- v_purchase_items: tuoterivit + kategoria + määrä perusyksikössä (base_qty l/kg) → €/l, €/kg -laskenta.
--
-- Aja kerran:
--   cd api && wrangler d1 execute oma-talous-db --remote --file=migrations/012_product_map.sql

CREATE TABLE IF NOT EXISTS product_map (
  name          TEXT PRIMARY KEY,
  product_group TEXT NOT NULL,
  category      TEXT NOT NULL,
  size_value    REAL,
  size_unit     TEXT,
  size_source   TEXT,
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_product_map_group ON product_map(product_group);

DROP VIEW IF EXISTS v_purchase_items;
CREATE VIEW v_purchase_items AS
SELECT
  p.id, p.receipt_id, p.line_no, p.date, substr(p.date, 1, 7) AS month, p.store, r.source, r.transaction_id,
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
