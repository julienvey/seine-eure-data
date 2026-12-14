// Qualité de l'air : Atmo Normandie (portail api.atmonormandie.fr). Fichier src/data/air.json.
// - communes : concentrations annuelles modélisées (NO2, PM10, PM2.5) en µg/m³, moyenne par commune pondérée par la population ;
// - stations : moyennes annuelles mesurées à Évreux et Val-de-Reuil ;
// - emissions : inventaire des émissions de polluants de l'agglo (kg), 2005-2023.
import raw from '../data/air.json';
import { communes } from './data.js';

export const releve = raw.releve;
export const ANS = raw.annees; // 2018 … 2025
export const AN = ANS.at(-1);
export const AN0 = ANS[0];

// Repères : recommandation OMS 2021, limite européenne actuelle (directive 2008/50/CE), limite européenne 2030 (directive 2024/2881).
export const POLL = [
  { id: 'no2', court: 'NO2', label: 'Dioxyde d’azote', oms: 10, limite: 40, l2030: 20, origine: 'Il vient surtout des moteurs : routes, autoroute A13 et chauffages.', seuils: [8, 9, 10, 11, 12, 13, 14] },
  { id: 'pm10', court: 'PM10', label: 'Particules PM10', oms: 15, limite: 40, l2030: 20, origine: 'Poussières de plus de 2,5 µm : routes, chauffage au bois, chantiers, cultures.', seuils: [12, 13, 14, 15, 16, 17] },
  { id: 'pm25', court: 'PM2,5', label: 'Particules fines PM2,5', oms: 5, limite: 25, l2030: 10, origine: 'Les plus petites, qui descendent au fond des poumons : chauffage au bois, moteurs, industrie.', seuils: [8, 9, 10, 11, 12] },
];
export const COULEURS = ['#f6efc8', '#f4dc8e', '#f2bf62', '#ec9a47', '#dc6f3f', '#bd4547', '#8f2a55', '#5c1a4e'];
export const classe = (p, v) => p.seuils.filter(s => v >= s).length;
export const couleur = (p, v) => COULEURS[classe(p, v)];
export const libClasse = (p, i) => (i === 0 ? `moins de ${p.seuils[0]}` : i === p.seuils.length ? `${p.seuils.at(-1)} et plus` : `${p.seuils[i - 1]} à ${p.seuils[i]}`);

const brut = raw.communes;
export const lignes = communes.map(c => {
  const v = brut[c.code];
  return { code: c.code, nom: c.nom, population: c.population, geo: c.geo, v: { no2: v.no2, pm10: v.pm10, pm25: v.pm25 } };
});
export const parCode = Object.fromEntries(lignes.map(l => [l.code, l]));
export const val = (code, p, an = AN) => parCode[code].v[p][ANS.indexOf(an)];

// Moyenne de l'agglo pondérée par la population des communes.
export const popTotal = lignes.reduce((s, l) => s + l.population, 0);
export const moyenne = (p, an = AN) => lignes.reduce((s, l) => s + l.population * l.v[p][ANS.indexOf(an)], 0) / popTotal;
// Part des habitants dont la commune dépasse un seuil (en %).
export const partAuDessus = (p, seuil, an = AN) => (lignes.filter(l => l.v[p][ANS.indexOf(an)] > seuil).reduce((s, l) => s + l.population, 0) / popTotal) * 100;
export const nbAuDessus = (p, seuil, an = AN) => lignes.filter(l => l.v[p][ANS.indexOf(an)] > seuil).length;
export const extreme = (p, an = AN, max = true) => [...lignes].sort((a, b) => (max ? 1 : -1) * (b.v[p][ANS.indexOf(an)] - a.v[p][ANS.indexOf(an)]))[0];

export const stations = Object.entries(raw.stations).map(([id, s]) => ({ id, ...s }));

// Émissions de polluants de l'agglo.
export const EMIS = [
  { id: 'nox', i: 0, label: 'Oxydes d’azote (NOx)', court: 'NOx', couleur: '#b5532e', origine: 'Moteurs et combustion : routes, industrie, chauffage.' },
  { id: 'so2', i: 1, label: 'Dioxyde de soufre (SO2)', court: 'SO2', couleur: '#8b6b3d', origine: 'Combustibles soufrés, surtout industriels.' },
  { id: 'pm10', i: 2, label: 'Particules PM10', court: 'PM10', couleur: '#5d6b7e', origine: 'Routes, chauffage au bois, chantiers, carrières, cultures.' },
  { id: 'pm25', i: 3, label: 'Particules fines PM2,5', court: 'PM2,5', couleur: '#8f2a55', origine: 'Chauffage au bois, moteurs, industrie.' },
  { id: 'co', i: 4, label: 'Monoxyde de carbone (CO)', court: 'CO', couleur: '#7a5fb0', origine: 'Combustions incomplètes : chauffage au bois, moteurs, industrie.' },
  { id: 'c6h6', i: 5, label: 'Benzène', court: 'Benzène', couleur: '#3aa6a0', origine: 'Combustion du bois, carburants.' },
  { id: 'covnm', i: 6, label: 'Composés organiques volatils (COVNM)', court: 'COVNM', couleur: '#d9822b', origine: 'Solvants, peintures, carburants, végétation.' },
  { id: 'nh3', i: 7, label: 'Ammoniac (NH3)', court: 'Ammoniac', couleur: '#7d9a2e', origine: 'Presque entièrement agricole : élevage et engrais azotés.' },
];
export const EMIS_ANS = Object.keys(raw.emissions.annees).map(Number);
export const emis = (id, an) => raw.emissions.annees[an][EMIS.find(e => e.id === id).i] / 1000; // tonnes
export const emisEvo = id => (emis(id, EMIS_ANS.at(-1)) / emis(id, EMIS_ANS[0]) - 1) * 100;
