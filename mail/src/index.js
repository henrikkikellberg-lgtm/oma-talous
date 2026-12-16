// oma-talous-mail: tiliote@fuseapt.com -> oma-talous-api /import/csv
//  - OP:n PDF-tiliote: luetaan, täsmäytetään saldoon, muunnetaan OP-CSV:ksi
//  - Revolutin / Finnairin CSV: välitetään sellaisenaan
//  - Revolutin SIJOITUSTILIN CSV (otsikko Date,Ticker,Type,Quantity…) -> oma·salkku
//    POST /api/import/revolut (v1.37.0, service binding SALKKU). Kirjaa kaupat, kassarivit
//    ja koko historian otteesta käteissaldon suoraan; ote lähetetään aina tilin avauksesta.
// Tuplien karsinta ja luokittelu tehdään API:ssa, kuten sovelluksen CSV-tuonnissa.
import PostalMime from "postal-mime";
import { EmailMessage } from "cloudflare:email";
import { createMimeMessage } from "mimetext";
import { parseOpPdf, toOpCsv } from "./op-pdf.js";
import { freshness, freshnessLines, periodReport, FRESH_DAYS } from "./report.js";

// OP-tilien IBAN -> oma-talous accounts.key. Lisää/korvaa settings-taulun
// avaimella `import_ibans` (JSON-objekti), ei vaadi deployta.
const DEFAULT_IBANS = {
  FI3550680620097574: "Perus",
  FI0250680620258218: "Lipas",
  FI5150682350036608: "Saasto",
};

const fmt = (n) => n.toLocaleString("fi-FI", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function ibanMap(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'import_ibans'").first();
    return { ...DEFAULT_IBANS, ...(row ? JSON.parse(row.value) : {}) };
  } catch {
    return DEFAULT_IBANS;
  }
}

async function importCsv(env, csv, filename, account, through = null) {
  const res = await env.API.fetch("https://oma-talous-api/import/csv", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.APP_SECRET}` },
    body: JSON.stringify({ csv, filename, account, through }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `API ${res.status}`);
  return body; // { added, total, skippedDuplicates }
}

// Revolutin sijoitustilin vienti. Tarkistetaan ENNEN pankkitilin Revolut-tunnistusta:
// sijoitusotteessa ei ole sanaa "Revolut", mutta tunnistus ei saa nojata siihen.
const SALKKU_HEADER = "Date,Ticker,Type,Quantity";
const isSalkkuCsv = (csv) => csv.split("\n")[0].trim().startsWith(SALKKU_HEADER);

async function importSalkku(env, csv, name) {
  if (!env.SALKKU || !env.SALKKU_API_KEY) return `✗ ${name}: oma·salkun yhteys puuttuu (SALKKU-binding / SALKKU_API_KEY)`;
  const res = await env.SALKKU.fetch("https://op-fund-tracker/api/import/revolut", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.SALKKU_API_KEY}` },
    body: JSON.stringify({ csv, filename: name }),
  });
  const r = await res.json().catch(() => ({}));
  if (!res.ok) return `✗ ${name} → oma·salkku: ${r.error || "HTTP " + res.status}`;
  const out = [];
  const errs = r.trades.errors.length + r.cash.errors.length + r.unmatched.length + r.bad.length;
  out.push(`${errs ? "⚠" : "✓"} ${name} → oma·salkku (${r.broker}): ${r.trades.added.length} kauppaa kirjattu, ${r.trades.skipped} jo kannassa; kassarivejä ${r.cash.added} uutta, ${r.cash.skipped} jo kannassa`);
  for (const t of r.trades.added) {
    const lbl = t.type === "buy" ? "osto" : t.type === "sell" ? "myynti" : "osinko";
    out.push(`   + ${t.date} ${t.ticker} ${lbl}${t.type === "dividend" ? "" : " " + t.units + " kpl"} ${fmt(t.native)} ${t.ccy} = ${fmt(t.eur)} €`);
  }
  for (const u of r.unmatched) out.push(`   ✗ ${u.date} ${u.ticker} (${u.typ}): instrumenttia ei löydy – lisää se oma·salkkuun ja lähetä ote uudelleen`);
  for (const b of r.bad) out.push(`   ✗ ${b.date || "?"} ${b.ticker || ""} (${b.typ}): ${b.why}`);
  for (const e of [...r.trades.errors, ...r.cash.errors]) out.push(`   ✗ ${e}`);
  const types = Object.keys(r.unknownTypes || {});
  if (types.length) out.push(`   ⚠ tuntemattomat tyypit ohitettu: ${types.join(", ")}`);
  const ccy = (bal) => Object.entries(bal || {}).map(([c, v]) => `${fmt(v)} ${c}`).join(" / ");
  if (r.balance && r.balance.set) out.push(`   Käteinen ${ccy(r.balance.balances)} (≈ ${fmt(r.balance.eur)} €), asetettu ${+r.balance.date.slice(8)}.${+r.balance.date.slice(5, 7)}. päivän loppuun`);
  else if (r.balance) out.push(`   ⚠ Käteissaldoa ei asetettu: ${r.balance.reason}`);
  for (const u of r.units || []) {
    if (u.split) out.push(`   ⚠ ${u.ticker}: split otteella – tarkista määrä käsin`);
    else out.push(`   ${u.ok ? "✓" : "✗"} ${u.ticker}: otteella ${u.file} kpl, oma·salkussa ${u.tracker == null ? "–" : u.tracker} kpl`);
  }
  return out.join("\n");
}

