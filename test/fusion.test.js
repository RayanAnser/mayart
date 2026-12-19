import test from 'node:test';
import assert from 'node:assert/strict';
import { fusionner, identiques } from '../src/fusion.js';

const etat = (last_review, reps = 1, due = 1000) => ({ due, reps, last_review, state: last_review ? 2 : 0 });
const base = (plus = {}) => ({ version: 1, etats: {}, ajoutees: [], supprimees: [], effacees: {}, tags: {}, commentaires: {}, modifiees: {}, imagesMaj: {}, journal: [], jour: { date: '2026-12-19', nouvelles: 0, revisions: 0 }, reglages: { retention: 0.9 }, maj: {}, seancesFaites: 0, ...plus });
const deuxSens = (a, b) => { const r = fusionner(a, b); assert.deepEqual(fusionner(b, a), r); return r; };

test('la révision la plus récente d\'une œuvre l\'emporte, dans les deux sens', () => {
  const telephone = base({ etats: { eyck: etat(2000, 3), durer: etat(null, 0, 50) }, journal: [{ id: 'eyck', date: 2000, note: 'su' }] });
  const ordinateur = base({ etats: { eyck: etat(1500, 2), durer: etat(1800, 1) }, journal: [{ id: 'eyck', date: 1500, note: 'revoir' }, { id: 'durer', date: 1800, note: 'su' }] });
  const r = deuxSens(telephone, ordinateur);
  assert.equal(r.etats.eyck.last_review, 2000);
  assert.equal(r.etats.durer.last_review, 1800);
  assert.deepEqual(r.journal.map((n) => n.date), [1500, 1800, 2000]);
});

test('le journal ne double pas une note déjà connue des deux côtés', () => {
  const note = { id: 'eyck', date: 2000, note: 'su' };
  assert.equal(deuxSens(base({ journal: [note] }), base({ journal: [note] })).journal.length, 1);
});

test('les œuvres ajoutées sur chaque appareil se retrouvent toutes, la fiche la plus récente gagne', () => {
  const a = base({ ajoutees: [{ id: 'perso-1', titre: 'Ancien titre', maj: 10, cree: 10 }, { id: 'perso-2', titre: 'B', maj: 20, cree: 20 }] });
  const b = base({ ajoutees: [{ id: 'perso-1', titre: 'Titre corrigé', maj: 30, cree: 10 }, { id: 'perso-3', titre: 'C', maj: 15, cree: 15 }] });
  const r = deuxSens(a, b);
  assert.deepEqual(r.ajoutees.map((c) => c.id), ['perso-1', 'perso-3', 'perso-2']);
  assert.equal(r.ajoutees[0].titre, 'Titre corrigé');
});

test('une œuvre supprimée sur un appareil ne revient pas de l\'autre, avec ses notes, tags et commentaires', () => {
  const a = base({ ajoutees: [], effacees: { 'perso-1': 50 }, supprimees: ['durer'] });
  const b = base({ ajoutees: [{ id: 'perso-1', titre: 'A', maj: 10 }], etats: { 'perso-1': etat(40), durer: etat(40) }, tags: { 'perso-1': { ajoutes: ['x'] } }, commentaires: { durer: 'note' }, maj: { 'tags:perso-1': 5, 'commentaires:durer': 5 } });
  const r = deuxSens(a, b);
  assert.deepEqual(r.ajoutees, []);
  assert.deepEqual(r.etats, {});
  assert.deepEqual(r.tags, {});
  assert.deepEqual(r.commentaires, {});
  assert.deepEqual(r.supprimees, ['durer']);
});

test('une œuvre rajoutée après sa suppression reste', () => {
  const a = base({ effacees: { 'wd-Q1': 50 } });
  const b = base({ ajoutees: [{ id: 'wd-Q1', titre: 'A', maj: 60 }] });
  const r = deuxSens(a, b);
  assert.equal(r.ajoutees.length, 1);
  assert.deepEqual(r.effacees, {});
});

test('tags, commentaires et corrections : la modification la plus récente gagne, y compris un effacement', () => {
  const a = base({ tags: { eyck: { ajoutes: ['miroir'] } }, commentaires: { eyck: 'vieux' }, maj: { 'tags:eyck': 10, 'commentaires:eyck': 10, 'commentaires:durer': 30 } });
  const b = base({ tags: { eyck: { ajoutes: ['turban'] } }, commentaires: { eyck: 'neuf', durer: 'à effacer' }, modifiees: { eyck: { date: '1433' } }, maj: { 'tags:eyck': 5, 'commentaires:eyck': 20, 'commentaires:durer': 20, 'modifiees:eyck': 7 } });
  const r = deuxSens(a, b);
  assert.deepEqual(r.tags.eyck, { ajoutes: ['miroir'] });
  assert.equal(r.commentaires.eyck, 'neuf');
  assert.equal('durer' in r.commentaires, false);
  assert.deepEqual(r.modifiees.eyck, { date: '1433' });
  assert.equal(r.maj['commentaires:durer'], 30);
});

test('le compteur du jour garde le plus avancé, la date d\'image la plus récente', () => {
  const a = base({ jour: { date: '2026-12-19', nouvelles: 3, revisions: 1 }, imagesMaj: { x: 5 } });
  const b = base({ jour: { date: '2026-12-19', nouvelles: 1, revisions: 4 }, imagesMaj: { x: 9, y: 2 } });
  const r = deuxSens(a, b);
  assert.deepEqual(r.jour, { date: '2026-12-19', nouvelles: 3, revisions: 4 });
  assert.deepEqual(r.imagesMaj, { x: 9, y: 2 });
  assert.equal(deuxSens(a, base({ jour: { date: '2026-12-20', nouvelles: 0, revisions: 0 } })).jour.date, '2026-12-20');
});

test('fusionner deux fois ne change plus rien', () => {
  const a = base({ etats: { eyck: etat(2000) }, ajoutees: [{ id: 'p', maj: 1 }], maj: { reglages: 3 } });
  const b = base({ etats: { eyck: etat(null, 0) }, tags: { eyck: { ajoutes: ['a'] } } });
  const r = fusionner(a, b);
  assert.ok(identiques(fusionner(r, b), r));
  assert.ok(identiques(fusionner(a, r), r));
});
