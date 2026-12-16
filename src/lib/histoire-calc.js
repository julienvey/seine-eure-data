// Calculs purs sur les séries de population (sans import : servent aussi dans le navigateur).
// Solde par an sur chaque période entre deux recensements : naturel (naissances - décès) et apparent des entrées-sorties (le reste de la variation).
export const PERIODES_DE = AN => AN.slice(1).map((a, i) => [AN[i], a]);
export const soldes = (t, AN) => PERIODES_DE(AN).map(([a, b], k) => {
  const ans = b - a, nat = t.n[k] - t.d[k], tot = t.p[k + 1] - t.p[k];
  return { a, b, ans, nat, mig: tot - nat, tot, natAn: nat / ans, migAn: (tot - nat) / ans, totAn: tot / ans, nai: t.n[k], dec: t.d[k] };
});
export const fmtSigne = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('fr-FR');
export const pcSigne = (x, d = 0) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %';
