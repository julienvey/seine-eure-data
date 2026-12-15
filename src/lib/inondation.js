// Risque inondation : Géorisques (base GASPAR : risques par commune, plans de prévention, atlas, territoires à risque important,
// arrêtés de catastrophe naturelle) et Hub'Eau (crues de l'Eure à Louviers depuis 1971). Fichier src/data/inondation.json.
import raw from '../data/inondation.json';
import zraw from '../data/inondation-zones.json';
import craw from '../data/inondation-crue.json';
import nraw from '../data/inondation-nappe.json';
import { communes } from './data.js';
import { parCode as urbParCode } from './urbanisme.js';

export const releve = raw.releve;
export const releveZones = zraw.releve;
// Polygones (lon/lat) par plan de prévention et par famille de zone.
export const ZONES_PAR_PLAN = zraw.plans.flatMap(p => p.z.map(z => ({ plan: p.plan, id: z.id, polygones: z.polygones })));

// Zones réglementées des PPRI, tracées en polygones (lon/lat) : interdiction (03) et constructible sous conditions (02).
export const ZONES = [
  { id: '03', label: 'Zone d’interdiction (rouge ou verte selon le plan)', court: 'Interdiction', couleur: '#1b5ea8', detail: 'Zone la plus exposée : on n’y construit pratiquement plus.' },
  { id: '02', label: 'Zone constructible sous prescriptions (bleue)', court: 'Sous conditions', couleur: '#79b6ea', detail: 'Exposée à un aléa plus faible : on peut y construire en respectant des règles (planchers surélevés, pas de sous-sol…).' },
];

// Les six plans de prévention des risques d'inondation (PPRI) qui couvrent l'agglo.
export const BASSINS = [
  { id: 'eure-aval', nom: 'Eure aval', ppr: 'PPRN-I - Eure aval', cours: 'Eure, de Louviers à Acquigny', couleur: '#1d6fa5', interdit: 'zone verte' },
  { id: 'eure-moy', nom: 'Eure moyenne', ppr: 'PPRN-I - Eure moyenne', cours: 'Eure, autour de Pacy et de Cailly', couleur: '#3aa6a0', interdit: 'zone verte' },
  { id: 'iton', nom: 'Iton aval', ppr: 'PPRN-I - Iton aval', cours: 'Iton, de Gauville à Acquigny', couleur: '#7a5fb0', interdit: 'zone rouge' },
  { id: 'poses', nom: 'Boucle de Poses', ppr: 'PPRN-I - Boucle de Poses', cours: 'Seine, de Poses à Pont-de-l’Arche, avec les confluences', couleur: '#d9822b', interdit: 'zone rouge' },
  { id: 'seine-eure', nom: 'Seine dans l’Eure', ppr: 'PPRN-I - Seine dans l\'Eure', cours: 'Seine, de Vernon à Poses (amont)', couleur: '#c8503c', interdit: 'zone verte' },
  { id: 'andelle', nom: 'Vallée de l’Andelle', ppr: 'PPRN-I de la vallée de l\'Andelle', cours: 'Andelle, jusqu’à la Seine', couleur: '#7d9a2e', interdit: 'zone verte' },
];
const parPpr = Object.fromEntries(BASSINS.map(b => [b.ppr, b]));
export const bassinDe = id => BASSINS.find(b => b.id === id);

export const STATUTS = [
  { id: 'ppri', label: 'Plan de prévention (PPRI) approuvé', couleur: '#1d6fa5' },
  { id: 'risque', label: 'Risque reconnu, sans plan de prévention', couleur: '#9cc4e8' },
  { id: 'aucun', label: 'Aucun risque d’inondation recensé', couleur: '#d7dce1' },
];

const dedoublonne = ev => {
  const vu = new Set();
  return ev.filter(e => { const k = e.join('|'); if (vu.has(k)) return false; vu.add(k); return true; });
};

export const lignes = communes.map(c => {
  const r = raw.communes[c.code];
  const ev = dedoublonne(r.ev);
  const ppr = r.ppr.filter(p => !p[2]).map(p => ({ nom: p[0], bassin: parPpr[p[0]], maj: p[4] }));
  const revision = r.ppr.some(p => p[2]);
  const statut = ppr.length ? 'ppri' : r.r.includes('11') ? 'risque' : 'aucun';
  const crues = ev.filter(e => e[2] === 'C'), nappes = ev.filter(e => e[2] === 'N');
  const annees = [...new Set(ev.map(e => e[0].slice(0, 4)))].sort();
  const u = urbParCode[c.code];
  const auHa = u ? u.zones.auhab + u.zones.aueco + u.zones.au2 : 0;
  return {
    code: c.code, nom: c.nom, population: c.population, statut, ppr, revision,
    nappe: r.r.includes('116'), tri: !!r.tri, azi: r.azi.map(a => a.split('|')[0]).filter(a => a !== 'Atlas des PHEC'),
    atlas: r.azi.some(a => a.startsWith('Atlas')),
    ev, crues, nappes, annees, nCrues: crues.length, nNappes: nappes.length, n: ev.length, auHa,
    absent: !!r.absent,
    z: (() => { const s = zraw.communes[c.code]; return { ha03: s.z03, ha02: s.z02, p03: s.p03, p02: s.p02, p: s.p, pExp: s.p03 + s.p02, part: s.p ? ((s.p03 + s.p02) / s.p) * 100 : 0 }; })(),
  };
});
export const parCode = Object.fromEntries(lignes.map(l => [l.code, l]));

