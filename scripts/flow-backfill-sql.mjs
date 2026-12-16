// Flow-backfill ilman API-avainta: lukee wranglerin --json-viennit (tilit + tapahtumat),
// laskee transactions.flow samalla classifyFlows-koodilla kuin API:n /flows/recompute
// ja tulostaa UPDATE-lauseet ajettavaksi `wrangler d1 execute --remote --file=…`.
// Käyttö: node scripts/flow-backfill-sql.mjs accounts.json txs.json 2025 2026 > flow-backfill.sql
import { readFileSync } from 'node:fs';
import { classifyFlows } from '../api/src/flow.js';

const [accFile, txFile, ...years] = process.argv.slice(2);
if (!accFile || !txFile || !years.length) {
  console.error('käyttö: node scripts/flow-backfill-sql.mjs accounts.json txs.json VUOSI [VUOSI…]');
  process.exit(1);
}
const rows = f => {
  const j = JSON.parse(readFileSync(f, 'utf8'));
  return Array.isArray(j) ? j.flatMap(r => r.results || []) : (j.results || []);
};
const accounts = rows(accFile);
const txs = rows(txFile);
const q = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

const pad = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
let total = 0;
for (const y of years.sort()) {
  const from = `${y}-01-01`, to = `${y}-12-31`;
  const win = txs.filter(t => t.date >= pad(from, -3) && t.date <= pad(to, 3));
  const res = classifyFlows(win, accounts);
  let n = 0;
  for (const t of win) {
    if (t.date < from || t.date > to || t.flow_manual) continue;
    const c = res.get(t.id);
    if (!c || (c.flow === t.flow && (c.pair || null) === (t.transfer_pair_id || null))) continue;
    console.log(`UPDATE transactions SET flow = ${q(c.flow)}, transfer_pair_id = ${q(c.pair)} WHERE id = ${q(t.id)};`);
    n++;
  }
  console.error(`${y}: luettu ${win.length}, päivitettävä ${n}`);
  total += n;
}
console.error(`yhteensä ${total} UPDATE-lausetta`);
