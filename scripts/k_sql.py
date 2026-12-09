"""Rakentaa D1-importin K-ryhmän PDF-kuiteista (store_receipts + purchase_items, source='k-plussa').

Käyttö: pdftotext -layout kuitti.pdf → txt-kansio, sitten
        python3 k_sql.py <txt-kansio> <out.sql> [receipts.json]
"""
import json

from product_rules import map_sql
import sys

from k_parse import main as parse_dir
from s_etukortti_sql import q, PRIVATE


def main(src, dst, json_out=None):
    receipts, items, bad = parse_dir(src)
    if bad:
        raise SystemExit(f'Täsmäämättömiä kuitteja: {bad}')
    by_receipt = {}
    for it in items:
        by_receipt.setdefault(it['receipt_id'], []).append(it)
    out = ['-- K-ryhmän kuitit → D1 (generoitu, älä muokkaa käsin)', '']
    for r in receipts:
        date = r['ts'][:10]
        raw = [l for l in r['rows'] if not PRIVATE.search(l)]
        out.append('INSERT OR IGNORE INTO store_receipts (receipt_id,source,ts,date,store,store_code,total,raw_rows) VALUES ('
                   + ','.join(q(x) for x in [r['id'], 'k-plussa', r['ts'], date, r['place'], None, r['total'],
                                              json.dumps(raw, ensure_ascii=False)]) + ');')
        for it in by_receipt.get(r['id'], []):
            out.append('INSERT OR IGNORE INTO purchase_items (receipt_id,line_no,date,store,name,kind,qty,unit,unit_price,amount,normal_price,discount,discount_type,ean) VALUES ('
                       + ','.join(q(x) for x in [r['id'], it['line_no'], date, r['place'], it['name'], it['kind'], it.get('qty'),
                                                  it.get('unit'), it.get('unit_price'), it['amount'], it.get('normal_price'),
                                                  it.get('discount'), it.get('discount_type'), None]) + ');')
    item_names = [it['name'] for it in items if it['kind'] == 'item']
    out += ['', 'UPDATE store_receipts SET transaction_id = (',
            '  SELECT t.id FROM transactions t',
            '  WHERE ABS(t.amount + store_receipts.total) < 0.005',
            "    AND t.date BETWEEN store_receipts.date AND date(store_receipts.date, '+4 day')",
            '    AND t.id NOT IN (SELECT transaction_id FROM store_receipts s2 WHERE s2.transaction_id IS NOT NULL)',
            '  ORDER BY t.date LIMIT 1)',
            "WHERE transaction_id IS NULL AND source = 'k-plussa';", '']
    out += ['', '-- Tuotteiden normalisointi (migraatio 012 ajettava ensin)'] + map_sql(item_names)
    open(dst, 'w').write('\n'.join(out))
    if json_out:
        json.dump(dict(kind='k-plussa-receipts', receipts=receipts), open(json_out, 'w'), ensure_ascii=False, indent=1)
    print(f'{len(receipts)} kuittia, {len(items)} riviä → {dst}')


if __name__ == '__main__':
    main(*sys.argv[1:4])
