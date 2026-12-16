# CLAUDE.md — Oma talous PWA

Tämä tiedosto on Claude Code -konteksti. Lue aina ennen kuin teet muutoksia.

## Projekti

Henkilökohtainen budjettiseuranta PWA. Mobile-first. Yksi app joka toimii sekä puhelimessa (kuittisyöttö, kulutuksen seuranta) että desktopissa (CSV-import, analytiikka).

**GitHub:** https://github.com/henrikkikellberg-lgtm/oma-talous  
**Backlog:** `BACKLOG.md` — lue ennen isompia muutoksia
**Taloudenpito:** `TALOUS.md` — tavoitteet, tilien roolit, kiinteät kulut, velat. Lue ennen budjetti- ja saldokysymyksiä

## Stack

| Kerros | Teknologia |
|--------|-----------|
| Frontend | Vanilla JS + CSS, ei frameworkia, ei build steppiä |
| Hosting | Cloudflare Pages (`app/` hakemisto) |
| API | Cloudflare Workers (`api/` hakemisto) |
| Tietokanta | Cloudflare D1 (SQLite) |
| Kuittikuvat | Cloudflare R2 |
| AI-parsinta | Claude Haiku 4.5 (kuittikuvat + pikasyöttö) |

## Cloudflare-resurssit

```
D1 database:  oma-talous-db
D1 ID:        5f4a86cb-8d6d-42db-a541-07f25e6873cd
R2 bucket:    oma-talous-receipts
CF account:   henrikkikellberg-lgtm (tarkista wrangler whoami)
```

## Repo-rakenne

```
oma-talous/
  api/              — Cloudflare Workers (wrangler.toml tässä)
    src/
      index.js
      routes/
  app/              — PWA frontend (Cloudflare Pages deployaa tästä)
    index.html
    manifest.json
    sw.js
    css/
    js/
  scripts/          — Migraatio- ja import-skriptit (ajetaan paikallisesti)
  CLAUDE.md         — tämä tiedosto
  BACKLOG.md        — kehitysjono
  .gitignore
  Makefile
```

## Design-järjestelmä

### Filosofia
Vaalea, siisti finanssimaailma. Ei tummaa teemaa. Luottamus ja selkeys — kuten verkkopankki, mutta omalla persoonallisella värityksellä. Ei gradientteja, ei varjoja, ei efektejä. Flat, korkea kontrasti, reilusti tyhjää tilaa.

### Väripaletti

```css
:root {
  /* Taustat */
  --bg:        #F2F6FA;   /* sivupohja — erittäin vaalea siniharmaa */
  --surface:   #FFFFFF;   /* kortit, modaalit */
  --surface2:  #EAF0F6;   /* sisäiset alueet, hover-tila */
  --border:    #D8E4EE;   /* reunaviivat */

  /* Brändivärit */
  --green:       #1B6B3A; /* metsänvihreä — needs, positiivinen, primary CTA */
  --green-mid:   #2D8A52; /* vaaleampi vihreä — hover-tila */
  --green-light: #E5F2EB; /* vihreä taustaväri, badget */

  --gold:        #B5883E; /* kulta — wants, aksentti, sekundaarinen */
  --gold-light:  #FAF3E6; /* kultataustaväri */

  --blue:        #1A5BAB; /* luottamussininen — tulot, savings, linkit */
  --blue-light:  #E8F0FA; /* sininen taustaväri */

  /* Teksti */
  --text:        #0E1C2D; /* pääteksti — lähes musta, tummansininen sävy */
  --muted:       #5A6E82; /* toissijainen teksti, labelit */
  --dim:         #9AAAB8; /* placeholder, metadata */

  /* Semanttiset */
  --red:         #C0322A; /* ylikulutus, virhe */
  --red-light:   #FBECEB;

  /* Reunat ja säde */
  --radius:    10px;
  --radius-sm:  7px;
  --radius-lg: 16px;
}
```

### Värilogiikka

| Väri | Käyttötarkoitus |
|------|----------------|
| `--green` | Needs-kategoria, tallenna-napit, positiiviset indikaattorit, logo |
| `--gold` | Wants-kategoria, aksentti-elementit, logo-piste |
| `--blue` | Tulot, savings, linkit, informaatiobadget |
| `--red` | Ylikulutus (yli budjetin), virhetilat |
| `--text` | Kaikki otsikot ja pääteksti |
| `--muted` | Labelit, sekundaaritiedot, navlinkit |
| `--dim` | Placeholder-teksti, pienin metadata |

### Typografia

```css
font-family: 'Inter', -apple-system, sans-serif;

/* Koot */
--text-xs:   11px;  /* metadata, badget, uppercase labelit */
--text-sm:   13px;  /* sekundaaritiedot, kategoriat */
--text-base: 15px;  /* perusteksti, kentät */
--text-lg:   18px;  /* section-otsikot */
--text-xl:   22px;  /* kuukauden total, isot numerot */
--text-2xl:  28px;  /* dashboard-pääarvo */

/* Painot */
/* 400 = normaali teksti */
/* 500 = otsikot, napit, labelit */
/* 300 = isot rahasummat (kevyt numero näyttää elegantilta) */
```

Uppercase-labelit: `font-size: 11px; font-weight: 500; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dim)`

### Komponentit

**Kortit:**
```css
background: var(--surface);
border: 0.5px solid var(--border);
border-radius: var(--radius);
padding: 14px 16px;
/* Kategoriakortissa väriaksentti yläreunassa: */
border-top: 2.5px solid var(--green); /* tai --gold tai --blue */
```

