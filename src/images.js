// Images ajoutées par la personne (sa photo, ou une image trouvée sur le web) : rangées dans IndexedDB,
// parce que localStorage plafonne vers 5 Mo, soit une trentaine d'images. Chaque image est gardée
// sous l'identifiant de sa carte, au format { src, ratio }.
const BASE = 'mayart-images';
const MAGASIN = 'images';

function ouvrir() {
  return new Promise((resoudre, rejeter) => {
    const demande = indexedDB.open(BASE, 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore(MAGASIN);
    demande.onsuccess = () => resoudre(demande.result);
    demande.onerror = () => rejeter(demande.error);
    demande.onblocked = () => rejeter(new Error('base occupée'));
  });
}

// Une transaction par opération : elle n'est tenue pour faite qu'une fois validée par le navigateur.
async function operation(mode, action) {
  const base = await ouvrir();
  try {
    return await new Promise((resoudre, rejeter) => {
      const transaction = base.transaction(MAGASIN, mode);
      const resultat = action(transaction.objectStore(MAGASIN));
      transaction.oncomplete = () => resoudre(resultat);
      transaction.onerror = transaction.onabort = () => rejeter(transaction.error || new Error('écriture refusée'));
    });
  } finally { base.close(); }
}

export function lireImages() {
  return operation('readonly', (magasin) => {
    const images = {};
    magasin.openCursor().onsuccess = (ev) => {
      const curseur = ev.target.result;
      if (curseur) { images[curseur.key] = curseur.value; curseur.continue(); }
    };
    return images;
  });
}
export const garderImage = (id, image) => operation('readwrite', (magasin) => { magasin.put(image, id); });
export const oublierImage = (id) => operation('readwrite', (magasin) => { magasin.delete(id); });
export const viderImages = () => operation('readwrite', (magasin) => { magasin.clear(); });
