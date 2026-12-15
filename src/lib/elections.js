// Résultats électoraux des communes de l'agglo (src/data/elections.json, écrit par scripts/fetch-elections.py).
// Les voix y sont rangées par « nuance » politique attribuée par le ministère de l'Intérieur
// (ou par nom de candidat / de liste quand la nuance manque). On les regroupe ici en six grands blocs.
import raw from '../data/elections.json';
import rawBv from '../data/elections-bureaux.json';
import geoBv from '../data/bureaux.json';
import { communes } from './data.js';

export const BLOCS = [
  { id: 'xg', label: 'Extrême gauche', court: 'Ext. gauche', couleur: '#9c1f30' },
  { id: 'g', label: 'Gauche et écologistes', court: 'Gauche', couleur: '#e8578a' },
  { id: 'c', label: 'Centre', court: 'Centre', couleur: '#c98a12' },
  { id: 'd', label: 'Droite', court: 'Droite', couleur: '#3a7be0' },
  { id: 'xd', label: 'Extrême droite', court: 'Ext. droite', couleur: '#463f9c' },
  { id: 'div', label: 'Divers et listes locales', court: 'Divers', couleur: '#8d96a0' },
];
export const BLOC = Object.fromEntries(BLOCS.map(b => [b.id, b]));

// Nuances du ministère (codes de 1999 à 2026, avec les préfixes L = liste et BC- = binôme) et candidats.
const G = s => s.split(/\s+/).filter(Boolean);
const PAR_BLOC = {
  xg: G('EXG DXG LO LCR LXG ARTH BESA LAGU SCHI GLUC POUT')
    .concat(['NOM:ARTHAUD', 'NOM:POUTOU', 'NOM:LUTTE OUVRIÈRE', 'NOM:RÉVOLUTIONNAIRE']),
  g: G('COM FG FI SOC PS PRG RDG DVG UG NUP VEC ECO GAU PREP LPC LDG LVE LEC LGA LCOP LUGE HUE JOSP HOLL ROYA BUFF BOVE VOYN MAME TAUB CHEV JOLY MELE')
    .concat(['NOM:MÉLENCHON', 'NOM:HAMON', 'NOM:JADOT', 'NOM:HIDALGO', 'NOM:ROUSSEL', 'NOM:LA FRANCE INSOUMISE', 'NOM:EUROPE ÉCOLOGIE',
      "NOM:ENVIE D'EUROPE", 'NOM:URGENCE ÉCOLOGIE', "NOM:POUR L'EUROPE DES GENS", 'NOM:LISTE CITOYENNE']),
  c: G('CEN DVC UC LUC UDF LUDF UDFD MDM MODM LMC LCMD ENS REM UDI NCE HOR BAYR LEPA')
    .concat(['NOM:MACRON', 'NOM:RENAISSANCE', 'NOM:LES EUROPÉENS']),
  d: G('LR UMP RPR UD DVD DLF MPF RPF DSV DTE LDD LDR MAJ LMAJ LUCD BC-UCD CHIR SARK DUPO VILL BOUT MADE')
    .concat(['NOM:FILLON', 'NOM:PÉCRESSE', 'NOM:DUPONT-AIGNAN', 'NOM:UNION DROITE-CENTRE', 'NOM:DEBOUT LA FRANCE']),
  xd: G('FN FRN RN EXD DXD LXD REC UXD MNR MNA LEPE MEGR')
    .concat(['NOM:LE PEN', 'NOM:ZEMMOUR', 'NOM:PRENEZ LE POUVOIR', 'NOM:ENSEMBLE PATRIOTES', 'NOM:LISTE DE LA RECONQUÊTE']),
};
const CODE = new Map();
for (const [b, codes] of Object.entries(PAR_BLOC)) {
  for (const c of codes) {
    CODE.set(c, b);
    if (!c.startsWith('NOM:')) { CODE.set('L' + c, b); CODE.set('BC-' + c, b); }
  }
}
export const blocDe = k => CODE.get(k) || 'div';

export const TYPES = {
  pres: 'Présidentielle', legi: 'Législatives', euro: 'Européennes', muni: 'Municipales', regi: 'Régionales', dpmt: 'Départementales',
};
const parseId = id => { const [a, t, tour] = id.split('_'); return { annee: +a, type: t, tour: +tour.slice(1) }; };