**Napit:**
```css
/* Primary */
background: var(--green); color: #fff; border: none;
border-radius: var(--radius); padding: 0 20px; height: 48px;
font-size: 15px; font-weight: 500;

/* Secondary */
background: var(--surface); color: var(--text);
border: 0.5px solid var(--border);

/* Hover: opacity 0.85 tai background: var(--green-mid) */
/* Active: transform: scale(0.97) */
```

**Kenttä (input):**
```css
background: var(--surface2);
border: 1px solid var(--border);
border-radius: var(--radius-sm);
padding: 12px 14px;
color: var(--text); font-size: 15px;
/* Focus: border-color: var(--green) */
```

**Tapahtumarivi (tx-item):**
```css
display: flex; align-items: center; gap: 10px;
padding: 10px 12px;
background: var(--surface);
border: 0.5px solid var(--border);
border-radius: var(--radius-sm);
```

**Edistymispalkki:**
```css
height: 3px; background: var(--surface2); border-radius: 2px;
/* täyttö: */
height: 3px; border-radius: 2px; background: var(--green);
/* ylikulutus: background: var(--red) */
```

**FAB (mobiili-pohjanapepi):**
```css
position: fixed; bottom: 24px;
/* Primary FAB: */
background: var(--green); color: #fff; height: 52px;
border-radius: 14px; font-size: 15px; font-weight: 500;
```

**Modaali (bottom sheet mobiilissa):**
```css
background: var(--surface);
border-radius: 24px 24px 0 0;
padding: 12px 20px 40px;
/* overlay: rgba(0,0,0,0.5) */
```

### Logo
```
oma·talous   (piste kultaisena: color: var(--gold))
```
Fontti: Inter 500. Koko: 14px desktopissa, 13px mobiilissa.

### Mobiili-spesifiset säännöt
```css
/* Sivumarginaalit mobiilissa */
padding: 0 16px;

/* Maksimileveys keskitetty */
max-width: 430px; margin: 0 auto;

/* Safe area iPhonessa */
padding-bottom: env(safe-area-inset-bottom, 24px);

/* Ei tap-highlight */
-webkit-tap-highlight-color: transparent;
```

### Animaatiot
Minimalistiset, nopeat:
```css
transition: all 0.15s ease;      /* napit, hover */
transition: width 0.4s ease;     /* edistymispalkit */
transition: opacity 0.25s ease;  /* toast-viestit */
/* Ei muita animaatioita */
```

---

## Tapahtumatyypit ja kaksoislaskenta

Jokaisella tapahtumalla on `type`. Tyyppi ratkaisee näkyykö tapahtuma analytiikassa.

| type | Merkitys | Näkyy budjeteissa / NWS-jakaumassa |
|------|----------|-----------------------------------|
| `income` | Tulo | kyllä (tulopuolella) |
| `needs` | Välttämätön meno | kyllä |
| `wants` | Harkinnanvarainen meno | kyllä |
| `savings` | Säästö / sijoitus | kyllä |
| `financing` | Rahoitus (asuntokauppa, remontti) | kyllä |
| `neutral` | Raha liikkui, mutta ei ole kulutusta | **EI** |
| `flag` | Kategorisoimaton / tarkistettava | **EI** |

`neutral` ja `flag` suodatetaan pois kaikesta analytiikasta (`t.type!=='neutral' && t.type!=='flag'`).
Kategoria **MobilePay & siirrot** on `neutral`-tyypin säilytyspaikka — se ei ole kululuokka.
Sinne laitettu oikea kulu katoaa appista kokonaan, ilman varoitusta.

### Milloin `neutral` on oikein

1. **Sisäinen siirto omien tilien välillä** — Perus ↔ Saasto ↔ Lipas ↔ Revolut. Raha ei poistu taloudesta.
2. **Luottokortin laskun maksu, JOS kortin ostot tuodaan omana tilinä.** Ostot kirjautuvat kertaalleen korttitilille (OPCredit, Finnair); laskun maksu käyttötililtä on pelkkä siirto. Ilman tätä sama euro laskettaisiin kahdesti.
3. **Positiivinen rivi luottokorttitilillä** (palautus, maksusuoritus).
4. **`savings`-rivi säästötilin sisällä** → muunnetaan `neutral`iksi. Säästäminen mitataan siinä hetkessä kun raha lähtee käyttötililtä; muuten Perus→Lipas-siirto + lippaan PANO-rivi laskettaisiin kahdesti.
5. **Positiivinen rivi säästötilillä** — ilman tätä `categorize()`:n fallback tekisi siitä palkkatuloa.

### Milloin `neutral` on VÄÄRIN — sokea piste

> **Tarkistussääntö: luottokortin tai luoton maksu saa olla `neutral` VAIN jos maksun vastapuoli löytyy `accounts`-taulusta.**

Jos kortin omia tapahtumia ei tuoda, sen laskun maksu on ainoa jälki kulutuksesta. Neutraaliksi merkittynä kulutus katoaa: ei ostoina eikä maksuna. Tämä ei näy virheenä missään — luvut vain ovat hiljaa liian pieniä.

**Nimiansa: maksunsaaja on kortin myöntäjäpankki, ei kortin nimi.** `accounts`-taulusta ei löydy riviä nimellä joka lukee tiliotteella. Tunnetut parit:

| Tiliotteen maksunsaaja | Tili `accounts`-taulussa | Sääntö |
|---|---|---|
| `Aktia Bank Abp` | `Finnair` (Finnair Visa) | `neutral` ✓ oikein — Aktia laskuttaa Finnair Visan |
| `OP Vähittäisasiakkaat Oyj` + IBAN `FI10 5000 0120 3374 71` | `OPCredit` (OP Visa Credit) | `neutral` ✓ (v1.18.0) — tunnistus IBANista, koska sama nimi laskuttaa myös muuta |

