// Serveur de Mayart pour un hébergeur Node (Railway…) : sert le dossier public/ tel quel,
// et reconnaît une œuvre en photo (POST /api/reconnaitre) si la variable ANTHROPIC_API_KEY est posée.
// Lancer : npm start (port lu dans la variable PORT, 3000 par défaut).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reconnaitre, TAILLE_MAX } from './serveur/reconnaitre.mjs';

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

// L'adresse est publique : on limite le nombre de photos envoyées par heure et par appareil, pour protéger la clé.
const PAR_HEURE = 30;
const envois = new Map();
function tropDEnvois(ip) {
  const maintenant = Date.now();
  const liste = (envois.get(ip) || []).filter((t) => maintenant - t < 3600000);
  liste.push(maintenant); envois.set(ip, liste);
  return liste.length > PAR_HEURE;
}
const json = (reponse, statut, objet) => reponse.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(objet));

async function routeReconnaitre(requete, reponse) {
  if (!process.env.ANTHROPIC_API_KEY) return json(reponse, 503, { erreur: 'cle' });
  const ip = String(requete.headers['x-forwarded-for'] || requete.socket.remoteAddress).split(',')[0].trim();
  if (tropDEnvois(ip)) return json(reponse, 429, { erreur: 'limite' });
  let corps = '';
  for await (const morceau of requete) {
    corps += morceau;
    if (corps.length > TAILLE_MAX + 1000) return json(reponse, 413, { erreur: 'taille' });
  }
  try {
    const { image } = JSON.parse(corps);
    return json(reponse, 200, await reconnaitre(image));
  } catch (e) {
    console.error('reconnaissance :', e.status || e.statut || '', e.message);
    return json(reponse, e.statut || 502, { erreur: 'service' });
  }
}

createServer(async (requete, reponse) => {
  try {
    if (requete.url === '/api/reconnaitre') {
      if (requete.method !== 'POST') { reponse.writeHead(405, { Allow: 'POST' }).end(); return; }
      await routeReconnaitre(requete, reponse); return;
    }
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
