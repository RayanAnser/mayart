import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choisirFiche, recherchesPour } from '../src/photo.js';

const vanGogh = { artiste: 'Vincent van Gogh', titre: 'Portrait de l\'artiste', titreOriginal: 'Self-portrait', date: '1889', lieu: 'Paris, musée d\'Orsay' };
const mere = { id: 'a', artiste: 'Vincent van Gogh', titre: 'Portrait de la mère de l\'artiste', date: '1888', lieu: 'Norton Simon Museum' };
const autre = { id: 'b', artiste: 'Vincent van Gogh', titre: 'Autoportrait', date: '1889', lieu: 'Washington, National Gallery of Art' };
const orsay = { id: 'c', artiste: 'Vincent van Gogh', titre: 'Portrait de l\'artiste', date: '1889', lieu: 'Musée d\'Orsay' };

test('une autre année ou un autre artiste ne passe jamais', () => {
  assert.equal(choisirFiche(vanGogh, [mere]), null);
  assert.equal(choisirFiche(vanGogh, [{ ...orsay, artiste: 'Paul Gauguin' }]), null);
});

test('à année égale, le bon musée l\'emporte', () => {
  assert.equal(choisirFiche(vanGogh, [mere, autre, orsay]).id, 'c');
  assert.equal(choisirFiche(vanGogh, [mere, autre]).id, 'b');
});

test('les recherches vont du plus précis au plus large, sans parenthèses', () => {
  assert.deepEqual(recherchesPour({ artiste: 'Jan van Eyck', titre: 'Portrait d\'homme (autoportrait présumé)', titreOriginal: 'Portrait of a Man' }),
    ['Jan van Eyck Portrait d\'homme', 'Jan van Eyck Portrait of a Man', 'Portrait d\'homme']);
});
