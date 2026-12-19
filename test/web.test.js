import test from 'node:test';
import assert from 'node:assert/strict';
import { dimensionsDepuisInfobox, completerDimensions, ficheDepuisEntite, identifiantsLies, techniqueLisible, chercherSurLeWeb, variantes, FILTRE_OEUVRES, sansDoublons, imagesProposees } from '../src/web.js';

// Entités au format de l'API Wikidata (wbgetentities), réduites aux champs lus.
const valeur = (v, rank = 'normal') => ({ rank, mainsnak: { snaktype: 'value', datavalue: { value: v } } });
const objet = (id, rank) => valeur({ id }, rank);
const date = (an, precision = 9, rank) => valeur({ time: `+${an}-00-00T00:00:00Z`, precision }, rank);
const quantite = (n, unite = 'Q174728', rank) => valeur({ amount: `+${n}`, unit: `http://www.wikidata.org/entity/${unite}` }, rank);
const LIBELLES = { Q5598: 'Rembrandt', Q180788: 'National Gallery', Q296955: 'peinture à l\'huile', Q12321255: 'toile', Q159907: 'David Hockney', Q430682: 'Tate', Q207849: 'peinture acrylique' };

const REMBRANDT = {
  id: 'Q3630743', labels: { fr: { value: 'Autoportrait à l\'âge de 63 ans' }, en: { value: 'Self Portrait at the Age of 63' } },
  claims: { P170: [objet('Q5598')], P571: [date(1669)], P2048: [quantite(86)], P2049: [quantite(70.5)], P186: [objet('Q296955'), objet('Q12321255')], P195: [objet('Q180788')], P18: [valeur('Rembrandt 135.jpg')] },
  sitelinks: { frwiki: { title: 'Autoportrait à l\'âge de 63 ans' }, enwiki: { title: 'Self-Portrait at the Age of 63' } },
};

test('une entité complète donne une fiche complète, sans doute', () => {
  const f = ficheDepuisEntite(REMBRANDT, LIBELLES);
  assert.equal(f.id, 'wd-Q3630743');
  assert.equal(f.artiste, 'Rembrandt');
  assert.equal(f.titre, 'Autoportrait à l\'âge de 63 ans');
  assert.equal(f.date, '1669');
  assert.equal(f.technique, 'Huile sur toile');
  assert.deepEqual([f.h, f.l], [86, 70.5]);
  assert.equal(f.lieu, 'National Gallery');
  assert.equal(f.question, 'autoportrait');
  assert.deepEqual(f.doutes, {});
  assert.deepEqual(f.source, { nom: 'Wikidata', url: 'https://www.wikidata.org/wiki/Q3630743', verifiee: false });
  assert.equal(f.fichier, 'Rembrandt 135.jpg');
});

test('les mesures sont converties en centimètres', () => {
  const f = ficheDepuisEntite({ ...REMBRANDT, claims: { ...REMBRANDT.claims, P2048: [quantite(2.439, 'Q11573')], P2049: [quantite(96, 'Q218593')] } }, LIBELLES);
  assert.deepEqual([f.h, f.l], [243.9, 243.8]);
});

test('une date floue, plusieurs dates ou plusieurs mesures sont signalées', () => {
  const decennie = ficheDepuisEntite({ ...REMBRANDT, claims: { ...REMBRANDT.claims, P571: [date(1585, 8)] } }, LIBELLES);
  assert.equal(decennie.date, 'années 1580');
  assert.match(decennie.doutes.date, /année exacte/);
  const siecle = ficheDepuisEntite({ ...REMBRANDT, claims: { ...REMBRANDT.claims, P571: [date(1600, 7)] } }, LIBELLES);
  assert.equal(siecle.date, 'À renseigner');
  assert.match(siecle.doutes.date, /siècle/);
  const deux = ficheDepuisEntite({ ...REMBRANDT, claims: { ...REMBRANDT.claims, P571: [date(1665), date(1669)], P2048: [quantite(114.3), quantite(143.5)] } }, LIBELLES);
  assert.match(deux.doutes.date, /1665, 1669/);
  assert.match(deux.doutes.dimensions, /114.3 ou 143.5/);
});

