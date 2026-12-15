// Températures mesurées par Météo-France autour de l'agglo : relevés mensuels agrégés par année (src/data/temperatures.json).
import raw from '../data/temperatures.json';

export const stations = raw.stations.map(s => ({ ...s, an: Object.fromEntries(Object.entries(s.annees).map(([a, v]) => [+a, { tm: v[0], tx: v[1], tn: v[2], rr: v[3], chauds: v[4], gel: v[5] }])) }));
export const parNom = Object.fromEntries(stations.map(s => [s.nom, s]));
// Louviers a mesuré la température jusqu'en 2006 puis depuis 2023 ; Muids (8 km plus à l'est, même vallée, altitude voisine) prend le relais depuis 2005.
// Sur les deux premières années où les deux stations mesurent (2005 et 2006), elles diffèrent de moins de 0,1 °C en moyenne : on les raccorde en une série « Louviers–Muids ».
export const RACCORD = 2005;
export const LM = {
  nom: 'Louviers–Muids', num: 'Louviers 27375001 + Muids 27422001', lat: parNom.Louviers.lat, lon: parNom.Louviers.lon, alt: parNom.Louviers.alt,
  an: Object.fromEntries([...Object.entries(parNom.Louviers.an).filter(([a]) => +a < RACCORD), ...Object.entries(parNom.Muids.an).filter(([a]) => +a >= RACCORD)]),
};
// Séries continues qui portent les comparaisons.
export const SERIES = [parNom['Évreux-Huest'], parNom['Les Andelys'], LM];
export const COULEURS_ST = { 'Évreux-Huest': '#c0562b', 'Les Andelys': '#1b64be', 'Louviers–Muids': '#2f8f5b', Louviers: '#7a8794', Muids: '#7a8794' };
export const AN_MAX = Math.max(...SERIES.map(s => Math.max(...Object.keys(s.an))));
// Écart moyen Louviers / Muids sur les années communes.
export const ECART_RACCORD = (() => { const c = Object.keys(parNom.Louviers.an).filter(a => parNom.Muids.an[a] && +a <= 2006); return c.reduce((s, a) => s + parNom.Muids.an[a].tm - parNom.Louviers.an[a].tm, 0) / c.length; })();
// Deux périodes de 20 ans pour mesurer le réchauffement.
export const P0 = [1972, 1991], P1 = [AN_MAX - 19, AN_MAX];
export const REF = [1981, 2010];

const moy = (l) => l.reduce((s, x) => s + x, 0) / l.length;
export const valeurs = (s, k, a0, a1) => { const r = []; for (let a = a0; a <= a1; a++) if (s.an[a]?.[k] != null) r.push(s.an[a][k]); return r; };
export const moyenne = (s, k, [a0, a1]) => moy(valeurs(s, k, a0, a1));
export const ecart = (s, k = 'tm') => moyenne(s, k, P1) - moyenne(s, k, P0);
export const ecartMoyen = (k = 'tm') => moy(SERIES.map(s => ecart(s, k)));
// Moyenne des deux stations, année par année.
export const annees = (() => { const r = []; for (let a = Math.max(...SERIES.map(s => +Object.keys(s.an)[0])); a <= AN_MAX; a++) r.push(a); return r; })();
export const duo = (a, k) => moy(SERIES.map(s => s.an[a][k]));
export const moyDuo = (k, [a0, a1]) => moy(annees.filter(a => a >= a0 && a <= a1).map(a => duo(a, k)));
// Moyenne glissante sur 10 ans (années précédentes comprises).
export const glissante = (s, a) => { const v = valeurs(s, 'tm', Math.max(a - 9, +Object.keys(s.an)[0]), a); return v.length >= 8 ? moy(v) : null; };
// Plus chaude / plus froide année de chaque station.
export const extreme = (s, haut = true) => Object.entries(s.an).map(([a, v]) => [+a, v.tm]).sort((x, y) => (haut ? y[1] - x[1] : x[1] - y[1]))[0];
export const rang = (s, a) => Object.entries(s.an).map(([y, v]) => [+y, v.tm]).sort((x, y) => y[1] - x[1]).findIndex(x => x[0] === a) + 1;

// Échelle bleu → blanc → rouge pour un écart à la moyenne de référence (en °C).
const BLEU = [33, 102, 172], ROUGE = [178, 24, 43], BLANC = [247, 247, 247];
export const couleurEcart = (e, max = 2) => {
  const t = Math.max(-1, Math.min(1, e / max)), fin = t < 0 ? BLEU : ROUGE, k = Math.abs(t);
  return `rgb(${BLANC.map((b, i) => Math.round(b + (fin[i] - b) * k)).join(',')})`;
};
export const signe = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
