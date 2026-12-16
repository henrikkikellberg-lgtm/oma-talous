// IT5-A86 (oma·salkku BACKLOG) — rahan reitti eli `transactions.flow`.
//
// Kysymys: "paljonko UUTTA rahaa sain tänä vuonna säästöön?" Tyyppi (`type`) ei
// vastaa siihen, koska se sekoittaa lähteen ja merkityksen: sijoitussiirto on
// Perus-tilillä `savings` ja Säästötilillä `neutral`. `flow` kertoo mistä mihin
// raha liikkui. Se lasketaan säännöistä tuonnissa ja rivin muokkauksessa, ja
// käsin asetettu arvo (`flow_manual = 1`) voittaa.
//
// Tilin rooli: `accounts.flow_role`
//   salary  = palkkatili (Perus, Revolut): uusi raha lähtee täältä
//   savings = säästötili (Saasto): läpikulkuämpäri, sisältää hätävaran
//   reserve = säästölipas (Lipas): varaukset tiedossa oleviin menoihin, EI säästöä
//   rental  = vuokratili
//   NULL    = luottokortit, lopetetut: eivät osallistu
//
// flow-arvot (summa aina rivin `amount`, etumerkki säilyy, jolloin palautukset
// netottuvat):
//   new_money          palkkatililtä sijoituksiin (cat 'Sijoittaminen')
//   salary_to_savings  palkkatililtä säästötilille (säästötilin rivi)
//   savings_to_invest  säästötililtä sijoituksiin
//   invest_to_savings  sijoituksista takaisin säästötilille (rahastomyynti, Nordnet-nosto)
//   savings_to_spend   säästötililtä kulutukseen, velkoihin, yritykseen tai palkkatilille
//   rental_to_invest   vuokratililtä sijoituksiin
//   internal           siirron toinen puoli tai muu omien tilien välinen siirto
//   other              ei kuulu säästölaskelmaan
//
// Vuoden uusi raha (summarizeFlows):
//   newMoney = −Σ new_money + max(0, Σ salary_to_savings + Σ savings_to_spend)
// eli säästötilille palkasta tullut raha on uutta vain siltä osin kuin sitä ei
// nostettu takaisin kulutukseen. Vanhoista säästöistä kulutettu ei vie lukua alle
// nollan; se näkyy omalla rivillään (`savingsToSpend`).

export const FLOWS = ['new_money', 'salary_to_savings', 'savings_to_invest', 'invest_to_savings',
  'savings_to_spend', 'rental_to_invest', 'internal', 'other'];

const DAY = 86400000;
const OWN_NAME = /kellberg/i;
const INVEST_HINT = /rahasto|nordnet|mandatum|saxo|robo/i;
const INVEST_CAT = 'Sijoittaminen';

const normIban = s => String(s || '').replace(/\s+/g, '').toUpperCase();
const textOf = t => `${t.payee || ''} ${t.selitys || ''} ${t.viesti || ''}`;
const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
const sameAmount = (a, b) => Math.abs(Math.abs(a) - Math.abs(b)) < 0.005;

// Omien tilien väliset siirtoparit: eri tilit, vastakkainen sama summa, ±1 pv, ja
// vähintään toisella puolella oma merkki (vastatilin IBAN viestissä, oma nimi tai
// Revolutin "Rahanlisäys"). Sijoitusrivit eivät ole koskaan pareja: Säästötili →
// Nordnet on sijoitus, vaikka maksunsaaja olisi oma nimi.
export function findTransferPairs(txs, roles, ibans) {
  const cand = txs.filter(t => roles[t.account] && t.cat !== INVEST_CAT && t.amount);
  const neg = cand.filter(t => t.amount < 0);
  const pos = cand.filter(t => t.amount > 0);
  const options = [];
  for (const a of neg) for (const b of pos) {
    if (a.account === b.account || !sameAmount(a.amount, b.amount)) continue;
    const d = days(a.date, b.date);
    if (d > 1) continue;
    const ibanHit = (ibans[b.account] && normIban(a.viesti).includes(ibans[b.account])) ||
                    (ibans[a.account] && normIban(b.viesti).includes(ibans[a.account]));
    const own = ibanHit || OWN_NAME.test(textOf(a)) || OWN_NAME.test(textOf(b)) ||
                /rahanlisäys/i.test(a.selitys || '') || /rahanlisäys/i.test(b.selitys || '');
    if (!own) continue;
    options.push({ a, b, score: (ibanHit ? 0 : 10) + d });
  }
  options.sort((x, y) => x.score - y.score || x.a.date.localeCompare(y.a.date));
  const used = new Set();
  const pairs = new Map();   // id → partner tx
  for (const o of options) {
    if (used.has(o.a.id) || used.has(o.b.id)) continue;
    used.add(o.a.id); used.add(o.b.id);
    pairs.set(o.a.id, o.b); pairs.set(o.b.id, o.a);
  }
  return pairs;
}

// Luoton nosto, joka maksetaan saman päivän aikana samalta tililtä eteenpäin
// (koti 10.12.2026: +43 597,29 / −43 597,29 Säästötilillä), ei ole säästöä eikä kulutusta.
function sameAccountLoanPairs(txs) {
  const out = new Set();
  const draws = txs.filter(t => t.amount > 0 && /luoton nosto/i.test(t.selitys || ''));
  for (const d of draws) {
    const p = txs.find(t => !out.has(t.id) && t.id !== d.id && t.account === d.account &&
      t.amount < 0 && sameAmount(t.amount, d.amount) && days(t.date, d.date) <= 1);
    if (p) { out.add(d.id); out.add(p.id); }
  }
  return out;
}

