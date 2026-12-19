// Synchronisation entre appareils. Le carnet vit d'abord sur l'appareil (tout marche hors connexion) ; quand le
// réseau est là, il est fusionné avec la copie gardée par le serveur. Indépendant de l'interface : l'app fournit
// de quoi lire et remplacer le carnet et ses images.
//
// Une seule base commune pour toutes les installations de Mayart : aucun réglage à faire sur un appareil.
import { fusionner, identiques, pourEnvoi } from './fusion.js';

const CLE = 'mayart-synchro';
export const PHRASE_MIN = 8;
// Le nom du carnet commun sur le serveur.
export const CARNET_COMMUN = 'mayart-carnet-commun';
const ESSAIS = 3;

export function lireReglage() {
  let r = {};
  try { r = JSON.parse(localStorage.getItem(CLE)) || {}; } catch { r = {}; }
  return { ...r, phrase: CARNET_COMMUN };
}
function ecrireReglage(r) { try { localStorage.setItem(CLE, JSON.stringify(r)); } catch { /* stockage refusé : la phrase sera redemandée */ } }
export function relier(phrase) { ecrireReglage({ phrase: phrase.trim(), dernier: 0 }); }
export function delier() { try { localStorage.removeItem(CLE); } catch { /* rien à retirer */ } }

// `acces` : { adresse(chemin), carnet(), remplacer(carnet), imagesLocales() -> { id: { src, ratio, maj } }, garderImage(id, image), appel? }
// Renvoie { change } (le carnet local a reçu du nouveau), ou lève une erreur porteuse de `raison` : 'reseau', 'phrase', 'serveur'.
export async function synchroniser(acces) {
  const { phrase } = lireReglage();
  if (!phrase) return { change: false, relie: false };
  const appel = acces.appel || ((adresse, options) => fetch(adresse, options));
  const entetes = { 'X-Mayart-Carnet': encodeURIComponent(phrase), 'Content-Type': 'application/json' };
  const demander = async (chemin, options = {}) => {
    let reponse;
    try { reponse = await appel(acces.adresse(chemin), { ...options, headers: entetes, credentials: 'omit', cache: 'no-store' }); } catch { throw Object.assign(new Error('réseau'), { raison: 'reseau' }); }
    if (reponse.status === 401 || reponse.status === 400) throw Object.assign(new Error('phrase'), { raison: 'phrase' });
    if (!reponse.ok && reponse.status !== 404 && reponse.status !== 409) throw Object.assign(new Error(`serveur ${reponse.status}`), { raison: 'serveur' });
    return reponse;
  };

  let change = false; let imagesServeur = {};
  for (let essai = 0; essai < ESSAIS; essai++) {
    const reponse = await demander('api/carnet');
    const corps = reponse.status === 404 ? null : await reponse.json();
    const distant = corps?.revision ? corps : null; // pas encore de carnet sous cette phrase : cet appareil le crée
    imagesServeur = distant?.images || {};
    // La fusion se fait avec le carnet tel qu'il est maintenant : une note donnée pendant l'attente du réseau est gardée.
    const local = pourEnvoi(acces.carnet());
    const fusion = distant ? fusionner(local, distant.donnees) : local;
    if (!identiques(fusion, local)) { acces.remplacer(fusion); change = true; }
    if (distant && identiques(fusion, distant.donnees)) break;
    const envoi = await demander('api/carnet', { method: 'PUT', body: JSON.stringify({ base: distant?.revision ?? null, donnees: fusion }) });
    if (envoi.status !== 409) break; // 409 : un autre appareil a écrit entre-temps, on refusionne
  }

  // Images : chaque appareil envoie celles que le serveur n'a pas (ou a en plus ancien) et prend celles qui lui manquent.
  const voulues = acces.carnet().imagesMaj || {};
  const locales = await acces.imagesLocales();
  for (const [id, maj] of Object.entries(voulues)) {
    const ici = locales[id]; const laBas = imagesServeur[id] || 0;
    if (ici && (ici.maj || 1) >= maj && laBas < maj) {
      await demander(`api/carnet/image?id=${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ ...ici, maj }) });
    } else if ((!ici || (ici.maj || 1) < maj) && laBas >= maj) {
      const r = await demander(`api/carnet/image?id=${encodeURIComponent(id)}`);
      if (r.ok) { await acces.garderImage(id, await r.json()); change = true; }
    }
  }
  ecrireReglage({ ...lireReglage(), dernier: Date.now() });
  return { change, relie: true };
}
