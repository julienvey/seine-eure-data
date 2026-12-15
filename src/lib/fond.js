// Fond de carte au choix (simple, plan avec noms de rues, satellite) pour les cartes SVG.
// Tuiles libres de la Géoplateforme de l'IGN, posées derrière le dessin ; la projection du site est
// équirectangulaire, et sur la taille d'une tuile elle se confond avec la projection Web Mercator.
const COUCHES = {
  plan: { nom: 'Plan', couche: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', format: 'image/png', max: 18 },
  sat: { nom: 'Satellite', couche: 'ORTHOIMAGERY.ORTHOPHOTOS', format: 'image/jpeg', max: 19 },
};
const NS = 'http://www.w3.org/2000/svg';
const urlTuile = (c, z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${c.couche}&STYLE=normal&FORMAT=${encodeURIComponent(c.format)}&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
const lonDeX = (x, z) => (x / 2 ** z) * 360 - 180;
const latDeY = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

function style() {
  if (document.getElementById('fond-style')) return;
  const s = document.createElement('style'); s.id = 'fond-style';
  s.textContent = `
.fond-on svg path.n{display:none}
.fond-on svg path:not(.n){fill-opacity:.8!important}
.fond-plan svg g.fond-tuiles{filter:grayscale(.65) contrast(.92) brightness(1.06)}
.fond-plan svg path:not(.n){fill-opacity:.82!important}
.fond-sat svg g.fond-tuiles{filter:brightness(.78) saturate(.85)}
.fond-sat svg path:not(.n){fill-opacity:.86!important}
.fond-on svg g.cm path,.fond-on svg g.cases path,.fond-on svg g.zones path,.fond-on svg g.gr path{stroke:#fff;stroke-opacity:.9}
.ct.fond-on svg path.c{fill-opacity:.07!important;stroke:#3b6fb6;stroke-opacity:.55;stroke-width:1.2px}
.ct.fond-on svg path.c.sans{fill-opacity:.35!important}
.fond-ui{position:absolute;right:12px;bottom:12px;z-index:3;display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.fond-ui .btns{display:flex;background:#fff;border-radius:8px;box-shadow:0 1px 6px rgba(0,0,0,.25);overflow:hidden}
.fond-ui button{font:inherit;font-size:13px;border:0;background:#fff;color:#222;padding:7px 11px;cursor:pointer}
.fond-ui button+button{border-left:1px solid #e3e6ea}
.fond-ui button[aria-pressed=true]{background:#14171c;color:#fff}
.fond-ui .attr{font-size:11px;background:rgba(255,255,255,.8);padding:1px 5px;border-radius:4px;color:#333;display:none}
.fond-on .fond-ui .attr{display:block}
.fond-sat .zoom-hint{color:#fff;text-shadow:0 0 3px #000}
.fond-tuile{image-rendering:auto}`;
  document.head.append(s);
}

export function fondDeCarte(root, svg, P) {
  const box = svg.parentElement;
  if (!box || box.querySelector('.fond-ui')) return;
  style();
  const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'fond-tuiles'); g.setAttribute('pointer-events', 'none');
  svg.prepend(g);
  const ui = document.createElement('div'); ui.className = 'fond-ui';
  const btns = document.createElement('div'); btns.className = 'btns'; btns.setAttribute('role', 'group'); btns.setAttribute('aria-label', 'Fond de carte');
  const attr = document.createElement('span'); attr.className = 'attr'; attr.textContent = '© IGN – Géoplateforme';
  const choix = [['simple', 'Simple'], ['plan', 'Plan'], ['sat', 'Satellite']];
  const boutons = choix.map(([k, t]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.f = k; b.textContent = t; btns.append(b); return b; });
  ui.append(attr, btns); box.append(ui);

  const xDeLon = lon => (lon * P.k - P.x0 + P.pad) * P.sc, yDeLat = lat => (P.y1 + P.pad - lat) * P.sc;
  let actuel = 'simple', tuiles = new Map(), minuteur = 0, voulu = new Set();
  const echecs = new Map();
  const nettoyer = () => { for (const [cle, im] of tuiles) if (!voulu.has(cle)) { im.remove(); tuiles.delete(cle); } };

  const vue = () => {
    // Le cadre est plus large (ou plus haut) que le viewBox : le SVG affiche alors du fond de part et d'autre
    // (preserveAspectRatio « meet »). On calcule donc la zone réellement visible, pas seulement le viewBox.
    const vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect();
    const e = r.width && r.height && vb.width && vb.height ? Math.min(r.width / vb.width, r.height / vb.height) : 0;
    const w = e ? r.width / e : vb.width, h = e ? r.height / e : vb.height;
    const vx = vb.x - (w - vb.width) / 2, vy = vb.y - (h - vb.height) / 2;
    const lonDe = px => (px / P.sc + P.x0 - P.pad) / P.k, latDe = py => P.y1 + P.pad - py / P.sc;
    return { lon0: lonDe(vx), lon1: lonDe(vx + w), lat1: latDe(vy), lat0: latDe(vy + h), largeurPx: r.width };
  };
  const maj = () => {
    if (actuel === 'simple') return;
    const c = COUCHES[actuel], v = vue();
    const lonSpan = Math.max(1e-6, v.lon1 - v.lon0);
    let z = Math.round(Math.log2(((v.largeurPx || 800) / 256) * (360 / lonSpan)));
    z = Math.max(9, Math.min(c.max, z));
    voulu = new Set(); let attente = 0;
    // Couche grossière d'abord (peu de tuiles, affichée vite), puis le niveau de détail demandé, chargé « en tâche de fond » par-dessus
    const niveau = zz => {
      const n = 2 ** zz;
      const tx = lon => Math.floor(((lon + 180) / 360) * n);
      const ty = lat => { const s = Math.sin((lat * Math.PI) / 180); return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n); };
      const xa = tx(v.lon0), xb = tx(v.lon1), ya = ty(v.lat1), yb = ty(v.lat0);
      if ((xb - xa + 1) * (yb - ya + 1) > 80) return false;
      for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) {
        const cle = `${actuel}/${zz}/${x}/${y}`; voulu.add(cle);
        if (tuiles.has(cle)) continue;
        const im = document.createElementNS(NS, 'image');
        const X0 = xDeLon(lonDeX(x, zz)), X1 = xDeLon(lonDeX(x + 1, zz)), Y0 = yDeLat(latDeY(y, zz)), Y1 = yDeLat(latDeY(y + 1, zz));
        im.setAttribute('x', X0.toFixed(2)); im.setAttribute('y', Y0.toFixed(2));
        im.setAttribute('width', (X1 - X0 + 0.4).toFixed(2)); im.setAttribute('height', (Y1 - Y0 + 0.4).toFixed(2));
        im.setAttribute('preserveAspectRatio', 'none'); im.setAttribute('class', 'fond-tuile');
        im.dataset.z = zz; im.style.opacity = '0'; im.style.transition = 'opacity .25s';
        attente++;
        // Certaines requêtes de tuiles restent bloquées sans jamais répondre (ni « load » ni « error ») :
        // au bout de 2,5 s sans réponse, ou après une erreur, on relance la tuile avec une adresse
        // légèrement différente, jusqu'à 3 fois.
        const url = urlTuile(c, zz, x, y);
        let essais = 0, fait = false, chrono = 0;
        const fini = ok => {
          if (fait) return; fait = true; clearTimeout(chrono);
          im.style.opacity = ok ? '1' : '0';
          if (!ok) {
            // Tuile abandonnée : on la retire pour qu'elle soit redemandée plus tard, avec un délai croissant
            im.remove(); tuiles.delete(cle);
            const n = (echecs.get(cle) || 0) + 1; echecs.set(cle, n);
            if (n <= 5) setTimeout(planifier, 2500 * n);
          }
          if (--attente <= 0) nettoyer();
        };
        const relancer = () => {
          clearTimeout(chrono);
          if (fait || !im.isConnected) return;
          if (essais >= 3) return fini(false);
          essais++;
          im.setAttribute('href', `${url}&r=${essais}`);
          chrono = setTimeout(relancer, 2500 * (essais + 1));
        };
        im.addEventListener('load', () => { im.style.opacity = '1'; fini(true); });
        im.addEventListener('error', () => setTimeout(relancer, 300));
        im.setAttribute('href', url);
        chrono = setTimeout(relancer, 2500);
        g.append(im); tuiles.set(cle, im);
      }
      return true;
    };
    const grossier = Math.max(9, z - 2);
    if (grossier < z) niveau(grossier);
    if (!niveau(z)) niveau(z - 1);
    clearTimeout(minuteur);
    if (!attente) nettoyer();
    minuteur = setTimeout(nettoyer, 6000);
  };
  const planifier = () => { clearTimeout(planifier.t); planifier.t = setTimeout(maj, 120); };
  new MutationObserver(planifier).observe(svg, { attributes: true, attributeFilter: ['viewBox'] });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(planifier).observe(svg);

  const choisir = (k, diffuse = true) => {
    actuel = k;
    if (diffuse) window.dispatchEvent(new CustomEvent('fond-change', { detail: k }));
    try { localStorage.setItem('fond', k); } catch {}
    boutons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === k)));
    root.classList.toggle('fond-on', k !== 'simple');
    root.classList.toggle('fond-plan', k === 'plan'); root.classList.toggle('fond-sat', k === 'sat');
    for (const im of tuiles.values()) im.remove();
    tuiles = new Map();
    if (k !== 'simple') maj();
  };
  boutons.forEach(b => b.addEventListener('click', () => choisir(b.dataset.f)));
  window.addEventListener('fond-change', e => { if (e.detail !== actuel) choisir(e.detail, false); });
  let init = 'simple'; try { init = localStorage.getItem('fond') || 'simple'; } catch {}
  choisir(COUCHES[init] ? init : 'simple', false);
}