test('une déclaration préférée l\'emporte, une obsolète est ignorée', () => {
  const f = ficheDepuisEntite({ ...REMBRANDT, claims: { ...REMBRANDT.claims, P571: [date(1660, 9, 'deprecated'), date(1669, 9, 'preferred'), date(1668)] } }, LIBELLES);
  assert.equal(f.date, '1669');
  assert.equal(f.doutes.date, undefined);
});

test('une œuvre d\'après 1960 sans titre français ni lieu', () => {
  const f = ficheDepuisEntite({ id: 'Q673984', labels: { en: { value: 'A Bigger Splash' } }, claims: { P170: [objet('Q159907')], P571: [date(1967)], P186: [objet('Q207849'), objet('Q12321255')] }, sitelinks: { enwiki: { title: 'A Bigger Splash' } } }, LIBELLES);
  assert.equal(f.question, 'contemporain');
  assert.equal(f.titre, 'A Bigger Splash');
  assert.match(f.doutes.titre, /anglais/);
  assert.equal(f.technique, 'Acrylique sur toile');
  assert.equal(f.lieu, 'À renseigner');
  assert.deepEqual([f.h, f.l, f.fichier], [null, null, null]);
  assert.deepEqual(f.pages, { fr: null, en: 'A Bigger Splash', autre: null });
});

test('des matériaux qui ne s\'assemblent pas clairement sont listés et signalés, jamais inventés', () => {
  const doutes = {};
  assert.equal(techniqueLisible(['parchemin', 'peinture à l\'huile', 'toile'], doutes), 'Huile, parchemin, toile');
  assert.match(doutes.technique, /sans dire comment/);
  assert.equal(techniqueLisible([], {}), 'À renseigner');
  assert.equal(techniqueLisible(['tempera'], {}), 'Tempera');
});

test('les identifiants à traduire sont ceux de l\'artiste, du lieu et des matériaux', () => {
  assert.deepEqual(identifiantsLies(REMBRANDT).sort(), ['Q12321255', 'Q180788', 'Q296955', 'Q5598']);
});

test('la recherche est limitée aux œuvres d\'art', () => {
  assert.match(FILTRE_OEUVRES, /^haswbstatement:P31=Q3305213\|P31=Q125191/);
});

