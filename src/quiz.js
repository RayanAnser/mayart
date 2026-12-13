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
