#!/usr/bin/env python3
"""Croisement : zones « à urbaniser » (PLUiH, Géoportail de l'Urbanisme) x zones inondables.
Entrées (déjà dans le dépôt, aucun réseau) : src/data/urbanisme-zones.json, inondation-zones.json (PPRI), inondation-crue.json (TRI), territoire.json.
Sortie : src/data/croisements.json  (ha par commune et par type de zone inondable, et tracé des morceaux concernés).
Usage : python3 scripts/build-croisements.py   (pip install shapely pyproj)
Les croisements se font en Lambert 93 (hectares exacts des polygones simplifiés à 6-8 m)."""
import json, os
from shapely.geometry import Polygon, MultiPolygon, shape
from shapely.ops import unary_union, transform
import warnings; warnings.filterwarnings('ignore')
from shapely.validation import make_valid
from pyproj import Transformer

D = os.path.join(os.path.dirname(__file__), '..', 'src', 'data')
ld = lambda f: json.load(open(os.path.join(D, f)))
T = Transformer.from_crs(4326, 2154, always_xy=True).transform
Ti = Transformer.from_crs(2154, 4326, always_xy=True).transform

def poly(p):  # [anneau ext, trous...]
    g = Polygon(p[0], p[1:])
    return g if g.is_valid else make_valid(g)
def pol(g):  # ne garde que les surfaces (make_valid peut rendre des lignes)
    g = make_valid(g) if not g.is_valid else g
    ps = [x for x in (g.geoms if hasattr(g, 'geoms') else [g]) if x.geom_type in ('Polygon', 'MultiPolygon') and x.area > 0]
    return unary_union(ps) if ps else Polygon()
def union(polys):
    return pol(unary_union([pol(transform(T, poly(p))) for p in polys]))
def parts(g):
    if g.is_empty: return []
    gs = g.geoms if hasattr(g, 'geoms') else [g]
    return [x for x in gs if x.geom_type == 'Polygon' and x.area > 0]

urb, ppri, crue, ter = ld('urbanisme-zones.json'), ld('inondation-zones.json'), ld('inondation-crue.json'), ld('territoire.json')
AU = {k['id']: union(k['polygones']) for k in urb['carte'] if k['id'] in ('auhab', 'aueco', 'au2')}
z03 = union([p for pl in ppri['plans'] for z in pl['z'] if z['id'] == '03' for p in z['polygones']])
z02 = union([p for pl in ppri['plans'] for z in pl['z'] if z['id'] == '02' for p in z['polygones']]).difference(z03)
ppri_all = pol(unary_union([z03, z02]))
sc = {s['id']: union(s['polygones']) for s in crue['scenarios']}
communes = {c['code']: union(c['geo']) for c in ter['communes']}
ha = lambda g: round(g.area / 1e4, 1)

out = {'releve': '2026-12-15', 'communes': {}, 'morceaux': []}
for code, cg in communes.items():
    row = {}
    for k, g in AU.items():
        a = g.intersection(cg)
        row[k] = [ha(a), ha(a.intersection(z03)), ha(a.intersection(z02)), ha(a.intersection(sc['frequent'])), ha(a.intersection(sc['moyen'])), ha(a.intersection(sc['extreme']))]
    if any(v[0] for v in row.values()): out['communes'][code] = row
# morceaux d'AU qui touchent une zone inondable (carte)
for k, g in AU.items():
    for nom, z in (('03', z03), ('02', z02), ('ext', sc['extreme'])):
        for p in parts(g.intersection(z)):
            if p.area < 500: continue
            c = max(communes.items(), key=lambda kv: p.intersection(kv[1]).area)[0]
            out['morceaux'].append({'au': k, 'z': nom, 'c': c, 'ha': ha(p), 'poly': [[round(x, 5), round(y, 5)] for x, y in transform(Ti, p.simplify(3)).exterior.coords]})
# totaux
tot = {k: [round(sum(r[k][i] for r in out['communes'].values()), 1) for i in range(6)] for k in AU}
au_all = unary_union(list(AU.values()))
out['total'] = {'au': ha(au_all), 'ppri': ha(au_all.intersection(ppri_all)), 'z03': ha(au_all.intersection(z03)), 'z02': ha(au_all.intersection(z02)),
                'frequent': ha(au_all.intersection(sc['frequent'])), 'moyen': ha(au_all.intersection(sc['moyen'])), 'extreme': ha(au_all.intersection(sc['extreme'])),
                'ppri_ou_extreme': ha(au_all.intersection(unary_union([ppri_all, sc['extreme']])))}
out['par_type'] = tot
json.dump(out, open(os.path.join(D, 'croisements.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print(out['total'], tot, len(out['morceaux']), os.path.getsize(os.path.join(D, 'croisements.json')))
for c, r in sorted(out['communes'].items(), key=lambda kv: -sum(v[1] + v[2] for v in kv[1].values()))[:10]:
    print(c, {k: v for k, v in r.items()})
