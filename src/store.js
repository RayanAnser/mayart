// Données de l'utilisateur : états de révision, œuvres ajoutées, images personnelles, tags changés à la main, réglages.
// Prototype : localStorage. L'app installée utilisera IndexedDB derrière la même interface.
import { categorieProposee } from './cards.js';
import { REGLAGES_DEFAUT } from './scheduler.js';

const CLE = 'mayart-proto-v1';
const VERSION = 1;

export function cleDuJour(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Un carnet neuf : aucune révision inventée, chaque œuvre de départ attend sa première note.
function carnetNeuf(maintenant) {
  return {
    version: VERSION, etats: {}, ajoutees: [], supprimees: [], images: {}, tags: {}, journal: [],
    jour: { date: cleDuJour(maintenant), nouvelles: 0, revisions: 0 },
    reglages: { retention: REGLAGES_DEFAUT.retention, nouvellesParJour: REGLAGES_DEFAUT.nouvellesParJour, examen: '' },
    seancesFaites: 0,
  };
}

// Met à niveau un carnet enregistré par une version plus ancienne de l'app. Ne retire jamais rien de ce que la personne a fait.
export function mettreANiveau(d, classer = () => '') {
  d.tags = d.tags || {};
  d.supprimees = d.supprimees || [];
  d.commentaires = d.commentaires || {}; // un commentaire libre par œuvre
  d.modifiees = d.modifiees || {}; // corrections apportées aux fiches de départ
  d.effacees = d.effacees || {}; // œuvres ajoutées puis supprimées, avec la date, pour la synchronisation
  d.maj = d.maj || {}; // date de dernière modification de chaque élément
  d.imagesMaj = d.imagesMaj || {};
  d.journal = d.journal || [];
  d.ajoutees.forEach((c, i) => { if (!c.cree) c.cree = i + 1; });
  if (!d.niveau) {
    // Les premières versions posaient un faux historique de démonstration : une œuvre « déjà vue » sans aucune note
    // au journal n'a jamais été révisée par la personne, elle redevient neuve.
    const notees = new Set(d.journal.map((n) => n.id));
    for (const id of Object.keys(d.etats)) if (!notees.has(id) && d.etats[id].state !== 0) delete d.etats[id];
    // Les œuvres ajoutées étaient rangées d'office en « Autoportrait » ou « Figurations » : elles sont reclassées.
    for (const c of d.ajoutees) { c.question = classer(c); c.maj = c.maj || 1; }
    d.niveau = 2;
  }
  return d;
}

export function charger(maintenant = new Date()) {
  let d = null;
  try {
    const brut = localStorage.getItem(CLE);
    if (brut) d = JSON.parse(brut);
  } catch { d = null; }
  if (!d || d.version !== VERSION) d = { ...carnetNeuf(maintenant), niveau: 2 };
  mettreANiveau(d, categorieProposee);
  if (d.jour.date !== cleDuJour(maintenant)) d.jour = { date: cleDuJour(maintenant), nouvelles: 0, revisions: 0 };
  return d;
}

// Quand les images ont leur propre rangement (IndexedDB), elles ne sont plus recopiées ici à chaque note.
let imagesAPart = false;
export function rangerLesImagesAPart(oui) { imagesAPart = oui; }

export function enregistrer(d) {
  try { localStorage.setItem(CLE, JSON.stringify(imagesAPart ? { ...d, images: {} } : d)); return true; } catch { return false; }
}

export function reinitialiser(maintenant = new Date()) {
  const d = mettreANiveau({ ...carnetNeuf(maintenant), niveau: 2 });
  enregistrer(d);
  return d;
}
