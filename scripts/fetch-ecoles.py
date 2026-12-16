#!/usr/bin/env python3
"""Écoles, collèges et lycées des 60 communes (Éducation nationale) -> src/data/ecoles.json.
Sources (data.education.gouv.fr, exports JSON de l'API Explore, aussi publiés sur data.gouv.fr) :
  - fr-en-annuaire-education : liste des établissements ouverts, adresse, position, type ;
  - fr-en-ecoles-effectifs-nb_classes : élèves et classes de chaque école, depuis la rentrée 2009 ;
  - fr-en-college-effectifs-niveau-sexe-lv, fr-en-lycee_gt-effectifs-niveau-sexe-lv, fr-en-lycee_pro-effectifs-niveau-sexe-lv : élèves par collège / lycée, depuis la rentrée 2019.
Pièges : dans le fichier des écoles, « code_commune_insee » contient en fait le code postal ; on rattache donc chaque école à sa commune par
l'annuaire (numéro UAI) et, pour les écoles fermées (absentes de l'annuaire), par le nom de la commune. Les lycées polyvalents figurent dans
les fichiers « général et technologique » et « professionnel » avec des élèves différents : on additionne.
Usage : python3 scripts/fetch-ecoles.py   (pip install requests)"""
import json, re, sys, time, unicodedata
from datetime import date
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
S = requests.Session()
S.headers['User-Agent'] = 'seine-eure-data (github.com/julienvey/seine-eure-data)'
B = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/'
T = json.load(open(ROOT / 'src/data/territoire.json'))
NOMS = {c['code']: c['nom'] for c in T['communes']}

def export(ds, where, select=None):
    p = {'where': where, 'limit': -1}
    if select: p['select'] = select
    for i in range(5):
        try:
            r = S.get(B + ds + '/exports/json', params=p, timeout=300); r.raise_for_status(); return r.json()
        except Exception as e:
            print('  retry', ds, e, file=sys.stderr); time.sleep(5 * (i + 1))
    raise RuntimeError('échec : ' + ds)

def nz(s):
    return unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().upper().replace('’', "'").replace('-', ' ').strip()
PAR_NOM = {nz(n): c for c, n in NOMS.items()}

def joli(s):  # « ECOLE MATERNELLE PUBLIQUE JEAN ZAY » -> mise en forme lisible
    s = (s or '').strip()
    if s in ('', '-', 'null'): return ''
    petits = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'sur', 'sous', 'en', 'd', 'l'}
    mots = re.split(r"([ '\-])", s.lower())
    out = [m if (m in petits and i) else m.capitalize() for i, m in enumerate(mots)]
    return ''.join(out)

# --- annuaire : tous les établissements de l'Eure, ouverts ---
ann = export('fr-en-annuaire-education', 'code_departement="027"')
print('annuaire Eure :', len(ann), file=sys.stderr)
assert len(ann) > 400, 'annuaire trop petit'
par_id = {a['identifiant_de_l_etablissement']: a for a in ann}
def commune_de(uai, nom_commune):
    a = par_id.get(uai)
    if a: return a['code_commune'] if a['code_commune'] in NOMS else None
    return PAR_NOM.get(nz(nom_commune))
def fiche(uai):
    a = par_id.get(uai)
    if not a: return {'ouvert': False}
    return {'ouvert': a['etat'] == 'OUVERT', 'lat': a.get('latitude'), 'lon': a.get('longitude'), 'adresse': ' '.join(x for x in [a.get('adresse_1'), a.get('code_postal'), a.get('nom_commune')] if x)}

# --- écoles ---
rows = export('fr-en-ecoles-effectifs-nb_classes', 'code_departement="27"',
              'rentree_scolaire,commune,numero_ecole,denomination_principale,patronyme,secteur,rep,rep_plus,nombre_total_classes,nombre_total_eleves')
annees_e = sorted({r['rentree_scolaire'] for r in rows})
eure_e, eure_cl = {}, {}
ecoles = {}
for r in rows:
    y = r['rentree_scolaire']; eure_e[y] = eure_e.get(y, 0) + int(r['nombre_total_eleves'] or 0); eure_cl[y] = eure_cl.get(y, 0) + int(r['nombre_total_classes'] or 0)
    c = commune_de(r['numero_ecole'], r['commune'])
    if not c: continue
    e = ecoles.setdefault(r['numero_ecole'], {'id': r['numero_ecole'], 'c': c, 'h': {}})
    e['h'][y] = [int(r['nombre_total_eleves'] or 0), int(r['nombre_total_classes'] or 0)]
    e['_d'], e['_p'], e['_s'], e['_r'] = r['denomination_principale'], r['patronyme'], r['secteur'], 2 if r['rep_plus'] in (1, '1') else 1 if r['rep'] in (1, '1') else 0
