# Seine-Eure en données

Un site statique qui rassemble les données ouvertes de l'Agglomération Seine-Eure et de ses 60 communes : carte, fiche par commune, classement, immobilier, mobilité.

Le site est construit avec [Astro](https://astro.build) et publié sur GitHub Pages.

## Comment ça marche

1. `scripts/fetch-data.mjs` télécharge les données (API Géo, INSEE, data.gouv.fr) et écrit `src/data/territoire.json`.
2. Astro génère une page HTML par commune à partir de ce fichier, plus l'accueil, la liste des communes et les sources.
3. GitHub Actions (`.github/workflows/deploy.yml`) fait les deux à chaque modification et chaque lundi matin, puis publie le site.

Si une source ne répond pas, la version précédente est gardée : chaque récupération est indépendante, puis `scripts/garde-donnees.mjs` remet la dernière version valide de toute source en échec, vide ou tronquée (plus de 25 % de perte). Le site n'a donc pas de « trou », la page Sources indique la date du dernier succès par source, et l'exécution est marquée en échec (e-mail GitHub) pour prévenir.

Le premier lundi du mois (ou à la demande : Actions > Run workflow), le même workflow relève aussi les équipements (BPE) et les entreprises (Sirene, ~15 min). `essai-maj.yml` permet de tester ces scripts sans rien enregistrer.

Pas automatisées (relevé manuel annuel, voir la page Sources) : air (Atmo Normandie), climat (ORECAN), déchets et eau (rapports PDF de l'agglo).

## Travailler en local

Il faut Node.js 22 ou plus récent.

```sh
npm install
npm run data   # actualise les données (facultatif)
npm run dev    # ouvre le site sur http://localhost:4321
```

## Organisation

| Fichier | Rôle |
|---|---|
| `scripts/fetch-data.mjs` | Récupération des données |
| `src/data/territoire.json` | Données utilisées par le site |
| `src/lib/data.js` | Calculs (densité, évolution), couleurs et projection de la carte |
| `src/components/Carte.astro` | Carte SVG des communes |
| `src/components/Classement.astro` | Classement en barres |
| `src/pages/` | Les pages du site |

## Ajouter une source

- **Une année de population** : ajouter la version du paquet `@etalab/decoupage-administratif` qui la contient dans `POP_VERSIONS`.
- **Un jeu de points de data.gouv.fr** (CSV avec latitude et longitude) : ajouter une ligne dans `POINTS`. Il apparaît sur la carte et dans les fiches communes.

## Première mise en ligne

Dans les réglages du dépôt sur GitHub, ouvrir **Settings > Pages** et choisir **GitHub Actions** comme source. Le site sera ensuite servi à l'adresse `https://<compte>.github.io/<dépôt>/`.

## Licence

Code sous licence MIT. Données sous Licence Ouverte 2.0 sauf mention contraire (voir la page Sources du site).
