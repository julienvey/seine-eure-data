// Urbanisme : zonages des plans locaux d'urbanisme de l'agglo (src/data/urbanisme.json), d'après le Géoportail de l'Urbanisme,
// et objectifs de logements du programme d'orientations et d'actions (POA) du PLUiH.
import raw from '../data/urbanisme.json';
import { communes, data, project } from './data.js';

export const releve = raw.releve;
export const note = raw.note;

// Les neuf grandes familles de zones, dans l'ordre des lettres de la carte (a à i).
export const CLASSES = [
  { id: 'uhab', lettre: 'a', label: 'Ville et villages', court: 'Habitat', groupe: 'urbaine', couleur: '#c8503c', detail: 'Zones urbaines à dominante d’habitat, commerces, services : centres anciens, quartiers résidentiels, hameaux densifiables.' },
  { id: 'ueco', lettre: 'b', label: 'Zones d’activités', court: 'Activités', groupe: 'urbaine', couleur: '#6f4fa0', detail: 'Zones urbaines d’usines, d’entrepôts, d’artisans et de commerces de périphérie.' },
  { id: 'uequ', lettre: 'c', label: 'Équipements', court: 'Équipements', groupe: 'urbaine', couleur: '#2f6fbd', detail: 'Zones urbaines réservées aux équipements publics : écoles, stades, hôpitaux, déchèteries.' },
  { id: 'auhab', lettre: 'd', label: 'À urbaniser, habitat', court: 'À urbaniser', groupe: 'urbaniser', couleur: '#f0a500', detail: 'Terrains aujourd’hui non construits que le plan ouvre à l’urbanisation, pour des logements (et équipements), à condition d’un projet d’ensemble.' },
  { id: 'aueco', lettre: 'e', label: 'À urbaniser, activités', court: 'À urbaniser', groupe: 'urbaniser', couleur: '#d98cd1', detail: 'Terrains à aménager pour de nouvelles zones d’activités économiques.' },
  { id: 'au2', lettre: 'f', label: 'À urbaniser plus tard (2AU)', court: '2AU', groupe: 'urbaniser', couleur: '#ffd966', detail: 'Réserves foncières à long terme, constructibles seulement après une révision ou une modification du plan.' },
  { id: 'agri', lettre: 'g', label: 'Agricole', court: 'Agricole', groupe: 'agri', couleur: '#cdd98f', detail: 'Terres cultivées protégées : on n’y construit que pour l’agriculture.' },
  { id: 'hameau', lettre: 'h', label: 'Hameaux en zone agricole ou naturelle', court: 'Hameaux', groupe: 'hameau', couleur: '#e58a4f', detail: 'Petits secteurs bâtis isolés, en zone agricole ou naturelle, où l’on peut tout de même construire quelques logements.' },
  { id: 'nat', lettre: 'i', label: 'Naturelle', court: 'Naturelle', groupe: 'nat', couleur: '#4e9a68', detail: 'Bois, prairies humides, berges, carrières et jardins : protégés de la construction.' },
];
const parLettre = Object.fromEntries(CLASSES.map((c, i) => [c.lettre, i]));

// Cinq grands ensembles pour les graphiques.
export const GROUPES = [
  { id: 'urbaine', label: 'Zones urbaines', couleur: '#c8503c', ids: ['uhab', 'ueco', 'uequ'] },
  { id: 'urbaniser', label: 'À urbaniser', couleur: '#f0a500', ids: ['auhab', 'aueco', 'au2'] },
  { id: 'hameau', label: 'Hameaux', couleur: '#e58a4f', ids: ['hameau'] },
  { id: 'agri', label: 'Agricoles', couleur: '#cdd98f', ids: ['agri'] },
  { id: 'nat', label: 'Naturelles', couleur: '#4e9a68', ids: ['nat'] },
];

// Surface par commune et par famille de zone, en hectares : on répartit la surface officielle de la commune
// au prorata des pixels classés (le zonage ne couvre ni les cours d'eau ni quelques bordures).
const idx = Object.fromEntries(communes.map(c => [c.code, c]));
const codes = data.communes.map(c => c.code); // l'ordre de territoire.json, celui des pixels (communes est trié par nom)
const DOC = {
  A: { id: 'A', label: 'PLUiH (ex-agglo Seine-Eure, 40 communes)', court: 'PLUiH', couleur: '#2f6fbd' },
  B: { id: 'B', label: 'PLUi valant SCoT (secteur de Gaillon, 17 communes)', court: 'PLUi valant SCoT', couleur: '#e58a4f' },
  C: { id: 'C', label: 'Plan communal', court: 'Plan communal', couleur: '#8b96a3' },
};
export const DOCS = DOC;
const gaillon = new Set(raw.documents.secteurGaillon);
export const docDe = code => (gaillon.has(code) ? 'B' : raw.documents.autres[code] ? 'C' : 'A');

