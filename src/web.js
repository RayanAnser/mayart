// Recherche d'œuvres sur le web : Wikidata pour la fiche, Wikimedia Commons puis Wikipédia pour l'image.
// Sans clé ni serveur : tout part du téléphone. Les fonctions du haut sont pures (testées sans réseau),
// celles du bas parlent au réseau.
//
// Images : une œuvre du domaine public vient de Commons (libre). Une œuvre encore sous droits n'a souvent
// qu'une vignette sur Wikipédia ; elle est proposée pour un usage personnel de révision et marquée comme telle.

import { categorieProposee } from './cards.js';
import { identifiantsMusees, pagesPourImage } from './musees.js';

const ENTITE = 'http://www.wikidata.org/entity/';
// Peinture, photographie, dessin, estampe, sculpture, œuvre d'art (classe générale).
const TYPES_D_OEUVRE = ['Q3305213', 'Q125191', 'Q93184', 'Q11060274', 'Q860861', 'Q838948'];
// Tout type d'œuvre : en plus de ces classes, tout ce qui a un créateur (P170) ou un architecte (P84) déclaré,
// ce qui couvre installations, performances, vidéos, objets, édifices, sans tenir la liste de chaque classe.
// Sont écartés : les personnes, les musées (qui ont un architecte) et les expositions (qui ont un commissaire-créateur).
const PAS_DES_OEUVRES = ['Q5', 'Q33506', 'Q207694', 'Q464980', 'Q667276'];
export const FILTRE_OEUVRES = `haswbstatement:${TYPES_D_OEUVRE.map((q) => `P31=${q}`).join('|')}|P170|P84 ${PAS_DES_OEUVRES.map((q) => `-haswbstatement:P31=${q}`).join(' ')}`;
// Une entité est une œuvre si elle a un auteur (créateur ou architecte) ou un type d'œuvre, et n'est pas une personne, un musée, une exposition.
// Ont aussi un « créateur » sur Wikidata sans être des œuvres d'art : personnages de fiction, séries, films, livres,
// jeux, chansons, logiciels, sites, marques. Écartés après coup (la requête de recherche a une longueur limitée).
const HORS_SUJET = ['Q15632617', 'Q95074', 'Q15773347', 'Q80447738', 'Q5398426', 'Q581714', 'Q1259759', 'Q63952888', 'Q21198342', 'Q8274', 'Q1004', 'Q838795',
  'Q11424', 'Q24856', 'Q7725634', 'Q47461344', 'Q571', 'Q7889', 'Q7366', 'Q482994', 'Q7397', 'Q35127', 'Q167270', 'Q431289', 'Q2088357', 'Q17537576'];
export function estUneOeuvre(entite) {
  const types = declarations(entite, 'P31').map((v) => v.id);
  if (types.some((t) => PAS_DES_OEUVRES.includes(t) || HORS_SUJET.includes(t))) return false;
  return declarations(entite, 'P170').length > 0 || declarations(entite, 'P84').length > 0 || types.some((t) => TYPES_D_OEUVRE.includes(t));
}
const AUTOPORTRAIT = 'Q192110'; // genre « autoportrait »
const SUJETS_MAX = 3;
const EN_CM = { Q174728: 1, Q11573: 100, Q174789: 0.1, Q218593: 2.54 }; // cm, m, mm, pouce
const TECHNIQUES = [
  [/huile/, 'Huile'], [/acrylique/, 'Acrylique'], [/tempera/, 'Tempera'], [/pastel/, 'Pastel'], [/aquarelle/, 'Aquarelle'],
  [/gouache/, 'Gouache'], [/encre/, 'Encre'], [/fusain/, 'Fusain'], [/sérigraphie/, 'Sérigraphie'], [/épreuve|tirage/, 'Tirage'],
];

