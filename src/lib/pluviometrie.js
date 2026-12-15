// Pluie mesurée par Météo-France autour de l'agglo : relevés mensuels (src/data/pluviometrie.json).
import raw from '../data/pluviometrie.json';

export const stations = raw.stations.map(s => ({ ...s, an: Object.fromEntries(Object.entries(s.annees).map(([a, v]) => [+a, { m: v.m, tot: Math.round(v.m.reduce((t, x) => t + x, 0)), j1: v.j1, j10: v.j10, j30: v.j30, ab: v.ab }])) }));
export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const MOIS_C = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
export const AN_MAX = Math.max(...stations.map(s => Math.max(...Object.keys(s.an))));
export const NORMALE = [1991, 2020], P0 = [1961, 1990], P1 = [AN_MAX - 29, AN_MAX];
export const COULEURS_ST = { Louviers: '#2f8f5b', 'Les Andelys': '#1b64be', 'Évreux-Huest': '#c0562b' };
export const SAISONS = [['Hiver', [11, 0, 1]], ['Printemps', [2, 3, 4]], ['Été', [5, 6, 7]], ['Automne', [8, 9, 10]]];

const moy = l => l.reduce((s, x) => s + x, 0) / l.length;
export const annees = s => Object.keys(s.an).map(Number);
export const valeurs = (s, f, [a0, a1]) => annees(s).filter(a => a >= a0 && a <= a1).map(a => f(s.an[a]));
export const moyenne = (s, f, p) => moy(valeurs(s, f, p));
export const tot = a => a.tot;
export const normale = s => moyenne(s, tot, NORMALE);
// Moyenne glissante sur 10 ans (années mesurées seulement).
export const glissante = (s, a) => { const v = valeurs(s, tot, [a - 9, a]); return v.length >= 8 ? moy(v) : null; };
export const extreme = (s, haut = true) => annees(s).map(a => [a, s.an[a].tot]).sort((x, y) => (haut ? y[1] - x[1] : x[1] - y[1]))[0];
export const moisMoyen = (s, i, p) => moyenne(s, a => a.m[i], p);
export const saison = (s, mois, p) => moyenne(s, a => mois.reduce((t, i) => t + a.m[i], 0), p);
// Plus fortes pluies en une journée (année, mm).
export const records = (s, n = 5) => annees(s).filter(a => s.an[a].ab).map(a => [a, s.an[a].ab[0]]).sort((x, y) => y[1] - x[1]).slice(0, n);

// Échelles de couleur : brun (sec) → blanc → bleu (humide).
const BRUN = [176, 112, 30], BLEU = [27, 100, 190], BLANC = [247, 247, 247];
const mix = (fin, k) => `rgb(${BLANC.map((b, i) => Math.round(b + (fin[i] - b) * k)).join(',')})`;
// Écart à la normale, en mm.
export const couleurEcart = (e, max = 250) => { const t = Math.max(-1, Math.min(1, e / max)); return mix(t < 0 ? BRUN : BLEU, Math.abs(t)); };
// Rapport à la moyenne du mois : 0,25 = quatre fois moins de pluie que d'habitude, 4 = quatre fois plus.
export const couleurRapport = r => { const t = Math.max(-1, Math.min(1, Math.log2(Math.max(r, 0.01)) / 1.6)); return mix(t < 0 ? BRUN : BLEU, Math.abs(t)); };
export const signe = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
