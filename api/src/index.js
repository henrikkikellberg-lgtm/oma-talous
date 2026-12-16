/**
 * oma-talous Workers API
 * Endpoints: /receipts/parse, /transactions/:id/receipt, /quick/parse, /transactions, /summary, /import/csv, /rules, /settings, /trips, /trip_items, /flows
 */
import { classifyFlows, summarizeFlows, FLOWS } from './flow.js';

// ── CORS ────────────────────────────────────────────────────────────────────
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function cors(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { ...CORS, 'Content-Type': 'application/json', ...extra } });
}
function ok(data)   { return cors(JSON.stringify(data)); }
function err(msg, status = 400) { return cors(JSON.stringify({ error: msg }), status); }

// ── AUTH ─────────────────────────────────────────────────────────────────────
function auth(req, env) {
  const hdr = req.headers.get('Authorization') || '';
  return hdr === `Bearer ${env.APP_SECRET}`;
}

// ── ROUTER ───────────────────────────────────────────────────────────────────
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method;

    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (!auth(req, env)) return err('Unauthorized', 401);

    try {
      // AI endpoints
      if (method === 'POST' && path === '/receipts/parse') return handleReceiptParse(req, env);
      if (method === 'POST' && path === '/quick/parse')    return handleQuickParse(req, env);

      // Transactions
      if (path === '/transactions') {
        if (method === 'GET')  return handleTxList(req, env, url);
        if (method === 'POST') return handleTxCreate(req, env);
      }
      const rcptMatch = path.match(/^\/transactions\/(.+)\/receipt$/);
      if (rcptMatch && method === 'GET') return handleReceiptImage(env, rcptMatch[1]);
      const txMatch = path.match(/^\/transactions\/(.+)$/);
      if (txMatch) {
        if (method === 'PUT')    return handleTxUpdate(req, env, txMatch[1]);
        if (method === 'DELETE') return handleTxDelete(req, env, txMatch[1]);
      }

      // Summary
      if (method === 'GET' && path === '/summary') return handleSummary(req, env, url);

      // IT5-A86: rahan reitti (uusi raha vs. vanhat säästöt)
      if (method === 'GET' && path === '/flows/summary') return handleFlowSummary(env, url);
      if (method === 'POST' && path === '/flows/recompute') return handleFlowRecompute(req, env);

      // Accounts & balances
      if (path === '/accounts') {
        if (method === 'GET') return handleAccountsList(env);
        if (method === 'PUT') return handleAccountsPut(req, env);
      }
      if (method === 'GET' && path === '/balances') return handleBalances(env, url);

      // CSV import
      if (method === 'POST' && path === '/import/csv') return handleCSVImport(req, env);

      // Rules
      if (path === '/rules') {
        if (method === 'GET')  return handleRulesList(env);
        if (method === 'POST') return handleRulesCreate(req, env);
      }
      const ruleMatch = path.match(/^\/rules\/(\d+)$/);
      if (ruleMatch) {
        if (method === 'DELETE') return handleRuleDelete(env, parseInt(ruleMatch[1]));
      }

      // Settings
      if (path === '/settings') {
        if (method === 'GET') return handleSettingsGet(env);
        if (method === 'PUT') return handleSettingsPut(req, env);
      }

      // Loans
      if (path === '/loans') {
        if (method === 'GET')  return handleLoansList(env);
        if (method === 'POST') return handleLoansCreate(req, env);
      }
      const loanMatch = path.match(/^\/loans\/(.+)$/);
      if (loanMatch) {
        if (method === 'PUT')    return handleLoansUpdate(req, env, loanMatch[1]);
        if (method === 'DELETE') return handleLoansDelete(env, loanMatch[1]);
      }

      // Budgets
      if (path === '/budgets') {
        if (method === 'GET')  return handleBudgetsList(env);
        if (method === 'POST') return handleBudgetsUpsert(req, env);
      }
      const budgetMatch = path.match(/^\/budgets\/(.+)$/);
      if (budgetMatch) {
        const bid = decodeURIComponent(budgetMatch[1]);
        if (method === 'PUT')    return handleBudgetsUpsert(req, env, bid);
        if (method === 'DELETE') return handleBudgetsDelete(env, bid);
      }

      // Matkat (v1.21.0)
      if (path === '/trips') {
        if (method === 'GET')  return handleTripsList(env);
        if (method === 'POST') return handleTripsCreate(req, env);
      }
      const tripMatch = path.match(/^\/trips\/([^/]+)$/);
      if (tripMatch) {
        const tid = decodeURIComponent(tripMatch[1]);
        if (method === 'PUT')    return handleTripsUpdate(req, env, tid);
        if (method === 'DELETE') return handleTripsDelete(env, tid);
      }
      if (path === '/trip_items') {
        if (method === 'GET')  return handleTripItemsList(env, url);
        if (method === 'POST') return handleTripItemsCreate(req, env);
      }
      const tiMatch = path.match(/^\/trip_items\/([^/]+)$/);
      if (tiMatch) {
        const iid = decodeURIComponent(tiMatch[1]);
        if (method === 'PUT')    return handleTripItemsUpdate(req, env, iid);
        if (method === 'DELETE') return handleTripItemsDelete(env, iid);
      }

      return err('Not found', 404);
    } catch (e) {
      console.error(e);
      return err(e.message || 'Internal error', 500);
    }
  }
};

// ── AI: RECEIPT PARSE ────────────────────────────────────────────────────────
async function handleReceiptParse(req, env) {
  const { image, media_type } = await req.json();
  if (!image) return err('Missing image');

  const today = new Date().toISOString().split('T')[0];
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1024,
      system: `Olet suomalaisten kuittien ja laskujen parsija. Tunnista dokumenttityyppi ja ryhmittele kulut kategorioittain.
Palauta AINOASTAAN tämä JSON-formaatti täsmälleen:
{"merchant":"kauppiaannimi","date":"YYYY-MM-DD","total":57.50,"groups":[{"category":"ruoka","label":"Päivittäistavarat","amount":50.16},{"category":"lyhennys","label":"Luotot — lyhennys","amount":7.34}]}

TALOYHTIÖLASKU (As Oy, taloyhtiö, yhtiövastike, hoitovastike):
Tunnista nämä rivit erikseen — ÄLÄ yhdistä yhteen "Asuminen"-ryhmään:
- hoitovastike → category:"koti", label:"Asuminen"
- vesimaksu, vesi → category:"koti", label:"Asuminen" (lisää hoitovastikkeeseen TAI omana ryhmänä jos yli 20€)
- rahoitusvastike, linjasaneeraus, putkiremontti, peruskorjaus → category:"lyhennys", label:"Luotot — lyhennys"
- vastike yhteensä / hoito+rahoitus yhdistettynä → jaa arviolta: rahoitusvastike erikseen jos se näkyy laskulla

MUUT LASKUT:
- vuokra, vuokralasku → category:"koti", label:"Asuminen"
- sähkö, lämpö, energia → category:"koti", label:"Asuminen"
- vakuutus → category:"vakuutus", label:"Vakuutukset"
- puhelin, netti, liittymä → category:"viihde", label:"Viihde & media"
- laina, luotto, erä → category:"lyhennys", label:"Luotot — lyhennys"
- korko, korkokulu → category:"korko", label:"Luotot — korko"

KUITIT (kauppa, ravintola jne.):
- ruoka → category:"ruoka", label:"Päivittäistavarat"
- alkoholi → category:"alkoholi", label:"Alkoholi"
- ravintola → category:"ravintola", label:"Ravintolat"
- lounas → category:"lounas", label:"Lounas"
- liikenne, bensa, polttoaine → category:"liikenne", label:"Liikkuminen — arki"
- muut → category:"muut", label:"Muut"

Säännöt:
- Ryhmittele samankategoriset yhteen summaan (pl. taloyhtiölasku jossa eri tyypit)
- Panttipullot: lisää alkoholin hintaan jos alkoholijuomalle, muuten ruokaan
- Alennukset vähennetään oikeasta kategoriasta
- Ohita terminaali-, maksupääte- ja kuittinumerotiedot
- Palauta vain ne kategoriat joissa on kuluja
- Päivämäärä: eurooppalainen DD.MM.YYYY tai DD/MM/YYYY (päivä ensin). Esim. "08/05/2026" = 2026-05-08. Muunna aina ISO YYYY-MM-DD.
- Tänään jos ei näy: ${today}`,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: media_type || 'image/jpeg', data: image } },
          { type: 'text', text: 'Parsii kuitti. Vastaa vain JSON.' }
        ]
      }]
    })
  });

  if (!res.ok) {
    const e = await res.json().catch(()=>({}));
    return err(e.error?.message || `Claude API ${res.status}`, 502);
  }
  const data = await res.json();
  const raw = data.content?.map(b=>b.text||'').join('') || '';
  const parsed = extractJSON(raw);

  // Arkistoi kuva R2:een. Epäonnistuminen ei kaada parsintaa: palautetaan
  // receipt_key:null ja kirjaus onnistuu silti ilman kuvaa.
  let receipt_key = null;
  if (env.RECEIPTS) {
    try {
      receipt_key = await storeReceipt(env, image, media_type || 'image/jpeg', parsed);
    } catch (e) {
      console.error('R2 store failed', e);
    }
  }
  return ok({ ...parsed, receipt_key });
}

// ── RECEIPTS (R2) ────────────────────────────────────────────────────────────
// Kuva: receipts/YYYY/MM/<uuid>.<ext>, parsittu JSON rinnalla: <avain>.json.
// D1 receipts-taulu linkittää avaimen tapahtumaan (handleTxCreate).
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

