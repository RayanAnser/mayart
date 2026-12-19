// Tags d'une œuvre. Les tags automatiques sont déduits de la fiche, jamais inventés :
// si la fiche change, ils changent avec elle. Les tags ajoutés ou retirés à la main sont gardés à part.

const ROMAINS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];
const MEDIUMS = ['huile', 'pastel', 'acrylique', 'tempera', 'aquarelle', 'gouache', 'fusain', 'encre', 'photographie', 'collage', 'sérigraphie',
  'fresque', 'mosaïque', 'tapisserie', 'vidéo', 'installation', 'performance', 'néon'];
// Supports et matériaux : ce sur quoi, ou ce en quoi, l'œuvre est faite. Sert aussi au filtre « Support » du mur.
export const SUPPORTS = ['toile', 'panneau', 'bois', 'papier', 'carton', 'cuivre', 'bronze', 'marbre', 'pierre', 'plâtre', 'terre cuite', 'céramique',
  'acier', 'fer', 'aluminium', 'verre', 'résine', 'plastique', 'textile', 'tissu', 'béton', 'parchemin', 'ivoire', 'cire'];
const ENSEMBLES = ['diptyque', 'triptyque', 'polyptyque'];
export const GRAND_FORMAT_CM = 200;
export const PETIT_FORMAT_CM = 40;

export function nettoyerTag(t) { return String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 40); }
export function memeTag(a, b) { return a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0; }

// 1433 appartient au XVe siècle, 1500 aussi, 1501 au XVIe.
export function siecle(date) {
  const m = /\b(1[0-9]{3}|20[0-9]{2})\b/.exec(String(date ?? ''));
  if (!m) return null;
  const s = Math.ceil(Number(m[1]) / 100);
  return ROMAINS[s] ? `${ROMAINS[s]}e siècle` : null;
}

export function tagsAuto(c) {
  const tags = [];
  const ajouter = (t) => { if (t && !tags.some((x) => memeTag(x, t))) tags.push(t); };
  if (c.artiste) ajouter(c.artiste);
  ajouter(siecle(c.date));
  const technique = String(c.technique ?? '').toLowerCase();
  for (const mot of [...MEDIUMS, ...SUPPORTS, ...ENSEMBLES]) if (new RegExp(`(^|[^a-zà-ÿ])${mot}`).test(technique)) ajouter(mot);
  if (c.forme === 'tondo') ajouter('tondo');
  const plusGrand = Math.max(c.h || 0, c.l || 0, c.p || 0, c.diam || 0);
  if (plusGrand >= GRAND_FORMAT_CM) ajouter('grand format');
  else if (plusGrand > 0 && plusGrand <= PETIT_FORMAT_CM) ajouter('petit format');
  const lieu = String(c.lieu ?? '');
  if (lieu.includes(',')) ajouter(lieu.split(',')[0].trim());
  return tags;
}

// perso = { ajoutes: [...], retires: [...] } : ce que la personne a changé à la main.
export function tagsEffectifs(c, perso = {}) {
  const retires = perso.retires || [];
  const tags = tagsAuto(c).filter((t) => !retires.some((r) => memeTag(r, t)));
  for (const a of perso.ajoutes || []) if (!tags.some((t) => memeTag(t, a))) tags.push(a);
  return tags;
}

export function ajouterTag(perso, brut, c) {
  const t = nettoyerTag(brut);
  if (!t) return perso;
  const suivant = { ajoutes: [...(perso.ajoutes || [])], retires: (perso.retires || []).filter((r) => !memeTag(r, t)) };
  if (!tagsEffectifs(c, suivant).some((x) => memeTag(x, t))) suivant.ajoutes.push(t);
  return suivant;
}

export function retirerTag(perso, t, c) {
  const ajoutes = (perso.ajoutes || []).filter((a) => !memeTag(a, t));
  const retires = [...(perso.retires || [])];
  if (tagsAuto(c).some((x) => memeTag(x, t)) && !retires.some((r) => memeTag(r, t))) retires.push(t);
  return { ajoutes, retires };
}

// Le support d'une œuvre pour le filtre du mur : le premier support ou matériau nommé dans la technique.
export function supportDe(c) {
  const technique = String(c.technique ?? '').toLowerCase();
  return SUPPORTS.find((mot) => new RegExp(`(^|[^a-zà-ÿ])${mot}`).test(technique)) || null;
}

// Notions que l'on peut lire dans un titre : un tag n'est proposé que si le mot y figure vraiment.
const NOTIONS = [
  [/auto[- ]?portrait|self[- ]?portrait/i, 'autoportrait'], [/\bportrait/i, 'portrait'], [/miroir|mirror/i, 'miroir'], [/atelier|studio/i, 'atelier'],
  [/allégorie|allegory/i, 'allégorie'], [/palette/i, 'palette'], [/chevalet/i, 'chevalet'], [/\bnue?s?\b|\bnude/i, 'nu'],
  [/nature morte|still life/i, 'nature morte'], [/paysage|landscape/i, 'paysage'], [/étude|study/i, 'étude'], [/vanité|vanitas/i, 'vanité'],
];
const pareil = (a, b) => memeTag(String(a ?? ''), String(b ?? ''));

// Tags proposés pour une œuvre, les plus proches d'elle d'abord, jamais ceux qu'elle porte déjà :
// 1. ce que sa fiche web dit d'elle (type d'œuvre, genre, mouvement, sujets représentés), dans `c.suggestions` ;
// 2. les notions lisibles dans son titre ;
// 3. les tags que la personne a posés à la main sur des œuvres voisines : même artiste, puis même catégorie,
//    puis même siècle. Les tags automatiques des autres œuvres (leur artiste, leur ville) ne sont jamais proposés.
// `autres` : [{ carte, ajoutes }] pour le reste du mur.
export function tagsSuggeres(c, portes, autres = [], maximum = 8) {
  const propositions = [];
  const proposer = (t) => {
    const tag = nettoyerTag(t);
    if (tag && !portes.some((x) => memeTag(x, tag)) && !propositions.some((x) => memeTag(x, tag))) propositions.push(tag);
  };
  for (const t of c.suggestions || []) proposer(t);
  const titre = `${c.titre ?? ''} ${c.titreAlt ?? ''}`;
  for (const [motif, tag] of NOTIONS) if (motif.test(titre)) proposer(tag);
  const proximite = (o) => (c.artiste && pareil(o.artiste, c.artiste) ? 3 : 0) + (c.question && o.question === c.question ? 2 : 0) + (siecle(c.date) && siecle(o.date) === siecle(c.date) ? 1 : 0);
  const voisins = new Map();
  for (const { carte, ajoutes } of autres) {
    if (carte.id === c.id) continue;
    for (const t of ajoutes || []) {
      const cle = t.toLocaleLowerCase('fr');
      const v = voisins.get(cle) || { tag: t, score: 0, fois: 0 };
      v.score = Math.max(v.score, proximite(carte)); v.fois += 1;
      voisins.set(cle, v);
    }
  }
  [...voisins.values()].sort((a, b) => b.score - a.score || b.fois - a.fois || a.tag.localeCompare(b.tag, 'fr')).forEach((v) => proposer(v.tag));
  return propositions.slice(0, maximum);
}
