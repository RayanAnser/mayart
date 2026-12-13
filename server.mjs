// Serveur de Mayart pour un hébergeur Node (Railway…) : sert le dossier public/ tel quel, sans dépendance.
// Lancer : npm start (port lu dans la variable PORT, 3000 par défaut).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = fileURLToPath(new URL('./public/', import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};
// Page, script, styles et service worker : toujours revalidés, pour qu'une mise à jour arrive tout de suite.
// Images, polices et icônes : gardées une semaine.
const DURABLES = new Set(['.png', '.webp', '.woff2', '.svg', '.ico']);

createServer(async (requete, reponse) => {
  try {
    if (requete.method !== 'GET' && requete.method !== 'HEAD') { reponse.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
    const chemin = decodeURIComponent(new URL(requete.url, 'http://x').pathname);
    let fichier = normalize(join(RACINE, chemin));
    if (!fichier.startsWith(RACINE) && fichier + sep !== RACINE) { reponse.writeHead(403).end(); return; }
    if ((await stat(fichier).catch(() => null))?.isDirectory()) fichier = join(fichier, 'index.html');
    const corps = await readFile(fichier).catch(() => null);
    if (!corps) { reponse.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable'); return; }
    const ext = extname(fichier);
    reponse.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': DURABLES.has(ext) ? 'public, max-age=604800' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    reponse.end(requete.method === 'HEAD' ? undefined : corps);
  } catch {
    reponse.writeHead(400).end();
  }
}).listen(PORT, () => console.log(`Mayart sur le port ${PORT}`));
