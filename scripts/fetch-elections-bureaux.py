# Résultats électoraux bureau de vote par bureau de vote, pour la carte de la page Élections.
# Deux sources :
#  - les contours des bureaux de vote proposés par data.gouv.fr (« Proposition de contours des bureaux de vote »,
#    tracés d'après les adresses des électeurs du REU : une approximation, qui n'a pas vocation à faire autorité) ;
#  - les mêmes résultats par bureau que scripts/fetch-elections.py (Parquet lu à distance par DuckDB).
# Écrit src/data/bureaux.json (contours) et src/data/elections-bureaux.json (résultats par bureau).
# Seules les communes de plusieurs bureaux sont gardées. Pour un scrutin donné, une commune n'est gardée que si les
# bureaux des résultats sont exactement ceux des contours (les bureaux sont souvent redécoupés d'une année à l'autre :
# sinon le tracé actuel ne correspondrait pas aux voix, la carte garde alors la commune entière).
# Le script ne refait rien si les deux fichiers sont déjà remplis (REFRESH_BUREAUX=1 pour forcer).

import importlib.util
import json
import math
import os
import sys
import urllib.request
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
OUT_GEO = ROOT / 'src' / 'data' / 'bureaux.json'
OUT_RES = ROOT / 'src' / 'data' / 'elections-bureaux.json'
ELECTIONS = ROOT / 'src' / 'data' / 'elections.json'
TERRITOIRE = ROOT / 'src' / 'data' / 'territoire.json'
CONTOURS = 'https://data-pipeline-open.s3.sbg.io.cloud.ovh.net/reu/contours-france-entiere-latest-v2.geojson'
TOLERANCE = 0.00009  # ~10 m : simplification des tracés
DEP = '27'

# On réutilise la table des anciennes communes et la recherche des fichiers Parquet du script des résultats.
spec = importlib.util.spec_from_file_location('fetch_elections', ROOT / 'scripts' / 'fetch-elections.py')
fe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fe)


def log(*a):
    print('[bureaux]', *a, flush=True)


def deja_fait():
    if os.environ.get('REFRESH_BUREAUX') == '1' or not OUT_GEO.exists() or not OUT_RES.exists():
        return False
    try:
        return bool(json.loads(OUT_GEO.read_text()).get('bureaux')) and bool(json.loads(OUT_RES.read_text()).get('elections'))
    except Exception:
        return False


