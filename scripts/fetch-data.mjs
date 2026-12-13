// Récupère les données ouvertes de l'Agglomération Seine-Eure et écrit src/data/territoire.json.
// Lancé par GitHub Actions avant chaque construction du site (npm run data).
// Chaque source est indépendante : si l'une échoue, on garde la version précédente de cette partie.

import { readFile, writeFile } from 'node:fs/promises';

const EPCI = '200089456';
const OUT = new URL('../src/data/territoire.json', import.meta.url);

// Populations de référence INSEE, publiées dans le paquet @etalab/decoupage-administratif.
// Pour ajouter une année : ajouter la version du paquet qui la contient (voir son README).
const POP_VERSIONS = { 2020: '3.1.0', 2021: '4.0.0', 2022: '4.1.0', 2023: '6.1.0' };

// Jeux de données de points publiés pour l'agglo sur data.gouv.fr (identifiant = slug du jeu).
const POINTS = [
  { id: 'covoiturage', label: 'Aires de covoiturage', slug: 'lieux-de-covoiturage-seine-eure-agglo' },
  { id: 'velo', label: 'Stationnements vélo', slug: 'stationnements-cyclables-seine-eure-agglo' },
  { id: 'consignes', label: 'Consignes à vélo', slug: 'consignes-a-velo-seine-eure-agglo' },
  { id: 'pem', label: "Pôles d'échange", slug: 'poles-dechange-multimodaux-seine-eure-agglo' },
];

const log = (...a) => console.log('[data]', ...a);
const warn = (...a) => console.warn('[data] ⚠', ...a);

