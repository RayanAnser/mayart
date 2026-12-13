import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliser, distance, chercher } from '../src/recherche.js';

const CATALOGUE = [
  { id: 'r34', artiste: 'Rembrandt', titre: 'Autoportrait à l\'âge de 34 ans', date: '1640', lieu: 'Londres, National Gallery' },
  { id: 'r63', artiste: 'Rembrandt', titre: 'Autoportrait à l\'âge de 63 ans', date: '1669', lieu: 'Londres, National Gallery' },
  { id: 'durer', artiste: 'Albrecht Dürer', titre: 'Autoportrait aux gants', date: '1498', lieu: 'Madrid, musée du Prado' },
  { id: 'vigee', artiste: 'Élisabeth Vigée Le Brun', titre: 'Madame Vigée Le Brun et sa fille', date: '1789', lieu: 'Paris, musée du Louvre' },
  { id: 'tintoret', artiste: 'Le Tintoret', titre: 'Autoportrait', date: 'vers 1588', lieu: 'Paris, musée du Louvre', alias: 'Tintoretto' },
  { id: 'delacroix', artiste: 'Eugène Delacroix', titre: 'Autoportrait au gilet vert', date: '1837', lieu: 'Paris, musée du Louvre' },
];
const ids = (r) => r.resultats.map((x) => x.id);

test('normaliser retire accents, majuscules et ponctuation', () => {
  assert.equal(normaliser('  Élisabeth Vigée-Le Brun, DÜRER !'), 'elisabeth vigee le brun durer');
});

test('distance compte les fautes de frappe', () => {
  assert.equal(distance('rembrandt', 'rembrandt'), 0);
  assert.equal(distance('rembrant', 'rembrandt'), 1);
  assert.equal(distance('delacrois', 'delacroix'), 1);
  assert.equal(distance('chat', 'chien'), 3);
});

test('une recherche exacte trouve l\'œuvre, sans suggestion', () => {
  const r = chercher('delacroix', CATALOGUE);
  assert.deepEqual(ids(r), ['delacroix']);
  assert.deepEqual(r.suggestions, []);
});

test('les accents et la casse ne comptent pas', () => {
  assert.deepEqual(ids(chercher('DURER', CATALOGUE)), ['durer']);
  assert.deepEqual(ids(chercher('vigee', CATALOGUE)), ['vigee']);
});

test('le début d\'un mot suffit pendant la frappe', () => {
  assert.deepEqual(ids(chercher('remb', CATALOGUE)), ['r34', 'r63']);
});

test('un nom mal écrit donne quand même des résultats, et une suggestion', () => {
  const r = chercher('rembrant', CATALOGUE);
  assert.deepEqual(ids(r), ['r34', 'r63']);
  assert.deepEqual(r.suggestions, ['Rembrandt']);
  assert.deepEqual(chercher('delacrois', CATALOGUE).suggestions, ['Eugène Delacroix']);
});

test('les mots collés ou les autres noms d\'usage sont reconnus', () => {
  assert.deepEqual(ids(chercher('lebrun', CATALOGUE)), ['vigee']);
  assert.deepEqual(ids(chercher('tintoretto', CATALOGUE)), ['tintoret']);
});

test('tous les mots doivent correspondre', () => {
  assert.deepEqual(ids(chercher('rembrandt 63', CATALOGUE)), ['r63']);
  assert.deepEqual(ids(chercher('rembrandt prado', CATALOGUE)), []);
});

test('les mots très courts ne sont pas corrigés au hasard', () => {
  assert.deepEqual(ids(chercher('zz', CATALOGUE)), []);
  assert.deepEqual(ids(chercher('xyzw', CATALOGUE)), []);
});

test('une recherche vide ne renvoie rien', () => {
  const r = chercher('   ', CATALOGUE);
  assert.deepEqual(r.resultats, []);
  assert.deepEqual(r.suggestions, []);
});

test('sans aucun résultat, les noms les plus proches sont proposés', () => {
  const r = chercher('rambrendt 1999', CATALOGUE);
  assert.deepEqual(r.resultats, []);
  assert.deepEqual(r.suggestions, ['Rembrandt']);
});
