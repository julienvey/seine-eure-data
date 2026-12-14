// Plan climat : énergie, gaz à effet de serre et énergies renouvelables de l'agglo (src/data/climat.json),
// d'après l'ORECAN (observatoire régional énergie climat air de Normandie), et objectifs du PCAET 2022.
import raw from '../data/climat.json';

export const annees = raw.annees;                 // années d'inventaire (non continues)
export const dernier = annees.at(-1);
export const premier = annees[0];
export const REF = raw.pcaet.ref;                 // année de référence du plan climat (2015)
export const pcaet = raw.pcaet;
export const pop = raw.pop2023;
export const SIREN = raw.siren;
export const note = raw.note;
const iy = a => annees.indexOf(a);

// Secteurs : ordre et couleurs vérifiés au validateur de palette (gris volontaire pour l'industrie).
export const SECTEURS = [
  { id: 'Transport routier', label: 'Transport routier', court: 'Routes', detail: 'Voitures, camions, bus et deux-roues qui roulent sur le territoire, y compris l’autoroute A13 et les poids lourds de passage.', couleur: '#3b78c9' },
  { id: 'Résidentiel', label: 'Logements', court: 'Logements', detail: 'Chauffage, eau chaude, cuisson et électricité des habitations.', couleur: '#d9a400' },
  { id: 'Industrie hors branche énergie', label: 'Industrie', court: 'Industrie', detail: 'Usines du territoire : combustibles brûlés, électricité et procédés.', couleur: '#5d6b7e' },
  { id: 'Agriculture', label: 'Agriculture', court: 'Agriculture', detail: 'Engins agricoles, élevage (méthane des ruminants) et engrais azotés (protoxyde d’azote).', couleur: '#2f9e5c' },
  { id: 'Tertiaire', label: 'Bureaux, commerces, services', court: 'Tertiaire', detail: 'Bureaux, commerces, écoles, hôpitaux… et fluides frigorigènes des climatisations.', couleur: '#a2559e' },
  { id: 'autres', label: 'Trains, fleuve, déchets', court: 'Autres', detail: 'Transport ferroviaire et fluvial, traitement des déchets et des eaux usées.', couleur: '#b0602a', ids: ['Transport non routier', 'Déchets'] },
];
const ids = s => s.ids || [s.id];
const somme = (obj, s, i) => ids(s).reduce((t, k) => t + (obj[k]?.[i] || 0), 0);

// Valeur d'un secteur pour une année (conso en GWh, ges en tonnes).
export const secteur = (quoi, s, a = dernier) => somme(quoi === 'ges' ? raw.gesSecteur : raw.consoSecteur, s, iy(a));
export const total = (quoi, a = dernier) => SECTEURS.reduce((t, s) => t + secteur(quoi, s, a), 0);
export const serie = (quoi, s) => annees.map(a => (s ? secteur(quoi, s, a) : total(quoi, a)));

// Énergies (colonne de gauche du diagramme de flux) : produits pétroliers, gaz, électricité…
export const ENERGIES = [
  { id: 'Produits pétroliers', label: 'Pétrole', detail: 'Carburants, fioul, GPL.', couleur: '#b0602a' },
  { id: 'Gaz Naturel', label: 'Gaz', detail: 'Gaz naturel du réseau.', couleur: '#3b78c9' },
  { id: 'Electricité', label: 'Électricité', detail: 'Pour les émissions : celles des centrales qui la produisent, comptées chez le consommateur.', couleur: '#d9a400' },
  { id: 'Bois-énergie', label: 'Bois', detail: 'Bois de chauffage des maisons et chaudières à bois de l’industrie. Le CO2 du bois n’est pas compté (il est réabsorbé par la forêt qui repousse) : restent le méthane et le protoxyde d’azote de la combustion.', couleur: '#2f9e5c' },
  { id: 'Autres énergies renouvelables', label: 'Biocarburants et autres', detail: 'Surtout la part de biocarburants mélangée au gazole et à l’essence.', couleur: '#7ab8f0' },
  { id: 'Chaleur et froid issus de réseau', label: 'Réseaux de chaleur', detail: 'Chauffage urbain distribué par un réseau de chaleur.', couleur: '#a2559e' },
  { id: 'Autres énergies non renouvelables', label: 'Autres', detail: 'Combustibles non renouvelables divers.', couleur: '#8b96a3' },
  { id: 'Hors combustion', label: 'Sans combustion', detail: 'Gaz émis sans rien brûler : élevage et engrais, fuites de fluides frigorigènes, procédés industriels, décharges.', couleur: '#5d6b7e', gesSeul: true },
];
// Matrice énergie × secteur pour le dernier inventaire.
export const matrice = quoi => {
  const m = quoi === 'ges' ? raw.mat23 : raw.matC23;
  return ENERGIES.filter(e => quoi === 'ges' || !e.gesSeul).map(e => ({ ...e, v: SECTEURS.map(s => ids(s).reduce((t, k) => t + (m[`${k}|${e.id}`] || 0), 0)) }))
    .filter(e => e.v.some(x => x > 0));
};

