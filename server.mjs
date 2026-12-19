// Serveur de Mayart pour un hébergeur Node (Railway…) : sert le dossier public/ tel quel,
// reconnaît une œuvre en photo (POST /api/reconnaitre) si la variable ANTHROPIC_API_KEY est posée,
// et garde les carnets pour la synchronisation entre appareils (/api/carnet) dans le dossier MAYART_DONNEES.
// Ce dossier doit être un volume durable : sans lui, les carnets sont perdus à chaque redéploiement.
// Lancer : npm start (port lu dans la variable PORT, 3000 par défaut).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reconnaitre, TAILLE_MAX } from './serveur/reconnaitre.mjs';
import { creerRangement, TAILLE_CARNET, TAILLE_IMAGE } from './serveur/carnets.mjs';
import { trouverVignette, imageDistante } from './serveur/vignettes.mjs';
import { lireFicheMusee } from './serveur/musees.mjs';

const RACINE = fileURLToPath(new URL('./public/', import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const rangement = creerRangement(process.env.MAYART_DONNEES || fileURLToPath(new URL('./donnees/', import.meta.url)));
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
function tropDEnvois(ip, plafond = PAR_HEURE, registre = envois) {
  const maintenant = Date.now();
  const liste = (registre.get(ip) || []).filter((t) => maintenant - t < 3600000);
  liste.push(maintenant); registre.set(ip, liste);
  return liste.length > plafond;
}
const SYNCHROS_PAR_HEURE = 2000; // une synchronisation fait plusieurs appels, et chaque image en est un
const synchros = new Map();
const ipDe = (requete) => String(requete.headers['x-forwarded-for'] || requete.socket.remoteAddress).split(',')[0].trim();
// L'app publiée sur GitHub Pages n'a pas de serveur : elle appelle celui-ci, d'où l'autorisation de cette origine.
const ORIGINES = new Set(['https://rayananser.github.io', ...(process.env.MAYART_ORIGINES || '').split(',').filter(Boolean)]);
const entetesCors = (requete) => (ORIGINES.has(requete.headers.origin)
  ? { 'Access-Control-Allow-Origin': requete.headers.origin, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Content-Type, X-Mayart-Carnet', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
  : {});
const json = (reponse, statut, objet, cors) => reponse.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors }).end(JSON.stringify(objet));

async function routeReconnaitre(requete, reponse, cors) {
  if (!process.env.ANTHROPIC_API_KEY) return json(reponse, 503, { erreur: 'cle' }, cors);
  if (tropDEnvois(ipDe(requete))) return json(reponse, 429, { erreur: 'limite' }, cors);
  let corps = '';
  for await (const morceau of requete) {
    corps += morceau;
    if (corps.length > TAILLE_MAX + 1000) return json(reponse, 413, { erreur: 'taille' }, cors);
  }
  try {
    const { image } = JSON.parse(corps);
    return json(reponse, 200, await reconnaitre(image), cors);
  } catch (e) {
    console.error('reconnaissance :', e.status || e.statut || '', e.message);
    return json(reponse, e.statut || 502, { erreur: 'service' }, cors);
  }
}

async function lireCorps(requete, maximum) {
  let corps = '';
  for await (const morceau of requete) {
    corps += morceau;
    if (corps.length > maximum) throw Object.assign(new Error('taille'), { statut: 413, code: 'taille' });
  }
  return JSON.parse(corps);
}
// Carnets : GET /api/carnet, PUT /api/carnet ({ base, donnees }), GET et PUT /api/carnet/image?id=…
// La phrase secrète voyage dans l'en-tête X-Mayart-Carnet (encodée comme une adresse).
async function routeCarnet(requete, reponse, cors, url) {
  if (tropDEnvois(ipDe(requete), SYNCHROS_PAR_HEURE, synchros)) return json(reponse, 429, { erreur: 'limite' }, cors);
  try {
    const phrase = decodeURIComponent(String(requete.headers['x-mayart-carnet'] || ''));
    const image = url.pathname === '/api/carnet/image';
    const id = url.searchParams.get('id');
    if (requete.method === 'GET') {
      const trouve = image ? await rangement.lireImage(phrase, id) : await rangement.lire(phrase);
      if (!trouve && !image) return json(reponse, 200, { revision: null }, cors); // carnet pas encore créé
      return trouve ? json(reponse, 200, trouve, cors) : json(reponse, 404, { erreur: 'absent' }, cors);
    }
    if (image) return json(reponse, 200, await rangement.ecrireImage(phrase, id, await lireCorps(requete, TAILLE_IMAGE)), cors);
    const { base, donnees } = await lireCorps(requete, TAILLE_CARNET);
    const r = await rangement.ecrireCarnet(phrase, base, donnees);
    return json(reponse, r.conflit ? 409 : 200, r, cors);
  } catch (e) {
    if (!e.statut) console.error('carnet :', e.message);
    return json(reponse, e.statut || (e instanceof SyntaxError || e instanceof URIError ? 400 : 500), { erreur: e.code || 'service' }, cors);
  }
}

createServer(async (requete, reponse) => {
  try {
    const url = new URL(requete.url, 'http://x');
    if (url.pathname === '/api/musee') {
      const cors = entetesCors(requete);
      if (requete.method === 'OPTIONS') { reponse.writeHead(204, cors).end(); return; }
      if (tropDEnvois(ipDe(requete), SYNCHROS_PAR_HEURE, synchros)) { json(reponse, 429, { erreur: 'limite' }, cors); return; }
      const r = await lireFicheMusee(url.searchParams.get('source'), url.searchParams.get('id'));
      json(reponse, r.statut, r.corps, cors); return;
    }
    if (url.pathname === '/api/image') {
      const cors = entetesCors(requete);
      if (requete.method === 'OPTIONS') { reponse.writeHead(204, cors).end(); return; }
      if (tropDEnvois(ipDe(requete), SYNCHROS_PAR_HEURE, synchros)) { json(reponse, 429, { erreur: 'limite' }, cors); return; }
      const v = await imageDistante(url.searchParams.get('url'));
      if (!v) { json(reponse, 404, { erreur: 'pas une image' }, cors); return; }
      reponse.writeHead(200, { ...cors, 'Content-Type': v.type, 'Content-Length': v.corps.length, 'Cache-Control': 'private, max-age=86400' }).end(v.corps);
      return;
    }
    if (url.pathname === '/api/vignette') {
      const cors = entetesCors(requete);
      if (requete.method === 'OPTIONS') { reponse.writeHead(204, cors).end(); return; }
      if (tropDEnvois(ipDe(requete), SYNCHROS_PAR_HEURE, synchros)) { json(reponse, 429, { erreur: 'limite' }, cors); return; }
      // ?explique=1 : ce qui a été essayé, page par page (pour régler la liste des musées).
      if (url.searchParams.has('explique')) { const journal = []; const v = await trouverVignette(url.searchParams.getAll('page'), fetch, journal); json(reponse, 200, { trouve: v?.page || null, journal }, cors); return; }
      const v = await trouverVignette(url.searchParams.getAll('page'));
      if (!v) { json(reponse, 404, { erreur: 'aucune image' }, { ...cors, 'Cache-Control': 'public, max-age=3600' }); return; }
      reponse.writeHead(200, { ...cors, 'Content-Type': v.type, 'Content-Length': v.corps.length, 'Cache-Control': 'public, max-age=604800', 'X-Mayart-Page': encodeURI(v.page) }).end(v.corps);
      return;
    }
    if (url.pathname === '/api/carnet' || url.pathname === '/api/carnet/image') {
      const cors = entetesCors(requete);
      if (requete.method === 'OPTIONS') { reponse.writeHead(204, cors).end(); return; }
      if (requete.method !== 'GET' && requete.method !== 'PUT') { reponse.writeHead(405, { Allow: 'GET, PUT', ...cors }).end(); return; }
      await routeCarnet(requete, reponse, cors, url); return;
    }
    if (requete.url === '/api/reconnaitre') {
      const cors = entetesCors(requete);
      if (requete.method === 'OPTIONS') { reponse.writeHead(204, cors).end(); return; }
      if (requete.method !== 'POST') { reponse.writeHead(405, { Allow: 'POST', ...cors }).end(); return; }
      await routeReconnaitre(requete, reponse, cors); return;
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
