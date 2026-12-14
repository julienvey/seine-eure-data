// Récupère les données ouvertes de l'Agglomération Seine-Eure et écrit src/data/territoire.json.
// Lancé par GitHub Actions avant chaque construction du site (npm run data).
// Chaque source est indépendante : si l'une échoue, on garde la version précédente de cette partie.

import { readFile, writeFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

const EPCI = '200089456';
const OUT = new URL('../src/data/territoire.json', import.meta.url);
const OUT_BUS = new URL('../src/data/transports.json', import.meta.url);
const OUT_IRIS = new URL('../src/data/iris.json', import.meta.url);
const OUT_CAR = new URL('../src/data/carreaux.json', import.meta.url);

// Données carroyées de l'INSEE (Filosofi 2021, carreaux de 200 m). Fichier lourd (87 Mo) : téléchargé une seule
// fois, puis seulement si REFRESH_CARREAUX=1 est défini ou si le fichier de données est vide.
const CARREAUX_URL = 'https://www.insee.fr/fr/statistiques/fichier/8735162/Filosofi2021_carreaux_200m_csv.zip';

// Réseau de bus SEMO : fichier GTFS publié sur transport.data.gouv.fr.
const GTFS_SLUG = 'semo-val-de-reuil-louviers-seine-eure-agglo';
const GTFS_FALLBACK = 'https://transport.data.gouv.fr/resources/81338/download';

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

// Prix au m² par zone d'environ 500 m : ventes géolocalisées (« DVF géolocalisé » d'Etalab), regroupées en grille.
const OUT_GRILLE = new URL('../src/data/dvf-grille.json', import.meta.url);
const GRILLE = { dx: 0.0075, dy: 0.005 };
async function dvfGrille(communes) {
  const annees = [], vus = { 'Maison': new Map(), 'Appartement': new Map() };
  const mediane = a => { const t = [...a].sort((x, y) => x - y), n = t.length; return n % 2 ? t[(n - 1) / 2] : (t[n / 2 - 1] + t[n / 2]) / 2; };
  const cases = new Map(); let ventes = 0;
  for (const annee of [2025, 2024, 2023, 2022, 2021]) {
    let nb = 0;
    for (const c of communes) {
      const url = `https://files.data.gouv.fr/geo-dvf/latest/csv/${annee}/communes/${c.code.slice(0, 2)}/${c.code}.csv`;
      let txt; try { txt = await get(url, 'text'); } catch { continue; }
      const par = new Map();
      for (const r of parseCSV(txt)) { if (!par.has(r.id_mutation)) par.set(r.id_mutation, []); par.get(r.id_mutation).push(r); }
      for (const l of par.values()) {
        if (l[0].nature_mutation !== 'Vente') continue;
        const biens = l.filter(r => r.type_local === 'Maison' || r.type_local === 'Appartement');
        if (biens.length !== 1) continue;
        const b = biens[0], surf = +b.surface_reelle_bati, val = +(l[0].valeur_fonciere || '').replace(',', '.');
        const x = +b.longitude, y = +b.latitude;
        if (!(surf > 8) || !(val > 0) || !isFinite(x) || !isFinite(y)) continue;
        const prix = val / surf;
        if (prix < 300 || prix > 15000) continue;
        const k = Math.floor(x / GRILLE.dx) + ',' + Math.floor(y / GRILLE.dy);
        if (!cases.has(k)) cases.set(k, { Maison: [], Appartement: [] });
        cases.get(k)[b.type_local].push(prix); nb++; ventes++;
      }
    }
    if (nb) annees.push(annee);
    log(`DVF géolocalisé ${annee} : ${nb} ventes retenues`);
  }
  const cells = [];
  for (const [k, v] of cases) {
    if (v.Maison.length + v.Appartement.length < 3) continue;
    const [ix, iy] = k.split(',').map(Number);
    cells.push([ix, iy, v.Maison.length, v.Maison.length ? Math.round(mediane(v.Maison)) : null, v.Appartement.length, v.Appartement.length ? Math.round(mediane(v.Appartement)) : null]);
  }
  log(`DVF géolocalisé : ${ventes} ventes, ${cells.length} zones`);
  if (cells.length < 20) throw new Error('trop peu de zones');
  return { ...GRILLE, annees, maj: new Date().toISOString().slice(0, 10), champs: ['ix', 'iy', 'nMaison', 'prixMaison', 'nApt', 'prixApt'], cells };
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


// ---------- Réseau de bus (GTFS) ----------

const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const parseYmd = s => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
const JOURS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const hms = t => { const [h, m] = String(t || '').split(':').map(Number); return isFinite(h) ? h * 60 + (m || 0) : null; };

// Douglas-Peucker : on garde les points qui écartent le tracé de plus de `tol` degrés.
function simplifier(pts, tol = 0.00012) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let dmax = 0, idx = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      const t = L ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L)) : 0;
      const d = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
      if (d > dmax) { dmax = d; idx = i; }
    }
    if (dmax > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

async function gtfs(communes) {
  let url = GTFS_FALLBACK;
  try {
    const ds = await get(`https://transport.data.gouv.fr/api/datasets/${GTFS_SLUG}`);
    const r = ds.resources?.find(r => /^gtfs$/i.test(r.format || ''));
    if (r) url = r.url || r.original_url || url;
  } catch (e) { warn('API transport.data.gouv.fr :', e.message); }
  log('GTFS :', url);
  const rep = await fetch(url, { headers: { 'user-agent': 'seine-eure-data (site open data)' } });
  if (!rep.ok) throw new Error(`${rep.status} ${url}`);
  const files = unzipSync(new Uint8Array(await rep.arrayBuffer()), { filter: f => /\.txt$/.test(f.name) });
  const T = nom => { const k = Object.keys(files).find(f => f.split('/').pop() === nom + '.txt'); return k ? parseCSV(strFromU8(files[k])) : []; };

  const routes = T('routes'), trips = T('trips'), stops = T('stops'), times = T('stop_times'), shapes = T('shapes');
  const calendar = T('calendar'), cdates = T('calendar_dates');
  if (!routes.length || !trips.length || !stops.length) throw new Error('GTFS incomplet');

  // Jours de référence : pour la semaine (mardi), le samedi et le dimanche, on prend parmi les 4 prochains
  // celui qui a le plus de courses (donc hors jours fériés si possible).
  const services = date => {
    const d = ymd(date), s = new Set();
    for (const c of calendar) if (c.start_date <= d && d <= c.end_date && c[JOURS[date.getUTCDay()]] === '1') s.add(c.service_id);
    for (const e of cdates) if (e.date === d) { if (e.exception_type === '1') s.add(e.service_id); else s.delete(e.service_id); }
    return s;
  };
  const debuts = [...calendar.map(c => c.start_date), ...cdates.map(c => c.date)].filter(Boolean).sort();
  const fins = [...calendar.map(c => c.end_date), ...cdates.map(c => c.date)].filter(Boolean).sort();
  const aujourdhui = new Date(); aujourdhui.setUTCHours(0, 0, 0, 0);
  const refJour = wd => {
    let d0 = new Date(Math.max(+aujourdhui, +parseYmd(debuts[0] || ymd(aujourdhui))));
    if (fins.length && ymd(d0) > fins.at(-1)) d0 = parseYmd(debuts[0]);
    while (d0.getUTCDay() !== wd) d0 = new Date(+d0 + 864e5);
    let best = null;
    for (let k = 0; k < 4; k++) {
      const date = new Date(+d0 + k * 7 * 864e5), act = services(date);
      const n = trips.filter(t => act.has(t.service_id)).length;
      if (!best || n > best.n) best = { date, act, n, actifs: trips.filter(t => act.has(t.service_id)) };
    }
    return best;
  };
  const TYPES = [['semaine', 2, 'Semaine'], ['samedi', 6, 'Samedi'], ['dimanche', 0, 'Dimanche']];
  const refs = Object.fromEntries(TYPES.map(([k, wd]) => [k, refJour(wd)]));
  if (!refs.semaine.n) throw new Error('aucune course sur le jour de référence');
  for (const [k] of TYPES) log(`jour de référence ${k} ${ymd(refs[k].date)} : ${refs[k].n} courses`);
  const actifIds = new Set(TYPES.flatMap(([k]) => refs[k].actifs.map(t => t.trip_id)));

  // Passages : horaires regroupés par course (toutes les courses des trois jours)
  const parCourse = new Map();
  for (const r of times) {
    if (!actifIds.has(r.trip_id)) continue;
    if (!parCourse.has(r.trip_id)) parCourse.set(r.trip_id, []);
    parCourse.get(r.trip_id).push(r);
  }
  for (const l of parCourse.values()) l.sort((a, b) => +a.stop_sequence - +b.stop_sequence);

  // Arrêts regroupés par station parente, ou par nom et commune
  const inside = (x, y, ring) => { let o = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) o = !o; } return o; };
  const bbs = communes.map(c => { const r = c.geo.flatMap(p => p[0]); const xs = r.map(p => p[0]), ys = r.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const locate = (x, y) => communes.findIndex((c, i) => x >= bbs[i][0] && x <= bbs[i][2] && y >= bbs[i][1] && y <= bbs[i][3] && c.geo.some(p => inside(x, y, p[0])));
  const parId = new Map(stops.map(s => [s.stop_id, s]));
  const groupe = new Map(), versGroupe = new Map();
  for (const s of stops) {
    if (s.location_type === '1' || s.location_type === '2' || s.location_type === '3') continue;
    const x = +s.stop_lon, y = +s.stop_lat;
    if (!isFinite(x) || !isFinite(y) || !x) continue;
    const i = locate(x, y), commune = i >= 0 ? communes[i].code : null;
    const parent = s.parent_station && parId.get(s.parent_station);
    const cle = parent ? 'P' + parent.stop_id : `N${(s.stop_name || '').trim().toLowerCase()}|${commune || x.toFixed(2) + ',' + y.toFixed(2)}`;
    if (!groupe.has(cle)) groupe.set(cle, { id: s.stop_id, nom: (parent?.stop_name || s.stop_name || '').trim(), pts: [], commune });
    groupe.get(cle).pts.push([x, y]);
    versGroupe.set(s.stop_id, groupe.get(cle));
  }
  const nomDe = new Map([...groupe.values()].map(g => [g.id, g.nom]));
  const groupeNom = id => nomDe.get(id) || '';

  // Analyse d'un jour : passages par arrêt et, par ligne, courses, premier/dernier départ et sens
  const analyser = ref => {
    const parGroupe = new Map(), parLigne = new Map();
    for (const t of ref.actifs) {
      const l = parCourse.get(t.trip_id) || [];
      const dir = t.direction_id === '1' ? 1 : 0;
      l.forEach((r, k) => {
        const g = versGroupe.get(r.stop_id); if (!g) return;
        if (!parGroupe.has(g)) parGroupe.set(g, { passages: 0, lignes: new Set(), horaires: {} });
        const o = parGroupe.get(g); o.passages++; o.lignes.add(t.route_id);
        const m = hms(r.departure_time || r.arrival_time);
        if (k < l.length - 1 && m != null) (o.horaires[t.route_id] ||= []).push([m, dir]);
      });
      if (!parLigne.has(t.route_id)) parLigne.set(t.route_id, []);
      parLigne.get(t.route_id).push(t);
    }
    const lignes = new Map();
    for (const [rid, ts] of parLigne) {
      const dep = ts.map(t => hms(parCourse.get(t.trip_id)?.[0]?.departure_time)).filter(v => v != null).sort((a, b) => a - b);
      const vers = {};
      for (const t of ts) if (t.trip_headsign) vers[t.trip_headsign.trim()] = (vers[t.trip_headsign.trim()] || 0) + 1;
      const sens = [0, 1].map(dir => {
        const tr = ts.filter(t => (t.direction_id === '1' ? 1 : 0) === dir && (parCourse.get(t.trip_id) || []).length > 1);
        if (!tr.length) return null;
        const cles = new Map();
        for (const t of tr) { const k = parCourse.get(t.trip_id).map(x => versGroupe.get(x.stop_id)?.id).join('>'); if (!cles.has(k)) cles.set(k, { t, n: 0 }); cles.get(k).n++; }
        const best = [...cles.values()].sort((a, b) => b.n - a.n || (parCourse.get(b.t.trip_id).length - parCourse.get(a.t.trip_id).length))[0].t;
        const st = parCourse.get(best.trip_id), t0 = hms(st[0].departure_time || st[0].arrival_time);
        const arretsSens = st.map(x => ({ id: versGroupe.get(x.stop_id)?.id, dt: Math.max(0, (hms(x.arrival_time || x.departure_time) ?? t0) - t0) })).filter(x => x.id);
        const heads = {};
        for (const t of tr) if (t.trip_headsign) heads[t.trip_headsign.trim()] = (heads[t.trip_headsign.trim()] || 0) + 1;
        const departs = tr.map(t => hms(parCourse.get(t.trip_id)[0].departure_time || parCourse.get(t.trip_id)[0].arrival_time)).filter(v => v != null).sort((a, b) => a - b);
        return { vers: Object.entries(heads).sort((a, b) => b[1] - a[1])[0]?.[0] || (arretsSens.at(-1) ? groupeNom(arretsSens.at(-1).id) : ''), arrets: arretsSens, departs };
      }).filter(Boolean);
      lignes.set(rid, {
        ts, courses: ts.length, premier: dep.length ? Math.min(...dep) : null, dernier: dep.length ? Math.max(...dep) : null,
        vers: Object.entries(vers).sort((a, b) => b[1] - a[1]).slice(0, 2).map(e => e[0]), sens,
      });
    }
    return { parGroupe, lignes };
  };
  const jours = Object.fromEntries(TYPES.map(([k]) => [k, analyser(refs[k])]));

  // Tracés : variantes de chaque ligne représentant au moins 15 % de ses courses
  const formes = new Map();
  for (const r of shapes) {
    if (!formes.has(r.shape_id)) formes.set(r.shape_id, []);
    formes.get(r.shape_id).push(r);
  }
  const trace = (t) => {
    if (t.shape_id && formes.has(t.shape_id)) {
      const pts = formes.get(t.shape_id).sort((a, b) => +a.shape_pt_sequence - +b.shape_pt_sequence).map(r => [+r.shape_pt_lon, +r.shape_pt_lat]);
      return pts.filter(p => isFinite(p[0]) && isFinite(p[1]));
    }
    return (parCourse.get(t.trip_id) || []).map(r => parId.get(r.stop_id)).filter(Boolean).map(s => [+s.stop_lon, +s.stop_lat]);
  };
  const palette = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0c8599', '#d6336c', '#5c7cfa'];
  const col = c => (/^[0-9a-f]{6}$/i.test(c || '') ? '#' + c.toLowerCase() : null);
  const champsJour = d => d && { courses: d.courses, premier: d.premier, dernier: d.dernier, vers: d.vers, sens: d.sens };
  const lignes = [];
  routes.forEach((r, ri) => {
    const par = Object.fromEntries(TYPES.map(([k]) => [k, jours[k].lignes.get(r.route_id)]));
    const base = par.semaine || par.samedi || par.dimanche;
    if (!base) return;
    const ts = base.ts;
    const variantes = new Map();
    for (const t of ts) {
      const cle = t.shape_id || (parCourse.get(t.trip_id) || []).map(x => x.stop_id).join('>');
      if (!variantes.has(cle)) variantes.set(cle, { t, n: 0 });
      variantes.get(cle).n++;
    }
    const traces = [...variantes.values()].sort((a, b) => b.n - a.n).filter((v, i) => i === 0 || v.n >= 0.15 * ts.length).slice(0, 4)
      .map(v => simplifier(trace(v.t)).map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])).filter(p => p.length > 1);
    lignes.push({
      id: r.route_id,
      court: (r.route_short_name || r.route_id).trim(),
      nom: (r.route_long_name || '').trim(),
      couleur: col(r.route_color) || palette[ri % palette.length],
      texte: col(r.route_text_color) || '#ffffff',
      ...(champsJour(par.semaine) || { courses: 0, premier: null, dernier: null, vers: base.vers, sens: [] }),
      jours: Object.fromEntries(TYPES.map(([k]) => [k, champsJour(par[k]) || null])),
      traces,
    });
  });
  lignes.sort((a, b) => a.court.localeCompare(b.court, 'fr', { numeric: true }));

  const tousGroupes = [...groupe.values()].map(g => {
    const par = Object.fromEntries(TYPES.map(([k]) => { const o = jours[k].parGroupe.get(g); return [k, o && { passages: o.passages, lignes: [...o.lignes], horaires: Object.fromEntries(Object.entries(o.horaires).map(([id, v]) => [id, v.sort((a, b) => a[0] - b[0])])) }]; }));
    return { g, par };
  }).filter(x => TYPES.some(([k]) => x.par[k]));
  const arrets = tousGroupes.map(({ g, par }) => ({
    id: g.id, nom: g.nom, commune: g.commune,
    x: +(g.pts.reduce((s, p) => s + p[0], 0) / g.pts.length).toFixed(5),
    y: +(g.pts.reduce((s, p) => s + p[1], 0) / g.pts.length).toFixed(5),
    passages: par.semaine?.passages || 0, lignes: par.semaine?.lignes || [], horaires: par.semaine?.horaires || {},
    jours: { samedi: par.samedi, dimanche: par.dimanche },
  })).sort((a, b) => b.passages - a.passages);
  log(`${lignes.length} lignes, ${arrets.length} arrêts`);
  for (const [k] of TYPES) log(`${k} : ${lignes.filter(l => l.jours[k]).length} lignes, ${[...jours[k].parGroupe.values()].reduce((s, o) => s + o.passages, 0)} passages`);
  return { maj: new Date().toISOString().slice(0, 10), url, jourRef: refs.semaine.date.toISOString().slice(0, 10), jourRefs: Object.fromEntries(TYPES.map(([k]) => [k, refs[k].date.toISOString().slice(0, 10)])), validite: { debut: debuts[0] || null, fin: fins.at(-1) || null }, lignes, arrets };
}

