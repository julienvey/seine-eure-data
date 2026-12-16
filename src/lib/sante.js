// Santé : médecins généralistes et pharmacies par habitant, évolution 2020-2025, communes les moins bien servies.
// - comptes par commune et temps de trajet : BPE de l'INSEE (src/data/equipements.json, voir src/lib/equipements.js) ;
// - lieux d'exercice des généralistes : BPE géolocalisée (src/data/medecins.json, scripts/fetch-medecins.py) ;
// - évolution 2020-2025 : INSEE, « Évolution du nombre d'équipements et services » (src/data/sante-evolution.json, scripts/fetch-sante.py),
//   disponible seulement pour l'agglo, le département et la France métropolitaine (pas par commune).
// - âge des habitants : carreaux Filosofi 2021 (voir src/lib/croisements.js).
import evo from '../data/sante-evolution.json';
import meds from '../data/medecins.json';
import eq from '../data/equipements.json';
import { communes, total, total0, A0, A1, project } from './data.js';
import { compte, distance, plusProche, nomDe } from './equipements.js';
import { lignesAge, partSeniors, MIN_ABSENT } from './croisements.js';

export const releve = evo.releve;
export const [AN0, AN1] = [evo.annees[0], evo.annees[evo.annees.length - 1]];
export const releveMedecins = meds.releve;
const popEure = eq.popEure, popReste = popEure - total;

// ---------- 1. Par habitant, comparé au reste de l'Eure ----------
export const PROS = [
  { id: 'generaliste', label: 'Médecin généraliste', types: ['D265'] },
  { id: 'dentiste', label: 'Dentiste', types: ['D277'] },
  { id: 'kine', label: 'Kinésithérapeute', types: ['D279'] },
  { id: 'infirmier', label: 'Infirmier', types: ['D281'] },
  { id: 'sage', label: 'Sage-femme', types: ['D278'] },
  { id: 'pharmacie', label: 'Pharmacie', types: ['D307'] },
];
const nbAgglo = types => communes.reduce((s, c) => s + types.reduce((t, ty) => t + (eq.communes[c.code]?.n[ty] || 0), 0), 0);
export const parHab = PROS.map(p => {
  const a = nbAgglo(p.types), e = p.types.reduce((s, t) => s + (eq.eure[t] || 0), 0) - a;
  return { ...p, n: a, nReste: e, agglo: (a / total) * 1e4, reste: (e / popReste) * 1e4 };
});
export const pro = id => parHab.find(p => p.id === id);

// ---------- 2. Lignes par commune ----------
const ages = Object.fromEntries(lignesAge.map(l => [l.code, l]));
const parCode = {};
for (const [lon, lat, n, code] of meds.points) (parCode[code] ||= []).push({ lon, lat, n });
export const lignes = communes.map(c => {
  const a = ages[c.code];
  const med = compte(c.code, 'generaliste'), pha = compte(c.code, 'pharmacie');
  const t = id => { const m = distance(c.code, id); return m == null ? MIN_ABSENT : m; };
  const ou = id => plusProche(c.code, id)?.nom || '';
  return {
    code: c.code, nom: c.nom, pop: c.population, med, pha,
    med10k: (med / c.population) * 1e4, pha10k: (pha / c.population) * 1e4,
    tMed: t('generaliste'), tPha: t('pharmacie'), tInf: t('infirmier'), tKine: t('kine'), tUrg: t('urgences'),
    ouMed: ou('generaliste'), ouPha: ou('pharmacie'),
    ps: a ? a.ps : null, seniors: a ? a.seniors : null,
  };
});
export const ligne = code => lignes.find(l => l.code === code);

export const sansMed = lignes.filter(l => l.med === 0);
export const sansPha = lignes.filter(l => l.pha === 0);
export const popSansMed = sansMed.reduce((s, l) => s + l.pop, 0);
export const pop10Med = lignes.filter(l => l.tMed > 10).reduce((s, l) => s + l.pop, 0);
export const pop10Pha = lignes.filter(l => l.tPha > 10).reduce((s, l) => s + l.pop, 0);
export const totalMed = lignes.reduce((s, l) => s + l.med, 0);
export const totalPha = lignes.reduce((s, l) => s + l.pha, 0);

