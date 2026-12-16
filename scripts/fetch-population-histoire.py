#!/usr/bin/env python3
"""Population des 60 communes depuis 1968 (INSEE, API Melodi) -> src/data/population-histoire.json
Deux jeux de données, géographie des communes au 1er janvier 2026 (donc comparable dans le temps), plus l'Eure et la France métropolitaine pour comparer :
  - DS_RP_SERIE_HISTORIQUE : population, naissances et décès entre deux recensements (1968, 1975, 1982, 1990, 1999, 2007, 2012, 2017, 2023) ;
  - DS_RP_POPULATION_PRINC : population par tranche d'âge (millésimes 2012, 2017 et 2023).
L'API limite le débit : on espace les appels et on réessaie.
Usage : python3 scripts/fetch-population-histoire.py   (pip install requests ; ~10 min)"""
import json, sys, time
from datetime import date
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src' / 'data' / 'population-histoire.json'
CODES = [c['code'] for c in json.load(open(ROOT / 'src/data/territoire.json'))['communes']]
S = requests.Session()
S.headers['User-Agent'] = 'seine-eure-data (github.com/julienvey/seine-eure-data)'
API = 'https://api.insee.fr/melodi/data/'

def obs(ds, code):
    for i in range(8):
        try:
            r = S.get(f'{API}{ds}?GEO=2026-{code}&maxResult=5000', timeout=60)
            if r.ok and r.json().get('observations'): return r.json()['observations']
        except Exception as e:
            print('  retry', ds, code, e, file=sys.stderr)
        time.sleep(2 * (i + 1))
    raise RuntimeError(f'échec : {ds} {code}')

ANNEES = ['1968', '1975', '1982', '1990', '1999', '2007', '2012', '2017', '2023']
AGES = ['2012', '2017', '2023']
TRANCHES = [('m20', 'Y_LT20'), ('a20', 'Y20T64'), ('p65', 'Y_GE65'), ('p80', 'Y_GE80')]

def territoire(geo):
    """Une zone -> {p: populations, n: naissances, d: décès (périodes se terminant en 1975…2023), a: âges [-20, 20-64, 65+, 80+] en 2012, 2017, 2023}."""
    pop, nai, dec, age = {}, {}, {}, {}
    for o in obs('DS_RP_SERIE_HISTORIQUE', geo):
        d, v = o['dimensions'], o['measures']['OBS_VALUE_NIVEAU']['value']
        if d['OCS'] != '_T': continue
        {'POP': pop, 'BRTH': nai, 'DEATH': dec}.get(d['RP_MEASURE'], {})[d['TIME_PERIOD']] = round(v)
    time.sleep(0.4)
    for o in obs('DS_RP_POPULATION_PRINC', geo):
        d, v = o['dimensions'], o['measures']['OBS_VALUE_NIVEAU']['value']
        if d['SEX'] == '_T': age[(d['TIME_PERIOD'], d['AGE'])] = round(v)
    time.sleep(0.4)
    r = {'p': [pop[y] for y in ANNEES], 'n': [nai[y] for y in ANNEES[1:]], 'd': [dec[y] for y in ANNEES[1:]],
         'a': [[age[(y, k)] for _, k in TRANCHES] for y in AGES]}
    assert all(r['p']) and all(v > 0 for a in r['a'] for v in a), f'données incomplètes pour {geo}'
    return r

res = {}
for code in CODES:
    res[code] = territoire('COM-' + code)
    print(code, res[code]['p'][0], res[code]['p'][-1], file=sys.stderr)
out = {'maj': date.today().isoformat(), 'annees': [int(y) for y in ANNEES], 'ages': [int(y) for y in AGES], 'communes': res,
       'eure': territoire('DEP-27'), 'france': territoire('FRANCE-FM')}
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('écrit', OUT, len(CODES), 'communes')
