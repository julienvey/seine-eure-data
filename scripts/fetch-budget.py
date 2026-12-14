# Récupère les comptes de l'Agglo Seine-Eure et ceux des agglos de même taille, puis écrit src/data/budget.json.
# Source : « Comptes des groupements à fiscalité propre » de l'OFGL (data.ofgl.fr, jeu ofgl-base-gfp),
# agrégats calculés par l'OFGL à partir des balances comptables de la DGFiP, de 2017 à la dernière année close.
# L'API de l'OFGL coupe parfois les connexions : chaque requête est retentée, et si tout échoue
# on garde le fichier existant sans faire échouer la construction du site.

import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src' / 'data' / 'budget.json'
API = 'https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/ofgl-base-gfp/records?'
PAGE = 'https://data.ofgl.fr/explore/dataset/ofgl-base-gfp/'
SIREN = '200089456'
# Les comptes 2019 de l'agglo sont incomplets dans la base (un tiers des recettes, population absente) : on part de 2020.
DEBUT = 2020
# Agglos de comparaison : communautés d'agglomération de la même strate de population que Seine-Eure (100 000 à 300 000 habitants).
STRATE = 'nat_juridique="CA" and gfp_tranche_population="4" and type_de_budget="Budget principal"'
# Agrégats comparés agglo par agglo (dernières années).
COMPARES = ['Recettes de fonctionnement', 'Dépenses de fonctionnement', 'Frais de personnel', "Dépenses d'équipement",
            'Epargne brute', 'Encours de dette', 'Impôts et taxes', 'Fiscalité reversée']


def log(*a):
    print('[budget]', *a, flush=True)


def q(where, group_by, select):
    rows, off = [], 0
    while True:
        url = API + urllib.parse.urlencode({'where': where, 'group_by': group_by, 'select': select, 'limit': 100, 'offset': off})
        for essai in range(8):
            try:
                req = urllib.request.Request(url, headers={'user-agent': 'seine-eure-data (site open data)'})
                with urllib.request.urlopen(req, timeout=90) as r:
                    d = json.load(r)
                break
            except Exception as e:  # coupures fréquentes côté OFGL
                log('nouvel essai', off, e)
                time.sleep(4 * (essai + 1))
        else:
            raise RuntimeError('API OFGL injoignable')
        rows += d['results']
        off += 100
        if len(d['results']) < 100:
            return rows


an = lambda r: int(r['exer'][:4])


def main():
    se = q(f'siren="{SIREN}"', 'exer,agregat,type_de_budget', 'sum(montant) as m,max(ptot) as p')
    annees = sorted({an(r) for r in se if an(r) >= DEBUT})
    pop = {}
    bp, ba = {}, {}
    for r in se:
        a = an(r)
        if a < DEBUT:
            continue
        if r['p']:
            pop[a] = r['p']
        cible = bp if r['type_de_budget'] == 'Budget principal' else ba
        cible.setdefault(r['agregat'], {})[a] = round(r['m'], 2)
    log('agglo :', annees, len(bp), 'agrégats')

    budgets = {}
    for r in q(f'siren="{SIREN}" and agregat in ("Dépenses totales hors remb","Recettes totales hors emprunts","Encours de dette")',
               'exer,lbudg,type_de_budget,agregat', 'sum(montant) as m'):
        if an(r) < DEBUT:
            continue
        b = budgets.setdefault(r['lbudg'], {'principal': r['type_de_budget'] == 'Budget principal'})
        b.setdefault(r['agregat'], {})[an(r)] = round(r['m'], 2)

    st = q(STRATE + f' and exer>=date\'{DEBUT}\'', 'exer,agregat', 'sum(montant) as m,sum(ptot) as p,count(*) as n')
    popS = {an(r): r['p'] for r in st if r['agregat'] == 'Recettes de fonctionnement'}
    nS = {an(r): r['n'] for r in st if r['agregat'] == 'Recettes de fonctionnement'}
    strate = {}
    for r in st:
        a = an(r)
        if a in popS:
            strate.setdefault(r['agregat'], {})[a] = round(r['m'] / popS[a], 1)

    dern = annees[-1]
    liste = ','.join('"' + x.replace('"', '') + '"' for x in COMPARES)
    agglos = {}
    for r in q(STRATE + f' and exer=date\'{dern}\' and agregat in ({liste})', 'siren,epci_name,agregat', 'sum(montant) as m,max(ptot) as p'):
        g = agglos.setdefault(r['siren'], {'nom': r['epci_name'], 'p': r['p'], 'v': {}})
        g['v'][r['agregat']] = round(r['m'], 0)
    log('agglos comparées :', len(agglos))

    out = {
        'maj': date.today().isoformat(), 'source': PAGE, 'siren': SIREN,
        'annees': annees, 'pop': {str(k): v for k, v in pop.items()},
        'bp': bp, 'ba': ba, 'budgets': budgets,
        'strate': {'label': 'communautés d’agglomération de 100 000 à 300 000 habitants', 'n': nS, 'pop': popS, 'eph': strate},
        'comparaison': {'annee': dern, 'agregats': COMPARES, 'agglos': agglos},
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    log('écrit', OUT, OUT.stat().st_size, 'octets')


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        if OUT.exists():
            log('échec, on garde le fichier existant :', e)
            sys.exit(0)
        raise
