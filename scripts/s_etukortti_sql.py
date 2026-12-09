"""Rakentaa D1-importin S-Etukortin kuiteista: store_receipts + purchase_items.

Käyttö: python3 build_sql.py <receipts.json> <out.sql>
Idempotentti (INSERT OR IGNORE), joten saman vuoden voi ajaa uudelleen uusilla kuiteilla.
"""
import json

from product_rules import map_sql
import re
import sys

from s_etukortti_parse import parse_receipt

# Maksukortti- ja tunnistetiedot pois raakariveistä
PRIVATE = re.compile(r'\*{4}|APPLEPAY|Autentisointi|Tap\.nro|Varmennus|Kortti:|Sovellus:|Yritys/ala|AUT:|Viite|Bonusostoihin|Jäsennumero')


def q(v):
    if v is None:
        return 'NULL'
    if isinstance(v, (int, float)):
        return repr(round(v, 3))
    return "'" + str(v).replace("'", "''") + "'"


def store_name(r):
    if r['place']:
        return r['place']
    if str(r['id']).startswith('0122150_'):
        return 'S-kaupat verkkokauppa'
    return None


def main(src, dst):
    d = json.load(open(src))
    out = ['-- S-Etukortti digitaaliset kassakuitit → D1 (generoitu, älä muokkaa käsin)',
           f"-- Lähde: {src}, haettu {d.get('fetched', '')}", '']
    for r in d['receipts']:
        date = r['ts'][:10]
        store = store_name(r)
        raw = [l for l in r['rows'] if not PRIVATE.search(l)]
        out.append(
            'INSERT OR IGNORE INTO store_receipts (receipt_id,source,ts,date,store,store_code,total,raw_rows) VALUES ('
            + ','.join(q(x) for x in [r['id'], 's-etukortti', r['ts'], date, store, r['placeCode'], r['total'],
                                       json.dumps(raw, ensure_ascii=False)]) + ');')
        for n, it in enumerate(parse_receipt(r), 1):
            out.append(
                'INSERT OR IGNORE INTO purchase_items (receipt_id,line_no,date,store,name,kind,qty,unit,unit_price,amount,normal_price,discount,discount_type,ean) VALUES ('
                + ','.join(q(x) for x in [r['id'], n, date, store, it['name'], it['kind'], it.get('qty'), it.get('unit'),
                                           it.get('unit_price'), it['amount'], it.get('normal_price'), it.get('discount'),
                                           it.get('discount_type'), it.get('ean')]) + ');')
    item_names = [it['name'] for r in d['receipts'] for it in parse_receipt(r) if it['kind'] == 'item']
    out += ['',
            '-- Linkitä kuitti pankkitapahtumaan: sama summa, kuittipäivä … +4 pv (pankin kirjauspäivä voi laahata).',
            '-- Yhteistilin (S-Pankki) ostot eivät ole oma-talous-kannassa → jäävät NULLiksi.',
            'UPDATE store_receipts SET transaction_id = (',
            '  SELECT t.id FROM transactions t',
            '  WHERE ABS(t.amount + store_receipts.total) < 0.005',
            "    AND t.date BETWEEN store_receipts.date AND date(store_receipts.date, '+4 day')",
            '    AND t.id NOT IN (SELECT transaction_id FROM store_receipts s2 WHERE s2.transaction_id IS NOT NULL)',
            '  ORDER BY t.date LIMIT 1)',
            "WHERE transaction_id IS NULL AND source = 's-etukortti';",
            '']
    out += ['', '-- Tuotteiden normalisointi (migraatio 012 ajettava ensin)'] + map_sql(item_names)
    open(dst, 'w').write('\n'.join(out))
    print(f'{len(d["receipts"])} kuittia → {dst}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
