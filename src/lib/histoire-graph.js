// Histogramme des soldes naturel et migratoire d'un territoire (sans import de données : appelé côté serveur et dans le navigateur).
// rows = résultat de soldes() ; l'axe horizontal est le temps : chaque barre s'étend sur toute sa période (1968-1975, 1975-1982…).
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const num = n => Math.round(n).toLocaleString('fr-FR');
const sg = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('fr-FR');
const NAT = 'var(--blue)', MIG = '#d9822b';
const pas = max => { const b = Math.pow(10, Math.floor(Math.log10(max / 3))); return [1, 2, 2.5, 5, 10].map(m => m * b).find(p => max / p <= 4) ?? 10 * b; };

export function svgSoldes(rows, nom) {
  const W = 1000, H = 340, L = 64, R = 14, T = 22, B = 34;
  const a0 = rows[0].a, a1 = rows.at(-1).b;
  const x = a => L + ((a - a0) / (a1 - a0)) * (W - L - R);
  const haut = Math.max(...rows.map(r => Math.max(r.natAn, 0) + Math.max(r.migAn, 0)), 1);
  const bas = Math.max(...rows.map(r => Math.max(-r.natAn, 0) + Math.max(-r.migAn, 0)), 0);
  const p = pas(Math.max(haut, bas, 1));
  const ymax = Math.ceil(haut / p) * p, ymin = -Math.ceil(bas / p) * p;
  const y = v => T + (1 - (v - ymin) / (ymax - ymin)) * (H - T - B);
  let o = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Soldes naturel et migratoire par an, ${esc(nom)}">`;
  for (let t = ymin; t <= ymax + 1e-9; t += p) o += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"${t === 0 ? ' style="stroke:var(--ink);opacity:.5"' : ''}/><text class="xl" x="${L - 8}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${num(t)}</text>`;
  for (const r of rows) {
    const x0 = x(r.a) + 3, w = x(r.b) - x(r.a) - 6;
    let pos = 0, neg = 0;
    const seg = (v, c) => { let from, to; if (v >= 0) { from = pos; pos += v; to = pos; } else { from = neg; neg += v; to = neg; } return `<rect x="${x0.toFixed(1)}" y="${y(Math.max(from, to)).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.abs(y(from) - y(to)).toFixed(1)}" fill="${c}" rx="2"/>`; };
    o += seg(r.natAn, NAT) + seg(r.migAn, MIG);
    const cx = x0 + w / 2;
    o += `<path d="M${(cx - 9).toFixed(1)},${y(r.totAn).toFixed(1)}h18" class="net"/>`;
    const tip = `<b>${r.a}-${r.b}</b> · ${esc(nom)}, par an sur ${r.ans} ans<br><i class="sw" style="background:${NAT}"></i>Naissances moins décès : <b>${sg(r.natAn)}</b> (${num(r.nai)} naissances, ${num(r.dec)} décès)<br><i class="sw" style="background:${MIG}"></i>Arrivées moins départs : <b>${sg(r.migAn)}</b><br>Variation de la population : <b>${sg(r.totAn)}</b> par an (${sg(r.tot)} en tout)`;
    o += `<rect class="col" x="${x(r.a).toFixed(1)}" y="${T}" width="${(x(r.b) - x(r.a)).toFixed(1)}" height="${H - T - B}" data-tip="${esc(tip)}"/>`;
    o += `<text class="xl" x="${(x(r.a) + x(r.b)) / 2}" y="${H - 10}" text-anchor="middle">${r.a}-${String(r.b).slice(2)}</text>`;
  }
  return o + '</svg>';
}
