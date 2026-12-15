// Équipements : Base permanente des équipements (BPE) de l'INSEE, millésime 2025, relevée pour les 60 communes
// (src/data/equipements.json, fabriqué par scripts/bpe/build.py). Compte les équipements et services ouverts au public,
// par commune. Les trajets jusqu'au service le plus proche sont calculés en voiture, de la mairie de la commune jusqu'à l'adresse géolocalisée
// de l'équipement le plus proche (BPE géolocalisée, itinéraires OpenStreetMap par OSRM).
import raw from '../data/equipements.json';
import { communes, total } from './data.js';

export const releve = raw.releve;
export const LABELS = raw.labels;
export const SERVICES = raw.services;
export const SV = Object.fromEntries(SERVICES.map(s => [s.id, s]));
export const tousCommunes = communes;
const parCode = Object.fromEntries(communes.map(c => [c.code, c]));
export const nomDe = code => parCode[code]?.nom ?? raw.noms[code] ?? code;
export const dansAgglo = code => !!parCode[code];

// Familles d'équipements, pour les barres empilées.
export const THEMES = [
  { id: 'commerces', label: 'Commerces', couleur: '#f0a500', test: t => t[0] === 'B' },
  { id: 'sante', label: 'Santé', couleur: '#c8503c', test: t => t[0] === 'D' && '123'.includes(t[1]) },
  { id: 'social', label: 'Petite enfance, aînés, action sociale', couleur: '#8e5fb5', test: t => t[0] === 'D' && !'123'.includes(t[1]) },
  { id: 'enseignement', label: 'Enseignement', couleur: '#2f6fbd', test: t => t[0] === 'C' },
  { id: 'sport', label: 'Sport, culture et loisirs', couleur: '#4e9a68', test: t => t[0] === 'F' },
  { id: 'services', label: 'Services du quotidien', couleur: '#6b7785', test: t => t[0] === 'A' },
  { id: 'autres', label: 'Transports et tourisme', couleur: '#1aa6b7', test: t => t[0] === 'E' || t[0] === 'G' },
];
const themeDe = t => THEMES.find(h => h.test(t)).id;

export const nb = (code, types) => types.reduce((s, t) => s + (raw.communes[code]?.n[t] || 0), 0);
export const typesDe = id => SV[id].types;
export const compte = (code, id) => nb(code, typesDe(id));

// Par commune : total retenu, par famille, total BPE.
export const lignes = communes.map(c => {
  const n = raw.communes[c.code].n;
  const th = Object.fromEntries(THEMES.map(h => [h.id, 0]));
  let tot = 0;
  for (const [t, v] of Object.entries(n)) { th[themeDe(t)] += v; tot += v; }
  return { c, code: c.code, nom: c.nom, pop: c.population, th, tot, bpe: raw.communes[c.code].t };
});
export const ligne = code => lignes.find(l => l.code === code);

// Éloignement jusqu'au service le plus proche, en minutes de voiture : 0 sur place (la commune a l'équipement), sinon le trajet
// depuis la mairie jusqu'à l'équipement le plus proche, { min, km (par la route), vol (à vol d'oiseau), code, nom } de sa commune.
export const distance = (code, id) => {
  if (compte(code, id) > 0) return 0;
  const a = raw.acces[code]?.[id];
  return a ? a[0] : null;
};
export const plusProche = (code, id) => {
  if (compte(code, id) > 0) return null;
  const a = raw.acces[code]?.[id];
  return a ? { min: a[0], km: a[1], code: a[2], nom: nomDe(a[2]), vol: a[3] } : null;
};

// Classes d'éloignement (bornes hautes en minutes de voiture, couleurs du bleu, proche, au rouge, loin).
export const CLASSES = [
  { id: 0, max: 0, label: 'Sur place', couleur: '#1757ac' },
  { id: 1, max: 5, label: 'Moins de 5 min', couleur: '#6aabf1' },
  { id: 2, max: 10, label: 'De 5 à 10 min', couleur: '#ffd966' },
  { id: 3, max: 15, label: 'De 10 à 15 min', couleur: '#f0a500' },
  { id: 4, max: Infinity, label: 'Plus de 15 min', couleur: '#c8503c' },
];
export const classe = min => (min == null ? 4 : min <= 0 ? 0 : min <= 5 ? 1 : min <= 10 ? 2 : min <= 15 ? 3 : 4);
export const km = v => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const minutes = v => `${Math.max(1, Math.round(v))} min`;

