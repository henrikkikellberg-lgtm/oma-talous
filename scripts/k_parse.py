"""Jäsentää K-ryhmän (K-Plussa) PDF-kuitit tuoteriveiksi (sama rivimuoto kuin s_etukortti_parse).

Syöte: pdftotext -layout -tekstitiedostot kansiosta.
K-kuitissa tuoterivin hinta on brutto ja edut tulevat rivin alle loppumiinuksella
("OMA PLUSSA-ETU 4,80-", "- ALENNUS 30 % 1,11-") → vähennetään edeltävältä riviltä.
PLUSSA-TASAERÄ-otsikon alle sisennetyt rivit ovat nippu: nipun etu jaetaan riveille
bruttohintojen suhteessa.
"""
import glob
import json
import os
import re
import sys

NUM = r'\d+,\d{2}'
HDR_RE = re.compile(r'^K\d+\s+M\S+\s+(\d{1,2})[.:](\d{2})\s+(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$')
ITEM_RE = re.compile(rf'^(\s*)(\S.*?)\s{{2,}}({NUM})\s*$')
QTY_RE = re.compile(r'^\s+(\d+(?:,\d+)?)\s+(KPL|KG)\s+(\d+,\d+)\s*€/(KPL|KG)\s*$')
DISC_RE = re.compile(rf'^\s*(.*?)\s{{2,}}({NUM})-\s*$')


def f(s):
    return round(float(s.replace(',', '.')), 3)


def parse_text(text, fname=''):
    lines = text.splitlines()
    store = next((l.strip().strip('*').strip() for l in lines if l.strip()), None)
    ts, body_start = None, 0
    for i, l in enumerate(lines):
        m = HDR_RE.match(l.strip())
        if m:
            hh, mm, d, mo, y = m.groups()
            ts = f'{y}-{int(mo):02d}-{int(d):02d}T{int(hh):02d}:{mm}:00'
            body_start = i + 1
            break
    rows, total = [], None
    for l in lines[body_start:]:
        if re.match(r'^\s*YHTEENSÄ\b', l):
            total = f(re.search(NUM, l).group(0))
            rows.append(l.rstrip())
            break
        if l.strip():
            rows.append(l.rstrip())
    return dict(id=None, place=store, ts=ts, total=total, rows=rows, file=fname)


def kind_of(name):
    n = name.lower()
    if 'pantti' in n:
        return 'deposit'
    if 'kassi' in n and ('muovi' in n or 'paperi' in n):
        return 'bag'
    return 'item'


def apply_discount(targets, d, label):
    gross = sum(t['amount'] for t in targets)
    acc = 0.0
    for i, t in enumerate(targets):
        share = round(d * t['amount'] / gross, 2) if i < len(targets) - 1 else round(d - acc, 2)
        acc += share
        t.setdefault('normal_price', t['amount'])
        t['amount'] = round(t['amount'] + share, 2)
        t['discount'] = round((t.get('discount') or 0) + share, 2)
        t['discount_type'] = (t['discount_type'] + '+' if t.get('discount_type') else '') + label


def parse_receipt(r):
    items, last, bundle = [], None, None
    for line in r['rows']:
        s = line.strip()
        if s.startswith('YHTEENSÄ') or re.match(r'^-{5,}$', s):
            continue
        if 'TASAERÄ' in s and not re.search(rf'{NUM}-?$', s):
            bundle = dict(header=s, members=[])
            last = None
            continue
        m = QTY_RE.match(line)
        if m and last is not None:
            last['qty'] = f(m.group(1))
            last['unit'] = m.group(2).lower()
            last['unit_price'] = f(m.group(3))
            continue
        m = DISC_RE.match(line)
        if m:
            d = -f(m.group(2))
            label = m.group(1).strip(' -') or 'ALENNUS'
            if bundle and bundle['members']:
                apply_discount([t for t in bundle['members'] if t['kind'] == 'item'], d, label)
                bundle = None
            elif last is not None:
                apply_discount([last], d, label)
            continue
        m = ITEM_RE.match(line)
        if m:
            indented, name, amt = bool(m.group(1)), m.group(2).strip(), f(m.group(3))
            if bundle is not None and not indented:
                bundle = None
            it = dict(name=name, amount=amt, kind=kind_of(name), qty=1, unit='kpl')
            items.append(it)
            if bundle is not None:
                bundle['members'].append(it)
            last = it
            continue
    for it in items:
        if it.get('unit_price') is None or it.get('discount'):
            it['unit_price'] = round(it['amount'] / it['qty'], 3) if it['qty'] else None
    return items


def load_dir(path):
    out = []
    for fn in sorted(glob.glob(os.path.join(path, '*.txt'))):
        r = parse_text(open(fn, encoding='utf-8').read(), os.path.basename(fn))
        # Kuitti-id: kassa + kuittinumero + päivä riittää yksilöimään
        hdr = next((l for l in open(fn, encoding='utf-8').read().splitlines() if HDR_RE.match(l.strip())), '')
        kassa_kuitti = re.sub(r'[^A-Za-z0-9/]', '', ' '.join(hdr.split()[:2])).replace('/', '-')
        r['id'] = f"k_{re.sub(r'[^a-z0-9]+', '-', (r['place'] or '').lower().replace('ä', 'a').replace('ö', 'o')).strip('-')}_{r['ts'][:10]}_{kassa_kuitti}"
        out.append(r)
    return out


def main(path):
    receipts = load_dir(path)
    out, bad = [], []
    for r in receipts:
        items = parse_receipt(r)
        s = round(sum(i['amount'] for i in items), 2)
        if r['total'] is None or abs(s - r['total']) > 0.011:
            bad.append((r['file'], r['total'], s))
        for n, it in enumerate(items, 1):
            out.append(dict(receipt_id=r['id'], line_no=n, **it))
    return receipts, out, bad


if __name__ == '__main__':
    receipts, out, bad = main(sys.argv[1])
    print(f'{len(receipts)} kuittia, {len(out)} riviä, täsmäämättömiä {len(bad)}')
    for b in bad:
        print('  EI TÄSMÄÄ', b)
    if len(sys.argv) > 2:
        json.dump(dict(kind='k-plussa-receipts', receipts=receipts), open(sys.argv[2], 'w'), ensure_ascii=False, indent=1)
