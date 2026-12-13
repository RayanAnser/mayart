# Mayart

Cartes de révision d'histoire de l'art, pensées pour le téléphone : une œuvre par carte, l'œuvre au recto, sa fiche au verso, et une répétition espacée (FSRS) qui planifie les révisions.

- `src/` : le code de l'app (JavaScript sans framework). `scheduler.js` isole la planification, `web.js` la recherche d'œuvres sur Wikidata et Wikipédia.
- `public/` : ce qui est mis en ligne. `app.js` et `sw.js` y sont écrits par la construction.
- `test/` : tests unitaires. `outils/parcours.mjs` : parcours complet dans un navigateur.

```
npm install
npm test
npm run build
python3 -m http.server 8765 -d public
```

Les images fournies avec l'app reproduisent des œuvres du domaine public (Wikimedia Commons). Les fiches viennent de Wikidata et restent à confronter aux musées, sauf mention contraire.