// ---------- Carreaux de 200 m (INSEE, Filosofi) ----------

// Quartiers IRIS : contours (Opendatasoft, dérivés de l'IGN) + population INSEE (recensement, base infracommunale).
const IRIS_POP_URL = 'https://www.insee.fr/fr/statistiques/fichier/8268806/base-ic-evol-struct-pop-2021_csv.zip';
const IRIS_CONTOURS = [
  'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/georef-france-iris-millesime/exports/geojson?refine=dep_code%3A%2227%22&limit=-1',
  'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/georef-france-iris-millesime/exports/geojson?where=dep_code%3D%2227%22&limit=-1',
  'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/georef-france-iris/exports/geojson?refine=dep_code%3A%2227%22&limit=-1',
];
const pick = (o, noms) => { for (const k of Object.keys(o)) if (noms.includes(k.toLowerCase())) return o[k]; };
const un = v => (Array.isArray(v) ? v[0] : v);

async function iris(communes) {
  const codes = new Set(communes.map(c => c.code));
  let fc = null;
  for (const u of IRIS_CONTOURS) {
    try { fc = await get(u); if (fc.features?.length) break; log('Quartiers IRIS : contours vides', u); } catch (e) { warn('Quartiers IRIS : contours', e.message); }
  }
  if (!fc?.features?.length) throw new Error('aucun contour IRIS');
  log('Quartiers IRIS : propriétés', Object.keys(fc.features[0].properties).join(' '));
  const parAnnee = {};
  for (const f of fc.features) { const y = String(un(pick(f.properties, ['year', 'millesime'])) ?? ''); parAnnee[y] = (parAnnee[y] || 0) + 1; }
  log('Quartiers IRIS : millésimes', JSON.stringify(parAnnee));
  const annees = Object.keys(parAnnee).sort();
  const choisie = annees.at(-1);
  const liste = fc.features.filter(f => String(un(pick(f.properties, ['year', 'millesime'])) ?? '') === choisie).map(f => ({
    code: String(un(pick(f.properties, ['iris_code', 'code_iris', 'iris']))),
    nom: un(pick(f.properties, ['iris_name', 'nom_iris', 'nom_iris_'])) || '',
    com: String(un(pick(f.properties, ['com_code', 'insee_com', 'depcom', 'com']))),
    geo: f.geometry ? round(polys(f.geometry)) : null,
  })).filter(i => codes.has(i.com) && i.geo);
  log(`Quartiers IRIS : ${liste.length} IRIS dans l'agglo (millésime ${choisie})`);

  const rep = await fetch(IRIS_POP_URL, { headers: { 'user-agent': 'seine-eure-data (site open data)' } });
  if (!rep.ok) throw new Error(`${rep.status} ${IRIS_POP_URL}`);
  const zip = new Uint8Array(await rep.arrayBuffer());
  const f = unzipSync(zip, { filter: x => /\.csv$/i.test(x.name) && !/meta/i.test(x.name) });
  const nom = Object.keys(f)[0];
  const lignes = parseCSV(strFromU8(f[nom]));
  const colPop = Object.keys(lignes[0]).find(k => /^P\d\d_POP$/.test(k));
  log(`Quartiers IRIS : population ${nom}, colonne ${colPop}`);
  const pop = Object.fromEntries(lignes.map(l => [l.IRIS, +l[colPop]]));
  for (const i of liste) i.pop = Math.round(pop[i.code] ?? 0);
  const avec = liste.filter(i => i.pop > 0).length;
  log(`Quartiers IRIS : ${avec} avec population`);
  if (avec < 10) throw new Error('population IRIS introuvable');
  return { millesime: 2021, contours: choisie, maj: new Date().toISOString().slice(0, 10), iris: liste };
}

