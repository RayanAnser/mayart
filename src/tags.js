// Tags d'une œuvre. Les tags automatiques sont déduits de la fiche, jamais inventés :
// si la fiche change, ils changent avec elle. Les tags ajoutés ou retirés à la main sont gardés à part.

const ROMAINS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];
const MEDIUMS = ['huile', 'pastel', 'acrylique', 'tempera', 'aquarelle', 'gouache', 'fusain', 'encre', 'photographie', 'collage', 'sérigraphie'];
const SUPPORTS = ['toile', 'panneau', 'bois', 'papier', 'carton', 'cuivre'];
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
  const plusGrand = Math.max(c.h || 0, c.l || 0, c.diam || 0);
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
