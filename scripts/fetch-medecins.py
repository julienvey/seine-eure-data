#!/usr/bin/env python3
"""Positions des médecins généralistes (BPE géolocalisée, INSEE, type D265) -> src/data/medecins.json.
Sert à la recherche par adresse (« médecin le plus proche »). Chaque ligne de la BPE est un lieu d'exercice :
on regroupe les lignes qui ont les mêmes coordonnées (un cabinet = un point, n = nombre de médecins déclarés).
On garde l'Agglo et une marge de ~15 km (Eure et Seine-Maritime), pour que les communes en bordure trouvent
leur vrai médecin le plus proche, même de l'autre côté de la limite.
Usage : python3 scripts/fetch-medecins.py   (pip install requests ; lit ~520 Mo en flux, 2 à 5 min)"""
import json, sys, time
from datetime import date
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
S = requests.Session()
S.headers['User-Agent'] = 'seine-eure-data (github.com/julienvey/seine-eure-data)'
FALLBACK = 'https://static.data.gouv.fr/resources/bpe-base-permanente-des-equipements/20261120-100744/base-permanente-des-equipements-geoptis.csv'
T = json.load(open(ROOT / 'src/data/territoire.json'))
xs = [x for c in T['communes'] for p in c['geo'] for r in p for x, y in r]
ys = [y for c in T['communes'] for p in c['geo'] for r in p for x, y in r]
X0, X1, Y0, Y1 = min(xs) - .22, max(xs) + .22, min(ys) - .14, max(ys) + .14

try:
    page = S.get('https://www.data.gouv.fr/api/1/datasets/bpe-base-permanente-des-equipements/', timeout=60).json()
    urls = sorted(r['url'] for r in page['resources'] if r['url'].endswith('base-permanente-des-equipements-geoptis.csv'))
    url = urls[-1]
except Exception as e:
    print('API data.gouv indisponible, URL connue :', e, file=sys.stderr); url = FALLBACK
print('BPE géolocalisée :', url, file=sys.stderr)

pts, n = {}, 0
for essai in range(4):
    try:
        with S.get(url, stream=True, timeout=300) as r:
            r.raise_for_status()
            pts, n = {}, 0
            for l in r.iter_lines(decode_unicode=True):
                n += 1
                if n == 1: print('en-tête :', l, file=sys.stderr); continue
                f = l.split(';')
                if len(f) < 11 or f[10] != 'D265': continue
                try: x, y = float(f[4]), float(f[5])
                except ValueError: continue
                if not (X0 <= x <= X1 and Y0 <= y <= Y1): continue
                k = (round(x, 5), round(y, 5))
                if k in pts: pts[k][2] += 1
                else: pts[k] = [k[0], k[1], 1, f[0]]
        break
    except Exception as e:
        print('  retry', e, file=sys.stderr); time.sleep(10 * (essai + 1))
else: sys.exit('BPE géolocalisée illisible')
assert n > 1_000_000 and len(pts) > 50, ('colonnes inattendues ?', n, len(pts))
liste = sorted(pts.values(), key=lambda p: (p[3], p[0], p[1]))
out = {'releve': url.split('/')[-2][:4],
       'genere': date.today().isoformat(),
       'note': "Médecins généralistes (type D265 de la BPE géolocalisée, INSEE) : un point par lieu d'exercice, [lon, lat, nombre de médecins, commune INSEE]. Pas de nom ni d'adresse dans la source.",
       'points': liste}
(ROOT / 'src/data/medecins.json').write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
print(len(liste), 'lieux,', sum(p[2] for p in liste), 'médecins ; fichier écrit', file=sys.stderr)
