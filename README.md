# Mayart

Cartes de révision d'histoire de l'art, pensées pour le téléphone : une œuvre par carte, l'œuvre au recto, sa fiche au verso, et une répétition espacée (FSRS) qui planifie les révisions.

- `src/` : le code de l'app (JavaScript sans framework). `scheduler.js` isole la planification, `web.js` la recherche d'œuvres sur Wikidata et Wikipédia.
- `public/` : ce qui est mis en ligne. `app.js` et `sw.js` y sont écrits par la construction.
- `test/` : tests unitaires. `outils/parcours.mjs` : parcours complet dans un navigateur.

```
npm install
npm test
npm run build
npm start          # sert public/ sur le port PORT (3000 par défaut)
```

## Mise en ligne

- GitHub Pages : la branche `gh-pages` contient `public/` construit.
- Railway (ou tout hébergeur Node) : déployer ce dépôt tel quel. L'hébergeur lance `npm install`, `npm run build`, puis `npm start` ; `server.mjs` lit le port dans `PORT`.

Les images fournies avec l'app reproduisent des œuvres du domaine public (Wikimedia Commons). Les fiches viennent de Wikidata et restent à confronter aux musées, sauf mention contraire.