// ---------- Recherche complète, avec un faux réseau qui répond comme les API de Wikimedia ----------
const HOCKNEY = { id: 'Q673984', labels: { en: { value: 'A Bigger Splash' } }, claims: { P170: [objet('Q159907')], P571: [date(1967)], P186: [objet('Q207849'), objet('Q12321255')], P195: [objet('Q430682')] }, sitelinks: { enwiki: { title: 'A Bigger Splash' } } };
function fauxReseau({ recherches, suggestion = null, totaux = {}, pagesWiki = {}, artistes = {}, oeuvresDe = {}, autres = {} }) {
  const appels = [];
  const appel = async (adresse) => {
    const u = new URL(adresse); const p = u.searchParams; appels.push(adresse);
    assert.equal(p.get('origin'), '*');
    let corps = {};
    if (p.get('generator') === 'search') corps = { query: { pages: Object.fromEntries((pagesWiki[p.get('gsrsearch')] || []).map((q, i) => [i, { index: i + 1, pageprops: { wikibase_item: q } }])) } };
    else if (p.get('list') === 'search' && p.get('srsearch').includes('P31=Q5 haswbstatement:P106')) corps = { query: { search: (artistes[p.get('srsearch').split(' haswbstatement')[0]] || []).map((title) => ({ title })) } };
    else if (p.get('list') === 'search' && p.get('srsearch').startsWith('haswbstatement:P170=')) corps = { query: { search: (oeuvresDe[p.get('srsearch').split('=')[1]] || []).map((title) => ({ title })) } };
    else if (p.get('list') === 'search' && u.host === 'fr.wikipedia.org') corps = { query: { searchinfo: suggestion ? { suggestion } : {} } };
    else if (p.get('list') === 'search') {
      assert.ok(p.get('srsearch').endsWith(FILTRE_OEUVRES));
      const trouves = recherches[p.get('srsearch').replace(` ${FILTRE_OEUVRES}`, '')] || [];
      corps = { query: { searchinfo: { totalhits: totaux[p.get('srsearch').replace(` ${FILTRE_OEUVRES}`, '')] ?? trouves.length }, search: trouves.map((title) => ({ title })) } };
    } else if (p.get('action') === 'wbgetentities' && p.get('props') === 'labels') {
      corps = { entities: Object.fromEntries(p.get('ids').split('|').map((id) => [id, { id, labels: LIBELLES[id] ? { fr: { value: LIBELLES[id] } } : {} }])) };
    } else if (p.get('action') === 'wbgetentities') {
      const connues = { Q3630743: REMBRANDT, Q673984: HOCKNEY, ...autres };
      corps = { entities: Object.fromEntries(p.get('ids').split('|').map((id) => [id, connues[id] || { id, missing: '' }])) };
    } else if (p.get('prop') === 'pageimages' && u.host === 'www.wikidata.org') {
      corps = { query: { pages: { 1: { title: 'Q3630743', thumbnail: { source: 'https://upload.wikimedia.org/libre.jpg', width: 640, height: 800 } } } } };
    } else if (p.get('prop') === 'pageimages' && u.host === 'en.wikipedia.org') {
      corps = { query: { pages: { 2: { title: 'A Bigger Splash', thumbnail: { source: 'https://upload.wikimedia.org/droits.jpg', width: 323, height: 319 } } } } };
    } else if (p.get('prop') === 'pageimages') corps = { query: { pages: {} } };
    return { ok: true, json: async () => corps };
  };
  return { appel, appels };
}

test('une recherche donne des fiches avec leur image : libre si Wikidata en désigne une, sinon celle de Wikipédia', async () => {
  const { appel } = fauxReseau({ recherches: { 'autoportrait splash': ['Q3630743', 'Q673984', 'Q999'] } });
  const { resultats, suggestion } = await chercherSurLeWeb('  autoportrait splash ', { appel });
  assert.equal(suggestion, null);
  assert.deepEqual(resultats.map((f) => [f.id, f.artiste, f.image, f.imageLibre]), [
    ['wd-Q3630743', 'Rembrandt', 'https://upload.wikimedia.org/libre.jpg', true],
    ['wd-Q673984', 'David Hockney', 'https://upload.wikimedia.org/droits.jpg', false],
  ]);
  assert.equal(resultats[0].ratio, 0.8);
  assert.equal(resultats[1].lieu, 'Tate');
  assert.ok(!('fichier' in resultats[0]) && !('pages' in resultats[0]));
});

test('une faute de frappe : la version corrigée donne nettement plus d\'œuvres, ses résultats passent devant', async () => {
  const { appel } = fauxReseau({ recherches: { rembrant: ['Q673984'], rembrandt: ['Q3630743'] }, totaux: { rembrant: 3, rembrandt: 4200 }, suggestion: 'rembrandt' });
  const r = await chercherSurLeWeb('rembrant', { appel });
  assert.equal(r.suggestion, 'rembrandt');
  assert.deepEqual(r.resultats.map((f) => f.id), ['wd-Q3630743', 'wd-Q673984']);
});

