import test from 'node:test';
import assert from 'node:assert/strict';
import { depuisLouvre, depuisMet, depuisCleveland, depuisChicago, appliquerReleve, identifiantsMusees } from '../src/musees.js';
import { lireFicheMusee } from '../serveur/musees.mjs';

test('Louvre : mètres convertis, cotes « avec accessoire » ignorées, fourchette de dates', () => {
  const r = depuisLouvre({
    dimension: [{ type: 'Hauteur', unit: 'm', value: '0,794' }, { type: 'Hauteur avec accessoire', unit: 'm', value: '1,01' }, { type: 'Largeur', unit: 'm', value: '0,534' }],
    dateCreated: [{ startYear: 1503, endYear: 1519, text: '1e quart du XVIe siècle' }], materialsAndTechniques: 'huile sur bois (peuplier)',
  });
  assert.deepEqual(r, { h: 79.4, l: 53.4, p: null, diam: null, date: '1503-1519', technique: 'Huile sur bois (peuplier)' });
});

test('Met, Cleveland, Chicago : la mesure de l\'œuvre, jamais celle du cadre', () => {
  assert.deepEqual(depuisMet({ measurements: [{ elementName: 'Framed', elementMeasurements: { Height: 133.35, Width: 166.37, Depth: 12.7 } }, { elementName: 'Overall', elementMeasurements: { Height: 98.1, Width: 129.9 } }], objectDate: '1867', medium: 'Oil on canvas' }),
    { h: 98.1, l: 129.9, p: null, diam: null, date: '1867', technique: 'Oil on canvas', langue: 'en' });
  assert.deepEqual(depuisCleveland({ data: { dimensions: { framed: { height: 0.93, width: 0.822, depth: 0.095 }, unframed: { height: 0.658, width: 0.545 } }, creation_date: 'c. 1890', technique: 'oil on fabric' } }),
    { h: 65.8, l: 54.5, p: null, diam: null, date: 'c. 1890', technique: 'Oil on fabric', langue: 'en' });
  assert.deepEqual(depuisChicago({ data: { dimensions_detail: [{ height: 30.5, width: 20, depth: 15, clarification: '' }], date_display: '1912', medium_display: 'Bronze' } }),
    { h: 30.5, l: 20, p: 15, diam: null, date: '1912', technique: 'Bronze', langue: 'en' });
});

test('le relevé du musée l\'emporte sur Wikidata et la fiche garde la trace de l\'écart', () => {
  const musee = { nom: 'Musée du Louvre', url: 'https://collections.louvre.fr/ark:/53355/cl010062370' };
  const fiche = { h: 77, l: 53, date: '1503', technique: 'Huile sur peuplier', doutes: { dimensions: 'x', date: 'y' } };
  const a = appliquerReleve(fiche, { h: 79.4, l: 53.4, date: '1503-1519', technique: 'Huile sur bois (peuplier)' }, musee);
  assert.equal(a.h, 79.4); assert.equal(a.date, '1503-1519'); assert.equal(a.technique, 'Huile sur bois (peuplier)');
  assert.deepEqual(a.source, { nom: 'Musée du Louvre', url: musee.url, verifiee: true });
  assert.match(a.doutes.musee, /Wikidata donnait h\. 77 cm\. Wikidata donnait la date 1503\./);
  assert.equal(a.doutes.dimensions, undefined);
});

test('un musée anglophone : dimensions reprises, date et technique en anglais seulement signalées', () => {
  const a = appliquerReleve({ h: 98, l: 130, date: '1867', technique: 'Huile sur toile', doutes: {} }, { h: 98.1, l: 129.9, date: '1867', technique: 'Oil on canvas', langue: 'en' }, { nom: 'The Met', url: 'u' });
  assert.equal(a.h, 98.1); assert.equal(a.date, undefined); assert.equal(a.technique, undefined);
  assert.equal(a.doutes.musee, undefined, 'à moins de 1 % près, la mesure est la même');
  assert.match(a.doutes.technique, /Oil on canvas/);
});

test('les identifiants de musée d\'une entité Wikidata', () => {
  const v = (x) => ({ mainsnak: { snaktype: 'value', datavalue: { value: x } } });
  assert.deepEqual(identifiantsMusees({ claims: { P9394: [v('010062370')], P347: [v('000PE025604')], P18: [v('x.jpg')] } }), [{ propriete: 'P9394', id: '010062370' }, { propriete: 'P347', id: '000PE025604' }]);
});

test('le serveur n\'appelle que les musées connus, avec un identifiant propre', async () => {
  let appele = null;
  const appel = async (adresse) => { appele = adresse; return { ok: true, json: async () => ({ objectDate: '1867', measurements: [] , medium: 'Oil' }) }; };
  assert.equal((await lireFicheMusee('exemple', '1', appel)).statut, 400);
  assert.equal((await lireFicheMusee('met', '../x', appel)).statut, 400);
  const r = await lireFicheMusee('met', '437133', appel);
  assert.equal(r.statut, 200); assert.equal(appele, 'https://collectionapi.metmuseum.org/public/collection/v1/objects/437133');
});