// Objectifs du PCAET (variation en % par rapport à 2015) appliqués à l'inventaire ORECAN actuel de 2015.
export const objectif = (quoi, s, an) => {
  const o = s ? pcaet[quoi][s.id] : pcaet[quoi].total;
  return o ? o[String(an)] : null;
};
export const cible = (quoi, an, s) => {
  const o = objectif(quoi, s, an);
  if (o == null) return null;
  return (s ? secteur(quoi, s, REF) : total(quoi, REF)) * (1 + o / 100);
};
export const evo = (quoi, s, a = dernier) => ((s ? secteur(quoi, s, a) : total(quoi, a)) / (s ? secteur(quoi, s, REF) : total(quoi, REF)) - 1) * 100;

// ---------- Énergies renouvelables produites sur le territoire (MWh) ----------
export const prodAnnees = raw.prodAnnees;
export const prodDernier = prodAnnees.at(-1);
const pi = a => prodAnnees.indexOf(a);
const mwh = (f, a) => ['elec', 'chal', 'inj'].reduce((t, k) => t + (raw.prod[f]?.[k]?.[pi(a)] || 0), 0);
// Filières regroupées comme dans la stratégie du PCAET (pour comparer aux objectifs).
export const FILIERES = [
  { id: 'Bois et biomasse', label: 'Bois', detail: 'Bois brûlé dans les maisons (≈ 14 600 foyers), les chaufferies collectives et industrielles, et une centrale de cogénération au bois qui produit à la fois chaleur et électricité.', src: ['Bois domestique', 'Bois collectif et industriel', 'Bois cogénération'], couleur: '#2f9e5c' },
  { id: 'Hydraulique', label: 'Hydraulique', detail: 'Barrages et moulins sur la Seine et l’Eure, dont la centrale du barrage de Poses.', src: ['Hydraulique'], couleur: '#3b78c9' },
  { id: 'Biogaz', label: 'Biogaz', detail: 'Méthaniseurs : électricité, chaleur et gaz injecté dans le réseau. Chiffres couverts par le secret statistique avant 2023 (moins de trois installations).', src: ['Biogaz'], couleur: '#b0602a' },
  { id: 'Solaire', label: 'Solaire', detail: 'Panneaux photovoltaïques (électricité) et chauffe-eau solaires.', src: ['Solaire Photovoltaïque', 'Solaire thermique'], couleur: '#d9a400' },
  { id: 'Pompes à chaleur', label: 'Pompes à chaleur', detail: 'Chaleur puisée dans l’air extérieur par les pompes à chaleur.', src: ['Aérothermie'], couleur: '#a2559e' },
  { id: 'Géothermie', label: 'Géothermie', detail: 'Chaleur puisée dans le sol.', src: ['Géothermie'], couleur: '#7ab8f0' },
  { id: 'Éolien', label: 'Éolien', detail: 'Aucune éolienne sur le territoire.', src: [], couleur: '#8b96a3' },
];
export const prodFiliere = (f, a = prodDernier) => f.src.reduce((t, s) => t + mwh(s, a), 0) / 1000; // GWh
export const prodTotale = (a = prodDernier) => FILIERES.reduce((t, f) => t + prodFiliere(f, a), 0);
export const enrObjectif = (f, an) => pcaet.enr[f.id]?.[pcaet.enr.annees.indexOf(an)] ?? null;
export const enrObjectifTotal = an => Object.entries(pcaet.enr).filter(([k, v]) => Array.isArray(v) && k !== 'annees').reduce((t, [, v]) => t + v[pcaet.enr.annees.indexOf(an)], 0);
export const pv = { mw: raw.prod['Solaire Photovoltaïque'].mw, n: raw.prod['Solaire Photovoltaïque'].n };

// ---------- Comparaison avec les intercommunalités normandes ----------
export const cmp = raw.comparaison;
export const INDIC = [
  { id: 'ges', label: 'Émissions', unite: 't CO2e/hab.', v: e => (e.ges * 1000) / e.pop, d: 1, detail: 'Gaz à effet de serre émis sur le territoire, par habitant.' },
  { id: 'ges_transport', label: 'Émissions des transports routiers', unite: 't CO2e/hab.', v: e => (e.ges_transport * 1000) / e.pop, d: 1, detail: 'Dépend beaucoup des autoroutes et grands axes qui traversent le territoire.' },
  { id: 'ges_residentiel', label: 'Émissions des logements', unite: 't CO2e/hab.', v: e => (e.ges_residentiel * 1000) / e.pop, d: 2, detail: 'Chauffage et électricité des habitations.' },
  { id: 'conso', label: 'Énergie consommée', unite: 'MWh/hab.', v: e => (e.conso * 1000) / e.pop, d: 0, detail: 'Toute l’énergie consommée sur le territoire (logements, entreprises, transports), par habitant.' },
  { id: 'couv', label: 'Part d’énergies renouvelables', unite: '%', v: e => (e.enr / e.conso) * 100, d: 0, detail: 'Énergie renouvelable produite sur le territoire, rapportée à l’énergie consommée.' },
];
export const nomCourt = n => n.replace(/^(CC|CA|CU) (de la |des |du |de l'|d'|de )?/, '').replace(/^Métropole /, '').replace(/ Agglomération$| Agglo$/, '');
export const mediane = xs => { const s = [...xs].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

export const aClimat = annees.length > 0;
