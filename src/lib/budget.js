// Budget de l'Agglo Seine-Eure : comptes publiés par l'OFGL d'après les balances de la DGFiP (src/data/budget.json,
// écrit par scripts/fetch-budget.py). Montants en euros ; « par habitant » = population totale de l'année (DGF).
import raw from '../data/budget.json';

export const annees = raw.annees || [];
export const aBudget = annees.length > 0;
export const dernier = annees.at(-1);
export const premier = annees[0];
export const maj = raw.maj;
export const strate = raw.strate || { eph: {}, n: {} };
export const pop = a => raw.pop?.[a] ?? raw.pop?.[String(a)];
const get = (src, ag, a) => src?.[ag]?.[a] ?? src?.[ag]?.[String(a)] ?? 0;
export const m = (ag, a = dernier) => get(raw.bp, ag, a);            // budget principal, euros
export const h = (ag, a = dernier) => m(ag, a) / pop(a);            // budget principal, euros par habitant
export const hs = (ag, a = dernier) => get(strate.eph, ag, a);      // moyenne des agglos de même taille, euros par habitant
export const nStrate = a => strate.n?.[a] ?? strate.n?.[String(a)];

// Années de remboursement : dette / épargne brute (ce qu'il faudrait d'années d'épargne pour tout rembourser).
export const desendettement = (a = dernier) => m('Encours de dette', a) / m('Epargne brute', a);
export const desendettementStrate = (a = dernier) => hs('Encours de dette', a) / hs('Epargne brute', a);
export const SEUIL_DETTE = 12; // seuil de vigilance fixé par la loi de programmation des finances publiques 2018-2022

// Où va l'argent : toutes les dépenses du budget principal (fonctionnement puis investissement).
export const DEPENSES = [
  { id: 'perso', label: 'Salaires des agents', detail: 'Frais de personnel : rémunérations et cotisations.', ags: ['Frais de personnel'], couleur: '#1757ac', section: 'f' },
  { id: 'achats', label: 'Achats et services', detail: 'Fournitures, énergie, contrats de prestation (dont la collecte des déchets), locations, entretien.', ags: ['Achats et charges externes'], couleur: '#338ced', section: 'f' },
  { id: 'interv', label: 'Subventions et contributions', detail: 'Subventions aux associations et entreprises, contributions à d’autres organismes (syndicats, service incendie…).', ags: ["Dépenses d'intervention"], couleur: '#a2559e', section: 'f' },
  { id: 'autresf', label: 'Intérêts et autres charges', detail: 'Intérêts des emprunts et autres dépenses de fonctionnement.', ags: ['Charges financières', 'Autres dépenses de fonctionnement'], couleur: '#5d6b7e', section: 'f' },
  { id: 'equip', label: 'Travaux et équipements', detail: 'Dépenses d’équipement : bâtiments, voirie, réseaux, matériel, terrains.', ags: ["Dépenses d'équipement"], couleur: '#2f9e5c', section: 'i' },
  { id: 'subeq', label: 'Aides à l’investissement', detail: 'Subventions d’équipement versées aux communes, aux budgets annexes et à d’autres porteurs de projets.', ags: ["Subventions d'équipement versées", "Autres dépenses d'investissement"], couleur: '#8bc34a', section: 'i' },
  { id: 'remb', label: 'Remboursement des emprunts', detail: 'Part du capital des emprunts remboursée dans l’année.', ags: ["Remboursements d'emprunts hors GAD"], couleur: '#b0602a', section: 'i' },
];
// D'où vient l'argent. Les impôts sont nets de la fiscalité reversée aux communes (présentation de l'OFGL).
export const RECETTES = [
  { id: 'impots', label: 'Impôts et taxes', detail: 'Part de TVA versée par l’État, taxe d’ordures ménagères, cotisation foncière des entreprises… une fois déduit ce qui est reversé aux communes.', ags: ['Impôts et taxes'], couleur: '#1757ac' },
  { id: 'compens', label: 'Compensations et péréquation', detail: 'Ce que l’État verse pour compenser des impôts supprimés ou réduits (notamment ceux des usines depuis 2021) et les fonds de péréquation.', ags: ['Péréquations et compensations fiscales', 'Autres dotations de fonctionnement'], couleur: '#338ced' },
  { id: 'dgf', label: 'Dotation de l’État', detail: 'Dotation globale de fonctionnement (DGF).', ags: ['Dotation globale de fonctionnement'], couleur: '#a2559e' },
  { id: 'subv', label: 'Subventions et participations', detail: 'Aides reçues de la Région, du Département, de la CAF, de l’Europe…', ags: ['Subventions reçues et participations'], couleur: '#d9a400' },
  { id: 'ventes', label: 'Ventes et redevances', detail: 'Ventes de biens et de services, loyers, autres recettes de fonctionnement.', ags: ['Ventes de biens et services', 'Autres recettes de fonctionnement'], couleur: '#5d6b7e' },
  { id: 'invest', label: 'Recettes d’investissement', detail: 'Remboursement de TVA sur les travaux (FCTVA), subventions d’équipement reçues, ventes de terrains et bâtiments.', ags: ["Recettes d'investissement hors emprunts"], couleur: '#2f9e5c' },
  { id: 'emprunt', label: 'Emprunts', detail: 'Nouveaux emprunts signés dans l’année.', ags: ['Emprunts hors GAD'], couleur: '#b0602a' },
];
export const postes = (liste, a = dernier) => liste.map(p => {
  const v = p.ags.reduce((s, ag) => s + m(ag, a), 0);
  return { ...p, v, eph: v / pop(a) };
});
export const total = (liste, a = dernier) => postes(liste, a).reduce((s, p) => s + p.v, 0);