Aktia-maksu Perus-tililtä muodostaa parin Finnair-tilin positiivisen rivin kanssa (sama päivä, sama summa, `selitys = "Finnair Visa"`). Molemmat `neutral`, ostot laskettu kertaalleen Finnair-tilillä. Esim. 31.8.2026 −200 € / +200 € ja 3.9.2026 −1 000 € / +1 000 €.

**Toinen ansa samasta juuresta: luottokorttiotteessa `payee` on kortinhaltijan nimi, kauppias on `selitys`-kentässä.** Rivi `payee = "KELLBERG HENRIKKI"` / `selitys = "Gant SWEDEN AB"` / −298,80 € on vaateostos, mutta nimipohjaiset neutral-säännöt (`kellberg`, `kaarlo`) osuvat siihen ja piilottavat sen kaikesta analytiikasta. Yksi tällainen löytyi 21.6.2026.

Suoja lisätty `categorize()`:en (API ja frontend, v1.13.1): **luottotilillä negatiivinen rivi ei voi koskaan olla `neutral`** — kortilta ei tehdä tilisiirtoja, joten miinusmerkkinen rivi on aina osto tai kulu. Jos sääntö antaa neutraalin, rivi menee `flag`iin tarkistettavaksi eikä katoa hiljaa. Positiivinen rivi luottotilillä on edelleen maksusuoritus → `neutral`.

**Ennen kuin merkkaat neutraalin luottomaksun virheeksi:** etsi sama summa ja päivä luottokorttitilin puolelta. Jos pari löytyy, kirjanpito on kunnossa vaikka nimi näyttäisi tuntemattomalta.

### Tunnetut päällekkäisyydet ja niiden hoito

- **`loans.included_in_tx = 1`** → erä näkyy jo tapahtumissa. Älä lisää sitä erikseen mihinkään summaan.
- **Elisan lasku on erämaksuja, ei liittymämaksu.** 4.9.2026 lasku 180,33 € = iPhone 34,68 + Huawei-mesh 4,13 + Roborock 54,06 + MacBook Pro 87,46. Kategoria `Suoratoisto & liittymät` / `needs` on harhaanjohtava — sisältö on velanlyhennystä.
- **CAT_DEST-arvio** lisätään säästötilin saldoon vain jos tililtä EI ole omaa tiliotedataa. Oma data voittaa aina arvion.
- **Duplikaattihaku** vertaa vain saman tilin sisällä. Sama päivä + sama summa eri tileillä on normaali sisäinen siirto, ja molemmat puolet tarvitaan.
- **Revolutin sijoitustili (v1.13.2).** Menosuunta `Sijoitustilille` / `To Robo portfolio` on `savings`. Paluusuunta — Revolut-rivi jonka kuvaus on pelkkä `Rahanlisäys` ilman lähdettä — on sijoitusten purkua ja kirjataan `Sijoittaminen` / `savings` **plussalla**, jolloin se vähentää säästöä nettona. Neutraalina sama euro laskettiin säästöksi kahdesti (6.7. −200 / 11.8. +200 / 11.8. −209,72). Oikeat rahanlisäykset nimeävät aina lähteensä (`Avoimen pankkitoiminnan lisämaksu`, `Apple Pay:n rahanlisäys kortilla *XXXX`). Arvopaperitilin omaa otetta (`CC…csv`, sarakkeet `Ticker,Type,Quantity…`) **ei tuoda** — se on säästöjen sisäistä liikettä ja laskisi saman rahan uudelleen.
- **Revolutin taskut (kukkarot, v1.23.0).** Kulutus jaetaan taskuihin, joihin on kytketty oma kortti (tyhjä tasku → maksu hylätään, ei fallbackia päätiliin). Konsolidoidussa otteessa kortti EI näy, tasku näkyy omana osionaan (`"<nimi> (EUR)"`). `parseRevolut` tallentaa taskun nimen `viesti`-kenttään: `Revolut · Päivittäistavarat`; päätili = `Revolut`. Rivi-id ei muutu. Siirrot päätililtä taskuun näkyvät molemmissa osioissa samalla kuvauksella `Taskuun EUR <tasku> kohteesta EUR` (−X päätilillä, +X taskussa) → säännöt `taskuun eur` / `taskusta eur` (prioriteetti 30) → `neutral`. Taskun nimi ei saa osua kategoriasääntöön (tarkistettu 30.10.2026: ei osumia).
- **Revolutin konsolidoitu ote on ensisijainen tuontimuoto (v1.25.0).** `consolidated_statement_*.csv` → aina tili `Revolut` (parseCSV ohittaa dialogin tilivalinnan; tiedostonimisääntö tunnistaa `consolidated`). Vain osio `Käyttötilit Tapahtumaotteet` luetaan: Robo-osion rivit (`24.9.2026,WELK,IE000…,0.0434…`) alkavat samalla päivämuodolla ja osuusmäärä luettaisiin euroiksi. Päivä = valmistumispäivä, kun taas `Aloituspäivä`-muodossa ostopäivä (ero 0–4 pv) → `handleCSVImport` pariuttaa Revolut-rivit ennen tuontia: 1) tarkka päivä+summa, 2) aikajärjestyksessä aikaisin vapaa ±6 pv, sama summa, maksunsaaja sama tai toisen alku. Lähin-ensin pariutti toistuvat ostot ristiin (FLEX −17 € 14./17.10. ↔ 16./19.10.). Taskusta nosto `Noston taskusta` → sääntö `noston taskusta` → `neutral`. Testi: `node scripts/test-revolut-konsolidoitu.mjs` (lukee Tiliote/-kansion uusimman otteen; täsmäyttää osioiden Yhteensä-rivit, idempotenssi, päiväsiirtymä). 1.11.2026: kanta + tuonti = 704,05 € = otteen saldot.
- **Kortin laskun maksu tunnistetaan IBANista (v1.18.0).** `CARD_PAYMENT_IBANS` (API `categorize()` ja frontend `categorizeTx()`) → `MobilePay & siirrot` / `neutral` ennen sääntöjä. Frontendissä lisäksi parihaku (`hasCardPaymentPair`: korttitilillä sama summa plussalla ±3 pv) vanhoille riveille joilta viesti puuttuu. Ennen tätä OP Visan maksu oli `Luotot — lyhennys` / `needs`, jolloin kortin korot ja ostot laskettiin kahdesti (2026: 551,46 € liikaa). 10 riviä korjattu kannassa 6.10.2026. Vanhan velan lyhennys ei ole kulutusta — se näkyy velan pienenemisenä.
- **Säästöaste-kortti (v1.19.0, Yhteenveto).** `varallisuusCardHTML` näyttää säästöasteen = (tulot − kulutus) / tulot jakson toteutuneista riveistä sekä rahan lähteet ja käytöt, jotka täsmäävät aina keskenään (jäännös = "Muut siirrot": neutraalit rivit talouden ulkopuolelle, vuokratili, rahoitus). Velan lyhennys ja sijoitukset ovat säästön käyttöä, eivät lisäsäästöä. Syyskuu 2026: säästö 206,90 € ≈ 6 %, säästötileiltä 1 520,49 → luottokortit 1 413,57 + sijoitukset 501,86.
- **`wealthChange()` (v1.18.0).** `wealthChange(start,end)` laskee jakson muutoksen SALDOISTA: säästötilit (kind `savings` + `closed`) + sijoituksiin siirretty (kategoria `Sijoittaminen`, tyypistä riippumatta — myös Säästötili→Nordnet) + luottovelka + käyttötilit. Vanha tapahtumapohjainen säästöaste (`monthSummary().sav`) näkyy rinnalla vertailuna; se laskee panot muttei nostoja (6–9/2026: 2 667 € vs. saldoista −64 €, velka samalla −2 998 €). Lipasnostot pysyvät `neutral`ina — niitä EI muuteta positiivisiksi savings-riveiksi. Budjetit, NWS-jakauma ja Analytiikka käyttävät yhä vanhaa lukua.
- **Positiivinen `savings`-rivi on sallittu ja netotetaan** (`monthSummary`, budjetit, API `/summary`). Älä laske savingsia `Math.abs`illa.
- **Säännöt `kellberg hen` / `kaarlo henri`** osuvat kaikkiin ulosmeneviin siirtoihin näillä nimillä. Tarkista rivi riviltä ennen automaattikorjausta.