async function carreaux(communes) {
  log('Carreaux : téléchargement', CARREAUX_URL);
  const rep = await fetch(CARREAUX_URL, { headers: { 'user-agent': 'seine-eure-data (site open data)' } });
  if (!rep.ok) throw new Error(`${rep.status} ${CARREAUX_URL}`);
  const zip = new Uint8Array(await rep.arrayBuffer());
  log(`Carreaux : ${(zip.length / 1e6).toFixed(0)} Mo reçus`);
  // 1) lister le contenu sans rien décompresser, 2) ne décompresser que le CSV de la métropole
  const noms = [];
  unzipSync(zip, { filter: f => { noms.push([f.name, f.originalSize]); return false; } });
  log('Carreaux : fichiers', noms.map(n => n.join(' ')).join(' | '));
  const csvs = noms.filter(([n]) => /\.csv$/i.test(n));
  const choisi = csvs.find(([n]) => /(^|[^a-z])met([^a-z]|$)/i.test(n)) || csvs.sort((a, b) => b[1] - a[1])[0];
  if (!choisi) throw new Error('aucun CSV dans le zip');
  log('Carreaux : lecture de', choisi[0]);
  const buf = unzipSync(zip, { filter: f => f.name === choisi[0] })[choisi[0]];

  const dec = new TextDecoder();
  const fin = i => { let j = buf.indexOf(10, i); return j < 0 ? buf.length : j; };
  let pos = 0, e = fin(0);
  const entete = dec.decode(buf.subarray(0, e)).replace(/^﻿/, '').replace(/\r$/, '');
  const sep = (entete.match(/;/g) || []).length > (entete.match(/,/g) || []).length ? ';' : ',';
  const cols = entete.split(sep).map(c => c.trim().replace(/^"|"$/g, '').toLowerCase());
  const idx = n => cols.indexOf(n);
  const iId = cols.findIndex(c => c === 'idcar_200m') >= 0 ? idx('idcar_200m') : cols.findIndex(c => /^id.?car/.test(c));
  const iCom = idx('lcog_geo');
  if (iId < 0 || iCom < 0 || idx('ind') < 0) throw new Error('colonnes inattendues : ' + cols.join(', '));
  const col = n => idx(n);
  // Découpe une ligne en respectant les guillemets (lcog_geo peut contenir plusieurs communes séparées par une virgule).
  const decouper = (l, sp) => {
    if (!l.includes('"')) return l.split(sp);
    const out = []; let c = '', q = false;
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === sp && !q) { out.push(c); c = ''; } else c += ch; }
    out.push(c); return out;
  };
  const jeunes = ['ind_0_3', 'ind_4_5', 'ind_6_10', 'ind_11_17'].map(col), seniors = ['ind_65_79', 'ind_80p'].map(col);
  const iInd = col('ind'), iMen = col('men'), iSnv = col('ind_snv'), iPauv = col('men_pauv'), iImp = col('i_est_200');
  log('Carreaux : colonnes', cols.join(' '));

  const codes = new Set(communes.map(c => c.code));
  const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null; };
  const somme = (p, l) => { let t = 0, ok = false; for (const i of l) { if (i < 0) return null; const v = num(p[i]); if (v != null) { t += v; ok = true; } } return ok ? +t.toFixed(1) : null; };
  const cells = []; let lues = 0;
  for (pos = e + 1; pos < buf.length; pos = e + 1) {
    e = fin(pos);
    if (e <= pos) continue;
    lues++;
    const p = decouper(dec.decode(buf.subarray(pos, e)).replace(/\r$/, ''), sep);
    const brut = String(p[iCom] || '').replace(/[^0-9AB]+/g, ' ').trim();
    const liste = brut.includes(' ') ? brut.split(' ') : (brut.match(/.{5}/g) || []);
    if (!liste.some(c => codes.has(c))) continue;
    const m = String(p[iId]).replace(/"/g, '').match(/N(\d+)E(\d+)/);
    if (!m) continue;
    const imp = iImp >= 0 && /^(1|true|o|oui)/i.test(String(p[iImp]).replace(/"/g, ''));
    cells.push([+m[2], +m[1], num(p[iInd]), iMen >= 0 ? num(p[iMen]) : null, iSnv >= 0 ? num(p[iSnv]) : null, iPauv >= 0 ? num(p[iPauv]) : null, somme(p, jeunes), somme(p, seniors), imp ? 1 : 0]);
  }
  log(`Carreaux : ${lues} lignes lues, ${cells.length} carreaux dans l'agglo`);
  if (cells.length < 100) throw new Error('trop peu de carreaux retenus');
  const hab = cells.reduce((t, c) => t + (c[2] || 0), 0);
  log(`Carreaux : ${Math.round(hab)} habitants au total, plus gros carreau ${Math.max(...cells.map(c => c[2] || 0))}`);
  if (hab < 70000 || hab > 140000 || Math.max(...cells.map(c => c[2] || 0)) > 3000) throw new Error('totaux incohérents : colonnes mal lues ?');
  return { millesime: 2021, maj: new Date().toISOString().slice(0, 10), url: CARREAUX_URL, champs: ['x', 'y', 'ind', 'men', 'snv', 'pauv', 'jeunes', 'seniors', 'imp'], cells };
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

try {
  const bus = await gtfs(data.communes);
  await writeFile(OUT_BUS, JSON.stringify(bus));
} catch (e) { warn('Réseau de bus : on garde la version précédente.', e.message); }

try {
  const existant = JSON.parse(await readFile(OUT_CAR, 'utf8').catch(() => '{}'));
  if (process.env.REFRESH_CARREAUX || !existant.cells?.length) {
    await writeFile(OUT_CAR, JSON.stringify(await carreaux(data.communes)));
  } else log(`Carreaux : ${existant.cells.length} carreaux déjà présents (REFRESH_CARREAUX=1 pour actualiser)`);
} catch (e) { warn('Carreaux : on garde la version précédente.', e.message); }

try {
  const existant = JSON.parse(await readFile(OUT_IRIS, 'utf8').catch(() => '{}'));
  if (process.env.REFRESH_IRIS || !existant.iris?.length) await writeFile(OUT_IRIS, JSON.stringify(await iris(data.communes)));
  else log(`Quartiers IRIS : ${existant.iris.length} déjà présents`);
} catch (e) { warn('Quartiers IRIS : on garde la version précédente.', e.message); }

try {
  const existant = JSON.parse(await readFile(OUT_GRILLE, 'utf8').catch(() => '{}'));
  if (process.env.REFRESH_DVF || !existant.cells?.length) await writeFile(OUT_GRILLE, JSON.stringify(await dvfGrille(data.communes)));
  else log(`DVF géolocalisé : ${existant.cells.length} zones déjà présentes`);
} catch (e) { warn('DVF géolocalisé : on garde la version précédente.', e.message); }

await writeFile(OUT, JSON.stringify(data));
log('écrit', OUT.pathname);
