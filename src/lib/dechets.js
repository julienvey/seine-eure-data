// Déchets : chiffres relevés dans les rapports annuels de l'Agglo Seine-Eure (src/data/dechets.json).
import raw from '../data/dechets.json';

// Les grandes familles de déchets, dans l'ordre où elles remplissent la poubelle (du bas vers le haut).
// Couleurs vérifiées avec le validateur de palette (gris volontaire pour les ordures résiduelles).
export const FAMILLES = [
  { id: 'omr', label: 'Ordures ménagères', court: 'Ordures', detail: 'Le bac gris : tout ce qui n’est pas trié, brûlé à l’incinérateur.', flux: ['omr'], couleur: '#5d6b7e' },
  { id: 'verre', label: 'Verre', court: 'Verre', detail: 'Bouteilles et bocaux déposés dans les colonnes à verre.', flux: ['verre'], couleur: '#2f9e5c' },
  { id: 'emb', label: 'Emballages et papiers', court: 'Emballages', detail: 'Le bac jaune et les colonnes à papier.', flux: ['emb', 'papier'], couleur: 'light-dark(#d9a400,#c79500)' },
  { id: 'vegetaux', label: 'Déchets verts et biodéchets', court: 'Verts', detail: 'Bacs marron (tontes, tailles, restes de repas) et déchets verts déposés en déchèterie.', flux: ['vegetaux'], couleur: '#b0602a' },
  { id: 'tries', label: 'Autres apports triés', court: 'Autres triés', detail: 'Bois, meubles, métaux, cartons, électroménager, textiles, produits dangereux : surtout en déchèterie.', flux: ['bois', 'mobilier', 'ferraille', 'cartons', 'deee', 'textiles', 'dms'], couleur: '#3b78c9' },
  { id: 'encombrants', label: 'Encombrants', court: 'Encombrants', detail: 'Le « tout-venant » des déchèteries, ce qui ne se recycle pas.', flux: ['encombrants'], couleur: '#a2559e' },
];
export const NOMS_FLUX = { omr: 'ordures ménagères', emb: 'emballages', papier: 'papiers', verre: 'verre', vegetaux: 'déchets verts et biodéchets', encombrants: 'encombrants', bois: 'bois', mobilier: 'meubles', ferraille: 'ferrailles et batteries', cartons: 'cartons', deee: 'appareils électriques', textiles: 'textiles', dms: 'produits dangereux', gravats: 'gravats' };

export const annees = raw.annees;
export const dernier = annees[annees.length - 1];
export const premier = annees[0];
export const france = raw.france;
export const france2023 = raw.france2023;
export const noteMethode = raw.note;
export const ELARGI = 2021; // année où le secteur de Gaillon rejoint la collecte

const kg = (a, t) => (t / a.pop.v) * 1000;
// Tonnes et kg par habitant de chaque famille, pour une année.
export const familles = a => FAMILLES.map(f => {
  const t = f.flux.reduce((s, k) => s + (a.flux[k]?.v || 0), 0);
  return { ...f, t, kg: kg(a, t), pages: f.flux.map(k => a.flux[k]?.p).filter(Boolean) };
});
export const totalKg = a => familles(a).reduce((s, f) => s + f.kg, 0);
export const totalT = a => familles(a).reduce((s, f) => s + f.t, 0);
export const kgFlux = (a, k) => kg(a, a.flux[k]?.v || 0);

// Où finissent les déchets (hors gravats) : tonnes et parts par mode de traitement.
export const MODES = [
  { id: 'matiere', label: 'Recyclés', detail: 'Transformés en nouvelle matière (verre, papier, plastiques, métaux, bois…).', couleur: '#3b78c9' },
  { id: 'organique', label: 'Compostés', detail: 'Déchets verts et biodéchets transformés en compost.', couleur: '#2f9e5c' },
  { id: 'energie', label: 'Brûlés avec récupération d’énergie', detail: 'Incinérés : la chaleur produit de l’électricité et du chauffage.', couleur: '#5d6b7e' },
  { id: 'enfouissement', label: 'Enfouis', detail: 'Mis en décharge (encombrants non valorisables).', couleur: '#a2559e' },
];
export const traitement = a => {
  if (a.valo) {
    const tot = MODES.reduce((s, m) => s + a.valo[m.id].v, 0);
    return MODES.map(m => ({ ...m, t: a.valo[m.id].v, part: a.valo[m.id].v / tot, p: a.valo[m.id].p }));
  }
  const v = a.valo_pct.v, tot = MODES.reduce((s, m) => s + v[m.id], 0);
  return MODES.map(m => ({ ...m, t: null, part: v[m.id] / tot, p: a.valo_pct.p }));
};

// Déchèteries : toutes celles qui apparaissent au moins une fois.
export const decheteries = [...new Set(annees.flatMap(a => Object.keys(a.visites.sites)))]
  .map(nom => ({ nom, v: annees.map(a => a.visites.sites[nom] ?? null) }))
  .sort((x, y) => (y.v.at(-1) ?? 0) - (x.v.at(-1) ?? 0));

export const aDechets = annees.length > 0;
