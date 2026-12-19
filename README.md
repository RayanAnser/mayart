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

## Synchronisation entre appareils

Le carnet (œuvres ajoutées, notes, tags, commentaires, corrections, images) vit d'abord sur l'appareil. Quand la personne saisit la même phrase secrète sur plusieurs appareils (Révisions, « Appareils »), chacun fusionne son carnet avec la copie du serveur (`src/fusion.js`, `src/synchro.js`, `serveur/carnets.mjs`). Le serveur range les carnets dans le dossier `MAYART_DONNEES` : sur l'hébergeur, ce dossier doit être un volume durable. Sans volume, rien n'est perdu (chaque appareil renvoie sa copie), mais un appareil neuf relié juste après un redéploiement ne reçoit le carnet qu'après la prochaine synchronisation d'un autre appareil.

`node outils/retours.mjs` rejoue ce parcours avec trois appareils (serveur lancé par `PORT=8765 MAYART_DONNEES=/tmp/carnets node server.mjs`).

Les images fournies avec l'app reproduisent des œuvres du domaine public (Wikimedia Commons). Les fiches viennent de Wikidata et restent à confronter aux musées, sauf mention contraire.