const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Les déclarations utiles d'une propriété : jamais les « obsolètes », les « préférées » d'abord si elles existent.
function declarations(entite, propriete) {
  const toutes = (entite.claims?.[propriete] || []).filter((d) => d.rank !== 'deprecated' && d.mainsnak?.snaktype === 'value');
  const preferees = toutes.filter((d) => d.rank === 'preferred');
  return (preferees.length ? preferees : toutes).map((d) => d.mainsnak.datavalue.value);
}
const distincts = (liste) => [...new Set(liste)];

export function identifiantsLies(entite) {
  const ids = (p, maximum = Infinity) => declarations(entite, p).map((v) => v.id).filter(Boolean).slice(0, maximum);
  // Créateur ou architecte, collection, matériaux ; puis ce qui nourrit les tags proposés : type, genre, mouvement, sujets.
  return distincts([...ids('P170'), ...ids('P84'), ...ids('P195'), ...ids('P186'), ...ids('P31', 2), ...ids('P136', 2), ...ids('P135', 2), ...ids('P180', SUJETS_MAX)]);
}

function dateLisible(entite, doutes) {
  const dates = declarations(entite, 'P571').map((v) => {
    const an = Number(/^[+-](\d+)/.exec(v.time)?.[1]);
    if (v.precision >= 9) return { texte: String(an), precise: true };
    if (v.precision === 8) return { texte: `années ${Math.floor(an / 10) * 10}`, precise: false };
    return { texte: 'À renseigner', precise: false };
  });
  const textes = distincts(dates.map((d) => d.texte));
  if (!textes.length) return 'À renseigner';
  if (textes.length > 1) doutes.date = `Wikidata donne plusieurs dates : ${textes.join(', ')}.`;
  else if (!dates[0].precise) doutes.date = textes[0] === 'À renseigner' ? 'Wikidata ne donne que le siècle.' : 'Wikidata ne donne pas l\'année exacte.';
  return textes[0];
}

function mesure(entite, propriete) {
  return distincts(declarations(entite, propriete).map((v) => {
    const facteur = EN_CM[String(v.unit).replace(ENTITE, '')];
    return facteur ? Math.round(Math.abs(Number(v.amount)) * facteur * 10) / 10 : null;
  }).filter(Boolean));
}

export function techniqueLisible(materiaux, doutes) {
  if (!materiaux.length) return 'À renseigner';
  const techniques = []; const supports = [];
  for (const m of materiaux) {
    const connue = TECHNIQUES.find(([motif]) => motif.test(m.toLowerCase()));
    if (connue) techniques.push(connue[1]); else supports.push(m);
  }
  if (techniques.length === 1 && supports.length === 1) return `${techniques[0]} sur ${supports[0]}`;
  if (techniques.length === 1 && !supports.length) return techniques[0];
  if (!techniques.length && supports.length === 1) return majuscule(supports[0]); // un seul matériau : bronze, marbre…
  doutes.technique = `Wikidata liste « ${materiaux.join(', ')} » sans dire comment ils s'assemblent.`;
  return majuscule([...distincts(techniques), ...supports].join(', ').toLowerCase());
}

