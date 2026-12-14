import { normaliser } from './recherche.js';
// Quiz : une œuvre, une question, quatre réponses. Les mauvaises réponses sont prises
// dans les fiches des autres œuvres : rien n'est inventé. Le quiz ne touche pas au planificateur.

export const TYPES = {
  artiste: { champ: 'artiste', question: 'Qui est l\'artiste ?' },
  titre: { champ: 'titre', question: 'Quel est son titre ?' },
  date: { champ: 'date', question: 'De quand date-t-elle ?' },
  lieu: { champ: 'lieu', question: 'Où est-elle conservée ?' },
};
const NOMBRE_DE_CHOIX = 4;
const valide = (v) => Boolean(v) && v !== 'À renseigner';

function melanger(liste, alea) {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(alea() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function composerQuiz(cartes, nombre, alea = Math.random) {
  if (cartes.length < NOMBRE_DE_CHOIX) return [];
  // Pour chaque type, les réponses possibles ; un type n'est gardé que s'il y a de quoi faire 4 choix différents.
  const valeurs = {};
  for (const [type, { champ }] of Object.entries(TYPES)) {
    const distinctes = [...new Set(cartes.map((c) => c[champ]).filter(valide))];
    if (distinctes.length >= NOMBRE_DE_CHOIX) valeurs[type] = distinctes;
  }
  const questions = [];
  for (const c of melanger(cartes, alea)) {
    if (questions.length >= nombre) break;
    const possibles = Object.keys(valeurs).filter((type) => valide(c[TYPES[type].champ]));
    if (!possibles.length) continue;
    const type = possibles[Math.floor(alea() * possibles.length)];
    const bonne = c[TYPES[type].champ];
    const autres = melanger(valeurs[type].filter((v) => v !== bonne), alea).slice(0, NOMBRE_DE_CHOIX - 1);
    questions.push({ id: c.id, type, bonne, choix: melanger([bonne, ...autres], alea) });
  }
  return questions;
}

// ---------- Niveau difficile : la réponse est tapée, puis jugée ----------
// Une faute d'orthographe légère est acceptée (accent oublié, lettre en trop, en moins, changée ou inversée) ;
// une erreur sur le fond ne l'est jamais : autre nom, autre année, autre musée.

const MOTS_VIDES = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'un', 'une', 'et', 'a', 'au', 'aux', 'en', 'sur',
  'the', 'of', 'van', 'von', 'der', 'den', 'di', 'da', 'del', 'dei', 'musee', 'museum', 'museo', 'museu']);

// Distance de Damerau-Levenshtein : une inversion de deux lettres voisines compte pour une seule faute.
export function ecart(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cout);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
// Fautes tolérées selon la longueur du mot : aucune sur un mot court ou un nombre.
function permis(mot) {
  if (/\d/.test(mot)) return 0;
  return mot.length >= 7 ? 2 : mot.length >= 4 ? 1 : 0;
}
const motsUtiles = (texte) => normaliser(texte).split(' ').filter((m) => m && !MOTS_VIDES.has(m));

// Rapproche chaque mot tapé d'un mot attendu (ou de deux mots attendus collés : « lebrun » pour « le brun »).
// Renvoie les indices des mots attendus couverts, si tout est écrit exactement, et les mots tapés en plus.
function rapprocher(tapes, attendus, brut) {
  const candidats = attendus.map((m, i) => ({ mot: m, couvre: [i] }));
  const tous = normaliser(brut).split(' ').filter(Boolean);
  for (let i = 0; i < tous.length - 1; i++) {
    const colle = tous[i] + tous[i + 1];
    const couvre = [tous[i], tous[i + 1]].map((m) => attendus.indexOf(m)).filter((k) => k >= 0);
    if (couvre.length) candidats.push({ mot: colle, couvre });
  }
  const couverts = new Set(); let exact = true; const enPlus = [];
  for (const t of tapes) {
    let meilleur = null;
    for (const c of candidats) {
      const e = ecart(t, c.mot);
      if (e <= permis(c.mot) && (!meilleur || e < meilleur.e)) meilleur = { e, c };
    }
    if (!meilleur) { enPlus.push(t); continue; }
    if (meilleur.e > 0) exact = false;
    meilleur.c.couvre.forEach((k) => couverts.add(k));
  }
  return couverts.size ? { couverts, exact, enPlus } : null;
}

const ANNEE = /\b(\d{3,4})\b/g;
export function bornesDeDate(texte) {
  const annees = [...String(texte ?? '').matchAll(ANNEE)].map((m) => Number(m[1]));
  if (!annees.length) return null;
  if (/ann[ée]es/i.test(texte) && annees.length === 1) return [annees[0], annees[0] + 9];
  return [Math.min(...annees), Math.max(...annees)];
}

