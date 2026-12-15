#!/usr/bin/env python3
"""Risque inondation par commune (Géorisques / GASPAR) et crues de l'Eure à Louviers (Hub'Eau) -> src/data/inondation.json
Par commune : r = risques d'inondation reconnus (11, 112, 116), ev = arrêtés de catastrophe naturelle « inondations »
([début, fin, C crue / N remontée de nappe]), azi = atlas des zones inondables ("nom|date"), tri = territoire à risque important,
ppr = plans de prévention [nom, procédure, 1 si en révision, zones, date de modification].
Louviers : maxima mensuels de débit (QIXM, L/s) et de hauteur (HIXM, mm) agrégés par année.
Usage : python3 scripts/fetch-inondation.py   (aucune dépendance ; ~3 min)"""
import json, sys, time, urllib.request, urllib.parse
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/data/inondation.json'
G = 'https://www.georisques.gouv.fr/api/v1/gaspar/'
STATION = 'H438021010'
CODES = [c['code'] for c in json.load(open(ROOT / 'src/data/territoire.json'))['communes']]

def get(url):
    for i in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'seine-eure-data'}), timeout=60) as r:
                return json.load(r)
        except Exception as e:
            print('  retry', url[:100], e, file=sys.stderr); time.sleep(4 * (i + 1))
    raise RuntimeError('échec : ' + url)

def pages(endpoint, code):
    """Toutes les pages d'un endpoint GASPAR (paramètre code_insee)."""
    res, p = [], 1
    while True:
        j = get(f'{G}{endpoint}?code_insee={code}&page_size=100&page={p}')
        res += j.get('data') or []
        if p >= (j.get('total_pages') or 1): return res
        p += 1

import re
def nom_zone(n):  # « Zone bleu » / « zone bleue » selon le plan : on harmonise (minuscules, accord)
    n = n.strip().lower()
    return re.sub(r'\b(bleu|vert)$', r'\1e', n)
iso = lambda d: '-'.join(reversed(d.split('/'))) if d else ''
anciens = json.load(open(OUT)) if OUT.exists() else {}
communes = {}
for code in CODES:
    risques = pages('risques', code)
    r = [x['num_risque'] for e in risques for x in e['risques_detail'] if x['num_risque'] in ('11', '112', '116')]
    ev = [[iso(e['date_debut_evt']), iso(e['date_fin_evt']), 'N' if 'appe' in e['libelle_risque_jo'] else 'C']
          for e in pages('catnat', code) if 'nondation' in e['libelle_risque_jo']]
    azi = [f"{a['libelle_azi'].strip(' ,')}|{iso(a['date_realisation'])}" for a in pages('azi', code)]
    tri = 1 if pages('tri', code) else 0
    ppr = []
    j = get(f'{G}pprn?codeInsee={code}&page_size=100')  # quelques plans par commune au plus
    assert j['totalPages'] <= 1, code
    for p in j['content']:
        ppr.append([p['libPpr'], p['modeleProcedure'], 1 if p['etatRevision'] else 0,
                    ','.join(nom_zone(z['nom']) for z in (p.get('zonageReglementaire') or {}).get('listTypeReg') or []), iso(p['dateModification'])])
    c = {'r': r, 'ev': ev, 'azi': azi, 'tri': tri, 'ppr': ppr}
    if not risques: c['absent'] = 1
    communes[code] = c
    time.sleep(.2)

def hub(grandeur):
    j = get(f'https://hubeau.eaufrance.fr/api/v2/hydrometrie/obs_elab?code_entite={STATION}&grandeur_hydro_elab={grandeur}&size=20000&sort=asc')
    return [(x['date_obs_elab'][:7], int(x['resultat_obs_elab'])) for x in j['data'] if x['resultat_obs_elab'] is not None]
q, h = {}, {}
for m, v in hub('QIXM'):
    if m[:4] not in q or v > q[m[:4]][0]: q[m[:4]] = [v, m]
for m, v in hub('HIXM'):
    if v > h.get(m[:4], -1): h[m[:4]] = v
neuf = {'releve': date.today().isoformat(), 'communes': communes, 'louviers': {'station': STATION, 'debut': int(min(q)), 'q': q, 'h': h}}

# Comparaison avec la version précédente (affichée dans le journal pour repérer un changement de méthode).
vieux = anciens.get('communes', {})
for champ in ('r', 'ev', 'azi', 'tri', 'ppr', 'absent'):
    diff = [c for c in CODES if vieux.get(c, {}).get(champ) != communes[c].get(champ)]
    print(f'{champ} : {len(diff)} communes différentes', diff[:5], file=sys.stderr)
    for c in diff[:3]: print('   ', c, 'avant', vieux.get(c, {}).get(champ), '| après', communes[c].get(champ), file=sys.stderr)
print('Louviers q', anciens.get('louviers', {}).get('q') == q, 'h', anciens.get('louviers', {}).get('h') == h, len(q), 'années', file=sys.stderr)
OUT.write_text(json.dumps(neuf, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
