# Récupère les résultats électoraux des communes de l'agglo et écrit src/data/elections.json.
# Source : « Données des élections agrégées » (data.gouv.fr, d'après le ministère de l'Intérieur),
# résultats par bureau de vote depuis 1999, au format Parquet.
# DuckDB lit les fichiers Parquet à distance et ne télécharge que les morceaux utiles.
# Lancé par GitHub Actions. Les résultats passés ne changent pas : le script ne refait le travail que si
# src/data/elections.json est absent ou vide, ou si REFRESH_ELECTIONS=1 est défini.

import json
import os
import sys
import urllib.request
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src' / 'data' / 'elections.json'
TERRITOIRE = ROOT / 'src' / 'data' / 'territoire.json'
DATASET = 'https://www.data.gouv.fr/api/1/datasets/donnees-des-elections-agregees/'
PAGE = 'https://www.data.gouv.fr/fr/datasets/donnees-des-elections-agregees/'

# Anciennes communes devenues communes déléguées : leurs résultats d'avant la fusion
# sont ajoutés à ceux de la commune actuelle (source : COG INSEE via @etalab/decoupage-administratif).
ANCIENNES = {
    '27519': '27022',  # Sainte-Barbe-sur-Gaillon -> Le Val d'Hazey
    '27687': '27022',  # Vieux-Villez -> Le Val d'Hazey
    '27648': '27412',  # Tostes -> Terres de Bord
    '27651': '27471',  # Tournedos-sur-Seine -> Porte-de-Seine
    '27058': '27676',  # Bernières-sur-Seine -> Les Trois Lacs
    '27647': '27676',  # Tosny -> Les Trois Lacs
    '27211': '27191',  # Écardenville-sur-Eure -> Clef Vallée d'Eure
    '27250': '27191',  # Fontaine-Heudebourg -> Clef Vallée d'Eure
}


def log(*a):
    print('[elections]', *a, flush=True)


def deja_fait():
    if os.environ.get('REFRESH_ELECTIONS') == '1' or not OUT.exists():
        return False
    try:
        return bool(json.loads(OUT.read_text()).get('elections'))
    except Exception:
        return False


def ressources():
    req = urllib.request.Request(DATASET, headers={'user-agent': 'seine-eure-data (site open data)'})
    with urllib.request.urlopen(req, timeout=60) as r:
        d = json.load(r)
    urls = {}
    for res in d['resources']:
        if (res.get('format') or '').lower() != 'parquet':
            continue
        u = res.get('url') or ''
        if 'candidats_results' in u:
            urls['candidats'] = u
        elif 'general_results' in u:
            urls['general'] = u
    if len(urls) != 2:
        raise SystemExit(f'ressources Parquet introuvables : {urls}')
    return urls, d.get('last_modified') or d.get('last_update')