async function get(url, type = 'json') {
  const r = await fetch(url, { headers: { 'user-agent': 'seine-eure-data (site open data)' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return type === 'json' ? r.json() : r.text();
}

// Petit lecteur CSV (guillemets, séparateur , ou ; détecté sur l'en-tête).
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.slice(0, text.indexOf('\n'));
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const round = g => g.map(p => p.map(r => r.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])));
const polys = geom => (geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates);

async function communes(prev) {
  const fc = await get(`https://geo.api.gouv.fr/epcis/${EPCI}/communes?fields=nom,code,codesPostaux,population,surface,contour&format=geojson&geometry=contour`);
  const list = fc.features.map(f => ({
    code: f.properties.code,
    nom: f.properties.nom,
    cp: f.properties.codesPostaux || [],
    ha: Math.round(f.properties.surface),
    geo: round(polys(f.geometry)),
    popApi: f.properties.population,
  }));
  log(`${list.length} communes depuis l'API Géo`);

  // Historique de population
  const pop = {};
  for (const [annee, v] of Object.entries(POP_VERSIONS)) {
    try {
      const all = await get(`https://cdn.jsdelivr.net/npm/@etalab/decoupage-administratif@${v}/data/communes.json`);
      pop[annee] = Object.fromEntries(all.filter(c => (c.type || 'commune-actuelle') === 'commune-actuelle').map(c => [c.code, c.population]));
    } catch (e) { warn('population', annee, e.message); }
  }
  const annees = Object.keys(pop).sort();
  for (const c of list) {
    c.pop = {};
    for (const a of annees) if (pop[a][c.code]) c.pop[a] = pop[a][c.code];
    const old = prev.communes?.find(p => p.code === c.code);
    for (const a of annees) if (!c.pop[a] && old?.pop?.[a]) c.pop[a] = old.pop[a];
    delete c.popApi;
  }

  // Communes voisines (pour le fond de carte), Eure et Seine-Maritime
  let voisins = prev.voisins || [];
  try {
    const xs = [], ys = [];
    for (const c of list) for (const p of c.geo) for (const [x, y] of p[0]) { xs.push(x); ys.push(y); }
    const bb = [Math.min(...xs) - 0.04, Math.min(...ys) - 0.03, Math.max(...xs) + 0.04, Math.max(...ys) + 0.03];
    const codes = new Set(list.map(c => c.code));
    voisins = [];
    for (const dep of ['27', '76']) {
      const v = await get(`https://geo.api.gouv.fr/departements/${dep}/communes?fields=code&format=geojson&geometry=contour`);
      for (const f of v.features) {
        if (codes.has(f.properties.code) || !f.geometry) continue;
        const g = polys(f.geometry);
        if (g.some(p => p[0].some(([x, y]) => x > bb[0] && x < bb[2] && y > bb[1] && y < bb[3]))) voisins.push(round(g));
      }
    }
    log(`${voisins.length} communes voisines`);
  } catch (e) { warn('voisins', e.message); }

  return { communes: list, voisins, annees };
}

async function dvf(codes) {
  // « Statistiques DVF » publiées par data.gouv.fr : prix médian au m² par commune.
  const ds = await get('https://www.data.gouv.fr/api/1/datasets/statistiques-dvf/');
  const res = ds.resources.find(r => /total/i.test(r.title || '') && /csv/i.test(r.format || '')) || ds.resources.find(r => /csv/i.test(r.format || ''));
  log('DVF :', res.title);
  const rows = parseCSV(await get(res.url, 'text'));
  const keep = Object.keys(rows[0]).filter(k => /^(nb_ventes|med_prix_m2)_whole_(maison|appartement|apt_maison)$/.test(k));
  if (!keep.length) throw new Error('colonnes DVF inattendues : ' + Object.keys(rows[0]).join(', '));
  const out = {};
  for (const r of rows) {
    if (r.echelle_geo !== 'commune' || !codes.has(r.code_geo)) continue;
    out[r.code_geo] = Object.fromEntries(keep.map(k => [k.replace('_whole', ''), r[k] === '' ? null : Math.round(+r[k])]));
  }
  log(`DVF : ${Object.keys(out).length} communes`);
  return { dvf: out, periode: res.title };
}

async function points(def, communes) {
  const ds = await get(`https://www.data.gouv.fr/api/1/datasets/${def.slug}/`);
  const res = ds.resources.find(r => /csv/i.test(r.format || '')) || ds.resources[0];
  const rows = parseCSV(await get(res.url, 'text'));
  const cols = Object.keys(rows[0]);
  const find = re => cols.find(c => re.test(c));
  const lat = find(/^(y|lat|latitude|ylat)$/i) || find(/lat/i);
  const lon = find(/^(x|lon|lng|longitude|xlong)$/i) || find(/lon|lng/i);
  const nom = find(/^nom/i) || find(/nom|name|libell/i);
  const cap = find(/places|nbre_pl|capacit/i);
  // Certains schémas regroupent les coordonnées dans une seule colonne, ex. coordonneesxy = "[1.16, 49.21]".
  const xy = !(lat && lon) && (find(/coordonneesxy|geo_point|coordonn/i));
  if (!(lat && lon) && !xy) throw new Error('pas de coordonnées dans ' + cols.join(', '));
  const coords = r => {
    if (!xy) return [+String(r[lon]).replace(',', '.'), +String(r[lat]).replace(',', '.')];
    const n = (String(r[xy]).match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    if (n.length < 2) return [NaN, NaN];
    // En France métropolitaine, la latitude est entre 41 et 52 et la longitude entre -5 et 10.
    return n[0] > 40 && n[1] < 11 ? [n[1], n[0]] : [n[0], n[1]];
  };
  const inside = (x, y, ring) => { let o = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) o = !o; } return o; };
  const items = [];
  for (const r of rows) {
    const [x, y] = coords(r);
    if (!isFinite(x) || !isFinite(y) || !x || !y) continue;
    const c = communes.find(c => c.geo.some(p => inside(x, y, p[0])));
    items.push({ x: +x.toFixed(5), y: +y.toFixed(5), nom: nom ? r[nom] : '', places: cap ? +r[cap] || null : null, commune: c?.code || null });
  }
  log(`${def.label} : ${items.length} points`);
  return { label: def.label, source: `https://www.data.gouv.fr/datasets/${def.slug}`, maj: ds.last_update || ds.last_modified, items };
}

const prev = JSON.parse(await readFile(OUT, 'utf8').catch(() => '{}'));
const data = { ...prev, meta: { ...(prev.meta || {}), genere: new Date().toISOString().slice(0, 10), sources: { ...(prev.meta?.sources || {}) } } };
delete data.meta.note;

try {
  Object.assign(data, await communes(prev));
  data.meta.sources.communes = 'API Géo (geo.api.gouv.fr) et populations INSEE via @etalab/decoupage-administratif';
} catch (e) { warn('communes : on garde la version précédente.', e.message); }

const codes = new Set(data.communes.map(c => c.code));
try {
  const r = await dvf(codes);
  data.dvf = r.dvf; data.meta.sources.dvf = r.periode;
} catch (e) { warn('DVF : on garde la version précédente.', e.message); }

data.points = data.points || {};
for (const def of POINTS) {
  try { data.points[def.id] = await points(def, data.communes); }
  catch (e) { warn(def.label, ': on garde la version précédente.', e.message); }
}

await writeFile(OUT, JSON.stringify(data));
log('écrit', OUT.pathname);
