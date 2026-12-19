import test from 'node:test';
import assert from 'node:assert/strict';
import { siecle, tagsAuto, tagsEffectifs, ajouterTag, retirerTag } from '../src/tags.js';
import { CARTES } from '../src/cards.js';

const eyck = CARTES.find((c) => c.id === 'eyck');
const parmesan = CARTES.find((c) => c.id === 'parmesan');
const atelier = CARTES.find((c) => c.id === 'atelier');

test('le siècle suit la règle stricte : 1500 est encore au XVe', () => {
  assert.equal(siecle('1433'), 'XVe siècle');
  assert.equal(siecle('1500'), 'XVe siècle');
  assert.equal(siecle('vers 1523-1524'), 'XVIe siècle');
  assert.equal(siecle('1967'), 'XXe siècle');
  assert.equal(siecle('À renseigner'), null);
});

test('les tags automatiques viennent de la fiche', () => {
  assert.deepEqual(tagsAuto(eyck), ['Jan van Eyck', 'XVe siècle', 'huile', 'panneau', 'petit format', 'Londres']);
  assert.ok(tagsAuto(parmesan).includes('tondo'));
  assert.ok(tagsAuto(atelier).includes('grand format'));
  assert.ok(tagsAuto(atelier).includes('toile'));
});

test('une fiche presque vide ne produit aucun tag inventé', () => {
  assert.deepEqual(tagsAuto({ artiste: '', date: 'À renseigner', technique: 'À renseigner', lieu: 'Collection particulière' }), []);
});

test('ajouter un tag à la main, sans doublon ni différence de casse', () => {
  let perso = ajouterTag({}, '  miroir  ', eyck);
  perso = ajouterTag(perso, 'Miroir', eyck);
  perso = ajouterTag(perso, 'huile', eyck);
  assert.deepEqual(perso.ajoutes, ['miroir']);
  assert.ok(tagsEffectifs(eyck, perso).includes('miroir'));
});

test('retirer un tag automatique le masque, le rajouter le rétablit', () => {
  let perso = retirerTag({}, 'petit format', eyck);
  assert.ok(!tagsEffectifs(eyck, perso).includes('petit format'));
  perso = ajouterTag(perso, 'petit format', eyck);
  assert.ok(tagsEffectifs(eyck, perso).includes('petit format'));
  assert.deepEqual(perso.ajoutes, []);
});

test('retirer un tag ajouté à la main le supprime vraiment', () => {
  let perso = ajouterTag({}, 'regard', eyck);
  perso = retirerTag(perso, 'regard', eyck);
  assert.deepEqual(perso, { ajoutes: [], retires: [] });
});

test('le support d\'une œuvre vient de sa technique, sculptures comprises', async () => {
  const { supportDe } = await import('../src/tags.js');
  assert.equal(supportDe({ technique: 'Huile sur toile' }), 'toile');
  assert.equal(supportDe({ technique: 'Pierre noire sur papier' }), 'papier');
  assert.equal(supportDe({ technique: 'Bronze' }), 'bronze');
  assert.equal(supportDe({ technique: 'À renseigner' }), null);
});

test('les tags proposés viennent de l\'œuvre et de ses voisines, jamais des artistes ou des villes des autres', async () => {
  const { tagsSuggeres } = await import('../src/tags.js');
  const durer = CARTES.find((c) => c.id === 'durer');
  const autres = [
    { carte: eyck, ajoutes: ['regard direct'] }, // même siècle, même catégorie
    { carte: atelier, ajoutes: ['allégorie réelle'] }, // même catégorie seulement
    { carte: { id: 'x', artiste: 'Louise Bourgeois', date: '1999', question: 'contemporain' }, ajoutes: ['araignée'] },
    { carte: durer, ajoutes: ['déjà à moi'] },
  ];
  const proposes = tagsSuggeres({ ...durer, suggestions: ['peinture', 'Renaissance allemande', 'huile'] }, tagsAuto(durer), autres);
  assert.deepEqual(proposes, ['peinture', 'Renaissance allemande', 'autoportrait', 'regard direct', 'allégorie réelle', 'araignée']);
  assert.ok(!proposes.includes('Jan van Eyck') && !proposes.includes('Londres'));
});