- **Vuokratoiminta on erillinen näkymä `app/vuokra.html` (v1.15.0).** Henkilökohtainen näkymä (index.html) suodattaa vuokratilin rivit pois kaikista listoista, kuukausivalitsimesta ja laskureista `ptxs()`-funktiolla — mutta `computeBalances` käyttää yhä koko `txs`:ää, jotta vuokratilin saldo on oikein. Uusi näkymä: yleiskatsaus (kassavirta ennen/jälkeen lyhennysten, kk/vuosi), asunnot (per asunto + tyhjät kuukaudet + ylimääräiset vastikkeet), lainat (pankin "Jäljellä"-luku viestistä), tapahtumat (kohdistus asuntoon). API: `GET /transactions?account=Vuokra`, `PUT /transactions/:id {property_id}`.
- **`transactions.property_id` = Tuottokartan `kayttaja_asunnot.id`** (a1 Riistakatu 15 B 17, a2 Riistakatu 15 B 10, a3 Niiralankatu 19 B 37). Migraatio 008 (ajettu tuotantoon 24.9.2026 — ÄLÄ aja uudelleen, ALTER kaatuu duplicate columniin). Tuonnissa `rentalProperty()` kohdistaa: vastikeviite → lainan tilinumero → osoite viestissä → vuokralaisen nimi. **OP-tuonti tallentaa nyt viitteen `viesti`-kenttään**, koska se on ainoa tapa erottaa saman taloyhtiön kaksi vastiketta. Tuottokartan osoitteet (Riistakatu 15 A 17/A 10, Niiralankatu 17 A 28) ovat väärin, mutta niitä ei korjattu: Fund-trackerin `rental_snapshots` on avainnettu osoitteella.
- **Hold-tila (v1.24.0, migraatio 010 — ajettava kerran).** `accounts.on_hold` (0/1) + `on_hold_since`. Holdissa oleva tili ei tuota tuoreusvaroitusta (`staleAccounts()` ohittaa) eikä bannerin "tiliote tuomatta" -laskuria; saldo, velka ja tapahtumat toimivat normaalisti. Ero `closed`iin: tili on olemassa (esim. lyhennettävä luottokortti), sitä vain ei käytetä. Nappi: Saldot → Datan tuoreus -kortti (⏸ Hold) ja Tilien asetukset (⏸ Hold / ▶ Ota käyttöön). API: `PUT /accounts` päivittää holdin vain jos `on_hold` on bodyssa — vanha frontend ei nollaa sitä. **Hinta:** holdissa olevan luottokortin korko (~25 €/kk OPCreditillä) ja lyhennykset näkyvät vasta kun ote tuodaan; saldo ajelehtii siihen asti.
- **Vuokratili (`Vuokra`, kind `rental`) ja lopetetut tilit (kind `closed`), v1.14.0.** Vuokratilin kaikki rivit ovat `neutral` (API `categorizeRental`, frontend säilyttää) → vuokratulot/-kulut eivät näy henkilökohtaisessa taloudessa. Lainaerät jaetaan splitsillä korkoon ja lyhennykseen OP:n viestistä. Lopetettu tili (Reissusäästötili, suljettu 18.9.2026) ei tuota tuoreusvaroitusta. Yhteinen käyttötili (…1976) EI ole kannassa.
- **Toistuva tilisiirto = sama arkistointitunnus joka kuukausi (OP).** Import antaa samalle id:lle eri päivällä/summalla päiväkohtaisen id:n (`<id>_<YYYY-MM-DD>`). Ennen korjausta vuokratililtä puuttui 6 × 100 € "Asuntosäästö"-riviä (2020–21). Vuokratili täsmää: 31.12.2025 2 521,70 €, 24.9.2026 2 041,91 €, alkusaldo 18.5.2020 3 247,67 €.
- **Käsin syötetyn rivin duplikaattihaku ±3 pv.** Tarkka päivävertailu päästi läpi Spotifyn (pankki 20.6. / käsin 22.6.) ja McDonald'sin (26.8. / 27.8.) → Perus-saldo 30,39 € pankkia pienempi. `findExistingDuplicate` hyväksyy nyt manual/receipt-rivin ±3 pv sisältä, lähin ensin, yksi CSV-rivi per käsin syötetty rivi. Saldon täsmäytys: pankin tiliotteen loppusaldo = `opening_balance + SUM(amount)`; Perus 23.9.2026 = 286,38 €.
- **`GET /transactions` palauttaa KAIKKI rivit.** Aiempi `LIMIT 1000` pudotti vanhimmat rivit frontendistä, kun data ylitti 1 000 riviä (24.9.2026): Perus-saldo näytti 805,32 € liikaa, koska 1.–5.1.2026 rivit puuttuivat summasta. Älä lisää oletusrajaa — saldot lasketaan koko historiasta.

