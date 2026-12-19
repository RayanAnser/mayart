// Écrit public/sw.js : le service worker qui garde l'app et ses images sur le téléphone, pour réviser hors connexion.
// Lancé par `npm run build`. La liste des fichiers et le numéro de version viennent du contenu de public/.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const racine = new URL('../public/', import.meta.url).pathname;
const fichiers = [];
(function lister(dossier) {
  for (const nom of readdirSync(dossier).sort()) {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) lister(chemin);
    else if (nom !== 'sw.js') fichiers.push(relative(racine, chemin).replaceAll('\\', '/'));
  }
}(racine));
const empreinte = createHash('sha256');
for (const f of fichiers) empreinte.update(f).update(readFileSync(join(racine, f)));
const version = empreinte.digest('hex').slice(0, 10);

writeFileSync(join(racine, 'sw.js'), `// Fichier écrit par outils/coquille.mjs : ne pas le modifier à la main.
const CACHE = 'mayart-${version}';
const FICHIERS = ${JSON.stringify(['./', ...fichiers.filter((f) => f !== 'index.html')])};
const PATIENCE = 2500; // au-delà, on sert la copie gardée plutôt que de faire attendre

self.addEventListener('install', (ev) => { ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys().then((noms) => Promise.all(noms.filter((n) => n.startsWith('mayart-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

// Page, script et styles : le réseau d'abord, pour avoir la dernière version, la copie gardée s'il ne répond pas.
// Images et polices : la copie gardée d'abord, elles ne changent pas.
self.addEventListener('fetch', (ev) => {
  const url = new URL(ev.request.url);
  // Les appels au serveur (reconnaissance, synchronisation) ne passent jamais par la copie gardée.
  if (ev.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  const gardee = () => caches.match(ev.request, { ignoreSearch: true }).then((r) => r || caches.match('./'));
  if (/\\.(webp|png|woff2)$/.test(url.pathname)) {
    ev.respondWith(caches.match(ev.request).then((r) => r || fetch(ev.request)));
    return;
  }
  ev.respondWith(new Promise((resoudre) => {
    const minuterie = setTimeout(() => gardee().then((r) => r && resoudre(r)), PATIENCE);
    // « no-cache » : le navigateur redemande toujours au serveur si le fichier a changé, pour ne pas servir une vieille version.
    fetch(ev.request.url, { cache: 'no-cache' }).then((reponse) => {
      clearTimeout(minuterie);
      if (reponse.ok) { const copie = reponse.clone(); caches.open(CACHE).then((c) => c.put(ev.request, copie)); }
      resoudre(reponse);
    }).catch(() => { clearTimeout(minuterie); gardee().then((r) => resoudre(r || Response.error())); });
  }));
});
`);
console.log(`sw.js : ${fichiers.length} fichiers, version ${version}`);
