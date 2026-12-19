// Fichier écrit par outils/coquille.mjs : ne pas le modifier à la main.
const CACHE = 'mayart-c3fd8754fc';
const FICHIERS = ["./","app.js","fonts/general-400.woff2","fonts/general-600.woff2","fonts/panchang-800.woff2","icones/icone-180.png","icones/icone-192.png","icones/icone-512.png","icones/icone-masque-192.png","icones/icone-masque-512.png","img/anguissola-epinette.webp","img/artemisia-catherine.webp","img/artemisia.webp","img/atelier.webp","img/caravage.webp","img/chardin.webp","img/courbet-rencontre.webp","img/david.webp","img/delacroix.webp","img/desespere.webp","img/durer-chardon.webp","img/durer-prado.webp","img/durer.webp","img/eyck.webp","img/leyster.webp","img/meninas.webp","img/parmi.webp","img/poussin.webp","img/raphael.webp","img/rembrandt-34.webp","img/rembrandt-63.webp","img/rembrandt-paul.webp","img/rembrandt.webp","img/rubens-vienne.webp","img/tintoret.webp","img/vangogh.webp","img/vigee-fille.webp","img/vigee.webp","manifest.webmanifest","style.css"];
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
  if (/\.(webp|png|woff2)$/.test(url.pathname)) {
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
