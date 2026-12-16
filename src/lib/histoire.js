// Population depuis 1968 : séries du recensement par commune (src/data/population-histoire.json, scripts/fetch-population-histoire.py).
// Format d'un territoire : p = population à chaque recensement (annees), n et d = naissances et décès entre deux recensements,
// a = [moins de 20 ans, 20-64 ans, 65 ans et plus, dont 80 ans et plus] en 2012, 2017 et 2023.
import raw from '../data/population-histoire.json';
import { communes as base } from './data.js';

export const AN = raw.annees, AGES = raw.ages, MAJ = raw.maj;
export const I = Object.fromEntries(AN.map((a, i) => [a, i]));
export const PERIODES = AN.slice(1).map((a, i) => [AN[i], a]);

const somme = (l, k, f = x => x) => { const n = l[0][k].length; return Array.from({ length: n }, (_, i) => f(l, i)); };
const sommeAges = ts => ts[0].a.map((_, i) => ts[0].a[i].map((_, q) => ts.reduce((s, t) => s + t.a[i][q], 0)));
const regrouper = ts => ({ p: somme(ts, 'p', (l, i) => l.reduce((s, t) => s + t.p[i], 0)), n: somme(ts, 'n', (l, i) => l.reduce((s, t) => s + t.n[i], 0)), d: somme(ts, 'd', (l, i) => l.reduce((s, t) => s + t.d[i], 0)), a: sommeAges(ts) });

export const communes = base.map(c => ({ code: c.code, nom: c.nom, ...raw.communes[c.code] }));
export const parCode = Object.fromEntries(communes.map(c => [c.code, c]));
export const agglo = { nom: 'Agglo Seine-Eure', ...regrouper(communes) };
export const sansVdR = { nom: 'Agglo sans Val-de-Reuil', ...regrouper(communes.filter(c => c.code !== '27701')) };
export const eure = { nom: 'Eure', ...raw.eure };
export const france = { nom: 'France métropolitaine', ...raw.france };
export const VDR = '27701';

import { soldes, fmtSigne, pcSigne } from './histoire-calc.js';
export { fmtSigne, pcSigne };
export const soldesDe = t => soldes(t, AN);
export const evo = (t, a, b = 2023) => t.p[I[b]] / t.p[I[a]] - 1;
// Parts d'âge (0 : moins de 20 ans, 1 : 20-64 ans, 2 : 65 ans et plus, 3 : 80 ans et plus) en proportion de la population totale de l'année.
export const part = (t, annee, q) => { const a = t.a[AGES.indexOf(annee)]; return a[q] / (a[0] + a[1] + a[2]); };

export const pc = (x, d = 0) => (x * 100).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %';
