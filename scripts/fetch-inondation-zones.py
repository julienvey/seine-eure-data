#!/usr/bin/env python3
"""Zones réglementées des PPRI (plans de prévention des risques d'inondation) -> src/data/inondation-zones.json

Source : DDTM de l'Eure, jeux « Zone réglementée du PPRI … » publiés sur data.gouv.fr (shapefiles Lambert 93, via atom.geo-ide.developpement-durable.gouv.fr).
Sortie : trois familles de zones (interdiction, constructible sous conditions, hors aléa avec prescriptions), tracées en lon/lat simplifiés à 6 m (la zone jaune n'est pas tracée, seulement comptée),
et par commune : hectares de chaque famille et population (carreaux INSEE de 200 m) vivant dans chaque famille de zone.
Usage : python3 scripts/fetch-inondation-zones.py   (pip install pyshp shapely pyproj)
"""
import glob, io, json, os, shutil, subprocess, sys, zipfile
import shapefile
from pyproj import Transformer
from shapely.geometry import shape, Polygon, box, mapping
from shapely.ops import unary_union
from shapely import transform as _t
import warnings; warnings.filterwarnings('ignore')
from shapely.ops import transform
from shapely.validation import make_valid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATOM = 'https://atom.geo-ide.developpement-durable.gouv.fr/atomArchive/GetResource?id=%s&dataType=dataset'
PLANS = {  # id de l'archive Atom -> identifiant de plan (voir src/lib/inondation.js)
    'eure-aval': '2fd8ec4b-8377-46f8-b8c8-495c1a735736',
    'eure-moy': '09fec35c-e7cb-44b4-b761-93ce54dd886b',
    'iton': 'e092cb5b-a1b8-4573-8866-6d62ba66d8d6',
    'poses': '1c9fa34f-1b19-4bb9-ac11-ab292a736fa2',
    'seine-eure': 'b7fc327e-e4e1-49b6-aca9-a6cc1299a6db',
    'andelle': '58a4d744-ea03-4393-8e04-7231d0a149ee',
}
CACHE = os.environ.get('PPRI_CACHE', '/tmp/ppri')
to93 = Transformer.from_crs(4326, 2154, always_xy=True).transform
to4326 = Transformer.from_crs(2154, 4326, always_xy=True).transform
to3035 = Transformer.from_crs(4326, 3035, always_xy=True).transform

terr = json.load(open(os.path.join(ROOT, 'src/data/territoire.json')))
communes = {}
for c in terr['communes']:
    polys = [Polygon(p[0], p[1:]) for p in c['geo']]
    communes[c['code']] = make_valid(unary_union([make_valid(p) for p in polys]))
com93 = {k: transform(to93, g) for k, g in communes.items()}
agglo = unary_union(list(com93.values()))
zone_de_travail = agglo.buffer(400)

def geom(sh):
    # Les shapefiles de la DDTM ont des anneaux mal orientés ou dégénérés : on prend chaque anneau comme un polygone et on les combine en « ou exclusif » (un trou retire de la surface).
    pts = list(sh.points) + [None]
    parts = list(sh.parts) + [len(sh.points)]
    g = None
    for a, b in zip(parts[:-1], parts[1:]):
        ring = sh.points[a:b]
        if len(ring) < 4: continue
        p = make_valid(Polygon(ring))
        if p.is_empty or p.area < 0.5: continue
        g = p if g is None else g.symmetric_difference(p)
    return g

def charge(plan, aid):
    d = os.path.join(CACHE, plan)
    if not glob.glob(d + '/**/*.shp', recursive=True):
        os.makedirs(d, exist_ok=True)
        z = os.path.join(CACHE, plan + '.zip')
        subprocess.run(['curl', '-sf', '--max-time', '120', '-o', z, ATOM % aid], check=True)
        zipfile.ZipFile(z).extractall(d)
    return glob.glob(d + '/**/*.shp', recursive=True)[0]