test('une correction qui n\'apporte pas nettement plus d\'œuvres est ignorée', async () => {
  const sansRien = fauxReseau({ recherches: { 'hockney bigger splash': ['Q673984'] }, suggestion: 'hockey bigger splash' });
  const r = await chercherSurLeWeb('hockney bigger splash', { appel: sansRien.appel });
  assert.equal(r.suggestion, null);
  assert.deepEqual(r.resultats.map((f) => f.id), ['wd-Q673984']);
  const guereMieux = fauxReseau({ recherches: { 'hockney splash': ['Q673984'], 'hockey splash': ['Q3630743'] }, totaux: { 'hockney splash': 4, 'hockey splash': 6 }, suggestion: 'hockey splash' });
  const s = await chercherSurLeWeb('hockney splash', { appel: guereMieux.appel });
  assert.equal(s.suggestion, null);
  assert.deepEqual(s.resultats.map((f) => f.id), ['wd-Q673984']);
  const rien = fauxReseau({ recherches: {}, suggestion: 'autre chose' });
  assert.deepEqual(await chercherSurLeWeb('zzzz', { appel: rien.appel }), { resultats: [], suggestion: null });
});

test('un réseau coupé fait échouer la recherche, pour que l\'app se replie sur ses fiches enregistrées', async () => {
  await assert.rejects(chercherSurLeWeb('rembrandt', { appel: async () => { throw new TypeError('Failed to fetch'); } }));
});

test('une saisie partielle ou fautive est envoyée sous trois formes : telle quelle, en cours de frappe, à peu près', () => {
  assert.deepEqual(variantes('la liberté gui'), ['liberté gui', 'liberté~ gui*', 'liberté~ gui']);
  assert.deepEqual(variantes('hokney splash'), ['hokney splash', 'hokney~ splash*', 'hokney~ splash~']);
  assert.deepEqual(variantes("L'Atelier du peintre"), ['atelier peintre', 'atelier~ peintre*', 'atelier~ peintre~']);
  assert.deepEqual(variantes('jocond'), ['jocond', 'jocond*', 'jocond~']);
  assert.deepEqual(variantes('eyck 1433'), ['eyck 1433', 'eyck~ 1433*', 'eyck~ 1433']);
  assert.deepEqual(variantes('la'), ['la', 'la*']);
  assert.deepEqual(variantes('  *~" '), []);
});

test('une saisie partielle trouve l\'œuvre grâce aux variantes, les correspondances exactes restant devant', async () => {
  const { appel } = fauxReseau({ recherches: { 'autoportrait splas': [], 'autoportrait~ splas*': ['Q673984'], 'autoportrait~ splas~': ['Q3630743', 'Q673984'] } });
  const r = await chercherSurLeWeb('autoportrait splas', { appel });
  assert.deepEqual(r.resultats.map((f) => f.id), ['wd-Q673984', 'wd-Q3630743']);
});

test('à pertinence égale, une œuvre qui a sa page Wikipédia passe devant', async () => {
  const { appel } = fauxReseau({ recherches: { 'splash autoportrait': ['Q3630743', 'Q673984'] } });
  const sansPage = { ...REMBRANDT, sitelinks: {} };
  const appelModifie = async (adresse) => {
    const reponse = await appel(adresse);
    const u = new URL(adresse);
    if (u.searchParams.get('action') === 'wbgetentities' && u.searchParams.get('props') !== 'labels') {
      const corps = await reponse.json(); corps.entities.Q3630743 = sansPage;
      return { ok: true, json: async () => corps };
    }
    return reponse;
  };
  const r = await chercherSurLeWeb('splash autoportrait', { appel: appelModifie });
  assert.deepEqual(r.resultats.map((f) => f.id), ['wd-Q673984', 'wd-Q3630743']);
});