export const nb = f => lignes.filter(f).length;
export const popSi = f => lignes.filter(f).reduce((s, l) => s + l.population, 0);
export const popTotal = lignes.reduce((s, l) => s + l.population, 0);

// Épisodes par année : nombre de communes reconnues en catastrophe naturelle (inondation) dont l'événement commence cette année-là.
export const ANNEES_EV = (() => {
  const m = {};
  for (const l of lignes) for (const a of l.annees) {
    const o = (m[a] ||= { annee: +a, crue: [], nappe: [] });
    if (l.crues.some(e => e[0].startsWith(a))) o.crue.push(l.nom);
    if (l.nappes.some(e => e[0].startsWith(a))) o.nappe.push(l.nom);
  }
  return Object.values(m).sort((a, b) => a.annee - b.annee);
})();
export const premiere = ANNEES_EV[0].annee, derniere = ANNEES_EV.at(-1).annee;

// Eure à Louviers : plus fort débit et plus haute hauteur de chaque année (maximum des relevés mensuels), depuis 1971.
export const station = raw.louviers.station;
export const SERIE = Object.keys(raw.louviers.q).map(a => ({
  annee: +a,
  q: raw.louviers.q[a][0] / 1000, // m³/s
  mois: raw.louviers.q[a][1],
  h: raw.louviers.h[a] / 1000, // m
  catnat: !!parCode['27375'].annees.includes(a),
}));
export const qMax = SERIE.reduce((a, b) => (b.q > a.q ? b : a));
export const hMax = SERIE.reduce((a, b) => (b.h > a.h ? b : a));
export const qMed = (() => { const v = SERIE.map(s => s.q).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; })();
export const pExpTotal = lignes.reduce((s, l) => s + l.z.pExp, 0);
export const pCartoTotal = lignes.reduce((s, l) => s + l.z.p, 0);
export const haExpTotal = lignes.reduce((s, l) => s + l.z.ha03 + l.z.ha02, 0);

// Cartes de crue du TRI de Rouen-Louviers (trois scénarios emboîtés) et remontées de nappe (BRGM).
export const releveCrue = craw.releve;
export const CRUES = [
  { id: 'extreme', court: 'Extrême', label: 'Crue extrême (rare, de l’ordre de 1 chance sur 1 000 par an)', couleur: '#cfe3f5', detail: 'Crue exceptionnelle, bien plus forte que celles connues. C’est l’enveloppe maximale.' },
  { id: 'moyen', court: 'Moyenne', label: 'Crue moyenne (de l’ordre de 1 chance sur 100 par an)', couleur: '#6fa8dc', detail: 'Crue centennale : environ 1 chance sur 100 de se produire chaque année.' },
  { id: 'frequent', court: 'Fréquente', label: 'Crue fréquente (de l’ordre de 1 chance sur 10 par an)', couleur: '#1b5ea8', detail: 'Crue décennale : environ 1 chance sur 10 de se produire chaque année.' },
];
export const CRUE_POLYGONES = craw.scenarios.map(s => ({ id: s.id, polygones: s.polygones }));
export const crueParCode = craw.communes;
export const crueLignes = lignes
  .map(l => ({ l, c: craw.communes[l.code] }))
  .filter(({ c }) => c && c.p_extreme >= 20)
  .map(({ l, c }) => ({ code: l.code, nom: l.nom, p: c.p, pf: c.p_frequent, pm: c.p_moyen, pe: c.p_extreme, hf: c.h_frequent, hm: c.h_moyen, he: c.h_extreme, ha: c.ha }));
export const crueTotal = Object.values(craw.communes).reduce((t, c) => ({ p: t.p + c.p, pf: t.pf + c.p_frequent, pm: t.pm + c.p_moyen, pe: t.pe + c.p_extreme, he: t.he + c.h_extreme }), { p: 0, pf: 0, pm: 0, pe: 0, he: 0 });
export const releveNappe = nraw.releve;
export const nappeParCode = nraw.communes;
export const NAPPE_BLOCS = nraw.blocs;
export const nappeTotal = Object.values(nraw.communes).reduce((t, c) => ({ p: t.p + c.p, pdeb: t.pdeb + c.pdeb, pcave: t.pcave + c.pcave, ha: t.ha + c.ha, deb: t.deb + c.deb, cave: t.cave + c.cave }), { p: 0, pdeb: 0, pcave: 0, ha: 0, deb: 0, cave: 0 });
export const NAPPES = [
  { id: 'deb', label: 'Débordement de nappe possible', court: 'Débordement', couleur: '#0b5f8c', detail: 'La nappe peut affleurer, voire sortir du sol, quand elle est très haute.' },
  { id: 'cave', label: 'Inondation de cave possible', court: 'Cave', couleur: '#7dc3e1', detail: 'La nappe peut monter jusque dans les sous-sols sans sortir du sol.' },
];
export const nappeLignes = lignes.map(l => ({ l, n: nraw.communes[l.code] })).filter(({ n }) => n.pdeb + n.pcave >= 20)
  .map(({ l, n }) => ({ code: l.code, nom: l.nom, p: n.p, pdeb: n.pdeb, pcave: n.pcave, ha: n.ha, deb: n.deb, cave: n.cave }));
