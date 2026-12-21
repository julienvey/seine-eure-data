import raw from '../data/territoire.json';
import bus from '../data/transports.json';
import car from '../data/carreaux.json';
import irisData from '../data/iris.json';
import grilleData from '../data/dvf-grille.json';
import { laeaInverse } from './laea.js';

export const data = raw;
export const annees = raw.annees;
export const A0 = annees[0];
export const A1 = annees[annees.length - 1];

export const communes = raw.communes
  .map(c => {
    const pop = c.pop[A1];
    return { ...c, population: pop, km2: c.ha / 100, dens: pop / (c.ha / 100), evo: (pop / c.pop[A0] - 1) * 100 };
  })
  .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));

export const total = communes.reduce((s, c) => s + c.population, 0);
export const total0 = communes.reduce((s, c) => s + c.pop[A0], 0);
export const km2 = communes.reduce((s, c) => s + c.km2, 0);
export const byPop = [...communes].sort((a, b) => b.population - a.population);

export const fmt = n => Math.round(n).toLocaleString('fr-FR');
export const dec = (n, d = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: d });
export const pct = n => (n > 0 ? '+' : '') + n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';
export const euro = n => (n == null ? '–' : fmt(n) + ' €');

// Indicateurs de la carte et du classement
export const metrics = {
  pop: { label: 'Population', get: c => c.population, show: v => fmt(v) + ' hab.' },
  dens: { label: 'Densité', get: c => c.dens, show: v => fmt(v) + ' hab./km²' },
  evo: { label: `Évolution ${A0}-${A1}`, get: c => c.evo, show: pct, diverging: true },
  surf: { label: 'Surface', get: c => c.km2, show: v => dec(v) + ' km²' },
};
if (Object.keys(raw.dvf || {}).length) {
  const prix = k => c => raw.dvf[c.code]?.[k] ?? null;
  metrics.prix = { label: 'Prix des maisons', get: prix('med_prix_m2_maison'), show: v => (v == null ? 'pas assez de ventes' : euro(v) + '/m²') };
  metrics.prixApt = { label: 'Prix des appartements', get: prix('med_prix_m2_appartement'), show: v => (v == null ? 'pas assez de ventes' : euro(v) + '/m²') };
  metrics.ventes = { label: 'Nombre de ventes', get: prix('nb_ventes_apt_maison'), show: v => (v == null ? 'pas de données' : fmt(v) + ' ventes') };
}
export const METRIQUES_POP = ['pop', 'dens', 'evo', 'surf'];
export const METRIQUES_IMMO = ['prix', 'prixApt', 'ventes'].filter(k => metrics[k]);

// Couleurs : rampe séquentielle bleue, divergente rouge / gris / bleu.
export const SEQ = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
export const NEG = ['#a8301f', '#d1513b', '#e88a76', '#f6c3b7'];
export const POS = ['#b6d5f8', '#6aabf1', '#257de0', '#0f4a96'];
export const MID = '#e2e2e2';
export const NONE = '#d5d8dc';

export function colorFor(key) {
  const m = metrics[key];
  const vals = communes.map(m.get).filter(v => v != null).sort((a, b) => a - b);
  return c => {
    const v = m.get(c);
    if (v == null) return NONE;
    if (m.diverging) {
      if (Math.abs(v) < 0.5) return MID;
      const t = [1.5, 3, 6];
      const i = t.findIndex(s => Math.abs(v) < s);
      return v < 0 ? NEG[3 - (i < 0 ? 3 : i)] : POS[i < 0 ? 3 : i];
    }
    const r = vals.indexOf(v) / (vals.length - 1);
    return SEQ[Math.min(6, Math.floor(r * 7))];
  };
}