test('une sculpture : profondeur, matériau seul, catégorie et tags proposés', () => {
  const q = (id) => ({ mainsnak: { snaktype: 'value', datavalue: { value: { id } } } });
  const cm = (n) => ({ mainsnak: { snaktype: 'value', datavalue: { value: { amount: `+${n}`, unit: 'http://www.wikidata.org/entity/Q174728' } } } });
  const entite = {
    id: 'Q777', labels: { fr: { value: 'Maman' } },
    claims: {
      P170: [q('Q1')], P186: [q('Q2')], P31: [q('Q3')], P135: [q('Q4')], P180: [q('Q5')],
      P571: [{ mainsnak: { snaktype: 'value', datavalue: { value: { time: '+1999-00-00T00:00:00Z', precision: 9 } } } }],
      P2048: [cm(927)], P2049: [cm(891)], P5524: [cm(1024)],
    },
  };
  const f = ficheDepuisEntite(entite, { Q1: 'Louise Bourgeois', Q2: 'bronze', Q3: 'sculpture', Q4: 'art contemporain', Q5: 'araignée' });
  assert.deepEqual([f.h, f.l, f.p], [927, 891, 1024]);
  assert.equal(f.technique, 'Bronze');
  assert.equal(f.doutes.technique, undefined);
  assert.equal(f.question, 'contemporain');
  assert.deepEqual(f.suggestions, ['sculpture', 'art contemporain', 'araignée']);
  assert.match(FILTRE_OEUVRES, /\|P170\|P84 -haswbstatement:P31=Q5 /);
});

test('Wikipédia apporte l\'œuvre que Wikidata ne trouve pas ; une personne ou un musée ne sont jamais proposés', async () => {
  const PERSONNE = { id: 'Q42', labels: { fr: { value: 'David Hockney' } }, claims: { P31: [objet('Q5')] } };
  const MUSEE = { id: 'Q43', labels: { fr: { value: 'Tate' } }, claims: { P31: [objet('Q33506')], P84: [objet('Q1')] } };
  const { appel } = fauxReseau({ recherches: {}, pagesWiki: { 'piscine californienne': ['Q42', 'Q43', 'Q673984'] }, autres: { Q42: PERSONNE, Q43: MUSEE } });
  const r = await chercherSurLeWeb('piscine californienne', { appel });
  assert.deepEqual(r.resultats.map((f) => f.id), ['wd-Q673984']);
});

test('une demande qui n\'est que le nom d\'un artiste donne ses œuvres les plus connues d\'abord', async () => {
  const PERSONNE = { id: 'Q42', labels: { fr: { value: 'David Hockney' } }, claims: { P31: [objet('Q5')] } };
  const OBSCURE = { ...HOCKNEY, id: 'Q44', labels: { fr: { value: 'Étude' } }, sitelinks: {} };
  const { appel } = fauxReseau({ recherches: { hockney: ['Q3630743'] }, artistes: { hockney: ['Q42'] }, oeuvresDe: { Q42: ['Q44', 'Q673984'] }, autres: { Q42: PERSONNE, Q44: OBSCURE } });
  const r = await chercherSurLeWeb('hockney', { appel });
  // Q44 n'a ni image ni page de musée : il passe après les œuvres qu'on peut montrer.
  assert.deepEqual(r.resultats.map((f) => f.id), ['wd-Q673984', 'wd-Q3630743', 'wd-Q44']);
});

test('les dimensions de l\'infobox Wikipédia, références et unités comprises', () => {
  assert.deepEqual(dimensionsDepuisInfobox('{{Infobox Œuvre d\'art\n| hauteur = 189<ref name="mr">[https://x Fiche]</ref>\n| largeur = 98<ref name="mr"/>\n| profondeur = 140<ref name="mr"/>\n}}', 'fr'), { h: 189, l: 98, p: 140 });
  assert.deepEqual(dimensionsDepuisInfobox(' | hauteur           = 183\n | largeur           = 25,5\n | profondeur        = 95', 'fr'), { h: 183, l: 25.5, p: 95 });
  assert.deepEqual(dimensionsDepuisInfobox('| height_metric      = 307.3 \n| width_metric       = 363.2 \n| length_metric      = 114.3 ', 'en'), { h: 307.3, l: 363.2, p: 114.3 });
  assert.deepEqual(dimensionsDepuisInfobox('| height_metric = \n| width_metric = ', 'en'), {});
  assert.deepEqual(dimensionsDepuisInfobox('| hauteur = 9,27 m', 'fr'), { h: 927 });
});

