// Croisements entre thèmes : (1) zones « à urbaniser » du PLUiH x zones inondables, (2) accès aux soins et à l'école x âge des habitants.
// (1) vient de src/data/croisements.json (script scripts/build-croisements.py : intersections de polygones en Lambert 93).
// (2) est calculé ici : part des 65 ans et plus / des moins de 18 ans par commune (carreaux INSEE de 200 m, Filosofi 2021),
//     croisée avec les temps de trajet en voiture jusqu'au service le plus proche (BPE, src/lib/equipements.js).
import raw from '../data/croisements.json';
import { communes, carreaux } from './data.js';
import { distance, plusProche, compte, SV } from './equipements.js';

export const releve = raw.releve;
export const total = raw.total;
export const morceaux = raw.morceaux;

// ---------- 1. Zones à urbaniser inondables ----------
export const AU = [
  { id: 'auhab', label: 'À urbaniser, habitat', couleur: '#f0a500', i: 0 },
  { id: 'aueco', label: 'À urbaniser, activités', couleur: '#d98cd1', i: 1 },
  { id: 'au2', label: 'À urbaniser plus tard (2AU)', couleur: '#ffd966', i: 2 },
];
// [ha total, ha en interdiction, ha sous conditions, ha crue fréquente, moyenne, extrême] par commune et type d'AU
export const auParCommune = raw.communes;
export const lignesAu = communes.map(c => {
  const r = raw.communes[c.code];
  if (!r) return null;
  const s = i => AU.reduce((t, a) => t + r[a.id][i], 0);
  const ppri = s(1) + s(2);
  return { code: c.code, nom: c.nom, ha: s(0), z03: s(1), z02: s(2), ppri, frequent: s(3), moyen: s(4), extreme: s(5), par: Object.fromEntries(AU.map(a => [a.id, r[a.id]])) };
}).filter(Boolean);
export const concernees = lignesAu.filter(l => l.ppri >= 0.5 || l.extreme >= 0.5).sort((a, b) => Math.max(b.ppri, b.extreme) - Math.max(a.ppri, a.extreme));
export const parType = raw.par_type;

// ---------- 2. Accès aux soins et âge ----------
const AGE_SERVICES = [
  { id: 'generaliste', label: 'Médecin généraliste', groupe: 'seniors' },
  { id: 'pharmacie', label: 'Pharmacie', groupe: 'seniors' },
  { id: 'infirmier', label: 'Infirmier', groupe: 'seniors' },
  { id: 'kine', label: 'Kinésithérapeute', groupe: 'seniors' },
  { id: 'cardio', label: 'Cardiologue', groupe: 'seniors' },
  { id: 'urgences', label: 'Urgences', groupe: 'seniors' },
  { id: 'creche', label: 'Crèche', groupe: 'jeunes' },
  { id: 'ecole', label: 'École élémentaire', groupe: 'jeunes' },
  { id: 'college', label: 'Collège', groupe: 'jeunes' },
];
export const SERVICES_AGE = AGE_SERVICES.filter(s => SV[s.id]);

// Part des 65+ et des 0-17 ans, commune par commune, d'après les carreaux de 200 m (habitants des carreaux, secret statistique exclu).
const acc = {};
for (const c of carreaux.cells) {
  const [ind, , , j, s, , , nom] = c.v;
  if (!ind || !nom) continue;
  const a = (acc[nom] ||= { ind: 0, j: 0, s: 0, nj: 0, ns: 0 });
  a.ind += ind;
  if (j != null) { a.j += (ind * j) / 100; a.nj += ind; }
  if (s != null) { a.s += (ind * s) / 100; a.ns += ind; }
}
export const MIN_ABSENT = 35; // un service à plus de 30 minutes compte pour 35 dans les moyennes
export const lignesAge = communes.map(c => {
  const a = acc[c.nom];
  const pj = a && a.nj ? a.j / a.nj : null, ps = a && a.ns ? a.s / a.ns : null;
  const d = {};
  for (const s of SERVICES_AGE) {
    const m = distance(c.code, s.id), p = plusProche(c.code, s.id);
    d[s.id] = { min: m == null ? MIN_ABSENT : m, sur: compte(c.code, s.id) > 0, ou: p?.nom || '' };
  }
  return { code: c.code, nom: c.nom, pop: c.population, pj, ps, seniors: ps == null ? null : Math.round(ps * c.population), jeunes: pj == null ? null : Math.round(pj * c.population), d };
}).filter(l => l.ps != null && l.pj != null);

const somme = (f, g) => lignesAge.reduce((t, l) => t + (g(l) || 0), 0);
export const popAge = { pop: somme(0, l => l.pop), seniors: somme(0, l => l.seniors), jeunes: somme(0, l => l.jeunes) };
export const partSeniors = popAge.seniors / popAge.pop, partJeunes = popAge.jeunes / popAge.pop;

// Pour un service : temps moyen et part éloignée pour les habitants de tous âges, les 65+ ou les 0-17 ans.
export function bilanAge(id) {
  const out = {};
  for (const [g, f] of [['tous', l => l.pop], ['seniors', l => l.seniors], ['jeunes', l => l.jeunes]]) {
    const n = lignesAge.reduce((t, l) => t + f(l), 0);
    const w = lignesAge.reduce((t, l) => t + f(l) * l.d[id].min, 0);
    const sans = lignesAge.filter(l => !l.d[id].sur).reduce((t, l) => t + f(l), 0);
    const loin = lignesAge.filter(l => l.d[id].min > 10).reduce((t, l) => t + f(l), 0);
    out[g] = { n, moy: w / n, sans, loin };
  }
  return out;
}
export const bilans = Object.fromEntries(SERVICES_AGE.map(s => [s.id, bilanAge(s.id)]));
// Communes les plus âgées sans médecin sur place, pour un service donné.
export const fragiles = (id, seuil = 10) => lignesAge.filter(l => l.d[id].min > seuil && l.ps >= partSeniors).sort((a, b) => b.seniors - a.seniors);