const blocs = voix => {
  const o = Object.fromEntries(BLOCS.map(b => [b.id, 0]));
  for (const [k, v] of Object.entries(voix || {})) o[blocDe(k)] += v;
  return o;
};
const resume = t => t && ({
  inscrits: t.inscrits, votants: t.votants, blancsNuls: (t.blancs || 0) + (t.nuls || 0), exprimes: t.exprimes,
  part: t.inscrits ? t.votants / t.inscrits : null, blocs: blocs(t.voix), listes: t.candidats ?? Object.values(t.voix || {}).filter(v => v > 0).length,
});

const noms = new Map(communes.map(c => [c.code, c.nom]));
export const scrutins = (raw.elections || []).map(e => {
  const p = parseId(e.id);
  const parCommune = Object.fromEntries(Object.entries(e.communes).filter(([code]) => noms.has(code)).map(([code, t]) => [code, { ...resume(t), bureaux: t.bureaux }]));
  const somme = { inscrits: 0, votants: 0, blancs: 0, nuls: 0, exprimes: 0, voix: {} };
  for (const t of Object.values(e.communes)) {
    for (const k of ['inscrits', 'votants', 'blancs', 'nuls', 'exprimes']) somme[k] += t[k] || 0;
    for (const [k, v] of Object.entries(t.voix)) somme.voix[k] = (somme.voix[k] || 0) + v;
  }
  return {
    id: e.id, ...p,
    nom: `${TYPES[p.type] || p.type} ${p.annee}${p.tour === 2 ? ', 2d tour' : p.type === 'euro' ? '' : ', 1er tour'}`,
    court: `${TYPES[p.type]?.slice(0, 4) || p.type}. ${p.annee}${p.tour === 2 ? ' (T2)' : ''}`,
    agglo: { ...resume(somme), bureaux: Object.values(e.communes).reduce((s, t) => s + t.bureaux, 0) },
    eure: resume(e.eure),
    france: resume(e.france),
    communes: parCommune,
    complet: Object.keys(parCommune).length,
  };
}).sort((a, b) => a.annee - b.annee || a.tour - b.tour || a.type.localeCompare(b.type));

// ---------- Bureaux de vote ----------
// Contours approchés des bureaux (communes de plusieurs bureaux seulement) et, pour chaque scrutin, résultats des bureaux
// des communes dont les bureaux n'ont pas été redécoupés depuis (voir scripts/fetch-elections-bureaux.py).
// Chaque bureau est rangé en tableau compact : [inscrits, votants, exprimés, blancs et nuls, puis un nombre de voix par bloc].
export const bureaux = (geoBv.bureaux || []).filter(b => noms.has(b.commune));
const bvConnus = new Set(bureaux.map(b => b.id));
for (const s of scrutins) {
  const d = rawBv.elections?.[s.id];
  if (!d) continue;
  const o = {};
  for (const [id, [ins, vot, bn, ex, voix]] of Object.entries(d)) {
    if (!bvConnus.has(id)) continue;
    const bl = blocs(voix);
    o[id] = [ins, vot, ex, bn, ...BLOCS.map(b => bl[b.id])];
  }
  if (Object.keys(o).length) s.bureaux = o;
}
export const communesAvecBureaux = [...new Set(bureaux.map(b => b.commune))];

export const aElections = scrutins.length > 0;
export const premiersTours = scrutins.filter(s => s.tour === 1);
// Scrutins nationaux, où le regroupement en blocs se compare d'une élection à l'autre et avec la France.
export const nationaux = premiersTours.filter(s => ['pres', 'legi', 'euro'].includes(s.type));
export const dernier = [...nationaux].reverse()[0];
export const municipales = [...premiersTours].reverse().find(s => s.type === 'muni');
export const sourceElections = raw.meta?.source || 'https://www.data.gouv.fr/fr/datasets/donnees-des-elections-agregees/';

// Clés non reconnues (pour repérer une nuance à ajouter) : visibles dans la console au moment de la construction.
if (aElections) {
  const inconnues = new Set();
  for (const e of raw.elections) if (e.id.includes('_muni_') === false) for (const t of Object.values(e.communes)) for (const k of Object.keys(t.voix)) if (!CODE.has(k) && !['DIV', 'LDIV', 'BC-DIV', 'REG', 'LREG', 'NC', 'LNC', 'AUT', 'LAUT', 'CPNT', 'LCPNT'].includes(k)) inconnues.add(`${e.id}:${k}`);
  if (inconnues.size) console.warn('[élections] rangées en « Divers » :', [...inconnues].join(', '));
}
