#!/usr/bin/env python3
"""Zonages du Géoportail de l'Urbanisme -> src/data/urbanisme-zones.json

Source : API Carto du GPU (apicarto.ign.fr/api/gpu/zone-urba, partitions DU_200089456_A = PLUiH, DU_200089456_B = PLUi valant SCoT du secteur de Gaillon,
DU_27382 = Mandeville, DU_27616 = La Saussaye), à télécharger avec curl (&_limit=1000) dans un dossier : A.json, B.json, mandeville.json, saussaye.json.
Sortie : par commune, les hectares exacts de chacune des neuf familles de zones (polygones découpés à la commune), et les polygones de chaque famille (lon/lat, simplifiés à 6 m) pour la carte.
Usage : python3 scripts/fetch-urbanisme-zones.py [dossier]   (pip install shapely pyproj ; dossier par défaut : /tmp/gpu)
"""
import json, os, sys
from pyproj import Transformer
from shapely.geometry import shape, Polygon
from shapely.ops import unary_union, transform
from shapely.validation import make_valid
import warnings; warnings.filterwarnings('ignore')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/gpu'
to93 = Transformer.from_crs(4326, 2154, always_xy=True).transform
to4326 = Transformer.from_crs(2154, 4326, always_xy=True).transform
CLASSES = ['uhab', 'ueco', 'uequ', 'auhab', 'aueco', 'au2', 'agri', 'hameau', 'nat']

def classe(t, lib):
    l = lib.lower()
    if t == 'U':
        if l.startswith('uz') or l.startswith('uy'): return 'ueco'
        if l in ('ue', 'uae'): return 'uequ'
        return 'uhab'
    if t in ('AUc', 'AUs'):
        if l in ('2au', 'au2'): return 'au2'
        if l.startswith('auz'): return 'aueco'
        return 'auhab'  # AU, AUe (équipements), AU1
    if t == 'A': return 'hameau' if l == 'ah' else 'agri'
    if t == 'N': return 'hameau' if l.startswith('nh') else 'nat'
    return None

terr = json.load(open(os.path.join(ROOT, 'src/data/territoire.json')))
urb = json.load(open(os.path.join(ROOT, 'src/data/urbanisme.json')))
gaillon = set(urb['documents']['secteurGaillon'])
autres = urb['documents']['autres']
com93 = {}
for c in terr['communes']:
    g = unary_union([make_valid(Polygon(p[0], p[1:])) for p in c['geo']])
    com93[c['code']] = make_valid(transform(to93, g))

# Communes servies par chaque document
serv = {
    'A': unary_union([g for k, g in com93.items() if k not in gaillon and k not in autres]),
    'B': unary_union([com93[k] for k in gaillon]),
    'mandeville': com93['27382'], 'saussaye': com93['27616'],
}
par_classe = {k: [] for k in CLASSES}
for f, zone in serv.items():
    for x in json.load(open(os.path.join(SRC, f + '.json')))['features']:
        p = x['properties']
        k = classe(p['typezone'], p['libelle'])
        if not k: continue
        g = make_valid(transform(to93, shape(x['geometry'])))
        g = g.intersection(zone)
        if not g.is_empty: par_classe[k].append(g)

# Sans recouvrement entre familles (priorité aux zones à urbaniser, puis urbaines, puis hameaux, puis agri/nat) : un trou ou une superposition de saisie ne compte pas deux fois
ordre = ['au2', 'auhab', 'aueco', 'uhab', 'ueco', 'uequ', 'hameau', 'agri', 'nat']
u, deja = {}, None
for k in ordre:
    g = unary_union([x.buffer(0) for x in par_classe[k]]) if par_classe[k] else Polygon()
    if deja is not None and not g.is_empty: g = g.difference(deja)
    u[k] = g
    deja = g if deja is None else unary_union([deja, g])

communes = {}
for code, cg in com93.items():
    ha = [u[k].intersection(cg).area / 1e4 for k in CLASSES]
    communes[code] = [round(v, 1) for v in ha]

def anneaux(g, tol=6.0):
    g = g.simplify(tol, preserve_topology=True)
    out = []
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        if p.is_empty or p.geom_type != 'Polygon' or p.area < 300: continue
        rs = [p.exterior] + [i for i in p.interiors if Polygon(i).area >= 300]
        out.append([[[round(x, 5), round(y, 5)] for x, y in (to4326(*c) for c in r.coords)] for r in rs])
    return out

out = {
    'releve': urb['releve'],
    'note': "Zonages du Géoportail de l'Urbanisme (API Carto IGN), polygones découpés à chaque commune ; hectares exacts, tracé simplifié à 6 m.",
    'communes': communes,
    'carte': [{'id': k, 'polygones': anneaux(u[k])} for k in CLASSES],
}
dest = os.path.join(ROOT, 'src/data/urbanisme-zones.json')
json.dump(out, open(dest, 'w'), separators=(',', ':'), ensure_ascii=False)
print(dest, os.path.getsize(dest) // 1024, 'Ko', file=sys.stderr)
tot = [sum(v[i] for v in communes.values()) for i in range(9)]
print({k: round(t) for k, t in zip(CLASSES, tot)}, round(sum(tot)), file=sys.stderr)
