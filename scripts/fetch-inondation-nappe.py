#!/usr/bin/env python3
"""Remontées de nappe -> public/inondation-nappe.png (calque transparent aligné sur la carte) + src/data/inondation-nappe.json

Source : BRGM, carte des zones sensibles aux remontées de nappes (service WMS de Géorisques, couche REMNAPPE), image prise à la volée.
Deux classes : zones potentiellement sujettes aux débordements de nappe (rouge dans le service) et aux inondations de cave (orange).
L'image est demandée dans le cadre exact de la carte du site (projection équirectangulaire de src/lib/data.js, 1000 x 912 unités, doublées en pixels).
Sortie : calque recolorié (bleu foncé = débordement, bleu clair = cave, le reste transparent) et, par commune, hectares et habitants (carreaux INSEE de 200 m, classe du centre du carreau).
Usage : python3 scripts/fetch-inondation-nappe.py [nappe.png déjà téléchargée]   (pip install pillow numpy shapely pyproj)
"""
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image
from pyproj import Transformer
from shapely import contains_xy
from shapely.geometry import Polygon
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
terr = json.load(open(os.path.join(ROOT, 'src/data/territoire.json')))
K = math.cos(math.radians(49.22)); PAD = 0.012; W = 1000
xs = [x * K for c in terr['communes'] for p in c['geo'] for x, _ in p[0]]
ys = [y for c in terr['communes'] for p in c['geo'] for _, y in p[0]]
sc = W / (max(xs) - min(xs) + 2 * PAD)
H = round((max(ys) - min(ys) + 2 * PAD) * sc)
LON0 = (min(xs) - PAD) / K; LAT1 = max(ys) + PAD
LON1 = LON0 + W / sc / K; LAT0 = LAT1 - H / sc
PX, PY = W * 2, H * 2
src = sys.argv[1] if len(sys.argv) > 1 else '/tmp/nappe.png'
if not os.path.exists(src):
    url = ('https://www.georisques.gouv.fr/services?service=WMS&version=1.3.0&request=GetMap&layers=REMNAPPE&styles=&format=image/png&transparent=true'
           '&crs=EPSG:4326&bbox=%.6f,%.6f,%.6f,%.6f&width=%d&height=%d' % (LAT0, LON0, LAT1, LON1, PX, PY))
    subprocess.run(['curl', '-sf', '--retry', '3', '--max-time', '120', '-o', src, url], check=True)
a = np.array(Image.open(src).convert('RGBA'))
assert a.shape[:2] == (PY, PX), a.shape
r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
deb = (r > 200) & (g < 80)           # rouge : débordement de nappe
cave = (r > 200) & (g > 100) & (g < 190) & (b < 90)  # orange : inondation de cave
cls = np.zeros((PY, PX), np.uint8); cls[cave] = 2; cls[deb] = 1  # débordement prioritaire

pal = {1: (11, 95, 140, 255), 2: (125, 195, 225, 255)}
out = np.zeros((PY, PX, 4), np.uint8)
for k, c in pal.items(): out[cls == k] = c
Image.fromarray(out).quantize(colors=4, method=Image.Quantize.FASTOCTREE).save(os.path.join(ROOT, 'public/inondation-nappe.png'), optimize=True)

to93 = Transformer.from_crs(4326, 2154, always_xy=True).transform
t3035 = Transformer.from_crs(3035, 4326, always_xy=True).transform
step = 2  # un pixel sur deux (≈ 30 m)
lons = LON0 + (np.arange(0, PX, step) + .5) / PX * (LON1 - LON0)
lats = LAT1 - (np.arange(0, PY, step) + .5) / PY * (LAT1 - LAT0)
LO, LA = np.meshgrid(lons, lats)
sub = cls[::step, ::step]
stats = {}
for c in terr['communes']:
    g = unary_union([make_valid(Polygon(p[0], p[1:])) for p in c['geo']])
    m = contains_xy(g, LO, LA)
    # surface d'un pixel échantillonné en hectares (équirectangulaire : cos(lat) sur les longitudes)
    cell_ha = (step * (LON1 - LON0) / PX * 111320 * math.cos(math.radians(49.22))) * (step * (LAT1 - LAT0) / PY * 111320) / 1e4
    tot = int(m.sum())
    stats[c['code']] = {'ha': round(tot * cell_ha, 1), 'deb': round(int((m & (sub == 1)).sum()) * cell_ha, 1), 'cave': round(int((m & (sub == 2)).sum()) * cell_ha, 1), 'p': 0, 'pdeb': 0, 'pcave': 0}
car = json.load(open(os.path.join(ROOT, 'src/data/carreaux.json')))
polys = {c['code']: unary_union([make_valid(Polygon(p[0], p[1:])) for p in c['geo']]) for c in terr['communes']}
from shapely.geometry import Point
for x, y, ind, *_ in car['cells']:
    lo, la = t3035(x + 100, y + 100)
    code = next((k for k, g in polys.items() if g.contains(Point(lo, la))), None)
    if not code: continue
    i = int((LAT1 - la) / (LAT1 - LAT0) * PY); j = int((lo - LON0) / (LON1 - LON0) * PX)
    k = cls[i, j] if 0 <= i < PY and 0 <= j < PX else 0
    s = stats[code]; s['p'] += ind
    if k == 1: s['pdeb'] += ind
    if k == 2: s['pcave'] += ind
for s in stats.values():
    for k in ('p', 'pdeb', 'pcave'): s[k] = round(s[k])
json.dump({'releve': '2026-12-15', 'note': "Carte de sensibilité aux remontées de nappe du BRGM (cellules d'environ 250 m) ; population = carreaux INSEE de 200 m, classe au centre du carreau.", 'communes': stats},
          open(os.path.join(ROOT, 'src/data/inondation-nappe.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
print('ok', file=sys.stderr)
