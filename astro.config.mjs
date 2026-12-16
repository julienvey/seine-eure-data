import { defineConfig } from 'astro/config';

// Sur GitHub Pages, le site est servi sous https://<compte>.github.io/<dépôt>/.
// Le workflow fournit SITE et BASE ; en local, le site est servi à la racine.
export default defineConfig({
  site: process.env.SITE || 'http://localhost:4321',
  base: process.env.BASE || '/',
  trailingSlash: 'always',
  // Ancienne page « Population depuis 1968 », fusionnée dans la page Population.
  redirects: { '/population-1968': (process.env.BASE || '/').replace(/\/$/, '') + '/population/#courbe' },
});
