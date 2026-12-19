import test from 'node:test';
import assert from 'node:assert/strict';
import { depuisLouvre, depuisMet, depuisCleveland, depuisChicago, appliquerReleve, identifiantsMusees, pagesPourImage, hoteAccepte } from '../src/musees.js';
import { lireFicheMusee } from '../serveur/musees.mjs';
import { imageDeLaPage, trouverVignette, pageDeriveeAilleurs, imageDistante } from '../serveur/vignettes.mjs';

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

test('les pages où chercher l\'image d\'une œuvre sous droits : musées, bases d\'œuvres, « décrite à » acceptée', () => {
  const v = (valeur) => [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: valeur } } }];
  const entite = { claims: { P2014: v('56631'), P6002: v('jean-michel-basquiat/slave-auction-1982'), P973: [...v('https://www.sfmoma.org/artwork/97.677'), ...v('http://192.168.0.1/x'), ...v('https://blog.example.com/oeuvre')] } };
  assert.deepEqual(pagesPourImage(entite), ['https://www.moma.org/collection/works/56631', 'https://www.wikiart.org/en/jean-michel-basquiat/slave-auction-1982', 'https://www.sfmoma.org/artwork/97.677']);
});

test('le serveur ne va chercher une image que chez des musées, jamais sur une adresse interne', () => {
  assert.equal(hoteAccepte('https://www.moma.org/collection/works/1'), true);
  assert.equal(hoteAccepte('https://collections.museumsinisrael.gov.il/x'), true);
  assert.equal(hoteAccepte('https://evil.example.com/'), false);
  assert.equal(hoteAccepte('http://127.0.0.1/'), false);
  assert.equal(hoteAccepte('http://museum.internal/'), false);
  assert.equal(hoteAccepte('https://www.moma.org:8443/'), false);
  assert.equal(hoteAccepte('file:///etc/passwd'), false);
});

test('l\'image d\'aperçu d\'une page de musée, sans logo', () => {
  assert.equal(imageDeLaPage('<head><meta property="og:image" content="/media/logo.png"><meta name="twitter:image" content="https://cdn.moma.org/w/56631.jpg?a=1&amp;b=2"></head>', 'https://www.moma.org/collection/works/56631'), 'https://cdn.moma.org/w/56631.jpg?a=1&b=2');
  assert.equal(imageDeLaPage('<meta content=\'img/oeuvre.jpg\' property=\'og:image\'>', 'https://www.sfmoma.org/artwork/1'), 'https://www.sfmoma.org/artwork/img/oeuvre.jpg');
  assert.equal(imageDeLaPage('<title>rien</title>', 'https://www.moma.org/'), null);
});

test('le serveur renvoie l\'image trouvée sur la page du musée, et refuse une image interne', async () => {
  const pages = {
    'https://www.moma.org/collection/works/1': { type: 'text/html', corps: '<meta property="og:image" content="https://cdn.moma.org/1.jpg">' },
    'https://cdn.moma.org/1.jpg': { type: 'image/jpeg', corps: 'x'.repeat(5000) },
    'https://www.moma.org/collection/works/2': { type: 'text/html', corps: '<meta property="og:image" content="http://10.0.0.1/secret.jpg">' },
  };
  const appel = async (adresse) => {
    const p = pages[adresse];
    if (!p) return new Response('non', { status: 404 });
    return new Response(p.corps, { status: 200, headers: { 'content-type': p.type } });
  };
  const v = await trouverVignette(['https://www.moma.org/collection/works/1'], appel);
  assert.equal(v.type, 'image/jpeg'); assert.equal(v.corps.length, 5000);
  assert.equal(await trouverVignette(['https://www.moma.org/collection/works/2'], appel), null);
  assert.equal(await trouverVignette(['https://evil.example.com/'], appel), null);
});

test('une redirection vers l\'accueil ou vers la page de l\'artiste ne compte pas comme la page de l\'œuvre', () => {
  assert.equal(pageDeriveeAilleurs('https://www.navigart.fr/grenoble-collections/#/artwork/1/', 'https://www.navigart.fr/grenoble-collections/'), true);
  assert.equal(pageDeriveeAilleurs('https://www.wikiart.org/en/basquiat/slave-auction-1982', 'https://www.wikiart.org/en/basquiat?artworkRestricted=True'), true);
  assert.equal(pageDeriveeAilleurs('https://www.sfmoma.org/artwork/97.677', 'https://www.sfmoma.org/artwork/97.677/'), false);
  assert.equal(pageDeriveeAilleurs('https://www.moma.org/a/b/c', 'https://www.moma.org/'), true);
});

test('une image copiée depuis le web est relayée, jamais une adresse interne ni autre chose qu\'une image', async () => {
  const appel = async (adresse) => (adresse === 'https://img.example.com/a.jpg' ? new Response('x'.repeat(3000), { headers: { 'content-type': 'image/jpeg' } })
    : adresse === 'https://img.example.com/page' ? new Response('<html>', { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 }));
  assert.equal((await imageDistante('https://img.example.com/a.jpg', appel)).corps.length, 3000);
  assert.equal(await imageDistante('https://img.example.com/page', appel), null);
  assert.equal(await imageDistante('http://169.254.169.254/latest', appel), null);
  assert.equal(await imageDistante('http://localhost/x.jpg', appel), null);
});
