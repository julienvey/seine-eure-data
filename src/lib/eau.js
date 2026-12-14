// Eau potable et assainissement : chiffres relevés dans les rapports annuels de l'Agglo Seine-Eure (src/data/eau.json).
import raw from '../data/eau.json';
import { communes, SEQ } from './data.js';

export const annees = raw.annees;
export const dernier = annees[annees.length - 1];
export const premier = annees[0];
export const france = raw.france;
export const noteMethode = raw.note;
export const captages = raw.captages;
export const qualite = raw.qualite;
export const stations = raw.stations;
export const anc = raw.anc;
export const serpn = new Set(raw.serpn);

// ---------- Prix par commune ----------
export const ANS_PRIX = raw.prix.annees;
export const notePrix = raw.prix.note;
export const rapportPrix = a => raw.prix.rapports[a];
export const prixCommune = code => raw.prix.communes[code] || null;
export const prix = (code, a) => prixCommune(code)?.v[ANS_PRIX.indexOf(a)] ?? null;
export const assaini = code => (prix(code, ANS_PRIX.at(-1)) ?? prix(code, ANS_PRIX[0])) > 3;

// Échelle de couleur continue, commune à toutes les années (pour comparer d'une année à l'autre).
const tous = Object.values(raw.prix.communes).flatMap(c => c.v).filter(v => v != null);
export const PMIN = Math.floor(Math.min(...tous) * 10) / 10;
export const PMAX = Math.ceil(Math.max(...tous) * 10) / 10;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export function couleurPrix(v) {
  if (v == null) return null;
  const t = Math.max(0, Math.min(1, (v - PMIN) / (PMAX - PMIN))) * (SEQ.length - 1);
  const i = Math.min(SEQ.length - 2, Math.floor(t)), f = t - i;
  const a = hex(SEQ[i]), b = hex(SEQ[i + 1]);
  return '#' + a.map((x, k) => Math.round(x + (b[k] - x) * f).toString(16).padStart(2, '0')).join('');
}
export const DEGRADE = `linear-gradient(90deg,${SEQ.join(',')})`;

// Groupes tarifaires : communes qui ont payé exactement le même prix chaque année.
export const groupes = (() => {
  const m = new Map();
  for (const c of communes) {
    const p = prixCommune(c.code);
    if (!p || p.v.some(v => v == null)) continue;
    const k = p.v.join('|');
    if (!m.has(k)) m.set(k, { v: p.v, communes: [], pop: 0 });
    const g = m.get(k); g.communes.push(c); g.pop += c.population;
  }
  return [...m.values()].sort((a, b) => b.v.at(-1) - a.v.at(-1) || b.pop - a.pop).map((g, i) => ({ ...g, id: 'g' + i, assaini: g.v.at(-1) > 3 }));
})();
export const groupeDe = code => groupes.find(g => g.communes.some(c => c.code === code))?.id ?? '';

// ---------- Réseau ----------
export const facture = p => p * 120;
export const anneesRenouv = r => 100 / r; // années pour renouveler tout le réseau au rythme r %/an
export const aEau = annees.length > 0;
