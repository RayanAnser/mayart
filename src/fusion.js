// Fusion de deux copies du carnet (les données d'une personne), pour la synchronisation entre appareils.
// Pure et symétrique : fusionner(a, b) et fusionner(b, a) donnent le même résultat, et rien n'est jamais perdu
// par simple écrasement. Chaque élément est tranché à part :
// - état de révision d'une œuvre : la révision la plus récente l'emporte ;
// - journal des notes : la réunion des deux, sans doublon ;
// - œuvres ajoutées, tags, commentaires, corrections : la modification la plus récente (`maj`) l'emporte ;
// - suppressions : gardées en mémoire (`effacees`) pour qu'une œuvre supprimée ici ne revienne pas de là-bas.

// Écriture canonique (clés triées) : deux copies au même contenu s'écrivent pareil, quel que soit l'ordre de leurs clés.
const texte = (v) => JSON.stringify(v, (cle, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)) ?? '';
// À dates égales, un choix qui ne dépend pas de l'ordre des arguments.
const stable = (a, b) => (texte(a) <= texte(b) ? a : b);

function etatLePlusRecent(a, b) {
  if (!a || !b) return a || b;
  const cle = (e) => [e.last_review ?? -1, e.reps ?? 0, -(e.due ?? 0)];
  const [x, y] = [cle(a), cle(b)];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i] ? a : b;
  return stable(a, b);
}

// Dictionnaire { id: valeur } daté par `maj[prefixe:id]` : la date la plus récente l'emporte.
function fusionDatee(prefixe, a, b, majA, majB, maj) {
  const sortie = {};
  for (const id of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const cle = `${prefixe}:${id}`;
    const [ta, tb] = [majA[cle] || 0, majB[cle] || 0];
    const dansA = a && id in a; const dansB = b && id in b;
    let valeur;
    if (ta !== tb) valeur = ta > tb ? (dansA ? a[id] : undefined) : (dansB ? b[id] : undefined);
    else valeur = dansA && dansB ? stable(a[id], b[id]) : dansA ? a[id] : b[id];
    if (valeur !== undefined) sortie[id] = valeur;
    if (Math.max(ta, tb)) maj[cle] = Math.max(ta, tb);
  }
  return sortie;
}

export function fusionner(a, b) {
  if (!a || !b) return a || b;
  const majA = a.maj || {}; const majB = b.maj || {};
  const maj = {};

  // Suppressions d'œuvres ajoutées : la plus récente des deux dates.
  const effacees = {};
  for (const [id, t] of [...Object.entries(a.effacees || {}), ...Object.entries(b.effacees || {})]) effacees[id] = Math.max(effacees[id] || 0, t);

  // Œuvres ajoutées : par identifiant, la fiche la plus récemment modifiée ; l'ordre d'ajout est gardé.
  const parId = new Map();
  for (const c of [...(a.ajoutees || []), ...(b.ajoutees || [])]) {
    const deja = parId.get(c.id);
    if (!deja) parId.set(c.id, c);
    else if ((c.maj || 0) !== (deja.maj || 0)) parId.set(c.id, (c.maj || 0) > (deja.maj || 0) ? c : deja);
    else parId.set(c.id, stable(c, deja));
  }
  const ajoutees = [...parId.values()].filter((c) => !(effacees[c.id] >= (c.maj || 0) && effacees[c.id] > 0))
    .sort((x, y) => (x.cree || 0) - (y.cree || 0) || String(x.id).localeCompare(String(y.id)));
  // Une œuvre rajoutée après sa suppression vit : sa trace de suppression n'a plus lieu d'être.
  for (const c of ajoutees) delete effacees[c.id];

  const supprimees = [...new Set([...(a.supprimees || []), ...(b.supprimees || [])])].sort();
  const partie = (id) => supprimees.includes(id) || id in effacees;

  const etats = {};
  for (const id of new Set([...Object.keys(a.etats || {}), ...Object.keys(b.etats || {})])) {
    if (!partie(id)) etats[id] = etatLePlusRecent(a.etats?.[id], b.etats?.[id]);
  }

  const notes = new Map();
  for (const n of [...(a.journal || []), ...(b.journal || [])]) notes.set(`${n.id}|${n.date}`, n);
  const journal = [...notes.values()].sort((x, y) => x.date - y.date || String(x.id).localeCompare(String(y.id)));

  const sansParties = (d) => Object.fromEntries(Object.entries(d).filter(([id]) => !partie(id)));
  const tags = sansParties(fusionDatee('tags', a.tags, b.tags, majA, majB, maj));
  const commentaires = sansParties(fusionDatee('commentaires', a.commentaires, b.commentaires, majA, majB, maj));
  const modifiees = sansParties(fusionDatee('modifiees', a.modifiees, b.modifiees, majA, majB, maj));

  // Images : seule leur date voyage ici, l'image elle-même suit à part.
  const imagesMaj = {};
  for (const [id, t] of [...Object.entries(a.imagesMaj || {}), ...Object.entries(b.imagesMaj || {})]) if (!partie(id)) imagesMaj[id] = Math.max(imagesMaj[id] || 0, t);

  const [ja, jb] = [a.jour, b.jour];
  let jour = ja || jb;
  if (ja && jb) {
    jour = ja.date === jb.date ? { date: ja.date, nouvelles: Math.max(ja.nouvelles, jb.nouvelles), revisions: Math.max(ja.revisions, jb.revisions) }
      : (ja.date > jb.date ? ja : jb);
  }
  const [ra, rb] = [majA.reglages || 0, majB.reglages || 0];
  const reglages = ra !== rb ? (ra > rb ? a.reglages : b.reglages) : stable(a.reglages, b.reglages);
  if (Math.max(ra, rb)) maj.reglages = Math.max(ra, rb);

  return {
    version: Math.max(a.version || 1, b.version || 1),
    etats, ajoutees, supprimees, effacees, tags, commentaires, modifiees, imagesMaj, journal, jour, reglages, maj,
    seancesFaites: Math.max(a.seancesFaites || 0, b.seancesFaites || 0),
    conseilVu: Boolean(a.conseilVu || b.conseilVu),
  };
}

// Ce qui part vers le serveur : tout le carnet, sauf les images (envoyées une à une) et ce qui ne regarde que cet appareil.
export function pourEnvoi(d) {
  const reste = { ...d }; delete reste.images;
  return fusionner(reste, reste);
}
export const identiques = (a, b) => texte(fusionner(a, a)) === texte(fusionner(b, b));