// Projection équirectangulaire ajustée à l'agglo, en unités SVG.
const lat0 = (49.22 * Math.PI) / 180, k = Math.cos(lat0);
let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
for (const c of communes) for (const p of c.geo) for (const [x, y] of p[0]) {
  x0 = Math.min(x0, x * k); x1 = Math.max(x1, x * k); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
}
const pad = 0.012;
export const W = 1000;
const sc = W / (x1 - x0 + 2 * pad);
export const H = Math.round((y1 - y0 + 2 * pad) * sc);
export const PROJ = { k, x0, y1, pad, sc, W, H };
export const project = (x, y) => [+((x * k - x0 + pad) * sc).toFixed(1), +((y1 + pad - y) * sc).toFixed(1)];
export const path = g => g.map(p => p.map(r => 'M' + r.map(([x, y]) => project(x, y).join(',')).join('L') + 'Z').join('')).join('');

export function centroid(c) {
  let best = null, A = 0;
  for (const p of c.geo) {
    const r = p[0]; let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < r.length - 1; i++) {
      const [xa, ya] = r[i], [xb, yb] = r[i + 1], f = xa * yb - xb * ya;
      a += f; cx += (xa + xb) * f; cy += (ya + yb) * f;
    }
    if (Math.abs(a) > A) { A = Math.abs(a); best = [cx / (3 * a), cy / (3 * a)]; }
  }
  return best;
}

export const href = p => import.meta.env.BASE_URL.replace(/\/$/, '') + '/' + p.replace(/^\//, '');

// ---------- Mises en forme calculées au moment de la construction ----------

// Cartogramme de Dorling : un cercle par commune, aire proportionnelle à la population,
// placé près de son centre géographique sans chevauchement.
export const bulles = (() => {
  const maxPop = Math.max(...communes.map(c => c.population));
  const rMax = 95;
  const nodes = communes.map(c => {
    const [x, y] = project(...centroid(c));
    return { c, x0: x, y0: y, x, y, r: Math.max(7, rMax * Math.sqrt(c.population / maxPop)) };
  });
  for (let it = 0; it < 400; it++) {
    const a = 1 - it / 400;
    for (const n of nodes) { n.x += (n.x0 - n.x) * 0.02 * a; n.y += (n.y0 - n.y) * 0.02 * a; }
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const p = nodes[i], q = nodes[j];
      let dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 0.01;
      const min = p.r + q.r + 3;
      if (d < min) {
        const m = (min - d) / d / 2, wp = q.r / (p.r + q.r), wq = p.r / (p.r + q.r);
        p.x -= dx * m * wp * 2; p.y -= dy * m * wp * 2; q.x += dx * m * wq * 2; q.y += dy * m * wq * 2;
      }
    }
    for (const n of nodes) { n.x = Math.min(W - n.r, Math.max(n.r, n.x)); n.y = Math.min(H - n.r, Math.max(n.r, n.y)); }
  }
  return nodes.map(n => ({ code: n.c.code, x: +n.x.toFixed(1), y: +n.y.toFixed(1), x0: n.x0, y0: n.y0, r: +n.r.toFixed(1) }));
})();

// « Si l'agglo comptait 100 habitants » : répartition au plus fort reste.
export const cent = (() => {
  const q = byPop.map(c => ({ c, v: (c.population / total) * 100 }));
  q.forEach(o => (o.n = Math.floor(o.v)));
  let reste = 100 - q.reduce((s, o) => s + o.n, 0);
  [...q].sort((a, b) => (b.v - b.n) - (a.v - a.n)).slice(0, reste).forEach(o => o.n++);
  const grands = q.filter(o => o.n >= 3);
  const autres = q.filter(o => o.n < 3);
  return { grands, autres: { n: autres.reduce((s, o) => s + o.n, 0), nb: autres.length, pop: autres.reduce((s, o) => s + o.c.population, 0) } };
})();

