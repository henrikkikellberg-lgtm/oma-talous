// Palkkajaksoraportti tiliote-kuittaukseen (v1.27.0; ennuste v1.29.0; säästöaste v1.30.0).
// Lukee D1:stä (vain luku) ja tuottaa tekstiraportin. Säännöt peilaavat frontendin
// logiikkaa (app/index.html): periodBounds/dashWindow, expandTx, monthSummary,
// wealthChange, tmInvestedFromIncome, staleAccounts. Ei tekoälyä — pelkkää laskentaa.
// Taskut, kategoriat ja splitit tulevat jaetusta moduulista app/kulutus.js (v1.35.0):
// sama koodi ajaa sovelluksen, tämän raportin ja Claude-skillin (scripts/kulutus.mjs).
import "../../app/kulutus.js";
const K = globalThis.Kulutus;

export const FRESH_DAYS = 5;
const FIXED_HOLIDAYS = ["01-01", "01-06", "05-01", "12-06", "12-24", "12-25", "12-26"];
const FIXED_CATS = ["Asuminen", "Luotot — korko", "Luotot — lyhennys", "Suoratoisto & liittymät", "Vakuutukset"];
const DEFAULTS = {
  salary_day: 27, account_model: "single", bills_account: "Perus", spend_account: "Revolut",
  invest_target: 1000, pockets: {}, recurring: { overrides: {}, manual: [] },
  // Säästörakenne (TALOUS.md 30.11.2026): Säästötili = hätävara (alaraja) + ylijäämä,
  // Säästölipas = varaukset tiedossa oleviin epäsäännöllisiin menoihin.
  emergency_account: "Saasto", emergency_floor: 8000, reserve_account: "Lipas",
};

