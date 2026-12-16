// Écoles, collèges et lycées : effectifs de l'Éducation nationale (src/data/ecoles.json, fabriqué par scripts/fetch-ecoles.py).
// Écoles : élèves et classes de chaque école depuis la rentrée 2009 ; collèges et lycées : élèves depuis la rentrée 2019.
// Une école fermée garde son historique (elle compte les années où elle était ouverte) : les totaux ne sont pas faussés par les fermetures.
import raw from '../data/ecoles.json';
import { communes } from './data.js';

export const releve = raw.releve;
export const genere = raw.genere;
export const AE = raw.annees_ecoles;            // rentrées des écoles
export const AS = raw.annees_second;            // rentrées des collèges et lycées
export const A_BASE = '2015';                   // comparaison sur dix ans pour les écoles
export const A_BASE_S = AS[0];                  // 2019 pour le second degré

export const NIVEAUX = [
  { id: 'ecoles', label: 'Écoles', un: 'école', couleur: '#2f6fbd', annees: AE, liste: raw.ecoles },
  { id: 'colleges', label: 'Collèges', un: 'collège', couleur: '#f0a500', annees: AS, liste: raw.colleges },
  { id: 'lycees', label: 'Lycées', un: 'lycée', couleur: '#c8503c', annees: AS, liste: raw.lycees },
];
export const NV = Object.fromEntries(NIVEAUX.map(n => [n.id, n]));
const eleves = (e, y) => (Array.isArray(e.h[y]) ? e.h[y][0] : e.h[y]) ?? 0;
export const effectif = (e, y) => eleves(e, y);
export const classes = (e, y) => (Array.isArray(e.h[y]) ? e.h[y][1] : 0);
const somme = (liste, y, f = eleves) => liste.reduce((s, e) => s + (e.h[y] != null ? f(e, y) : 0), 0);

// Séries du territoire : agglo, reste de l'Eure.
export const serie = id => {
  const n = NV[id], eure = raw.eure[id];
  const agglo = n.annees.map(y => somme(n.liste, y));
  const reste = n.annees.map((y, i) => eure[y] - agglo[i]);
  return { ...n, liste: undefined, agglo, reste };
};
export const evolution = (v, i0 = 0) => (v[v.length - 1] / v[i0] - 1) * 100;

export const ouverts = id => NV[id].liste.filter(e => e.ouvert);
export const total = (id, y) => somme(NV[id].liste, y);
export const nbOuvertes = y => raw.ecoles.filter(e => e.h[y] != null).length;
export const classesTotal = y => somme(raw.ecoles, y, classes);
export const eureClasses = raw.eure.classes;

// Années d'écoles : pic des effectifs de l'agglo.
export const totauxEcoles = AE.map(y => total('ecoles', y));
export const picIdx = totauxEcoles.indexOf(Math.max(...totauxEcoles));
export const pic = { annee: AE[picIdx], eleves: totauxEcoles[picIdx] };

// Par commune : écoles (y compris fermées), effectifs par rentrée.
export const lignes = communes.map(c => {
  const es = raw.ecoles.filter(e => e.c === c.code);
  const col = raw.colleges.filter(e => e.c === c.code), ly = raw.lycees.filter(e => e.c === c.code);
  const ser = AE.map(y => somme(es, y));
  const i0 = AE.indexOf(A_BASE), i1 = AE.length - 1;
  return {
    c, code: c.code, nom: c.nom, pop: c.population,
    ecoles: es, ouvertes: es.filter(e => e.ouvert), colleges: col.filter(e => e.ouvert), lycees: ly.filter(e => e.ouvert),
    ser, e0: ser[i0], e1: ser[i1], d: ser[i1] - ser[i0], pc: ser[i0] ? (ser[i1] / ser[i0] - 1) * 100 : null,
    max: Math.max(...ser),
    nCl: somme(es, AE[i1], classes),
  };
});
export const sansEcole = lignes.filter(l => !l.ecoles.length);
export const sansEcoleOuverte = lignes.filter(l => !l.ouvertes.length);
