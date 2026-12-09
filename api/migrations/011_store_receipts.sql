-- Migraatio 011 — Kauppojen kassakuitit tuoteriveittäin (v1.33.0)
--
-- store_receipts  = yksi kuitti (S-Etukortin digitaalinen kassakuitti tms.), raakarivit tallessa
--                   uudelleenjäsennystä varten, linkki pankkitapahtumaan jos löytyy.
-- purchase_items  = kuitin rivit: tuote, määrä, yksikkö, yksikköhinta, maksettu nettohinta.
--                   kind: item | deposit (pantti) | return (pullopalautus) | bag | service | fuel
--                   product_group täytetään myöhemmin normalisoinnissa (esim. 'maito').
--
-- Aja kerran:
--   cd api && wrangler d1 execute oma-talous-db --remote --file=migrations/011_store_receipts.sql

CREATE TABLE IF NOT EXISTS store_receipts (
  receipt_id     TEXT PRIMARY KEY,
  source         TEXT NOT NULL,
  ts             TEXT NOT NULL,
  date           TEXT NOT NULL,
  store          TEXT,
  store_code     TEXT,
  total          REAL NOT NULL,
  raw_rows       TEXT,
  transaction_id TEXT REFERENCES transactions(id),
  imported_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_id    TEXT NOT NULL REFERENCES store_receipts(receipt_id),
  line_no       INTEGER NOT NULL,
  date          TEXT NOT NULL,
  store         TEXT,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL,
  qty           REAL,
  unit          TEXT,
  unit_price    REAL,
  amount        REAL NOT NULL,
  normal_price  REAL,
  discount      REAL,
  discount_type TEXT,
  ean           TEXT,
  product_group TEXT,
  UNIQUE (receipt_id, line_no)
);

CREATE INDEX IF NOT EXISTS idx_purchase_items_name  ON purchase_items(name);
CREATE INDEX IF NOT EXISTS idx_purchase_items_date  ON purchase_items(date);
CREATE INDEX IF NOT EXISTS idx_purchase_items_group ON purchase_items(product_group);
CREATE INDEX IF NOT EXISTS idx_store_receipts_date  ON store_receipts(date);
