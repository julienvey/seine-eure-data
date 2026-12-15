#!/usr/bin/env python3
"""Agrège l'extrait Sirene (scripts/fetch-sirene.py) en src/data/entreprises.json : aucun nom de personne physique,
des comptes par commune, secteur et taille, des créations / fermetures par année, une grille de cellules de 300 m
et la liste des établissements de 50 salariés ou plus appartenant à des personnes morales.
Usage : python3 scripts/build-entreprises.py (nécessite duckdb et pyproj)"""
import json, os, re
import duckdb
from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
X = os.path.join(HERE, 'sirene-extrait')
RELEVE = open(os.path.join(X, 'releve.txt')).read().strip() if os.path.exists(os.path.join(X, 'releve.txt')) else '2026-12-01'
AN_REL = int(RELEVE[:4])
terr = json.load(open(os.path.join(HERE, '..', 'src', 'data', 'territoire.json')))
CODES = [c['code'] for c in terr['communes']]

SECTIONS = {  # division NAF -> section
  **{d: 'A' for d in ['01', '02', '03']}, **{d: 'B' for d in ['05', '06', '07', '08', '09']},
  **{f'{d:02d}': 'C' for d in range(10, 34)}, '35': 'D', **{d: 'E' for d in ['36', '37', '38', '39']},
  **{d: 'F' for d in ['41', '42', '43']}, **{d: 'G' for d in ['45', '46', '47']},
  **{d: 'H' for d in ['49', '50', '51', '52', '53']}, **{d: 'I' for d in ['55', '56']},
  **{d: 'J' for d in ['58', '59', '60', '61', '62', '63']}, **{d: 'K' for d in ['64', '65', '66']}, '68': 'L',
  **{d: 'M' for d in ['69', '70', '71', '72', '73', '74', '75']}, **{d: 'N' for d in ['77', '78', '79', '80', '81', '82']},
  '84': 'O', '85': 'P', **{d: 'Q' for d in ['86', '87', '88']}, **{d: 'R' for d in ['90', '91', '92', '93']},
  **{d: 'S' for d in ['94', '95', '96']}, **{d: 'T' for d in ['97', '98']}, '99': 'U',
}
TR = {'00': (0, 0), '01': (1, 2), '02': (3, 5), '03': (6, 9), '11': (10, 19), '12': (20, 49), '21': (50, 99), '22': (100, 199),
      '31': (200, 249), '32': (250, 499), '41': (500, 999), '42': (1000, 1999), '51': (2000, 4999)}
ORDRE = list(TR)