### Takaisinmaksut yhteisistä ostoista (v1.21.0)

- **Netotus kategoriassa.** Kaverilta tullut MobilePay saa oston kategorian ja tyypin **plussalla**: Ravintolat −164,50 + 82,50 + 55 = oma osuus 27 €. `monthSummary` laskee saman tyypin plus- ja miinusrivit yhteen. Ei splitata ostoa `neutral`iin — maksamatta jäänyt osuus katoaisi hiljaa.
- **Sisään tuleva `VIPPS MOBILEPAY` → `— Takaisinmaksu?` / `flag`** (API `categorize()` + frontend `categorizeTx()`). Ennen tätä fallback teki siitä `Palkka ja tulot` / `income` (Kreikka 10/2026: 432,50 € valetuloa). Maksajan nimi on `viesti`-kentässä: `Alkuperäinen maksaja: …`.
- **Plusrivin splitti säilyttää etumerkin** (`expandTx`). Esim. käteistalletus: osa takaisinmaksua (kategoriaan plussalla), osa omaa rahaa (`neutral`).

## Matkat (v1.21.0) — `app/matka.html`

- Taulut: `trips`, `trip_items` (käteinen — ei saldoissa eikä budjeteissa) ja `transactions.trip_id / trip_group / share_group`. Migraatio 009 **ajettu tuotantoon 19.10.2026 — ÄLÄ aja uudelleen** (ALTER kaatuu duplicate columniin).
- Kohdistus on erillinen kenttä, ei kategoria: budjetit ja NWS eivät muutu. Matkalle kuuluvat myös etukäteen maksetut (lennot helmikuussa).
- `trip_group` NULL = arvataan (`autoGroup`): auto → ruoka-kategoriat → liikkuminen → lennot → majoitus → ostokset → tekeminen → muut. Järjestys on tarkoituksellinen: tiemaksu `ATTIKI ODOS` on tiliotteella kahvila, hotellin baari on ruokaa.
- `share_group` = yhteiskulu: saman tunnisteen ostot (−) ja takaisinmaksut (+) netotetaan. Takaisinmaksu ilman omaa ryhmää perii suurimman oston ryhmän.
- API: `GET/POST /trips`, `PUT/DELETE /trips/:id` (poisto vain irrottaa rivit), `GET /trip_items?trip=`, `POST /trip_items`, `PUT/DELETE /trip_items/:id`, `PUT /transactions/:id {trip_id, trip_group, share_group}`.
- Kreikka 2026 (`trip_kreikka_2026`, 9.–18.10.2026): 64 riviä + 3 käteisriviä, oma kulu 2 350,17 € (ilman ostoksia 2 207,37). Jutalle 8.9. maksettu 173,30 € on oletettu majoitukseksi.

### Mahtuuko ostos? (v1.22.0)