// ── Päivämäärät (UTC-keskiyö, ISO yyyy-mm-dd) ────────────────────────────────
const D = (iso) => new Date(iso + "T00:00:00Z");
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (isoStr, n) => { const d = D(isoStr); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((D(b) - D(a)) / 86400000);
const ddmm = (s) => { const p = s.split("-"); return `${+p[2]}.${+p[1]}.`; };
export const todayHelsinki = (now = new Date()) =>
  now.toLocaleString("sv-SE", { timeZone: "Europe/Helsinki" }).slice(0, 10);

// Liikkuvat pankkipyhät: pitkäperjantai, 2. pääsiäispäivä, helatorstai, juhannusaatto.
// Ilman näitä 27.3.2027 (la) siirtyi pitkäperjantaille 26.3., oikea palkkapäivä on to 25.3.
export function movingHolidays(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = iso(new Date(Date.UTC(y, month - 1, day)));
  const midsummerEve = iso(new Date(Date.UTC(y, 5, 19 + ((5 - new Date(Date.UTC(y, 5, 19)).getUTCDay() + 7) % 7))));
  return [addDays(easter, -2), addDays(easter, 1), addDays(easter, 39), midsummerEve];
}
export function isBankDay(d) {
  const wd = d.getUTCDay();
  if (wd === 0 || wd === 6) return false;
  const s = iso(d);
  return !FIXED_HOLIDAYS.includes(s.slice(5)) && !movingHolidays(d.getUTCFullYear()).includes(s);
}
function effectivePayday(y, m0, day) {
  const d = new Date(Date.UTC(y, m0, day));
  while (!isBankDay(d)) d.setUTCDate(d.getUTCDate() - 1);
  return iso(d);
}
// Nyt elettävä palkkajakso: [start, lastDay], endPay = seuraava palkkapäivä.
export function periodWindow(today, salaryDay) {
  const t = D(today);
  let y = t.getUTCFullYear(), m = t.getUTCMonth();
  let start = effectivePayday(y, m, salaryDay);
  if (start > today) { m -= 1; start = effectivePayday(y, m, salaryDay); }
  const endPay = effectivePayday(y, m + 1, salaryDay);
  const lastDay = addDays(endPay, -1);
  const end = today < lastDay ? today : lastDay;
  return {
    start, end, endPay, lastDay,
    periodLen: Math.max(daysBetween(start, endPay), 1),
    daysElapsed: Math.max(daysBetween(start, end) + 1, 1),
    daysLeft: Math.max(daysBetween(end, lastDay), 0),
  };
}

// ── Apurit ───────────────────────────────────────────────────────────────────
const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString("fi-FI", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur = (n) => `${fmt(n)} €`;
const sgn = (n) => (n >= 0 ? "+" : "−") + eur(Math.abs(n));
const sum = (list, f = (t) => t.amount) => list.reduce((s, t) => s + (+f(t) || 0), 0);
const stripIcon = (c) => String(c || "").replace(/^[^\p{L}\d—]+/u, "").trim();
const parseJson = (v, fb) => { try { return v ? JSON.parse(v) : fb; } catch { return fb; } };

const expandTx = K.expandTx;

async function loadSettings(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  const s = { ...DEFAULTS };
  for (const r of results) {
    if (["pockets", "recurring", "nws_own"].includes(r.key)) s[r.key] = parseJson(r.value, DEFAULTS[r.key]);
    else if (r.value !== "" && r.value != null) s[r.key] = isNaN(+r.value) ? r.value : +r.value;
  }
  if (!s.invest_target && s.savings_target) s.invest_target = s.savings_target;
  return s;
}

// ── Tuoreus ──────────────────────────────────────────────────────────────────
// Aktiiviset tilit: ei closed, ei rental (vuokratili on erillään), ei holdissa.
export async function freshness(env, today = todayHelsinki()) {
  const { results } = await env.DB.prepare(
    "SELECT key, label, kind, on_hold, last_import_through FROM accounts ORDER BY sort"
  ).all();
  const active = results.filter((a) => a.kind !== "closed" && a.kind !== "rental" && !a.on_hold);
  const rows = active.map((a) => {
    const age = a.last_import_through ? daysBetween(a.last_import_through, today) : null;
    return { ...a, age, fresh: age !== null && age <= FRESH_DAYS };
  });
  return { rows, ready: rows.length > 0 && rows.every((r) => r.fresh) };
}

export function freshnessLines(f) {
  return f.rows.map((r) => `${r.fresh ? "✓" : "⚠"} ${r.label}: ${r.last_import_through ? ddmm(r.last_import_through) + ` (${r.age} pv)` : "ei tuotu"}`);
}

// ── Raportti (v1.28.0) ───────────────────────────────────────────────────────
// Rakenne tilimallin mukaan: Palkka − Laskut (laskutili) − Sijoitukset tuloista
// − Elämiseen (kulutustili/taskut) − Budjetin ohi (kaikki muu kulutus) = Pohja.
// Pohjan pitää olla ≥ 0 (TALOUS.md tavoite 4). Budjetin ohi = vuoto.

// Rivin näyttönimi: luottokortilla kauppias on selitys-kentässä, tilisiirrossa viesti kertoo enemmän.
const displayName = (t, acc) => {
  if (t.splitLabel) return t.splitLabel;
  if (acc[t.account]?.kind === "credit" && t.selitys) return t.selitys;
  const m = /Viesti:\s*([^\d]{3,40}?)(\s+FI\d|\s+ref=|$)/.exec(t.viesti || "");
  if (t.selitys === "TILISIIRTO" && m) return m[1].trim();
  return String(t.payee || t.cat || "").replace(/^(Paytrail Oyj|PTL\*|MOB\.PAY\*|VFI\*)\s*/i, "")
    .replace(/\s+pankkimaksu$/i, "").replace(/\s+(HELSINKI|RIIHIMAKI|TURKU|KUOPIO|Helsinki)$/, "").trim();
};
const isSpend = (t) => t.type === "needs" || t.type === "wants";
// Maksunsaaja-avain: numeroita sisältävät sanat pois (Spotify P4973CA70F → spotify)
const payeeKey = (p) => String(p || "").toLowerCase().split(/\s+/).filter((w) => w && !/\d/.test(w)).join(" ");

async function loadTx(env, start, end, acc) {
  const { results } = await env.DB.prepare(
    "SELECT id,date,account,payee,selitys,viesti,amount,cat,type,splits FROM transactions WHERE date >= ? AND date <= ? AND coalesce(account,'') <> 'Vuokra'"
  ).bind(start, end).all();
  return {
    raw: results,
    tx: results.flatMap(expandTx).map((t) => ({ ...t, cat: stripIcon(t.cat), kind: acc[t.account]?.kind })),
  };
}

// Laskutilin "laskut": kiinteät kategoriat + maksunsaajat, jotka esiintyivät
// laskutilillä kummassakin kahdessa edellisessä jaksossa.
async function recurringBillKeys(env, S, W) {
  const keys = [];
  let end = addDays(W.start, -1);
  for (let k = 0; k < 2; k++) {
    const pw = periodWindow(end, +S.salary_day || 27);
    const { results } = await env.DB.prepare(
      "SELECT payee FROM transactions WHERE account = ? AND date >= ? AND date <= ? AND type IN ('needs','wants') AND amount < 0"
    ).bind(S.bills_account, pw.start, pw.lastDay).all();
    keys.push(new Set(results.map((r) => payeeKey(r.payee))));
    end = addDays(pw.start, -1);
  }
  return new Set([...keys[0]].filter((k) => keys[1].has(k)));
}

function buckets(tx, S, acc, billKeys) {
  const income = sum(tx.filter((t) => t.type === "income"));
  const spendRows = tx.filter(isSpend);
  const isBill = (t) => t.account === S.bills_account &&
    (FIXED_CATS.includes(t.cat) || t.cat.startsWith("Asuminen") || billKeys.has(payeeKey(t.payee)));
  const split = S.account_model === "split";
  const bills = spendRows.filter((t) => split ? isBill(t) : false);
  const living = spendRows.filter((t) => split ? t.account === S.spend_account : acc[t.account]?.kind === "checking");
  const off = spendRows.filter((t) => !bills.includes(t) && !living.includes(t));
  const investedFromIncome = -sum(tx.filter((t) => t.cat === "Sijoittaminen" && t.kind === "checking"));
  // Säästöön siirretty = kaikki savings-rivit käyttötileiltä (sijoitukset + säästölipas).
  const savedTransfers = -sum(tx.filter((t) => t.type === "savings" && t.kind === "checking"));
  const b = {
    income, investedFromIncome, savedTransfers,
    bills: -sum(bills), living: -sum(living), off: -sum(off),
    billRows: bills, livingRows: living, offRows: off,
  };
  b.spend = b.bills + b.living + b.off;
  b.pohja = income - b.spend - investedFromIncome;
  // Todellinen säästö (v1.30.0) = palkka − kaikki kulutus kaikilta tileiltä. Ylikulutus
  // maksetaan säästöistä tai luotolla, joten nettovarallisuus kasvaa vain tämän verran.
  b.realSaving = income - b.spend;
  return b;
}

// ── Tulevat laskut (v1.29.0) ─────────────────────────────────────────────────
// Ennuste toteutuneista: edellisen jakson laskutilin laskut siirretään kuukaudella
// eteenpäin (sama päivä seuraavassa kuussa). Jos samalta maksunsaajalta on jo
// tämän jakson rivi, lasku on maksettu. Jakson viimeisen päivän jälkeen osuvat
// kuuluvat seuraavaan jaksoon. recurring.manual täydentää (esim. uusi lainaerä),
// ellei sama erä (±3 pv, ±5 %) jo näy toteutuneena tai ennustettuna.
const nextMonth = (isoStr) => {
  const [y, m, d] = isoStr.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m, Math.min(d, last))));
};
const billKey = (t) => payeeKey(t.payee) || String(t.payee || t.cat || "").toLowerCase().replace(/\s+/g, "");
function groupBills(rows) {
  const g = new Map();
  for (const t of rows) {
    const k = billKey(t);
    const e = g.get(k) || { key: k, payee: t.payee, date: t.date, amount: 0 };
    e.amount -= t.amount;
    if (t.date < e.date) e.date = t.date;
    g.set(k, e);
  }
  return [...g.values()].filter((e) => e.amount > 0.5);
}
export function upcomingBills(curRows, prevRows, manual, W) {
  const paid = groupBills(curRows);
  const paidKeys = new Set(paid.map((e) => e.key));
  const list = groupBills(prevRows)
    .filter((e) => !paidKeys.has(e.key))
    .map((e) => ({ label: e.payee, amount: e.amount, due: nextMonth(e.date), src: "edell." }))
    .filter((e) => e.due >= W.start && e.due <= W.lastDay);
  const near = (a, b) => Math.abs(daysBetween(a.due || a.date, b.due || b.date)) <= 3 && Math.abs(a.amount - b.amount) <= 0.05 * b.amount;
  for (const m of manual || []) {
    for (let d = W.start; d <= W.lastDay; d = addDays(d, 1)) {
      if (+d.slice(8) !== +m.day || (m.start && d < m.start)) continue;
      const it = { label: m.label, amount: +m.amount || 0, due: d, src: "manual" };
      if (!paid.some((p) => near(p, it)) && !list.some((p) => near(p, it))) list.push(it);
    }
  }
  return list.sort((a, b) => a.due.localeCompare(b.due));
}