# ---------- Contours : lecture d'une tranche du GeoJSON national (~700 Mo, trié par département) ----------
def plage(debut, fin):
    req = urllib.request.Request(CONTOURS, headers={'Range': f'bytes={debut}-{fin}', 'user-agent': 'seine-eure-data'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read(), r.headers.get('Content-Range')


def departement_a(offset):
    data, _ = plage(offset, offset + 400000)
    m = data.decode('utf-8', 'ignore')
    i = m.find('"codeDepartement": "')
    return m[i + 20:i + 22] if i >= 0 else None


def taille():
    return int(plage(0, 1)[1].split('/')[1])


def debut_departement():
    lo, hi = 0, taille()
    while hi - lo > 200000:
        mid = (lo + hi) // 2
        d = departement_a(mid)
        if d is None or d >= DEP:
            hi = mid
        else:
            lo = mid
    return lo


MARQUE = b'{"type": "Feature"'


def contours():
    codes = {c['code'] for c in json.loads(TERRITOIRE.read_text())['communes']}
    codes |= set(fe.ANCIENNES)
    pos = debut_departement()
    log('départements', DEP, 'à partir de l\'octet', pos)
    buf, features, fini = b'', [], False
    while not fini:
        data, _ = plage(pos, pos + 8_000_000 - 1)
        pos += len(data)
        buf += data
        morceaux = buf.split(MARQUE)
        buf = MARQUE + morceaux[-1]  # le dernier morceau est peut-être incomplet
        for m in morceaux[:-1]:
            if not m.strip():
                continue
            txt = (MARQUE + m).decode('utf-8').rstrip().rstrip(',').rstrip()
            try:
                f = json.loads(txt)
            except ValueError:
                continue  # début coupé en pleine entité (avant le premier bureau du département)
            d = f['properties']['codeDepartement']
            if d > DEP:
                fini = True
                break
            if d == DEP and f['properties']['codeCommune'] in codes:
                features.append(f)
        if len(data) < 8_000_000:
            break
    return features


def dp(pts, tol):
    # Douglas-Peucker sur des coordonnées corrigées de la latitude, itératif.
    # Un anneau est fermé (premier point = dernier) : on le coupe d'abord au point le plus éloigné du départ.
    if pts[0] == pts[-1] and len(pts) > 3:
        m = max(range(1, len(pts) - 1), key=lambda i: (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2)
        return dp(pts[:m + 1], tol)[:-1] + dp(pts[m:], tol)
    k = math.cos(math.radians(pts[0][1]))
    p = [(x * k, y) for x, y in pts]
    garde = [False] * len(p)
    garde[0] = garde[-1] = True
    pile = [(0, len(p) - 1)]
    while pile:
        a, b = pile.pop()
        (ax, ay), (bx, by) = p[a], p[b]
        dx, dy = bx - ax, by - ay
        n = math.hypot(dx, dy) or 1e-12
        dmax, im = 0, None
        for i in range(a + 1, b):
            d = abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / n
            if d > dmax:
                dmax, im = d, i
        if im is not None and dmax > tol:
            garde[im] = True
            pile += [(a, im), (im, b)]
    return [pts[i] for i, g in enumerate(garde) if g]


def anneau(r):
    s = dp([(round(x, 5), round(y, 5)) for x, y in r], TOLERANCE)
    return s if len(s) >= 4 else None


def geometrie(g):
    polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    out = []
    for poly in polys:
        rings = [anneau(r) for r in poly]
        if rings[0]:
            out.append([r for r in rings if r])
    return {'type': 'MultiPolygon', 'coordinates': out}


def main():
    if deja_fait():
        log('fichiers déjà remplis : rien à faire (REFRESH_BUREAUX=1 pour forcer).')
        return
    feats = contours()
    par_commune = {}
    for f in feats:
        p = f['properties']
        par_commune.setdefault(fe.ANCIENNES.get(p['codeCommune'], p['codeCommune']), []).append(f)
    # Communes de plusieurs bureaux seulement ; pour une commune fusionnée, les bureaux de ses anciennes communes comptent ensemble.
    multi = {c: fs for c, fs in par_commune.items() if len(fs) > 1}
    log(f'{len(feats)} bureaux dans les contours, {len(multi)} communes de plusieurs bureaux sur {len(par_commune)}')
    ids = {f['properties']['codeBureauVote']: c for c, fs in multi.items() for f in fs}
    bureaux = [{'id': f['properties']['codeBureauVote'], 'commune': c, 'num': f['properties']['numeroBureauVote'],
                'geo': geometrie(f['geometry'])} for c, fs in sorted(multi.items()) for f in fs]
    log('tracés simplifiés :', sum(len(json.dumps(b['geo'], separators=(',', ':'))) for b in bureaux) // 1024, 'Ko')

    # ---------- Résultats par bureau ----------
    scrutins = [e['id'] for e in json.loads(ELECTIONS.read_text())['elections']]
    urls, maj = fe.ressources()
    con = duckdb.connect()
    if urls['general'].startswith('http'):
        con.execute('INSTALL httpfs; LOAD httpfs;')
    con.execute('CREATE TABLE ids(bv VARCHAR)')
    con.executemany('INSERT INTO ids VALUES (?)', [(i,) for i in ids])
    bv = "('27' || right('000' || trim(code_commune), 3) || '_' || right('0000' || trim(code_bv), 4))"
    dep = "trim(code_departement) IN ('27', '027')"
    # Tous les bureaux de ces communes, pour détecter les bureaux absents des contours (redécoupage).
    communes_ids = {c for c in multi}
    anciens = [a for a, n in fe.ANCIENNES.items() if n in communes_ids]
    con.execute('CREATE TABLE cc(c VARCHAR)')
    con.executemany('INSERT INTO cc VALUES (?)', [(c,) for c in list(communes_ids) + anciens])
    cc = "('27' || right('000' || trim(code_commune), 3))"
    log('lecture des résultats généraux…')
    con.execute(f"""
        CREATE TABLE gen AS SELECT id_election, {cc} AS commune, {bv} AS bv, inscrits, votants, blancs, nuls, exprimes
        FROM read_parquet('{urls['general']}') WHERE {dep} AND {cc} IN (SELECT c FROM cc)
    """)
    log('lecture des voix par candidat…')
    con.execute(f"""
        CREATE TABLE cand AS SELECT id_election, {bv} AS bv, nuance, nom, prenom, libelle_abrege_liste, voix
        FROM read_parquet('{urls['candidats']}') WHERE {dep} AND {cc} IN (SELECT c FROM cc)
    """)
    cle = "coalesce(nullif(trim(nuance), ''), 'NOM:' || upper(trim(coalesce(nom, libelle_abrege_liste, '?'))))"
    res = {}
    commune_de = lambda b: fe.ANCIENNES.get(b.split('_')[0], b.split('_')[0])
    for i, b, ins, vot, bl, nu, ex in con.execute(
            "SELECT id_election, bv, sum(inscrits), sum(votants), sum(blancs), sum(nuls), sum(exprimes) FROM gen GROUP BY ALL").fetchall():
        if i in scrutins:
            res.setdefault(i, {})[b] = [ins, vot, (bl or 0) + (nu or 0), ex, {}]
    for i, b, k, v in con.execute(f"SELECT id_election, bv, {cle}, sum(voix) FROM cand GROUP BY ALL").fetchall():
        if i in res and b in res[i]:
            res[i][b][4][k] = v or 0

    # Un scrutin n'est gardé pour une commune que si ses bureaux sont exactement ceux des contours.
    attendus = {}
    for b, c in ids.items():
        attendus.setdefault(c, set()).add(b)
    elections, stats = {}, []
    for i in sorted(res):
        gardes = {}
        for c, attendu in attendus.items():
            trouves = {b for b in res[i] if commune_de(b) == c}
            if trouves == attendu:
                for b in trouves:
                    gardes[b] = res[i][b]
        if gardes:
            elections[i] = gardes
            stats.append(f"{i}: {len({commune_de(b) for b in gardes})}/{len(attendus)} communes")
    log('communes avec bureaux concordants :', '; '.join(stats))

    OUT_GEO.write_text(json.dumps({
        'meta': {'source': 'https://www.data.gouv.fr/fr/datasets/proposition-de-contours-des-bureaux-de-vote/',
                 'note': 'contours approchés, tracés d\'après les adresses des électeurs'},
        'bureaux': bureaux,
    }, ensure_ascii=False, separators=(',', ':')))
    OUT_RES.write_text(json.dumps({'meta': {'majSource': maj}, 'elections': elections}, ensure_ascii=False, separators=(',', ':')))
    log(f'{len(bureaux)} bureaux ({OUT_GEO.stat().st_size // 1024} Ko), résultats : {OUT_RES.stat().st_size // 1024} Ko')


if __name__ == '__main__':
    try:
        main()
    except (Exception, SystemExit) as err:  # une source en panne ne doit pas casser la construction du site
        log('⚠ échec :', err)
        sys.exit(0)
