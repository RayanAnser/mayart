import test from 'node:test';
import assert from 'node:assert/strict';
import { composerQuiz, TYPES } from '../src/quiz.js';

// Générateur pseudo-aléatoire reproductible, pour des tests stables.
function alea(graine) { let s = graine; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

const CARTES = [
  { id: 'a', artiste: 'Jan van Eyck', titre: 'L\'Homme au turban rouge', date: '1433', lieu: 'Londres, National Gallery' },
  { id: 'b', artiste: 'Albrecht Dürer', titre: 'Autoportrait à la fourrure', date: '1500', lieu: 'Munich, Alte Pinakothek' },
  { id: 'c', artiste: 'Rembrandt', titre: 'Autoportrait aux deux cercles', date: 'vers 1665-1669', lieu: 'Londres, Kenwood House' },
  { id: 'd', artiste: 'Rembrandt', titre: 'Autoportrait à l\'âge de 34 ans', date: '1640', lieu: 'Londres, National Gallery' },
  { id: 'e', artiste: 'Gustave Courbet', titre: 'Le Désespéré', date: '1843-1845', lieu: 'Collection particulière' },
  { id: 'f', artiste: 'Judith Leyster', titre: 'Autoportrait', date: 'vers 1630', lieu: 'Washington, National Gallery of Art' },
];

test('chaque question propose 4 réponses distinctes, dont la bonne', () => {
  const quiz = composerQuiz(CARTES, 6, alea(1));
  assert.equal(quiz.length, 6);
  for (const q of quiz) {
    const c = CARTES.find((x) => x.id === q.id);
    assert.ok(TYPES[q.type], `type connu : ${q.type}`);
    assert.equal(q.choix.length, 4);
    assert.equal(new Set(q.choix).size, 4);
    assert.equal(q.bonne, c[TYPES[q.type].champ]);
    assert.ok(q.choix.includes(q.bonne));
  }
});

test('les mauvaises réponses viennent d\'autres vraies fiches, jamais inventées', () => {
  for (const q of composerQuiz(CARTES, 6, alea(7))) {
    const valeurs = new Set(CARTES.map((c) => c[TYPES[q.type].champ]));
    for (const choix of q.choix) assert.ok(valeurs.has(choix));
  }
});

test('une œuvre n\'apparaît qu\'une fois, et le nombre demandé est respecté', () => {
  const quiz = composerQuiz(CARTES, 4, alea(3));
  assert.equal(quiz.length, 4);
  assert.equal(new Set(quiz.map((q) => q.id)).size, 4);
  assert.equal(composerQuiz(CARTES, 50, alea(3)).length, CARTES.length);
});

test('un type de question sans assez de réponses différentes est écarté', () => {
  const memes = CARTES.map((c) => ({ ...c, lieu: 'Paris, musée du Louvre' }));
  for (let g = 1; g < 20; g++) for (const q of composerQuiz(memes, 6, alea(g))) assert.notEqual(q.type, 'lieu');
});

test('les valeurs « À renseigner » ne servent ni de question ni de réponse', () => {
  const trous = CARTES.map((c, i) => (i < 2 ? { ...c, date: 'À renseigner' } : c));
  for (let g = 1; g < 20; g++) {
    for (const q of composerQuiz(trous, 6, alea(g))) {
      assert.ok(!q.choix.includes('À renseigner'));
      if (q.type === 'date') assert.ok(!['a', 'b'].includes(q.id));
    }
  }
});

test('avec trop peu d\'œuvres, pas de quiz', () => {
  assert.deepEqual(composerQuiz(CARTES.slice(0, 3), 5, alea(1)), []);
});

test('le même tirage donne le même quiz', () => {
  assert.deepEqual(composerQuiz(CARTES, 5, alea(42)), composerQuiz(CARTES, 5, alea(42)));
});

// ---------- Niveau difficile ----------
import { juger, ecart, bornesDeDate, composerQuizLibre } from '../src/quiz.js';

const verdict = (r, a, t) => juger(r, a, t).verdict;

test('une inversion de deux lettres compte pour une seule faute', () => {
  assert.equal(ecart('velasquez', 'velazquez'), 1);
  assert.equal(ecart('rmebrandt', 'rembrandt'), 1);
});

test('artiste : le nom suffit, une faute légère passe, un autre nom ou le prénom seul non', () => {
  assert.equal(verdict('Rembrandt', 'Rembrandt', 'artiste'), 'juste');
  assert.equal(verdict('rembrant', 'Rembrandt', 'artiste'), 'presque');
  assert.equal(verdict('Eyck', 'Jan van Eyck', 'artiste'), 'juste');
  assert.equal(verdict('Vigée Lebrun', 'Élisabeth Vigée Le Brun', 'artiste'), 'juste');
  assert.equal(verdict('Caravage', 'Le Caravage', 'artiste'), 'juste');
  assert.equal(verdict('Jan', 'Jan van Eyck', 'artiste'), 'faux');
  assert.equal(verdict('Delacroix', 'Gustave Courbet', 'artiste'), 'faux');
  assert.equal(verdict('Titien', 'Le Tintoret', 'artiste'), 'faux');
  assert.equal(verdict('', 'Rembrandt', 'artiste'), 'faux');
});

test('titre : les mots essentiels, sans articles ; un mot faux ou un autre nombre est refusé', () => {
  assert.equal(verdict('homme au turban rouge', 'L’Homme au turban rouge', 'titre'), 'juste');
  assert.equal(verdict('l homme au turbn rouge', 'L’Homme au turban rouge', 'titre'), 'presque');
  assert.equal(verdict('homme au chapeau rouge', 'L’Homme au turban rouge', 'titre'), 'faux');
  assert.equal(verdict('autoportrait 63 ans', 'Autoportrait à l’âge de 63 ans', 'titre'), 'juste');
  assert.equal(verdict('autoportrait 34 ans', 'Autoportrait à l’âge de 63 ans', 'titre'), 'faux');
});

test('date : l\'année exacte, ou une année dans la fourchette donnée par la fiche', () => {
  assert.deepEqual(bornesDeDate('années 1580'), [1580, 1589]);
  assert.deepEqual(bornesDeDate('vers 1665-1669'), [1665, 1669]);
  assert.equal(bornesDeDate('À renseigner'), null);
  assert.equal(verdict('1433', '1433', 'date'), 'juste');
  assert.equal(verdict('1434', '1433', 'date'), 'faux');
  assert.equal(verdict('vers 1667', 'vers 1665-1669', 'date'), 'juste');
  assert.equal(verdict('1590', 'années 1580', 'date'), 'faux');
});

test('lieu : le musée est demandé ; la ville seule ne suffit pas et le dit', () => {
  assert.equal(verdict('National Gallery', 'Londres, National Gallery', 'lieu'), 'juste');
  assert.equal(verdict('national galery', 'Londres, National Gallery', 'lieu'), 'presque');
  assert.equal(verdict('Louvre', 'Paris, musée du Louvre', 'lieu'), 'juste');
  assert.deepEqual(juger('Londres', 'Londres, National Gallery', 'lieu'), { verdict: 'faux', raison: 'ville' });
  assert.equal(verdict('Prado', 'Paris, musée du Louvre', 'lieu'), 'faux');
});

test('quiz difficile : seulement des questions qu\'on sait juger', () => {
  const cartes = [
    { id: 'a', artiste: 'Rembrandt', titre: 'Autoportrait', date: 'À renseigner', lieu: 'Collection particulière' },
    { id: 'b', artiste: 'À renseigner', titre: 'Sans titre', date: '1967', lieu: 'Londres, Tate' },
  ];
  for (let k = 0; k < 20; k++) {
    for (const q of composerQuizLibre(cartes, 2)) {
      if (q.id === 'a') assert.ok(['artiste', 'titre'].includes(q.type));
      if (q.id === 'b') assert.ok(['titre', 'date', 'lieu'].includes(q.type));
      assert.equal(q.libre, true);
    }
  }
});

test('une réponse plus complète que la fiche est acceptée, sauf si elle mélange avec une autre œuvre', () => {
  const autres = ['Albrecht Dürer', 'Jan van Eyck'];
  assert.deepEqual(juger('Rembrandt van Rijn', 'Rembrandt', 'artiste', autres), { verdict: 'juste', raison: 'plus' });
  assert.deepEqual(juger('Rembrant van Rijn', 'Rembrandt', 'artiste', autres), { verdict: 'presque', raison: 'plus' });
  assert.equal(juger('Rembrandt Durer', 'Rembrandt', 'artiste', autres).verdict, 'faux');
  assert.deepEqual(juger('National Gallery of London', 'Londres, National Gallery', 'lieu', ['Paris, musée du Louvre']), { verdict: 'juste', raison: 'plus' });
  assert.equal(juger('Louvre National Gallery', 'Londres, National Gallery', 'lieu', ['Paris, musée du Louvre']).verdict, 'faux');
  assert.equal(juger('Picasso', 'Rembrandt', 'artiste', autres).verdict, 'faux');
  assert.equal(juger('Jan', 'Jan van Eyck', 'artiste').verdict, 'faux');
});

test('titre : des mots en plus ne passent que si tout le titre de la fiche y est', () => {
  assert.deepEqual(juger('L’Homme au turban rouge, autoportrait', 'L’Homme au turban rouge', 'titre'), { verdict: 'juste', raison: 'plus' });
  assert.equal(verdict('homme au chapeau rouge', 'L’Homme au turban rouge', 'titre'), 'faux');
});

test('lieu : la ville et le musée de la fiche, tapés ensemble, ne comptent pas comme mots en plus', () => {
  assert.deepEqual(juger('Paris, musée d’Orsay', 'Paris, musée d’Orsay', 'lieu'), { verdict: 'juste' });
  assert.deepEqual(juger('Washington, National Gallery', 'Washington, National Gallery of Art', 'lieu'), { verdict: 'juste' });
});