// Une entité Wikidata devient une fiche Mayart. Tout ce qui est incertain est signalé dans `doutes`, jamais deviné.
export function ficheDepuisEntite(entite, libelles = {}) {
  const nom = (id) => libelles[id] || null;
  const doutes = {};
  const titre = entite.labels?.fr?.value || entite.labels?.en?.value || '';
  if (!entite.labels?.fr && entite.labels?.en) doutes.titre = 'Titre repris de l\'anglais : Wikidata n\'a pas de titre français.';
  const noms = (p, maximum = Infinity) => declarations(entite, p).slice(0, maximum).map((v) => nom(v.id)).filter(Boolean);
  const artistes = distincts([...noms('P170'), ...noms('P84')]);
  const date = dateLisible(entite, doutes);
  const hauteurs = mesure(entite, 'P2048'); const largeurs = mesure(entite, 'P2049');
  // Profondeur : Wikidata la range sous « profondeur horizontale » (P5524) ou « épaisseur » (P2610).
  const profondeurs = distincts([...mesure(entite, 'P5524'), ...mesure(entite, 'P2610')]);
  const diametres = mesure(entite, 'P2386');
  if (hauteurs.length > 1 || largeurs.length > 1) doutes.dimensions = `Wikidata donne plusieurs mesures : hauteur ${hauteurs.join(' ou ')} cm, largeur ${largeurs.join(' ou ')} cm.`;
  else if (profondeurs.length > 1) doutes.dimensions = `Wikidata donne plusieurs profondeurs : ${profondeurs.join(' ou ')} cm.`;
  const technique = techniqueLisible(declarations(entite, 'P186').map((v) => nom(v.id)).filter(Boolean), doutes);
  const lieux = declarations(entite, 'P195').map((v) => nom(v.id)).filter(Boolean);
  // Tags proposés (jamais posés d'office) : type d'œuvre, genre, mouvement, sujets représentés.
  const suggestions = distincts([...noms('P31', 2), ...noms('P136', 2), ...noms('P135', 2), ...noms('P180', SUJETS_MAX)]
    .map((t) => t.toLowerCase()).filter((t) => t !== 'œuvre d\'art' && t.length <= 40));
  const autoportrait = declarations(entite, 'P136').some((v) => v.id === AUTOPORTRAIT);
  return {
    id: `wd-${entite.id}`, question: categorieProposee({ titre, date, autoportrait }),
    artiste: artistes.join(', '), titre, date, technique,
    h: hauteurs[0] ?? null, l: largeurs[0] ?? null, p: profondeurs[0] ?? null, diam: !hauteurs.length && !largeurs.length ? diametres[0] ?? null : null,
    lieu: lieux[0] ? majuscule(lieux[0]) : 'À renseigner', suggestions,
    image: null, ratio: null, alt: '',
    source: { nom: 'Wikidata', url: `https://www.wikidata.org/wiki/${entite.id}`, verifiee: false },
    doutes,
    musees: identifiantsMusees(entite),
    pagesImage: pagesPourImage(entite),
    fichier: declarations(entite, 'P18')[0] || null,
    pages: { fr: entite.sitelinks?.frwiki?.title || null, en: entite.sitelinks?.enwiki?.title || null,
      // Une autre Wikipédia peut avoir l'image quand ni la française ni l'anglaise n'en ont.
      autre: AUTRES_LANGUES.map((l) => entite.sitelinks?.[`${l}wiki`]?.title && [l, entite.sitelinks[`${l}wiki`].title]).find(Boolean) || null },
  };
}

// ---------- Dimensions lues dans l'infobox Wikipédia ----------
// Wikidata n'a souvent pas la profondeur d'une sculpture, alors que l'infobox de sa page Wikipédia l'a
// (« profondeur = 35 » en français, « length_metric = 114.3 » en anglais, en centimètres l'une et l'autre).
const CHAMPS_INFOBOX = {
  fr: { h: ['hauteur'], l: ['largeur'], p: ['profondeur', 'longueur'], diam: ['diamètre'] },
  en: { h: ['height_metric'], l: ['width_metric'], p: ['length_metric', 'depth_metric'], diam: ['diameter_metric'] },
};
const valeurCm = (brut) => {
  const propre = String(brut).replace(/<ref[^>]*\/>/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '').replace(/\{\{[^}]*\}\}/g, '').replace(/&nbsp;/g, ' ');
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\b/.exec(propre);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  const facteur = { mm: 0.1, m: 100 }[m[2]] || 1;
  return n > 0 ? Math.round(n * facteur * 10) / 10 : null;
};
export function dimensionsDepuisInfobox(wikitexte, langue) {
  const champs = CHAMPS_INFOBOX[langue];
  const sortie = {};
  if (!champs || !wikitexte) return sortie;
  for (const [cle, noms] of Object.entries(champs)) {
    for (const nom of noms) {
      const ligne = new RegExp(`^\\s*\\|\\s*${nom}\\s*=([^\\n|]*)`, 'im').exec(wikitexte);
      const v = ligne && valeurCm(ligne[1]);
      if (v) { sortie[cle] = v; break; }
    }
  }
  return sortie;
}

