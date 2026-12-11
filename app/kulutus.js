// Oma-talous — yhteinen kulutuslaskenta (v1.35.0).
//
// YKSI totuus taskuille ja kategorioille. Käyttäjät:
//   app/index.html      <script src="kulutus.js"> → globalThis.Kulutus
//   mail/src/report.js  import "../../app/kulutus.js" (sivuvaikutus) → globalThis.Kulutus
//   scripts/kulutus.mjs CLI / Claude-skill ajaa raportin samalla koodilla
//
// Puhtaita funktioita: ei I/O:ta, ei DOMia, ei riippuvuuksia. Päivät ISO yyyy-mm-dd.
// Muuta laskentaa vain täällä — muuten appi, sähköpostiraportti ja skill erkanevat.
(function (root) {
  'use strict';

  const SPEND_TYPES = ['needs', 'wants', 'financing'];
  const parseJson = (v, fb) => { try { return v ? JSON.parse(v) : fb; } catch (e) { return fb; } };
  const stripIcon = (c) => String(c || '').replace(/^[^\p{L}\d—]+/u, '').trim();
  const sum = (list, f) => list.reduce((s, x) => s + (+(f ? f(x) : x) || 0), 0);
  const D = (s) => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((D(b) - D(a)) / 86400000);
  function countWeekday(from, to, wd) {           // [from, to)
    let n = 0;
    for (let d = from; d < to; d = addDays(d, 1)) if (D(d).getUTCDay() === wd) n++;
    return n;
  }

  // Split-rivin osat. splits voi olla JSON-merkkijono (D1) tai taulukko (frontend).
  // Osat saavat rivin etumerkin (plusrivin splitti netottaa oikein, v1.21.0).
  function expandTx(t) {
    const sp = typeof t.splits === 'string' ? parseJson(t.splits, null) : t.splits;
    if (Array.isArray(sp) && sp.length) {
      const sign = t.amount < 0 ? -1 : 1;
      return sp.map((s) => Object.assign({}, t, { cat: s.cat, type: s.type, amount: sign * Math.abs(+s.amount || 0), splitLabel: s.label }));
    }
    return [t];
  }

  // Revolutin tasku viesti-kentästä: "Revolut · Ulkona" → "Ulkona"; päätili → null.
  function pocketName(t, spendAccount) {
    if (spendAccount && t.account !== spendAccount) return null;
    const v = t.viesti || '', i = v.indexOf(' · ');
    return i > 0 ? v.slice(i + 3) : null;
  }

  // settings.pockets[nimi].cats → { kategoria: tasku }
  function catPocketMap(cfg) {
    const m = {};
    Object.keys(cfg || {}).forEach((name) => {
      const c = cfg[name] || {};
      if (c.cadence === 'reserve') return;
      (Array.isArray(c.cats) ? c.cats : []).forEach((cat) => { m[stripIcon(cat)] = name; });
    });
    return m;
  }

  // Kenen taskun kulutusta rivi on? Jokainen rivi kuuluu korkeintaan yhdelle taskulle:
  //  1) maksettu taskusta → se tasku ("tasku")
  //  2) maksettu muualta (luottokortti, Perus, Revolutin päätili), kategoria jonkin
  //     taskun listalla → se tasku ("ohi")
  //  3) muuten ei taskua (laskut, matkat, kategorioimattomat)
  function attribute(t, spendAccount, map) {
    const own = pocketName(t, spendAccount);
    if (own) return { pocket: own, via: 'tasku' };
    const p = map[stripIcon(t.cat)];
    return p ? { pocket: p, via: 'ohi' } : null;
  }

  // Taskujen jakso: saldo koko historiasta, käyttö jaksosta, ohi = samat kategoriat
  // muualta maksettuna. Todellinen = käyttö + ohi.
  //  cfg          settings.pockets
  //  spendAccount kulutustilin avain (Revolut)
  //  rows         kulutustilin KAIKKI rivit (saldo)
  //  periodRows   KAIKKIEN tilien rivit jaksolta start..through (ei vuokratiliä)
  //  start, through, endPay  jakson alku, tiliotteen päivä, seuraava palkkapäivä
  function pocketSummary(o) {
    const cfg = o.cfg || {}, key = o.spendAccount;
    const map = catPocketMap(cfg);
    const elapsed = Math.max(days(o.start, o.through) + 1, 1);
    const daysLeft = Math.max(days(o.through, o.endPay) - 1, 0);
    const names = new Set(Object.keys(cfg));
    o.rows.forEach((t) => { const n = pocketName(t, key); if (n) names.add(n); });
    const eff = o.periodRows.filter((t) => t.date >= o.start && t.date <= o.through)
      .flatMap(expandTx).filter((t) => SPEND_TYPES.includes(t.type));
    const tagged = eff.map((t) => ({ t, a: attribute(t, key, map) })).filter((x) => x.a);

    const list = [...names].map((name) => {
      const c = cfg[name] || {};
      const balance = sum(o.rows.filter((t) => pocketName(t, key) === name), (t) => t.amount);
      const mine = tagged.filter((x) => x.a.pocket === name);
      const spent = -sum(mine.filter((x) => x.a.via === 'tasku'), (x) => x.t.amount);
      const offRows = mine.filter((x) => x.a.via === 'ohi').map((x) => x.t);
      const off = -sum(offRows, (t) => t.amount);
      const role = c.cadence === 'reserve' ? 'reserve' : 'spend';
      const cadence = c.cadence || 'period', weekday = c.weekday != null ? c.weekday : 5, fill = +c.fill || 0;
      const week = cadence === 'week';
      const fillsLeft = week ? countWeekday(addDays(o.through, 1), o.endPay, weekday) : 0;
      const budget = fill * (week ? countWeekday(o.start, o.endPay, weekday) : cadence === 'period' ? 1 : 0);
      const upcoming = fill * fillsLeft;
      const pace = role === 'spend' ? Math.max(spent, 0) / elapsed : 0;
      const forecast = balance + upcoming - pace * daysLeft;
      const runOut = role === 'spend' && pace > 0 && forecast < 0
        ? addDays(o.through, Math.max(Math.round((balance + upcoming) / pace), 0)) : null;
      const real = spent + off;
      // Ylijäämä Riennoihin = taskun saldo, josta on vähennetty samaan tarkoitukseen
      // taskun ohi maksettu (muuten ohi maksettu lasketaan säästetyksi).
      const surplus = role === 'spend' ? Math.max(Math.round((balance - off) * 100) / 100, 0) : 0;
      return {
        name, role, cadence, weekday, fill, cats: Array.isArray(c.cats) ? c.cats : [],
        balance, spent, off, offRows, real, budget, fillsLeft, upcoming, pace, forecast, runOut, surplus,
        usedPct: budget > 0 ? spent / budget : null, realPct: budget > 0 ? real / budget : null,
      };
    }).sort((a, b) => (a.role === b.role ? a.forecast - b.forecast : a.role === 'spend' ? -1 : 1));

    const sp = list.filter((p) => p.role === 'spend');
    return {
      list, elapsed, daysLeft,
      inPockets: sum(list, (p) => p.balance),
      reserved: sum(list, (p) => p.upcoming),
      spent: sum(sp, (p) => p.spent),
      off: sum(sp, (p) => p.off),
      budget: sum(sp, (p) => p.budget),
      surplus: sum(sp, (p) => p.surplus),
    };
  }

  // Kategoriat kaikilta tileiltä: summa, josta kulutustililtä (Revolut), ja tasku.
  function categoryTotals(rows, o) {
    const key = o && o.spendAccount, map = catPocketMap(o && o.cfg);
    const by = {};
    rows.flatMap(expandTx).filter((t) => t.type === 'needs' || t.type === 'wants').forEach((t) => {
      const c = stripIcon(t.cat) || 'Muut';
      const e = by[c] || (by[c] = { cat: c, total: 0, spend: 0, other: 0, n: 0, pocket: map[c] || null });
      e.total -= t.amount; e.n++;
      if (key && t.account === key) e.spend -= t.amount; else e.other -= t.amount;
    });
    return Object.values(by).filter((e) => Math.abs(e.total) >= 0.005).sort((a, b) => b.total - a.total);
  }

  root.Kulutus = {
    VERSION: '1.35.0', SPEND_TYPES,
    parseJson, stripIcon, expandTx, pocketName, catPocketMap, attribute,
    pocketSummary, categoryTotals, countWeekday, addDays, days,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
