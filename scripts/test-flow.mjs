// IT5-A86: rahan reitti (transactions.flow) ja vuoden uusi raha.
// Aja: node scripts/test-flow.mjs
//
// Aineisto: oma-talous-db 1.1.–12.12.2026 (haettu 15.12.2026). Säästötilin rivit ja
// siirtoparien toiset puolet ovat sellaisenaan; Perus-, Revolut- ja Vuokra-tilin
// sijoitusrivit (cat 'Sijoittaminen') on koottu kuukausisummiksi, koska luokittelu
// kohtelee jokaista samalla tavalla.
import { classifyFlows, summarizeFlows } from '../api/src/flow.js';

let pass = 0, fail = 0;
const eq = (name, got, want, tol = 0.01) => {
  const ok = typeof want === 'number' ? Math.abs(got - want) <= tol : got === want;
  if (ok) pass++; else { fail++; console.log(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};

const ACCOUNTS = [
  { key: 'Perus', flow_role: 'salary', iban: 'FI35 5068 0620 0975 74' },
  { key: 'Revolut', flow_role: 'salary', iban: null },
  { key: 'Saasto', flow_role: 'savings', iban: 'FI51 5068 2350 0366 08' },
  { key: 'Lipas', flow_role: 'reserve', iban: 'FI02 5068 0620 2582 18' },
  { key: 'Vuokra', flow_role: 'rental', iban: null },
  { key: 'OPCredit', flow_role: null, iban: null },
];

let n = 0;
const T = (date, account, amount, cat, type, payee = '', selitys = '', viesti = '', id) =>
  ({ id: id || `t${++n}`, date, account, amount, cat, type, payee, selitys, viesti });
const SIJ = 'Sijoittaminen', MP = 'MobilePay & siirrot';

const perusInvest = { '01': -425, '02': -525, '03': -875, '04': -500, '05': -500, '06': -225, '07': -295, '08': -505, '09': -275, '10': -750, '11': -175, '12': -50 };
const revolutInvest = { '05': -4.01, '07': -200, '08': -39.72, '09': -226.86, '10': -414.77 };
const vuokraInvest = { '01': -50, '02': -150, '03': -100, '04': -50, '05': -50, '06': -50, '07': -100, '08': -50, '09': -50, '10': -50, '11': -50, '12': -50 };

const TX = [
  ...Object.entries(perusInvest).map(([m, a]) => T(`2026-${m}-15`, 'Perus', a, SIJ, 'savings', 'SÄÄNN.SÄÄST. OP-Maailma Indeksi A', 'ARVOPAPERI')),
  ...Object.entries(revolutInvest).map(([m, a]) => T(`2026-${m}-16`, 'Revolut', a, SIJ, 'savings', 'Sijoitustilille', 'Siirto', 'Revolut')),
  ...Object.entries(vuokraInvest).map(([m, a]) => T(`2026-${m}-13`, 'Vuokra', a, SIJ, 'neutral', 'OP-Rahastoyhtiö Oy', 'ARVOPAPERI')),
  // Säästötili 2026
  T('2026-01-05', 'Saasto', 6.44, 'Palkka ja tulot', 'income', '', 'TALLETUSKORKO'),
  T('2026-01-05', 'Saasto', -1.9, 'Muut välttämättömyydet', 'needs', 'Lähdeverot/Källskatt', 'LÄHDEVERO'),
  T('2026-02-02', 'Saasto', 26118.75, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Oma siirto', 'own_arr_in'),
  T('2026-02-02', 'Vuokra', -26118.75, 'Asuntokauppa', 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Oma siirto FI5150682350036608', 'own_arr_out'),
  T('2026-02-18', 'Saasto', -1000, SIJ, 'neutral', 'NORDNET BANK AB SUOMEN SIVULIIKE', 'TILISIIRTO', 'FI6757895420047693'),
  T('2026-03-11', 'Saasto', -2500, SIJ, 'neutral', 'NORDNET BANK AB SUOMEN SIVULIIKE', 'TILISIIRTO', 'FI6757895420047693'),
  T('2026-03-17', 'Saasto', -3.95, 'Muut välttämättömyydet', 'needs', 'OSUUSPANKKI', 'PALVELUMAKSU'),
  T('2026-03-27', 'Perus', -3800, 'Säästöt', 'savings', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Lomaraha FI0250680620258218', 'lomaraha_out'),
  T('2026-03-27', 'Lipas', 3800, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Lomaraha', 'lomaraha_in'),
  T('2026-03-27', 'Perus', -1283.81, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Ylijäämä 03/26 FI5150682350036608', 'ylij_out'),
  T('2026-03-27', 'Saasto', 1283.81, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Ylijäämä 03/26', 'ylij_in'),
  T('2026-04-10', 'Saasto', -300, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Yrityksen perustaminen FI3550680620097574', 'yritys_out'),
  T('2026-04-10', 'Perus', 300, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Yrityksen perustaminen', 'yritys_in'),
  T('2026-04-10', 'Lipas', -2000, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Oma siirto FI3550680620097574'),
  T('2026-04-10', 'Perus', 2000, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Oma siirto'),
  T('2026-04-27', 'Saasto', -25, SIJ, 'neutral', 'SÄÄNN.SÄÄST. OP-Amerikka Indeksi A', 'ARVOPAPERI'),
  T('2026-04-27', 'Saasto', -1500, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Oma siirto FI3550680620097574'),
  T('2026-04-27', 'Perus', 1500, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Oma siirto'),
  T('2026-04-27', 'Perus', -50, MP, 'neutral', 'Kaarlo Henrikki Kellberg', 'TILISIIRTO', 'Saajan osoite: Vilnius', 'rv_out'),
  T('2026-04-27', 'Revolut', 50, MP, 'neutral', 'Avoimen pankkitoiminnan lisämaksu', 'Rahanlisäys', 'Revolut', 'rv_in'),
  T('2026-04-30', 'Saasto', -2000, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Oma siirto FI3550680620097574'),
  T('2026-04-30', 'Perus', 2000, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Oma siirto'),
  T('2026-05-15', 'Saasto', -570, SIJ, 'neutral', 'OP-Amerikka Indeksi A', 'ARVOPAPERI'),
  T('2026-05-20', 'Saasto', -270, SIJ, 'neutral', 'OP-Maailma Indeksi A', 'ARVOPAPERI'),
  T('2026-05-27', 'Saasto', -1185, MP, 'neutral', 'Kellberg Digital Oy', 'TILISIIRTO', 'Viesti: VSOP FI0979977992729066'),
  T('2026-05-27', 'Saasto', -25, SIJ, 'neutral', 'SÄÄNN.SÄÄST. OP-Amerikka Indeksi A', 'ARVOPAPERI'),
  T('2026-05-28', 'Saasto', -3500, SIJ, 'neutral', 'NORDNET BANK AB SUOMEN SIVULIIKE', 'TILISIIRTO', 'FI6757895420047693'),
  T('2026-05-28', 'Saasto', -2000, SIJ, 'neutral', 'Kaarlo Henrikki Kellberg', 'TILISIIRTO', 'Viesti: saxoinst01089647'),
  T('2026-05-28', 'Saasto', -2000, SIJ, 'neutral', 'Kaarlo Henrikki Kellberg', 'TILISIIRTO', 'Viesti: saxoinst01089930'),
  T('2026-05-28', 'Saasto', 1000, SIJ, 'neutral', 'Nordnet Bank AB Suomen sivuliike', 'TILISIIRTO', 'Viesti: 73088437'),
  T('2026-06-29', 'Saasto', -25, SIJ, 'neutral', 'SÄÄNN.SÄÄST. OP-Amerikka Indeksi A', 'ARVOPAPERI'),
  T('2026-07-02', 'Saasto', -75.99, 'Vakuutukset', 'needs', 'Pohjola Vakuutus Oy', 'MAKSUPALVELU', 'FI7150000120001820'),
  T('2026-07-02', 'Saasto', 75.99, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Oma siirto', 'vak_in'),
  T('2026-07-02', 'Vuokra', -75.99, 'Vuokra — oma pääoma', 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Oma siirto FI5150682350036608', 'vak_out'),
  T('2026-07-02', 'Saasto', 3325, MP, 'neutral', 'HENRIKKI KELLBERG', 'TILISIIRTO', 'SEPA-MAKSU 20260702390000778007 Viesti: Rahasto', 'rahasto'),
  T('2026-07-06', 'Saasto', -2000, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Finnair FI3550680620097574', 'finnair_out'),
  T('2026-07-06', 'Perus', 2000, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Finnair', 'finnair_in'),
  T('2026-07-06', 'Perus', -2000, MP, 'neutral', 'Aktia Bank Abp', 'TILISIIRTO', 'FI6240553320003403', 'aktia'),
  T('2026-07-06', 'Lipas', -1500, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Lomaraha FI3550680620097574'),
  T('2026-07-06', 'Perus', 1500, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Lomaraha'),
  T('2026-07-27', 'Saasto', -25, SIJ, 'neutral', 'SÄÄNN.SÄÄST. OP-Amerikka Indeksi A', 'ARVOPAPERI'),
  T('2026-07-27', 'Saasto', -225, SIJ, 'neutral', 'OP-Eurooppa A', 'ARVOPAPERI'),
  T('2026-08-14', 'Saasto', -265.24, 'Vakuutukset', 'needs', 'Pohjola Vakuutus Oy', 'MAKSUPALVELU'),
  T('2026-10-02', 'Saasto', -1500, SIJ, 'neutral', 'NORDNET BANK AB SUOMEN SIVULIIKE', 'TILISIIRTO', 'FI6757895420047693'),
  T('2026-10-20', 'Saasto', -1582.27, MP, 'neutral', 'OP Yrityspankki Oyj', 'MAKSUPALVELU', 'Keittiölainan loppumaksu säästöistä'),
  T('2026-10-20', 'Saasto', -100, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: Oma siirto FI3550680620097574'),
  T('2026-10-20', 'Perus', 100, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', 'Viesti: Oma siirto'),
  T('2026-10-30', 'Saasto', 269.06, MP, 'neutral', 'RUUSKANEN HENRI TAI KELLBERG HENRIKKI', 'PANO', 'Viesti: Op yrityspankki liikamaksun palautus', 'refund'),
  T('2026-10-30', 'Saasto', -50, SIJ, 'neutral', 'OP-Eurooppa A', 'ARVOPAPERI'),
  T('2026-11-02', 'Saasto', -269.06, MP, 'neutral', 'OP Vähittäisasiakkaat Oyj', 'TILISIIRTO', 'FI1050000120337471'),
  T('2026-11-09', 'Saasto', -102.14, 'Suoratoisto & liittymät', 'needs', 'Zoner oy', 'TILISIIRTO'),
  T('2026-11-12', 'Saasto', 616.75, SIJ, 'neutral', 'Kaarlo Henrikki Kellberg', 'TILISIIRTO', 'SEPA PIKASIIRTO', 'saxo_back'),
  T('2026-11-16', 'Saasto', -650, SIJ, 'neutral', 'NORDNET BANK AB SUOMEN SIVULIIKE', 'TILISIIRTO', 'FI6757895420047693'),
  T('2026-11-21', 'Saasto', -122, 'Liikkuminen — arki', 'needs', 'Paytrail Oyj VR Matkalla pankkimaksu', 'TILISIIRTO'),
  T('2026-11-23', 'Saasto', -68.23, 'Kulttuuri ja viihde', 'wants', 'Paytrail Oyj Epassi', 'TILISIIRTO'),
  T('2026-12-10', 'Saasto', 43597.29, 'Luotot — lyhennys', 'needs', 'FI65 5600 0580 9057 61', 'LUOTON NOSTO', 'Viesti: Nosto 43 597,29 euroa', 'loan_in'),
  T('2026-12-10', 'Saasto', -43597.29, 'Luotot — lyhennys', 'needs', 'AS OY HAVINKARTANO', 'TILISIIRTO', 'Viesti: Lainaosuus C66 K', 'loan_out'),
  T('2026-12-11', 'Revolut', -100, MP, 'neutral', 'Taskuun EUR Arki kohteesta EUR', 'Muut', 'Revolut'),
  T('2026-12-11', 'Revolut', 100, MP, 'neutral', 'Taskuun EUR Arki kohteesta EUR', 'Muut', 'Revolut · Arki'),
  T('2026-06-01', 'OPCredit', -50, 'Ostokset', 'wants', 'KELLBERG HENRIKKI', '', 'Gant', 'card'),
];

const flows = classifyFlows(TX, ACCOUNTS);
const f = id => flows.get(id)?.flow;
const rowsFor = txs => {
  const g = new Map();
  for (const t of txs) {
    const fl = flows.get(t.id).flow, m = t.date.slice(0, 7), k = fl + m;
    const r = g.get(k) || { flow: fl, month: m, amount: 0 };
    r.amount += t.amount; g.set(k, r);
  }
  return [...g.values()];
};
const s = summarizeFlows(rowsFor(TX));

// Referenssiluvut (BACKLOG IT5-A86)
eq('uusi raha → sijoitukset', s.newMoneyInvest, 5985.36);
eq('palkasta säästötilille', s.salaryToSavings, 1283.81);
eq('säästöistä kulutukseen', s.savingsToSpend, 9306.72);
eq('uusi raha yhteensä (max 0)', s.newMoney, 5985.36);
eq('säästöistä sijoituksiin', s.savingsToInvest, 9423.25);
eq('vuokratililtä sijoituksiin', s.rentalToInvest, 800);
eq('vanhoista säästöistä salkkuun', s.oldSavingsToInvest, 9423.25);
eq('uutta rahaa salkkuun', s.newMoneyToPortfolio, 5985.36);
// kuukaudet (mockup B: Loka uusi raha 1 165, heinä säästöistä −3 075)
const mo = m => s.months.find(x => x.month === m) || {};
eq('loka uusi raha', mo('2026-10').newMoneyInvest, 1164.77);
eq('heinä säästöistä', mo('2026-07').savingsToInvest, -3075);
eq('touko säästöistä', mo('2026-05').savingsToInvest, 7365);

// Yksittäiset säännöt
eq('lomaraha Perus → Lipas ei ole uutta rahaa', f('lomaraha_out'), 'internal');
eq('lomaraha Lipas-puoli', f('lomaraha_in'), 'internal');
eq('ylijäämä Saasto-puoli', f('ylij_in'), 'salary_to_savings');
eq('ylijäämä Perus-puoli', f('ylij_out'), 'internal');
eq('Saasto → Perus on kulutukseen', f('yritys_out'), 'savings_to_spend');
eq('omistusjärjestely vuokratililtä on sisäinen', f('own_arr_in'), 'internal');
eq('rahastomyynti takaisin säästötilille', f('rahasto'), 'invest_to_savings');
eq('Saxo-palautus', f('saxo_back'), 'invest_to_savings');
eq('palautus netottaa kulutusta', f('refund'), 'savings_to_spend');
eq('vuokratilin vakuutuskorvaus säästötilille', f('vak_in'), 'internal');
eq('luoton nosto + maksu samana päivänä', f('loan_in') + '/' + f('loan_out'), 'internal/internal');
eq('Perus → Revolut', f('rv_out') + '/' + f('rv_in'), 'internal/internal');
eq('Aktian lasku Perukselta ei ole pari', f('aktia'), 'other');
eq('luottokortti ei osallistu', f('card'), 'other');
eq('pari palauttaa vastapuolen', flows.get('ylij_in').pair, 'ylij_out');

// max(0, …) -sääntö (hyväksymiskriteeri)
{
  const a = [
    T('2027-01-27', 'Perus', -1000, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: säästöön FI5150682350036608', 'a1'),
    T('2027-01-27', 'Saasto', 1000, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', '', 'a2'),
    T('2027-02-10', 'Saasto', -1000, MP, 'neutral', 'Aktia Bank Abp', 'TILISIIRTO', 'Finnair Visa', 'a3'),
  ];
  const fa = classifyFlows(a, ACCOUNTS);
  const sa = summarizeFlows(a.map(t => ({ flow: fa.get(t.id).flow, month: t.date.slice(0, 7), amount: t.amount })));
  eq('palkasta säästöön 1 000 ja sieltä Finnairiin 1 000 → 0', sa.newMoney, 0);
  const b = [
    T('2027-01-27', 'Perus', -1000, MP, 'neutral', 'KELLBERG HENRIKKI', 'TILISIIRTO', 'Viesti: säästöön FI5150682350036608', 'b1'),
    T('2027-01-27', 'Saasto', 1000, MP, 'neutral', 'KELLBERG HENRIKKI', 'PANO', '', 'b2'),
    T('2027-02-10', 'Saasto', -1000, SIJ, 'neutral', 'NORDNET BANK AB', 'TILISIIRTO', 'FI6757895420047693', 'b3'),
  ];
  const fb = classifyFlows(b, ACCOUNTS);
  const sb = summarizeFlows(b.map(t => ({ flow: fb.get(t.id).flow, month: t.date.slice(0, 7), amount: t.amount })));
  eq('palkasta säästöön 1 000 ja sieltä Nordnetiin 1 000 → uusi raha 1 000 (ei 2 000)', sb.newMoney, 1000);
  eq('… säästötililtä sijoituksiin yhteensä', sb.savingsToInvest, 1000);
  eq('… salkkuun uutena rahana', sb.newMoneyToPortfolio, 1000);
  eq('… vanhoista säästöistä 0', sb.oldSavingsToInvest, 0);
}

console.log(`${fail ? '✗' : '✓'} test-flow: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