// ---------- Saisie partielle et fautes de frappe ----------
// Le moteur de Wikidata ne trouve que des mots entiers et exacts. On lui envoie donc aussi deux variantes de la
// demande : « liberté gui » devient « liberté~ gui* » (mots proches, dernier mot en cours de frappe), puis
// « liberté~ gui~ » (tous les mots à une ou deux lettres près). Les petits mots de liaison sont retirés.
const MOTS_VIDES = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'de', 'du', 'des', 'd', 'the', 'a', 'of', 'et', 'en', 'au', 'aux']);
export function variantes(demande) {
  const tous = demande.toLowerCase().replace(/[’']/g, ' ').replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(Boolean);
  const utiles = tous.filter((m) => !MOTS_VIDES.has(m));
  const mots = utiles.length ? utiles : tous;
  if (!mots.length) return [];
  const proche = (m) => (m.length >= 4 && !/\d/.test(m) ? `${m}~` : m);
  const dernier = mots[mots.length - 1];
  const debut = mots.slice(0, -1).map(proche);
  const enCours = [...debut, dernier.length >= 2 ? `${dernier}*` : dernier].join(' ');
  const aPeuPres = [...debut, proche(dernier)].join(' ');
  return [...new Set([mots.join(' '), enCours, aPeuPres])];
}

// ---------- Réseau ----------
const NETTEMENT_PLUS = 5;
const MAXIMUM = 15;
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const wikipedia = (langue) => `https://${langue}.wikipedia.org/w/api.php`;
// `ctx` = { signal, appel } : `appel` vaut fetch, ou un faux réseau dans les tests.
async function api(base, parametres, ctx) {
  const reponse = await ctx.appel(`${base}?${new URLSearchParams({ format: 'json', origin: '*', ...parametres })}`, { signal: ctx.signal, credentials: 'omit' });
  if (!reponse.ok) throw new Error(`réponse ${reponse.status}`);
  return reponse.json();
}

// Wikipédia trouve mieux une œuvre décrite avec des mots courants (« cattelan banane » donne Comedian) :
// ses pages, dans l'ordre de pertinence, donnent leurs éléments Wikidata.
async function parWikipedia(requete, ctx) {
  const r = await api(wikipedia('fr'), { action: 'query', generator: 'search', gsrsearch: requete, gsrlimit: '10', prop: 'pageprops', ppprop: 'wikibase_item' }, ctx);
  return Object.values(r.query?.pages || {}).sort((a, b) => a.index - b.index).map((p) => p.pageprops?.wikibase_item).filter(Boolean);
}
// Une demande qui nomme un artiste (« picasso », « ron mueck ») : ses œuvres les plus citées.
async function parArtiste(requete, ctx) {
  const r = await api(WIKIDATA, { action: 'query', list: 'search', srsearch: `${requete} haswbstatement:P31=Q5 haswbstatement:P106`, srlimit: '1', srprop: '' }, ctx);
  const personne = r.query?.search?.[0]?.title;
  if (!personne) return { personne: null, ids: [] };
  const oeuvres = await api(WIKIDATA, { action: 'query', list: 'search', srsearch: `haswbstatement:P170=${personne}`, srlimit: '25', srprop: '', srsort: 'incoming_links_desc' }, ctx);
  return { personne, ids: (oeuvres.query?.search || []).map((s) => s.title) };
}
const AUTRES_LANGUES = ['es', 'it', 'de', 'pt', 'nl', 'ca'];
const motsDe = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

async function trouver(requete, ctx) {
  const r = await api(WIKIDATA, { action: 'query', list: 'search', srsearch: `${requete} ${FILTRE_OEUVRES}`, srlimit: '10', srprop: '' }, ctx);
  const ids = (r.query?.search || []).map((s) => s.title);
  return { ids, total: r.query?.searchinfo?.totalhits ?? ids.length };
}
// Wikipédia sait corriger une faute de frappe (« rembrant » donne « rembrandt ») : on lui demande son avis.
async function correction(requete, ctx) {
  const r = await api(wikipedia('fr'), { action: 'query', list: 'search', srsearch: requete, srlimit: '1', srinfo: 'suggestion', srprop: '' }, ctx);
  const propose = r.query?.searchinfo?.suggestion;
  return propose && propose.toLowerCase() !== requete.toLowerCase() ? propose : null;
}

async function vignettes(base, titres, ctx) {
  if (!titres.length) return {};
  const r = await api(base, { action: 'query', titles: titres.join('|'), prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '640', pilicense: 'any', pilimit: '50' }, ctx);
  const retrouve = Object.fromEntries((r.query?.normalized || []).map((n) => [n.to, n.from]));
  const images = {};
  for (const page of Object.values(r.query?.pages || {})) {
    if (page.thumbnail) images[retrouve[page.title] || page.title] = { src: page.thumbnail.source, ratio: page.thumbnail.width / page.thumbnail.height };
  }
  return images;
}

// Renvoie { resultats, suggestion }. Chaque résultat est une fiche prête à confirmer, avec `image` (adresse web),
// `ratio`, et `imageLibre` (false : vignette d'une œuvre encore sous droits, pour usage personnel).
// Faute de frappe : si la version corrigée par Wikipédia donne nettement plus d'œuvres que la demande telle
// quelle (« rembrant » : 3 œuvres, « rembrandt » : des milliers), ses résultats passent devant et `suggestion`
// la nomme. Sinon la correction est ignorée (« hockney bigger splash » corrigé en « hockey… » ne donne rien).
export async function chercherSurLeWeb(requete, { signal, appel = (adresse, options) => fetch(adresse, options) } = {}) {
  const ctx = { signal, appel };
  const demande = requete.trim();
  const [exacte, ...souples] = variantes(demande);
  if (!exacte) return { resultats: [], suggestion: null };
  const [tels, propose, wiki, artiste, ...approches] = await Promise.all([
    trouver(exacte, ctx), correction(demande, ctx).catch(() => null),
    parWikipedia(demande, ctx).catch(() => []), parArtiste(exacte, ctx).catch(() => ({ personne: null, ids: [] })),
    ...souples.map((v) => trouver(v, ctx).catch(() => ({ ids: [], total: 0 }))),
  ]);
  // D'abord ce qui correspond mot pour mot, puis la saisie en cours, puis les mots approchants.
  let ids = [tels, ...approches].flatMap((r) => r.ids);
  let suggestion = null;
  if (propose) {
    const corriges = await trouver(propose, ctx).catch(() => ({ ids: [], total: 0 }));
    if (corriges.total > tels.total * NETTEMENT_PLUS) { suggestion = propose; ids = [...corriges.ids, ...ids]; }
  }
  ids = distincts(ids).slice(0, MAXIMUM);
  // Score de chaque candidat : sa place dans chaque source (la meilleure compte), plus sa notoriété, mesurée ensuite
  // au nombre de Wikipédias qui lui consacrent une page.
  const score = new Map();
  const noter = (id, points) => score.set(id, Math.max(score.get(id) ?? -Infinity, points));
  ids.forEach((id, i) => noter(id, 100 - i * 3));
  wiki.slice(0, 8).forEach((id, i) => noter(id, 102 - i * 3));
  // Ses œuvres passent devant quand la demande ne contient que le nom de l'artiste.
  artiste.ids.forEach((id, i) => noter(id, 70 - i));
  const tous = distincts([...ids, ...wiki.slice(0, 8), ...artiste.ids, ...(artiste.personne ? [artiste.personne] : [])]).slice(0, 50);
  if (!tous.length) return { resultats: [], suggestion };

  const { entities: entites = {} } = await api(WIKIDATA, { action: 'wbgetentities', ids: tous.join('|'), props: 'labels|claims|sitelinks', languages: 'fr|en' }, ctx);
  // La demande n'est que le nom de l'artiste (« picasso ») : ses œuvres les plus connues passent devant tout le reste.
  const personne = entites[artiste.personne];
  const nom = motsDe(`${personne?.labels?.fr?.value || ''} ${personne?.labels?.en?.value || ''}`);
  if (personne && motsDe(demande).every((m) => nom.includes(m))) artiste.ids.forEach((id, i) => noter(id, 110 - i));
  // Wikidata rend 50 libellés par appel : trois appels au plus, en parallèle.
  // Seules les vraies œuvres restent, classées par score puis notoriété ; les 15 premières sont gardées.
  const sitelinks = (e) => Object.keys(e.sitelinks || {}).length;
  const oeuvres = tous.map((id) => entites[id]).filter((e) => e && !('missing' in e) && estUneOeuvre(e))
    // Un édifice (un architecte, pas d'artiste) reste trouvable mais passe après les œuvres.
    // Un édifice (un architecte, pas d'artiste) passe après les œuvres ; une œuvre sans auteur connu aussi.
    .map((e) => ({ e, total: (score.get(e.id) ?? 0) + 4 * Math.log2(1 + sitelinks(e)) - (declarations(e, 'P170').length ? 0 : declarations(e, 'P84').length ? 30 : 25) }))
    .sort((a, b) => b.total - a.total).slice(0, MAXIMUM).map((x) => x.e);
  if (!oeuvres.length) return { resultats: [], suggestion };
  const lies = distincts(oeuvres.flatMap(identifiantsLies)).slice(0, 150);
  const libelles = {};
  const lots = []; for (let i = 0; i < lies.length; i += 50) lots.push(lies.slice(i, i + 50));
  const reponses = await Promise.all(lots.map((lot, i) => {
    const appelLot = api(WIKIDATA, { action: 'wbgetentities', ids: lot.join('|'), props: 'labels', languages: 'fr|en' }, ctx);
    return i === 0 ? appelLot : appelLot.catch(() => ({})); // le premier lot porte les artistes : sans lui, pas de fiche
  }));
  for (const r of reponses) for (const e of Object.values(r.entities || {})) libelles[e.id] = e.labels?.fr?.value || e.labels?.en?.value;
  const fiches = sansDoublons(oeuvres.map((e) => ficheDepuisEntite(e, libelles)).filter((f) => f.titre));
  const q = (f) => f.source.url.split('/').pop();

  // Image libre d'abord (celle que Wikidata désigne) ; à défaut, la vignette de la page Wikipédia de l'œuvre.
  const libres = await vignettes(WIKIDATA, fiches.filter((f) => f.fichier).map(q), ctx).catch(() => ({}));
  const sans = fiches.filter((f) => !libres[q(f)]);
  const autres = {};
  for (const f of sans) if (f.pages.autre) (autres[f.pages.autre[0]] ||= []).push(f.pages.autre[1]);
  const [enFrancais, enAnglais, ...ailleurs] = await Promise.all([
    ...['fr', 'en'].map((langue) => vignettes(wikipedia(langue), sans.map((f) => f.pages[langue]).filter(Boolean), ctx).catch(() => ({}))),
    ...Object.entries(autres).map(([langue, titres]) => vignettes(wikipedia(langue), titres, ctx).then((v) => [langue, v]).catch(() => [langue, {}])),
  ]);
  const parLangue = Object.fromEntries(ailleurs);
  for (const f of fiches) {
    const libre = libres[q(f)];
    const image = libre || enFrancais[f.pages.fr] || enAnglais[f.pages.en] || (f.pages.autre && parLangue[f.pages.autre[0]]?.[f.pages.autre[1]]);
    if (image) Object.assign(f, { image: image.src, ratio: image.ratio, imageLibre: Boolean(libre) });
    f.pagesWiki = f.pages; // gardées pour compléter les dimensions quand la fiche est choisie
    delete f.fichier; delete f.pages;
  }
  // Les œuvres qui ont une image, ou une page de musée où la chercher, passent devant celles qui n'ont rien.
  const rien = (f) => !f.image && !f.pagesImage?.length;
  return { resultats: [...fiches.filter((f) => !rien(f)), ...fiches.filter(rien)], suggestion };
}

// Wikidata a parfois plusieurs éléments pour la même œuvre (« Mes vœux » quatre fois, un par musée ou par
// base importée). Même artiste, même titre, même année : une seule fiche, la mieux classée, complétée par les autres.
const cleOeuvre = (f) => `${motsDe(f.artiste).join(' ')}|${motsDe(f.titre).join(' ')}|${/\d{4}/.exec(f.date || '')?.[0] || ''}`;
export function sansDoublons(fiches) {
  const parCle = new Map();
  const garde = [];
  for (const f of fiches) {
    const cle = cleOeuvre(f);
    const premiere = f.artiste ? parCle.get(cle) : null;
    if (!premiere) { parCle.set(cle, f); garde.push(f); continue; }
    if (!premiere.fichier && f.fichier) premiere.fichier = f.fichier;
    for (const langue of ['fr', 'en']) if (!premiere.pages[langue] && f.pages[langue]) premiere.pages[langue] = f.pages[langue];
    premiere.pagesImage = [...new Set([...premiere.pagesImage, ...f.pagesImage])].slice(0, 4);
    for (const c of ['h', 'l', 'p', 'diam']) if (premiere[c] == null && f[c] != null) premiere[c] = f[c];
    if (premiere.lieu === 'À renseigner' && f.lieu !== 'À renseigner') premiere.lieu = f.lieu;
  }
  return garde;
}

// Une fiche choisie : ce qui manque à ses dimensions est cherché dans l'infobox de sa page Wikipédia, en français
// puis en anglais. Wikidata garde la priorité : seuls les champs vides sont remplis. Renvoie ce qu'il faut ajouter.
export async function completerDimensions(fiche, { signal, appel = (adresse, options) => fetch(adresse, options) } = {}) {
  const ctx = { signal, appel };
  const manque = ['h', 'l', 'p'].filter((k) => !fiche[k]);
  if (!manque.length || fiche.diam) return {};
  const ajout = {};
  for (const langue of ['fr', 'en']) {
    const page = fiche.pagesWiki?.[langue];
    if (!page) continue;
    const r = await api(wikipedia(langue), { action: 'parse', page, prop: 'wikitext', section: '0', redirects: '1' }, ctx).catch(() => null);
    const trouve = dimensionsDepuisInfobox(r?.parse?.wikitext?.['*'], langue);
    for (const k of [...manque, 'diam']) if (trouve[k] && !(k in ajout) && !fiche[k]) ajout[k] = trouve[k];
    if (manque.every((k) => k in ajout)) break;
  }
  if (Object.keys(ajout).length) {
    const noms = { h: 'hauteur', l: 'largeur', p: 'profondeur', diam: 'diamètre' };
    const liste = Object.keys(ajout).map((k) => noms[k]);
    ajout.doutes = { ...fiche.doutes, dimensions: [fiche.doutes?.dimensions, `${liste.join(', ').replace(/^./, (c) => c.toUpperCase())} repris${liste.length > 1 ? 'es' : 'e'} de l'infobox Wikipédia.`].filter(Boolean).join(' ') };
  }
  return ajout;
}

// Télécharge l'image choisie pour la garder sur le téléphone (révision hors connexion).
export async function telecharger(adresse, signal) {
  const reponse = await fetch(adresse, { signal, credentials: 'omit' });
  if (!reponse.ok) throw new Error(`image ${reponse.status}`);
  return reponse.blob();
}

// ---------- Autres images possibles pour une œuvre ----------
// Quand l'image trouvée n'est pas la bonne : toutes celles que Wikidata, Wikimedia Commons et les Wikipédias
// connaissent pour cette œuvre, puis les fichiers de Commons qui portent son titre et son artiste. La personne
// choisit ; rien n'est remplacé sans elle. Renvoie [{ src, ratio, libre, source }], sans doublon.
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const vignetteCommons = (pages) => Object.values(pages || {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
  .map((p) => p.imageinfo?.[0]).filter((i) => i?.thumburl && /^image\/(jpeg|png|webp)$/.test(i.mime || 'image/jpeg'))
  .map((i) => ({ src: i.thumburl, ratio: i.thumbwidth / i.thumbheight, libre: true, source: 'Wikimedia Commons' }));
export async function imagesProposees(fiche, { signal, appel = (adresse, options) => fetch(adresse, options) } = {}) {
  const ctx = { signal, appel };
  const q = /^wd-(Q\d+)$/.exec(fiche.id || '')?.[1] || /Q\d+$/.exec(fiche.source?.url || '')?.[0];
  const infos = { prop: 'imageinfo', iiprop: 'url|mime', iiurlwidth: '640' };
  const essais = [];
  if (q) {
    essais.push((async () => {
      const { entities = {} } = await api(WIKIDATA, { action: 'wbgetentities', ids: q, props: 'claims|sitelinks' }, ctx);
      const e = entities[q] || {};
      const fichiers = declarations(e, 'P18').slice(0, 4);
      const categorie = declarations(e, 'P373')[0];
      const ordre = ['fr', 'en', 'de', 'es', 'it', 'nl', 'pt', 'ja'];
      const liens = Object.entries(e.sitelinks || {}).filter(([k]) => ordre.includes(k.replace(/wiki$/, ''))).sort(([a], [b]) => ordre.indexOf(a.replace(/wiki$/, '')) - ordre.indexOf(b.replace(/wiki$/, '')));
      const lots = await Promise.all([
        fichiers.length ? api(COMMONS, { action: 'query', titles: fichiers.map((f) => `File:${f}`).join('|'), ...infos }, ctx).then((r) => vignetteCommons(r.query?.pages)).catch(() => []) : [],
        categorie ? api(COMMONS, { action: 'query', generator: 'categorymembers', gcmtitle: `Category:${categorie}`, gcmtype: 'file', gcmlimit: '12', ...infos }, ctx).then((r) => vignetteCommons(r.query?.pages)).catch(() => []) : [],
        ...liens.map(([k, v]) => vignettes(wikipedia(k.replace(/wiki$/, '')), [v.title], ctx)
          .then((i) => Object.values(i).map((x) => ({ ...x, libre: false, source: `Wikipédia (${k.replace(/wiki$/, '')})` }))).catch(() => [])),
      ]);
      return lots.flat();
    })());
  }
  const titre = [fiche.titre, (fiche.artiste || '').split(',')[0]].filter(Boolean).join(' ');
  if (titre) {
    essais.push(api(COMMONS, { action: 'query', generator: 'search', gsrsearch: `filetype:bitmap ${titre}`, gsrnamespace: '6', gsrlimit: '10', ...infos }, ctx)
      .then((r) => vignetteCommons(r.query?.pages)).catch(() => []));
  }
  const toutes = (await Promise.all(essais.map((e) => e.catch(() => [])))).flat();
  const vues = new Set();
  return toutes.filter((i) => { const cle = decodeURIComponent(i.src.split('/').pop()).replace(/^\d+px-/, ''); if (vues.has(cle)) return false; vues.add(cle); return true; }).slice(0, 24);
}
