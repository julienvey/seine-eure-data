#!/usr/bin/env python3
"""Évolution des professionnels et établissements de santé 2020-2025 -> src/data/sante-evolution.json (page /sante/).
Source : INSEE, jeu « Évolution du nombre d'équipements et services » (DS_BPE_EVOLUTION, API Melodi), au 1er janvier de 2015, 2020 et 2025,
pour l'agglo (EPCI 200089456), le département de l'Eure (27) et la France métropolitaine (FM). Seuls les types D1xx à D3xx (santé) sont gardés ;
2015 est ignoré : la plupart des professions de santé n'y figurent pas (nomenclature différente).
Usage : python3 scripts/fetch-sante.py   (pip install requests)"""
import csv, io, json, sys, time, zipfile
from datetime import date
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src' / 'data' / 'sante-evolution.json'
EPCI = '200089456'
GEOS = {('EPCI', EPCI): 'agglo', ('DEP', '27'): 'eure', ('FRANCE', 'FM'): 'france'}
S = requests.Session()
S.headers['User-Agent'] = 'seine-eure-data (github.com/julienvey/seine-eure-data)'

def get(url):
    for i in range(5):
        try:
            r = S.get(url, timeout=300); r.raise_for_status(); return r
        except Exception as e:
            print('  retry', url, e, file=sys.stderr); time.sleep(5 * (i + 1))
    raise RuntimeError('échec : ' + url)

z = None
for a in range(date.today().year, date.today().year - 4, -1):
    try:
        r = get(f'https://api.insee.fr/melodi/file/DS_BPE_EVOLUTION/DS_BPE_EVOLUTION_{a}_CSV_FR')
        if r.content[:2] == b'PK': z = r.content; break
    except Exception: pass
if not z: sys.exit('DS_BPE_EVOLUTION introuvable')
zf = zipfile.ZipFile(io.BytesIO(z))
nom = next(n for n in zf.namelist() if n.endswith('_data.csv'))
lec = csv.DictReader(io.TextIOWrapper(zf.open(nom), encoding='utf-8-sig', newline=''), delimiter=';')
types = {}
for r in lec:
    g = GEOS.get((r['GEO_OBJECT'], r['GEO']))
    t = r['FACILITY_TYPE']
    if not g or r['BPE_MEASURE'] != 'FACILITIES' or not (t[0] == 'D' and t[1] in '123'): continue
    if int(r['TIME_PERIOD']) < 2020 or r['OBS_VALUE'] == '': continue
    types.setdefault(t, {}).setdefault(g, {})[r['TIME_PERIOD']] = round(float(r['OBS_VALUE']))
types = dict(sorted(types.items()))
annees = sorted({y for t in types.values() for g in t.values() for y in g})
if len(annees) < 2 or 'D265' not in types or 'agglo' not in types['D265']: sys.exit('relevé incomplet : ' + str(annees))
OUT.write_text(json.dumps({'releve': annees[-1], 'genere': date.today().isoformat(), 'annees': annees, 'types': types}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('écrit', OUT, annees, len(types), 'types')
