// Entreprises : établissements actifs de la base Sirene (INSEE) dans les 60 communes de l'agglo, agrégés par scripts/build-entreprises.py
// dans src/data/entreprises.json. Aucun nom de personne physique : les entrepreneurs individuels ne sont comptés qu'en nombre.
import raw from '../data/entreprises.json';
import { communes } from './data.js';

export const releve = raw.releve;
export const AN_PARTIEL = +raw.releve.slice(0, 4); // année du relevé : incomplète
export const FIN = AN_PARTIEL - 1; // dernière année civile complète

// Sept familles de secteurs, une couleur chacune (même ordre partout).
export const FAMILLES = {
  agri: { label: 'Agriculture', couleur: '#6c9a3c' },
  indus: { label: 'Industrie, énergie, eau et déchets', couleur: '#2370cd' },
  btp: { label: 'Construction', couleur: '#b0602a' },
  commerce: { label: 'Commerce, transports, hôtels et restaurants', couleur: '#d99a00' },
  services: { label: 'Services aux entreprises, immobilier, finance', couleur: '#7a52b3' },
  public: { label: 'Administration, enseignement, santé', couleur: '#169a88' },
  autres: { label: 'Loisirs et autres services', couleur: '#8b96a3' },
};
const NOMS = [
  ['A', 'Agriculture, sylviculture et pêche', 'agri'], ['B', 'Industries extractives (carrières)', 'indus'],
  ['C', 'Industrie manufacturière', 'indus'], ['D', 'Production d’énergie', 'indus'], ['E', 'Eau, assainissement et déchets', 'indus'],
  ['F', 'Construction', 'btp'], ['G', 'Commerce et réparation automobile', 'commerce'], ['H', 'Transports et entreposage', 'commerce'],
  ['I', 'Hôtels et restaurants', 'commerce'], ['J', 'Information et communication', 'services'], ['K', 'Banques et assurances', 'services'],
  ['L', 'Activités immobilières', 'services'], ['M', 'Conseil, ingénierie et activités spécialisées', 'services'],
  ['N', 'Services de soutien (intérim, nettoyage, sécurité)', 'services'], ['O', 'Administration publique', 'public'],
  ['P', 'Enseignement', 'public'], ['Q', 'Santé et action sociale', 'public'], ['R', 'Arts, spectacles et loisirs', 'autres'],
  ['S', 'Autres services (coiffure, associations…)', 'autres'],
];
export const sections = NOMS.filter(([id]) => raw.sections[id]).map(([id, label, fam]) => {
  const s = raw.sections[id];
  return { id, label, fam, couleur: FAMILLES[fam].couleur, ...s, mid: (s.lo + s.hi) / 2 };
});
export const parSection = Object.fromEntries(sections.map(s => [s.id, s]));
export const famille = id => FAMILLES[parSection[id]?.fam] ?? FAMILLES.autres;

// Tranches d'effectifs salariés de l'établissement (codes Sirene).
export const TR = { '00': [0, 0, '0 salarié (a déjà employé)'], '01': [1, 2, '1 à 2 salariés'], '02': [3, 5, '3 à 5 salariés'], '03': [6, 9, '6 à 9 salariés'], '11': [10, 19, '10 à 19 salariés'], '12': [20, 49, '20 à 49 salariés'], '21': [50, 99, '50 à 99 salariés'], '22': [100, 199, '100 à 199 salariés'], '31': [200, 249, '200 à 249 salariés'], '32': [250, 499, '250 à 499 salariés'], '41': [500, 999, '500 à 999 salariés'], '42': [1000, 1999, '1 000 à 1 999 salariés'], '51': [2000, 4999, '2 000 à 4 999 salariés'] };
export const milieu = tr => (TR[tr] ? (TR[tr][0] + TR[tr][1]) / 2 : 0);

export const total = (() => {
  const n = Object.values(raw.communes).reduce((s, c) => s + c.n, 0);
  const e = Object.values(raw.communes).reduce((s, c) => s + c.e, 0);
  const lo = Object.values(raw.communes).reduce((s, c) => s + c.lo, 0);
  const hi = Object.values(raw.communes).reduce((s, c) => s + c.hi, 0);
  return { n, e, lo, hi, mid: (lo + hi) / 2 };
})();

// Cinq classes de taille pour les 100 carrés.
export const CLASSES = [
  { id: 'sans', label: 'Sans salarié', trs: ['NN', '00'], couleur: '#cfd6de' },
  { id: 'p', label: '1 à 9 salariés', trs: ['01', '02', '03'], couleur: '#9dc8f7' },
  { id: 'm', label: '10 à 49 salariés', trs: ['11', '12'], couleur: '#338ced' },
  { id: 'g', label: '50 à 249 salariés', trs: ['21', '22', '31'], couleur: '#1757ac' },
  { id: 'tg', label: '250 salariés et plus', trs: ['32', '41', '42', '51'], couleur: '#e0701b' },
].map(c => ({
  ...c,
  n: c.trs.reduce((s, t) => s + (raw.tailles[t] || 0), 0),
  sal: c.trs.reduce((s, t) => s + (raw.tailles[t] || 0) * milieu(t), 0),
}));
export const salTotal = CLASSES.reduce((s, c) => s + c.sal, 0);

// 100 carrés par la méthode du plus fort reste.
export function cent(vals) {
  const tot = vals.reduce((a, b) => a + b, 0);
  const brut = vals.map(v => (v / tot) * 100), base = brut.map(Math.floor);
  let reste = 100 - base.reduce((a, b) => a + b, 0);
  brut.map((b, i) => [b - base[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (reste-- > 0) base[i]++; });
  return base;
}

// Années : créations (entrepreneurs individuels / sociétés et autres), fermetures, stock fin d'année.
export const ANS = Object.entries(raw.annees).map(([a, v]) => ({ an: +a, ...v })).filter(a => a.an >= 2005);
export const an = y => ANS.find(a => a.an === y);

// Communes
export const lignes = communes.map(c => {
  const v = raw.communes[c.code] || { n: 0, e: 0, lo: 0, hi: 0, cr: 0, fe: 0 };
  return { code: c.code, nom: c.nom, population: c.population, ...v, p1000: (v.n / c.population) * 1000, cr1000: (v.cr / c.population) * 1000 / 5 };
});
export const parCode = Object.fromEntries(lignes.map(l => [l.code, l]));

export const cellules = raw.cellules;
export const employeurs = raw.employeurs.map(([nom, com, s, tr, g, lon, lat]) => ({ nom, com, s, tr, g, lon, lat, lo: TR[tr][0], hi: TR[tr][1], mid: milieu(tr) }));
export const TYPES = { prive: { label: 'Entreprise privée', couleur: '#2370cd' }, pub: { label: 'Collectivité ou établissement public', couleur: '#e0701b' }, asso: { label: 'Association', couleur: '#169a88' } };
export const nb2049 = raw.effectifs_20_49;
export const enregistres = raw.enregistres;
export const nonDiffusibles = raw.non_diffusibles;