async function handleAttachment(env, att, ibans) {
  const name = att.filename || "liite";
  const isPdf = att.mimeType === "application/pdf" || /\.pdf$/i.test(name);
  const isCsv = /csv/i.test(att.mimeType || "") || /\.csv$/i.test(name);

  if (isPdf) {
    const st = await parseOpPdf(att.content);
    if (!st.txs.length) return `✗ ${name}: ei tunnistettu OP:n tiliotteeksi`;
    const account = ibans[st.iban];
    if (!account) return `✗ ${name}: tuntematon tili ${st.iban} – lisää se settings.import_ibans-avaimeen`;
    if (!st.reconciled) {
      return `✗ ${name}: saldot eivät täsmää (alku ${st.opening}, tapahtumat ${st.sum}, loppu ${st.closing}) – ei tuotu`;
    }
    // Otteen loppupäivä (loppusaldorivi) leimataan tilin tuoreudeksi, vaikka
    // otteella ei olisi yhtään tapahtumaa sen jälkeen (v1.28.1).
    const r = await importCsv(env, toOpCsv(st.txs), name, account, st.closingDate);
    const thru = st.closingDate ? `; ote ${+st.closingDate.slice(8)}.${+st.closingDate.slice(5, 7)}. asti` : "; ⚠ otteen loppupäivää ei löytynyt";
    return `✓ ${name} → ${account}: ${r.added} uutta / ${r.total} riviä (tuplia ${r.skippedDuplicates}); saldo ${fmt(st.closing)} € täsmää${thru}`;
  }

  if (isCsv) {
    const csv = new TextDecoder("utf-8").decode(att.content).replace(/^﻿/, "");
    if (isSalkkuCsv(csv)) return importSalkku(env, csv, name);
    const isRevolut = csv.includes("Revolut") || csv.includes("Tapahtumaote") || csv.split("\n")[0].includes("Aloituspäivä");
    const isFinnair = csv.split("\n")[0].includes("Maksupäivä");
    if (!isRevolut && !isFinnair) return `✗ ${name}: tuntematon CSV (vain Revolut/Finnair; OP:lta lähetä PDF)`;
    const r = await importCsv(env, csv, name, null);
    return `✓ ${name} → ${isFinnair ? "Finnair" : "Revolut"}: ${r.added} uutta / ${r.total} riviä (tuplia ${r.skippedDuplicates})`;
  }

  return `– ${name}: ohitettu (${att.mimeType || "tuntematon tyyppi"})`;
}

function authFailed(message) {
  const h = [message.headers.get("authentication-results"), message.headers.get("arc-authentication-results")]
    .filter(Boolean).join(" ").toLowerCase();
  return /dmarc=fail/.test(h) || (/spf=fail/.test(h) && /dkim=fail/.test(h));
}

async function reply(env, message, subject, lines) {
  try {
    const msg = createMimeMessage();
    msg.setSender({ name: "Oma-talous", addr: env.MAIL_FROM });
    msg.setRecipient(message.from);
    msg.setSubject(`Re: ${subject || "tiliote"}`);
    const mid = message.headers.get("Message-ID");
    if (mid) msg.setHeader("In-Reply-To", mid);
    msg.addMessage({ contentType: "text/plain", data: lines.join("\n") });
    await message.reply(new EmailMessage(env.MAIL_FROM, message.from, msg.asRaw()));
  } catch (e) {
    console.log("reply failed", e.message);
  }
}

export default {
  async email(message, env) {
    const allowed = env.ALLOWED_SENDERS.split(",").map((s) => s.trim().toLowerCase());
    if (!allowed.includes(message.from.toLowerCase()) || authFailed(message)) {
      console.log("rejected", message.from);
      message.setReject("Sender not allowed");
      return;
    }
    const email = await PostalMime.parse(message.raw);
    const atts = (email.attachments || []).filter((a) => a.content && a.content.byteLength);
    const ibans = await ibanMap(env);
    const lines = [];
    for (const att of atts) {
      try {
        lines.push(await handleAttachment(env, att, ibans));
      } catch (e) {
        lines.push(`✗ ${att.filename}: virhe – ${e.message}`);
      }
    }
    // Palkkajaksoraportti (v1.27.0): liitetään kuittaukseen, kun kaikkien aktiivisten
    // tilien otteet ovat enintään FRESH_DAYS pv vanhoja. Aihe "raportti" ilman liitteitä
    // pyytää raportin aina (tuoreusvaroituksin).
    const asked = /raportti|report/i.test(email.subject || "");
    // oma·salkun tuonti ei käynnistä palkkajaksoraporttia (se koskee pankkitilejä).
    const imported = lines.some((l) => l.startsWith("✓") && !l.includes("→ oma·salkku"));
    if (!lines.length && !asked) lines.push("Viestissä ei ollut liitteitä. (Aihe \"raportti\" = palkkajaksoraportti.)");
    if (imported || asked) {
      try {
        const f = await freshness(env);
        if (f.ready || asked) {
          const r = await periodReport(env);
          if (lines.length) lines.push("");
          if (!f.ready) lines.push(`⚠ Kaikki otteet eivät ole tuoreita (≤${FRESH_DAYS} pv) – luvuista puuttuu ostoja:`, ...freshnessLines(f).filter((l) => l.startsWith("⚠")), "");
          lines.push(r.text);
        } else {
          lines.push("", `⏳ Palkkajaksoraportti tulee, kun kaikki otteet ovat ≤${FRESH_DAYS} pv vanhoja. Puuttuu:`, ...freshnessLines(f).filter((l) => l.startsWith("⚠")));
        }
      } catch (e) {
        lines.push("", `✗ Raportti epäonnistui: ${e.message}`);
      }
    }
    console.log(lines.join(" | "));
    await reply(env, message, email.subject, lines);
  },
};
