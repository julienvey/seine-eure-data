// Animation « jour après jour » de la température et de la pluie sur l'agglo (page /animation-climat/).
// Données : public/data/sim2.bin (Int16 [année][jour 0-365][maille][T×10, pluie×10]) et public/data/sim2-geo.json
// (mailles et contours en Lambert II étendu, en hectomètres), produits par scripts/fetch-sim2.py.

const NC = 49, NX = 7, PAS = 80;
const REF_T = [1961, 1990], REF_P = [1991, 2020];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const cumM = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const bissextile = a => a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0);
const slot = (a, j) => (bissextile(a) || j < 59 ? j : j + 1); // 0-365 avec le 29 février en 59
const nf = (v, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const signe = (v, d = 1) => (v >= 0 ? '+' : '−') + nf(Math.abs(v), d);
function dateDe(a, j) {
  const s = slot(a, j);
  let m = 11; while (cumM[m] + (m >= 2 ? 1 : 0) > s) m--;
  return { j: s - cumM[m] - (m >= 2 ? 1 : 0) + 1, m };
}
const texteDate = (a, j) => { const d = dateDe(a, j); return `${d.j === 1 ? '1er' : d.j} ${MOIS[d.m]} ${a}`; };

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function degrade(stops, n = 256) {
  const lut = new Uint8ClampedArray(n * 3);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * (stops.length - 1), k = Math.min(Math.floor(t), stops.length - 2), f = t - k;
    const a = hex(stops[k]), b = hex(stops[k + 1]);
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = a[c] + (b[c] - a[c]) * f;
  }
  return lut;
}
const rgb = (lut, i) => `rgb(${lut[i * 3]},${lut[i * 3 + 1]},${lut[i * 3 + 2]})`;
const LUT_T = degrade(['#1b3f9c', '#3f7fd6', '#9cc4ee', '#4a5563', '#f2b46a', '#e5522b', '#a3101f']); // écart −10 → +10 °C
const LUT_P = degrade(['#1a2330', '#1d4f91', '#2f8fd8', '#8fe0ff', '#ffffff']);                    // 0 → 25 mm (racine)
const ECART_MAX = 10, PLUIE_MAX = 25;
const iT = e => Math.round((Math.max(-ECART_MAX, Math.min(ECART_MAX, e)) / ECART_MAX + 1) / 2 * 255);
const iP = v => Math.round(Math.sqrt(Math.min(PLUIE_MAX, Math.max(0, v)) / PLUIE_MAX) * 255);