def type_ecole(d):
    d = (d or '').upper()
    return 'maternelle' if 'MATERNELLE' in d else 'élémentaire' if 'ELEMENTAIRE' in d else 'primaire'
out_e = []
for e in ecoles.values():
    f = fiche(e['id']); a = par_id.get(e['id'])
    nom = (a['nom_etablissement'] if a else None) or (joli(e['_d']) + ' ' + joli(e['_p'])).strip()
    out_e.append({'id': e['id'], 'nom': nom, 'c': e['c'], 'type': type_ecole(e['_d']), 'prive': (e['_s'] or '').upper() == 'PRIVE', 'rep': e['_r'], **f, 'h': dict(sorted(e['h'].items()))})
out_e.sort(key=lambda e: (e['c'], e['nom']))

# --- collèges et lycées ---
def second(ds, champ_code, champ_id, champ_n, where):
    rows = export(ds, where)
    eure, par = {}, {}
    for r in rows:
        y = r['rentree_scolaire']; n = int(r[champ_n] or 0)
        eure[y] = eure.get(y, 0) + n
        a = par_id.get(r[champ_id])
        c = (a['code_commune'] if a else r[champ_code]); c = c if c in NOMS else None   # l'annuaire fait foi (certains fichiers donnent un code postal)
        if not c: continue
        e = par.setdefault(r[champ_id], {'id': r[champ_id], 'c': c, 'd': r['denomination_principale'], 'p': r['patronyme'], 'sec': r['secteur'], 'h': {}})
        e['h'][y] = e['h'].get(y, 0) + n
    return eure, par
eure_c, cols = second('fr-en-college-effectifs-niveau-sexe-lv', 'code_commune', 'numero_college', 'nombre_eleves_total', 'startswith(code_commune, "27")')
eure_g, lyg = second('fr-en-lycee_gt-effectifs-niveau-sexe-lv', 'code_commune', 'numero_lycee', 'nombre_d_eleves', 'startswith(code_commune, "27")')
eure_p, lyp = second('fr-en-lycee_pro-effectifs-niveau-sexe-lv', 'code_commune', 'numero_lycee', 'nombre_d_eleves', 'startswith(code_commune, "27")')

def nom_second(e):
    a = par_id.get(e['id'])
    return (a['nom_etablissement'] if a else None) or (joli(e['d']) + ' ' + joli(e['p'])).strip()
out_c = []
for e in cols.values():
    a = par_id.get(e['id'])
    if a and a['type_etablissement'] != 'Collège': continue   # les lycées déclarent parfois des élèves de 3e « prépa-métiers »
    if not a and not (e['d'] or '').upper().startswith('COLLEGE'): continue
    out_c.append({'id': e['id'], 'nom': nom_second(e), 'c': e['c'], 'prive': (e['sec'] or '').upper() == 'PRIVE', **fiche(e['id']), 'h': dict(sorted(e['h'].items()))})
out_c.sort(key=lambda e: (e['c'], e['nom']))
ly = {}
for voie, d in (('gt', lyg), ('pro', lyp)):
    for e in d.values():
        x = ly.setdefault(e['id'], {'id': e['id'], 'nom': nom_second(e), 'c': e['c'], 'prive': (e['sec'] or '').upper() == 'PRIVE', **fiche(e['id']), 'gt': {}, 'pro': {}})
        x[voie] = dict(sorted(e['h'].items()))
out_l = sorted(ly.values(), key=lambda e: (e['c'], e['nom']))
for x in out_l:
    ys = sorted(set(x['gt']) | set(x['pro']))
    x['h'] = {y: (x['gt'].get(y, 0) + x['pro'].get(y, 0)) for y in ys}

annees = sorted({y for e in out_c + out_l for y in e['h']})
assert out_e and out_c and out_l, 'une catégorie est vide'
assert all(len(e['h']) for e in out_e + out_c + out_l)
out = {
    'releve': annees_e[-1], 'genere': date.today().isoformat(), 'annees_ecoles': annees_e, 'annees_second': annees,
    'ecoles': out_e, 'colleges': out_c, 'lycees': out_l,
    'eure': {'ecoles': dict(sorted(eure_e.items())), 'classes': dict(sorted(eure_cl.items())), 'colleges': dict(sorted(eure_c.items())),
             'lycees': {y: eure_g.get(y, 0) + eure_p.get(y, 0) for y in sorted(set(eure_g) | set(eure_p))}},
}
(ROOT / 'src/data').mkdir(exist_ok=True)
(ROOT / 'src/data/ecoles.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f"{len(out_e)} écoles, {len(out_c)} collèges, {len(out_l)} lycées ; rentrée {annees_e[-1]}", file=sys.stderr)
