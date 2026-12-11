// Käyttö: node --no-warnings scripts/test-kulutus-cli.mjs
// Tiivistetty D1-dumppi (scripts/kulutus.mjs queries) tuottaa saman raportin kuin koko kanta.
// Kanta = mail/test/report.test.mjs:n synteettinen data.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { periodReport } from "../mail/src/report.js";
import { queries, buildDb, fakeEnv } from "./kulutus.mjs";

const src = readFileSync(new URL("../mail/test/report.test.mjs", import.meta.url), "utf8");
const ddl = /db\.exec\(`([\s\S]*?)`\);/.exec(src)[1];
const full = new DatabaseSync(":memory:");
full.exec(ddl);

for (const date of ["2026-11-23", "2026-11-26", "2026-12-11", "2027-01-30", "2027-03-15"]) {
  const Q = queries(date);
  const dump = Object.fromEntries(Object.entries(Q).map(([k, sql]) => [k, full.prepare(sql).all()]));
  const a = await periodReport(fakeEnv(full), date);
  const b = await periodReport(fakeEnv(buildDb(dump)), date);
  assert.equal(b.text, a.text, `raportti eroaa ${date}`);
  const all = full.prepare("SELECT count(*) n FROM transactions WHERE account <> 'Vuokra'").get().n;
  console.log(`OK ${date}: sama raportti, dumpissa ${dump.transactions.length}/${all} riviä`);
}
console.log("✓ kulutus-cli-testit ok");