test('compléter une fiche : seuls les champs vides sont pris à Wikipédia, et la fiche le dit', async () => {
  const appel = async (adresse) => ({ ok: true, json: async () => ({ parse: { wikitext: { '*': new URL(adresse).host.startsWith('fr') ? '| hauteur = 60\n| profondeur = 35' : '| length_metric = 99' } } }) });
  const ajout = await completerDimensions({ h: 63, l: 48, p: null, doutes: {}, pagesWiki: { fr: 'Fontaine (Duchamp)', en: 'Fountain' } }, { appel });
  assert.equal(ajout.p, 35);
  assert.equal('h' in ajout, false);
  assert.match(ajout.doutes.dimensions, /Profondeur reprise de l'infobox Wikipédia/);
  assert.deepEqual(await completerDimensions({ h: 1, l: 2, p: 3, pagesWiki: { fr: 'x' } }, { appel }), {});
});

test('la même œuvre en double dans Wikidata ne donne qu\'une fiche, complétée par l\'autre', () => {
  const f = (id, titre, date, extra = {}) => ({ id, artiste: 'Annette Messager', titre, date, h: null, l: null, p: null, diam: null, lieu: 'À renseigner', fichier: null, pages: { fr: null, en: null }, pagesImage: [], ...extra });
  const r = sansDoublons([f('a', 'Mes vœux', '1989'), f('b', 'Mes Vœux', '1989', { h: 165, lieu: 'Musée de Grenoble', pagesImage: ['https://www.navigart.fr/x'] }), f('c', 'My Vows', '1989')]);
  assert.deepEqual(r.map((x) => x.id), ['a', 'c']);
  assert.equal(r[0].h, 165); assert.equal(r[0].lieu, 'Musée de Grenoble'); assert.deepEqual(r[0].pagesImage, ['https://www.navigart.fr/x']);
});

test('autres images d\'une œuvre : Wikidata, catégorie Commons, Wikipédias, sans doublon', async () => {
  const appel = async (adresse) => {
    const u = new URL(adresse); const p = Object.fromEntries(u.searchParams);
    let corps = {};
    if (p.action === 'wbgetentities') corps = { entities: { Q1: { claims: { P18: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: 'Oeuvre.jpg' } } }], P373: [{ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: 'Oeuvre' } } }] }, sitelinks: { frwiki: { title: 'Œuvre' } } } } };
    else if (u.host === 'commons.wikimedia.org' && p.titles) corps = { query: { pages: { 1: { imageinfo: [{ thumburl: 'https://upload.wikimedia.org/640px-Oeuvre.jpg', thumbwidth: 640, thumbheight: 800, mime: 'image/jpeg' }] } } } };
    else if (u.host === 'commons.wikimedia.org' && p.generator === 'categorymembers') corps = { query: { pages: { 2: { index: 1, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/640px-Oeuvre.jpg', thumbwidth: 640, thumbheight: 800, mime: 'image/jpeg' }] }, 3: { index: 2, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/640px-Detail.jpg', thumbwidth: 640, thumbheight: 400, mime: 'image/jpeg' }] } } } };
    else if (u.host === 'fr.wikipedia.org') corps = { query: { pages: { 4: { title: 'Œuvre', thumbnail: { source: 'https://upload.wikimedia.org/fr-Oeuvre.jpg', width: 300, height: 400 } } } } };
    return { ok: true, json: async () => corps };
  };
  const images = await imagesProposees({ id: 'wd-Q1', titre: 'Œuvre', artiste: 'X' }, { appel });
  assert.deepEqual(images.map((i) => i.src), ['https://upload.wikimedia.org/640px-Oeuvre.jpg', 'https://upload.wikimedia.org/640px-Detail.jpg', 'https://upload.wikimedia.org/fr-Oeuvre.jpg']);
  assert.equal(images[2].libre, false);
});