- `computeFreeSpend()` laskee palkkajakson vapaan kulutusrahan järjestyksessä: **säästöt ensin** (asetus `settings.savings_target`, tyhjä = 3 jakson keskiarvo) → kiinteät laskut (`FIXED_CATS`: maksetut + "vielä tulossa") → korttivelan `monthly_target` miinus jakson maksut → jo käytetty (muuttuvat needs + wants + rahoitus, myös kortilla) → ruoka & arki loppujaksolle (3 jakson päiväkeskiarvo ilman matkoja ja `Asuminen — remontti`a).
- "Vielä tulossa" = edellisen jakson kiinteän kategorian maksunsaaja, jota ei ole näkynyt tällä jaksolla. Avain on pelkkä maksunsaaja (ei tili), jotta säästötililtä maksettu loppumaksu kuittaa käyttötililtä maksetun erän. Nollatun luottokortin korkoa ei ennusteta.
- Kertalaskelma, ei varauksia. Pääsy: FAB-valikko, Koti-näkymän palkkapäiväkortti, desktopin yläpalkki. Funktion nimi `fitPeriod` — `periodBounds` on jo olemassa (negatiivinen offset).
- Lipas-pyöristys on 4 €/korttimaksu (OP:n säästötavoite); 1–10/2026 keskimäärin ~190 €/kk.
- Lainataulun "Mahtuuko budjettiin?" -kortin liikkumavara voi olla negatiivinen; `eur()` ottaa itseisarvon, joten miinus lisätään erikseen.

### Tilimalli, taskut ja toistuvat maksut (v1.26.0)

- **Kaksi tilimallia** (`settings.account_model`): `single` = laskut ja kulutus samalta käyttötililtä (oletus), `split` = laskutili (`bills_account`, Perus) + kulutustili (`spend_account`, Revolut). Vaihto: Lisää → 🧭 Tilimalli & budjetti. Asetukset ovat `settings`-taulussa avain/arvo-pareina, objektit (`pockets`, `recurring`, `nws_own`) JSON-merkkijonona → **ei migraatiota eikä API-muutosta**. Lue `tm(key)` (oletukset `TM_DEFAULTS`), kirjoita `saveSettingRaw()` — `saveSetting()` pakottaa luvuksi.
- **Ennusteet erikseen.** Laskutili: `saldo − tmUpcomingBills()`, **ei päivätahtia**. Kulutustili: taskukohtainen tahti (`computePockets()`), ennuste alkaa tiliotteen päivästä (`last_import_through`), ei tästä päivästä. Yksitilimallin `computeRunway()`: kaikki aktiiviset käyttötilit, tahti vain muuttuvista menoista (ei `FIXED_CATS`, ei `Asuminen*`, ei matkoja), kiinteät erinä. Ennen v1.26 runway vähensi Revolutin kulutuksen Perus-saldosta ja kertoi jo maksetun vastikkeen jäljellä olevilla päivillä: 12.11.2026 −1 250 € vs. oikea +46 €.
- **Toistuvat maksut** (`detectRecurring()`): 5 edellistä palkkajaksoa, maksunsaaja ≥ 3 jaksossa. Lasku = kerran (tai kiinteästi 2 krt) jaksossa ja päivä ±5; useammin = toistuva osto (ei ennusteen erä). Käyttäjän ratkaisu `recurring.overrides[payeeKey] = bill|ignore|habit` voittaa; uudet erät käsin `recurring.manual` (esim. OP-asuntolaina 505 € 30.11. alkaen). Säästölipas-pyöristykset eivät ole mukana.
- **`payeeKey()`**: numeroita sisältävät sanat ja lopun kaupunki pois. Spotifyn maksunsaaja vaihtui joka kuukausi (`Spotify P42A1F2DD9  Stockholm`), joten tarkka vertailu ei tunnistanut sitä — sama vika oli `fixedKey`:ssä (Mahtuuko laski maksetun Spotifyn yhä tulevaksi). Pelkkä IBAN-maksunsaaja (asuntolainan korko) säilyy sellaisenaan; näytettävä nimi on silloin kategoria (`tmCleanLabel`).
- **Eräpäivä kuukauden päivästä** (`tmDueDates`), ei jakson päivästä: jaksot ovat eri mittaisia (27.11.–23.12. = 26 pv pyhien takia), joten 24. päivän erä ei osu siihen lainkaan ja seuraavaan osuu kahdesti. Kahdesti jaksossa maksettava (OP-rahastot 16. ja 29.) → seuraava maksamaton päivä.
- **Taskut** = Revolutin `viesti`-kentän `Revolut · <tasku>` (v1.23.0). Täyttö per tasku: `/ jakso`, `/ viikko` + viikonpäivä tai `kortiton` (Riennot, ei kulutustahtia). Päätilin saldo = tili − taskut; tulevat viikkotäytöt näytetään päätililtä varattuina. "Tasaa taskut" on pelkkä ehdotus (pienin vaje ensin, alle 5 € ohitetaan) — sovellus ei siirrä rahaa eikä vaadi kuittausta.
- **Kassavirta kaksitilimallissa**: kulutus tileittäin + rahan reitti. Siirto laskutililtä kulutustilille tunnistetaan parista (sama summa vastakkaisella tilillä ±3 pv), korttimaksut `CARD_PAYMENT_IBANS`ista. "Jäi" = tilin muutos jaksossa.
- **Budjettikehys** (`budget_frame`): `fire` (säästö ensin, `invest_target` €/kk), `503020`, `own` (`nws_own`). N/W/S-jakauma näkyy aina; kehys ratkaisee vain tavoiteviivat, korttien tavoitetekstit ja palkkapäivän jaon jäännöksen nimen.
- **Navi**: kaksitilimallissa Taskut korvaa Kategoriat mobiilin alapalkissa (`.tm-split` / `.tm-single`, `applyTmUI()`), Kategoriat on Lisää-valikossa. Mobiilin yläpalkki näyttää "Taskuissa" = kulutustilin saldo.
- **Jakson ennuste ja netto (v1.26.2).** Kesken olevalle palkkajaksolle `tmPeriodForecast()`: loppujakson kulutus = taskujen tahti (split) tai runwayn muuttuvien menojen tahti (single) + tulossa olevat laskut → säästöaste "toteutunut → ennuste" Säästö-kortissa, erittelyssä ja kassavirran ennustelaatikossa. 17.11.2026 toteutunut 40 % näytti hyvältä, vaikka jakso oli päättymässä tileille noin −380 €. Kassavirran **Netto = kassavirta − säästöt − `wealthChange().credit`** = mitä tileille jää; ennen "jää puskuriin +900 €", vaikka 750 € meni OP Visan lyhennykseen.
- **FIRE-mittari = sijoitettu tuloista** (`tmInvestedFromIncome`): vain käyttötileiltä lähteneet `Sijoittaminen`-rivit nostojen jälkeen. Säästötilin kautta kulkevat (Saxo-palautus 616,75 → Säästötili → Nordnet 650 €) näkyvät erikseen "säästöistä ±X €". Ennen 1 048 € vs. oikea 965 €.
- **Vanha kulutustilin ote** (`tmStaleChecking`, > 3 pv): viikkokortti ja kassavirta kertovat sen ("Tiliote tuotu vain Revolut 11.11. asti") eivätkä näytä nollaostoja todellisena.
- Testi: `node scripts/test-tilimalli.js` (12.11.2026 tilanne mallinnettuna).