function b64ToBytes(b64) {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function storeReceipt(env, image, mediaType, parsed) {
  const d = new Date();
  const ym = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const key = `receipts/${ym}/${crypto.randomUUID()}.${EXT[mediaType] || 'jpg'}`;
  await env.RECEIPTS.put(key, b64ToBytes(image), { httpMetadata: { contentType: mediaType } });
  await env.RECEIPTS.put(`${key}.json`, JSON.stringify(parsed), { httpMetadata: { contentType: 'application/json' } });
  return key;
}

async function linkReceipt(env, txId, key) {
  if (!env.RECEIPTS || typeof key !== 'string' || !key.startsWith('receipts/')) return;
  // Idempotentti: pendingSync-uudelleenlähetys tai INSERT OR REPLACE ei tuplaa linkkiä.
  const dup = await env.DB.prepare('SELECT 1 FROM receipts WHERE transaction_id=? AND r2_key=?').bind(txId, key).first();
  if (dup) return;
  const sidecar = await env.RECEIPTS.get(`${key}.json`);
  const parsedJson = sidecar ? await sidecar.text() : null;
  await env.DB.prepare('INSERT INTO receipts (transaction_id, r2_key, parsed_json) VALUES (?,?,?)')
    .bind(txId, key, parsedJson).run();
}

async function unlinkReceipts(env, txId) {
  const { results } = await env.DB.prepare('SELECT r2_key FROM receipts WHERE transaction_id=?').bind(txId).all();
  await env.DB.prepare('DELETE FROM receipts WHERE transaction_id=?').bind(txId).run();
  if (!env.RECEIPTS) return;
  for (const { r2_key } of results) {
    if (!r2_key) continue;
    // Sama kuitti voi olla jaettu usealle tapahtumalle → poista vasta kun viittauksia ei ole.
    const left = await env.DB.prepare('SELECT COUNT(*) n FROM receipts WHERE r2_key=?').bind(r2_key).first('n');
    if (!left) await env.RECEIPTS.delete([r2_key, `${r2_key}.json`]);
  }
}

async function handleReceiptImage(env, id) {
  if (!env.RECEIPTS) return err('R2 not configured', 501);
  const txId = decodeURIComponent(id);
  const row = await env.DB.prepare('SELECT r2_key FROM receipts WHERE transaction_id=? ORDER BY id DESC LIMIT 1').bind(txId).first();
  if (!row?.r2_key) return err('No receipt', 404);
  const obj = await env.RECEIPTS.get(row.r2_key);
  if (!obj) return err('Receipt image missing', 404);
  return new Response(obj.body, {
    headers: { ...CORS, 'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
  });
}

// ── AI: QUICK PARSE ──────────────────────────────────────────────────────────
async function handleQuickParse(req, env) {
  const { text } = await req.json();
  if (!text) return err('Missing text');

  const today = new Date().toISOString().split('T')[0];
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 256,
      system: `Parsii vapaamuotoinen kulumerkintä JSON-objektiksi. Palauta VAIN JSON.
{"merchant":"nimi","amount":12.50,"category":"ruoka","date":"YYYY-MM-DD"}
Kategoriat: ruoka, ravintola, liikenne, koti, vaatteet, viihde, terveys, alkoholi, muut
Tänään: ${today}`,
      messages: [{ role: 'user', content: text }]
    })
  });

  if (!res.ok) {
    const e = await res.json().catch(()=>({}));
    return err(e.error?.message || `Claude API ${res.status}`, 502);
  }
  const data = await res.json();
  const raw = data.content?.map(b=>b.text||'').join('') || '';
  return ok(extractJSON(raw));
}

// ── TRANSACTIONS ─────────────────────────────────────────────────────────────
async function handleTxList(req, env, url) {
  const month = url.searchParams.get('month');
  const type  = url.searchParams.get('type');
  let query = 'SELECT * FROM transactions WHERE 1=1';
  const params = [];
  if (month) { query += ' AND month = ?'; params.push(month); }
  if (type)  { query += ' AND type = ?';  params.push(type); }
  const account = url.searchParams.get('account');
  if (account) { query += ' AND account = ?'; params.push(account); }
  query += ' ORDER BY date DESC, created_at DESC';
  // EI oletusrajaa. Frontend laskee tilien saldot opening_balance + SUM(kaikki
  // rivit opening_daten jälkeen), joten jokainen pois jäävä vanha rivi vääristää
  // saldoa hiljaa. LIMIT 1000 katkaisi syyskuussa 2026 (1 035 riviä) 13 vanhinta
  // Perus-riviä (−805,32 €) → "Tili nyt" näytti 1 061 € kun oikea oli ~256 €.
  // Rajaus vain eksplisiittisellä ?limit=-parametrilla.
  const lim = parseInt(url.searchParams.get('limit'), 10);
  if (lim > 0) { query += ' LIMIT ?'; params.push(lim); }
  const { results } = await env.DB.prepare(query).bind(...params).all();
  return ok(results.map(r => ({ ...r, splits: safeParse(r.splits) })));
}

async function handleTxCreate(req, env) {
  const tx = await req.json();
  if (!tx.date || tx.amount === undefined || !tx.payee) return err('Missing fields');
  tx.id = tx.id || `manual_${Date.now()}_${Math.random().toString(36).substr(2,5)}`;
  tx.month = tx.date.substring(0,7);
  await env.DB.prepare(
    'INSERT OR REPLACE INTO transactions (id,date,payee,selitys,viesti,amount,cat,type,source,account,month,splits) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
  ).bind(tx.id,tx.date,tx.payee||'',tx.selitys||'',tx.viesti||'',tx.amount,tx.cat||null,tx.type||null,tx.source||'manual',tx.account||'Perus',tx.month,tx.splits?JSON.stringify(tx.splits):null).run();
  if (tx.receipt_key) {
    try { await linkReceipt(env, tx.id, tx.receipt_key); }
    catch (e) { console.error('receipt link failed', e); }
  }
  await recomputeFlowsSafe(env, [tx.date]);
  return ok({ id: tx.id });
}

async function handleTxUpdate(req, env, id) {
  const decodedId = decodeURIComponent(id);
  const updates = await req.json();
  const fields = ['cat','type','payee','amount','date','account','splits','property_id','trip_id','trip_group','share_group'].filter(f=>updates[f]!==undefined);
  // IT5-A86: flow käsin. Arvo → lukitaan (flow_manual = 1); null → takaisin sääntöihin.
  const flowGiven = updates.flow !== undefined;
  if (flowGiven && updates.flow !== null && !FLOWS.includes(updates.flow)) return err('Unknown flow');
  if (!fields.length && !flowGiven) return err('Nothing to update');
  const before = await env.DB.prepare('SELECT date FROM transactions WHERE id=?').bind(decodedId).first();
  if (!before) return err('Transaction not found', 404);
  if (fields.length) {
    const sets = fields.map(f=>`${f}=?`).join(',');
    const vals = fields.map(f => f==='splits' ? (updates[f]?JSON.stringify(updates[f]):null) : updates[f]);
    await env.DB.prepare(`UPDATE transactions SET ${sets} WHERE id=?`).bind(...vals, decodedId).run();
  }
  if (flowGiven) {
    await env.DB.prepare('UPDATE transactions SET flow = ?, flow_manual = ? WHERE id = ?')
      .bind(updates.flow, updates.flow === null ? 0 : 1, decodedId).run();
  }
  await recomputeFlowsSafe(env, [before.date, updates.date].filter(Boolean));
  return ok({ ok: true });
}

function safeParse(s) { if (!s) return null; try { return JSON.parse(s); } catch(_) { return null; } }

async function handleTxDelete(req, env, id) {
  const decodedId = decodeURIComponent(id);
  await unlinkReceipts(env, decodedId);
  const before = await env.DB.prepare('SELECT date FROM transactions WHERE id=?').bind(decodedId).first();
  await env.DB.prepare('DELETE FROM transactions WHERE id=?').bind(decodedId).run();
  if (before) await recomputeFlowsSafe(env, [before.date]);
  return ok({ ok: true });
}