export async function periodReport(env, today = todayHelsinki()) {
  const S = await loadSettings(env);
  const W = periodWindow(today, +S.salary_day || 27);
  const { results: accounts } = await env.DB.prepare("SELECT * FROM accounts ORDER BY sort").all();
  const acc = Object.fromEntries(accounts.map((a) => [a.key, a]));
  const { results: budgets } = await env.DB.prepare("SELECT * FROM budgets ORDER BY sort").all();
  const label = (k) => acc[k]?.label || k;

  const cur = await loadTx(env, W.start, W.end, acc);
  const B = buckets(cur.tx, S, acc, await recurringBillKeys(env, S, W));
  // Edellinen jakso vertailuun (täysi jakso)
  const PW = periodWindow(addDays(W.start, -1), +S.salary_day || 27);
  const prev = await loadTx(env, PW.start, PW.lastDay, acc);
  const PB = buckets(prev.tx, S, acc, await recurringBillKeys(env, S, PW));

  const P = await pockets(env, S, W, acc, cur.raw.map((t) => ({ ...t, cat: stripIcon(t.cat) })));
  const pocketBudget = P ? sum(P.list.filter((p) => p.role === "spend"), (p) => p.budget) : 0;

  // Ennuste (v1.29.0) toteutuneista ja suunnitelmasta, ei kulutustahdista:
  //  laskut = maksetut + tulevat (edellisen jakson laskut kuukaudella eteenpäin)
  //  sijoitukset = tavoite (tai toteutunut, jos isompi)
  //  elämiseen = taskubudjetti (tai toteutunut, jos isompi); ilman taskuja tahti
  //  budjetin ohi = toteutunut + kategorisoimattomat ostot (varovainen; ei ekstrapoloida)
  const upcoming = upcomingBills(B.billRows, PB.billRows, S.recurring?.manual, W);
  const unreviewed = -sum(cur.tx.filter((t) => t.type === "flag" && t.amount < 0));
  const livingPace = B.living / W.daysElapsed;
  const E = {
    income: B.income > 0.5 ? B.income : PB.income,   // palkka ei vielä otteella → edellisen jakson mukaan
    bills: B.bills + sum(upcoming),
    invest: Math.max(+S.invest_target || 0, B.investedFromIncome),
    living: P && pocketBudget ? Math.max(pocketBudget, B.living) : B.living + livingPace * W.daysLeft,
    off: B.off + unreviewed,
  };
  E.pohja = E.income - E.bills - E.invest - E.living - E.off;
  const forecast = E.pohja;

  // ── Teksti ──
  const r0 = (n) => { const v = Math.round(n); return (v < 0 ? "−" : "") + Math.abs(v).toLocaleString("fi-FI"); };
  const pad = (s, n) => String(s).padEnd(n);
  const num = (n, w = 7) => r0(n).padStart(w);
  const L = [];
  L.push(`JAKSO ${ddmm(W.start)}–${ddmm(W.lastDay)} · ${W.daysLeft ? `${W.daysLeft} pv jäljellä` : "päättyy tänään"}`);
  const sgnR = (n) => `${n >= 0 ? "+" : "−"}${r0(Math.abs(n))}`;
  if (W.daysLeft) {
    L.push(forecast >= 0 ? `ENNUSTE: POHJA KESTÄÄ ${sgnR(forecast)} €` : `ENNUSTE: POHJA VUOTAA ${sgnR(forecast)} €`);
    L.push(`(jakson lopussa, kun tulevat laskut, sijoitustavoite ja taskubudjetti toteutuvat; nyt ${sgnR(B.pohja)} €)`);
  } else {
    L.push(B.pohja >= 0 ? `POHJA KESTI ${sgnR(B.pohja)} €` : `POHJA VUOTI ${sgnR(B.pohja)} €`);
  }
  L.push("");
  L.push(`${pad("", 20)}${"nyt".padStart(7)}${"ennuste".padStart(9)}${"edell.".padStart(8)}`);
  const row3 = (lbl, a, e, p) => L.push(`${pad(lbl, 20)}${num(a)}${num(e, 9)}${num(p, 8)}`);
  row3("Palkka", B.income, E.income, PB.income);
  row3("− Laskut", B.bills, E.bills, PB.bills);
  row3("− Sijoitukset", B.investedFromIncome, E.invest, PB.investedFromIncome);
  row3("− Elämiseen", B.living, E.living, PB.living);
  row3("− Budjetin ohi", B.off, E.off, PB.off);
  row3("= Pohja", B.pohja, E.pohja, PB.pohja);
  const notes = [`sijoitustavoite ${r0(S.invest_target)}`];
  if (pocketBudget) notes.push(`taskubudjetti ${r0(pocketBudget)}`);
  if (B.income <= 0.5 && PB.income > 0.5) notes.push("palkka edellisen jakson mukaan");
  if (unreviewed > 0.5) notes.push(`ohi sis. kategorisoimattomat ${r0(unreviewed)}`);
  L.push(`(${notes.join(" · ")})`);
  // Säästöaste: siirretty vs todellinen (nettovarallisuuden kasvu palkasta)
  const pct = (v, inc) => (inc > 0 ? `${Math.round((v / inc) * 100)} %` : "–");
  const saveLine = (lbl, moved, real, inc) => {
    L.push("");
    L.push(`SÄÄSTÖASTE ${lbl}: siirretty ${r0(moved)} € (${pct(moved, inc)}) → todellinen ${sgnR(real)} € (${pct(real, inc)})`);
    if (moved - real > 1) L.push(`ylikulutus ${r0(moved - real)} € (${pct(moved - real, inc)}) maksettu säästöistä tai luotolla`);
  };
  if (W.daysLeft) saveLine("ennuste", Math.max(E.invest, B.savedTransfers), E.income - E.bills - E.living - E.off, E.income);
  else saveLine("jakso", B.savedTransfers, B.realSaving, B.income);
  let emergencyWarn = null;
  // Säästöt: hätävaran alaraja ja varaukset (v1.31.0)
  const balOf = async (k) => {
    const a = acc[k];
    if (!a) return null;
    const r = await env.DB.prepare("SELECT coalesce(sum(amount),0) s FROM transactions WHERE account = ? AND date > ?")
      .bind(k, a.opening_date).first();
    return (+a.opening_balance || 0) + (+r?.s || 0);
  };
  const em = await balOf(S.emergency_account), rs = await balOf(S.reserve_account);
  if (em !== null) {
    const floor = +S.emergency_floor || 0;
    L.push("");
    L.push(em >= floor
      ? `SÄÄSTÖT  ${label(S.emergency_account)} ${r0(em)} € = hätävara ${r0(floor)} + ylijäämä ${r0(em - floor)}`
      : `⚠ SÄÄSTÖT  ${label(S.emergency_account)} ${r0(em)} € alittaa hätävaran ${r0(floor)} € → puuttuu ${r0(floor - em)} €`);
    if (rs !== null) L.push(`${pad("", 9)}${label(S.reserve_account)} (varaukset) ${r0(rs)} €`);
    if (em < floor) emergencyWarn = `Hätävara alittui ${r0(floor - em)} €: täydennä ${label(S.emergency_account)} ennen sijoituksia.`;
  }

  if (upcoming.length) {
    L.push("");
    L.push(`TULOSSA LASKUT ~${r0(sum(upcoming))} € (edellisen jakson mukaan)`);
    const shown = [...upcoming].sort((a, b) => b.amount - a.amount).slice(0, 8).sort((a, b) => a.due.localeCompare(b.due));
    for (const u of shown) L.push(`${pad(ddmm(u.due), 7)}${pad(displayName({ payee: u.label }, acc).slice(0, 24), 25)}${num(u.amount, 6)}`);
    if (upcoming.length > shown.length) L.push(`… +${upcoming.length - shown.length} pienempää, yht. ${r0(sum(upcoming) - sum(shown))} €`);
  }

  if (P) {
    L.push("");
    L.push(`TASKUT · taskusta + ohi / budjetti · saldo (ote ${ddmm(P.through)})`);
    for (const p of P.list.filter((p) => p.role === "spend")) {
      const over = p.budget && p.real > p.budget ? `  ⚠ yli ${r0(p.real - p.budget)}` : "";
      const fills = p.fillsLeft ? `, tulossa ${p.fillsLeft}×${r0(p.fill)}` : "";
      const off = p.off >= 0.5 ? ` +${r0(p.off)}` : "";
      L.push(`${pad(p.name, 20)}${num(p.spent, 5)}${off} / ${pad(r0(p.budget), 4)} saldo ${r0(p.balance)}${fills}${over}`);
    }
    for (const p of P.list.filter((p) => p.role === "reserve")) L.push(`${pad(p.name, 20)}saldo ${r0(p.balance)} (kortiton)`);
    const mainSpent = B.living - sum(P.list, (p) => p.spent);
    if (Math.abs(mainSpent) >= 1) L.push(`${pad("Päätililtä", 20)}${num(mainSpent, 5)}`);
    if (P.off >= 0.5) {
      L.push(`ohi = taskun kategoriat muualta maksettuna, yht. ${r0(P.off)} €:`);
      for (const p of P.list.filter((p) => p.off >= 0.5)) {
        const items = {};
        for (const t of p.offRows) { const n = displayName(t, acc).slice(0, 22); items[n] = (items[n] || 0) - t.amount; }
        const top = Object.entries(items).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, v]) => `${n} ${r0(v)}`);
        L.push(`  ${pad(p.name, 18)}${top.join(" · ")}`);
      }
    }
    if (W.daysLeft <= 3) {
      const sp = P.list.filter((p) => p.role === "spend" && p.balance >= 0.5);
      if (sp.length) L.push(`YLIJÄÄMÄ RIENNOIHIN ${r0(P.surplus)} € (saldo − ohi): ${sp.map((p) => `${p.name} ${r0(p.surplus)}`).join(" · ")}`);
    }
  }

  // Budjetin ohi eriteltynä tileittäin, isoimmat rivit
  if (B.off > 0.5 || B.offRows.length) {
    L.push("");
    L.push(`BUDJETIN OHI ${r0(B.off)} €`);
    const byAcc = {};
    for (const t of B.offRows) (byAcc[t.account] = byAcc[t.account] || []).push(t);
    for (const [k, rows] of Object.entries(byAcc).sort((a, b) => sum(a[1]) - sum(b[1]))) {
      const items = {};
      for (const t of rows) { const n = displayName(t, acc).slice(0, 24); items[n] = (items[n] || 0) - t.amount; }
      const top = Object.entries(items).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5)
        .map(([n, v]) => `${n} ${v < 0 ? "−" : ""}${r0(Math.abs(v))}`);
      L.push(`${pad(label(k), 16)}${num(-sum(rows), 5)}  ${top.join(" · ")}`);
    }
  }

  // Palaute: deterministiset havainnot
  const fb = [];
  if (emergencyWarn) fb.push(emergencyWarn);
  if (P) for (const p of P.list.filter((p) => p.role === "spend" && p.budget && p.real > p.budget * 1.05)) {
    fb.push(`${p.name} ylitti budjetin ${r0(p.real - p.budget)} € (${Math.round((p.real / p.budget - 1) * 100)} %)${p.off >= 1 ? `; taskun ohi ${r0(p.off)} €` : ""}.`);
  }
  // Vanhat budjettiryhmät vain, jos samannimisellä taskulla ei ole omaa kategorialistaa.
  const pocketHasCats = (id) => P?.list.some((p) => p.name.toLowerCase() === String(id).toLowerCase() && p.cats.length);
  for (const b of budgets.filter((b) => !pocketHasCats(b.id))) {
    const cats = parseJson(b.cats, []);
    const rows = cur.tx.filter((t) => isSpend(t) && cats.includes(t.cat));
    const total = -sum(rows);
    const pk = P?.list.find((p) => p.name.toLowerCase() === String(b.id).toLowerCase());
    const limit = pk?.budget || b.limit_eur;
    if (total > limit + 1) {
      const outside = -sum(rows.filter((t) => !(pk && String(t.viesti || "").endsWith(` · ${pk.name}`))));
      fb.push(`${b.label} kaikkialta ${r0(total)} € vs raja ${r0(limit)} €${outside > 1 ? `; taskun ulkopuolelta ${r0(outside)} € (kortit, Perus)` : ""}.`);
    }
  }
  const offBig = B.offRows.filter((t) => t.amount <= -50).sort((a, b) => a.amount - b.amount).slice(0, 3);
  if (offBig.length) fb.push(`Varautumatta: ${offBig.map((t) => `${displayName(t, acc).slice(0, 22)} ${r0(-t.amount)}`).join(", ")} — jos toistuvat, ne kuuluvat taskuun tai ennakkovaraukseen.`);
  if (PB.income > 0 && B.living + B.off > PB.living + PB.off + 50) {
    fb.push(`Elämiseen + ohi ${r0(B.living + B.off)} € on ${r0(B.living + B.off - PB.living - PB.off)} € enemmän kuin edellisellä jaksolla.`);
  }
  if (W.daysLeft && forecast < -1) {
    fb.push(`Suunnitelma ei mahdu jaksoon: vajetta ~${r0(-forecast)} €. Se katetaan säästöistä tai luotolla, tai sijoitustavoite jää vajaaksi.`);
  }
  if (!W.daysLeft && B.investedFromIncome < S.invest_target - 1) fb.push(`Sijoitustavoitteesta jäi ${r0(S.invest_target - B.investedFromIncome)} €.`);
  if (fb.length) { L.push(""); L.push("PALAUTE"); L.push(...fb.map((f) => `• ${f}`)); }

  // Kategoriat yhdelle riville
  const cats = K.categoryTotals(cur.raw.map((t) => ({ ...t, cat: stripIcon(t.cat) })), { spendAccount: S.spend_account, cfg: S.pockets });
  if (cats.length) {
    L.push("");
    L.push(`KATEGORIAT · kaikki tilit${S.account_model === "split" ? ` (josta ${label(S.spend_account)})` : ""}`);
    for (const c of cats.slice(0, 10)) {
      const via = S.account_model === "split" && c.spend >= 0.5 && c.other >= 0.5 ? ` (${r0(c.spend)})` : "";
      L.push(`${pad(c.cat.slice(0, 22), 23)}${num(c.total, 5)}${via}${c.pocket ? `  → ${c.pocket}` : ""}`);
    }
    if (cats.length > 10) L.push(`… +${cats.length - 10} muuta, yht. ${r0(sum(cats.slice(10), (c) => c.total))} €`);
  }

  // Tarkistettavat
  const flagged = cur.raw.filter((t) => t.type === "flag");
  if (flagged.length) L.push(`TARKISTA  ${flagged.length} kategorisoimatonta: ${flagged.slice(0, 3).map((t) => `${ddmm(t.date)} ${t.payee} ${eur(t.amount)}`).join("; ")}`);

  return {
    text: L.join("\n"), window: W, pockets: P, categories: cats,
    numbers: { ...Object.fromEntries(Object.entries(B).filter(([k]) => !k.endsWith("Rows"))), prev: { bills: PB.bills, living: PB.living, off: PB.off, pohja: PB.pohja, savedTransfers: PB.savedTransfers, realSaving: PB.realSaving }, forecast, expected: E, upcoming },
  };
}