// txs: rivit {id,date,account,payee,selitys,viesti,amount,cat,type}
// accounts: {key, flow_role, iban}
// → Map id → {flow, pair}  (pair = siirtoparin toisen puolen id tai null)
export function classifyFlows(txs, accounts) {
  const roles = {}, ibans = {};
  for (const a of accounts) {
    if (a.flow_role) roles[a.key] = a.flow_role;
    if (a.iban) ibans[a.key] = normIban(a.iban);
  }
  const pairs = findTransferPairs(txs, roles, ibans);
  const loanPairs = sameAccountLoanPairs(txs.filter(t => roles[t.account]));
  const out = new Map();
  const set = (t, flow, pair = null) => out.set(t.id, { flow, pair });

  for (const t of txs) {
    const role = roles[t.account];
    if (!role) { set(t, 'other'); continue; }
    if (loanPairs.has(t.id)) { set(t, 'internal'); continue; }
    const partner = pairs.get(t.id);
    if (partner) {
      const pr = roles[partner.account];
      if (role === 'savings' && pr === 'salary') set(t, t.amount > 0 ? 'salary_to_savings' : 'savings_to_spend', partner.id);
      else set(t, 'internal', partner.id);
      continue;
    }
    if (t.cat === INVEST_CAT) {
      if (role === 'salary') set(t, 'new_money');
      else if (role === 'savings' || role === 'reserve') set(t, t.amount < 0 ? 'savings_to_invest' : 'invest_to_savings');
      else if (role === 'rental') set(t, 'rental_to_invest');
      else set(t, 'other');
      continue;
    }
    if (role === 'savings') {
      if (t.amount < 0) { set(t, 'savings_to_spend'); continue; }
      if (t.type === 'income') { set(t, 'other'); continue; }
      // Rahastomyynti takaisin säästötilille (2.7.2026 +3 325 € "Rahasto").
      if (INVEST_HINT.test(textOf(t))) { set(t, 'invest_to_savings'); continue; }
      set(t, 'other');   // palautus? ratkaistaan alla
      continue;
    }
    set(t, 'other');
  }

  // Palautus säästötilille netottaa kulutusta vain, jos samalla tilillä on saman
  // summan kulutusrivi ±14 pv (OP Yrityspankin liikamaksun palautus 30.10. +269,06 →
  // OP Visa −269,06 2.11.). Muu tuntematon sisääntulo (esim. asunnon myynti) jää
  // `other`iksi eikä piilota kulutusta.
  const spends = txs.filter(t => out.get(t.id)?.flow === 'savings_to_spend' && t.amount < 0);
  const claimed = new Set();
  for (const t of txs) {
    const c = out.get(t.id);
    if (!c || c.flow !== 'other' || roles[t.account] !== 'savings' || t.amount <= 0 || t.type === 'income') continue;
    const m = spends.find(s => !claimed.has(s.id) && s.account === t.account && sameAmount(s.amount, t.amount) && days(s.date, t.date) <= 14);
    if (m) { claimed.add(m.id); set(t, 'savings_to_spend'); }
  }
  return out;
}

// rows: [{flow, month:'YYYY-MM', amount}] yhdeltä kalenterivuodelta (summat flow+kk).
// Palauttaa positiiviset euroluvut "rahaa siirtyi tähän suuntaan" -muodossa.
export function summarizeFlows(rows) {
  const sum = f => rows.filter(r => r.flow === f).reduce((s, r) => s + r.amount, 0);
  const r2 = v => Math.round(v * 100) / 100;
  const invest = -sum('new_money');
  const toSavings = sum('salary_to_savings');
  const savingsToSpend = -sum('savings_to_spend');
  const fromSavingsKept = Math.max(0, toSavings - savingsToSpend);
  const months = {};
  for (const r of rows) {
    const m = months[r.month] || (months[r.month] = { month: r.month, newMoneyInvest: 0, salaryToSavings: 0, savingsToInvest: 0, rentalToInvest: 0, savingsToSpend: 0 });
    if (r.flow === 'new_money') m.newMoneyInvest -= r.amount;
    else if (r.flow === 'salary_to_savings') m.salaryToSavings += r.amount;
    else if (r.flow === 'savings_to_invest' || r.flow === 'invest_to_savings') m.savingsToInvest -= r.amount;
    else if (r.flow === 'rental_to_invest') m.rentalToInvest -= r.amount;
    else if (r.flow === 'savings_to_spend') m.savingsToSpend -= r.amount;
  }
  const savingsToInvest = -(sum('savings_to_invest') + sum('invest_to_savings'));
  // Salkun sisäänvirran jako (Tuotto-kortti): palkasta säästötilin kautta sijoituksiin
  // mennyt raha on uutta rahaa, ei vanhoja säästöjä — muuten sama euro näkyisi kahdesti.
  const viaSavings = Math.min(fromSavingsKept, Math.max(0, savingsToInvest));
  return {
    newMoney: r2(invest + fromSavingsKept),
    newMoneyInvest: r2(invest),
    salaryToSavings: r2(toSavings),
    salaryToSavingsKept: r2(fromSavingsKept),
    savingsToInvest: r2(savingsToInvest),
    newMoneyToPortfolio: r2(invest + viaSavings),
    oldSavingsToInvest: r2(savingsToInvest - viaSavings),
    rentalToInvest: r2(-sum('rental_to_invest')),
    savingsToSpend: r2(savingsToSpend),
    months: Object.values(months).sort((a, b) => a.month.localeCompare(b.month))
      .map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v]))),
  };
}
