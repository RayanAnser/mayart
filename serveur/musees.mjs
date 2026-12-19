// Lit la fiche d'une œuvre dans le catalogue ouvert d'un musée, pour l'app (les musées n'acceptent pas tous
// les appels venus d'une page web). Seules ces adresses sont appelées ; les réponses sont gardées une journée.
import { LECTEURS, IDENTIFIANT_VALIDE } from '../src/musees.js';

const ADRESSES = {
  louvre: (id) => `https://collections.louvre.fr/ark:/53355/cl${id}.json`,
  met: (id) => `https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`,
  cleveland: (id) => `https://openaccess-api.clevelandart.org/api/artworks/${id}`,
  chicago: (id) => `https://api.artic.edu/api/v1/artworks/${id}?fields=id,dimensions_detail,date_display,medium_display`,
};
const PATIENCE = 8000;
const JOUR = 86400000;
const memoire = new Map();

export async function lireFicheMusee(source, id, appel = fetch) {
  if (!ADRESSES[source] || !IDENTIFIANT_VALIDE.test(String(id ?? ''))) return { statut: 400, corps: { erreur: 'demande' } };
  const cle = `${source}:${id}`;
  const garde = memoire.get(cle);
  if (garde && Date.now() - garde.t < JOUR) return garde.r;
  let r;
  try {
    const reponse = await appel(ADRESSES[source](id), {
      headers: { Accept: 'application/json', 'User-Agent': 'Mayart (cartes de revision)', 'AIC-User-Agent': 'Mayart (cartes de revision)' },
      signal: AbortSignal.timeout(PATIENCE),
    });
    if (!reponse.ok) r = { statut: reponse.status === 404 ? 404 : 502, corps: { erreur: 'musee' } };
    else r = { statut: 200, corps: LECTEURS[source](await reponse.json()) };
  } catch {
    r = { statut: 502, corps: { erreur: 'musee' } };
  }
  if (memoire.size > 2000) memoire.clear();
  memoire.set(cle, { t: Date.now(), r });
  return r;
}
