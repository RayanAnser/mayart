// Trouve l'image d'une œuvre sous droits sur la page que lui consacre un musée (ou une base d'œuvres) :
// l'image d'aperçu que la page déclare pour les réseaux sociaux (og:image). Le serveur renvoie l'image elle-même,
// pour que l'app puisse la garder sur le téléphone (les musées n'acceptent pas tous les appels venus d'une page).
// Seuls les sites acceptés par hoteAccepte() sont appelés, redirections comprises. Usage personnel de Maya.
import { hoteAccepte } from '../src/musees.js';

const PATIENCE_PAGE = 7000;
const PATIENCE_IMAGE = 9000;
const PAGE_MAX = 3 * 1024 * 1024;
const IMAGE_MAX = 12 * 1024 * 1024;
// Le serveur se présente pour ce qu'il est. Un musée qui refuse les robots est respecté : l'œuvre reste sans image.
const ENTETES = { 'User-Agent': 'Mozilla/5.0 (compatible; Mayart/1.0; cartes de revision)', 'Accept-Language': 'fr,en;q=0.8' };
// Une image d'aperçu générique (logo, bandeau du site) ne montre pas l'œuvre.
const GENERIQUE = /(logo|default|placeholder|favicon|share[-_]?image|og[-_]?default|social[-_]?(card|share))/i;

async function lireLimite(reponse, max) {
  const lecteur = reponse.body.getReader();
  const morceaux = []; let taille = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    taille += value.length;
    if (taille > max) { lecteur.cancel().catch(() => {}); throw new Error('trop gros'); }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux);
}

// Une image peut venir du CDN d'un musée, mais jamais d'une adresse interne.
export function adressePublique(adresse) {
  let u;
  try { u = new URL(adresse); } catch { return false; }
  const h = u.hostname.toLowerCase();
  return /^https?:$/.test(u.protocol) && !u.port && !u.username && h.includes('.') && !/^[\d.]+$/.test(h) && !h.includes(':') && !/(^|\.)(localhost|internal|local)$/.test(h);
}

// fetch qui suit lui-même les redirections, pour vérifier chaque étape.
async function suivre(adresse, options, appel, accepte = hoteAccepte, sauts = 4) {
  let courante = adresse;
  for (let i = 0; i <= sauts; i++) {
    if (!accepte(courante)) throw new Error('hôte refusé');
    const reponse = await appel(courante, { ...options, redirect: 'manual' });
    if (reponse.status >= 300 && reponse.status < 400 && reponse.headers.get('location')) {
      courante = new URL(reponse.headers.get('location'), courante).href; continue;
    }
    return { reponse, adresse: courante };
  }
  throw new Error('trop de redirections');
}