// ── Taskut (laskenta: app/kulutus.js pocketSummary) ──────────────────────────
// periodRows = jakson rivit kaikilta tileiltä (ei vuokratiliä): taskun ohi maksetut
// saman kategorian ostot (luottokortti, Perus) lasketaan taskun todelliseen kulutukseen.
async function pockets(env, S, W, acc, periodRows) {
  const key = S.spend_account;
  if (S.account_model !== "split" || !acc[key]) return null;
  const today = W.end;
  const th = acc[key].last_import_through;
  const through = th && th < today ? th : today;
  const { results: rows } = await env.DB.prepare(
    "SELECT date, account, viesti, amount, type, cat, splits FROM transactions WHERE account = ? AND date > ?"
  ).bind(key, acc[key].opening_date).all();
  const R = K.pocketSummary({ cfg: S.pockets || {}, spendAccount: key, rows, periodRows, start: W.start, through, endPay: W.endPay });
  const list = R.list;
  const total = (+acc[key].opening_balance || 0) + sum(rows);
  const mainBal = total - R.inPockets;
  const mainFree = mainBal - R.reserved;
  const forecast = sum(list.filter((p) => p.role === "spend"), (p) => p.forecast) + mainFree;
  return { label: acc[key].label, through, daysLeft: R.daysLeft, list, total, mainBal, reserved: R.reserved, mainFree, forecast,
    off: R.off, surplus: R.surplus };
}
