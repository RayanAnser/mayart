// Recherche d'une œuvre dans un catalogue, tolérante aux fautes de frappe.
// Indépendante de l'interface : l'app installée s'en servira aussi pour classer les réponses de Wikidata.

export function normaliser(texte) {
  return String(texte ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Distance d'édition (Levenshtein) : nombre de lettres à ajouter, retirer ou changer.
export function distance(a, b) {
  if (a === b) return 0;
  let avant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i];
    for (let j = 1; j <= b.length; j++) {
      ligne[j] = Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    avant = ligne;
  }
  return avant[b.length];
}

// Un mot court ou un nombre ne se corrige pas : trop de faux amis.
function tolerance(mot) {
  if (/\d/.test(mot)) return 0;
  return mot.length >= 7 ? 2 : mot.length >= 4 ? 1 : 0;
}

// Les mots d'une fiche, plus les mots voisins collés (« le brun » se cherche aussi « lebrun »).
function mots(texte) {
  const liste = normaliser(texte).split(' ').filter(Boolean);
  const colles = liste.slice(1).map((m, i) => liste[i] + m);
  return [...liste, ...colles];
}

function indexer(fiche) {
  const nom = mots(`${fiche.artiste} ${fiche.alias ?? ''}`);
  const reste = mots(`${fiche.titre} ${fiche.titreAlt ?? ''} ${fiche.date} ${fiche.lieu ?? ''}`);
  return { fiche, nom, reste, tous: [...nom, ...reste] };
}

const EXACT = 3; const DEBUT = 2; const PROCHE = 1;
function meilleur(mot, candidats) {
  let score = 0;
  const marge = tolerance(mot);
  for (const c of candidats) {
    if (c === mot) return EXACT;
    if (mot.length >= 2 && c.startsWith(mot)) score = Math.max(score, DEBUT);
    else if (!score && marge && Math.abs(c.length - mot.length) <= marge && distance(mot, c) <= marge) score = PROCHE;
  }
  return score;
}

// Renvoie les fiches qui correspondent à tous les mots de la requête, les meilleures d'abord,
// et, quand un mot semble mal écrit, les noms ou titres auxquels la personne pensait sans doute.
export function chercher(requete, catalogue) {
  const demandes = normaliser(requete).split(' ').filter(Boolean);
  if (!demandes.length) return { resultats: [], suggestions: [] };
  const index = catalogue.map(indexer);

  const resultats = index
    .map((entree, rang) => {
      const scores = demandes.map((m) => meilleur(m, entree.tous));
      return { entree, rang, score: scores.every(Boolean) ? scores.reduce((a, b) => a + b, 0) : 0 };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.rang - b.rang)
    .map((r) => r.entree.fiche);

  // Un mot est « mal écrit » s'il ne commence aucun mot du catalogue mais en frôle un.
  const suggestions = [];
  for (const mot of demandes) {
    if (index.some((e) => meilleur(mot, e.tous) >= DEBUT)) continue;
    for (const e of index) {
      const propose = meilleur(mot, e.nom) ? e.fiche.artiste : meilleur(mot, e.reste) ? e.fiche.titre : null;
      if (propose && !suggestions.includes(propose)) suggestions.push(propose);
    }
  }
  return { resultats, suggestions: suggestions.slice(0, 3) };
}
