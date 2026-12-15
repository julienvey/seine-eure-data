// Relevés mensuels Météo-France (data.gouv.fr, fichiers MENSQ_27) -> src/data/temperatures.json.
// Garde les années complètes (12 mois de température) de quatre stations de l'Eure.
// Le conteneur de développement ne joint pas ce serveur : lancer depuis un poste ou GitHub Actions (node >= 22).
//   node scripts/fetch-temperatures.mjs
import { gunzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BASE = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/MENS/';
const FICHIERS = ['MENSQ_27_avant-1949.csv.gz', 'MENSQ_27_previous-1950-2024.csv.gz', 'MENSQ_27_latest-2025-2026.csv.gz'];
const STATIONS = { 27347001: 'Évreux-Huest', 27016001: 'Les Andelys', 27375001: 'Louviers', 27422001: 'Muids' };
const CHAMPS = ['TM', 'TX', 'TN', 'RR', 'NBJTX30', 'NBJGELEE'];
const AN_COURANT = new Date().getFullYear();

const mois = {};
let infos = {};
for (const f of FICHIERS) {
  const r = await fetch(BASE + f);
  if (!r.ok) throw new Error(f + ' : ' + r.status);
  const lignes = gunzipSync(Buffer.from(await r.arrayBuffer())).toString('utf8').split('\n');
  const h = lignes[0].split(';'), ix = CHAMPS.map(c => h.indexOf(c));
  for (const l of lignes.slice(1)) {
    const c = l.split(';');
    if (!STATIONS[c[0]]) continue;
    infos[c[0]] = { lat: +c[2], lon: +c[3], alt: +c[4] };
    (mois[c[0]] ??= {})[c[5]] = ix.map(i => (c[i] === '' ? null : +c[i]));
  }
}
const somme = a => a.reduce((s, x) => s + x, 0), r2 = v => +v.toFixed(2);
const stations = Object.entries(STATIONS).map(([num, nom]) => {
  const par = {};
  for (const [m, v] of Object.entries(mois[num] ?? {})) (par[m.slice(0, 4)] ??= []).push(v);
  const annees = {};
  for (const [a, l] of Object.entries(par)) {
    if (+a >= AN_COURANT || l.length < 12 || l.some(v => v[0] == null)) continue;
    const plein = i => l.every(v => v[i] != null);
    annees[a] = [r2(somme(l.map(v => v[0])) / 12), plein(1) ? r2(somme(l.map(v => v[1])) / 12) : null, plein(2) ? r2(somme(l.map(v => v[2])) / 12) : null, plein(3) ? Math.round(somme(l.map(v => v[3]))) : null, plein(4) ? somme(l.map(v => v[4])) : null, plein(5) ? somme(l.map(v => v[5])) : null];
  }
  return { nom, num, ...infos[num], annees };
});
writeFileSync(new URL('../src/data/temperatures.json', import.meta.url), JSON.stringify({ meta: { genere: new Date().toISOString().slice(0, 10), champs: ['tm', 'tx', 'tn', 'rr', 'jchauds', 'jgel'] }, stations }));
console.log(stations.map(s => s.nom + ' : ' + Object.keys(s.annees).length + ' années').join('\n'));
