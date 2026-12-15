#!/usr/bin/env python3
"""Cartes de crue du territoire à risque important (TRI) de Rouen-Louviers-Austreberthe -> src/data/inondation-crue.json

Source : Géorisques, service WFS « Surface inondable - aléa débordement de cours d'eau » (directive inondation, rapportage 2020),
trois scénarios : fréquent (décennal), moyen (centennal), extrême (rare ou millénal).
Sortie : polygones lon/lat simplifiés à 8 m, découpés autour de l'agglo, et par commune : hectares et habitants (carreaux INSEE de 200 m) concernés par chaque scénario.
Usage : python3 scripts/fetch-inondation-crue.py [dossier de pages GML déjà téléchargées]   (pip install shapely pyproj)
Les pages GML sont nommées <COUCHE>-<STARTINDEX>.gml ; sans dossier, le script les télécharge (georisques.gouv.fr doit être joignable).
"""
import glob, json, os, re, subprocess, sys
import xml.etree.ElementTree as ET
from pyproj import Transformer
from shapely.geometry import Polygon, box
from shapely.ops import unary_union, transform
from shapely.validation import make_valid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BBOX = '49.0799,0.9567,49.3526,1.4183'
SCENARIOS = [  # id, couche, libellé
    ('frequent', 'ALEA_SYNT_01_01FOR_FXX'),
    ('moyen', 'ALEA_SYNT_01_02MOY_FXX'),
    ('extreme', 'ALEA_SYNT_01_04FAI_FXX'),
]
URL = ('https://www.georisques.gouv.fr/services?service=WFS&version=2.0.0&request=GetFeature&typeNames=ms:%s'
       '&srsName=urn:ogc:def:crs:EPSG::4326&bbox=' + BBOX + ',urn:ogc:def:crs:EPSG::4326&STARTINDEX=%d')
GML = '{http://www.opengis.net/gml/3.2}'
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp/crue'
os.makedirs(CACHE, exist_ok=True)

to93 = Transformer.from_crs(4326, 2154, always_xy=True).transform
to4326 = Transformer.from_crs(2154, 4326, always_xy=True).transform
t3035to93 = Transformer.from_crs(3035, 2154, always_xy=True).transform

terr = json.load(open(os.path.join(ROOT, 'src/data/territoire.json')))
com93 = {}
for c in terr['communes']:
    g = unary_union([make_valid(Polygon(p[0], p[1:])) for p in c['geo']])
    com93[c['code']] = transform(to93, g)
agglo = unary_union(list(com93.values()))
zone_de_travail = agglo.buffer(600)

def pages(couche):
    """Chemins des pages GML d'une couche, téléchargées au besoin."""
    i = 0
    while True:
        f = os.path.join(CACHE, '%s-%d.gml' % (couche, i))
        if not os.path.exists(f):
            if glob.glob(os.path.join(CACHE, couche + '-*.gml')) and i > 0 and not os.environ.get('FORCE'):
                break
            subprocess.run(['curl', '-sf', '--retry', '3', '--max-time', '300', '-o', f, URL % (couche, i)], check=True)
        n = len(re.findall(r'<wfs:member>', open(f, encoding='utf-8').read()))
        if n == 0:
            os.remove(f); break
        yield f
        i += 500

def polygones(fichier):
    for _, el in ET.iterparse(fichier):
        if el.tag != GML + 'Polygon': continue
        rings = []
        for pl in el.iter(GML + 'posList'):
            v = [float(t) for t in pl.text.split()]
            rings.append([(v[i + 1], v[i]) for i in range(0, len(v), 2)])  # lat lon -> lon lat
        el.clear()
        if not rings or len(rings[0]) < 4: continue
        p = make_valid(Polygon(transform(to93, Polygon(rings[0])).exterior.coords, [transform(to93, Polygon(r)).exterior.coords for r in rings[1:] if len(r) >= 4]))
        if not p.is_empty and p.intersects(zone_de_travail):
            yield p.intersection(zone_de_travail)

def anneaux(g, tol=8.0):
    g = g.simplify(tol, preserve_topology=True)
    out = []
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        if p.is_empty or p.geom_type != 'Polygon' or p.area < 800: continue
        rs = [p.exterior] + [i for i in p.interiors if Polygon(i).area >= 800]
        out.append([[[round(x, 5), round(y, 5)] for x, y in (to4326(*c) for c in r.coords)] for r in rs])
    return out

union = {}
for sid, couche in SCENARIOS:
    gs = []
    for f in pages(couche):
        gs += list(polygones(f))
    print(sid, couche, len(gs), 'polygones', file=sys.stderr)
    union[sid] = unary_union([g.buffer(0.01) for g in gs])
# Les scénarios sont emboîtés : tout ce qui est inondé par la crue fréquente l'est aussi par la moyenne, puis l'extrême.
union['moyen'] = unary_union([union['moyen'], union['frequent']])
union['extreme'] = unary_union([union['extreme'], union['moyen']])

stats = {c: {'ha': round(g.area / 1e4, 1)} for c, g in com93.items()}
for code, cg in com93.items():
    for sid, _ in SCENARIOS:
        stats[code]['h_' + sid] = round(union[sid].intersection(cg).area / 1e4, 1)

car = json.load(open(os.path.join(ROOT, 'src/data/carreaux.json')))
for s in stats.values():
    s['p'] = 0.0
    for sid, _ in SCENARIOS: s['p_' + sid] = 0.0
for x, y, ind, *_ in car['cells']:
    cell = transform(t3035to93, box(x, y, x + 200, y + 200))
    code = next((k for k, g in com93.items() if g.contains(cell.centroid)), None)
    if not code: continue
    st = stats[code]; st['p'] += ind
    for sid, _ in SCENARIOS:
        if cell.intersects(union[sid]):
            st['p_' + sid] += ind * union[sid].intersection(cell).area / cell.area
for s in stats.values():
    for k in [k for k in s if k.startswith('p')]: s[k] = round(s[k])

out = {
    'releve': '2026-12-15',
    'note': "Surfaces inondables du TRI de Rouen-Louviers-Austreberthe (Géorisques, rapportage 2020), simplifiées à 8 m ; population = carreaux INSEE de 200 m au prorata de la surface recouverte.",
    'scenarios': [{'id': sid, 'polygones': anneaux(union[sid])} for sid, _ in SCENARIOS],
    'communes': {c: s for c, s in stats.items() if s['h_extreme'] > 0 or s['p'] and False},
}
dest = os.path.join(ROOT, 'src/data/inondation-crue.json')
json.dump(out, open(dest, 'w'), separators=(',', ':'), ensure_ascii=False)
print(dest, os.path.getsize(dest) // 1024, 'Ko', file=sys.stderr)