// Essaim : chaque commune placée selon son évolution, taille selon sa population.
export const essaim = (() => {
  const SW = 1000, pad = 40;
  const vals = communes.map(c => c.evo);
  const lo = Math.floor(Math.min(...vals)), hi = Math.ceil(Math.max(...vals));
  const ext = Math.max(Math.abs(lo), Math.abs(hi));
  const x = v => pad + ((v + ext) / (2 * ext)) * (SW - 2 * pad);
  const maxPop = Math.max(...communes.map(c => c.population));
  const placed = [];
  for (const c of byPop) {
    const r = Math.max(5, 42 * Math.sqrt(c.population / maxPop));
    const cx = x(c.evo);
    let best = null;
    for (let k = 0; k < 400 && best == null; k++) {
      const off = Math.ceil(k / 2) * 2 * (k % 2 ? 1 : -1);
      if (placed.every(p => Math.hypot(p.cx - cx, p.cy - off) >= p.r + r + 1.5)) best = off;
    }
    placed.push({ c, cx, cy: best ?? 0, r });
  }
  const top = Math.min(...placed.map(p => p.cy - p.r)), bot = Math.max(...placed.map(p => p.cy + p.r));
  const SH = Math.ceil(bot - top) + 60;
  placed.forEach(p => (p.cy = p.cy - top + 20));
  const ticks = [];
  const step = ext > 12 ? 5 : ext > 6 ? 2 : 1;
  for (let t = -Math.floor(ext / step) * step; t <= ext; t += step) ticks.push({ t, x: x(t) });
  return { SW, SH, items: placed, ticks, zero: x(0), axisY: SH - 26 };
})();

// Immobilier : surface de maison achetable pour un budget donné.
export const BUDGET = 200000;
export const maisons = communes
  .map(c => ({ c, prix: raw.dvf?.[c.code]?.med_prix_m2_maison, ventes: raw.dvf?.[c.code]?.nb_ventes_maison || 0 }))
  .filter(o => o.prix && o.ventes >= 10)
  .map(o => ({ ...o, m2: BUDGET / o.prix }))
  .sort((a, b) => b.m2 - a.m2);

