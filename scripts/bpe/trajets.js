// Calcul des trajets (à coller dans la console d'un navigateur ouvert sur https://www.data.gouv.fr/ : le conteneur de développement ne joint ni l'INSEE ni OSRM).
// 1. Relève, par morceaux de 8 Mo, la BPE géolocalisée 2026 (521 Mo) et garde les lignes des départements 27 et 76 :
//    DEPCOM ; QUALITE_XY ; LONGITUDE ; LATITUDE ; TYPE EQUIPEMENT.
// 2. Pour chaque commune de l'agglo : origine = sa mairie (type A129) ; pour chaque service de SERVICES (build.py), les 3 adresses les plus proches
//    à vol d'oiseau, puis un seul appel OSRM « table » (router.project-osrm.org) donne les durées et distances par la route ; on garde la plus rapide.
// 3. Sortie : une ligne par commune, « code|minutes@km@commune de l'équipement@km à vol d'oiseau,… » (28 services, « - » si aucun) = trajets.txt.
const U = 'https://static.data.gouv.fr/resources/bpe-base-permanente-des-equipements/20261120-100744/base-permanente-des-equipements-geoptis.csv';
const C = '27003 27005 27008 27013 27014 27015 27022 27025 27053 27124 27142 27168 27180 27184 27188 27191 27196 27249 27275 27313 27321 27322 27330 27332 27335 27348 27351 27365 27375 27382 27386 27394 27403 27412 27456 27458 27469 27471 27474 27483 27517 27528 27529 27534 27537 27539 27545 27553 27589 27598 27599 27616 27623 27624 27666 27676 27691 27697 27700 27701'.split(' ');
const SV = { ecole: ['C108', 'C109'], maternelle: ['C107'], college: ['C201'], lycee: ['C301', 'C305'], generaliste: ['D265'], pharmacie: ['D307'], dentiste: ['D277'], infirmier: ['D281'], kine: ['D279'], ophtalmo: ['D270'], cardio: ['D266'], gyneco: ['D276', 'D278'], boulangerie: ['B207'], supermarche: ['B104', 'B105'], epicerie: ['B201', 'B202'], poste: ['A206', 'A207', 'A208'], banque: ['A203'], creche: ['D502', 'D509', 'D504'], biblio: ['F307'], gymnase: ['F121'], piscine: ['F101'], urgences: ['D106'], gare: ['E108', 'E109'], ehpad: ['D401'], francesvc: ['A128'], cinema: ['F303'], station: ['B316'], labo: ['D302'] };
const hv = (a, b) => { const k = Math.PI / 180; return 6371 * Math.hypot((b.x - a.x) * k * Math.cos((a.y + b.y) / 2 * k), (b.y - a.y) * k); };
const rows = []; let pos = 0, carry = '';
const TOT = 521127542, CH = 8 * 1024 * 1024;
while (pos < TOT) {
  const end = Math.min(pos + CH, TOT) - 1;
  const txt = carry + new TextDecoder().decode(await (await fetch(U, { headers: { Range: `bytes=${pos}-${end}` } })).arrayBuffer());
  const ls = txt.split('\n'); carry = end + 1 < TOT ? ls.pop() : '';
  for (const l of ls) { const d = l.slice(0, 2); if (d === '27' || d === '76') { const f = l.split(';'); rows.push({ c: f[0], x: +f[4], y: +f[5], t: f[10] }); } }
  pos = end + 1;
}
const ok = rows.filter(r => r.x && r.y);
const pts = Object.fromEntries(Object.entries(SV).map(([id, ts]) => [id, ok.filter(r => ts.includes(r.t))]));
const lignes = [];
for (const c of C) {
  const mine = ok.filter(r => r.c === c), m = mine.filter(r => r.t === 'A129');
  const med = a => { const s = mine.map(p => p[a]).sort((u, v) => u - v); return s[s.length >> 1]; };
  const mid = { x: med('x'), y: med('y') };
  const o = m.length ? m.reduce((a, b) => hv(a, mid) <= hv(b, mid) ? a : b) : mid;
  const cand = {}, liste = [];
  for (const id of Object.keys(SV)) {
    const seen = new Set(), arr = [];
    for (const p of pts[id]) { const k = p.x.toFixed(4) + ',' + p.y.toFixed(4); if (!seen.has(k)) { seen.add(k); arr.push({ p, d: hv(o, p) }); } }
    cand[id] = arr.sort((a, b) => a.d - b.d).slice(0, 3);
    for (const a of cand[id]) { const k = a.p.x + ',' + a.p.y; if (!liste.includes(k)) liste.push(k); }
  }
  const j = await (await fetch(`https://router.project-osrm.org/table/v1/driving/${[o.x + ',' + o.y, ...liste].join(';')}?sources=0&annotations=duration,distance`)).json();
  lignes.push(c + '|' + Object.keys(SV).map(id => {
    let best = null;
    for (const a of cand[id]) { const i = liste.indexOf(a.p.x + ',' + a.p.y) + 1, du = j.durations[0][i]; if (du != null && (!best || du < best.du)) best = { du, di: j.distances[0][i], c: a.p.c, vo: cand[id][0].d }; }
    return best ? `${Math.round(best.du / 6) / 10}@${Math.round(best.di / 100) / 10}@${best.c}@${Math.round(best.vo * 10) / 10}` : '-';
  }).join(','));
  await new Promise(r => setTimeout(r, 400));
}
console.log(lignes.join('\n'));
