// Garde-fou de la mise à jour automatique : aucune donnée ne doit être remplacée par du vide ou du cassé.
// Lancé par GitHub Actions après toutes les récupérations. Pour chaque source :
//   - si l'étape de récupération a échoué (variable STEP_<ID> différente de « success »), on remet la version du dépôt ;
//   - si les fichiers produits sont illisibles, ont perdu des clés ou ont rétréci de plus de 25 %, on remet aussi la version du dépôt ;
//   - sinon la nouvelle version est gardée.
// Écrit src/data/maj-statut.json (date du dernier succès par source, affichée sur /sources/) et la liste des échecs
// dans le résumé du job et dans la sortie `echecs` (GITHUB_OUTPUT). Aucune dépendance : node >= 22.
//   node scripts/garde-donnees.mjs            (en local : sans STEP_*, on ne contrôle que les fichiers)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';

const D = 'src/data/';
export const SOURCES = [
  { id: 'data', nom: 'Territoire, population, transports, carreaux, quartiers, immobilier', fichiers: ['territoire.json', 'transports.json', 'carreaux.json', 'iris.json', 'dvf-grille.json'] },
  { id: 'elections', nom: 'Élections (résultats par commune)', fichiers: ['elections.json'] },
  { id: 'bureaux', nom: 'Élections (bureaux de vote)', fichiers: ['bureaux.json', 'elections-bureaux.json'] },
  { id: 'budget', nom: 'Budget (OFGL)', fichiers: ['budget.json'] },
  { id: 'temperatures', nom: 'Températures (Météo-France)', fichiers: ['temperatures.json'] },
  { id: 'pluviometrie', nom: 'Pluviométrie (Météo-France)', fichiers: ['pluviometrie.json'] },
  { id: 'inondation_zones', nom: 'Zones des plans de prévention des inondations', fichiers: ['inondation-zones.json'] },
  { id: 'inondation', nom: 'Risque inondation (Géorisques, Hub’Eau)', fichiers: ['inondation.json'] },
  { id: 'equipements', nom: 'Équipements (BPE, INSEE)', fichiers: ['equipements.json'] },
  { id: 'ecoles', nom: 'Écoles, collèges et lycées (Éducation nationale)', fichiers: ['ecoles.json'] },
  { id: 'sante', nom: 'Santé (évolution 2020-2025, INSEE)', fichiers: ['sante-evolution.json'] },
  { id: 'entreprises', nom: 'Entreprises (Sirene, INSEE)', fichiers: ['entreprises.json'] },
  { id: 'population_histoire', nom: 'Population depuis 1968 (INSEE, recensements)', fichiers: ['population-histoire.json'] },
  { id: 'urbanisme_zones', nom: 'Zonages d’urbanisme (GPU)', fichiers: ['urbanisme-zones.json'] },
];
const RETRECISSEMENT_MAX = 0.25;

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
const avant = f => { try { return git('show', 'HEAD:' + D + f); } catch { return null; } };
const restaurer = f => { try { git('checkout', 'HEAD', '--', D + f); } catch { /* fichier nouveau : rien à restaurer */ } };

function controle(f) {
  if (!existsSync(D + f)) return 'fichier absent';
  const txt = readFileSync(D + f, 'utf8');
  let neuf; try { neuf = JSON.parse(txt); } catch { return 'JSON illisible'; }
  if (neuf == null || (typeof neuf === 'object' && !Object.keys(neuf).length)) return 'fichier vide';
  const vieux = avant(f);
  if (vieux == null) return null;
  const ancien = JSON.parse(vieux);
  if (ancien && typeof ancien === 'object' && !Array.isArray(ancien)) {
    const perdues = Object.keys(ancien).filter(k => !(k in neuf));
    if (perdues.length) return 'clés disparues : ' + perdues.join(', ');
    // Les listes de premier niveau ne doivent pas se vider (stations, communes, lignes…).
    for (const [k, v] of Object.entries(ancien))
      if (Array.isArray(v) && v.length && Array.isArray(neuf[k]) && neuf[k].length < v.length * (1 - RETRECISSEMENT_MAX)) return `« ${k} » passe de ${v.length} à ${neuf[k].length} éléments`;
  }
  if (txt.length < vieux.length * (1 - RETRECISSEMENT_MAX)) return `taille ${vieux.length} -> ${txt.length} octets`;
  return null;
}

const aujourdhui = new Date().toISOString().slice(0, 10);
let precedent = {};
try { precedent = JSON.parse(avant('maj-statut.json') ?? '{}'); } catch { /* premier passage */ }
const statut = {}, echecs = [];
for (const s of SOURCES) {
  const etape = process.env['STEP_' + s.id.toUpperCase()];
  if (etape === 'skipped') { statut[s.id] = precedent[s.id] ?? { nom: s.nom, ok_le: null, essai_le: null, statut: 'ok' }; continue; } // pas relevée cette semaine
  let probleme = etape && etape !== 'success' ? `étape de récupération en échec (${etape})` : null;
  if (!probleme) for (const f of s.fichiers) { const p = controle(f); if (p) { probleme = f + ' : ' + p; break; } }
  if (probleme) {
    s.fichiers.forEach(restaurer);
    echecs.push(`${s.nom} — ${probleme}`);
  }
  const ancien = precedent[s.id] ?? {};
  // « ok_le » = dernier jour où la récupération a réellement réussi ; une donnée inchangée mais bien relue compte comme réussie.
  statut[s.id] = { nom: s.nom, ok_le: probleme ? ancien.ok_le ?? null : aujourdhui, essai_le: aujourdhui, statut: probleme ? 'echec' : 'ok', ...(probleme ? { message: probleme } : {}) };
}
writeFileSync(D + 'maj-statut.json', JSON.stringify(statut, null, 1) + '\n');

const resume = echecs.length
  ? `## Données conservées en l'état\n\nCes sources n'ont pas pu être mises à jour ; la dernière version valide est gardée et le site reste complet :\n\n${echecs.map(e => '- ' + e).join('\n')}\n`
  : '## Toutes les données ont été mises à jour\n';
console.log(resume);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, resume);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `echecs=${echecs.length}\n`);
