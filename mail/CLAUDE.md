# oma-talous-mail

Email Worker: tiliotteet sähköpostilla → `oma-talous-db` (D1). Ei Macia, ei Gmailia välissä.

## Käyttö
iPhone: OP-sovellus → tiliote PDF → Jaa → Mail → `tiliote@fuseapt.com`.
Revolut: tiliote CSV (koko vuoden "consolidated statement" käy) → sama osoite.
Revolut-sijoitustili: Invest → ote CSV-muodossa **tilin avauksesta alkaen** → sama osoite → oma·salkku.
Vastauksena tulee kuittaus: lisätyt rivit / tuplat / saldotäsmäytys.

## Toiminta
1. Cloudflare Email Routing: `tiliote@fuseapt.com` → Worker `oma-talous-mail`.
2. Hyväksytään vain `ALLOWED_SENDERS` (wrangler.toml) ja hylätään DMARC-failit.
3. Liitteet:
   - **OP PDF** (`src/op-pdf.js`): unpdf lukee tekstin koordinaatteineen, sarakkeet
     erotellaan otsikkorivin x-paikoista, sivunvaihdot yhdistetään. Arkistointitunnus
     `202611165SIJ00051934` → `20261116/5SIJ00/051934` (= OP CSV:n muoto ja kannan id).
     Alkusaldo + tapahtumat **täytyy** täsmätä loppusaldoon, muuten ei tuoda.
     Tuloksena OP:n CSV-muotoinen teksti. Loppusaldorivin päivä (`Saldo 30.11.2026`)
     lähetetään API:lle `through`-kenttänä → `accounts.last_import_through` = otteen
     loppupäivä, ei viimeisin tapahtumapäivä (v1.28.1; hiljaiset säästötilit).
   - **Revolut / Finnair CSV**: välitetään sellaisenaan.
   - **Revolutin sijoitustilin CSV** (v1.37.0; 1. rivi `Date,Ticker,Type,Quantity…`, tarkistetaan
     ENNEN pankki-Revolutia) → oma·salkun `POST /api/import/revolut` (service binding `SALKKU`,
     Bearer secret `SALKKU_API_KEY` = op-fund-trackerin `API_KEY`). Kirjaus suoraan: kaupat,
     kassarivit, ja koko historian otteesta käteissaldo. Dedup aikaleimalla, joten koko
     historian ote lähetetään aina. Kuittauksessa kirjatut kaupat, saldo ja osuustäsmäytys.
     Ei käynnistä palkkajaksoraporttia.
4. Tuonti `oma-talous-api`:n `POST /import/csv` kautta (service binding `API`, Bearer
   `APP_SECRET`) → sama tuplien karsinta (id, pvm+summa, manuaaliset rivit), OSTOPVM ja
   rules-luokittelu kuin sovelluksen CSV-tuonnissa. API:a ei muutettu.

## Tilikartta
IBAN → accounts.key: oletukset `src/index.js` (Perus, Lipas, Saasto). Lisää muut ilman
deployta: settings-avain `import_ibans`, esim. `{"FI..": "Vuokra"}`.

## Huomiot
- `/import/csv` tunnistaa Revolut-tiedoston merkkijonosta "Revolut"; OP-CSV:ssä se
  neutraloidaan (`REVOLUT`), ettei OP-rivi mene Revolut-parseriin.
- Manuaalisesti kirjattu rivi (sama tili+pvm+summa) estää pankkirivin – kuten CSV:ssä.
- Ei tekoälyä: PDF on tekstipohjainen (StreamServe). Jos OP muuttaa pohjaa, saldotarkistus
  pysäyttää tuonnin ja kuittaus kertoo sen.
- Jatkosivulla ei ole sarakeotsikoita (Arkistointitunnus/Selitys/Viite/Arvopäivä): sarakerajat
  periytyvät edelliseltä sivulta ja taulukko alkaa oikean yläkulman otsikkolohkon
  (`Ajalta` + jakso) alta. Ennen tätä jatkosivu ohitettiin kokonaan — 12/2026 ote 1.–3.12.:
  "Saldo 3.12.2026" oli yksin sivulla 2 → loppu null, ote hylättiin.
- Lokit: `npm run tail`. Parserin testi: `npm test -- "/polku/tiliote.pdf"`.

