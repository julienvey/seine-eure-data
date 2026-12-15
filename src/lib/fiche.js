// Fiches commune : indicateurs d'une page, comparés à l'agglo. Chaque indicateur donne une valeur par commune,
// la valeur de l'agglo (selon sa nature : rapport des totaux, médiane ou moyenne des communes) et le rang de la commune sur 60.
import { communes, total, total0, A0, fmt, dec, euro, data, aBus, desserteDe } from './data.js';
import { parCode as entr, total as entTotal } from './entreprises.js';
import { parCode as urb } from './urbanisme.js';
import { ligne as eqLigne, compte as eqCompte, GRILLE as eqGrille } from './equipements.js';
import { prixCommune, prix as prixEau, ANS_PRIX, serpn } from './eau.js';
import { parCode as airParCode } from './air.js';
import { municipales } from './elections.js';

const somme = xs => xs.reduce((s, x) => s + x, 0);
const moyenne = xs => (xs.length ? somme(xs) / xs.length : null);
const mediane = xs => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const nombre = v => v != null && Number.isFinite(v);

const AN_EAU = ANS_PRIX.at(-1);
const muni = code => municipales?.communes?.[code];

// get(c) : valeur de la commune ; agglo(valeurs, communes) : valeur de référence ; bon : sens « plus est mieux » (null = neutre).
export const INDICATEURS = [
  { id: 'pop', groupe: 'Habitants', label: 'Population', get: c => c.population, show: v => fmt(v), agglo: () => total / communes.length, ref: 'moyenne des communes', unite: 'habitants' },
  { id: 'evo', groupe: 'Habitants', label: 'Évolution de la population', get: c => c.evo, show: v => (v > 0 ? '+' : '') + dec(v) + ' %', agglo: () => (total / total0 - 1) * 100, ref: 'agglo entière', unite: `depuis ${A0}` },
  { id: 'dens', groupe: 'Habitants', label: 'Densité', get: c => c.dens, show: v => fmt(v), agglo: () => total / somme(communes.map(c => c.km2)), ref: 'agglo entière', unite: 'hab. par km²' },
  { id: 'maison', groupe: 'Logement', label: 'Prix des maisons', get: c => data.dvf?.[c.code]?.med_prix_m2_maison, show: v => euro(v), agglo: vs => mediane(vs), ref: 'médiane des communes', unite: '€ par m²' },
  { id: 'appart', groupe: 'Logement', label: 'Prix des appartements', get: c => data.dvf?.[c.code]?.med_prix_m2_appartement, show: v => euro(v), agglo: vs => mediane(vs), ref: 'médiane des communes', unite: '€ par m²' },
  { id: 'urbain', groupe: 'Logement', label: 'Surface en zone urbaine', get: c => urb[c.code]?.part.urbaine, show: v => dec(v, 0) + ' %', agglo: () => null, ref: 'moyenne des communes', unite: 'de la commune' },
  { id: 'plui', groupe: 'Logement', label: 'Logements prévus au PLUiH', get: c => (urb[c.code]?.log ? (urb[c.code].log.n / c.population) * 1000 : null), show: v => dec(v, 0), agglo: () => { const l = communes.filter(c => urb[c.code]?.log); return (somme(l.map(c => urb[c.code].log.n)) / somme(l.map(c => c.population))) * 1000; }, ref: 'rapport des totaux', unite: 'pour 1 000 habitants' },
  { id: 'bus', groupe: 'Vie quotidienne', label: 'Départs de bus', get: c => (aBus ? desserteDe(c.code).par1000 : null), show: v => fmt(v), agglo: () => { const d = communes.map(c => desserteDe(c.code)); return (somme(d.map(x => x.passages)) / total) * 1000; }, ref: 'rapport des totaux', unite: 'par jour pour 1 000 habitants' },
  { id: 'equip', groupe: 'Vie quotidienne', label: 'Équipements et services', get: c => (eqLigne(c.code).bpe / c.population) * 1000, show: v => fmt(v), agglo: () => (somme(communes.map(c => eqLigne(c.code).bpe)) / total) * 1000, ref: 'rapport des totaux', unite: 'pour 1 000 habitants' },
  { id: 'services', groupe: 'Vie quotidienne', label: 'Services du quotidien sur place', get: c => eqGrille.filter(id => eqCompte(c.code, id) > 0).length, show: v => fmt(v), agglo: vs => moyenne(vs), ref: 'moyenne des communes', unite: `sur ${eqGrille.length}` },
  { id: 'entr', groupe: 'Économie', label: 'Établissements en activité', get: c => entr[c.code]?.p1000, show: v => fmt(v), agglo: () => (entTotal.n / total) * 1000, ref: 'rapport des totaux', unite: 'pour 1 000 habitants' },
  { id: 'eau', groupe: 'Environnement', label: 'Prix de l’eau', get: c => (prixCommune(c.code) && !serpn.has(c.code) ? prixEau(c.code, AN_EAU) : null), show: v => dec(v, 2), agglo: vs => moyenne(vs), ref: 'moyenne des communes', unite: `€ le m³, ${AN_EAU}` },
  { id: 'no2', groupe: 'Environnement', label: 'Dioxyde d’azote (air)', get: c => airParCode[c.code]?.v.no2.at(-1), show: v => dec(v, 1), agglo: () => { const l = communes.filter(c => airParCode[c.code]); return somme(l.map(c => airParCode[c.code].v.no2.at(-1) * c.population)) / somme(l.map(c => c.population)); }, ref: 'moyenne pondérée par la population', unite: 'µg/m³ en moyenne annuelle' },
  { id: 'part', groupe: 'Citoyenneté', label: `Participation aux municipales ${municipales?.annee ?? ''}`.trim(), get: c => { const m = muni(c.code); return m?.part != null ? m.part * 100 : null; }, show: v => dec(v, 0) + ' %', agglo: () => { const l = communes.map(c => muni(c.code)).filter(m => m?.inscrits); return l.length ? (somme(l.map(m => m.votants)) / somme(l.map(m => m.inscrits))) * 100 : null; }, ref: 'rapport des totaux', unite: 'des inscrits' },
];

// Calcule, pour une commune, les lignes de la fiche : valeur, valeur de l'agglo, écart en %, rang.
const cache = INDICATEURS.map(ind => {
  const vals = communes.map(c => ind.get(c)).map(v => (nombre(v) ? v : null));
  const ok = vals.filter(v => v != null);
  let ref = ind.agglo(ok, communes);
  if (ref == null && ind.id === 'urbain') ref = moyenne(ok);
  return { ind, vals, ref, n: ok.length, tri: [...ok].sort((a, b) => b - a) };
});

export function fiche(code) {
  const i = communes.findIndex(c => c.code === code);
  return cache.map(({ ind, vals, ref, n, tri }) => {
    const v = vals[i];
    return {
      id: ind.id, groupe: ind.groupe, label: ind.label, unite: ind.unite, refNote: ind.ref,
      v, texte: v == null ? null : ind.show(v),
      ref, refTexte: ref == null ? null : ind.show(ref),
      ecart: v != null && ref ? ((v - ref) / Math.abs(ref)) * 100 : null,
      rang: v == null ? null : tri.indexOf(v) + 1, sur: n,
      max: Math.max(v ?? 0, ref ?? 0),
      tous: tri, lo: tri.at(-1), hi: tri[0],
    };
  }).filter(l => l.v != null);
}
