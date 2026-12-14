// Zoom et déplacement d'une carte SVG en modifiant son viewBox.
// Boutons + / − / recentrer (.zoom-in, .zoom-out, .zoom-reset), Ctrl ou ⌘ + molette, pincement,
// glisser pour déplacer. Écrit la variable CSS --z (niveau de zoom) sur `root` pour que les
// textes et les marqueurs gardent une taille lisible.
import { fondDeCarte } from './fond.js';
export function zoomable(root, svg, W, H, max = 12, init = null) {
  // `init` : vue de départ (et de « recentrer »), par exemple ajustée à un réseau
  const home = init || { x: 0, y: 0, w: W, h: H };
  const vb = { ...home };
  const box = svg.parentElement;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const apply = () => {
    if (vb.w >= W - 0.5) { vb.x = 0; vb.y = 0; vb.w = W; vb.h = H; }
    else {
      vb.x = clamp(vb.x, -0.08 * W, 1.08 * W - vb.w);
      vb.y = clamp(vb.y, -0.08 * H, 1.08 * H - vb.h);
    }
    svg.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
    const z = W / vb.w;
    root.style.setProperty('--z', z.toFixed(3));
    svg.style.touchAction = z > 1.01 ? 'none' : 'pan-y pinch-zoom';
    const chez = Math.abs(vb.x - home.x) < 1 && Math.abs(vb.y - home.y) < 1 && Math.abs(vb.w - home.w) < 1;
    root.querySelector('.zoom-out')?.toggleAttribute('disabled', z <= 1.01);
    root.querySelector('.zoom-in')?.toggleAttribute('disabled', z >= max - 0.01);
    root.querySelector('.zoom-reset')?.toggleAttribute('disabled', chez);
  };
  // Point de l'écran -> coordonnées du dessin
  const toSvg = (cx, cy) => { const m = svg.getScreenCTM(); if (!m) return { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 }; const p = new DOMPoint(cx, cy).matrixTransform(m.inverse()); return { x: p.x, y: p.y }; };
  const zoomAt = (f, p) => {
    const w = clamp(vb.w / f, W / max, W), k = w / vb.w;
    vb.x = p.x - (p.x - vb.x) * k; vb.y = p.y - (p.y - vb.y) * k; vb.w = w; vb.h = (w * H) / W;
    apply();
  };
  const centre = () => { const r = svg.getBoundingClientRect(); return toSvg(r.left + r.width / 2, r.top + r.height / 2); };
  root.querySelector('.zoom-in')?.addEventListener('click', () => zoomAt(1.6, centre()));
  root.querySelector('.zoom-out')?.addEventListener('click', () => zoomAt(1 / 1.6, centre()));
  root.querySelector('.zoom-reset')?.addEventListener('click', () => { Object.assign(vb, home); apply(); });

  svg.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) return; // la molette seule fait défiler la page
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025)), toSvg(e.clientX, e.clientY));
  }, { passive: false });

  // Glisser pour déplacer, pincer pour zoomer
  const ptrs = new Map();
  let moved = false, pinch = 0;
  svg.addEventListener('pointerdown', e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    moved = false;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  svg.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoomAt(d / pinch, toSvg((a.x + b.x) / 2, (a.y + b.y) / 2));
      pinch = d; moved = true; return;
    }
    if (!moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6) return;
    if (vb.w >= W - 0.5) return;
    if (!moved) { moved = true; svg.setPointerCapture?.(e.pointerId); box.classList.add('glisse'); }
    const m = svg.getScreenCTM(); if (!m) return;
    vb.x -= dx / m.a; vb.y -= dy / m.d; apply();
  });
  const fin = e => { ptrs.delete(e.pointerId); pinch = 0; box.classList.remove('glisse'); };
  svg.addEventListener('pointerup', fin); svg.addEventListener('pointercancel', fin);
  // Un glisser ne doit pas ouvrir la commune sous le doigt
  svg.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  box.addEventListener('keydown', e => {
    if (e.key === '+' || e.key === '=') zoomAt(1.6, centre());
    else if (e.key === '-') zoomAt(1 / 1.6, centre());
    else if (e.key === '0') root.querySelector('.zoom-reset')?.click();
  });
  apply();
  if (typeof window !== 'undefined' && window.__PROJ) fondDeCarte(root, svg, window.__PROJ);
}