// Concentration : trois communes (Louviers, Val-de-Reuil, Gaillon) contre les autres communes qui ont un médecin, contre celles qui n'en ont pas.
const TROIS = ['27375', '27701', '27275'];
const somme = (f, g) => lignes.filter(f).reduce((s, l) => s + g(l), 0);
export const concentration = [
  { id: 'trois', label: 'Louviers, Val-de-Reuil, Gaillon', couleur: '#1757ac', f: l => TROIS.includes(l.code) },
  { id: 'autres', label: 'Les autres communes avec un médecin', couleur: '#6aabf1', f: l => !TROIS.includes(l.code) && l.med > 0 },
  { id: 'sans', label: 'Les communes sans médecin', couleur: '#c8503c', f: l => l.med === 0 },
].map(g => ({ ...g, nb: lignes.filter(g.f).length, pop: somme(g.f, l => l.pop), med: somme(g.f, l => l.med) }));

// ---------- 3. Carte : métriques ----------
export const CLASSES_DENS = [
  { max: 0, label: 'Aucun médecin', couleur: '#c8503c' },
  { max: 5, label: 'Moins de 5 pour 10 000 hab.', couleur: '#f0a500' },
  { max: 10, label: 'De 5 à 10', couleur: '#ffd966' },
  { max: 20, label: 'De 10 à 20', couleur: '#6aabf1' },
  { max: Infinity, label: 'Plus de 20', couleur: '#1757ac' },
];
export const classeDens = v => (v <= 0 ? 0 : v < 5 ? 1 : v < 10 ? 2 : v < 20 ? 3 : 4);
export const CLASSES_TPS = [
  { label: 'Sur place', couleur: '#1757ac' },
  { label: 'Moins de 5 min', couleur: '#6aabf1' },
  { label: 'De 5 à 10 min', couleur: '#ffd966' },
  { label: 'De 10 à 15 min', couleur: '#f0a500' },
  { label: 'Plus de 15 min', couleur: '#c8503c' },
];
export const classeTps = min => (min <= 0 ? 0 : min <= 5 ? 1 : min <= 10 ? 2 : min <= 15 ? 3 : 4);

// Lieux d'exercice des généralistes (un point par cabinet, avec le nombre de médecins), projetés sur la carte de l'agglo.
export const cabinets = meds.points.map(([lon, lat, n, code]) => ({ xy: project(lon, lat), n, code, nom: nomDe(code), dedans: communes.some(c => c.code === code) }));

// ---------- 4. Évolution 2020-2025 ----------
const val = (type, g, an) => evo.types[type]?.[g]?.[an] ?? null;
// Pour une profession : effectifs de l'agglo, du reste de l'Eure (département moins agglo) et de la France métropolitaine, et variations.
export function evolution(type) {
  const a0 = val(type, 'agglo', AN0), a1 = val(type, 'agglo', AN1);
  const e0 = val(type, 'eure', AN0), e1 = val(type, 'eure', AN1);
  const f0 = val(type, 'france', AN0), f1 = val(type, 'france', AN1);
  const r0 = e0 == null ? null : e0 - (a0 || 0), r1 = e1 == null ? null : e1 - (a1 || 0);
  const v = (x, y) => (x ? (y / x - 1) * 100 : null);
  return { type, a0, a1, r0, r1, f0, f1, vAgglo: v(a0, a1), vReste: v(r0, r1), vFrance: v(f0, f1) };
}
// Professions avec assez d'effectifs dans l'agglo pour que la variation en % veuille dire quelque chose (au moins 6 en 2020).
export const EVO = [
  ['D265', 'Médecin généraliste'], ['D277', 'Dentiste'], ['D279', 'Kinésithérapeute'], ['D307', 'Pharmacie'],
  ['D280', 'Pédicure-podologue'], ['D278', 'Sage-femme'], ['D269', 'Psychiatre'],
].map(([t, label]) => ({ label, ...evolution(t) }));
// Petits effectifs : on montre les nombres, pas les pourcentages.
export const PETITS = [
  ['D113', 'Maison de santé'], ['D108', 'Centre de santé'], ['D266', 'Cardiologue'], ['D270', 'Ophtalmologue'], ['D276', 'Gynécologue'], ['D271', 'ORL'],
  ['D101', 'Hôpital'], ['D106', 'Urgences'], ['D302', 'Laboratoire d’analyses'],
].map(([t, label]) => ({ label, ...evolution(t) }));
export const evoMed = evolution('D265');
export const evoPha = evolution('D307');
// Médecins généralistes pour 10 000 habitants dans l'agglo : population 2020 pour 2020, la plus récente (2023) pour 2025.
export const dens0 = (evoMed.a0 / total0) * 1e4, dens1 = (evoMed.a1 / total) * 1e4;
export const pha0 = (evoPha.a0 / total0) * 1e4, pha1 = (evoPha.a1 / total) * 1e4;
export const annees = { A0, A1 };
export const popTotale = total, popTotale0 = total0, seniorsPart = partSeniors;
export const nbCabinets = cabinets.filter(c => c.dedans).length;
export const nbCommunes = communes.length;