## Palkkajaksoraportti (v1.28.0) — `src/report.js`
- **Palkkapäivä** = `salary_day` (27), siirtyy taaksepäin edelliseen pankkipäivään: viikonloput, kiinteät pyhät ja liikkuvat (`movingHolidays`: pitkäperjantai, 2. pääsiäispäivä, helatorstai, juhannusaatto; v1.31.2 — ennen 3/2027 ja 3/2032 jakso alkoi pitkäperjantaina päivän liian myöhään). Sama logiikka `app/index.html` `isBankDay`.
- Lähetys: jokaisen onnistuneen tuonnin (✓) jälkeen, kun aktiiviset tilit (ei `closed`/`rental`/
  `on_hold`) ovat ≤ 5 pv vanhoja (`FRESH_DAYS`); muuten lista puuttuvista. Aihe **"raportti"** → aina.
- **Rakenne tilimallin mukaan** (TALOUS.md tavoite 4): Palkka − Laskut − Sijoitukset tuloista −
  Elämiseen (taskut) − Budjetin ohi = **Pohja** (≥ 0 = kestää). Sarakkeina nyt ja edellinen jakso.
  - *Laskut* = laskutilin (`bills_account`) kulutus, jonka kategoria on `FIXED_CATS`/`Asuminen*` tai
    jonka maksunsaaja (`payeeKey`: numeroita sisältävät sanat pois) esiintyi laskutilillä kummassakin
    kahdessa edellisessä jaksossa (esim. Kauppalehti).
  - *Elämiseen* = kulutustilin (`spend_account`, Revolut) kaikki kulutus, taskut + päätili.
  - *Budjetin ohi* = kaikki muu kulutus: laskutilin kertaostot, säästötilit, luottokortit. Vuoto.
  - *Sijoitukset tuloista* = `Sijoittaminen` vain `checking`-tileiltä (kuten `tmInvestedFromIncome`).
- **Taskut** peilaavat `computePockets()`:a (saldo koko historiasta, budjetti = täytöt jaksossa,
  viikkotasku oletuksena pe, tulevat täytöt). Ulkona-tyyppinen budjetti (`budgets.id` = taskun nimi)
  verrataan taskun budjettiin, ja palautteessa näytetään taskun ohi maksettu osuus.
- **Palaute**: taskujen ylitykset, budjettiryhmä kaikilta tileiltä vs taskun raja, isoimmat
  varautumattomat (≥ 50 €) budjetin ohi -rivit, muutos edelliseen jaksoon, sijoitusvaje.
- **Ennuste (v1.29.0)** toteutuneista, ei kulutustahdista: sarakkeet nyt / ennuste / edell.
  - *Laskut* = maksetut + `upcomingBills()`: edellisen jakson laskurivit (`billKey` = `payeeKey`,
    tyhjänä raaka saaja, esim. lainan IBAN) siirretään kuukaudella eteenpäin; jo maksettu saaja
    pois, jakson jälkeen osuvat pois. `recurring.manual` lisätään, ellei sama erä (±3 pv, ±5 %)
    näy toteutuneena/ennustettuna.
  - *Sijoitukset* = max(tavoite, toteutunut); *Elämiseen* = max(taskubudjetti, toteutunut)
    (ilman taskuja tahti); *Budjetin ohi* = toteutunut + kategorisoimattomat ostot (ei ekstrapoloida).
  - Palkka puuttuu otteelta → edellisen jakson palkka. Vaje → palaute "Suunnitelma ei mahdu".
- **Säästöaste (v1.30.0)**: *siirretty* = käyttötilien `savings`-rivit (sijoitukset + säästölipas);
  *todellinen* = palkka − kaikki kulutus kaikilta tileiltä (= nettovarallisuuden kasvu palkasta).
  Erotus = ylikulutus, joka maksettiin säästöistä tai luotolla. Jakson aikana ennusteesta, lopussa toteutunut.
- **Säästöt (v1.31.0)**: `emergency_account` (Saasto) vs `emergency_floor` (8 000) → ylijäämä tai
  ⚠ + palaute, jos alittuu; `reserve_account` (Lipas) = varaukset. Oletukset `DEFAULTS`, ylikirjoitus settings-taulussa.
- Splitit puretaan (`expandTx`), plusrivit netotetaan, vuokratili pois. Vain luku D1:stä.
- Testi: `npm run test:report` (synteettinen kanta, node:sqlite, Node 22+).