// Résumé d'un service : communes qui l'ont, habitants éloignés.
export function bilan(id) {
  const o = communes.map(c => ({ c, d: distance(c.code, id), n: compte(c.code, id) }));
  const sans = o.filter(x => x.d !== 0);
  const pop = (f) => o.filter(f).reduce((s, x) => s + x.c.population, 0);
  return {
    id, label: SV[id].label, total: o.reduce((s, x) => s + x.n, 0),
    avec: o.length - sans.length, sans: sans.length,
    popSans: pop(x => x.d !== 0), pop10: pop(x => x.d > 10), pop15: pop(x => x.d > 15),
    loin: [...sans].sort((a, b) => (b.d ?? 99) - (a.d ?? 99)).slice(0, 5).map(x => ({ nom: x.c.nom, code: x.c.code, km: x.d })),
  };
}

// Colonnes de la grille « votre commune a-t-elle… ».
export const GRILLE = ['ecole', 'college', 'creche', 'generaliste', 'pharmacie', 'dentiste', 'boulangerie', 'epicerie', 'supermarche', 'poste', 'banque', 'biblio', 'gymnase', 'gare'];
export const COURT = { ecole: 'École', college: 'Collège', creche: 'Crèche', generaliste: 'Médecin', pharmacie: 'Pharmacie', dentiste: 'Dentiste', boulangerie: 'Boulangerie', epicerie: 'Épicerie', supermarche: 'Supermarché', poste: 'Poste', banque: 'Banque', biblio: 'Bibliothèque', gymnase: 'Gymnase', gare: 'Gare' };
// Cartes d'éloignement : services proposés par des boutons.
export const CARTE = ['generaliste', 'pharmacie', 'dentiste', 'ophtalmo', 'boulangerie', 'supermarche', 'poste', 'banque', 'creche', 'college', 'lycee', 'gymnase', 'piscine', 'biblio', 'cinema', 'urgences', 'gare'];

// Commerces alimentaires : une commune qui n'en a aucun n'a ni boulangerie, ni épicerie, ni supermarché, ni boucher.
export const ALIMENTAIRE = ['B104', 'B105', 'B201', 'B202', 'B204', 'B206', 'B207', 'B208', 'B209', 'B210'];
export const sansAlimentaire = communes.filter(c => nb(c.code, ALIMENTAIRE) === 0);
export const total_ = total;

// Densité : équipements pour 10 000 habitants, agglo contre le reste de l'Eure.
const popReste = raw.popEure - total;
const DENS = [
  ['Médecin généraliste', ['D265']], ['Dentiste', ['D277']], ['Kinésithérapeute', ['D279']], ['Infirmier', ['D281']], ['Pharmacie', ['D307']],
  ['Boulangerie', ['B207']], ['Supermarché', ['B104', 'B105']], ['École', ['C107', 'C108', 'C109']],
  ['Crèche', ['D502', 'D509']], ['Accueil de loisirs', ['D505']], ['Gymnase', ['F121']], ['Tennis', ['F103']], ['Bibliothèque', ['F307']], ['Restaurant', ['A504']], ['Borne de recharge', ['B326']],
];
export const densites = DENS.map(([label, types]) => {
  const a = communes.reduce((s, c) => s + nb(c.code, types), 0);
  const e = types.reduce((s, t) => s + (raw.eure[t] || 0), 0) - a;
  return { label, n: a, nReste: e, agglo: (a / total) * 1e4, reste: (e / popReste) * 1e4 };
}).sort((x, y) => y.agglo / y.reste - x.agglo / x.reste);
export const totalRetenu = lignes.reduce((s, l) => s + l.tot, 0);
export const totalBpe = lignes.reduce((s, l) => s + l.bpe, 0);
export const popReste_ = popReste;
