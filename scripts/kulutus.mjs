#!/usr/bin/env node
// Palkkajakson kulutusraportti komentoriviltä — SAMA koodi kuin sähköpostiraportissa
// (mail/src/report.js) ja sovelluksessa (app/kulutus.js). Claude-skill "oma-talous-kulutus"
// ajaa tämän, jotta luvut ovat samat kaikkialla. Vain luku: D1:een ei kirjoiteta.
//
//   node scripts/kulutus.mjs sql  [--date 2026-12-11]          → D1-kyselyt (skill ajaa ne D1-MCP:llä)
//   node scripts/kulutus.mjs run  --data dump.json [--date …] [--json]
//   node scripts/kulutus.mjs run  --wrangler      [--date …] [--json]   (Mac: wrangler-kirjautuminen)
//
// --date = mikä tahansa päivä halutulta jaksolta (oletus tänään Helsingissä). Päättyneelle
// jaksolle anna jakson viimeinen päivä (esim. 2026-11-26), niin raportti on "POHJA KESTI/VUOTI".
//
// dump.json = { settings: [...], accounts: [...], budgets: [...], transactions: [...] }
// (kunkin kyselyn results-taulukko sellaisenaan; myös MCP:n [{results:[…]}]-muoto käy).
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { periodWindow, periodReport, freshness, freshnessLines, todayHelsinki } from "../mail/src/report.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const flag = (k) => args.includes(k);

const addDays = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Raportti tarvitsee: tämä + edellinen jakso kokonaan, laskutilin ostot kahdelta sitä
// edeltävältä jaksolta (toistuvat laskut) ja saldot. Vanhemmat rivit tiivistetään
// yhdeksi neutraaliksi saldoriviksi per tili/tasku, jotta data mahtuu yhteen kyselyyn.
function windows(date, salaryDay) {
  const W = periodWindow(date, salaryDay);
  const prev = periodWindow(addDays(W.start, -1), salaryDay);
  let old = prev.start;
  for (let k = 0; k < 2; k++) old = periodWindow(addDays(old, -1), salaryDay).start;
  return { W, cut: prev.start, old };
}
export function queries(date, { salaryDay = 27, bills = "Perus" } = {}) {
  const { cut, old } = windows(date, salaryDay);
  const pocketV = "CASE WHEN t.viesti LIKE '% · %' THEN t.viesti ELSE '' END";
  const oldBill = `(t.account = '${bills}' AND t.date >= '${old}' AND t.type IN ('needs','wants') AND t.amount < 0)`;
  return {
    settings: "SELECT key, value FROM settings",
    accounts: "SELECT key, label, kind, opening_balance, opening_date, credit_limit, sort, on_hold, last_import_through FROM accounts",
    budgets: "SELECT id, label, cats, limit_eur, sort FROM budgets",
    transactions: [
      `SELECT t.id, t.date, t.account, t.payee, t.selitys, substr(coalesce(t.viesti,''),1,90) AS viesti, t.amount, t.cat, t.type, t.splits`,
      `FROM transactions t WHERE coalesce(t.account,'') <> 'Vuokra' AND (t.date >= '${cut}' OR ${oldBill})`,
      `UNION ALL`,
      `SELECT 'saldo:' || t.account || ':' || ${pocketV}, '${addDays(cut, -1)}', t.account, 'saldo ennen ${cut}', '', ${pocketV},`,
      `round(sum(t.amount), 2), 'Saldo', 'neutral', NULL`,
      `FROM transactions t JOIN accounts a ON a.key = t.account`,
      `WHERE coalesce(t.account,'') <> 'Vuokra' AND t.date < '${cut}' AND t.date > a.opening_date AND NOT ${oldBill}`,
      `GROUP BY t.account, ${pocketV}`,
    ].join("\n"),
  };
}

const rowsOf = (v) => (Array.isArray(v) && v.length && Array.isArray(v[0]?.results) ? v.flatMap((x) => x.results) : v || []);

function loadWrangler(Q) {
  const out = {};
  for (const [k, sql] of Object.entries(Q)) {
    const raw = execFileSync("npx", ["wrangler", "d1", "execute", "oma-talous-db", "--remote", "--json", "--command", sql],
      { cwd: join(ROOT, "mail"), encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "inherit"] });
    out[k] = rowsOf(JSON.parse(raw));
  }
  return out;
}

export function buildDb(data) {
  const db = new DatabaseSync(":memory:");
  const spec = {
    settings: ["key", "value"],
    accounts: ["key", "label", "kind", "opening_balance", "opening_date", "credit_limit", "sort", "on_hold", "last_import_through"],
    budgets: ["id", "label", "cats", "limit_eur", "sort"],
    transactions: ["id", "date", "account", "payee", "selitys", "viesti", "amount", "cat", "type", "splits"],
  };
  for (const [t, cols] of Object.entries(spec)) {
    db.exec(`CREATE TABLE ${t} (${cols.join(", ")})`);
    const ins = db.prepare(`INSERT INTO ${t} VALUES (${cols.map(() => "?").join(", ")})`);
    for (const r of rowsOf(data[t])) ins.run(...cols.map((c) => (r[c] === undefined ? null : r[c])));
  }
  return db;
}
export const fakeEnv = (db) => ({
  DB: {
    prepare(sql) {
      let a = [];
      const st = {
        bind: (...x) => { a = x; return st; },
        all: async () => ({ results: db.prepare(sql).all(...a) }),
        first: async () => db.prepare(sql).get(...a) ?? null,
      };
      return st;
    },
  },
});

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const date = opt("--date") || todayHelsinki();
const qo = { salaryDay: +(opt("--salary-day") || 27), bills: opt("--bills-account") || "Perus" };
if (!isMain) { /* kirjastokäyttö (testit) */ }
else if (cmd === "sql") {
  const { W, cut, old } = windows(date, qo.salaryDay);
  console.log(`-- jakso ${W.start}–${W.lastDay} · rivit ${cut} alkaen · laskutilin ostot ${old} alkaen · vanhemmat tiivistettynä`);
  for (const [k, sql] of Object.entries(queries(date, qo))) console.log(`\n-- ${k}\n${sql};`);
} else if (cmd === "run") {
  const data = flag("--wrangler") ? loadWrangler(queries(date, qo)) : JSON.parse(readFileSync(opt("--data"), "utf8"));
  const env = fakeEnv(buildDb(data));
  const r = await periodReport(env, date);
  const f = await freshness(env, date);
  if (flag("--json")) {
    const strip = (p) => p && { ...p, list: p.list.map(({ offRows, ...x }) => ({ ...x, offRows: offRows.map((t) => ({ date: t.date, account: t.account, payee: t.payee, selitys: t.selitys, cat: t.cat, amount: t.amount })) })) };
    console.log(JSON.stringify({ date, window: r.window, numbers: r.numbers, pockets: strip(r.pockets), categories: r.categories, freshness: f.rows, text: r.text }, null, 2));
  } else {
    console.log(freshnessLines(f).join("\n"));
    console.log("");
    console.log(r.text);
  }
} else {
  console.error("Käyttö: node scripts/kulutus.mjs sql|run [--data dump.json | --wrangler] [--date YYYY-MM-DD] [--json]");
  process.exit(1);
}