export const lignes = codes.map((code, i) => {
  const c = idx[code], px = raw.pixels[i], zones = px.slice(0, 9), tot = zones.reduce((a, b) => a + b, 0);
  const ha = Object.fromEntries(CLASSES.map((k, j) => [k.id, tot ? (zones[j] / tot) * c.ha : 0]));
  const g = Object.fromEntries(GROUPES.map(G => [G.id, G.ids.reduce((s, id) => s + ha[id], 0)]));
  const log = raw.logements.communes[code] || null;
  return {
    code, nom: c.nom, population: c.population, ha: c.ha, zonee: tot > 0 && px[0] + px[1] + px[2] + px[6] + px[8] > 200, // la Harengère n'a pas de zonage
    docId: docDe(code), docNote: raw.documents.autres[code] || null, zones: ha, g,
    part: Object.fromEntries(GROUPES.map(G => [G.id, c.ha ? (g[G.id] / c.ha) * 100 : 0])),
    log: log ? { cat: log[0], n: log[1], lls: log[2] } : null,
  };
}).filter(l => l.zonee);
export const parCode = Object.fromEntries(lignes.map(l => [l.code, l]));
export const horsZonage = communes.filter(c => !parCode[c.code]).map(c => ({ code: c.code, nom: c.nom, note: raw.documents.autres[c.code] || 'sans zonage au Géoportail' }));

export const haTotal = k => lignes.reduce((s, l) => s + (k in l.zones ? l.zones[k] : l.g[k]), 0);
export const haZone = lignes.reduce((s, l) => s + Object.values(l.g).reduce((a, b) => a + b, 0), 0);
export const totalGroupe = id => haTotal(id);
export const partGroupe = id => (haTotal(id) / haZone) * 100;

// ---------- Carte : cases de 125 m ----------
const { cellM, lon0, lat0, rangs } = raw.carte;
const kx = 111320 * Math.cos((49.2 * Math.PI) / 180), ky = 110574;
const dLon = cellM / kx, dLat = cellM / ky;
// Pour chaque famille : un chemin SVG avec un rectangle par série de cases voisines.
export const carte = (() => {
  const chemins = CLASSES.map(() => []);
  const cases = CLASSES.map(() => 0);
  rangs.split('/').forEach((r, y) => {
    let x = 0;
    for (const [, l, n] of r.matchAll(/([.a-i])(\d*)/g)) {
      const w = n ? +n : 1;
      if (l !== '.') {
        const k = parLettre[l];
        const [xa, ya] = project(lon0 + x * dLon, lat0 - y * dLat), [xb, yb] = project(lon0 + (x + w) * dLon, lat0 - (y + 1) * dLat);
        chemins[k].push(`M${xa} ${ya}H${xb}V${yb}H${xa}Z`);
        cases[k] += w;
      }
      x += w;
    }
  });
  return CLASSES.map((c, k) => ({ ...c, d: chemins[k].join(''), cases: cases[k], ha: (cases[k] * cellM * cellM) / 1e4 }));
})();

// ---------- Logements du programme d'orientations et d'actions (POA) ----------
export const CATEGORIES = [
  { id: 'P', label: 'Pôle urbain', detail: 'Louviers, Val-de-Reuil, Léry, Le Vaudreuil, Incarville, Poses, Pinterville, La Haye-le-Comte.', couleur: '#c8503c' },
  { id: 'E', label: 'Pôles d’équilibre', detail: 'Communes relais, avec commerces et services : Pont-de-l’Arche, Alizay, Pîtres, Criquebeuf-sur-Seine, Igoville…', couleur: '#f0a500' },
  { id: 'V', label: 'Villages', detail: 'Petites communes rurales, où la production de logements reste modeste.', couleur: '#4e9a68' },
];
export const logements = lignes.filter(l => l.log).sort((a, b) => b.log.n - a.log.n || a.nom.localeCompare(b.nom, 'fr'));
export const logTotal = logements.reduce((s, l) => s + l.log.n, 0);
export const llsTotal = logements.reduce((s, l) => s + l.log.lls, 0);
export const logCat = id => logements.filter(l => l.log.cat === id).reduce((s, l) => s + l.log.n, 0);
export const periodePoa = raw.logements.periode;
