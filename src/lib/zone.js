// Rattache un polygone de zonage (lon/lat) à la commune qui le contient, pour que l'infobulle d'une zone
// nomme la commune survolée. Les zones sont déjà découpées à la commune : un vote de quelques sommets suffit.
import { communes } from './data.js';

const dans = (x, y, anneaux) => {
  let in_ = false;
  for (const r of anneaux) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) in_ = !in_;
  }
  return in_;
};
const boite = g => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of g) for (const r of p) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
const cmn = communes.map(c => ({ c, b: boite(c.geo) }));

// poly = [anneau, anneau...] ; renvoie la commune (objet) ou null.
export function communeDe(poly) {
  const pts = poly[0], n = pts.length, vote = new Map();
  const essais = [];
  for (let i = 0; i < Math.min(n, 12); i++) essais.push(pts[Math.floor((i * n) / Math.min(n, 12))]);
  essais.push([pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n]);
  for (const [x, y] of essais) {
    // on décale d'un cheveu vers le centre du polygone pour ne pas tomber sur la limite communale
    const mx = essais[essais.length - 1][0], my = essais[essais.length - 1][1];
    const px = x + (mx - x) * 0.02, py = y + (my - y) * 0.02;
    for (const { c, b } of cmn) if (px >= b[0] && px <= b[2] && py >= b[1] && py <= b[3] && c.geo.some(p => dans(px, py, p))) vote.set(c, (vote.get(c) || 0) + 1);
  }
  let best = null, bn = 0;
  for (const [c, v] of vote) if (v > bn) { best = c; bn = v; }
  return best;
}
