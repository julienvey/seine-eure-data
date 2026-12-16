// Données de la recherche par adresse, regroupées en un seul fichier JSON compact (/adresse-donnees.json).
// La page ne le télécharge qu'à la première recherche : ni les zonages ni les cartes de crue n'alourdissent le reste du site.
import { communes } from '../lib/data.js';
import { CLASSES } from '../lib/urbanisme.js';
import zraw from '../data/urbanisme-zones.json';
import { ZONES, ZONES_PAR_PLAN, CRUES, CRUE_POLYGONES, NAPPES, NAPPE_BLOCS, BASSINS, lignes, releveZones, releveCrue, releveNappe } from '../lib/inondation.js';
import { bureaux } from '../lib/elections.js';
import elec from '../data/elections.json';

const med = Object.values(import.meta.glob('../data/medecins.json', { eager: true }))[0] as any;
const dernier = (elec as any).elections.at(-1);
const nbBureaux: Record<string, number> = {};
for (const c of communes) nbBureaux[c.code] = dernier.communes[c.code]?.bureaux ?? 1;

export function GET() {
  const body = {
    communes: communes.map(c => ({ code: c.code, nom: c.nom, cp: c.cp, geo: c.geo })),
    urbanisme: { releve: zraw.releve, classes: CLASSES.map(({ id, label, court, groupe, couleur, detail }) => ({ id, label, court, groupe, couleur, detail })), zones: zraw.carte },
    inondation: {
      releve: releveZones, releveCrue, releveNappe,
      zones: ZONES, bassins: BASSINS.map(({ id, nom, cours, couleur, interdit }) => ({ id, nom, cours, couleur, interdit })), plans: ZONES_PAR_PLAN,
      crues: CRUES.map(({ id, court, label, couleur }) => ({ id, court, label, couleur })), crue: CRUE_POLYGONES,
      nappes: NAPPES.map(({ id, court, label, couleur, detail }) => ({ id, court, label, couleur, detail })), nappe: NAPPE_BLOCS,
      communes: Object.fromEntries(lignes.map(l => [l.code, { statut: l.statut, ppr: l.ppr.map(p => p.bassin?.id || p.nom), tri: l.tri, nappe: l.nappe, n: l.n, annees: l.annees }])),
    },
    bureaux: { contours: bureaux.map(b => ({ id: b.id, commune: b.commune, num: b.num, poly: (b.geo as any).coordinates })), parCommune: nbBureaux },
    medecins: med ? { releve: med.default.releve, points: med.default.points } : null,
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
}
