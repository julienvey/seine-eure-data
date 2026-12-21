#!/usr/bin/env python3
"""Réanalyse SIM2 de Météo-France : températures et pluie quotidiennes (1958-) sur les mailles
de 8 km autour de la CA Seine-Eure.

Source : data.gouv.fr, jeu « Données changement climatique - SIM quotidienne » (6569b27598256cc583c917a7),
fichiers annuels QUOT_SIM2_<année>.csv.gz (~140 Mo chacun, toute la France), lus en flux.
Sorties :
  public/data/sim2.bin   Int16 little-endian [année][jour 0-365][maille][T×10, pluie×10] ; -32768 = absent
  public/data/sim2-geo.json  mailles (Lambert II étendu, hm) et contours des communes, pour l'animation
  src/data/sim2.json     années gardées et moyennes annuelles (textes de la page)
Usage : python3 scripts/fetch-sim2.py [dossier_cache]
"""
import gzip, io, json, os, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor
from datetime import date
import numpy as np

URL = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/REF_CC/SIM/QUOT_SIM2_%d.csv.gz'
RAC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp/sim2-cache'
PAS = 80  # hm = 8 km
# Fenêtre de mailles (Lambert II étendu, hm) autour de l'agglo (X 4991-5332, Y 24539-24848)
X0, X1, Y0, Y1 = 4920, 5400, 24490, 24970
NA = None
MISSING = -32768


def cellules():
    xs = list(range(X0, X1 + 1, PAS)); ys = list(range(Y0, Y1 + 1, PAS))
    return [(x, y) for y in ys for x in xs]


CELLS = cellules()
IDX = {c: i for i, c in enumerate(CELLS)}


def annee(a):
    """Retourne un tableau (366, nb mailles, 2) pour l'année a."""
    os.makedirs(CACHE, exist_ok=True)
    f = os.path.join(CACHE, f'{a}.npy')
    if os.path.exists(f):
        return a, np.load(f)
    out = np.full((366, len(CELLS), 2), MISSING, dtype=np.int16)
    req = urllib.request.Request(URL % a, headers={'User-Agent': 'seine-eure-data'})
    for essai in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r, gzip.open(r, 'rt') as g:
                head = g.readline().rstrip('\n').split(';')
                ix = {k: head.index(k) for k in ('LAMBX', 'LAMBY', 'DATE', 'PRENEI', 'PRELIQ', 'T')}
                for ln in g:
                    p = ln.split(';')
                    x = int(p[ix['LAMBX']])
                    if x < X0 or x > X1:
                        continue
                    y = int(p[ix['LAMBY']])
                    k = IDX.get((x, y))
                    if k is None:
                        continue
                    d = p[ix['DATE']]
                    j = date(int(d[:4]), int(d[4:6]), int(d[6:])).timetuple().tm_yday - 1
                    t = p[ix['T']]
                    out[j, k, 0] = round(float(t) * 10) if t else MISSING
                    try:
                        out[j, k, 1] = round((float(p[ix['PRENEI']]) + float(p[ix['PRELIQ']])) * 10)
                    except ValueError:
                        pass
            break
        except Exception as e:
            print('essai', essai, a, e, file=sys.stderr)
            if essai == 3:
                raise
    np.save(f, out)
    return a, out


def contours():
    from pyproj import Transformer
    t = Transformer.from_crs(4326, 27572, always_xy=True)
    d = json.load(open(os.path.join(RAC, 'src/data/territoire.json')))
    res = []
    for c in d['communes']:
        g = c['geo']; g = json.loads(g) if isinstance(g, str) else g
        polys = g if isinstance(g[0][0][0], list) else [g]
        anneaux = []
        for poly in polys:
            for ring in poly:
                anneaux.append([[round(v / 100, 1) for v in t.transform(x, y)] for x, y in ring[::2] + [ring[-1]]])
        res.append({'code': c['code'], 'nom': c['nom'], 'r': anneaux})
    return res


def main():
    now = date.today().year
    annees = list(range(1958, now))  # années complètes
    with ProcessPoolExecutor(4) as ex:
        res = dict(ex.map(annee, annees))
    # écarte les années incomplètes (trous)
    garde = [a for a in annees if (res[a][:(366 if a % 4 == 0 and (a % 100 or a % 400 == 0) else 365), :, 0] != MISSING).any(axis=1).all()]
    perdues = sorted(set(annees) - set(garde))
    if perdues:
        print('années incomplètes écartées :', perdues)
    tout = np.stack([res[a] for a in garde])
    os.makedirs(os.path.join(RAC, 'public/data'), exist_ok=True)
    tout.astype('<i2').tofile(os.path.join(RAC, 'public/data/sim2.bin'))
    moy = []
    for a in garde:
        r = res[a]; n = 366 if a % 4 == 0 and (a % 100 or a % 400 == 0) else 365
        t = r[:n, :, 0].astype(float); p = r[:n, :, 1].astype(float)
        t[t == MISSING] = np.nan; p[p == MISSING] = np.nan
        moy.append({'a': a, 't': round(float(np.nanmean(t)) / 10, 2), 'p': round(float(np.nanmean(np.nansum(p, axis=0))) / 10, 1)})
    json.dump({'annees': garde, 'moy': moy}, open(os.path.join(RAC, 'src/data/sim2.json'), 'w'), separators=(',', ':'))
    json.dump({
        'annees': garde, 'pas': PAS, 'cellules': [list(c) for c in CELLS],
        'bbox': [X0 - PAS / 2, Y0 - PAS / 2, X1 + PAS / 2, Y1 + PAS / 2],
        'communes': contours(),
    }, open(os.path.join(RAC, 'public/data/sim2-geo.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print('ok', len(garde), 'années', len(CELLS), 'mailles', tout.nbytes // 1024, 'Ko')


if __name__ == '__main__':
    main()
