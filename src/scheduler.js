// Planificateur de Mayart : une fine couche au-dessus de FSRS (ts-fsrs).
// Aucune dépendance à l'interface ni au stockage, pour pouvoir le réutiliser
// dans une app native. Toutes les fonctions sont pures : elles reçoivent
// l'heure courante et renvoient de nouveaux objets.
import { fsrs, generatorParameters, createEmptyCard, Rating, State } from 'ts-fsrs';

export const NOTES = ['revoir', 'difficile', 'su', 'facile'];
const VERS_FSRS = { revoir: Rating.Again, difficile: Rating.Hard, su: Rating.Good, facile: Rating.Easy };

export const REGLAGES_DEFAUT = {
  retention: 0.9, // part des œuvres qu'on veut encore savoir au moment de la révision
  nouvellesParJour: 15,
  revisionsParJour: 60, // plafond qui étale un retard sur plusieurs jours
};

export function creerPlanificateur(reglages = {}) {
  const r = { ...REGLAGES_DEFAUT, ...reglages };
  const moteur = fsrs(generatorParameters({
    request_retention: r.retention,
    enable_fuzz: false,
    learning_steps: ['10m'],
    relearning_steps: ['10m'],
  }));

  function etatNeuf(maintenant) {
    return serialiser(createEmptyCard(maintenant));
  }

  // Ce que donnerait chaque note, sans rien enregistrer : sert aux libellés des boutons.
  function apercu(etat, maintenant) {
    const options = moteur.repeat(deserialiser(etat), maintenant);
    const sortie = {};
    for (const note of NOTES) {
      const suivante = options[VERS_FSRS[note]].card;
      sortie[note] = { echeance: suivante.due.getTime(), libelle: libelleIntervalle(suivante.due.getTime() - maintenant.getTime()) };
    }
    return sortie;
  }

  function noter(etat, note, maintenant) {
    if (!(note in VERS_FSRS)) throw new Error(`Note inconnue : ${note}`);
    const { card, log } = moteur.repeat(deserialiser(etat), maintenant)[VERS_FSRS[note]];
    return {
      etat: serialiser(card),
      journal: { note, date: maintenant.getTime(), etatAvant: log.state, intervalleJours: card.scheduled_days },
    };
  }

  // Les cartes à faire aujourd'hui. `fiches` : [{ id, etat }].
  // Les révisions les plus en retard passent d'abord ; au-delà du plafond, le reste attend demain.
  function fileDuJour(fiches, maintenant, dejaFait = { nouvelles: 0, revisions: 0 }) {
    const finDuJour = finDeJournee(maintenant);
    const revisions = [];
    const nouvelles = [];
    const enCours = [];
    for (const f of fiches) {
      if (f.etat.state === State.New) nouvelles.push(f);
      else if (f.etat.state === State.Review) { if (f.etat.due <= finDuJour) revisions.push(f); }
      else if (f.etat.due <= finDuJour) enCours.push(f); // apprentissage : toujours dans la journée
    }
    revisions.sort((a, b) => a.etat.due - b.etat.due);
    const placeRevisions = Math.max(0, r.revisionsParJour - dejaFait.revisions);
    const placeNouvelles = Math.max(0, r.nouvellesParJour - dejaFait.nouvelles);
    const retenues = revisions.slice(0, placeRevisions);
    return {
      cartes: [...enCours, ...retenues, ...nouvelles.slice(0, placeNouvelles)],
      reportees: revisions.length - retenues.length,
      nouvellesEnAttente: Math.max(0, nouvelles.length - placeNouvelles),
    };
  }

  // La prochaine carte à montrer maintenant dans une séance, ou null si la séance est finie.
  // Ordre : les cartes « À revoir » dont le délai est écoulé, puis le reste de la file,
  // puis, s'il ne reste qu'elles, les cartes « À revoir » sans attendre leur délai.
  function prochaine(file, maintenant) {
    const t = maintenant.getTime();
    const parEcheance = (a, b) => a.etat.due - b.etat.due;
    const enCours = file.filter((f) => estEnApprentissage(f.etat)).sort(parEcheance);
    if (enCours.length && enCours[0].etat.due <= t) return enCours[0];
    const autres = file.filter((f) => !estEnApprentissage(f.etat));
    return autres[0] || enCours[0] || null;
  }

  return { etatNeuf, apercu, noter, fileDuJour, prochaine, reglages: r };
}

export function estEnApprentissage(etat) {
  return etat.state === State.Learning || etat.state === State.Relearning;
}
export function estNeuve(etat) { return etat.state === State.New; }
// « Solide » : en révision avec un intervalle d'au moins 21 jours (l'usage d'Anki pour « mature »).
export function estSolide(etat) { return etat.state === State.Review && etat.scheduled_days >= 21; }
export function estVue(etat) { return etat.state !== State.New; }

export function finDeJournee(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function libelleIntervalle(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const heures = Math.round(minutes / 60);
  if (heures < 24) return `${heures} h`;
  const jours = Math.round(heures / 24);
  if (jours < 31) return `${jours} j`;
  const mois = Math.round(jours / 30.4);
  if (mois < 12) return `${mois} mois`;
  const ans = Math.round((jours / 365) * 10) / 10;
  return `${String(ans).replace('.', ',')} an${ans >= 2 ? 's' : ''}`;
}

// Stockage : des nombres et des chaînes seulement, pour JSON et IndexedDB.
function serialiser(c) {
  return {
    due: c.due.getTime(), stability: c.stability, difficulty: c.difficulty,
    elapsed_days: c.elapsed_days, scheduled_days: c.scheduled_days, reps: c.reps,
    lapses: c.lapses, learning_steps: c.learning_steps, state: c.state,
    last_review: c.last_review ? c.last_review.getTime() : null,
  };
}
function deserialiser(e) {
  return { ...e, due: new Date(e.due), last_review: e.last_review ? new Date(e.last_review) : undefined };
}
