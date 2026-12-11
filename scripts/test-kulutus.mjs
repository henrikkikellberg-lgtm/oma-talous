// Käyttö: node scripts/test-kulutus.mjs
// app/kulutus.js: taskujen "ohi"-kohdistus, ylijäämä Riennoihin, splitit, kategoriat.
// Data mukailee jaksoa 27.10.–26.11.2026 (Pueblo luotolla, VR Säästötililtä).
import assert from "node:assert/strict";
import "../app/kulutus.js";
const K = globalThis.Kulutus;

const cfg = {
  Ulkona: { fill: 250, cats: ["Ravintolat", "Lounas", "Baarit", "Kahvilat", "Alkoholi"] },
  "Päivittäistavarat": { fill: 88, cadence: "week", cats: ["Päivittäistavarat"] },
  Arki: { fill: 355, cats: ["Liikkuminen — arki", "Terveys", "Kauneus ja hyvinvointi", "Harrastukset", "Liikunta"] },
  "Muut ostokset/viihde": { fill: 60, cats: ["Ostokset", "Kulttuuri ja viihde"] },
  Riennot: { cadence: "reserve", cats: ["Ravintolat"] },          // reserve ei saa kategorioita
};
const r = (id, date, account, cat, amount, extra = {}) => ({ id, date, account, cat, amount, type: "wants", viesti: "", ...extra });
const rev = [
  r("f1", "2026-10-30", "Revolut", "MobilePay & siirrot", 250, { type: "neutral", viesti: "Revolut · Ulkona" }),
  r("u1", "2026-11-10", "Revolut", "Ravintolat", -239.89, { viesti: "Revolut · Ulkona" }),
  r("a0", "2026-10-30", "Revolut", "MobilePay & siirrot", 355, { type: "neutral", viesti: "Revolut · Arki" }),
  r("a1", "2026-11-12", "Revolut", "Liikkuminen — arki", -335.05, { type: "needs", viesti: "Revolut · Arki" }),
  r("a2", "2026-11-01", "Revolut", "Ostokset", -0, { viesti: "Revolut · Arki" }),
  r("m0", "2026-10-30", "Revolut", "MobilePay & siirrot", 60, { type: "neutral", viesti: "Revolut · Muut ostokset/viihde" }),
  r("m1", "2026-11-07", "Revolut", "Harrastukset", -45.75, { viesti: "Revolut · Muut ostokset/viihde" }),  // väärästä taskusta: kuuluu taskulle josta maksettiin
  r("main", "2026-11-03", "Revolut", "Kahvilat", -4.2, { viesti: "Revolut" }),                           // päätililtä → ohi
  r("rn", "2026-11-28", "Revolut", "MobilePay & siirrot", 54.89, { type: "neutral", viesti: "Revolut · Riennot" }),
];
const other = [
  r("c1", "2026-11-21", "OPCredit", "Ravintolat", -81.8, { selitys: "Ravintola Pueblo" }),
  r("c2", "2026-11-21", "OPCredit", "Baarit", -13),
  r("c3", "2026-11-21", "OPCredit", "Baarit", -29.6),
  r("c4", "2026-11-15", "OPCredit", "Ostokset", -119),
  r("s1", "2026-11-21", "Saasto", "Liikkuminen — arki", -122, { type: "needs" }),
  r("s2", "2026-11-09", "Saasto", "Suoratoisto & liittymät", -102.14, { type: "needs" }),            // ei taskua
  r("p1", "2026-11-05", "Perus", "Ravintolat", -100, {                                               // split: osa ravintolaa
    splits: JSON.stringify([{ cat: "Ravintolat", type: "wants", amount: 40 }, { cat: "Asuminen", type: "needs", amount: 60 }]) }),
  r("mp", "2026-11-06", "Perus", "Ravintolat", 20),                                                  // takaisinmaksu netottaa
  r("old", "2026-10-20", "OPCredit", "Ravintolat", -999),                                            // ennen jaksoa
];

const S = K.pocketSummary({
  cfg, spendAccount: "Revolut", rows: rev, periodRows: [...rev, ...other],
  start: "2026-10-27", through: "2026-11-26", endPay: "2026-11-27",
});
const P = Object.fromEntries(S.list.map((p) => [p.name, p]));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.005, `${msg}: ${a} ≠ ${b}`);

near(P.Ulkona.spent, 239.89, "Ulkona taskusta");
near(P.Ulkona.off, 81.8 + 13 + 29.6 + 4.2 + 40 - 20, "Ulkona ohi (luotto + päätili + split − takaisinmaksu)");
near(P.Ulkona.real, P.Ulkona.spent + P.Ulkona.off, "real = taskusta + ohi");
near(P.Ulkona.balance, 10.11, "Ulkona saldo");
near(P.Ulkona.surplus, 0, "ohi syö ylijäämän");
near(P.Arki.off, 122, "VR Säästötililtä → Arki ohi");
near(P["Muut ostokset/viihde"].spent, 45.75, "maksu kuuluu taskulle, josta se maksettiin");
near(P["Muut ostokset/viihde"].off, 119, "Ridge luotolla → Muut ohi");
near(P["Muut ostokset/viihde"].surplus, 0, "Muut ylijäämä 0");
assert.equal(P.Riennot.role, "reserve");
near(P.Riennot.off, 0, "reserve ei kerää ohi-rivejä");
near(P.Riennot.balance, 54.89, "Riennot saldo");
near(S.off, 81.8 + 13 + 29.6 + 4.2 + 40 - 20 + 122 + 119, "ohi yhteensä");
assert.equal(P["Päivittäistavarat"].budget, 88 * 4, "viikkotasku: 4 perjantaita 27.10.–26.11. (27.11. on jo seuraava jakso)");
assert.ok(!S.list.some((p) => p.offRows.some((t) => t.id === "old")), "jakson ulkopuoliset pois");
assert.ok(!S.list.some((p) => p.offRows.some((t) => t.cat === "Suoratoisto & liittymät")), "laskut eivät kuulu taskuihin");

const C = Object.fromEntries(K.categoryTotals([...rev, ...other].filter((t) => t.date >= "2026-10-27"),
  { spendAccount: "Revolut", cfg }).map((c) => [c.cat, c]));
near(C.Ravintolat.total, 239.89 + 81.8 + 40 - 20, "Ravintolat kaikki tilit");
near(C.Ravintolat.spend, 239.89, "Ravintolat Revolutista");
assert.equal(C.Ravintolat.pocket, "Ulkona");
assert.equal(C.Asuminen.pocket, null);
near(C.Asuminen.total, 60, "split-osa omaan kategoriaansa");

console.log("✓ kulutus.js-testit ok");