// Un mot tapé en plus est accepté (« Rembrandt van Rijn » pour « Rembrandt ») : la réponse est plus complète
// que la fiche. Sauf s'il appartient à la réponse d'une autre œuvre (`autres`) : « Rembrandt Dürer » reste faux.
const contredit = (enPlus, autres, attendus) => {
  const ailleurs = new Set(autres.flatMap(motsUtiles).filter((m) => !attendus.includes(m)));
  return enPlus.some((t) => [...ailleurs].some((m) => ecart(t, m) <= permis(m)));
};

// verdict : « juste » (écrit exactement), « presque » (juste, à une faute d'orthographe près), « faux ».
// raison « plus » : juste, avec des mots que la fiche n'a pas.
export function juger(reponse, attendu, type, autres = []) {
  const tape = String(reponse ?? '').trim();
  if (!tape) return { verdict: 'faux', raison: 'vide' };
  if (type === 'date') {
    const bornes = bornesDeDate(attendu);
    const annees = [...tape.matchAll(ANNEE)].map((m) => Number(m[1]));
    if (!bornes || !annees.length) return { verdict: 'faux', raison: 'annee' };
    return annees.every((a) => a >= bornes[0] && a <= bornes[1]) ? { verdict: 'juste' } : { verdict: 'faux', raison: 'annee' };
  }
  // Pour un lieu « Ville, musée », c'est le musée qui est demandé ; la ville seule ne suffit pas.
  const parties = type === 'lieu' ? String(attendu).split(',').map((p) => p.trim()).filter(Boolean) : [String(attendu)];
  const cible = parties[parties.length - 1];
  const tapes = motsUtiles(tape);
  if (!tapes.length) return { verdict: 'faux', raison: 'vide' };
  const essais = [{ texte: cible, mots: motsUtiles(cible) }];
  if (parties.length > 1) essais.push({ texte: attendu, mots: motsUtiles(parties.join(' ')) });
  for (const { texte, mots } of essais) {
    if (!mots.length) continue;
    const r = rapprocher(tapes, mots, texte);
    if (!r) continue;
    // La ville tapée avec le musée n'est pas un mot en plus : elle est sur la fiche.
    const fiche = motsUtiles(attendu);
    r.enPlus = r.enPlus.filter((t) => !fiche.some((m) => ecart(t, m) <= permis(m)));
    let suffit;
    if (type === 'artiste') {
      // Le prénom seul ne suffit pas ; le nom (ou n'importe quel mot du nom autre que le prénom) oui.
      suffit = mots.length === 1 ? r.couverts.has(0) : [...r.couverts].some((k) => k > 0);
    } else {
      const chiffres = mots.filter((m) => /\d/.test(m));
      suffit = chiffres.every((m) => tapes.includes(m)) && r.couverts.size / mots.length >= 0.6;
      // Avec des mots en plus, la réponse doit contenir toute la fiche : « homme au chapeau rouge » reste faux.
      if (r.enPlus.length) suffit = suffit && motsUtiles(cible).every((m) => r.couverts.has(mots.indexOf(m)));
      if (type === 'lieu' && texte === attendu) suffit = suffit && motsUtiles(cible).some((m) => r.couverts.has(mots.indexOf(m)));
    }
    if (suffit && r.enPlus.length && contredit(r.enPlus, autres, motsUtiles(attendu))) return { verdict: 'faux', raison: 'fond' };
    if (suffit) return r.enPlus.length ? { verdict: r.exact ? 'juste' : 'presque', raison: 'plus' } : { verdict: r.exact ? 'juste' : 'presque' };
  }
  const ville = type === 'lieu' && parties.length > 1 && rapprocher(tapes, motsUtiles(parties[0]), parties[0]);
  if (ville && !ville.enPlus.length) return { verdict: 'faux', raison: 'ville' };
  return { verdict: 'faux', raison: 'fond' };
}

// Questions du niveau difficile : pas de choix à préparer, seulement une réponse connue et jugeable.
export function composerQuizLibre(cartes, nombre, alea = Math.random) {
  const questions = [];
  for (const c of melanger(cartes, alea)) {
    if (questions.length >= nombre) break;
    const possibles = Object.keys(TYPES).filter((type) => valide(c[TYPES[type].champ]) && (type !== 'date' || bornesDeDate(c.date)) && (type !== 'lieu' || !/particuli/i.test(c.lieu)));
    if (!possibles.length) continue;
    const type = possibles[Math.floor(alea() * possibles.length)];
    questions.push({ id: c.id, type, bonne: c[TYPES[type].champ], libre: true });
  }
  return questions;
}
