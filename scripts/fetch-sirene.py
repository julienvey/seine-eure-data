#!/usr/bin/env python3
"""Extrait de la base Sirene (INSEE, fichiers parquet sur data.gouv.fr) les établissements et unités légales
des communes de la CA Seine-Eure, sans télécharger les 2 Go : lecture des seules colonnes utiles par plages
d'octets (HTTP Range). Écrit scripts/sirene-extrait/etablissements.csv et unites.csv (non versionnés).
Usage : python3 scripts/fetch-sirene.py   (nécessite pyarrow et requests ; ~10-20 min)
Puis : python3 scripts/build-entreprises.py -> src/data/entreprises.json"""
import io, json, os, re, sys, time
import requests, pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq, pyarrow.csv as pcsv

BASE = 'https://static.data.gouv.fr/resources/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret/'
API = 'https://www.data.gouv.fr/api/1/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret/'
# Dernier relevé connu, utilisé si l'API data.gouv ne répond pas.
ETAB = BASE + '20261201-075748/stock-stocketablissement-parquet.parquet'
UL = BASE + '20261201-075253/stock-stockunitelegale-parquet.parquet'

def derniers_fichiers():
    """Cherche dans l'API data.gouv les fichiers parquet les plus récents (le chemin contient la date du relevé)."""
    try:
        res = requests.get(API, timeout=60).json()['resources']
        def dernier(fin):
            u = sorted(r['url'] for r in res if r['url'].endswith(fin) and re.search(r'/\d{8}-\d{6}/', r['url']))
            return u[-1] if u else None
        e, u = dernier('stock-stocketablissement-parquet.parquet'), dernier('stock-stockunitelegale-parquet.parquet')
        if e and u: return e, u
    except Exception as ex:
        print('API data.gouv indisponible :', ex, file=sys.stderr)
    return ETAB, UL
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'sirene-extrait'); os.makedirs(OUT, exist_ok=True)
territoire = json.load(open(os.path.join(HERE, '..', 'src', 'data', 'territoire.json')))
CODES = pa.array([c['code'] for c in territoire['communes']])

class Http(io.RawIOBase):
    def __init__(s, u):
        s.u, s.s, s.p = u, requests.Session(), 0
        for _ in range(30):
            try: s.n = int(s.s.head(u, timeout=60, allow_redirects=True).headers['content-length']); break
            except Exception: time.sleep(3)
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def seek(s, o, w=0): s.p = {0: o, 1: s.p + o, 2: s.n + o}[w]; return s.p
    def readinto(s, b):
        if not len(b) or s.p >= s.n: return 0
        e = min(s.n, s.p + len(b)) - 1
        for _ in range(30):
            try:
                r = s.s.get(s.u, headers={'Range': f'bytes={s.p}-{e}'}, timeout=120); r.raise_for_status(); break
            except Exception: time.sleep(3)
        b[:len(r.content)] = r.content; s.p += len(r.content); return len(r.content)

def scan(url, cols, keep, out):
    f = pq.ParquetFile(io.BufferedReader(Http(url), buffer_size=1 << 22))
    tables, t0 = [], time.time()
    for i in range(f.metadata.num_row_groups):
        t = f.read_row_group(i, columns=cols)
        t = t.filter(keep(t))
        if t.num_rows: tables.append(t)
        if i % 20 == 0: print(f'{out} {i}/{f.metadata.num_row_groups} {time.time()-t0:.0f}s', file=sys.stderr, flush=True)
    res = pa.concat_tables(tables)
    pcsv.write_csv(res, os.path.join(OUT, out)); return res

if __name__ == '__main__':
    ETAB, UL = derniers_fichiers()
    releve = re.search(r'/(\d{4})(\d{2})(\d{2})-\d{6}/', ETAB)
    print('Relevé :', ETAB, file=sys.stderr)
    cols = ['siren', 'siret', 'dateCreationEtablissement', 'trancheEffectifsEtablissement', 'anneeEffectifsEtablissement',
            'etablissementSiege', 'codeCommuneEtablissement', 'coordonneeLambertAbscisseEtablissement',
            'coordonneeLambertOrdonneeEtablissement', 'dateDebut', 'etatAdministratifEtablissement', 'enseigne1Etablissement',
            'denominationUsuelleEtablissement', 'activitePrincipaleEtablissement', 'nomenclatureActivitePrincipaleEtablissement',
            'caractereEmployeurEtablissement', 'statutDiffusionEtablissement']
    e = scan(ETAB, cols, lambda t: pc.is_in(t['codeCommuneEtablissement'], CODES), 'etablissements.csv')
    sir = e['siren'].unique()
    ul = ['siren', 'denominationUniteLegale', 'sigleUniteLegale', 'categorieJuridiqueUniteLegale', 'trancheEffectifsUniteLegale',
          'activitePrincipaleUniteLegale', 'statutDiffusionUniteLegale', 'economieSocialeSolidaireUniteLegale', 'categorieEntreprise',
          'dateCreationUniteLegale', 'etatAdministratifUniteLegale']
    scan(UL, ul, lambda t: pc.is_in(t['siren'], sir), 'unites.csv')
    open(os.path.join(OUT, 'releve.txt'), 'w').write('-'.join(releve.groups()))