def main():
    if deja_fait():
        log('elections.json déjà rempli : rien à faire (REFRESH_ELECTIONS=1 pour forcer).')
        return
    codes = [c['code'] for c in json.loads(TERRITOIRE.read_text())['communes']]
    if not codes:
        raise SystemExit('aucune commune dans territoire.json')
    urls, maj = ressources()
    log('fichiers :', urls)

    con = duckdb.connect()
    if urls['general'].startswith('http'):
        con.execute('INSTALL httpfs; LOAD httpfs;')
    con.execute("CREATE TABLE corr(ancien VARCHAR, actuel VARCHAR)")
    con.executemany('INSERT INTO corr VALUES (?, ?)', [(c, c) for c in codes] + list(ANCIENNES.items()))

    # Code commune INSEE à 5 caractères, quel que soit le format d'origine.
    cc = "('27' || right('000' || trim(code_commune), 3))"
    dep = "trim(code_departement) IN ('27', '027')"

    log('lecture des résultats généraux…')
    con.execute(f"""
        CREATE TABLE gen AS
        SELECT id_election, corr.actuel AS code, code_bv, inscrits, votants, blancs, nuls, exprimes
        FROM read_parquet('{urls['general']}') g JOIN corr ON corr.ancien = {cc}
        WHERE {dep}
    """)
    log('lecture des voix par candidat…')
    con.execute(f"""
        CREATE TABLE cand AS
        SELECT id_election, corr.actuel AS code, no_panneau, nuance, nom, prenom, libelle_abrege_liste, voix
        FROM read_parquet('{urls['candidats']}') c JOIN corr ON corr.ancien = {cc}
        WHERE {dep}
    """)
    # Clé d'un candidat ou d'une liste : sa nuance politique, ou à défaut son nom (présidentielles).
    cle = "coalesce(nullif(trim(nuance), ''), 'NOM:' || upper(trim(coalesce(nom, libelle_abrege_liste, '?'))))"

    log('totaux nationaux et départementaux…')
    nat_gen = con.execute(f"""
        SELECT id_election, {dep} AS eure, sum(inscrits), sum(votants), sum(blancs), sum(nuls), sum(exprimes)
        FROM read_parquet('{urls['general']}') GROUP BY ALL
    """).fetchall()
    nat_cand = con.execute(f"""
        SELECT id_election, {dep} AS eure, {cle} AS k, sum(voix)
        FROM read_parquet('{urls['candidats']}') GROUP BY ALL
    """).fetchall()
    noms = dict(con.execute(f"""
        SELECT {cle}, any_value(trim(coalesce(prenom, '') || ' ' || coalesce(nom, ''))) FROM cand
        WHERE nuance IS NULL OR trim(nuance) = '' GROUP BY 1
    """).fetchall())

    elections = {}

    def el(i):
        return elections.setdefault(i, {'id': i, 'communes': {}, 'eure': None, 'france': None})

    def bloc_vide():
        return {'inscrits': 0, 'votants': 0, 'blancs': 0, 'nuls': 0, 'exprimes': 0, 'voix': {}}

    for i, eure, ins, vot, bl, nu, ex in nat_gen:
        e = el(i)
        tot = {'inscrits': ins, 'votants': vot, 'blancs': bl, 'nuls': nu, 'exprimes': ex, 'voix': {}}
        if eure:
            e['eure'] = tot
        if e['france'] is None:
            e['france'] = bloc_vide()
        for k in ('inscrits', 'votants', 'blancs', 'nuls', 'exprimes'):
            e['france'][k] += tot[k] or 0
    for i, eure, k, v in nat_cand:
        e = el(i)
        if eure and e['eure'] is not None:
            e['eure']['voix'][k] = e['eure']['voix'].get(k, 0) + (v or 0)
        e['france']['voix'][k] = e['france']['voix'].get(k, 0) + (v or 0)

    for i, code, nbv, ins, vot, bl, nu, ex in con.execute("""
        SELECT id_election, code, count(DISTINCT code_bv), sum(inscrits), sum(votants), sum(blancs), sum(nuls), sum(exprimes)
        FROM gen GROUP BY ALL
    """).fetchall():
        el(i)['communes'][code] = {'bureaux': nbv, 'inscrits': ins, 'votants': vot, 'blancs': bl, 'nuls': nu,
                                   'exprimes': ex, 'voix': {}}
    for i, code, k, v in con.execute(f"SELECT id_election, code, {cle}, sum(voix) FROM cand GROUP BY ALL").fetchall():
        c = el(i)['communes'].get(code)
        if c is not None:
            c['voix'][k] = v or 0
    # Nombre de candidats ou de listes en présence (plusieurs listes peuvent partager la même nuance).
    for i, code, n in con.execute("SELECT id_election, code, count(DISTINCT no_panneau) FROM cand GROUP BY ALL").fetchall():
        c = el(i)['communes'].get(code)
        if c is not None:
            c['candidats'] = n

    # On ne garde que les scrutins où toute l'agglo a voté (les cantonales ne concernaient qu'une partie des communes).
    garde = sorted((e for e in elections.values() if e['communes'] and '_cant_' not in e['id']), key=lambda e: e['id'])
    # Aux municipales, les voix nationales par liste n'ont pas de sens (listes locales, souvent sans nuance).
    for e in garde:
        if '_muni_' in e['id']:
            for t in (e['france'], e['eure']):
                if t:
                    t['voix'] = {}
    for e in garde:
        log(f"{e['id']}: {len(e['communes'])} communes, {sum(c['bureaux'] for c in e['communes'].values())} bureaux,"
            f" {len(e['france']['voix'])} nuances/candidats en France")
    toutes = {}
    for e in garde:
        for c in e['communes'].values():
            for k, v in c['voix'].items():
                toutes[k] = toutes.get(k, 0) + v
    log('clés rencontrées dans l\'agglo :', ', '.join(sorted(toutes)))

    OUT.write_text(json.dumps({
        'meta': {'source': PAGE, 'majSource': maj, 'note': 'voix par nuance (ou NOM:candidat quand la nuance manque)'},
        'noms': noms,
        'elections': garde,
    }, ensure_ascii=False, separators=(',', ':')))
    log(f'{len(garde)} scrutins écrits dans {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} Ko)')


if __name__ == '__main__':
    try:
        main()
    except (Exception, SystemExit) as err:  # une source en panne ne doit pas casser la construction du site
        log('⚠ échec :', err)
        sys.exit(0)
