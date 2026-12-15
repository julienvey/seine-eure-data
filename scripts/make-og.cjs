// Génère les images d'aperçu (1200×630) des liens partagés : public/og/<page>.png.
// À relancer après `npm run build` quand un titre ou un chiffre change : `node scripts/make-og.cjs`
// (nécessite Playwright, hors dépendances du site).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const dist = path.join(__dirname, '..', 'dist'), out = path.join(__dirname, '..', 'public', 'og');
fs.mkdirSync(out, { recursive: true });
const meta = h => ({
  t: (h.match(/<meta property="og:title" content="([^"]*)"/) || [])[1],
  d: (h.match(/<meta property="og:description" content="([^"]*)"/) || [])[1],
  h1: ((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '').replace(/<[^>]+>/g, ''),
});
const dec = s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#x27;/g, "'");
const carte = (nom, titre, desc) => `<html><body style="margin:0;width:1200px;height:630px;background:#ffd84a;font-family:Manrope,'Helvetica Neue',Arial,sans-serif;color:#101418;display:flex;flex-direction:column;justify-content:space-between;padding:64px 72px;box-sizing:border-box">
<div style="font-size:34px;font-weight:800;letter-spacing:-.5px">Seine-Eure <span style="font-weight:500">en données</span></div>
<div><div style="font-size:${titre.length > 60 ? 54 : 70}px;font-weight:800;line-height:1.08;letter-spacing:-1.5px">${titre}</div>
${desc ? `<div style="margin-top:28px;font-size:29px;line-height:1.35;max-width:1000px;color:#2b3138">${desc}</div>` : ''}</div>
<div style="font-size:24px;font-weight:700">Agglomération Seine-Eure · 60 communes · données publiques</div></body></html>`;
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const pages = { accueil: 'index.html' };
  for (const d of fs.readdirSync(dist, { withFileTypes: true })) if (d.isDirectory() && fs.existsSync(path.join(dist, d.name, 'index.html')) && d.name !== '_astro') pages[d.name] = d.name + '/index.html';
  for (const [slug, f] of Object.entries(pages)) {
    const m = meta(fs.readFileSync(path.join(dist, f), 'utf8'));
    const titre = slug === 'accueil' ? dec(m.h1) : dec(m.t).replace(/ · Seine-Eure en données$/, '');
    let desc = slug === 'accueil' ? "L'Agglomération Seine-Eure à travers les données publiques." : dec(m.d || '');
    if (desc.length > 150) desc = desc.slice(0, 147).replace(/\s\S*$/, '') + '…';
    await pg.setContent(carte(slug, titre, desc)); await pg.waitForTimeout(100);
    await pg.screenshot({ path: path.join(out, slug + '.png') });
  }
  await b.close();
})();