// ── TRIPS (v1.21.0) ──────────────────────────────────────────────────────────
// Matka = kohdistus, ei kategoria. Ks. migrations/009_trips.sql.
async function handleTripsList(env) {
  const { results } = await env.DB.prepare('SELECT * FROM trips ORDER BY start_date DESC').all();
  return ok(results);
}
async function handleTripsCreate(req, env) {
  const t = await req.json();
  if (!t.name || !t.start_date || !t.end_date) return err('Missing fields');
  const id = t.id || `trip_${Date.now()}_${Math.random().toString(36).substr(2,5)}`;
  await env.DB.prepare('INSERT INTO trips (id,name,start_date,end_date,note) VALUES (?,?,?,?,?)')
    .bind(id, t.name, t.start_date, t.end_date, t.note||null).run();
  return ok({ id });
}
async function handleTripsUpdate(req, env, id) {
  const u = await req.json();
  const fields = ['name','start_date','end_date','note'].filter(f=>u[f]!==undefined);
  if (!fields.length) return err('Nothing to update');
  const r = await env.DB.prepare(`UPDATE trips SET ${fields.map(f=>`${f}=?`).join(',')} WHERE id=?`)
    .bind(...fields.map(f=>u[f]), id).run();
  if (r.meta?.changes === 0) return err('Trip not found', 404);
  return ok({ ok: true });
}
// Poistaa matkan, sen käteisrivit ja kohdistukset. Tapahtumat itse säilyvät.
async function handleTripsDelete(env, id) {
  await env.DB.batch([
    env.DB.prepare('UPDATE transactions SET trip_id=NULL, trip_group=NULL, share_group=NULL WHERE trip_id=?').bind(id),
    env.DB.prepare('DELETE FROM trip_items WHERE trip_id=?').bind(id),
    env.DB.prepare('DELETE FROM trips WHERE id=?').bind(id),
  ]);
  return ok({ ok: true });
}
async function handleTripItemsList(env, url) {
  const trip = url.searchParams.get('trip');
  const q = trip ? env.DB.prepare('SELECT * FROM trip_items WHERE trip_id=? ORDER BY date').bind(trip)
                 : env.DB.prepare('SELECT * FROM trip_items ORDER BY date');
  const { results } = await q.all();
  return ok(results);
}
async function handleTripItemsCreate(req, env) {
  const it = await req.json();
  if (!it.trip_id || !it.date || !it.label || it.amount === undefined) return err('Missing fields');
  const id = it.id || `ti_${Date.now()}_${Math.random().toString(36).substr(2,5)}`;
  await env.DB.prepare('INSERT INTO trip_items (id,trip_id,date,label,amount,trip_group,share_group,note) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id, it.trip_id, it.date, it.label, it.amount, it.trip_group||null, it.share_group||null, it.note||null).run();
  return ok({ id });
}
async function handleTripItemsUpdate(req, env, id) {
  const u = await req.json();
  const fields = ['date','label','amount','trip_group','share_group','note'].filter(f=>u[f]!==undefined);
  if (!fields.length) return err('Nothing to update');
  const r = await env.DB.prepare(`UPDATE trip_items SET ${fields.map(f=>`${f}=?`).join(',')} WHERE id=?`)
    .bind(...fields.map(f=>u[f]), id).run();
  if (r.meta?.changes === 0) return err('Item not found', 404);
  return ok({ ok: true });
}
async function handleTripItemsDelete(env, id) {
  await env.DB.prepare('DELETE FROM trip_items WHERE id=?').bind(id).run();
  return ok({ ok: true });
}

// ── SUMMARY ──────────────────────────────────────────────────────────────────
async function handleSummary(req, env, url) {
  const month = url.searchParams.get('month');
  if (!month) return err('month param required');
  const { results } = await env.DB.prepare('SELECT type, amount FROM transactions WHERE month=?').bind(month).all();
  const income  = results.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  // Netto kuten frontendin monthSummary: palautus (+) pienentää kulutusta ja
  // sijoitusten purku (+ savings) pienentää säästöä. Math.abs laski purun
  // säästöksi lisää — sama euro kahdesti.
  const net = type => -results.filter(t=>t.type===type).reduce((s,t)=>s+t.amount,0);
  const needs   = net('needs');
  const wants   = net('wants');
  const savings = net('savings');
  const rate    = income>0 ? Math.round(savings/income*100) : 0;
  return ok({ month, income, needs, wants, savings, rate, surplus: income-needs-wants-savings });
}

// ── ACCOUNTS & BALANCES ───────────────────────────────────────────────────────
async function handleAccountsList(env) {
  const { results } = await env.DB.prepare('SELECT * FROM accounts ORDER BY sort, key').all();
  return ok(results);
}

async function handleAccountsPut(req, env) {
  const data = await req.json();
  const list = Array.isArray(data) ? data : [data];
  for (const a of list) {
    if (!a.key) continue;
    await env.DB.prepare(
      `INSERT INTO accounts (key,label,kind,opening_balance,opening_date,credit_limit,apr,sort,monthly_target)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT(key) DO UPDATE SET
         label=excluded.label, kind=excluded.kind,
         opening_balance=excluded.opening_balance, opening_date=excluded.opening_date,
         credit_limit=excluded.credit_limit, apr=excluded.apr, sort=excluded.sort,
         monthly_target=excluded.monthly_target`
    ).bind(a.key, a.label||a.key, a.kind||'checking',
           a.opening_balance||0, a.opening_date||'2026-01-01',
           a.credit_limit??null, a.apr??null, a.sort||0,
           a.monthly_target??null).run();
    // Hold päivitetään erikseen ja vain jos kenttä on mukana: vanha välimuistissa
    // oleva frontend lähettää tilin ilman on_holdia, eikä se saa nollata holdia.
    // IT5-A86: IBAN ja rahan reitin rooli vain kun kenttä on mukana (vanha frontend ei lähetä niitä).
    if ('iban' in a) await env.DB.prepare('UPDATE accounts SET iban = ? WHERE key = ?').bind(a.iban ? String(a.iban).replace(/\s+/g, '').toUpperCase() : null, a.key).run();
    if ('flow_role' in a) {
      const role = ['salary', 'savings', 'reserve', 'rental'].includes(a.flow_role) ? a.flow_role : null;
      await env.DB.prepare('UPDATE accounts SET flow_role = ? WHERE key = ?').bind(role, a.key).run();
    }
    if ('on_hold' in a) {
      const hold = a.on_hold ? 1 : 0;
      await env.DB.prepare('UPDATE accounts SET on_hold = ?1, on_hold_since = ?2 WHERE key = ?3')
        .bind(hold, hold ? (a.on_hold_since || new Date().toISOString().slice(0,10)) : null, a.key).run();
    }
  }
  return ok({ ok: true });
}

// ── IT5-A86: RAHAN REITTI ────────────────────────────────────────────────────
// Luokittelu (api/src/flow.js) ajetaan muutettujen päivien kalenterivuosille.
// Siirtopari voi ylittää vuodenvaihteen, joten luetaan ±3 pv laajemmin mutta
// kirjoitetaan vain vuoden rivit. Käsin asetettua (flow_manual = 1) ei kosketa.
async function recomputeFlows(env, from, to) {
  const { results: accounts } = await env.DB.prepare('SELECT key, flow_role, iban FROM accounts').all();
  const pad = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
  const { results: txs } = await env.DB.prepare(
    `SELECT id,date,account,payee,selitys,viesti,amount,cat,type,flow,flow_manual,transfer_pair_id
       FROM transactions WHERE date BETWEEN ? AND ?`
  ).bind(pad(from, -3), pad(to, 3)).all();
  const res = classifyFlows(txs, accounts);
  const stmts = [];
  for (const t of txs) {
    if (t.date < from || t.date > to || t.flow_manual) continue;
    const c = res.get(t.id);
    if (!c || (c.flow === t.flow && (c.pair || null) === (t.transfer_pair_id || null))) continue;
    stmts.push(env.DB.prepare('UPDATE transactions SET flow = ?, transfer_pair_id = ? WHERE id = ?').bind(c.flow, c.pair, t.id));
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return { from, to, read: txs.length, updated: stmts.length };
}

// Kalenterivuodet, joihin muutetut päivät osuvat. Virhe ei kaada tuontia: puuttuva
// migraatio 014 tai muu vika jättää flow-kentän ennalleen ja kertoo sen vastauksessa.
async function recomputeFlowsSafe(env, dates) {
  const years = [...new Set(dates.filter(Boolean).map(d => String(d).slice(0, 4)))].sort();
  const out = [];
  try {
    for (const y of years) out.push(await recomputeFlows(env, `${y}-01-01`, `${y}-12-31`));
    return out;
  } catch (e) {
    console.error('flow recompute failed', e);
    return { error: String(e.message || e) };
  }
}

async function handleFlowRecompute(req, env) {
  const body = await req.json().catch(() => ({}));
  const year = String(body.year || new Date().getFullYear());
  if (!/^\d{4}$/.test(year)) return err('year = YYYY');
  return ok(await recomputeFlows(env, `${year}-01-01`, `${year}-12-31`));
}

// GET /flows/summary?year=2026 → vuoden uusi raha + erittely kuukausittain.
async function handleFlowSummary(env, url) {
  const year = url.searchParams.get('year') || String(new Date().getFullYear());
  if (!/^\d{4}$/.test(year)) return err('year = YYYY');
  const { results } = await env.DB.prepare(
    `SELECT flow, substr(date,1,7) AS month, SUM(amount) AS amount FROM transactions
      WHERE date BETWEEN ? AND ? AND flow IS NOT NULL AND flow NOT IN ('other','internal')
      GROUP BY flow, month`
  ).bind(`${year}-01-01`, `${year}-12-31`).all();
  return ok({ year: +year, ...summarizeFlows(results) });
}

// Saldo = opening_balance + Σ(tilin tapahtumat joiden date > opening_date)
async function handleBalances(env, url) {
  const asOf = url.searchParams.get('asOf') || new Date().toISOString().split('T')[0];
  const { results: accts } = await env.DB.prepare('SELECT * FROM accounts ORDER BY sort, key').all();
  const { results: txs }   = await env.DB.prepare('SELECT account, amount, date FROM transactions').all();
  const CAT_DEST = { 'Säästötili':'Saasto', 'Säästölipas':'Lipas' };
  const accounts = accts.map(a => {
    const delta = txs
      .filter(t => t.account === a.key && t.date > a.opening_date && t.date <= asOf)
      .reduce((s,t)=>s+t.amount, 0);
    // CAT_DEST on arvio niille tileille joilta EI ole tiliotetta: käyttötilin
    // "Säästölipas"-kategorian siirto oletetaan saapuneeksi lippaaseen. Kun
    // lippaan oma tiliote on tuotu, arvio laskisi saman siirron toiseen kertaan.
    const omaData = txs.some(t => t.account === a.key && t.date > a.opening_date && t.date <= asOf);
    const incoming = omaData ? 0 : txs
      .filter(t => CAT_DEST[t.cat] === a.key && t.account !== a.key && t.amount < 0 && t.date > a.opening_date && t.date <= asOf)
      .reduce((s,t)=>s+Math.abs(t.amount), 0);
    const balance = a.opening_balance + delta + incoming;
    const r = { key:a.key, label:a.label, kind:a.kind, balance,
                opening_balance:a.opening_balance, opening_date:a.opening_date,
                on_hold: a.on_hold ? 1 : 0, on_hold_since: a.on_hold_since ?? null };
    if (a.kind === 'credit') {
      r.credit_limit = a.credit_limit;
      r.apr = a.apr;
      r.monthly_target = a.monthly_target ?? null;
      r.available = (a.credit_limit || 0) + balance;             // balance on negatiivinen
      r.utilization = a.credit_limit ? Math.min(Math.abs(balance)/a.credit_limit, 1) : 0;
      r.est_monthly_interest = a.apr ? Math.abs(balance) * (a.apr/100) / 12 : null;
    }
    return r;
  });
  const assets = accounts.filter(a=>a.kind!=='credit').reduce((s,a)=>s+a.balance,0);
  const debt   = accounts.filter(a=>a.kind==='credit').reduce((s,a)=>s+a.balance,0); // negatiivinen
  return ok({ asOf, accounts, assets, debt, netWorth: assets + debt });
}

// ── CSV IMPORT ────────────────────────────────────────────────────────────────
async function handleCSVImport(req, env) {
  const { csv, filename, account, through } = await req.json();
  if (!csv) return err('Missing csv');
  // Tili tulee kutsujalta. Ilman tätä kaikki OP-muotoiset tiliotteet menivät
  // 'Perus'-tilille kovakoodattuna — säästötilin tuonti olisi romuttanut
  // käyttötilin saldon (esim. yksi +26 118,75 € PANO).
  const rows = parseCSV(csv, filename || '', account || null);
  const { results: existing } = await env.DB.prepare('SELECT id,date,amount,payee,source,account FROM transactions').all();
  const ids = new Set(existing.map(r=>r.id));
  const byId = new Map(existing.map(r=>[r.id, r]));
  const { results: rulesRows } = await env.DB.prepare('SELECT kw,cat,type,splits FROM rules ORDER BY priority DESC').all();
  let added = 0;
  let skippedDuplicates = 0;
  const addedDates = [];
  const claimed = new Set();   // käsin syötetyt rivit jotka jo kuittasivat yhden CSV-rivin
  // Revolutin kaksi vientimuotoa päivää saman ostoksen eri tavoin: "Aloituspäivä"-
  // muoto ostopäivällä, konsolidoitu ote valmistumispäivällä — ero jopa 4 pv
  // (Alexander Sauna 15.10. / 19.10.). Rivi-id sisältää päivän, joten id-vertailu
  // ei tunnista samaa ostosta (v1.25.0). Kaksi vaihetta:
  //  1. tarkat osumat (päivä + summa) varataan ensin, jotta väljä haku ei vie
  //     toisen, oikeasti eri päivän siirron paria (Ulkona −58 € 30.10. ja 31.10.);
  //  2. loput aikajärjestyksessä: aikaisin vapaa rivi ±6 pv, sama summa ja sama
  //     maksunsaaja tai sen alku ("Avecra Oy" / "Avecra Oy/ravintolavaunu").
  //     Aikajärjestys pitää toistuvat ostot oikeissa pareissa (FLEX −17 €
  //     14./17.10. ↔ 16./19.10.); lähin-ensin pariutti ne ristiin.
  // Käsin syötetyt ja kuittirivit jäävät findExistingDuplicaten ±3 pv -haulle.
  {
    const rv = rows.filter(r => r.account === 'Revolut');
    const pool = existing.filter(e => e.account === 'Revolut' && e.source !== 'manual' && e.source !== 'receipt')
      .sort((x, y) => x.date.localeCompare(y.date));
    for (const row of rv) {
      const e = pool.find(x => !claimed.has(x.id) && x.date === row.date && Math.abs(x.amount - row.amount) <= 0.005);
      if (e) { claimed.add(e.id); row._exact = e.id; }
    }
    const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const DAYR = 86400000;
    for (const row of rv.filter(r => !r._exact).sort((x, y) => x.date.localeCompare(y.date))) {
      const a = norm(row.payee), t = Date.parse(row.date);
      const e = pool.find(x => {
        if (claimed.has(x.id) || Math.abs(x.amount - row.amount) > 0.005) return false;
        if (Math.abs(Date.parse(x.date) - t) > 6 * DAYR) return false;
        const b = norm(x.payee);
        return a && b && (a.startsWith(b) || b.startsWith(a));
      });
      if (e) { claimed.add(e.id); row._exact = e.id; }
    }
  }
  for (const row of rows) {
    if (row._exact) { skippedDuplicates++; continue; }
    // OP käyttää toistuvan tilisiirron JOKAISELLA kerralla samaa
    // arkistointitunnusta (esim. "Asuntosäästö" 100 €/kk: 20200825/593619/2B3784
    // toistui 7 kk). Pelkkä id-vertailu ohitti 6 riviä duplikaattina → vuokratilin
    // 2020–21 saldo 600 € pielessä. Sama id + eri päivä/summa = eri tapahtuma:
    // annetaan sille päiväkohtainen id.
    if (ids.has(row.id)) {
      const e = byId.get(row.id);
      if (e && e.date === row.date && Math.abs(e.amount - row.amount) < 0.005) continue;
      row.id = `${row.id}_${row.date}`;
      if (ids.has(row.id)) continue;
    }
    ids.add(row.id); byId.set(row.id, {id:row.id, date:row.date, amount:row.amount});
    if (findExistingDuplicate(row, existing, claimed)) { skippedDuplicates++; continue; }
    const cat = categorize(row, rulesRows);
    row.month = row.date.substring(0,7);
    const propertyId = RENTAL_ACCTS.includes(row.account) ? rentalProperty(row) : null;
    await env.DB.prepare(
      'INSERT INTO transactions (id,date,payee,selitys,viesti,amount,cat,type,source,account,month,splits,property_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)'
    ).bind(row.id,row.date,row.payee,row.selitys,row.viesti,row.amount,cat.cat,cat.type,row.source,row.account||'Perus',row.month,cat.splits?JSON.stringify(cat.splits):null,propertyId).run();
    added++;
    addedDates.push(row.date);
  }
  await stampImport(env, rows, account, through);
  const flows = added ? await recomputeFlowsSafe(env, addedDates) : null;
  return ok({ added, total: rows.length, skippedDuplicates, flows });
}

// Merkitsee tuontihetken tilikohtaisesti. Ajetaan AINA, myös kun added === 0:
// tyhjä tiliote on validi tulos ("ei tapahtumia") eikä sama asia kuin tuomatta
// jäänyt tiliote, ja vain tämä leima erottaa ne toisistaan.
// statementThrough (v1.28.1) = tiliotteen loppupäivä (OP PDF:n loppusaldorivi).
// Ilman sitä tilin tuoreus = viimeisin tapahtumapäivä, jolloin hiljainen
// säästötili näytti vanhentuneelta vaikka ote oli juuri tuotu.
async function stampImport(env, rows, accountParam, statementThrough = null) {
  const now = new Date().toISOString();
  const through = {};
  for (const r of rows) {
    const k = r.account || accountParam || 'Perus';
    if (!through[k] || r.date > through[k]) through[k] = r.date;
  }
  if (accountParam && !(accountParam in through)) through[accountParam] = null;
  const today = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Helsinki' }).slice(0, 10);
  if (accountParam && /^\d{4}-\d{2}-\d{2}$/.test(statementThrough || '')) {
    const st = statementThrough > today ? today : statementThrough;
    if (!through[accountParam] || st > through[accountParam]) through[accountParam] = st;
  }
  for (const [key, maxDate] of Object.entries(through)) {
    await env.DB.prepare(
      `UPDATE accounts
          SET last_import_at = ?1,
              last_import_through = CASE
                WHEN ?2 IS NULL THEN last_import_through
                WHEN last_import_through IS NULL OR ?2 > last_import_through THEN ?2
                ELSE last_import_through END
        WHERE key = ?3`
    ).bind(now, maxDate, key).run();
  }
}

// Tunnistaa sen, että samasta reaalimaailman tapahtumasta on jo rivi tietokannassa
// eri lähteestä (esim. käsin syötetty tai kuitilta skannattu) ennen CSV-tuontia.
// Id-vertailu ei riitä, koska manuaalisten tapahtumien id ei koskaan täsmää pankin
// CSV:n id-muotoon. Saajan nimeä EI vaadita täsmäämään: pankin tilitysmerkintä
// ("VFI*NOLIVA OY HELSINKI") voi olla täysin eri kuin kuitin brändinimi ("US Unisex").
// Pelkkä sama päivä + sama summa riittää, kunhan päivä on korjattu oikeaksi
// ostopäiväksi (ks. extractOstopvm) — kahden eri ostoksen osuminen samaan
// päivään ja täsmälleen samaan summaan on käytännössä harvinaista.
function findExistingDuplicate(row, existing, claimed = new Set()) {
  // Vertailu VAIN saman tilin sisällä. Sama päivä ja summa eri tileillä on
  // normaali sisäinen siirto, ei duplikaatti — ja siirron molemmat puolet
  // tarvitaan jotta kummankin tilin saldo täsmää pankkiin.
  for (const e of existing) {
    if ((e.account || 'Perus') !== (row.account || 'Perus')) continue;
    if (e.date !== row.date) continue;
    if (Math.abs(e.amount - row.amount) > 0.005) continue;
    if (row.account === 'Revolut' && claimed.has(e.id)) continue;   // varattu tarkalle parille
    return true;
  }
  // Käsin syötetyn rivin päivä ei aina osu pankin ostopäivään: tilaus veloitetaan
  // eri päivänä kuin se kirjattiin (Spotify 20.6. pankissa / 22.6. käsin) tai
  // ostos kirjataan seuraavana päivänä (McDonald's 26.8. / 27.8.). Tarkka
  // päivävertailu päästi molemmat läpi → Perus-saldo 30,39 € pankkia pienempi.
  // Siksi manual/receipt-riville ±3 pv ikkuna, lähin päivä ensin. Kukin käsin
  // syötetty rivi voi kuitata vain YHDEN CSV-rivin, jotta kaksi samanhintaista
  // ostosta peräkkäisinä päivinä ei sulaudu yhdeksi.
  const DAY = 86400000, rowT = Date.parse(row.date);
  const near = existing
    .filter(e => (e.account || 'Perus') === (row.account || 'Perus')
      && (e.source === 'manual' || e.source === 'receipt') && !claimed.has(e.id)
      && Math.abs(e.amount - row.amount) <= 0.005
      && Math.abs(Date.parse(e.date) - rowT) <= 3 * DAY)
    .sort((a, b) => Math.abs(Date.parse(a.date) - rowT) - Math.abs(Date.parse(b.date) - rowT));
  if (near.length) { claimed.add(near[0].id); return true; }
  // Kuitin skannaus voi pilkkoa yhden ostoksen useaan kategoriariviin (esim.
  // päivittäistavarat + alkoholi erikseen alkoholiseurannan vuoksi), kun pankin
  // kortti veloittaa koko ostoksen yhtenä rivinä. Etsitään löytyykö samalta
  // päivältä käsin syötettyjen/kuitilta skannattujen rivien osajoukko, joka
  // summautuu täsmälleen tämän CSV-rivin summaan — jos löytyy, kuitin pilkonta
  // on kanoninen totuus ja CSV-rivi on sen duplikaatti.
  const sameDay = existing.filter(e => (e.account || 'Perus') === (row.account || 'Perus')
    && e.date === row.date && (e.source === 'manual' || e.source === 'receipt'));
  if (sameDay.length >= 2 && sameDay.length <= 12 && subsetSumsTo(sameDay.map(e => e.amount), row.amount)) return true;
  return false;
}

function subsetSumsTo(amounts, target) {
  const n = amounts.length;
  for (let mask = 1; mask < (1 << n); mask++) {
    let sum = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) sum += amounts[i];
    if (Math.abs(sum - target) <= 0.005) return true;
  }
  return false;
}

// Korttiostoissa Kirjauspäivä on pankin veloituspäivä (voi olla 1-3 pv ostopäivää
// myöhempi), mutta Viesti-kentässä on todellinen ostopäivä OSTOPVM-tunnisteena,
// muodossa YYMMDD (esim. "OSTOPVM 260613MF" = 2026-06-13).
function extractOstopvm(viesti) {
  if (!viesti) return null;
  const m = viesti.match(/OSTOPVM\s*(\d{2})(\d{2})(\d{2})/);
  if (!m) return null;
  const [, yy, mm, dd] = m;
  const century = parseInt(yy, 10) <= 79 ? '20' : '19';
  return `${century}${yy}-${mm}-${dd}`;
}

// ── RULES ─────────────────────────────────────────────────────────────────────
async function handleRulesList(env) {
  const { results } = await env.DB.prepare('SELECT * FROM rules ORDER BY priority DESC, id ASC').all();
  return ok(results.map(r => ({ ...r, splits: safeParse(r.splits) })));
}

// Upsert kw:n perusteella: jos sama avainsana on jo säännöissä, päivitetään se
// (mm. jako-säännöt syntyvät tästä kun käyttäjä muokkaa olemassa olevaa splittiä).
async function handleRulesCreate(req, env) {
  const { kw, cat, type, priority=0, splits } = await req.json();
  if (!kw||!cat||!type) return err('Missing fields');
  const splitsJson = splits ? JSON.stringify(splits) : null;
  const existing = await env.DB.prepare('SELECT id FROM rules WHERE kw=?').bind(kw).first();
  if (existing) {
    await env.DB.prepare('UPDATE rules SET cat=?,type=?,priority=?,splits=? WHERE id=?')
      .bind(cat,type,priority,splitsJson,existing.id).run();
    return ok({ id: existing.id, updated: true });
  }
  const { meta } = await env.DB.prepare('INSERT INTO rules (kw,cat,type,priority,splits) VALUES (?,?,?,?,?)').bind(kw,cat,type,priority,splitsJson).run();
  return ok({ id: meta.last_row_id });
}

async function handleRuleDelete(env, id) {
  await env.DB.prepare('DELETE FROM rules WHERE id=?').bind(id).run();
  return ok({ ok: true });
}

// ── SETTINGS ──────────────────────────────────────────────────────────────────
async function handleSettingsGet(env) {
  const { results } = await env.DB.prepare('SELECT key,value FROM settings').all();
  return ok(Object.fromEntries(results.map(r=>[r.key,r.value])));
}

async function handleSettingsPut(req, env) {
  const data = await req.json();
  for (const [k,v] of Object.entries(data)) {
    await env.DB.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').bind(k,String(v)).run();
  }
  return ok({ ok: true });
}

// ── LOANS ─────────────────────────────────────────────────────────────────────
async function handleLoansList(env) {
  const { results } = await env.DB.prepare('SELECT * FROM loans ORDER BY created_at ASC').all();
  return ok(results.map(r => ({ ...r, included_in_tx: !!r.included_in_tx })));
}

async function handleLoansCreate(req, env) {
  const loan = await req.json();
  if (!loan.name) return err('Missing name');
  loan.id = loan.id || `loan_${Date.now()}_${Math.random().toString(36).substr(2,5)}`;
  await env.DB.prepare(
    `INSERT INTO loans (id,name,balance,monthly_payment,end_month,apr,included_in_tx,lender,note)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).bind(
    loan.id, loan.name, loan.balance||0, loan.monthly_payment||0,
    loan.end_month||null, loan.apr||null,
    loan.included_in_tx ? 1 : 0, loan.lender||null, loan.note||null
  ).run();
  return ok({ id: loan.id });
}

async function handleLoansUpdate(req, env, id) {
  const loan = await req.json();
  const fields = ['name','balance','monthly_payment','end_month','apr','included_in_tx','lender','note'].filter(f=>loan[f]!==undefined);
  if (!fields.length) return err('Nothing to update');
  const sets = fields.map(f=>`${f}=?`).join(',') + ',updated_at=datetime(\'now\')';
  const vals = fields.map(f => f==='included_in_tx' ? (loan[f] ? 1 : 0) : loan[f]);
  const result = await env.DB.prepare(`UPDATE loans SET ${sets} WHERE id=?`).bind(...vals, id).run();
  if (result.meta?.changes === 0) return err('Loan not found', 404);
  return ok({ ok: true });
}

async function handleLoansDelete(env, id) {
  await env.DB.prepare('DELETE FROM loans WHERE id=?').bind(id).run();
  return ok({ ok: true });
}

// ── BUDGETS ───────────────────────────────────────────────────────────────────
// Budjetti kohdistuu kategoriaJOUKKOON, ei yhteen kategoriaan: ulkona syöminen
// hajautuu viiteen kategoriaan, ja per-kategoria-raja kierretään vaihtamalla
// kategoriaa. Toteuma lasketaan asiakaspäässä tapahtumista — täällä vain CRUD.
function budgetRow(r) {
  let cats = [];
  try { cats = JSON.parse(r.cats || '[]'); } catch (e) { cats = []; }
  return { ...r, cats, rollover: !!r.rollover };
}

async function handleBudgetsList(env) {
  const { results } = await env.DB.prepare('SELECT * FROM budgets ORDER BY sort, label').all();
  return ok(results.map(budgetRow));
}

// Sama handler luo ja päivittää: id polusta (PUT) tai bodystä (POST).
async function handleBudgetsUpsert(req, env, idFromPath) {
  const b = await req.json();
  const id = idFromPath || b.id;
  if (!id) return err('Missing id');
  if (!b.label) return err('Missing label');
  const cats = Array.isArray(b.cats) ? b.cats : [];
  if (!cats.length) return err('Budget must cover at least one category');
  const limit = Number(b.limit_eur);
  if (!isFinite(limit) || limit <= 0) return err('limit_eur must be a positive number');
  const period = b.period === 'month' ? 'month' : 'salary';

  await env.DB.prepare(
    `INSERT INTO budgets (id,label,cats,limit_eur,period,rollover,sort)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET
       label=excluded.label, cats=excluded.cats, limit_eur=excluded.limit_eur,
       period=excluded.period, rollover=excluded.rollover, sort=excluded.sort,
       updated_at=datetime('now')`
  ).bind(id, b.label, JSON.stringify(cats), limit, period, b.rollover ? 1 : 0, b.sort || 0).run();

  return ok({ id });
}

async function handleBudgetsDelete(env, id) {
  const result = await env.DB.prepare('DELETE FROM budgets WHERE id=?').bind(id).run();
  if (result.meta?.changes === 0) return err('Budget not found', 404);
  return ok({ ok: true });
}

// ── CSV PARSER ────────────────────────────────────────────────────────────────
// Tilin päättely tiedostonimestä. OP:n säästötili, säästölipas ja käyttötili
// ovat TÄYSIN identtistä CSV-muotoa — niitä ei voi erottaa sisällöstä, joten
// nimi on ainoa vihje. Käyttöliittymä näyttää arvauksen vahvistettavaksi.
function accountFromFilename(fname) {
  // macOS antaa tiedostonimet hajotetussa muodossa (ä = a + yhdistyvä treema),
  // joten "Säästötili" ei osu suoraan kirjoitettuun ä-kirjaimeen. Riisutaan
  // diakriitit ennen vertailua — muuten päättely epäonnistuu hiljaa ja rivit
  // menisivät oletustilille.
  const n = (fname || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/lipas/.test(n)) return 'Lipas';
  if (/saastotili|saasto/.test(n)) return 'Saasto';
  if (/credit|luotto/.test(n)) return 'OPCredit';
  if (/revolut|accountstatement|consolidated/.test(n)) return 'Revolut';
  if (/finnair/.test(n)) return 'Finnair';
  return null;
}

function parseCSV(text, fname, acctOverride) {
  const lines = text.split('\n').filter(l=>l.trim());
  if (!lines.length) return [];
  const head = lines[0] || '';
  const isFinnair  = head.includes('Maksupäivä');
  const isRevolut  = text.includes('Revolut') || text.includes('Tapahtumaote') || head.includes('Aloituspäivä');
  // OP:n luottokorttiote: 8 saraketta, tunnistuu Kurssi-kentästä. Debit-otteessa
  // on 11 saraketta ja summasarake on "Määrä EUROA".
  const isOPCredit = head.includes('Kurssi') && !head.includes('Määrä EUROA');
  // Revolut-ote kuuluu aina Revolut-tilille, vaikka tuontidialogi olisi arvannut
  // toisin: "consolidated_statement_….csv" ei osunut tiedostonimisääntöön ja
  // dialogi tarjosi Perus-tiliä (v1.25.0).
  if (isRevolut && !isFinnair) return parseRevolut(lines, fname, 'Revolut');
  const rows = [];
  for (let i=1; i<lines.length; i++) {
    if (isOPCredit) {
      const c = lines[i].split(';').map(x=>x.replace(/^"|"$/g,'').trim());
      if (c.length < 5) continue;
      const amt = parseFloat((c[2]||'').replace(',','.'));
      if (isNaN(amt)) continue;
      // Maksaja on tyhjä koroilla ja maksuilla — käytetään silloin selitettä
      // ("Korko", "Tilinhoitomaksu", "Suoritus") jotta rivi on tunnistettava.
      const payee = c[5] || c[4] || '';
      rows.push({id:c[7]||`OPC_${c[0]}_${payee}_${amt}`, date:c[0], payee, selitys:c[4]||'',
                 viesti:'', amount:amt, source:fname||'OP Credit', account:acctOverride||'OPCredit'});
      continue;
    }
    if (isFinnair) {
      const c = splitCSV(lines[i], ',');
      if (c.length<9) continue;
      const amt = parseFloat(c[8]);
      if (isNaN(amt)) continue;
      const payee = c[1].replace(/"/g,'').trim();
      rows.push({id:`FI_${c[0]}_${payee}_${amt}`, date:c[0].trim(), payee, selitys:'Finnair Visa', viesti:'', amount:amt, source:fname||'Finnair Visa', account:acctOverride||'Finnair'});
    } else {
      const c = lines[i].split(';').map(x=>x.replace(/^"|"$/g,'').trim());
      if (c.length<6) continue;
      const amt = parseFloat((c[2]||'').replace(',','.'));
      if (isNaN(amt)) continue;
      // Viite (c[8]) mukaan: vuokratilillä se on ainoa tapa erottaa saman taloyhtiön
      // kaksi vastiketta asunnoittain (Riistakatu 15: 15012122 = B10, 15012193 = B17).
      const viite = (c[8] && c[8] !== 'ref=') ? ' ' + c[8] : '';
      const viesti = ((c[9]||'') + (c[6] ? ' ' + c[6] : '') + viite).trim();   // sis. saajan tilinumero + viite
      // Korttiostoissa Kirjauspäivä (c[0]) on pankin veloituspäivä, joka voi olla
      // 1-3 pv ostopäivää myöhempi (viikonloppu/pyhä venyttää). Viesti-kentässä on
      // todellinen ostopäivä OSTOPVM-tunnisteena (YYMMDD) — käytetään sitä kun löytyy,
      // jotta päivä täsmää kuitilta/käsin syötettyyn tapahtumaan eikä synny tuplaa.
      const ostopvm = extractOstopvm(c[9]);
      // OP käyttää SAMAA arkistointitunnusta siirron molemmilla puolilla: sama
      // "20260101/593156/0F4760" on käyttötilin −9,00 ja säästölippaan +9,00.
      // Ilman tilin lisäämistä tunnisteeseen jälkimmäinen ohitettiin
      // duplikaattina, ja säästölippaasta tuli 61 rivistä sisään vain 3.
      // Perustili säilyttää paljaan tunnisteen, jottei jo tuotu data monistu.
      const acct = acctOverride || 'Perus';
      const rid = c[10] ? (acct === 'Perus' ? c[10] : `${acct}_${c[10]}`)
                        : `OP_${acct}_${c[0]}_${c[5]}_${amt}`;
      rows.push({id:rid, date:ostopvm||c[0], payee:c[5]||'', selitys:c[4]||'', viesti, amount:amt, source:fname||'OP', account:acct});
    }
  }
  return rows;
}

// Revolut: monitiliote, osiot ja sisäiset taulut. Rivit alkavat P.K.VVVV-päivällä.
// Sarakkeet: Päivämäärä,Kuvaus,Kategoria,"Saapuvat/lähtevät varat",Saldo,...
function parseRevolut(lines, fname, acct) {
  const account = acct || 'Revolut';
  const head = lines[0] || '';
  // Uusi vientimuoto: Tyyppi,Tuote,Aloituspäivä,Valmistumispäivä,Kuvaus,Määrä,
  // Palvelumaksu,Valuutta,Osavaltio,Saldo. Vanha parseri ei osunut tähän
  // yhteenkään riviin ja tuonti onnistui hiljaa nollalla rivillä.
  if (head.includes('Aloituspäivä')) {
    const rows = [];
    for (let i=1; i<lines.length; i++) {
      const c = splitCSV(lines[i], ',').map(x=>x.replace(/^"|"$/g,'').trim());
      if (c.length < 8) continue;
      if (c[8] && c[8].toUpperCase() !== 'VALMIS' && c[8].toUpperCase() !== 'COMPLETED') continue;
      const date = (c[2]||'').substring(0,10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const maara = parseFloat(c[5]);
      const maksu = parseFloat(c[6]) || 0;
      if (isNaN(maara)) continue;
      // Palvelumaksu on oma sarakkeensa: kortin toimitusmaksussa Määrä on 0,00
      // ja koko veloitus on maksukentässä. Ilman tätä rivi katoaisi saldosta.
      const amt = Math.round((maara - maksu) * 100) / 100;
      if (amt === 0) continue;
      const payee = c[4] || c[0] || '';
      rows.push({id:`RV_${date}_${payee}_${amt}`.replace(/\s+/g,'_'), date, payee,
                 selitys:c[0]||'', viesti:'Revolut', amount:amt, source:fname||'Revolut', account});
    }
    return numberRepeats(rows);
  }
  // Taskut (Pockets) ovat otteella omia osioitaan: otsikkorivi "<nimi> (EUR)".
  // Päätili on "Henkilökohtainen tili". Taskun nimi tallennetaan viestiin
  // ("Revolut · Päivittäistavarat"), jotta taskukohtainen kulutus on luettavissa
  // — kortti ei näy otteella, tasku näkyy (v1.23.0). Rivi-id ei muutu.
  // Konsolidoidussa otteessa on myös Robo- ja krypto-osiot. Niiden rivit alkavat
  // samalla P.K.VVVV-päivällä ("24.9.2026,WELK,IE000…,0.0434…"), ja ilman rajausta
  // osuusmäärä luettaisiin euromääräksi. Luetaan vain "Käyttötilit Tapahtumaotteet"
  // -osio (v1.25.0). Vanha otemuoto ilman osio-otsikoita luetaan kokonaan.
  const rows = [];
  let pocket = null;
  const hasSections = lines.some(l => /^"?Käyttötilit Tapahtumaotteet"?/i.test(l));
  let inTx = !hasSections;
  for (const line of lines) {
    const c = splitCSV(line, ',').map(x=>x.replace(/^"|"$/g,'').trim());
    if (/(tapahtumaotteet|yhteenvedot)$/i.test(c[0] || '')) {
      inTx = /^käyttötilit tapahtumaotteet$/i.test(c[0]);
      pocket = null;
      continue;
    }
    if (!inTx) continue;
    const h = (c[0] || '').match(/^(.+) \(([A-Z]{3})\)$/);
    if (h && c.slice(1).every(x => !x)) {
      pocket = /^henkilökohtainen tili$/i.test(h[1].trim()) ? null : h[1].trim();
      continue;
    }
    if (c.length < 4) continue;
    const d = c[0];
    const m = d.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!m) continue;                                   // ei tapahtumarivi
    const date = `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    const amt = parseRevAmount(c[3]);
    if (amt === null) continue;
    const payee = c[1] || '';
    const kat   = c[2] || '';
    rows.push({id:`RV_${date}_${payee}_${amt}`, date, payee, selitys:kat, viesti: pocket ? `Revolut · ${pocket}` : 'Revolut', amount:amt, source:fname||'Revolut', account});
  }
  return numberRepeats(rows);
}

// Revolutin rivi-id on päivä + saaja + summa, eikä otteella ole kellonaikaa.
// Kaksi samanlaista tapahtumaa samana päivänä (7.11.2026: kaksi 58 € siirtoa
// Ulkona-taskuun, klo 17.29 ja 21.16) saivat saman id:n, ja jälkimmäinen
// ohitettiin duplikaattina → päätilin saldo 58 € pankkia suurempi (v1.25.1).
// Toistuva id saa järjestysnumeron (_2, _3 …) otteen järjestyksessä.
// Ensimmäinen esiintymä pitää vanhan id:n, jotta jo tuotu data ei monistu.
function numberRepeats(rows) {
  const seen = new Map();
  for (const r of rows) {
    const n = (seen.get(r.id) || 0) + 1;
    seen.set(r.id, n);
    if (n > 1) r.id = `${r.id}_${n}`;
  }
  return rows;
}

function parseRevAmount(s) {
  if (!s) return null;
  const cleaned = s.replace(/€/g,'').replace(/ /g,'').replace(/\s/g,'').replace(',', '.');
  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

function splitCSV(line, sep) {
  const res=[]; let cur='', inQ=false;
  for (const ch of line) {
    if (ch==='"') inQ=!inQ;
    else if (ch===sep&&!inQ) { res.push(cur); cur=''; }
    else cur+=ch;
  }
  res.push(cur); return res;
}

const SAVINGS_ACCTS = ['Saasto','Lipas'];
// Vuokratili seurataan ERILLÄÄN henkilökohtaisesta taloudesta: kaikki rivit
// ovat type 'neutral' (eivät näy budjeteissa, NWS-jakaumassa eikä runwayssa),
// mutta saavat vuokratoiminnan kategorian ja lainaerät jaetaan korkoon ja
// lyhennykseen OP:n viestikentästä. Saldo lasketaan normaalisti.
const RENTAL_ACCTS = ['Vuokra'];
// Kohdistus asuntoon (Tuottokartan kayttaja_asunnot.id). Ks. migrations/008_property_id.sql.
// Järjestys: vastike (viite) → laina (tilinumero) → osoite viestissä → vuokralaisen nimi.
// Vuokralaislista on historiallinen; uusi vuokralainen kohdistuu viestin osoitteesta
// tai jää NULLiksi ja kohdistetaan käsin vuokrasivulla.
const RENTAL_TENANTS = {
  a3: ['MALM','VARTIAINEN','RASCHKA','MUSTONEN','KIVILUOTO','KANGAS-RAHKO','ÄIKÄS'],
  a2: ['KUMPULAINEN','MIETTINEN'],
  a1: ['KAUPPINEN','LEHTO','SILVENNOINEN','SOTTINEN','KORHONEN','LYLY'],
};
function rentalProperty(tx) {
  const P = (tx.payee || '').toUpperCase(), v = (tx.viesti || '').toLowerCase();
  if (P.includes('TURONTÄHTI') || v.includes('niirala')) return 'a3';
  if (/^FI(89 5600 0580 9007 70|11 5600 0580 8761 78|03 5600 0580 6256 74)/.test(P)) return 'a3';
  // AXA lainaturva Niirala: vakuutusviite 55526593174… (oman kodin AXA 55526655145… ei ole vuokratilillä)
  if (P.startsWith('AXA') && v.includes('ref=55526593174')) return 'a3';
  if (P.startsWith('FI58 5600 0580 7751 31')) return 'a2';
  if (P.includes('RIISTAKATU')) {
    if (/15012122|ref=000009101/.test(v)) return 'a2';
    if (/15012193|ref=000003101/.test(v)) return 'a1';
  }
  if (/15\s*b\s*(as\s*)?10\b/.test(v)) return 'a2';
  if (/15\s*b\s*a?\s*17\b/.test(v)) return 'a1';
  for (const [id, names] of Object.entries(RENTAL_TENANTS)) if (names.some(n => P.includes(n))) return id;
  return null;
}
function categorizeRental(tx) {
  const p = tx.payee || '', v = tx.viesti || '', s = (tx.selitys || '').toUpperCase(), a = tx.amount;
  const N = x => parseFloat(String(x).replace(/\s/g,'').replace(',','.'));
  const r = cat => ({cat, type:'neutral'});
  // Vakuus molempiin suuntiin (maksu ja palautus). Vuokralaiset kirjoittavat sen monella
  // tavalla: "Vuokravakuus", "takuuvuokra", "Takuu vuokra", "Vuokravakuuden palautus".
  // "Vakuutusmaksun palautus" EI ole vakuus → vaaditaan vuokra-sana vieressä.
  if (/takuu\s*-?\s*vuokra|vuokra\s*-?\s*vakuu/i.test(v)) return r('Vuokra — vakuudet');
  if (s === 'LUOTON MAKSU' || s === 'LUOTON NOSTO') {
    const m = v.match(/Lyhennys ([\d\s]+,\d+) euroa Korko ([\d\s]+,\d+) euroa/);
    const split = (rest, restLabel, korko, korkoLabel) => ({cat:'Vuokra — uudelleenrahoitus', type:'neutral', splits:[
      {label:restLabel, cat:'Vuokra — uudelleenrahoitus', type:'neutral', amount:rest},
      {label:korkoLabel, cat:'Vuokra — lainan korko', type:'neutral', amount:korko}]});
    // Lainan nosto: palkkiot (bonusten jälkeen) ovat kulua, loppu rahoitusta
    if (s === 'LUOTON NOSTO' || (a > 0 && /nosto/i.test(v))) {
      const n = v.match(/nosto ([\d\s]+,\d+) euroa/i);
      if (n && a > 0) { const gross = N(n[1]), fee = Math.round((gross - a) * 100) / 100;
        if (fee > 0) return split(gross, 'Lainan nosto', -fee, 'Palkkiot'); }
      return r('Vuokra — uudelleenrahoitus');
    }
    // Korkoerä ilman lyhennystä (lyhennysvapaa): koko erä on korkoa ja kuluja
    if (!m && a < 0 && a > -1000 && /Korko [\d\s]+,\d+ euroa/.test(v)) {
      return {cat:'Vuokra — lainan lyhennys', type:'neutral', splits:[
        {label:'Korko ja kulut', cat:'Vuokra — lainan korko', type:'neutral', amount:-a}]};
    }
    // Kertalyhennys/uudelleenrahoitus (vanhan lainan poismaksu uudella): korko-osa kuluksi
    if (!m || a >= 0) return r('Vuokra — uudelleenrahoitus');
    if (N(m[1]) > 5000) { const korko = Math.round((-a - N(m[1])) * 100) / 100;
      return korko > 0 ? split(N(m[1]), 'Lainan poismaksu', korko, 'Korko') : r('Vuokra — uudelleenrahoitus'); }
    const lyh = N(m[1]), korko = Math.round((-a - lyh) * 100) / 100;
    return {cat:'Vuokra — lainan lyhennys', type:'neutral', splits:[
      {label:'Lyhennys', cat:'Vuokra — lainan lyhennys', type:'neutral', amount:lyh},
      {label:'Korko ja kulut', cat:'Vuokra — lainan korko', type:'neutral', amount:korko}]};
  }
  if (/kauppahin|toimeksiantosopimu|konttorikaup/i.test(v)) return r('Asuntokauppa');
  if (/asunto oy/i.test(p)) return r('Vuokra — vastikkeet');
  if (s === 'ARVOPAPERI') return r('Sijoittaminen');
  if (/op[- ]?rahastoyhti|op fund management/i.test(p)) return r('Sijoittaminen');
  // Omistajan omat siirrot vuokratilille (+ pääomasijoitus) ja sieltä pois (− nosto)
  if (/kellberg/i.test(p) || /oma siirto|asuntos[äa]{2}st/i.test(v)) return r('Vuokra — oma pääoma');
  if (a > 0 && /vuokra/i.test(v)) return r('Vuokra — tulot');
  if (/axa|pohjola|lähitapiola|if vahinko|fennia/i.test(p)) return r('Vuokra — vakuutukset');
  if (a > 0) return r('Vuokra — tulot');        // tuntematon vuokranmaksaja: tarkista käsin jos ei vuokra
  return r('Vuokra — kulut');
}
const CREDIT_ACCTS  = ['Finnair','OPCredit'];
// Luottokortin laskun maksu käyttötililtä = siirto omalle korttitilille → neutral,
// koska kortin ostot, korot ja kulut tuodaan omana tilinään (Finnair, OPCredit).
// Kuluna maksu laskisi korot ja ostot kahdesti (v1.18.0: OP Visa 2026 → 551,46 € liikaa).
// Tunnistus kortin laskutus-IBANista, EI maksunsaajan nimestä: "OP Vähittäisasiakkaat Oyj"
// laskuttaa muutakin kuin OP Visaa. Sama lista frontendin categorizeTx()-funktiossa.
const CARD_PAYMENT_IBANS = [
  'fi1050000120337471',   // OP Visa Credit (OP Vähittäisasiakkaat Oyj)
  'fi6240553320003403',   // Finnair Visa (Aktia Bank Abp)
];

// Ravintolaostos alle LUNCH_MAX € = lounas (Obelix, Riihitahti ym. ovat sekä lounas- että
// illallispaikkoja; tavallinen lounas ~14 €). Sama sääntö app/index.html categorizeTx():ssä.
const LUNCH_MAX = 17;
function lunchAdjust(res, tx) {
  if (res && res.cat === 'Ravintolat' && !res.splits && tx.amount < 0 && -tx.amount < LUNCH_MAX) {
    return {cat:'Lounas', type:res.type};
  }
  return res;
}

function categorize(tx, rules) {
  const txt = ((tx.payee||'')+' '+(tx.selitys||'')+' '+(tx.viesti||'')).toLowerCase();
  if (RENTAL_ACCTS.includes(tx.account)) return categorizeRental(tx);

  // Oman asuntolainan erä (LUOTON MAKSU, ei vuokratili): jako OP:n viestistä
  // "Lyhennys X euroa Korko Y euroa …". Lyhennys kasvattaa varallisuutta eikä ole kulutusta
  // → savings; korko ja kulut → needs. Pelkkä korkoerä (lyhennysvapaa, ei "Lyhennys"-sanaa)
  // jatkaa sääntöihin → Luotot — korko. Summia ei ole kovakoodattu: jako luetaan joka riviltä.
  if (tx.amount < 0 && String(tx.selitys||'').toUpperCase() === 'LUOTON MAKSU') {
    const m = String(tx.viesti||'').match(/Lyhennys ([\d\s]+,\d+) euroa/);
    if (m) {
      const total = Math.round(-tx.amount*100)/100;
      const lyh = parseFloat(m[1].replace(/\s/g,'').replace(',','.'));
      const korko = Math.round((total - lyh)*100)/100;
      if (lyh > 0 && korko >= 0) {
        const splits = [{label:'Lyhennys', cat:'Asuntolaina — lyhennys', type:'savings', amount:lyh}];
        if (korko > 0) splits.push({label:'Korko ja kulut', cat:'Luotot — korko', type:'needs', amount:korko});
        return {cat:'Asuntolaina — lyhennys', type:'savings', splits};
      }
    }
  }
  // Kortin laskun maksu käyttö-/säästötililtä → neutral (ks. CARD_PAYMENT_IBANS).
  if (tx.amount < 0 && !CREDIT_ACCTS.includes(tx.account)) {
    const flat = txt.replace(/\s/g, '');
    if (CARD_PAYMENT_IBANS.some(i => flat.includes(i))) return {cat:'MobilePay & siirrot', type:'neutral'};
  }

  // Luottokorttitilille tuleva positiivinen: oma maksu kortille (siirto) → neutral.
  // Kaupan palautus/hyvitys on myös positiivinen mutta EI maksu — ei pakoteta neutraaliksi,
  // vaan menee sääntöjen läpi ja jää tarvittaessa tarkistettavaksi (jotta sen voi kohdistaa oston kategoriaan).
  if (tx.amount > 0 && (tx.account === 'Finnair' || tx.account === 'OPCredit')) {
    if (/kellberg|kaarlo|suoritus|maksu|payment|tilisiirto/i.test(txt)) {
      return {cat:'MobilePay & siirrot', type:'neutral'};
    }
  }

  // KELLBERG tulona omalla tilillä = oma raha toiselta omalta tililtä → neutral.
  // Koski aiemmin vain Perustiliä; säästötilin ja lippaan tuonnissa sama kuvio
  // toistuu kymmeninä riveinä, joten rajaus on tilikohtaisuuden sijaan
  // "ei-luottotili".
  if (tx.amount > 0 && !SAVINGS_ACCTS.includes(tx.account) && tx.account !== 'Finnair'
      && tx.account !== 'OPCredit' && /kellberg/i.test(tx.payee)) {
    return {cat:'MobilePay & siirrot', type:'neutral'};
  }

  // Revolutin arvopaperi-/Robo-tililtä takaisin käyttötilille tuleva raha on
  // SIJOITUSTEN PURKUA, ei neutraali siirto. Menosuunta ("Sijoitustilille",
  // "To Robo portfolio") on savings, joten paluusuunnan on oltava savings
  // plussalla — muuten sama euro lasketaan säästöksi kahdesti (6.7. −200 €
  // sijoitustilille, 11.8. +200 € takaisin neutraalina, 11.8. −209,72 € uudelleen
  // → säästöä näkyi 409,72 € vaikka nettona 209,72 €).
  // Tunniste: jokainen oikea rahanlisäys nimeää lähteensä kuvauksessa
  // ("Avoimen pankkitoiminnan lisämaksu", "Apple Pay:n rahanlisäys kortilla *4597").
  // Sijoitustililtä palaava raha on pelkkä "Rahanlisäys" ilman lähdettä.
  // Tarkistus ennen sääntöjä, koska sääntö "rahanlisäys" → neutral osuu
  // Tyyppi-kenttään (selitys) jokaisessa lisäyksessä.
  if (tx.amount > 0 && tx.account === 'Revolut' &&
      (/^rahanlisäys$/i.test((tx.payee||'').trim()) || /sijoitustilil|robo portfolio|invest/i.test(tx.payee||''))) {
    return {cat:'Sijoittaminen', type:'savings'};
  }

  // Sisään tuleva MobilePay on lähes aina takaisinmaksu yhteisestä ostosta, ei tuloa.
  // Kreikan reissulla 10.–18.10.2026 seitsemän siirtoa (432,50 €) meni "Palkka ja
  // tulot" -kategoriaan, jolloin tulot paisuivat ja ravintolakulut näyttivät
  // bruttona. Tarkistettavaksi: käyttäjä kohdistaa siirron oston kategoriaan
  // plussalla, jolloin se netottuu (ks. CLAUDE.md → Takaisinmaksut).
  if (tx.amount > 0 && /vipps mobilepay|mobilepay/i.test(tx.payee||'') && !CREDIT_ACCTS.includes(tx.account)) {
    return {cat:'— Takaisinmaksu?', type:'flag'};
  }

  for (const r of rules) {
    if (!txt.includes(r.kw.toLowerCase())) continue;
    let res;
    if (r.splits) {
      const pcts = safeParse(r.splits);
      if (Array.isArray(pcts) && pcts.length) {
        res = {cat:r.cat, type:r.type, splits: applySplitPercents(pcts, Math.abs(tx.amount))};
      }
    }
    if (!res) res = {cat:r.cat, type:r.type};
    // Säästötilillä tapahtuva "säästö" ei ole uutta säästämistä kumpaankaan
    // suuntaan: säästäminen mitataan siinä hetkessä kun raha lähtee KÄYTTÖtililtä.
    // Ilman tätä sama euro laskettaisiin kahdesti — kerran Perus→Säästölipas
    // -siirtona ja toisen kerran lippaan PANO-rivinä, ja Perus→Säästötili→Nordnet
    // jopa kolmesti.
    // Sama koskee omia siirtoja säästötilille ja sieltä pois, vaikka sääntö
    // antaisi muun tyypin: kuukausivaraus "Sähkövaraus" on Perus-puolella
    // Asuminen/needs (kulu jaksotetaan), mutta säästötilin vastapuoli on pelkkä
    // siirto — muuten kulu nollautuisi (+25) tai tuplaantuisi (−75 purussa).
    // Säästötililtä suoraan maksettu lasku (payee ei Kellberg) säilyy kuluna.
    if (SAVINGS_ACCTS.includes(tx.account) && (res.type === 'savings' || /kellberg/i.test(tx.payee || ''))) {
      res = {...res, type:'neutral'};
    }
    // Luottokortilta EI voi tehdä tilisiirtoa: negatiivinen rivi on aina osto tai kulu.
    // Luottokorttiotteessa payee on kortinhaltijan nimi ja kauppias on selitys-kentässä
    // ("KELLBERG HENRIKKI" / "Gant SWEDEN AB"), joten nimipohjaiset neutral-säännöt
    // (kellberg, kaarlo) osuvat ostoihin ja piilottavat ne kaikesta analytiikasta.
    // Yksi 298,80 €:n ostos katosi näin 21.6.2026. Nostetaan tarkistettavaksi.
    if (res.type === 'neutral' && tx.amount < 0 && CREDIT_ACCTS.includes(tx.account)) {
      return {cat:'— Kategorisoimatta', type:'flag'};
    }
    return lunchAdjust(res, tx);
  }
  if (tx.amount>0) {
    // Positiivinen luottotilin kirjaus ilman sääntöä = todennäköisesti palautus → tarkistettavaksi, ei tuloksi
    if (tx.account === 'Finnair' || tx.account === 'OPCredit') return {cat:'— Mahdollinen palautus', type:'flag'};
    // Säästötilille ja Revolutiin tuleva raha on lähtökohtaisesti oma siirto,
    // EI tuloa. Ilman tätä säästölippaan tuonti loisi ~50 valetulorivia ja
    // säästötili yhden 26 118,75 €:n "palkan", jolloin jokainen budjettiprosentti
    // olisi väärin.
    if (SAVINGS_ACCTS.includes(tx.account) || tx.account === 'Revolut') {
      return {cat:'MobilePay & siirrot', type:'neutral'};
    }
    return {cat:'Palkka ja tulot', type:'income'};
  }
  return {cat:'— Kategorisoimatta', type:'flag'};
}

// Laskee jako-säännön prosenttiosuudet (esim. taloyhtiölaskun hoito-/rahoitusvastike/vesi)
// todelliseksi euromääräiseksi jaoksi tämän tapahtuman summalle. Pyöristyserotus
// kohdistetaan viimeiseen osaan, jotta osien summa täsmää aina tarkalleen kokonaissummaan.
function applySplitPercents(pcts, totalAbs) {
  const out = pcts.map(s => ({ label: s.label, cat: s.cat, type: s.type, amount: Math.round(totalAbs * s.pct / 100 * 100) / 100 }));
  const usedExceptLast = out.slice(0, -1).reduce((s, o) => s + o.amount, 0);
  if (out.length) out[out.length - 1].amount = Math.round((totalAbs - usedExceptLast) * 100) / 100;
  return out;
}

// ── JSON EXTRACT ─────────────────────────────────────────────────────────────
function extractJSON(text) {
  try { return JSON.parse(text); } catch(_) {}
  const stripped = text.replace(/```(?:json)?/gi,'').trim();
  try { return JSON.parse(stripped); } catch(_) {}
  const m = stripped.match(/\{[\s\S]*\}/);
  if (m) try { return JSON.parse(m[0]); } catch(_) {}
  throw new Error('Could not parse AI response as JSON');
}
