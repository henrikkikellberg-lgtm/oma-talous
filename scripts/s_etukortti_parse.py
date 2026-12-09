"""Jäsentää S-Etukortin digitaaliset kassakuitit tuoteriveiksi.

Syöte: s-etukortti-receipts-*.json (receipts[]: id, place, placeCode, ts, total, rows[], alv[])
Tuloste: rivilista (dict), jossa jokaisen kuitin rivisumma täsmää kuitin loppusummaan.

Rivin `amount` on maksettu nettohinta (rivialennukset jo vähennetty). Tasaerien
(TASAERÄ / kampanjanippu) alennus jaetaan alariveille bruttohintojen suhteessa,
jotta tuotekohtainen yksikköhinta on oikea.
"""
import json
import re
import sys

NUM = r'-?\d+,\d+'
ITEM_RE = re.compile(rf'^(\s*)\*?\s*(\d+ \* )?(.+?)\s{{2,}}({NUM})\s*\*?$')
SUBHEAD_RE = re.compile(r'^\s+\*(.+?)\s*\*$')  # bundle sub-item without price
QTY_RE = re.compile(rf'^\s*(-?\d+(?:,\d+)?)\s+(KPL|KG)\s+(\d+,\d+)\s*€/(KPL|KG)(?:\s+({NUM}))?\s*$')
NORM_RE = re.compile(rf'^\s*NORM\.\s+({NUM})\s*$')
DISC_RE = re.compile(rf'^\s+((?:S-Etu )?[A-ZÄÖ]*(?:ALENNUS|KAMPANJA))\b[^*]*?(-?\d+,\d+)\s*$')
EAN_RE = re.compile(r'^\s*\d{8,14}\s*$')
FUEL_RE = re.compile(rf'^\s*\d+\s+(BE|DI|E\d*|BENSIINI|DIESEL)\b(.*?)\s+(\d+,\d+)\s+(\d+,\d+)\s+({NUM})\s*EUR\s*$')
SEP_RE = re.compile(r'^-{10,}$')


def f(s):
    return round(float(s.replace(',', '.')), 3)


def kind_of(name, in_return):
    n = name.upper()
    if in_return or 'PULLOPALAUTUS' in n:
        return 'return'
    if n.startswith('PANTTI'):
        return 'deposit'
    if re.search(r'(MUOVI|PAPERI)KASSI', n):
        return 'bag'
    if n.startswith(('TOIMITUS', 'KERÄILY', 'PAKKAUSMATERIAALIT')):
        return 'service'
    return 'item'