def joli(nom):
    petits = {'DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'ET', 'D', 'L', 'SUR', 'EN', 'AU', 'AUX', 'A', 'SOUS'}
    def mot(m):
        w = m.group(0)
        if w in petits: return w.lower()
        if not re.search('[AEIOUYÉÈ]', w) or w in {'SAS', 'SARL', 'SASU', 'SCI', 'EURL', 'SA', 'ITM', 'II', 'III', 'IV', 'VI', 'VII'}: return w
        return w[0] + w[1:].lower()
    s = re.sub(r"[A-ZÀ-ÖØ-Ý0-9&]+", mot, nom.strip())
    return s[0].upper() + s[1:]

con = duckdb.connect()
con.execute(f"""create table e as select * from read_csv('{X}/etablissements.csv', all_varchar=true)""")
con.execute(f"""create table u as select * from read_csv('{X}/unites.csv', all_varchar=true)""")
con.execute("""create table t as select e.siret, e.siren, e.codeCommuneEtablissement com,
  e.etatAdministratifEtablissement etat, e.statutDiffusionEtablissement diff,
  try_cast(e.dateCreationEtablissement as date) dc, try_cast(e.dateDebut as date) dd,
  e.trancheEffectifsEtablissement tr, e.activitePrincipaleEtablissement naf,
  try_cast(e.coordonneeLambertAbscisseEtablissement as double) lx, try_cast(e.coordonneeLambertOrdonneeEtablissement as double) ly,
  u.categorieJuridiqueUniteLegale cj, u.denominationUniteLegale nom
  from e left join u using(siren)""")
rows = con.execute("select * from t").fetchall()
cols = [d[0] for d in con.description]
R = [dict(zip(cols, r)) for r in rows]
tf = Transformer.from_crs(2154, 4326, always_xy=True)
def sec(r):
    n = r['naf'] or ''
    return SECTIONS.get(n[:2]) if re.match(r'\d\d\.', n) else None

actifs = [r for r in R if r['etat'] == 'A']
for r in actifs: r['s'] = sec(r)
print('actifs', len(actifs), 'sans section', sum(1 for r in actifs if not r['s']))
FIN = AN_REL - 1  # dernière année civile complète
def bornes(tr): return TR.get(tr, (0, 0))
def empl(r): return r['tr'] in TR and r['tr'] != '00'

out = {'releve': RELEVE, 'communes': {}, 'sections': {}, 'tailles': {}, 'annees': {}, 'employeurs': [], 'cellules': []}
# communes
for c in CODES:
    a = [r for r in actifs if r['com'] == c]
    lo = sum(bornes(r['tr'])[0] for r in a); hi = sum(bornes(r['tr'])[1] for r in a)
    cr = sum(1 for r in R if r['com'] == c and r['dc'] and 2021 <= r['dc'].year <= FIN)
    fe = sum(1 for r in R if r['com'] == c and r['etat'] == 'F' and r['dd'] and 2021 <= r['dd'].year <= FIN)
    out['communes'][c] = {'n': len(a), 'e': sum(1 for r in a if empl(r)), 'lo': lo, 'hi': hi, 'cr': cr, 'fe': fe}
# sections et tailles
for s in sorted({r['s'] for r in actifs if r['s']}):
    a = [r for r in actifs if r['s'] == s]
    out['sections'][s] = {'n': len(a), 'e': sum(1 for r in a if empl(r)), 'lo': sum(bornes(r['tr'])[0] for r in a), 'hi': sum(bornes(r['tr'])[1] for r in a),
                          'cr': sum(1 for r in R if sec(r) == s and r['dc'] and 2021 <= r['dc'].year <= FIN),
                          'fe': sum(1 for r in R if sec(r) == s and r['etat'] == 'F' and r['dd'] and 2021 <= r['dd'].year <= FIN)}
for k in ['NN'] + ORDRE:
    out['tailles'][k] = sum(1 for r in actifs if (r['tr'] or 'NN') == k or (k == 'NN' and r['tr'] not in TR))
# années : créations (EI / autres) et fermetures
for y in range(2000, AN_REL + 1):
    cr = [r for r in R if r['dc'] and r['dc'].year == y]
    out['annees'][y] = {'ei': sum(1 for r in cr if r['cj'] == '1000'), 'so': sum(1 for r in cr if r['cj'] != '1000'),
                        'fe': sum(1 for r in R if r['etat'] == 'F' and r['dd'] and r['dd'].year == y),
                        'stock': sum(1 for r in R if r['dc'] and r['dc'].year <= y and not (r['etat'] == 'F' and r['dd'] and r['dd'].year <= y))}
# cellules de 300 m (coordonnées Lambert 93) : nombre d'établissements actifs et de salariés (milieu de tranche)
cel = {}
for r in actifs:
    if r['lx'] is None: continue
    k = (int(r['lx'] // 300), int(r['ly'] // 300))
    d = cel.setdefault(k, [0, 0]); d[0] += 1; d[1] += sum(bornes(r['tr'])) / 2
for (i, j), (n, sal) in cel.items():
    lon, lat = tf.transform(i * 300 + 150, j * 300 + 150)
    out['cellules'].append([round(lon, 4), round(lat, 4), n, round(sal)])
# grands employeurs : personnes morales seulement, 50 salariés ou plus
for r in actifs:
    if r['tr'] in ('21', '22', '31', '32', '41', '42', '51') and r['cj'] != '1000' and r['nom'] and r['nom'] != '[ND]' and r['diff'] == 'O':
        lon, lat = tf.transform(r['lx'], r['ly']) if r['lx'] else (None, None)
        g = 'pub' if r['cj'].startswith('7') else 'asso' if r['cj'].startswith('92') else 'prive'
        out['employeurs'].append([joli(r['nom']), r['com'], r['s'], r['tr'], g, round(lon, 4) if lon else None, round(lat, 4) if lat else None])
out['employeurs'].sort(key=lambda x: (-ORDRE.index(x[3]), x[0]))
out['enregistres'] = len(R)
out['non_diffusibles'] = sum(1 for r in actifs if r['diff'] == 'P')
out['effectifs_20_49'] = sum(1 for r in actifs if r['tr'] == '12')
json.dump(out, open(os.path.join(HERE, '..', 'src', 'data', 'entreprises.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out['employeurs']), 'employeurs', len(out['cellules']), 'cellules')
print(out['tailles']); print(out['annees'][FIN - 1], out['annees'][FIN], out['annees'][AN_REL])
print({k: (v['n'], v['lo'], v['hi']) for k, v in out['sections'].items()})
