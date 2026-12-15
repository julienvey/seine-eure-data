// Relevés mensuels Météo-France (data.gouv.fr, fichiers MENSQ_27) -> src/data/pluviometrie.json.
// Garde, pour trois stations de l'Eure, les années complètes (12 mois de pluie) depuis 1950 :
// pluie mensuelle (mm), jours de pluie >= 1, 10 et 30 mm, plus forte pluie en une journée.
// Le conteneur de développement ne joint pas ce serveur : lancer depuis un poste ou GitHub Actions (node >= 22).
//   node scripts/fetch-pluviometrie.mjs
import { gunzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BASE = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/MENS/';
const FICHIERS = ['MENSQ_27_avant-1949.csv.gz', 'MENSQ_27_previous-1950-2024.csv.gz', 'MENSQ_27_latest-2025-2026.csv.gz'];
const STATIONS = { 27375001: 'Louviers', 27016001: 'Les Andelys', 27347001: 'Évreux-Huest' };
const CHAMPS = ['RR', 'NBJRR1', 'NBJRR10', 'NBJRR30', 'RRAB', 'RRABDAT'];
const AN_COURANT = new Date().getFullYear();

const mois = {}, infos = {};
for (const f of FICHIERS) {
  const r = await fetch(BASE + f);
  if (!r.ok) throw new Error(f + ' : ' + r.status);
  const lignes = gunzipSync(Buffer.from(await r.arrayBuffer())).toString('utf8').split('\n');
  const h = lignes[0].split(';'), ix = CHAMPS.map(c => h.indexOf(c));
  for (const l of lignes.slice(1)) {
    const c = l.split(';');
    if (!STATIONS[c[0]]) continue;
    infos[c[0]] = { lat: +c[2], lon: +c[3], alt: +c[4] };
    (mois[c[0]] ??= {})[c[5]] = ix.map((i, k) => (c[i] === '' ? null : k === 5 ? c[i] : +c[i]));
  }
}
const stations = Object.entries(STATIONS).map(([num, nom]) => {
  const par = {};
  for (const [m, v] of Object.entries(mois[num] ?? {})) (par[m.slice(0, 4)] ??= [])[+m.slice(4) - 1] = v;
  const annees = {};
  for (const [a, l] of Object.entries(par)) {
    const t = Array.from({ length: 12 }, (_, i) => l[i]);
    if (+a >= AN_COURANT || +a < 1950 || t.some(v => !v || v[0] == null)) continue;
    const somme = k => (t.every(v => v[k] != null) ? t.reduce((s, v) => s + v[k], 0) : null);
    const ab = t.filter(v => v[4] != null).sort((x, y) => y[4] - x[4])[0];
    annees[a] = { m: t.map(v => Math.round(v[0] * 10) / 10), j1: somme(1), j10: somme(2), j30: somme(3), ab: ab ? [ab[4], ab[5]] : null };
  }
  return { nom, num, ...infos[num], annees };
});
writeFileSync(new URL('../src/data/pluviometrie.json', import.meta.url), JSON.stringify({ genere: new Date().toISOString().slice(0, 10), stations }));
console.log(stations.map(s => s.nom + ' : ' + Object.keys(s.annees).length + ' années').join('\n'));
