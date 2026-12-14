// Après la reconnaissance d'une photo : quelle fiche Wikidata correspond vraiment à l'œuvre reconnue ?
// Un titre générique (« Portrait de l'artiste ») ramène souvent une autre œuvre du même peintre :
// on n'accepte une fiche que si l'artiste et l'année concordent, et on préfère celle du bon musée.
import { normaliser } from './recherche.js';

const VIDES = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'un', 'une', 'et', 'a', 'au', 'aux', 'en', 'the', 'of', 'van', 'von', 'museum', 'musee', 'museo', 'national', 'gallery', 'galerie', 'art', 'portrait']);
const mots = (texte) => normaliser(texte || '').split(' ').filter((m) => m.length > 1 && !VIDES.has(m));
const annee = (texte) => Number(/\d{4}/.exec(texte || '')?.[0]) || null;
const communs = (a, b) => { const B = new Set(mots(b)); return mots(a).filter((m) => B.has(m)).length; };

// Recherches à lancer, de la plus précise à la plus large, sans les précisions entre parenthèses.
export function recherchesPour(r) {
  const net = (t) => (t || '').replace(/\s*\([^)]*\)/g, '').trim();
  return [...new Set([`${r.artiste} ${net(r.titre)}`, r.titreOriginal && `${r.artiste} ${net(r.titreOriginal)}`, net(r.titre)].filter(Boolean))];
}

export function choisirFiche(r, resultats) {
  const an = annee(r.date);
  let meilleure = null; let score = -1;
  for (const f of resultats) {
    if (!communs(r.artiste, f.artiste)) continue; // un autre artiste : jamais
    const anF = annee(f.date);
    const flou = /vers|v\.|ca\.|ann[ée]es|[-–]/i.test(`${r.date} ${f.date}`) ? 1 : 0;
    if (an && anF && Math.abs(an - anF) > flou) continue; // une autre année : une autre œuvre
    const s = (r.lieu && communs(r.lieu, f.lieu) ? 2 : 0) + Math.min(2, communs(r.titre, f.titre) + communs(r.titreOriginal, f.titre)) + (an && anF ? 1 : 0);
    if (s > score) { meilleure = f; score = s; }
  }
  return meilleure;
}
