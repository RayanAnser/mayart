import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconnaitre } from '../serveur/reconnaitre.mjs';

const IMAGE = 'data:image/jpeg;base64,AAAA';
const client = (reponse, vu = {}) => ({ beta: { messages: { create: async (params) => { Object.assign(vu, params); return reponse; } } } });
const texte = (objet) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(objet) }] });

test('une œuvre reconnue avec assurance est renvoyée telle quelle', async () => {
  const vu = {};
  const r = await reconnaitre(IMAGE, client(texte({ trouve: true, artiste: 'Rembrandt', titre: 'La Ronde de nuit', date: '1642', certitude: 'haute' }), vu));
  assert.equal(r.trouve, true);
  assert.equal(r.titre, 'La Ronde de nuit');
  assert.equal(vu.messages[0].content[0].source.media_type, 'image/jpeg');
  assert.equal(vu.output_config.format.type, 'json_schema');
});

test('une reconnaissance hésitante, incomplète ou refusée ne propose rien', async () => {
  assert.equal((await reconnaitre(IMAGE, client(texte({ trouve: true, artiste: 'Rembrandt', titre: 'La Ronde de nuit', date: '1642', certitude: 'faible' })))).trouve, false);
  assert.equal((await reconnaitre(IMAGE, client(texte({ trouve: true, artiste: '', titre: 'X', date: '', certitude: 'haute' })))).trouve, false);
  assert.equal((await reconnaitre(IMAGE, client({ stop_reason: 'refusal', content: [] }))).trouve, false);
});

test('ce qui n\'est pas une image est refusé avant tout appel', async () => {
  await assert.rejects(reconnaitre('data:text/html;base64,AAAA', client(texte({}))), (e) => e.statut === 400);
  await assert.rejects(reconnaitre('pas une image', client(texte({}))), (e) => e.statut === 400);
});
