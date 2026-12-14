// Données de l'utilisateur : états de révision, œuvres ajoutées, images personnelles, tags changés à la main, réglages.
// Prototype : localStorage. L'app installée utilisera IndexedDB derrière la même interface.
import { CARTES } from './cards.js';
import { creerPlanificateur, REGLAGES_DEFAUT } from './scheduler.js';

const CLE = 'mayart-proto-v1';
const VERSION = 1;
const JOUR = 86400000;

export function cleDuJour(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Un historique de démonstration, pour que le mur montre des œuvres « du jour » et d'autres déjà planifiées.
function donneesDeDemo(maintenant) {
  const p = creerPlanificateur();
  const passe = { leyster: ['facile', 2], chardin: ['facile', 5], poussin: ['su', 1], menines: ['su', 2], vangogh: ['su', 4], atelier: ['facile', 7] };
  const etats = {};
  for (const c of CARTES) {
    if (passe[c.id]) {
      const [note, ilYa] = passe[c.id];
      const quand = new Date(maintenant.getTime() - ilYa * JOUR);
      etats[c.id] = p.noter(p.etatNeuf(quand), note, quand).etat;
    } else {
      etats[c.id] = p.etatNeuf(maintenant);
    }
  }
  return {
    version: VERSION, etats, ajoutees: [], supprimees: [], images: {}, tags: {}, journal: [],
    jour: { date: cleDuJour(maintenant), nouvelles: 0, revisions: 0 },
    reglages: { retention: REGLAGES_DEFAUT.retention, nouvellesParJour: REGLAGES_DEFAUT.nouvellesParJour, examen: '' },
    seancesFaites: 0,
  };
}

export function charger(maintenant = new Date()) {
  let d = null;
  try {
    const brut = localStorage.getItem(CLE);
    if (brut) d = JSON.parse(brut);
  } catch { d = null; }
  if (!d || d.version !== VERSION) d = donneesDeDemo(maintenant);
  d.tags = d.tags || {}; // données enregistrées avant l'arrivée des tags
  d.supprimees = d.supprimees || []; // œuvres de départ que l'utilisatrice a retirées du mur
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
  const d = donneesDeDemo(maintenant);
  enregistrer(d);
  return d;
}