const attribut = (balise, nom) => new RegExp(`${nom}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(balise)?.slice(2, 4).find((v) => v !== undefined);
const decoder = (s) => s.replace(/&amp;/g, '&').replace(/&#0*38;/g, '&').replace(/&quot;/g, '"').replace(/&#x2F;/gi, '/');

export function imageDeLaPage(html, base) {
  const tete = html.slice(0, 400000);
  const candidates = [];
  for (const balise of tete.match(/<meta\b[^>]*>/gi) || []) {
    const cle = (attribut(balise, 'property') || attribut(balise, 'name') || '').toLowerCase();
    if (['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'].includes(cle)) candidates.push(attribut(balise, 'content'));
  }
  for (const balise of tete.match(/<link\b[^>]*>/gi) || []) if (/image_src/i.test(attribut(balise, 'rel') || '')) candidates.push(attribut(balise, 'href'));
  for (const brut of candidates) {
    if (!brut) continue;
    try {
      const u = new URL(decoder(brut.trim()), base);
      if (/^https?:$/.test(u.protocol) && !GENERIQUE.test(u.pathname)) return u.href;
    } catch { /* adresse illisible : la suivante */ }
  }
  return null;
}

const memoire = new Map(); // clé : les pages demandées ; valeur : { t, image|null }
let tailleMemoire = 0;
const JOUR = 86400000;
function garder(cle, valeur) {
  const taille = valeur?.corps?.length || 0;
  while (memoire.size && (tailleMemoire + taille > 80 * 1024 * 1024 || memoire.size > 300)) {
    const [premiere, v] = memoire.entries().next().value; memoire.delete(premiere); tailleMemoire -= v.valeur?.corps?.length || 0;
  }
  memoire.set(cle, { t: Date.now(), valeur }); tailleMemoire += taille;
}

// Une redirection vers l'accueil du site ou vers une page parente (la fiche de l'artiste quand l'œuvre est
// « restreinte ») ne montre plus l'œuvre demandée.
export function pageDeriveeAilleurs(demandee, obtenue) {
  const a = new URL(demandee); const b = new URL(obtenue);
  const segments = (u) => u.pathname.split('/').filter(Boolean);
  // Une page dont l'œuvre est dans le fragment (#/artwork/…) est une application : son aperçu est celui du site.
  if (a.hash.startsWith('#/')) return true;
  if (/restricted/i.test(b.search)) return true;
  if (a.pathname === b.pathname || segments(b).length >= segments(a).length) return false;
  return true;
}

export async function trouverVignette(pages, appel = fetch, journal = null) {
  const liste = [...new Set((pages || []).filter((p) => typeof p === 'string' && p.length < 600 && hoteAccepte(p)))].slice(0, 4);
  if (!liste.length) return null;
  const cle = liste.join(' ');
  const garde = memoire.get(cle);
  if (garde && Date.now() - garde.t < JOUR && !journal) return garde.valeur;
  const noter = (page, raison) => journal?.push(`${page} : ${raison}`);
  let trouve = null;
  for (const page of liste) {
    try {
      const { reponse, adresse } = await suivre(page, { headers: { ...ENTETES, Accept: 'text/html' }, signal: AbortSignal.timeout(PATIENCE_PAGE) }, appel);
      if (!reponse.ok || !/html/i.test(reponse.headers.get('content-type') || '')) { noter(page, `page ${reponse.status} ${reponse.headers.get('content-type')}`); continue; }
      if (pageDeriveeAilleurs(page, adresse)) { noter(page, `redirigée vers ${adresse}`); continue; }
      const image = imageDeLaPage((await lireLimite(reponse, PAGE_MAX)).toString('utf8'), adresse);
      if (!image) { noter(page, 'pas d\'image d\'aperçu'); continue; }
      // L'image peut être servie par un autre domaine (CDN du musée) : seule la page doit être d'un site accepté.
      const { reponse: r } = await suivre(image, { headers: { ...ENTETES, Accept: 'image/avif,image/webp,image/*', Referer: adresse }, signal: AbortSignal.timeout(PATIENCE_IMAGE) }, appel, adressePublique);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !/^image\//i.test(type) || /svg/i.test(type)) { noter(page, `image ${r.status} ${type} ${image}`); continue; }
      const corps = await lireLimite(r, IMAGE_MAX);
      if (corps.length < 2000) { noter(page, 'image minuscule'); continue; } // pixel de suivi, icône
      trouve = { type, corps, page: adresse };
      break;
    } catch (e) { noter(page, `erreur ${e.message}`); }
  }
  garder(cle, trouve);
  return trouve;
}

// Une image dont la personne a copié l'adresse (Google Images, site d'un musée) : le serveur la relaie quand
// le site n'accepte pas les appels d'une page web. Seulement une image, d'une adresse publique, 12 Mo au plus.
export async function imageDistante(adresse, appel = fetch) {
  if (typeof adresse !== 'string' || adresse.length > 2000 || !adressePublique(adresse)) return null;
  try {
    const { reponse } = await suivre(adresse, { headers: { ...ENTETES, Accept: 'image/avif,image/webp,image/*' }, signal: AbortSignal.timeout(PATIENCE_IMAGE) }, appel, adressePublique);
    const type = reponse.headers.get('content-type') || '';
    if (!reponse.ok || !/^image\//i.test(type) || /svg/i.test(type)) return null;
    return { type, corps: await lireLimite(reponse, IMAGE_MAX) };
  } catch { return null; }
}
