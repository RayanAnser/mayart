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