def parse_receipt(r):
    rows = r['rows']
    items = []

    # Polttoaine (ABC-korttiautomaatti)
    for line in rows:
        m = FUEL_RE.match(line)
        if m:
            name = (m.group(1) + m.group(2)).strip()
            items.append(dict(name=name, qty=f(m.group(3)), unit='l', unit_price=f(m.group(4)),
                              amount=f(m.group(5)), kind='fuel'))
            return items

    last = None
    bundle = None       # {'net':…, 'members':[…], 'discount':…}
    in_return = False

    def close_bundle():
        nonlocal bundle
        if not bundle:
            return
        members = [it for it in bundle['members'] if it['kind'] == 'item']
        gross = sum(it['amount'] for it in members)
        disc = bundle['discount']
        if members and disc:
            acc = 0.0
            for i, it in enumerate(members):
                share = round(disc * it['amount'] / gross, 2) if i < len(members) - 1 else round(disc - acc, 2)
                acc += share
                it['normal_price'] = it['amount']
                it['discount'] = share
                it['discount_type'] = 'TASAERÄ'
                it['amount'] = round(it['amount'] + share, 2)
                if it.get('qty'):
                    it['unit_price'] = round(it['amount'] / it['qty'], 3)
        bundle = None

    for line in rows:
        s = line.strip()
        if SEP_RE.match(s) or s.startswith(('YHTEENSÄ', '*YHTEENSÄ', 'VÄLISUMMA')):
            break
        if s == 'PALAUTUS:':
            in_return = True
            continue
        if 'Lisäalennus %' in s:
            continue

        indented = line.startswith(' ')

        m = QTY_RE.match(line)
        if m and last is not None:
            q = f(m.group(1))
            last['qty'] = abs(q) if last['kind'] != 'return' else q
            last['unit'] = m.group(2).lower()
            last['unit_price'] = f(m.group(3))
            if m.group(5) and last.get('amount') is None:
                last['amount'] = f(m.group(5))
            continue
        m = NORM_RE.match(line)
        if m and last is not None:
            last['normal_price'] = f(m.group(1))
            continue
        m = DISC_RE.match(line)
        if m:
            if bundle is not None and indented:
                bundle['discount'] = round(bundle['discount'] + f(m.group(2)), 2)
            elif last is not None:
                last['discount'] = round((last.get('discount') or 0) + f(m.group(2)), 2)
                last['discount_type'] = m.group(1)
            continue
        if EAN_RE.match(line) and last is not None:
            last['ean'] = s
            continue

        # Tasaerän otsikko
        if re.search(r'TASAERÄ', s) and not indented:
            close_bundle()
            m = ITEM_RE.match(line)
            bundle = dict(net=f(m.group(4)) if m else None, members=[], discount=0.0, header=s)
            last = None
            continue

        # Tasaerän alarivi, jossa hinta vain yhden välilyönnin päässä nimestä
        m = re.match(rf'^\s+\*(.+?)\s+({NUM}) ?\*$', line)
        if m and bundle is not None and not ITEM_RE.match(line):
            it = dict(name=m.group(1).strip(), amount=f(m.group(2)), kind=kind_of(m.group(1), False))
            bundle['members'].append(it)
            items.append(it)
            last = it
            continue

        m = SUBHEAD_RE.match(line)
        if m and bundle is not None and not ITEM_RE.match(line):
            it = dict(name=m.group(1).strip(), amount=None, kind=kind_of(m.group(1), False))
            bundle['members'].append(it)
            items.append(it)
            last = it
            continue

        m = ITEM_RE.match(line)
        if m:
            name = m.group(3).strip().lstrip('*').strip()
            if indented and bundle is not None:
                it = dict(name=name, amount=f(m.group(4)), kind=kind_of(name, False))
                bundle['members'].append(it)
            else:
                close_bundle()
                mult = m.group(2)
                it = dict(name=name, amount=f(m.group(4)), kind=kind_of(name, in_return and f(m.group(4)) < 0))
                if mult:
                    it['qty'] = int(mult.split('*')[0])
            items.append(it)
            last = it
            continue
        # Muu teksti (osoite, maksutiedot ym.) ohitetaan

    close_bundle()
    if not items:
        # Muu kuittimuoto (esim. autopesu "LOISTOPESU x 1"): koko kuitti yhtenä rivinä
        m = next((re.match(r'^(.+?) x (\d+)$', l.strip()) for l in rows if re.match(r'^(.+?) x (\d+)$', l.strip())), None)
        items.append(dict(name=m.group(1) if m else (r.get('place') or 'TUNTEMATON'), qty=int(m.group(2)) if m else 1,
                          unit='kpl', amount=r['total'], kind='service'))
    for it in items:
        if it.get('qty') is None:
            it['qty'] = 1
            it.setdefault('unit', 'kpl')
            if it['amount'] is not None and it['kind'] in ('item', 'deposit', 'bag', 'service'):
                it.setdefault('unit_price', it['amount'])
    return items


def main(path):
    d = json.load(open(path))
    out, bad = [], []
    for r in d['receipts']:
        items = parse_receipt(r)
        total = round(sum(it['amount'] or 0 for it in items), 2)
        if abs(total - r['total']) > 0.011:
            bad.append((r['id'], r['place'], r['total'], total))
        for n, it in enumerate(items, 1):
            out.append(dict(receipt_id=r['id'], line_no=n, **it))
    return d, out, bad


if __name__ == '__main__':
    d, out, bad = main(sys.argv[1])
    print(f'{len(d["receipts"])} kuittia, {len(out)} riviä, täsmäämättömiä {len(bad)}')
    for b in bad:
        print('  EI TÄSMÄÄ', b)