# Familles : 03 interdiction (zone rouge ou verte selon le plan), 02 constructible sous prescriptions (bleue), 01 hors aléa avec prescriptions (jaune)
fam = {'03': [], '02': [], '01': []}
par_plan = {}  # plan -> famille -> géométries
for plan, aid in PLANS.items():
    r = shapefile.Reader(charge(plan, aid))
    names = [f[0] for f in r.fields[1:]]
    n = 0
    for sr in r.shapeRecords():
        t = sr.record[names.index('TYPEREG')]
        if t not in fam: continue
        g = geom(sr.shape)
        if g is None: continue
        if not g.intersects(zone_de_travail): continue
        gi = g.intersection(zone_de_travail)
        fam[t].append(gi); par_plan.setdefault(plan, {}).setdefault(t, []).append(gi); n += 1
    print(plan, n, 'zones retenues', file=sys.stderr)
u = {t: unary_union([g.buffer(0.01) for g in gs]) for t, gs in fam.items()}
# Priorité : interdiction > bleue > jaune, sans recouvrement
u['02'] = u['02'].difference(u['03'])
u['01'] = u['01'].difference(u['03']).difference(u['02'])

def anneaux(g, tol=6.0):
    g = g.simplify(tol, preserve_topology=True)
    out = []
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        if p.is_empty or p.geom_type != 'Polygon' or p.area < 600: continue
        rs = [p.exterior] + [i for i in p.interiors if Polygon(i).area >= 600]
        out.append([[ [round(x, 5), round(y, 5)] for x, y in (to4326(*c) for c in r.coords)] for r in rs])
    return out

classes = [{'id': t, 'polygones': anneaux(u[t])} for t in ('03', '02')]
# Même découpage par plan (pour colorer la carte selon le cours d'eau) : chaque plan garde ses zones 03 et 02, sans recouvrement entre familles
par = []
for plan, d in par_plan.items():
    g3 = unary_union([g.buffer(0.01) for g in d.get('03', [])]) if d.get('03') else None
    g2 = unary_union([g.buffer(0.01) for g in d.get('02', [])]) if d.get('02') else None
    if g3 is not None and g2 is not None: g2 = g2.difference(g3)
    par.append({'plan': plan, 'z': [{'id': t, 'polygones': anneaux(g)} for t, g in (('03', g3), ('02', g2)) if g is not None]})

# Hectares par commune
stats = {}
for code, cg in com93.items():
    s = {'ha': round(cg.area / 1e4, 1)}
    for t in ('03', '02', '01'):
        s['z' + t] = round(u[t].intersection(cg).area / 1e4, 1)
    stats[code] = s

# Population (carreaux INSEE 200 m, millésime 2021) : part de chaque carreau recouverte par chaque famille de zone
car = json.load(open(os.path.join(ROOT, 'src/data/carreaux.json')))
t3035to93 = Transformer.from_crs(3035, 2154, always_xy=True).transform
for s in stats.values(): s.update(p=0.0, p03=0.0, p02=0.0, p01=0.0)
for x, y, ind, *_ in car['cells']:
    cell = transform(t3035to93, box(x, y, x + 200, y + 200))
    ctr = cell.centroid
    code = next((k for k, g in com93.items() if g.contains(ctr)), None)
    if not code: continue
    a = cell.area
    st = stats[code]; st['p'] += ind
    for t in ('03', '02', '01'):
        if cell.intersects(u[t]):
            st['p' + t] += ind * u[t].intersection(cell).area / a
for s in stats.values():
    for k in ('p', 'p03', 'p02', 'p01'): s[k] = round(s[k])

out = {
    'releve': '2026-12-15',
    'note': "Zones réglementées des PPRI (DDTM de l'Eure, data.gouv.fr), simplifiées à 6 m ; population = carreaux INSEE de 200 m (Filosofi 2021) au prorata de la surface recouverte.",

    'plans': par,
    'communes': stats,
}
dest = os.path.join(ROOT, 'src/data/inondation-zones.json')
json.dump(out, open(dest, 'w'), separators=(',', ':'), ensure_ascii=False)
print(dest, os.path.getsize(dest) // 1024, 'Ko', file=sys.stderr)
