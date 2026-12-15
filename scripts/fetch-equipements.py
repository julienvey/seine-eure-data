#!/usr/bin/env python3
"""Base permanente des équipements (INSEE) -> scripts/bpe/{comptes.txt,trajets.txt,meta.json} puis src/data/equipements.json (via scripts/bpe/build.py).
Remplace le relevé manuel décrit dans scripts/bpe/LISEZMOI.md :
1. comptes par commune : API Melodi de l'INSEE (zip DS_BPE_<année>_CSV_FR, millésime le plus récent disponible) ;
2. trajets en voiture : BPE géolocalisée (data.gouv.fr, CSV de ~520 Mo lu en flux) + serveur public OSRM (même méthode que scripts/bpe/trajets.js).
Usage : python3 scripts/fetch-equipements.py   (pip install requests ; ~5 à 10 min)"""
import csv, io, json, math, re, sys, time, zipfile
from datetime import date
from pathlib import Path
import requests

ICI = Path(__file__).resolve().parent / 'bpe'
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ICI))
S = requests.Session()
S.headers['User-Agent'] = 'seine-eure-data (github.com/julienvey/seine-eure-data)'
CODES = [c['code'] for c in json.load(open(ROOT / 'src/data/territoire.json'))['communes']]

def get(url, **kw):
    for i in range(5):
        try:
            r = S.get(url, timeout=kw.pop('timeout', 120), **kw); r.raise_for_status(); return r
        except Exception as e:
            print('  retry', url[:90], e, file=sys.stderr); time.sleep(5 * (i + 1))
    raise RuntimeError('échec : ' + url)

# --- types et services (définis dans build.py, qu'on réutilise tel quel) ---
src = (ICI / 'build.py').read_text(encoding='utf-8')
ns = {}
exec(src.split('# Si scripts/fetch-equipements.py')[0].replace('ICI = Path(__file__).resolve().parent', 'ICI = None').replace("OUT = ICI.parent.parent / 'src' / 'data' / 'equipements.json'", 'OUT = None'), ns)
LABELS, SERVICES = ns['LABELS'], ns['SERVICES']

# --- 1. comptes (Melodi) ---
annee = None
for a in range(date.today().year, date.today().year - 4, -1):
    try:
        z = get(f'https://api.insee.fr/melodi/file/DS_BPE/DS_BPE_{a}_CSV_FR', timeout=300).content
        if z[:2] == b'PK': annee = a; break
    except Exception: pass
if not annee: sys.exit('BPE Melodi introuvable')
zf = zipfile.ZipFile(io.BytesIO(z))
nom = next(n for n in zf.namelist() if n.endswith('_data.csv'))
txt = io.TextIOWrapper(zf.open(nom), encoding='utf-8-sig', newline='')
lec = csv.DictReader(txt, delimiter=';')
print('BPE', annee, 'colonnes :', lec.fieldnames, file=sys.stderr)
cnt, eure, tot = {}, {}, {}
for r in lec:
    if r.get('GEO_OBJECT') != 'COM' or r.get('BPE_MEASURE') != 'FACILITIES': continue
    code = r['GEO'].split('-')[-1]; t = r['FACILITY_TYPE']; v = int(float(r['OBS_VALUE'] or 0))
    if code in CODES:
        if t == '_T': tot[code] = tot.get(code, 0) + v
        elif t in LABELS: cnt.setdefault(code, {})[t] = cnt.get(code, {}).get(t, 0) + v
    if code.startswith('27') and t in LABELS: eure[t] = eure.get(t, 0) + v
assert len(tot) == len(CODES) and all(cnt.get(c) for c in CODES), 'communes manquantes dans la BPE'

# --- 2. trajets ---
page = get('https://www.data.gouv.fr/api/1/datasets/bpe-base-permanente-des-equipements/').json()
urls = sorted(r['url'] for r in page['resources'] if r['url'].endswith('base-permanente-des-equipements-geoptis.csv'))
if not urls: sys.exit('BPE géolocalisée introuvable')
url = urls[-1]; print('BPE géolocalisée :', url, file=sys.stderr)
rows, n = [], 0
with S.get(url, stream=True, timeout=300) as r:
    r.raise_for_status()
    for l in r.iter_lines(decode_unicode=True):
        n += 1
        if n == 1: print('en-tête :', l, file=sys.stderr); continue
        if l[:2] in ('27', '76'):
            f = l.split(';')
            try: x, y = float(f[4]), float(f[5])
            except ValueError: continue
            if x and y: rows.append((f[0], x, y, f[10]))
print(len(rows), 'équipements géolocalisés (Eure et Seine-Maritime)', file=sys.stderr)
assert len(rows) > 20000 and all(-5 < x < 5 and 48 < y < 51 for _, x, y, _ in rows[:2000]), 'colonnes inattendues'

def hv(a, b):
    k = math.pi / 180
    return 6371 * math.hypot((b[0] - a[0]) * k * math.cos((a[1] + b[1]) / 2 * k), (b[1] - a[1]) * k)
def arr(v):  # arrondi à la JavaScript (demi vers le haut), sans « .0 »
    return str(int(v)) if v == int(v) else repr(v)
pts = {sid: [r for r in rows if r[3] in types] for sid, _, types in SERVICES}
lignes = []
for c in CODES:
    mine = [r for r in rows if r[0] == c]
    m = [r for r in mine if r[3] == 'A129']
    srt = lambda i: sorted(r[i] for r in mine)[len(mine) // 2]
    mid = (srt(1), srt(2))
    if m:
        b = m[0]
        for q in m[1:]:
            if hv((q[1], q[2]), mid) < hv((b[1], b[2]), mid): b = q
        o = (b[1], b[2])
    else: o = mid
    cand, liste = {}, []
    for sid, _, _ in SERVICES:
        vu, a = set(), []
        for p in pts[sid]:
            k = (round(p[1], 4), round(p[2], 4))
            if k not in vu: vu.add(k); a.append((hv(o, (p[1], p[2])), p))
        cand[sid] = sorted(a, key=lambda t: t[0])[:3]
        for d, p in cand[sid]:
            if (p[1], p[2]) not in liste: liste.append((p[1], p[2]))
    coords = ';'.join(f'{x},{y}' for x, y in [o] + liste)
    j = get(f'https://router.project-osrm.org/table/v1/driving/{coords}?sources=0&annotations=duration,distance').json()
    out = []
    for sid, _, _ in SERVICES:
        best = None
        for d, p in cand[sid]:
            i = liste.index((p[1], p[2])) + 1; du = j['durations'][0][i]
            if du is not None and (best is None or du < best[0]): best = (du, j['distances'][0][i], p[0], cand[sid][0][0])
        out.append('-' if not best else '@'.join([arr(math.floor(best[0] / 6 + .5) / 10), arr(math.floor(best[1] / 100 + .5) / 10), best[2], arr(math.floor(best[3] * 10 + .5) / 10)]))
    lignes.append(c + '|' + ','.join(out)); print(c, file=sys.stderr, flush=True); time.sleep(.5)

(ICI / 'comptes.txt').write_text('\n'.join(c + '|' + ' '.join(f'{t}:{v}' for t, v in sorted(cnt[c].items())) for c in CODES) + '\n', encoding='utf-8')
(ICI / 'trajets.txt').write_text('\n'.join(lignes) + '\n', encoding='utf-8')
(ICI / 'meta.json').write_text(json.dumps({'releve': str(annee), 'genere': date.today().isoformat(), 'totaux': tot, 'eure': eure}))
exec(compile(src, str(ICI / 'build.py'), 'exec'), {'__file__': str(ICI / 'build.py'), '__name__': '__main__'})