// Sources affichées dans les infobulles « i » à côté des graphiques.
export const SOURCES = {
  pop: { titre: 'Populations de référence', producteur: 'INSEE', detail: `Population municipale ${A0} à ${A1}, via le paquet @etalab/decoupage-administratif.`, url: 'https://www.insee.fr/fr/statistiques/8680726' },
  histpop: { titre: 'Séries historiques du recensement : populations, naissances et décès (1968-2023)', producteur: 'INSEE, API Melodi (jeu DS_RP_SERIE_HISTORIQUE)', detail: 'Population municipale de chaque commune à neuf recensements, de 1968 à 2023, naissances et décès entre deux recensements, sur les limites communales de 2026. L’Eure et la France métropolitaine servent de comparaison.', url: 'https://www.insee.fr/fr/statistiques/9003931' },
  histage: { titre: 'Population par grandes tranches d’âge (2012, 2017, 2023)', producteur: 'INSEE, API Melodi (jeu DS_RP_POPULATION_PRINC)', detail: 'Moins de 20 ans, 20 à 64 ans, 65 ans et plus et 80 ans et plus, par commune, d’après le recensement. Le recul n’est que de 2012 à 2023 : l’INSEE ne publie pas de répartition par âge plus ancienne dans ces bases.', url: 'https://www.insee.fr/fr/statistiques/9005956' },
  geo: { titre: 'Contours et surfaces des communes', producteur: 'API Géo (IGN, INSEE)', detail: 'Découpage administratif en vigueur, surfaces en hectares.', url: 'https://geo.api.gouv.fr/decoupage-administratif' },
  dvf: { titre: 'Statistiques DVF', producteur: 'DGFiP, publié par data.gouv.fr', detail: 'Prix médian au m² et nombre de ventes de maisons et d’appartements sur les derniers semestres disponibles.', url: 'https://www.data.gouv.fr/datasets/statistiques-dvf' },
  gtfs: { titre: 'Réseau de bus SEMO (GTFS)', producteur: 'Agglo Seine-Eure, via Atoumod, sur transport.data.gouv.fr', detail: 'Lignes, tracés, arrêts et horaires théoriques. Les départs sont comptés pour un mardi type.', url: 'https://transport.data.gouv.fr/datasets/semo-val-de-reuil-louviers-seine-eure-agglo' },
  iris: { titre: 'Recensement de la population, base infracommunale (IRIS)', producteur: 'INSEE, contours IGN', detail: 'Population par quartier IRIS (recensement 2021) et contours des IRIS. Les communes de moins de 2 000 habitants forment un seul IRIS.', url: 'https://www.insee.fr/fr/statistiques/8268806' },
  carreaux: { titre: 'Données carroyées Filosofi (carreaux de 200 m)', producteur: 'INSEE', detail: 'Individus et ménages des ménages fiscaux, millésime 2021 : nombre d\u2019habitants, niveau de vie, âges, pauvreté. Les carreaux de moins de 11 ménages sont estimés. Ce n\u2019est pas la population légale : les chiffres diffèrent un peu de ceux des communes.', url: 'https://www.insee.fr/fr/statistiques/8735162' },
  elections: { titre: 'Résultats des élections par bureau de vote', producteur: 'Ministère de l’Intérieur, harmonisé par data.gouv.fr', detail: 'Inscrits, votants, blancs, nuls et voix par candidat ou liste, de 1999 à 2026, additionnés par commune. Regroupement en blocs politiques fait par ce site à partir des nuances du ministère.', url: 'https://www.data.gouv.fr/fr/datasets/donnees-des-elections-agregees/' },
  ban: { titre: 'Géocodage des adresses (Base adresse nationale)', producteur: 'IGN, service de géocodage de la Géoplateforme (données de la Base adresse nationale)', detail: 'L’adresse tapée est transformée en coordonnées par le service public de géocodage, directement depuis votre navigateur. Les zonages, plans de prévention et contours de bureaux sont ensuite comparés à ce point sur votre appareil. Le temps de trajet vers le médecin est calculé par le serveur d’itinéraires public d’OSRM (données OpenStreetMap) ; il reçoit uniquement les coordonnées de l’adresse et du cabinet.', url: 'https://geoservices.ign.fr/documentation/services/services-geoplateforme/geocodage' },
  bureaux: { titre: 'Contours des bureaux de vote (proposition)', producteur: 'data.gouv.fr (Etalab), d’après le Répertoire électoral unique de l’Insee', detail: 'Zones tracées autour des adresses des électeurs de chaque bureau de vote. Une approximation, qui n’a pas vocation à faire autorité : les limites réelles peuvent différer.', url: 'https://www.data.gouv.fr/fr/datasets/proposition-de-contours-des-bureaux-de-vote/' },
  dechets: { titre: 'Rapports annuels sur le service public des déchets', producteur: 'Agglo Seine-Eure', detail: 'Rapports 2019 à 2024 : tonnages par flux, déchèteries, traitement, coûts. Chiffres relevés à la main dans les PDF, avec la page de chaque valeur (fichier src/data/dechets.json du dépôt).', url: 'https://www.agglo-seine-eure.fr/wp-content/uploads/2025/10/AggloSeineEure_RA-dechets-2024.pdf' },
  eau: { titre: 'Rapports annuels sur le prix et la qualité des services d’eau et d’assainissement', producteur: 'Agglo Seine-Eure', detail: 'Rapports 2019 à 2024 : prix par commune, volumes, rendement, qualité, captages, stations d’épuration. Chiffres relevés à la main dans les PDF, avec la page de chaque valeur (fichier src/data/eau.json du dépôt).', url: 'https://www.agglo-seine-eure.fr/wp-content/uploads/2025/12/AggloSeineEure_Rapport-annuel-eau-assainissement-2024.pdf' },
  sispea: { titre: 'Observatoire des services publics d’eau et d’assainissement (SISPEA)', producteur: 'Office français de la biodiversité', detail: 'Rapport national sur l’exercice 2024 : prix moyen 4,89 €/m³ au 1er janvier 2025, rendement 79,2 %, renouvellement 0,61 %/an.', url: 'https://economie.eaufrance.fr/sites/default/files/2026-06/rapport_sispea_2024_vf.pdf' },
  ademe: { titre: 'Collecte des déchets par le service public', producteur: 'ADEME (base SINOE), publié par l’INSEE', detail: 'Moyenne nationale 2021 : 245 kg d’ordures ménagères et 549 kg de déchets (hors gravats) par habitant ; 660 kg dans l’Eure.', url: 'https://www.insee.fr/fr/statistiques/8574484' },
  sirene: { titre: 'Base Sirene des entreprises et de leurs établissements', producteur: 'INSEE, publiée sur data.gouv.fr', detail: 'Établissements en activité, secteur (NAF), tranche d’effectifs, dates de création et de fermeture, unités légales : stock du 1er décembre 2026, filtré sur les 60 communes. Aucun nom de personne physique n’est repris.', url: 'https://www.data.gouv.fr/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret' },
  ofgl: { titre: 'Comptes des groupements à fiscalité propre', producteur: 'OFGL, d’après les balances comptables de la DGFiP', detail: 'Agrégats du budget principal et des budgets annexes de l’agglo depuis 2020 (recettes, dépenses, épargne, dette), et des autres communautés d’agglomération de 100 000 à 300 000 habitants pour la comparaison.', url: 'https://data.ofgl.fr/explore/dataset/ofgl-base-gfp/' },
  orecan: { titre: 'Inventaires énergie, gaz à effet de serre et énergies renouvelables', producteur: 'ORECAN (observatoire régional énergie climat air de Normandie), Atmo Normandie et Biomasse Normandie', detail: 'Consommations et émissions par secteur et par énergie (2005 à 2023, années publiées), production renouvelable par filière (2004 à 2024), sur le périmètre actuel de l’agglo et pour toutes les intercommunalités normandes. Relevés dans l’outil d’export (fichier src/data/climat.json du dépôt).', url: 'https://orecan.fr/export-des-donnees-de-mon-territoire' },
  pcaet: { titre: 'Plan climat-air-énergie territorial (PCAET), stratégie', producteur: 'Agglo Seine-Eure', detail: 'Plan adopté en 2022 : objectifs de baisse de la consommation et des émissions en 2030 et 2050 par rapport à 2015, par secteur, et objectifs de production renouvelable par filière.', url: 'https://www.agglo-seine-eure.fr/wp-content/uploads/2023/03/AggloSeineEure_PCAET_Strategie_sept2022.pdf' },
  urbanisme: { titre: 'Zonages des plans locaux d’urbanisme (zones U, AU, A et N)', producteur: 'Géoportail de l’Urbanisme (IGN, ministère de la Transition écologique), API Carto', detail: 'Zonages du PLUiH, du PLUi valant SCoT et des plans communaux en vigueur (versions de février 2026), mesurés sur une grille de 25 m et ramenés à la surface de chaque commune. Fichier src/data/urbanisme.json du dépôt.', url: 'https://www.geoportail-urbanisme.gouv.fr/map/#tabs=search&territory=200089456' },
  pluih: { titre: 'PLUiH (plan local d’urbanisme intercommunal tenant lieu de programme local de l’habitat) et PLUi valant SCoT', producteur: 'Agglo Seine-Eure', detail: 'Objectifs de logements par commune (programme d’orientations et d’actions, 2020-2026), périodes, hectares ouverts à l’urbanisation, rapports de présentation et justifications. Chiffres relevés dans les PDF des documents en vigueur.', url: 'https://www.agglo-seine-eure.fr/plan-local-urbanisme-intercommunal-habitat/' },
  georisques: { titre: 'Risques d’inondation par commune : plans de prévention, arrêtés de catastrophe naturelle', producteur: 'Géorisques (ministère de la Transition écologique), base GASPAR', detail: 'Risques recensés dans chaque commune, plans de prévention des risques d’inondation (PPRI), atlas des zones inondables, territoire à risque important de Rouen-Louviers-Austreberthe, arrêtés de catastrophe naturelle depuis 1983. Relevé via l’API Géorisques le 14/12/2026 (fichier src/data/inondation.json).', url: 'https://www.georisques.gouv.fr/' },
  ppri: { titre: 'Zones réglementées des plans de prévention des risques d’inondation (PPRI)', producteur: 'DDTM de l’Eure, via data.gouv.fr', detail: 'Zones d’interdiction, zones constructibles sous conditions (et zone jaune hors aléa) des PPRI de l’Eure aval, de l’Eure moyenne, de l’Iton aval, de la boucle de Poses, de la Seine dans l’Eure et de l’Andelle, simplifiées à 6 m. Relevé le 15/12/2026 (fichier src/data/inondation-zones.json, script scripts/fetch-inondation-zones.py).', url: 'https://www.data.gouv.fr/datasets/zone-reglementee-du-ppri-de-la-seine/' },
  tri: { titre: 'Cartes des surfaces inondables du territoire à risque important de Rouen-Louviers-Austreberthe', producteur: 'DREAL Normandie et ministère de la Transition écologique, via Géorisques', detail: 'Surfaces inondables par débordement de cours d’eau pour trois scénarios (crue fréquente, moyenne, extrême), cartographiées au titre de la directive inondation (rapportage 2020), service WFS de Géorisques, simplifiées à 8 m. Relevé le 15/12/2026 (fichier src/data/inondation-crue.json, script scripts/fetch-inondation-crue.py).', url: 'https://www.georisques.gouv.fr/' },
  nappe: { titre: 'Zones sensibles aux remontées de nappe', producteur: 'BRGM, via Géorisques', detail: 'Carte de sensibilité aux remontées de nappe en deux classes, débordement de nappe et inondation de cave, calculée en cellules d’environ 250 m. Calque pris au service WMS de Géorisques le 15/12/2026 (fichiers public/inondation-nappe.png et src/data/inondation-nappe.json, script scripts/fetch-inondation-nappe.py).', url: 'https://www.georisques.gouv.fr/risques/inondation/remontee-de-nappe' },
  hubeau: { titre: 'Débits et hauteurs de l’Eure à Louviers', producteur: 'Hub’Eau, Hydroportail (SCHAPI, OFB)', detail: 'Station H438021010 (L’Eure à Louviers) : plus fort débit et plus haute hauteur de chaque année depuis 1971, d’après les maxima mensuels de l’API Hydrométrie.', url: 'https://hubeau.eaufrance.fr/page/api-hydrometrie' },
  sim2: { titre: 'Données changement climatique, SIM quotidienne (réanalyse SIM2)', producteur: 'Météo-France, publié sur data.gouv.fr (licence ouverte)', detail: 'Température moyenne et précipitations quotidiennes estimées par la chaîne Safran-Isba-Modcou sur une grille de mailles de 8 km, depuis 1958. Le site garde les 49 mailles autour de l’agglo, années complètes de 1959 à 2025 (fichiers public/data/sim2.bin et sim2-geo.json, script scripts/fetch-sim2.py).', url: 'https://www.data.gouv.fr/datasets/donnees-changement-climatique-sim-quotidienne' },
  meteo: { titre: 'Données climatologiques de base mensuelles', producteur: 'Météo-France, publié sur data.gouv.fr (licence ouverte)', detail: 'Températures moyennes, maximales et minimales, précipitations, jours de forte chaleur (au moins 30 °C) et jours de gel, relevés mensuels des stations du département de l’Eure (fichiers MENSQ_27). Le site agrège par année les stations d’Évreux-Huest, des Andelys et de Louviers, années complètes seulement (fichier src/data/temperatures.json).', url: 'https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-mensuelles' },
  atmo: { titre: 'Concentrations de polluants dans l’air : cartes annuelles modélisées et stations de mesure', producteur: 'Atmo Normandie', detail: 'Dioxyde d’azote, PM10 et PM2,5 : cartes de la région 2018-2025, lues en 818 points de l’agglo et moyennées par commune (pondérées par la population), moyennes annuelles mesurées aux stations de Val-de-Reuil et d’Évreux. Relevé le 14/12/2026.', url: 'https://api.atmonormandie.fr/' },
  atmoJour: { titre: 'Mesures journalières des polluants aux stations d’Évreux et de Val-de-Reuil', producteur: 'Atmo Normandie', detail: 'Concentrations moyennes sur 24 h de PM2,5, PM10, dioxyde d’azote et ozone, du 15/12/2025 au 14/12/2026 (le portail ne conserve que les 365 derniers jours). Les dernières valeurs sont provisoires. Relevé le 14/12/2026.', url: 'https://api.atmonormandie.fr/' },
  atmoEmis: { titre: 'Inventaire des émissions de polluants atmosphériques par intercommunalité', producteur: 'Atmo Normandie (inventaire v4.2.1)', detail: 'Oxydes d’azote, dioxyde de soufre, particules, monoxyde de carbone, benzène, COVNM et ammoniac émis sur le territoire de l’agglo, tous secteurs confondus, de 2005 à 2023. Relevé le 14/12/2026.', url: 'https://api.atmonormandie.fr/' },
  bpe: { titre: 'Base permanente des équipements (BPE)', producteur: 'INSEE', detail: 'Nombre d\u2019équipements et de services ouverts au public par commune au 1er janvier 2025 (écoles, santé, commerces, sport, services). Temps de trajet en voiture depuis la mairie jusqu\u2019à l\u2019équipement géolocalisé le plus proche (BPE géolocalisée 2026, itinéraires OpenStreetMap par OSRM), calculés par ce site. Fichier src/data/equipements.json du dépôt.', url: 'https://www.insee.fr/fr/metadonnees/source/serie/s1161' },
  ecoles: { titre: 'Effectifs d’élèves des écoles, collèges et lycées, annuaire de l’éducation', producteur: 'Ministère de l’Éducation nationale, via data.education.gouv.fr et data.gouv.fr', detail: 'Élèves et classes de chaque école depuis la rentrée 2009, élèves de chaque collège et lycée depuis la rentrée 2019, position des établissements (Annuaire de l’éducation). Fichiers relevés chaque semaine, publiés une fois par an après la rentrée (fichier src/data/ecoles.json, script scripts/fetch-ecoles.py).', url: 'https://www.data.gouv.fr/datasets/effectifs-deleves-par-ecole' },
  bpeEvol: { titre: 'Évolution du nombre d\u2019équipements et services (BPE)', producteur: 'INSEE', detail: 'Nombre de professionnels et d\u2019établissements de santé de l\u2019agglo, du département de l\u2019Eure et de la France métropolitaine au 1er janvier 2020 et au 1er janvier 2025 (jeu DS_BPE_EVOLUTION). Relevé automatique, fichier src/data/sante-evolution.json du dépôt.', url: 'https://www.insee.fr/fr/statistiques/3568638?sommaire=3568656' },
  medecins: { titre: 'Base permanente des équipements géolocalisée : médecins généralistes', producteur: 'INSEE, publié sur data.gouv.fr', detail: 'Lieux d\u2019exercice des médecins généralistes (type D265) avec leur nombre de médecins, sans nom ni adresse. Fichier src/data/medecins.json du dépôt.', url: 'https://www.data.gouv.fr/datasets/base-permanente-des-equipements-geolocalisee' },
  points: { titre: 'Données mobilité de l’agglo', producteur: 'Agglo Seine-Eure, via Atoumod', detail: 'Aires de covoiturage, stationnements et consignes vélo, pôles d’échange.', url: 'https://www.data.gouv.fr/datasets/stationnements-cyclables-seine-eure-agglo' },
};

