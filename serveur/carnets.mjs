// Rangement des carnets sur le serveur, pour la synchronisation entre appareils : un dossier par carnet, nommé
// d'après l'empreinte de la phrase secrète (la phrase elle-même n'est jamais écrite). Dedans : carnet.json
// ({ revision, donnees }) et un fichier par image. Le serveur ne fusionne rien : il garde la dernière copie
// et refuse une écriture partie d'une copie périmée (409), à charge pour l'appareil de refusionner.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const PHRASE_MIN = 8;
export const TAILLE_CARNET = 6_000_000;
export const TAILLE_IMAGE = 1_500_000;
const IMAGES_MAX = 3000;
const CARNETS_MAX = 500;

const erreur = (statut, code) => Object.assign(new Error(code), { statut, code });
const nomImage = (id) => `image-${createHash('sha256').update(String(id)).digest('hex').slice(0, 32)}.json`;

export function creerRangement(racine) {
  // Une seule écriture à la fois par carnet : la comparaison de révision et l'écriture ne se chevauchent pas.
  const files = new Map();
  const chacunSonTour = (cle, travail) => {
    const suite = (files.get(cle) || Promise.resolve()).then(travail, travail);
    files.set(cle, suite.catch(() => {}));
    return suite;
  };
  const dossier = (phrase) => {
    const p = String(phrase ?? '').trim();
    if (p.length < PHRASE_MIN || p.length > 200) throw erreur(400, 'phrase');
    return join(racine, createHash('sha256').update(`mayart:${p}`).digest('hex'));
  };
  const lireJson = async (fichier) => { try { return JSON.parse(await readFile(fichier, 'utf8')); } catch { return null; } };
  const ecrire = async (fichier, objet) => { await writeFile(`${fichier}.tmp`, JSON.stringify(objet)); await rename(`${fichier}.tmp`, fichier); };

  async function lire(phrase) {
    const d = dossier(phrase);
    const carnet = await lireJson(join(d, 'carnet.json'));
    if (!carnet) return null;
    const index = (await lireJson(join(d, 'images.json'))) || {};
    return { ...carnet, images: index };
  }

  function ecrireCarnet(phrase, base, donnees) {
    const d = dossier(phrase);
    if (!donnees || typeof donnees !== 'object' || Array.isArray(donnees)) throw erreur(400, 'donnees');
    return chacunSonTour(d, async () => {
      const actuel = await lireJson(join(d, 'carnet.json'));
      if ((actuel?.revision ?? null) !== (base ?? null)) return { conflit: true, revision: actuel?.revision ?? null };
      if (!actuel) {
        const existants = await readdir(racine).catch(() => []);
        if (existants.length >= CARNETS_MAX) throw erreur(507, 'plein');
        await mkdir(d, { recursive: true });
      }
      const revision = (actuel?.revision || 0) + 1;
      await ecrire(join(d, 'carnet.json'), { revision, donnees });
      return { revision };
    });
  }

  async function lireImage(phrase, id) { return lireJson(join(dossier(phrase), nomImage(id))); }

  function ecrireImage(phrase, id, image) {
    const d = dossier(phrase);
    if (!id || typeof image?.src !== 'string' || !image.src.startsWith('data:image/')) throw erreur(400, 'image');
    return chacunSonTour(d, async () => {
      if (!(await lireJson(join(d, 'carnet.json')))) throw erreur(404, 'carnet');
      const index = (await lireJson(join(d, 'images.json'))) || {};
      if (!(id in index) && Object.keys(index).length >= IMAGES_MAX) throw erreur(507, 'plein');
      await ecrire(join(d, nomImage(id)), image);
      index[id] = Number(image.maj) || 1;
      await ecrire(join(d, 'images.json'), index);
      return { maj: index[id] };
    });
  }

  return { lire, ecrireCarnet, lireImage, ecrireImage };
}