### Yhteinen kulutuslaskenta `app/kulutus.js` (v1.35.0)

- **Yksi totuus** taskuille, splitien purulle ja kategoriasummille. Sovellus lataa sen `<script src="kulutus.js">`, sähköpostiraportti importtaa (`mail/src/report.js` → `import "../../app/kulutus.js"`, wrangler bundlaa), Claude-skill ajaa raportin `scripts/kulutus.mjs`:llä. Classic-skripti, joka asettaa `globalThis.Kulutus` — toimii sekä selaimessa että ES-moduulin sivuvaikutusimporttina. **Muuta taskulaskentaa vain täällä**, muuten appi, sähköposti ja skill erkanevat.
- **Taskun kategoriat** `settings.pockets[nimi].cats` (D1, JSON). 11.12.2026: Ulkona = Ravintolat, Lounas, Baarit, Kahvilat, Alkoholi · Päivittäistavarat · Arki = Liikkuminen — arki, Terveys, Kauneus ja hyvinvointi, Harrastukset, Liikunta · Muut ostokset/viihde = Ostokset, Kulttuuri ja viihde. Taskujen ulkopuolella: laskut (Asuminen, Suoratoisto & liittymät, Luotot, Vakuutukset) ja **Matkailu — harrastus** (matkat seurataan Matkat-näkymässä). Kortiton Riennot = `{"cadence":"reserve"}`, ei kategorioita.
- **Kohdistus (`attribute`)**: rivi kuuluu korkeintaan yhdelle taskulle. Taskusta maksettu → se tasku (kategoriasta riippumatta). Muualta maksettu (luottokortti, Perus, Säästötili, Revolutin päätili) ja kategoria jonkin taskun listalla → sen taskun **ohi**. Todellinen = taskusta + ohi; budjetin ylitys ja appin palkki lasketaan todellisesta. Takaisinmaksut (+) netottavat ohi-summaa.
- **Ylijäämä Riennoihin** = max(0, taskun saldo − ohi). 11/2026: taskuihin jäi 55 €, mutta Pueblo + Papa Albert 124 € luotolla → oikea ylijäämä Ulkonalle 0.
- **Liikunta** (v1.35.0) erotettiin Harrastuksista ja Matkailusta: Riihimäen kaupunki (uimahalli) ja FLEX; säännöt 18, 209, 346 päivitetty D1:ssä.
- Testit: `node scripts/test-kulutus.mjs` (kohdistus, ylijäämä, splitit, kategoriat) · `node --no-warnings scripts/test-kulutus-cli.mjs` (tiivistetty D1-dumppi = sama raportti kuin koko kanta).

### Rahan reitti `transactions.flow` (v1.36.0, oma·salkku IT5-A86)

- **Kysymys: paljonko UUTTA rahaa meni säästöön?** `type` ei vastaa siihen (sijoitussiirto on Peruksella `savings`, Säästötilillä `neutral`). `flow` kertoo mistä mihin: `new_money` (palkkatililtä sijoituksiin), `salary_to_savings`, `savings_to_invest` / `invest_to_savings`, `savings_to_spend`, `rental_to_invest`, `internal`, `other`. Logiikka vain `api/src/flow.js`:ssä.
- **Tilin rooli** `accounts.flow_role`: Perus + Revolut `salary`, Saasto `savings`, Lipas `reserve` (varaukset, EI säästöä), Vuokra `rental`. Uusi tili ilman roolia ei osallistu. IBAN (`accounts.iban`) tunnistaa siirtoparin vastatilin viestistä.
- **Uusi raha vuodessa** = −Σ new_money + max(0, Σ salary_to_savings + Σ savings_to_spend). Säästötilille palkasta tullut on uutta vain siltä osin kuin sitä ei nostettu kulutukseen; vanhoista säästöistä kulutettu ei vie lukua alle nollan. Siirto säästötililtä sijoituksiin ei ole uutta rahaa.
- Palautus säästötilille netottaa kulutusta vain, jos samalla tilillä on saman summan kulutusrivi ±14 pv; muu tuntematon sisääntulo on `other`. Luoton nosto, joka maksetaan samana päivänä eteenpäin (koti 10.12.2026), on `internal`.
- Käsin: `PUT /transactions/:id {flow}` (lukitsee), `{flow:null}` (takaisin sääntöihin). Backfill: `POST /flows/recompute {year}`. Lukija: oma·salkku (`OMA_TALOUS_DB`, read-only) Tuotto-kortissa. Testi: `node scripts/test-flow.mjs`.

