import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRangement } from '../serveur/carnets.mjs';

const neuf = async () => creerRangement(await mkdtemp(join(tmpdir(), 'mayart-')));
const PHRASE = 'olive farcie au piment';

test('un carnet inconnu n\'existe pas, puis se crée et se relit', async () => {
  const r = await neuf();
  assert.equal(await r.lire(PHRASE), null);
  assert.deepEqual(await r.ecrireCarnet(PHRASE, null, { etats: { eyck: 1 } }), { revision: 1 });
  assert.deepEqual(await r.lire(PHRASE), { revision: 1, donnees: { etats: { eyck: 1 } }, images: {} });
  assert.equal(await r.lire('une autre phrase'), null);
});

test('une écriture partie d\'une copie périmée est refusée, sans rien écraser', async () => {
  const r = await neuf();
  await r.ecrireCarnet(PHRASE, null, { v: 1 });
  await r.ecrireCarnet(PHRASE, 1, { v: 2 });
  assert.deepEqual(await r.ecrireCarnet(PHRASE, 1, { v: 'périmé' }), { conflit: true, revision: 2 });
  assert.deepEqual((await r.lire(PHRASE)).donnees, { v: 2 });
});

test('deux écritures simultanées : une seule passe', async () => {
  const r = await neuf();
  await r.ecrireCarnet(PHRASE, null, { v: 1 });
  const [a, b] = await Promise.all([r.ecrireCarnet(PHRASE, 1, { v: 'a' }), r.ecrireCarnet(PHRASE, 1, { v: 'b' })]);
  assert.equal([a, b].filter((x) => x.conflit).length, 1);
});

test('les images se rangent par œuvre et leur date figure dans le carnet lu', async () => {
  const r = await neuf();
  const image = { src: 'data:image/jpeg;base64,AAAA', ratio: 0.8, maj: 42 };
  await assert.rejects(r.ecrireImage(PHRASE, 'perso-1', image), { statut: 404 });
  await r.ecrireCarnet(PHRASE, null, {});
  await r.ecrireImage(PHRASE, 'perso-1', image);
  assert.deepEqual(await r.lireImage(PHRASE, 'perso-1'), image);
  assert.deepEqual((await r.lire(PHRASE)).images, { 'perso-1': 42 });
  assert.equal(await r.lireImage(PHRASE, '../../etc/passwd'), null);
});

test('phrase trop courte et image qui n\'en est pas une sont refusées', async () => {
  const r = await neuf();
  await assert.rejects(r.lire('court'), { statut: 400 });
  await r.ecrireCarnet(PHRASE, null, {});
  assert.throws(() => r.ecrireImage(PHRASE, 'x', { src: 'https://exemple.org/a.jpg' }), { statut: 400 });
});
