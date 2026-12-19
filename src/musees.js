// Confronter une fiche au musée qui conserve l'œuvre. Wikidata donne l'identifiant de l'œuvre dans le catalogue
// du musée ; pour les musées qui publient leurs fiches en données ouvertes, la fiche du musée est lue (par le
// serveur de Mayart, les musées n'acceptant pas tous les appels venus d'une page web) et elle l'emporte sur
// Wikidata pour la date, la technique et les dimensions. Pour les autres, la fiche du musée est proposée en lien.
// Les fonctions de ce fichier sont pures : elles transforment la réponse d'un musée en relevé Mayart.

// Propriété Wikidata → musée. `donnees` : le serveur sait lire sa fiche. `page` : l'adresse de la fiche publique.
export const MUSEES = {
  P9394: { cle: 'louvre', nom: 'Musée du Louvre', page: (id) => `https://collections.louvre.fr/ark:/53355/cl${id}`, donnees: true },
  P3634: { cle: 'met', nom: 'The Met', page: (id) => `https://www.metmuseum.org/art/collection/search/${id}`, donnees: true },
  P11110: { cle: 'cleveland', nom: 'Cleveland Museum of Art', page: (id) => `https://www.clevelandart.org/art/${id}`, donnees: true },
  P4610: { cle: 'chicago', nom: 'Art Institute of Chicago', page: (id) => `https://www.artic.edu/artworks/${id}`, donnees: true },
  P4659: { cle: 'orsay', nom: 'Musée d\'Orsay', page: (id) => `https://www.musee-orsay.fr/fr/oeuvres/${id}` },
  P8905: { cle: 'prado', nom: 'Musée du Prado', page: (id) => `https://www.museodelprado.es/coleccion/obra-de-arte/wd/${id}` },
  P13234: { cle: 'rijks', nom: 'Rijksmuseum', page: (id) => `https://id.rijksmuseum.nl/${id}` },
  P347: { cle: 'joconde', nom: 'Base Joconde (musées de France)', page: (id) => `https://www.pop.culture.gouv.fr/notice/joconde/${id}` },
};
export const IDENTIFIANT_VALIDE = /^[A-Za-z0-9._-]{1,80}$/;

const arrondi = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null);
const majuscule = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const nombre = (v) => Number(String(v ?? '').replace(',', '.'));

export function depuisLouvre(j) {
  const enCm = (d) => arrondi(nombre(d.value) * ({ m: 100, mm: 0.1 }[d.unit] || 1));
  const cote = (type) => { const d = (j.dimension || []).find((x) => x.type === type); return d ? enCm(d) : null; };
  const d = (j.dateCreated || []).find((x) => x.startYear || x.endYear);
  const date = d ? (d.startYear && d.endYear && d.startYear !== d.endYear ? `${d.startYear}-${d.endYear}` : String(d.startYear || d.endYear)) : null;
  return { h: cote('Hauteur'), l: cote('Largeur'), p: cote('Profondeur') || cote('Épaisseur'), diam: cote('Diamètre'), date, technique: majuscule(j.materialsAndTechniques || '') || null };
}

export function depuisMet(j) {
  const mesures = j.measurements || [];
  const oeuvre = mesures.find((m) => m.elementName === 'Overall') || mesures.find((m) => !/fram/i.test(m.elementName || '')) || null;
  const m = oeuvre?.elementMeasurements || {};
  return { h: arrondi(m.Height), l: arrondi(m.Width), p: arrondi(m.Depth), diam: arrondi(m.Diameter), date: j.objectDate || null, technique: j.medium || null, langue: 'en' };
}

export function depuisCleveland(j) {
  const d = j.data || j;
  const dims = d.dimensions || {};
  const cle = Object.keys(dims).find((k) => k === 'unframed') || Object.keys(dims).find((k) => k === 'overall') || Object.keys(dims).find((k) => !/fram/.test(k));
  const m = (cle && dims[cle]) || {};
  return { h: arrondi(m.height * 100), l: arrondi(m.width * 100), p: arrondi(m.depth * 100), diam: arrondi(m.diameter * 100), date: d.creation_date || null, technique: majuscule(d.technique || '') || null, langue: 'en' };
}

export function depuisChicago(j) {
  const d = j.data || j;
  const m = (d.dimensions_detail || []).find((x) => !/fram/i.test(x.clarification || '')) || {};
  return { h: arrondi(m.height), l: arrondi(m.width), p: arrondi(m.depth), diam: arrondi(m.diameter), date: d.date_display || null, technique: d.medium_display || null, langue: 'en' };
}

export const LECTEURS = { louvre: depuisLouvre, met: depuisMet, cleveland: depuisCleveland, chicago: depuisChicago };

// Les identifiants de musée d'une entité Wikidata : [{ propriete, id }].
export function identifiantsMusees(entite) {
  return Object.keys(MUSEES).flatMap((p) => (entite.claims?.[p] || [])
    .filter((d) => d.rank !== 'deprecated' && d.mainsnak?.snaktype === 'value')
    .slice(0, 1).map((d) => ({ propriete: p, id: String(d.mainsnak.datavalue.value) })));
}

const fr = (n) => String(n).replace('.', ',');
const memesMesures = (a, b) => a && b && Math.abs(a - b) <= Math.max(0.6, a * 0.01);

// Fusionne le relevé d'un musée dans une fiche : le musée l'emporte. Renvoie ce qu'il faut changer dans la fiche.
// Une date ou une technique en anglais (musées américains) n'est pas reprise telle quelle : elle est signalée.
export function appliquerReleve(fiche, releve, musee) {
  const ajout = { doutes: { ...fiche.doutes } };
  const notes = [];
  const dims = ['h', 'l', 'p', 'diam'];
  const aDesDims = dims.some((k) => releve[k]);
  if (aDesDims) {
    const avant = dims.filter((k) => fiche[k] && releve[k] && !memesMesures(fiche[k], releve[k]));
    if (avant.length) notes.push(`Wikidata donnait ${avant.map((k) => `${{ h: 'h.', l: 'l.', p: 'prof.', diam: 'diam.' }[k]} ${fr(fiche[k])}`).join(', ')} cm.`);
    for (const k of dims) if (releve[k]) ajout[k] = releve[k];
    if (releve.diam && !releve.h) { ajout.h = releve.diam; ajout.l = releve.diam; }
    delete ajout.doutes.dimensions;
  }
  if (releve.date && releve.langue !== 'en') {
    if (fiche.date && fiche.date !== 'À renseigner' && fiche.date !== releve.date) notes.push(`Wikidata donnait la date ${fiche.date}.`);
    ajout.date = releve.date; delete ajout.doutes.date;
  } else if (releve.date && !/\d{4}/.test(fiche.date || '')) {
    ajout.doutes.date = `${musee.nom} indique « ${releve.date} ».`;
  }
  if (releve.technique && releve.langue !== 'en') { ajout.technique = releve.technique; delete ajout.doutes.technique; }
  else if (releve.technique) ajout.doutes.technique = `${musee.nom} indique « ${releve.technique} ».`;
  if (notes.length) ajout.doutes.musee = `Corrigé d'après ${musee.nom}. ${notes.join(' ')}`;
  if (aDesDims || ajout.date || ajout.technique) ajout.source = { nom: musee.nom, url: musee.url, verifiee: true };
  return ajout;
}