### Tarkistuslista ennen kuin vastaat "mihin raha meni"

0. **Ohita holdissa olevat tilit (`accounts.on_hold = 1`).** Älä huomauta niiden tiliotteen iästä, älä kehota tuomaan niitä äläkä spekuloi puuttuvista ostoista. 31.10.2026 alkaen holdissa: **OP Visa Credit** (`OPCredit` — ei ostoja elokuun 2026 jälkeen, vain korko + tilinhoitomaksu + lyhennys) ja **Finnair Visa** (nollattu). Saldot ja velka lasketaan normaalisti. Jos holdissa olevalle tilille ilmestyy uusi ostorivi tai käyttötililtä lähtee sen laskun maksu, joka ei ole tavallinen lyhennys, mainitse se kerran — muuten ei mitään.
   **"OP Visa" Henrikin puheessa = Perus-tilin debit-kortti** (`PKORTTIMAKSU`-rivit Perus-tilillä), ei OP Visa Credit. Ne ostot ovat Perus-tilin tiliotteessa, eivät puutu mistään.
1. **`MAX(transactions.date)` EI kerro datan tuoreutta.** Tili jolla ei ole ollut tapahtumia (Revolut, säästötili) näyttää täsmälleen samalta kuin tili jonka tiliotetta ei ole tuotu kuukauteen. Ensimmäinen on kunnossa, toinen tekee kaikista luvuista hiljaa liian pieniä. Ainoa luotettava signaali on `accounts.last_import_at` — leima siitä milloin tiliote tuotiin, päivittyy myös kun tiedostossa ei ollut yhtään riviä.
2. Kuinka paljon jaksolla on `neutral`-rivejä? Jos ne ovat suurin erä, kysy mitä ne ovat ennen johtopäätöksiä.
3. Onko jokaisen `neutral`-luottomaksun vastapuoli `accounts`-taulussa? Jos ei → sokea piste.
4. Onko jaksolla `flag`-rivejä kategorisoimatta?

---

## Kriittiset säännöt

1. **Tilin nykysaldo = laskettu, ei opening_balance.** Älä koskaan käytä `accounts.opening_balance` sellaisenaan analyyseissa tai raporteissa. Oikea saldo: `opening_balance + SUM(transactions.amount WHERE account = key)`. Käytä aina LEFT JOIN -kyselyä (ks. BACKLOG — AI-analyysi-kohta).

2. **Ei tokeneita tai secreteja koodissa.** API-avaimet aina ympäristömuuttujina (`wrangler secret put` tai CF Dashboard). `.env` on gitignoressa.
2. **Kuittikuvat resizataan ennen lähetystä** — max 1024px leveys, ~300 KB JPEG. Tehdään client-puolella Canvas API:lla ennen R2-uploadia ja Claude API -kutsua.
3. **budjetti-2.html säilyy koskemattomana** migraation aikana. Se on käytössä rinnalla kunnes uusi app on valmis.
4. **Ei frameworkeja frontendissä.** Vanilla JS, ei npm-riippuvuuksia app/-hakemistossa.
5. **D1-kyselyt Workers-koodissa** — ei suoria D1-kutsuja frontendistä.

## Deploy

| Osa | Miten | Huom |
|-----|-------|------|
| Frontend (`app/`) | **`make push`** — Pages-projekti `oma-talous` on kytketty GitHubiin ja rakentaa itsensä main-pushista | Älä aja `wrangler pages deploy` käsin |
| API (`api/`) | `make deploy-api` | Erillinen, ei lähde pushista |
| D1-migraatiot | `cd api && wrangler d1 execute oma-talous-db --remote --file=migrations/00X_....sql` | Aja ENNEN kuin uusi API-koodi menee tuotantoon |

⚠️ **Repossa ei ole Pages-configia** (`.wrangler/` on gitignoressa, eikä juuressa ole `wrangler.toml`:ia). Siksi `wrangler pages deploy app/` ilman `--project-name`-lippua ei tiedä mihin projektiin `app/` kuuluu ja **tarjoaa uuden projektin luomista** — hyväksyminen veisi buildin uuteen URLiin jota puhelimen PWA ei näe. Hätädeploy on `make deploy-app-force`, jossa nimi on kovakoodattu.

Tuotanto: https://oma-talous.pages.dev · API: https://oma-talous-api.henrikki-kellberg.workers.dev

## Git-workflow

```bash
# Nopea commit + push (käytä Makefileä):
make push m="kuvaava viesti"

# Tai suoraan:
git add -A && git commit -m "viesti" && git push origin main
```

Commit-viestit suomeksi tai englanniksi, lyhyt ja kuvaava.

## Ympäristömuuttujat (Workers)

Aseta `wrangler secret put` -komennolla tai CF Dashboardissa:

```
ANTHROPIC_API_KEY   — Claude API kuittiparsintaan
APP_SECRET          — Bearer token auth (keksi itse, pitkä random string)
```

## Kehitysjärjestys

1. `api/` — D1 schema + Workers API endpointit
2. `scripts/` — migraatio budjetti-2.html JSON:ista D1:een
3. `app/` — PWA frontend, mobile-first

## Testaus

- API: `wrangler dev` (lokaali dev-serveri)
- Frontend: suoraan selaimessa tai `wrangler pages dev app/`
- iPhone: deploy CF Pagesiin → Safari → "Lisää kotinäyttöön"