// Les budgets : le budget principal et les budgets annexes (services qui tiennent leur propre comptabilité).
const NOMS = {
  'CA SEINE EURE': 'Budget principal', 'TRANSPORTS - CASE': 'Transports (bus SEMO)', 'SCE ASSMT COLLECTIF - CASE': 'Assainissement collectif',
  'SCE EAU POTABLE - CASE': 'Eau potable', 'CHATEAU DE GAILLON - CASE': 'Château de Gaillon', 'GEMAPI - CASE': 'Rivières et inondations (GEMAPI)',
  'ACTIVITES ECONOMIQUES - CASE': 'Activités économiques', "AMENAGMT PARCS ET ZONES D'ACTIVITES-CASE": 'Parcs et zones d’activités',
  'GENDARMERIE - CASE': 'Gendarmerie', 'PROGRAMME LOCAL DE L\'HABITAT': 'Programme local de l’habitat', 'CRECHE D\'ENTREPRISES - CASE': 'Crèche d’entreprises',
  'LOTISSEMENT ECO-QUARTIER LOUVIERS - CASE': 'Écoquartier de Louviers', 'LOTISSEMENT ECOPARC 4 - CASE': 'Lotissement Écoparc 4',
  'RESEAU DE CHALEUR - CASE': 'Réseau de chaleur', 'SPANC - CASE': 'Assainissement non collectif (SPANC)',
};
export const budgets = Object.entries(raw.budgets || {}).map(([k, b]) => ({
  id: k, nom: NOMS[k] || k.replace(/ - CASE$/, '').toLowerCase().replace(/^./, c => c.toUpperCase()), principal: b.principal,
  dep: annees.map(a => b['Dépenses totales hors remb']?.[a] ?? b['Dépenses totales hors remb']?.[String(a)] ?? null),
  dette: b['Encours de dette']?.[dernier] ?? b['Encours de dette']?.[String(dernier)] ?? 0,
})).sort((x, y) => (y.principal - x.principal) || ((y.dep.at(-1) ?? 0) - (x.dep.at(-1) ?? 0)));

// Comparaison agglo par agglo (dernière année, budget principal).
const cmp = raw.comparaison || { agglos: {}, agregats: [] };
export const anneeCmp = cmp.annee;
export const SIREN = raw.siren;
export const agglos = Object.entries(cmp.agglos).map(([siren, g]) => ({ siren, nom: g.nom, p: g.p, v: g.v }));
export const parHab = (ag, sens = 1) => agglos.filter(g => g.v[ag] != null && g.p).map(g => ({ ...g, x: (sens * g.v[ag]) / g.p })).sort((a, b) => a.x - b.x);
export const mediane = xs => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
export const nomCourt = n => n.replace(/^Communauté d'agglomération (de |du |des |d'|de la )?/i, '').replace(/^CA (de |du |des |d')?/i, '');
export const source = raw.source;