// ---------- Réseau de bus (GTFS SEMO) ----------
export const reseau = { lignes: bus.lignes || [], arrets: bus.arrets || [], maj: bus.maj, url: bus.url, jourRef: bus.jourRef, jourRefs: bus.jourRefs || {}, validite: bus.validite };
export const aBus = reseau.lignes.length > 0;
export const heure = min => (min == null ? '–' : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);
export const trace = pts => 'M' + pts.map(([x, y]) => project(x, y).join(',')).join('L');
export const longueur = pts => pts.slice(1).reduce((s, p, i) => { const a = project(...pts[i]), b = project(...p); return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);

const parCommune = new Map();
for (const a of reseau.arrets) {
  if (!a.commune) continue;
  if (!parCommune.has(a.commune)) parCommune.set(a.commune, { arrets: [], passages: 0, lignes: new Set() });
  const o = parCommune.get(a.commune);
  o.arrets.push(a); o.passages += a.passages; a.lignes.forEach(l => o.lignes.add(l));
}
export const dessertes = communes.map(c => {
  const o = parCommune.get(c.code);
  return { c, arrets: o?.arrets || [], passages: o?.passages || 0, lignes: o ? reseau.lignes.filter(l => o.lignes.has(l.id)) : [], par1000: o ? (o.passages / c.population) * 1000 : 0 };
});
export const desservies = dessertes.filter(d => d.arrets.length);
export const sansBus = dessertes.filter(d => !d.arrets.length).map(d => d.c);
export const departs = reseau.arrets.reduce((s, a) => s + a.passages, 0);
export const desserteDe = code => dessertes.find(d => d.c.code === code);

// ---------- Immobilier : repères de l'agglo ----------
const med = v => { const a = v.filter(x => x != null).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
export const immo = {
  prixMaison: med(communes.map(c => raw.dvf?.[c.code]?.med_prix_m2_maison)),
  prixApt: med(communes.map(c => raw.dvf?.[c.code]?.med_prix_m2_appartement)),
  ventes: communes.reduce((s, c) => s + (raw.dvf?.[c.code]?.nb_ventes_apt_maison || 0), 0),
  ventesMaison: communes.reduce((s, c) => s + (raw.dvf?.[c.code]?.nb_ventes_maison || 0), 0),
  ventesApt: communes.reduce((s, c) => s + (raw.dvf?.[c.code]?.nb_ventes_appartement || 0), 0),
  communes: communes.filter(c => raw.dvf?.[c.code]?.med_prix_m2_maison).length,
};


// ---------- Carreaux de 200 m (INSEE, Filosofi) ----------
const dans = (pt, geo) => geo.some(poly => poly.some((r, k) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return k === 0 ? inside : false;
}));
export const carreaux = (() => {
  const cells = (car.cells || []).map(([x, y, ind, men, snv, pauv, jeunes, seniors, imp]) => {
    const com = communes.find(c => dans(laeaInverse(x + 100, y + 100), c.geo))?.nom || '';
    const coins = [[x, y], [x + 200, y], [x + 200, y + 200], [x, y + 200]].map(([a, b]) => project(...laeaInverse(a, b)));
    const pc = (a, b) => (a != null && b > 0 ? +((a / b) * 100).toFixed(1) : null);
    return {
      d: 'M' + coins.map(c => c.join(',')).join('L') + 'Z',
      v: [ind != null ? Math.round(ind) : null, men != null ? Math.round(men) : null, snv != null && ind > 0 ? Math.round(snv / ind) : null, pc(jeunes, ind), pc(seniors, ind), pc(pauv, men), imp, com],
    };
  });
  const habitants = cells.reduce((s, c) => s + (c.v[0] || 0), 0);
  return { cells, habitants, millesime: car.millesime, maj: car.maj, ok: cells.length > 100 };
})();
// Classe de 0 à 6 selon le rang (comme les cartes des communes) ; -1 si la valeur manque.
export function classesParRang(valeurs) {
  const tri = valeurs.filter(v => v != null).sort((a, b) => a - b), n = tri.length;
  return valeurs.map(v => {
    if (v == null) return -1;
    let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (tri[m] < v) lo = m + 1; else hi = m; }
    return Math.min(6, Math.floor((lo / Math.max(1, n - 1)) * 7));
  });
}

// ---------- Quartiers IRIS (INSEE / IGN) ----------
export const quartiers = (() => {
  const liste = (irisData.iris || []).map(i => ({ ...i, d: path(i.geo), commune: communes.find(c => c.code === i.com)?.nom || '' }));
  return { liste, habitants: liste.reduce((s, i) => s + (i.pop || 0), 0), millesime: irisData.millesime, ok: liste.length > 10 };
})();

// ---------- Prix au m² par zone d'environ 500 m (ventes géolocalisées DVF) ----------
export const grillePrix = (() => {
  const { dx, dy } = grilleData;
  const cells = (grilleData.cells || []).map(([ix, iy, nM, pM, nA, pA]) => ({
    d: 'M' + [[ix * dx, iy * dy], [(ix + 1) * dx, iy * dy], [(ix + 1) * dx, (iy + 1) * dy], [ix * dx, (iy + 1) * dy]].map(([x, y]) => project(x, y).join(',')).join('L') + 'Z',
    nM, pM, nA, pA,
  }));
  return { cells, annees: grilleData.annees || [], ok: cells.length > 20 };
})();
