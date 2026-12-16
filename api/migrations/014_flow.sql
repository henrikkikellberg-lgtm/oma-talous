-- IT5-A86 (oma·salkku): rahan reitti — uusi raha vs. vanhat säästöt.
-- Aja KERRAN ennen API-deployta:
--   cd api && wrangler d1 execute oma-talous-db --remote --file=migrations/014_flow.sql
-- ALTER kaatuu duplicate columniin, jos ajetaan uudelleen.

ALTER TABLE accounts ADD COLUMN iban TEXT;
-- salary | savings | reserve | rental | NULL (ks. api/src/flow.js)
ALTER TABLE accounts ADD COLUMN flow_role TEXT;

ALTER TABLE transactions ADD COLUMN flow TEXT;
ALTER TABLE transactions ADD COLUMN flow_manual INTEGER NOT NULL DEFAULT 0;
ALTER TABLE transactions ADD COLUMN transfer_pair_id TEXT;
CREATE INDEX IF NOT EXISTS idx_tx_flow_date ON transactions(flow, date);

UPDATE accounts SET flow_role = 'salary',  iban = 'FI3550680620097574' WHERE key = 'Perus';
UPDATE accounts SET flow_role = 'salary'                                  WHERE key = 'Revolut';
UPDATE accounts SET flow_role = 'savings', iban = 'FI5150682350036608' WHERE key = 'Saasto';
UPDATE accounts SET flow_role = 'reserve', iban = 'FI0250680620258218' WHERE key = 'Lipas';
UPDATE accounts SET flow_role = 'rental'                                  WHERE key = 'Vuokra';
