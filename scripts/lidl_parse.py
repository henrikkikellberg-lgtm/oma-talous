"""Jäsentää Lidl Plus -digikuitit tuoteriveiksi (sama rivimuoto kuin s_etukortti_parse).

Lidlin kuitissa tuoterivin hinta on brutto ja alennukset ("Lidl Plus -säästösi",
"2 kpl 5 eurolla", "ALENNUS 20%", rivikohtainen "Bonuskuponki") tulevat sisennettyinä
rivin alle → vähennetään riviltä, jotta `amount` on maksettu nettohinta.
Kuittitason bonuskuponki (Välisumma/Subtotal-rivin jälkeen) tallennetaan omana
rivinään kind='discount'.
"""
import json
import re
import sys

NUM = r'[−-]?\d+,\d{2}'
ITEM_RE = re.compile(rf'^(\S.*?)\s+({NUM})\s+([A-Z])\s*$')
QTY_RE = re.compile(r'^\s+(\d+(?:,\d+)?)\s*(kg)?\s*x\s+(\d+,\d+)\s*(?:EUR(?:/kg)?)?\s*$')
DISC_RE = re.compile(rf'^\s+(.+?)\s{{2,}}({NUM})\s*$')
RECEIPT_DISC_RE = re.compile(rf'^(\S.*?)\s{{2,}}({NUM})\s*$')


def f(s):
    return round(float(s.replace('−', '-').replace(',', '.')), 3)


def kind_of(name, amount):
    n = name.lower()
    if 'panttipalautus' in n or amount < 0:
        return 'return'
    if 'pantti' in n:
        return 'deposit'
    if 'kassi' in n and ('henkseli' in n or 'muovi' in n or 'paperi' in n or 'recycl' in n):
        return 'bag'
    return 'item'


def parse_receipt(r):
    items, last, after_subtotal, total = [], None, False, None
    for line in r['rows']:
        s = line.strip()
        if re.match(r'^yhteensä\b', s, re.I):
            m = re.search(NUM, s)
            total = f(m.group(0)) if m else None
            break
        if re.match(r'^[-=─]{5,}$', s):
            continue
        if re.match(r'^(välisumma|subtotal)\b', s, re.I):
            after_subtotal = True
            continue
        m = ITEM_RE.match(line)
        if m and not line.startswith(' '):
            amt = f(m.group(2))
            last = dict(name=m.group(1).strip(), amount=amt, gross=amt, kind=kind_of(m.group(1), amt),
                        vat_code=m.group(3), qty=1, unit='kpl')
            items.append(last)
            continue
        m = QTY_RE.match(line)
        if m and last is not None:
            last['qty'] = f(m.group(1))
            last['unit'] = 'kg' if m.group(2) else 'kpl'
            last['unit_price'] = f(m.group(3))
            continue
        m = DISC_RE.match(line)
        if m and last is not None and not after_subtotal:
            d = f(m.group(2))
            last['amount'] = round(last['amount'] + d, 2)
            last['discount'] = round((last.get('discount') or 0) + d, 2)
            last['discount_type'] = (last.get('discount_type') + '+' if last.get('discount_type') else '') + m.group(1).strip()
            continue
        m = RECEIPT_DISC_RE.match(line)
        if m and after_subtotal:
            items.append(dict(name=m.group(1).strip(), amount=f(m.group(2)), kind='discount', qty=1, unit='kpl'))
            continue
        # muu teksti ohitetaan
    for it in items:
        if it['kind'] in ('item', 'deposit', 'bag') and it.get('discount'):
            it['normal_price'] = it['gross']
        if it.get('unit_price') is None and it['qty']:
            it['unit_price'] = round(it['amount'] / it['qty'], 3) if it['kind'] != 'discount' else None
        elif it.get('discount') and it['qty']:
            it['unit_price'] = round(it['amount'] / it['qty'], 3)   # nettoyksikköhinta
        it.pop('gross', None)
        it.pop('vat_code', None)
    return items, total


def main(path):
    d = json.load(open(path))
    out, bad = [], []
    for r in d['receipts']:
        items, total = parse_receipt(r)
        r['total'] = total if total is not None else r.get('total')
        s = round(sum(it['amount'] for it in items), 2)
        if r['total'] is None or abs(s - r['total']) > 0.011:
            bad.append((r['id'], r['ts'][:10], r['total'], s))
        for n, it in enumerate(items, 1):
            out.append(dict(receipt_id=r['id'], line_no=n, **it))
    return d, out, bad


if __name__ == '__main__':
    d, out, bad = main(sys.argv[1])
    print(f'{len(d["receipts"])} kuittia, {len(out)} riviä, täsmäämättömiä {len(bad)}')
    for b in bad:
        print('  EI TÄSMÄÄ', b)