export async function initAnimation(segment) {
  const racine = document.getElementById('an');
  const base = racine.dataset.base || '';
  const $ = id => document.getElementById(id);
  const [geo, buf] = await Promise.all([
    fetch(`${base}/data/sim2-geo.json`).then(r => r.json()),
    fetch(`${base}/data/sim2.bin`).then(r => r.arrayBuffer()),
  ]);
  const bin = new Int16Array(buf);
  const annees = geo.annees, ny = annees.length;
  const at = (yi, j, k, v) => bin[((yi * 366 + j) * NC + k) * 2 + v];
  const nj = a => (bissextile(a) ? 366 : 365);
  const debut = []; { let s = 0; for (const a of annees) { debut.push(s); s += nj(a); } debut.push(s); }
  const total = debut[ny];

  // ---- géométrie : fenêtre de vue, masque de l'agglo, interpolation bilinéaire entre centres de mailles ----
  let xmin = 1e9, xmax = -1e9, ymin = 1e9, ymax = -1e9;
  for (const c of geo.communes) for (const r of c.r) for (const [x, y] of r) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
  xmin = Math.floor(xmin - 35); xmax = Math.ceil(xmax + 35); ymin = Math.floor(ymin - 35); ymax = Math.ceil(ymax + 35);
  const W = xmax - xmin, H = ymax - ymin, S = 2; // 1 px par hm pour les données, 2 pour l'affichage
  const cv = $('carte'); cv.width = W * S; cv.height = H * S;
  const ctx = cv.getContext('2d');
  const off = document.createElement('canvas'); off.width = W; off.height = H;
  const octx = off.getContext('2d');
  const chemin = (_, k) => {
    const p = new Path2D();
    for (const r of geo.communes.flatMap(x => x.r)) { r.forEach(([x, y], i) => { const X = (x - xmin) * k, Y = (ymax - y) * k; i ? p.lineTo(X, Y) : p.moveTo(X, Y); }); p.closePath(); }
    return p;
  };
  const p1 = chemin(null, 1), pS = chemin(null, S);
  const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
  const mx = mc.getContext('2d'); mx.fill(p1);
  const alpha = mx.getImageData(0, 0, W, H).data;
  const idx = new Uint8Array(W * H * 4), wts = new Float32Array(W * H * 4);
  const poids = new Float64Array(NC);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const p = j * W + i, x = xmin + i + 0.5, y = ymax - j - 0.5;
    const u = Math.max(0, Math.min(NX - 1.0001, (x - geo.cellules[0][0]) / PAS)), v = Math.max(0, Math.min(NX - 1.0001, (y - geo.cellules[0][1]) / PAS));
    const m = Math.floor(u), n = Math.floor(v), fu = u - m, fv = v - n;
    const k0 = n * NX + m;
    idx[p * 4] = k0; idx[p * 4 + 1] = k0 + 1; idx[p * 4 + 2] = k0 + NX; idx[p * 4 + 3] = k0 + NX + 1;
    wts[p * 4] = (1 - fu) * (1 - fv); wts[p * 4 + 1] = fu * (1 - fv); wts[p * 4 + 2] = (1 - fu) * fv; wts[p * 4 + 3] = fu * fv;
    if (alpha[p * 4 + 3] > 128) for (let q = 0; q < 4; q++) poids[idx[p * 4 + q]] += wts[p * 4 + q];
  }
  { const s = poids.reduce((a, b) => a + b, 0); for (let k = 0; k < NC; k++) poids[k] /= s; }

  // ---- climatologies : température du jour du calendrier 1961-1990 (lissée ±7 j), pluie cumulée 1991-2020 ----
  const clim = new Float32Array(NC * 366);
  { const somme = new Float64Array(NC * 366), nb = new Float64Array(366);
    annees.forEach((a, yi) => { if (a < REF_T[0] || a > REF_T[1]) return;
      for (let j = 0; j < nj(a); j++) { const s = slot(a, j); nb[s]++; for (let k = 0; k < NC; k++) somme[k * 366 + s] += at(yi, j, k, 0) / 10; } });
    for (let k = 0; k < NC; k++) {
      const brut = new Float64Array(366);
      for (let s = 0; s < 366; s++) brut[s] = somme[k * 366 + s] / nb[s];
      for (let s = 0; s < 366; s++) { let t = 0; for (let d = -7; d <= 7; d++) t += brut[(s + d + 366) % 366]; clim[k * 366 + s] = t / 15; }
    } }

  // ---- séries journalières de l'agglo (moyenne pondérée des mailles) ----
  const T = new Float32Array(ny * 366), A = new Float32Array(ny * 366), R = new Float32Array(ny * 366);
  annees.forEach((a, yi) => { for (let j = 0; j < nj(a); j++) {
    const s = slot(a, j); let t = 0, an = 0, r = 0;
    for (let k = 0; k < NC; k++) { const w = poids[k]; if (!w) continue; const tk = at(yi, j, k, 0) / 10; t += w * tk; an += w * (tk - clim[k * 366 + s]); r += w * at(yi, j, k, 1) / 10; }
    T[yi * 366 + j] = t; A[yi * 366 + j] = an; R[yi * 366 + j] = r;
  } });
  // cumuls depuis le 1er janvier : somme des écarts (pour la moyenne de l'année en cours) et de la pluie
  const cA = new Float32Array(ny * 366), cR = new Float32Array(ny * 366);
  annees.forEach((a, yi) => { let sa = 0, sr = 0; for (let j = 0; j < nj(a); j++) { sa += A[yi * 366 + j]; sr += R[yi * 366 + j]; cA[yi * 366 + j] = sa; cR[yi * 366 + j] = sr; } });
  const anAn = annees.map((a, yi) => cA[yi * 366 + nj(a) - 1] / nj(a));
  const anPl = annees.map((a, yi) => cR[yi * 366 + nj(a) - 1]);
  const normPluie = (() => { const v = annees.map((a, i) => (a >= REF_P[0] && a <= REF_P[1] ? anPl[i] : null)).filter(x => x != null); return v.reduce((s, x) => s + x, 0) / v.length; })();
  // pluie cumulée normale à chaque date (par rang de jour du calendrier)
  const cNorm = new Float32Array(366);
  { let n = 0; annees.forEach((a, yi) => { if (a < REF_P[0] || a > REF_P[1]) return; n++;
      let prec = 0; for (let s = 0; s < 366; s++) { let j = s; if (!bissextile(a)) { if (s === 59) { cNorm[s] += prec; continue; } j = s > 59 ? s - 1 : s; } prec = cR[yi * 366 + j]; cNorm[s] += prec; } });
    for (let s = 0; s < 366; s++) cNorm[s] /= n; }

  // ---- état ----
  let mode = 't', vitesse = 120, pos = 0, joue = false, dernier = 0;
  const lieu = g => { let lo = 0, hi = ny - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (debut[m] <= g) lo = m; else hi = m - 1; } return [lo, Math.min(nj(annees[lo]) - 1, Math.floor(g - debut[lo]))]; };
  const global = (yi, j) => debut[yi] + j;

  // ---- frise ----
  const svg = $('fr'), VW = 900, VH = 150, BW = VW / ny;
  const ns = 'http://www.w3.org/2000/svg';
  const barres = annees.map((a, i) => { const r = document.createElementNS(ns, 'rect'); r.setAttribute('x', (i * BW + 0.5).toFixed(2)); r.setAttribute('width', (BW - 1).toFixed(2)); svg.appendChild(r); return r; });
  const ligne = document.createElementNS(ns, 'line'); svg.appendChild(ligne);
  const curseur = document.createElementNS(ns, 'rect'); curseur.setAttribute('width', BW.toFixed(2)); curseur.setAttribute('y', 0); curseur.setAttribute('height', VH); curseur.setAttribute('fill', '#ffffff'); curseur.setAttribute('fill-opacity', '0.1'); svg.appendChild(curseur);
  const etiq = document.createElement('div'); etiq.className = 'fr-et'; etiq.style.cssText = 'position:relative;height:20px;font-size:12px;color:#aab6c2;font-variant-numeric:tabular-nums';
  annees.forEach((a, i) => { if (a % 10 === 0) { const s = document.createElement('span'); s.textContent = a; s.style.cssText = `position:absolute;left:${((i + 0.5) / ny * 100).toFixed(2)}%;transform:translateX(-50%);top:2px`; etiq.appendChild(s); } });
  $('frise').appendChild(etiq);
  const ZT = 2.6, PMAX = 1100; // échelle : ±2,6 °C et 1100 mm
  const valAn = (yi, j) => (mode === 't' ? cA[yi * 366 + j] / (j + 1) : cR[yi * 366 + j]);
  function frise(yi, j) {
    ligne.setAttribute('visibility', mode === 'p' ? 'visible' : 'hidden');
    if (mode === 'p') { const y = VH - 14 - normPluie / PMAX * (VH - 24); ligne.setAttribute('x1', 0); ligne.setAttribute('x2', VW); ligne.setAttribute('y1', y); ligne.setAttribute('y2', y); ligne.setAttribute('stroke', '#ffd84a'); ligne.setAttribute('stroke-dasharray', '5 4'); ligne.setAttribute('stroke-width', '1.5'); ligne.setAttribute('vector-effect', 'non-scaling-stroke'); }
    barres.forEach((r, i) => {
      if (i > yi) { r.setAttribute('visibility', 'hidden'); return; }
      r.setAttribute('visibility', 'visible');
      const v = i === yi ? valAn(i, j) : (mode === 't' ? anAn[i] : anPl[i]);
      if (mode === 't') {
        const mid = VH / 2, h = Math.min(mid - 2, Math.abs(v) / ZT * (mid - 6));
        r.setAttribute('y', v >= 0 ? mid - h : mid); r.setAttribute('height', Math.max(h, 0.5)); r.setAttribute('fill', rgb(LUT_T, iT(v * 3)));
      } else {
        const h = Math.max(0.5, v / PMAX * (VH - 24));
        r.setAttribute('y', VH - 14 - h); r.setAttribute('height', h); r.setAttribute('fill', rgb(LUT_P, Math.max(70, iP(v / 40)))); // teintes bleues
      }
      r.setAttribute('opacity', i === yi ? 1 : 0.9);
    });
    curseur.setAttribute('x', (yi * BW).toFixed(2));
  }

  // ---- rendu d'une journée ----
  const img = octx.createImageData(W, H), px = img.data, vals = new Float32Array(NC);
  function rendre() {
    const [yi, j] = lieu(pos), a = annees[yi], s = slot(a, j);
    const lut = mode === 't' ? LUT_T : LUT_P;
    for (let k = 0; k < NC; k++) vals[k] = mode === 't' ? at(yi, j, k, 0) / 10 - clim[k * 366 + s] : at(yi, j, k, 1) / 10;
    const f = mode === 't' ? iT : iP;
    for (let p = 0; p < W * H; p++) {
      const q = p * 4;
      const v = vals[idx[q]] * wts[q] + vals[idx[q + 1]] * wts[q + 1] + vals[idx[q + 2]] * wts[q + 2] + vals[idx[q + 3]] * wts[q + 3];
      const c = f(v) * 3;
      px[q] = lut[c]; px[q + 1] = lut[c + 1]; px[q + 2] = lut[c + 2]; px[q + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.save(); ctx.clip(pS); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(off, 0, 0, cv.width, cv.height); ctx.restore();
    ctx.strokeStyle = 'rgba(12,17,24,.55)'; ctx.lineWidth = 1; ctx.stroke(pS);
    // textes
    const i = yi * 366 + j;
    $('date').textContent = texteDate(a, j);
    if (mode === 't') {
      $('val').textContent = nf(T[i]) + ' °C';
      const e = A[i];
      $('sub').innerHTML = `<b style="color:${rgb(LUT_T, iT(e))}">${signe(e)} °C</b> par rapport à la normale ${REF_T[0]}-${REF_T[1]} de ce jour<br>Depuis le 1er janvier : <b>${signe(cA[i] / (j + 1))} °C</b> en moyenne`;
    } else {
      $('val').textContent = nf(cR[i], 0) + ' mm';
      const n = cNorm[s];
      $('sub').innerHTML = `Pluie depuis le 1er janvier<br>Ce jour-là : <b>${nf(R[i])} mm</b> · normale à cette date : ${nf(n, 0)} mm`;
    }
    frise(yi, j);
  }

  // ---- légende, marqueurs, mode ----
  function legende() {
    if (mode === 't') {
      $('leg').innerHTML = [-10, -5, 0, 5, 10].map(e => `<li><i style="background:${rgb(LUT_T, iT(e))}"></i>${e > 0 ? '+' : e < 0 ? '−' : ''}${Math.abs(e)} °C</li>`).join('');
      $('legf').textContent = `Carte : écart de la température du jour à la normale ${REF_T[0]}-${REF_T[1]}. Frise : écart moyen de chaque année ; l'année en cours se remplit au fil des jours.`;
    } else {
      $('leg').innerHTML = [0, 2, 5, 12, 25].map(v => `<li><i style="background:${rgb(LUT_P, iP(v))}"></i>${v === 25 ? '25 mm et +' : v + ' mm'}</li>`).join('');
      $('legf').textContent = `Carte : pluie tombée dans la journée. Frise : pluie de chaque année, la ligne jaune marque l'année moyenne ${REF_P[0]}-${REF_P[1]} (${nf(normPluie, 0)} mm) ; l'année en cours se remplit au fil des jours.`;
    }
  }
  const trouver = (tab, max) => { let b = 0; for (let i = 0; i < ny * 366; i++) { const yi = Math.floor(i / 366), j = i % 366; if (j >= nj(annees[yi])) continue; if (max ? tab[i] > tab[b] : tab[i] < tab[b]) b = i; } return [Math.floor(b / 366), b % 366]; };
  const aller = (yi, j, lance = true) => { pos = global(yi, j); if (lance) lecture(true); else rendre(); };
  function marqueurs() {
    const el = $('marq'); el.innerHTML = '';
    const ajoute = (txt, yi, j, avant = 0) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.addEventListener('click', () => { pos = Math.max(0, global(yi, j) - avant); lecture(true); }); el.appendChild(b); };
    if (mode === 't') {
      const [cy, cj] = trouver(T, true), [fy, fj] = trouver(T, false);
      ajoute(`Jour le plus chaud · ${texteDate(annees[cy], cj)}`, cy, cj, 20);
      ajoute(`Jour le plus froid · ${texteDate(annees[fy], fj)}`, fy, fj, 20);
      const ay = anAn.indexOf(Math.max(...anAn)); ajoute(`Année la plus chaude · ${annees[ay]}`, ay, 0);
      for (const [a, m, txt] of [[2003, 5, 'Été 2003'], [1976, 5, 'Été 1976'], [1963, 0, 'Hiver 1963']]) { const yi = annees.indexOf(a); if (yi >= 0) ajoute(txt, yi, cumM[m]); }
    } else {
      const [wy, wj] = trouver(R, true); ajoute(`Jour le plus pluvieux · ${texteDate(annees[wy], wj)}`, wy, wj, 15);
      const hy = anPl.indexOf(Math.max(...anPl)), sy = anPl.indexOf(Math.min(...anPl));
      ajoute(`Année la plus pluvieuse · ${annees[hy]}`, hy, 0); ajoute(`Année la plus sèche · ${annees[sy]}`, sy, 0);
    }
  }
  function lecture(v) {
    joue = v; $('play').textContent = joue ? '❚❚' : '▶'; $('play').setAttribute('aria-label', joue ? 'Pause' : 'Lecture');
    if (joue) { if (pos >= total - 1) pos = 0; dernier = performance.now(); requestAnimationFrame(tic); } else rendre();
  }
  function tic(t) {
    if (!joue) return;
    pos = Math.min(total - 1, pos + Math.min(0.1, (t - dernier) / 1000) * vitesse); dernier = t;
    rendre();
    if (pos >= total - 1) { lecture(false); return; }
    requestAnimationFrame(tic);
  }

  segment($('mode'), v => { mode = v; legende(); marqueurs(); rendre(); });
  segment($('vitesse'), v => { vitesse = +v; });
  $('play').addEventListener('click', () => lecture(!joue));

  // frise : clic ou glissé pour sauter à une année ; infobulle de l'année survolée
  const fr = $('frise'), tip = fr.querySelector('.tip');
  const anneeSous = e => { const r = svg.getBoundingClientRect(); return Math.max(0, Math.min(ny - 1, Math.floor((e.clientX - r.left) / r.width * ny))); };
  let appuye = false;
  fr.addEventListener('pointerdown', e => { appuye = true; fr.setPointerCapture(e.pointerId); pos = global(anneeSous(e), 0); joue ? null : rendre(); });
  fr.addEventListener('pointerup', () => { appuye = false; });
  fr.addEventListener('pointermove', e => {
    const i = anneeSous(e);
    if (appuye) { pos = global(i, 0); if (!joue) rendre(); }
    const r = fr.getBoundingClientRect();
    tip.innerHTML = mode === 't' ? `<b>${annees[i]}</b><br>${signe(anAn[i])} °C en moyenne sur l'année` : `<b>${annees[i]}</b><br>${nf(anPl[i], 0)} mm sur l'année`;
    tip.style.left = Math.min(Math.max(0, e.clientX - r.left + 10), r.width - 170) + 'px'; tip.style.top = '4px'; tip.style.opacity = 1;
  });
  fr.addEventListener('pointerleave', () => { tip.style.opacity = 0; });

  legende(); marqueurs();
  const [cy, cj] = trouver(T, true); pos = global(cy, cj);
  rendre();
  $('chargement').hidden = true;
}
