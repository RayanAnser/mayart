import { CARTES, QUESTIONS, NOMS_COURTS, categorieProposee } from './cards.js';
import { CATALOGUE } from './catalogue.js';
import { chercher, normaliser } from './recherche.js';
import { composerQuiz, composerQuizLibre, juger, TYPES } from './quiz.js';
import { creerPlanificateur, estNeuve, estEnApprentissage, finDeJournee, libelleIntervalle } from './scheduler.js';
import { chercherSurLeWeb, telecharger, completerDimensions, imagesProposees } from './web.js';
import { MUSEES, appliquerReleve } from './musees.js';
import { choisirFiche, recherchesPour } from './photo.js';
import { lireImages, garderImage, oublierImage } from './images.js';
import { charger, enregistrer as ecrire, rangerLesImagesAPart } from './store.js';
import { tagsEffectifs, ajouterTag, retirerTag, memeTag, nettoyerTag, tagsSuggeres, supportDe } from './tags.js';
import { synchroniser, lireReglage } from './synchro.js';

const SECONDES_PAR_CARTE = 22;
const DUREE_ANNULER = 6000;
const TAILLE_HASARD = 10;
const TAILLE_QUIZ = 10;
const DELAI_WEB = 400; // attendre la fin de la frappe avant d'interroger le web
const PATIENCE_WEB = 8000;
const LIBELLES = { revoir: 'À revoir', difficile: 'Difficile', su: 'Su', facile: 'Facile' };
const racine = document.getElementById('app');
const annonce = document.getElementById('annonce');

let donnees = charger();
// Chaque enregistrement sur l'appareil est suivi, un peu plus tard, d'une mise en commun avec les autres appareils.
function enregistrer(d) { const fait = ecrire(d); prevoirSynchro(); return fait; }
let plan = creerPlanificateur(donnees.reglages);
let filtre = 'tout'; // catégorie choisie en haut du mur
let rechercheMur = ''; // barre de recherche du mur
const filtres = { ordre: 'ancien', supports: new Set() }; // feuille « Filtrer » : ordre par date ('ancien' par défaut | 'recent') et supports
let vue = { nom: 'mur' };
let derniereNote = null; // pour « Annuler »
let minuterieToast = null;
let minuterieAnnuler = null;
// Les tags ne sont calculés que lorsqu'on les demande (feuille de tags, révision par tag), puis gardés en mémoire.
const cacheTags = new Map();

// ---------- Données ----------
// Ordre du mur (Rayan, 21 déc.) : par date de création de l'œuvre, de la plus ancienne à la plus récente.
// Les œuvres sans date lisible viennent à la fin ; à date égale, par artiste puis par titre.
function ordreDeBase() {
  return [...cartesDeDepart(), ...donnees.ajoutees].sort((a, b) => annee(a) - annee(b)
    || (a.artiste || '').localeCompare(b.artiste || '', 'fr') || (a.titre || '').localeCompare(b.titre || '', 'fr'));
}
// Une œuvre de départ corrigée par la personne : la fiche d'origine, recouverte par ses corrections.
function cartesDeDepart() {
  return CARTES.filter((c) => !donnees.supprimees.includes(c.id)).map((c) => (donnees.modifiees[c.id] ? { ...c, ...donnees.modifiees[c.id] } : c));
}
// Date de dernière modification d'un élément du carnet, pour la synchronisation entre appareils.
function marquer(cle) { donnees.maj[cle] = Date.now(); }
// Mode Programme : la question du programme, puis la date de l'œuvre.
function ordreDuProgramme() {
  const rangs = Object.keys(QUESTIONS);
  const rang = (c) => { const r = rangs.indexOf(c.question); return r < 0 ? rangs.length : r; };
  return [...toutesLesCartes()].sort((x, y) => rang(x) - rang(y) || annee(x) - annee(y) || x.titre.localeCompare(y.titre, 'fr'));
}
function toutesLesCartes() { return [...cartesDeDepart(), ...donnees.ajoutees]; }
function carte(id) { return toutesLesCartes().find((c) => c.id === id); }
function imageDe(c) {
  const perso = donnees.images[c.id] || imagesDeSession[c.id];
  if (perso) return perso;
  return c.image ? { src: c.image, ratio: c.ratio } : null;
}
// Les images ajoutées vont dans IndexedDB. Si le navigateur le refuse, elles restent avec le reste dans
// localStorage ; et si celui-ci est plein, l'image ne vit que le temps de la visite, sans bloquer
// l'enregistrement des notes.
const imagesDeSession = {};
let baseImages = false;
async function chargerImages() {
  const gardees = await lireImages();
  const anciennes = Object.entries(donnees.images).filter(([id]) => !gardees[id]);
  await Promise.all(anciennes.map(([id, image]) => garderImage(id, image)));
  donnees.images = { ...donnees.images, ...gardees };
  baseImages = true;
  rangerLesImagesAPart(true);
  // Images gardées avant la synchronisation : elles reçoivent une date, pour partir vers les autres appareils.
  let datees = false;
  for (const [id, image] of Object.entries(donnees.images)) if (!donnees.imagesMaj[id]) { donnees.imagesMaj[id] = image.maj || 1; datees = true; }
  if (anciennes.length || datees) enregistrer(donnees);
}
async function garderImageDe(id, image) {
  image.maj = Date.now();
  donnees.images[id] = image;
  donnees.imagesMaj[id] = image.maj;
  if (baseImages) {
    // La date de l'image part avec le carnet : c'est elle qui dit aux autres appareils qu'il y a une image à prendre.
    try { await garderImage(id, image); enregistrer(donnees); return true; } catch { return false; }
  }
  if (enregistrer(donnees)) return true;
  delete donnees.images[id];
  imagesDeSession[id] = image;
  enregistrer(donnees);
  return false;
}
function avecImage() { return toutesLesCartes().filter((c) => imageDe(c)); }
function etatDe(c) { return donnees.etats[c.id] || (donnees.etats[c.id] = plan.etatNeuf(new Date())); }
function revisables() { return avecImage().map((c) => ({ id: c.id, etat: etatDe(c) })); }
function fileDuJour() { return plan.fileDuJour(revisables(), new Date(), donnees.jour); }
function estDuJour(id, file = fileDuJour()) { return file.cartes.some((f) => f.id === id); }
function minutesPour(n) { return Math.max(1, Math.round((n * SECONDES_PAR_CARTE) / 60)); }
// Année de création lue dans la date de la fiche : « 1433 », « vers 1665-1669 », « années 1840 », « 1er août 1956 »
// (l'année est le nombre de 3 ou 4 chiffres), ou « XVIIe siècle » (début du siècle). Sans date : 9999, à la fin.
const ROMAINS = { I: 1, V: 5, X: 10, L: 50 };
function annee(c) {
  const date = String(c.date ?? '');
  const an = /(?<![\d,.])(\d{3,4})(?![\d,.]|\s*(?:x|×|cm))/.exec(date)?.[1];
  if (an) return Number(an);
  const siecle = /\b([IVXL]+)e\s+si[eè]cle/i.exec(date)?.[1]?.toUpperCase();
  if (siecle) {
    const n = [...siecle].reduce((t, l, i, t2) => t + (ROMAINS[l] < (ROMAINS[t2[i + 1]] || 0) ? -ROMAINS[l] : ROMAINS[l]), 0);
    return (n - 1) * 100;
  }
  return 9999;
}
// Une œuvre est dans une rubrique si c'est sa catégorie, ou si l'un de ses tags la nomme, même en partie
// (« art contemporain » → Contemporain, « autoportraits » → Autoportrait, « monde de l'art » → Mondes de l'art).
const MOTIFS_RUBRIQUES = Object.fromEntries(Object.entries(NOMS_COURTS).map(([id, nom]) => {
  const mots = normaliser(nom).split(' ').map((m) => m.replace(/s$/, ''));
  return [id, new RegExp(`\\b${mots.map((m, i) => (i < mots.length - 1 ? `${m}s?` : m)).join(' ')}`)];
}));
function dansRubrique(c, id) {
  return id === 'tout' || c.question === id || tagsDe(c).some((t) => MOTIFS_RUBRIQUES[id]?.test(normaliser(t)));
}
function tagsDe(c) {
  if (!cacheTags.has(c.id)) cacheTags.set(c.id, tagsEffectifs(c, donnees.tags[c.id]));
  return cacheTags.get(c.id);
}
function tousLesTags() {
  const compte = new Map();
  for (const c of avecImage()) for (const t of tagsDe(c)) compte.set(t, (compte.get(t) || 0) + 1);
  return [...compte.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'fr'));
}

function melanger(liste) {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- Outils d'affichage ----------
const ech = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fr = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const mouvementReduit = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function dimensions(c) {
  // Hauteur × largeur × profondeur, dans cet ordre ; une mesure seule est nommée.
  if (c.diam) return `diam. ${fr(c.diam)}${c.p ? ` × prof. ${fr(c.p)}` : ''} cm`;
  const mesures = [c.h, c.l, c.p].filter(Boolean);
  if (c.h && c.l) return `${mesures.map(fr).join(' × ')} cm`;
  const seules = [c.h && `h. ${fr(c.h)}`, c.l && `l. ${fr(c.l)}`, c.p && `prof. ${fr(c.p)}`].filter(Boolean);
  return seules.length ? `${seules.join(' × ')} cm` : 'À renseigner';
}
function dire(texte) { annonce.textContent = ''; requestAnimationFrame(() => { annonce.textContent = texte.replaceAll("'", '’'); }); }
function quand(echeance) {
  const reste = echeance - Date.now();
  if (echeance <= finDeJournee(new Date())) return 'aujourd\'hui';
  if (echeance <= finDeJournee(new Date(Date.now() + 86400000))) return 'demain';
  return `dans ${libelleIntervalle(reste)}`;
}
const trait = (taille, chemin, epaisseur = 1.7) => `<svg width="${taille}" height="${taille}" viewBox="0 0 ${taille} ${taille}" aria-hidden="true"><path d="${chemin}" stroke="currentColor" stroke-width="${epaisseur}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// Clins d'œil pour Maya : l'olive verte farcie au piment, le piment, le verre de jus de cornichon.
const OLIVE = (classe = 'olive') => `<svg class="${classe}" viewBox="0 0 24 16" aria-hidden="true"><ellipse cx="11" cy="8" rx="10" ry="7" fill="#6F8F2C" stroke="#3E5216" stroke-width="1.2"/><ellipse cx="18.2" cy="8" rx="2.9" ry="3.3" fill="#D8352A" stroke="#8E1C15" stroke-width=".8"/><ellipse cx="7.5" cy="4.6" rx="3.2" ry="1.3" fill="#fff" opacity=".35"/></svg>`;
const PIMENT = '<svg class="piment" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 6.5c2.5.5 4 2.8 3.4 5.6-1 4.8-7.6 9.1-14.4 8.6-.9-.1-1-1.2-.2-1.5 4.8-1.7 7.4-5.6 8.4-9.8.4-1.9 1.4-3.2 2.8-2.9z" fill="currentColor"/><path d="M15.6 6.6c.2-1.8 1.2-3.3 3-4.1" stroke="#2F6B2A" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';
const VERRE = '<svg class="verre" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12l-1.6 17.2a1 1 0 0 1-1 .8H8.6a1 1 0 0 1-1-.8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 9.5h10l-1.1 10.3H8.1z" fill="#B9CC6A"/><ellipse cx="12" cy="13.5" rx="1.6" ry="3.4" fill="#5E7A22" transform="rotate(-20 12 13.5)"/></svg>';
const ICONES = {
  croix: trait(18, 'M3 3l12 12M15 3L3 15', 1.8),
  partager: trait(16, 'M8 10V2M5 4.5L8 1.5l3 3M4 7H3v7.5h10V7h-1', 1.5),
  appareil: trait(22, 'M3 7.5A1.5 1.5 0 0 1 4.5 6h2.7l1.6-2.2h4.4L14.8 6h2.7A1.5 1.5 0 0 1 19 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 3 16.5zM11 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z'),
  filtre: trait(22, 'M3 6h16M6 11h10M9 16h4', 1.9),
  loupe: trait(18, 'M8 13.5A5.5 5.5 0 1 0 8 2.5a5.5 5.5 0 0 0 0 11zM12 12l4 4', 1.7),
  crayon: trait(20, 'M4 16l.8-3.4L13.6 3.8a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2L7.4 15.2zM12.4 5l2.6 2.6'),
  bulle: trait(16, 'M2.5 3.5h11v7.5H8l-3 2.5V11H2.5z', 1.5),
  appareils: trait(20, 'M2.5 4h10v7h-10zM5.5 14h4M14 7h3.5v9H14z', 1.5),
  corbeille: trait(20, 'M3.5 5.5h13M8 5.5v-2h4v2M5.5 5.5l.8 11h7.4l.8-11M8.5 8.5v5M11.5 8.5v5'),
  petiteCroix: trait(12, 'M2 2l8 8M10 2l-8 8', 1.6),
  coche: trait(14, 'M2 7.5l3.5 3.5L12 3.5', 1.8),
  plus: trait(22, 'M11 3v16M3 11h16', 2.2),
  plein: trait(20, 'M3 7.5V3h4.5M12.5 3H17v4.5M17 12.5V17h-4.5M7.5 17H3v-4.5'),
  gauche: trait(20, 'M12.5 4l-6 6 6 6', 1.8),
  droite: trait(20, 'M7.5 4l6 6-6 6', 1.8),
  annuler: trait(18, 'M6.5 3L3 6.5 6.5 10M3 6.5h7.5a4.5 4.5 0 010 9H7'),
  tag: trait(14, 'M1.5 1.5h5l6 6-5 5-6-6zM4.4 4.4h.01', 1.5),
  image: trait(22, 'M3 4h16v14H3zM3 14l4.5-4.5 4 4 3-3L19 15M14 8h.01', 1.5),
  doute: '<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.5l6 10.5H1z" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M7 5.5v3M7 10v.6" stroke="currentColor" stroke-width="1.4"/></svg>',
};

function navigation(actif) {
  const lien = (nom, texte) => `<a href="#${nom}" ${actif === nom ? 'aria-current="page"' : ''}>${texte}</a>`;
  return `<nav class="nav" aria-label="Navigation principale">${lien('mur', 'Mur')}
    <a href="#ajouter" class="nav-plus" aria-label="Ajouter une œuvre" ${actif === 'ajouter' ? 'aria-current="page"' : ''}>${ICONES.plus}</a>
    ${lien('revisions', 'Révisions')}</nav>`;
}

// ---------- Où on en était ----------
// Un rechargement (bouton du navigateur, « Recharger l'app », mise à jour, app rouverte) rend la même page :
// la rubrique, la recherche, les filtres et la position dans le mur, ou l'œuvre feuilletée. Gardé sur l'appareil,
// pas dans la base commune : chacun garde sa place.
const CLE_PLACE = 'mayart-place';
function garderPlace() {
  try {
    localStorage.setItem(CLE_PLACE, JSON.stringify({
      filtre, rechercheMur, ordre: filtres.ordre, supports: [...filtres.supports],
      page: ['mur', 'revisions', 'ajouter'].includes(vue.nom) ? vue.nom : vue.nom === 'carte' && vue.mode === 'feuilleter' ? 'carte' : 'mur',
      carte: vue.nom === 'carte' && vue.mode === 'feuilleter' ? vue.id : null,
      defilement: vue.nom === 'mur' ? Math.round(window.scrollY) : (lirePlace().defilement || 0),
    }));
  } catch { /* stockage plein ou refusé : on repartira du mur */ }
}
function lirePlace() { try { return JSON.parse(localStorage.getItem(CLE_PLACE)) || {}; } catch { return {}; } }
function reprendrePlace() {
  const p = lirePlace();
  if (p.filtre === 'tout' || NOMS_COURTS[p.filtre]) filtre = p.filtre;
  if (typeof p.rechercheMur === 'string') rechercheMur = p.rechercheMur;
  if (p.ordre === 'ancien' || p.ordre === 'recent') filtres.ordre = p.ordre;
  if (Array.isArray(p.supports)) p.supports.forEach((x) => filtres.supports.add(String(x)));
  return p;
}
let minuterieDefilement = null;
window.addEventListener('scroll', () => { if (vue.nom !== 'mur') return; clearTimeout(minuterieDefilement); minuterieDefilement = setTimeout(garderPlace, 250); }, { passive: true });

function afficher() {
  document.querySelector('.feuille')?.remove();
  const rendu = { mur: vueMur, carte: vueCarte, fin: vueFin, revisions: vueRevisions, quiz: vueQuiz, ajouter: vueAjouter, confirmer: vueConfirmer, validation: vueValidation, reconnaissance: vueReconnaissance }[vue.nom];
  racine.innerHTML = rendu();
  racine.dataset.vue = vue.nom;
  if (vue.nom === 'mur') caler();
  garderPlace();
  apostrophes(racine);
  const cible = racine.querySelector('[data-focus]');
  if (cible) cible.focus({ preventScroll: true });
  if (vue.nom !== 'carte') window.scrollTo(0, 0);
}
// Apostrophes typographiques dans tout le texte affiché, sans toucher aux champs de saisie.
function apostrophes(noeud) {
  const marche = document.createTreeWalker(noeud, NodeFilter.SHOW_TEXT);
  for (let t = marche.nextNode(); t; t = marche.nextNode()) if (t.nodeValue.includes("'")) t.nodeValue = t.nodeValue.replaceAll("'", '’');
}
function adresse(h) { try { history.replaceState(history.state, '', h); } catch { /* cadre sans historique : la vue change quand même */ } }
function aller(nouvelle) {
  if (nouvelle.nom === 'ajouter' && vue.nom !== 'ajouter') reprendreLeWeb();
  vue = nouvelle;
  const onglet = { mur: '#mur', revisions: '#revisions', ajouter: '#ajouter' }[vue.nom];
  if (onglet && location.hash !== onglet && !(onglet === '#mur' && !location.hash)) adresse(onglet);
  afficher();
}

// ---------- Mur d'œuvres ----------
// Ce que le mur montre : la catégorie choisie, puis la recherche, puis les filtres (date, support).
function texteCherchable(c) {
  return normaliser([c.artiste, c.titre, c.titreAlt, c.date, c.technique, c.lieu, donnees.commentaires[c.id], ...tagsDe(c)].filter(Boolean).join(' '));
}
function selection() {
  const mots = normaliser(rechercheMur).split(' ').filter(Boolean);
  let liste = ordreDeBase().filter((c) => dansRubrique(c, filtre));
  if (mots.length) {
    // Les mots exacts d'abord ; si aucun, la recherche tolère une faute de frappe sur l'artiste, le titre, la date ou le lieu.
    const exactes = liste.filter((c) => { const t = texteCherchable(c); return mots.every((m) => t.includes(m)); });
    liste = exactes.length ? exactes : (() => { const proches = new Set(chercher(rechercheMur, liste).resultats.map((c) => c.id)); return liste.filter((c) => proches.has(c.id)); })();
  }
  if (filtres.supports.size) liste = liste.filter((c) => filtres.supports.has(supportDe(c) || 'Autre'));
  // Le mur est déjà du plus ancien au plus récent ; « Du plus récent » l'inverse, les œuvres sans date restant à la fin.
  if (filtres.ordre === 'recent') {
    liste = [...liste].sort((a, b) => { const x = annee(a), y = annee(b); return (x === 9999) - (y === 9999) || y - x; });
  }
  return liste;
}
const nombreDeFiltres = () => (filtres.ordre === 'recent' ? 1 : 0) + filtres.supports.size;
const effacerFiltres = () => { filtres.ordre = 'ancien'; filtres.supports.clear(); };
function corpsDuMur() {
  const file = fileDuJour();
  const n = file.cartes.length;
  const filtrees = selection();
  const cartes = filtrees.filter((c) => imageDe(c));
  const sans = filtrees.filter((c) => !imageDe(c));
  const tuiles = cartes.map((c) => {
    const img = imageDe(c);
    const du = estDuJour(c.id, file);
    return `<button type="button" class="tuile ${c.forme === 'tondo' ? 'tuile-tondo' : ''}" data-ouvrir="${c.id}" aria-label="${du ? 'À réviser aujourd\'hui. ' : ''}${ech(c.alt || `${c.artiste}, ${c.titre}`)}">
      <img src="${ech(img.src)}" alt="" loading="lazy" style="aspect-ratio:${img.ratio}">
      ${du ? `<span class="etiquette">${OLIVE()}du jour</span>` : ''}</button>`;
  }).join('');
  const cherche = rechercheMur.trim() || nombreDeFiltres();
  let info = '';
  if (cherche) {
    info = filtrees.length
      ? `<p class="info-mur" role="status">${pluriel(filtrees.length, 'œuvre')} sur ${toutesLesCartes().length}. <button type="button" class="lien" data-action="tout-montrer">Tout montrer</button></p>`
      : `<div class="mur-vide" role="status"><p>Aucune œuvre ne correspond${rechercheMur.trim() ? ` à « ${ech(rechercheMur.trim())} »` : ''}${nombreDeFiltres() ? ' avec ces filtres' : ''}.</p>
          <button type="button" class="secondaire" data-action="tout-montrer">Tout montrer</button></div>`;
  } else if (n === 0) {
    const prochaines = revisables().filter((f) => !estNeuve(f.etat)).map((f) => f.etat.due).sort((a, b) => a - b);
    info = `<p class="info-mur">Tout est revu pour aujourd'hui.${prochaines.length ? ` Prochaine œuvre ${quand(prochaines[0])}.` : ''}</p>`;
  } else if (file.reportees) {
    info = `<p class="info-mur">${file.reportees} œuvres en retard sont étalées sur les prochains jours.</p>`;
  } else if (!filtrees.length) {
    info = '<p class="info-mur">Aucune œuvre dans cette catégorie pour l\'instant. Une œuvre change de catégorie avec le crayon, en haut de sa carte.</p>';
  }
  // Une œuvre sans image : toucher sa ligne ouvre directement le choix de la photo.
  const sansImage = sans.length ? `<section class="sans-liste">
      <h2>En attente d'une image</h2>
      <p class="legende">Pas d'image trouvée pour ces œuvres. Enregistre une image depuis le web, puis touche la ligne pour la choisir : elle reste sur ton téléphone.</p>
      <ul class="lignes">${sans.map((c) => `<li><label class="ligne">
        <span class="ligne-vide" aria-hidden="true">${ICONES.image}</span>
        <span class="ligne-texte"><b>${ech(c.artiste)}</b><span>${ech(c.titre)}, ${ech(c.date)}</span></span>
        <span class="ligne-statut">Ajouter ma photo</span>
        <input type="file" accept="image/*" data-image="${c.id}" class="cache"></label>
        <a class="ligne-lien" href="${ech(rechercheDImages(c))}" target="_blank" rel="noopener">Chercher une image sur le web</a></li>`).join('')}</ul>
    </section>` : '';
  return `${info}${cartes.length ? `<div class="grille">${tuiles}</div>` : ''}${sansImage}`;
}
// Pendant la frappe, seul le corps du mur est redessiné : le champ garde le curseur.
// Mosaïque : chaque tuile couvre autant de rangs de 4 px que sa hauteur, plus l'écart. L'ordre du mur se lit
// ainsi ligne par ligne, de gauche à droite. Recalculé quand la largeur change (rotation, fenêtre, texte agrandi).
const RANG = 4;
let observateurGrille = null;
function caler() {
  const grille = racine.querySelector('.grille');
  if (!grille) return;
  const ecart = parseFloat(getComputedStyle(grille).columnGap) || 0;
  for (const t of grille.children) { t.style.gridRowEnd = ''; }
  const hauteurs = [...grille.children].map((t) => t.getBoundingClientRect().height);
  [...grille.children].forEach((t, i) => { t.style.gridRowEnd = `span ${Math.ceil((hauteurs[i] + ecart) / RANG)}`; });
  // Une image sans proportions connues ne prend sa hauteur qu'une fois chargée.
  for (const img of grille.querySelectorAll('img')) {
    if (!img.complete && !img.style.aspectRatio) img.addEventListener('load', () => { clearTimeout(caler.minuterie); caler.minuterie = setTimeout(caler, 50); }, { once: true });
  }
  if (typeof ResizeObserver === 'function') {
    observateurGrille?.disconnect();
    let largeur = grille.clientWidth;
    observateurGrille = new ResizeObserver(() => { if (grille.clientWidth !== largeur) { largeur = grille.clientWidth; caler(); } });
    observateurGrille.observe(grille);
  }
}
function majMur() {
  const corps = document.getElementById('mur-corps');
  if (!corps) return;
  corps.innerHTML = corpsDuMur();
  caler();
  garderPlace();
  apostrophes(corps);
  const bouton = racine.querySelector('[data-action="filtrer"]');
  if (bouton) bouton.outerHTML = boutonFiltre();
}
function boutonFiltre() {
  const n = nombreDeFiltres();
  return `<button type="button" class="icone icone-filtre" data-action="filtrer" aria-label="Filtrer les œuvres${n ? `, ${pluriel(n, 'filtre')} en place` : ''}">${ICONES.filtre}${n ? `<span class="pastille-nombre" aria-hidden="true">${n}</span>` : ''}</button>`;
}
// Sur iPhone, l'app ne s'ouvre en plein écran (sans la barre d'adresse) qu'une fois posée sur l'écran d'accueil
// depuis Safari. Aucun navigateur n'y propose l'installation de lui-même : on l'explique une fois.
const surIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function conseilIPhone() {
  if (!surIPhone() || installee() || donnees.conseilIPhoneVu) return '';
  const safari = !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  return `<aside class="conseil" aria-label="Installer Mayart">
      <p><b>Pour l'avoir en plein écran, sans barre d'adresse :</b> ${safari ? '' : 'ouvre cette page dans Safari, puis '}touche Partager <span aria-hidden="true">${ICONES.partager}</span>, puis « Sur l'écran d'accueil ». Ouvre ensuite Mayart depuis son icône.</p>
      <button type="button" class="icone" data-action="fermer-conseil" aria-label="Fermer ce conseil">${ICONES.croix}</button>
    </aside>`;
}
function vueMur() {
  const puce = (id, texte) => `<button type="button" class="puce" data-filtre="${id}" aria-pressed="${filtre === id}">${ech(texte)}</button>`;
  return `<main class="mur">
    <header class="mur-tete">
      <h1 class="marque">MAYART</h1>
      <div class="mur-actions">
        <label class="mur-recherche"><span class="cache">Chercher dans mes œuvres</span>${ICONES.loupe}
          <input type="search" data-recherche-mur value="${ech(rechercheMur)}" placeholder="Chercher" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
        ${boutonFiltre()}</div>
    </header>
    ${conseilIPhone()}
    <div class="puces" role="group" aria-label="Catégories">${puce('tout', 'Tout')}${Object.entries(NOMS_COURTS).map(([id, nom]) => puce(id, nom)).join('')}</div>
    <div id="mur-corps">${corpsDuMur()}</div>
  </main>
  <div class="bas">${navigation('mur')}${coteDuMur()}</div>`;
}
// Grand écran : catégories et filtres restent ouverts dans la colonne de gauche (sous la navigation).
// Sur téléphone, cette colonne n'est pas affichée : les puces et la feuille « Filtrer » font le même travail.
function coteDuMur() {
  const puce = (id, texte) => `<button type="button" class="puce puce-cote" data-filtre="${id}" aria-pressed="${filtre === id}">${ech(texte)}</button>`;
  return `<aside class="mur-cote" aria-label="Catégories et filtres">
    <fieldset class="filtre-groupe"><legend>Catégories</legend><div class="puces-cote">${puce('tout', 'Tout')}${Object.entries(NOMS_COURTS).map(([id, nom]) => puce(id, nom)).join('')}</div></fieldset>
    <div data-filtres-cote>${groupesFiltres()}</div>
  </aside>`;
}
function groupesFiltres(avecEffacer = true) {
  const dansLaCategorie = ordreDeBase().filter((c) => dansRubrique(c, filtre));
  const compter = (valeurDe) => { const m = new Map(); for (const c of dansLaCategorie) { const v = valeurDe(c); m.set(v, (m.get(v) || 0) + 1); } return m; };
  const parSupport = [...compter((c) => supportDe(c) || 'Autre')].sort((a, b) => (a[0] === 'Autre') - (b[0] === 'Autre') || b[1] - a[1] || a[0].localeCompare(b[0], 'fr'));
  const groupe = (nom, cle, valeurs) => `<fieldset class="filtre-groupe"><legend>${nom}</legend><div class="tags tags-edition">${valeurs.map(([v, n]) => `<button type="button" class="tag tag-bouton tag-filtre" data-filtrer="${cle}:${ech(v)}" aria-pressed="${filtres[cle].has(v)}">${ech(v === 'Autre' ? v : v.charAt(0).toUpperCase() + v.slice(1))}<span class="puce-nombre">${n}</span></button>`).join('')}</div></fieldset>`;
  return `<fieldset class="filtre-groupe"><legend>Date</legend><div class="tags tags-edition">${[['ancien', 'Du plus ancien'], ['recent', 'Du plus récent']].map(([v, nom]) => `<button type="button" class="tag tag-bouton tag-filtre" data-ordre="${v}" aria-pressed="${filtres.ordre === v}">${nom}</button>`).join('')}</div></fieldset>
      ${groupe('Support', 'supports', parSupport)}
      ${avecEffacer ? boutonEffacerFiltres() : ''}`;
}
const boutonEffacerFiltres = () => (nombreDeFiltres() ? '<button type="button" class="secondaire secondaire-discret" data-action="effacer-filtres">Effacer les filtres</button>' : '');
// Après un changement de filtre : la feuille (téléphone) ou la colonne (grand écran) se redessine, le focus reste.
function majFiltres(selecteur) {
  const dansLaCote = Boolean(document.activeElement?.closest('[data-filtres-cote]'));
  if (document.querySelector('.feuille')) feuilleFiltres();
  const cote = document.querySelector('[data-filtres-cote]');
  if (cote) { cote.innerHTML = groupesFiltres(); apostrophes(cote); }
  majMur();
  document.querySelector(`${dansLaCote ? '[data-filtres-cote]' : '.feuille'} ${selecteur}`)?.focus();
}
// Filtrer : pour l'instant un ordre par date (du plus ancien, du plus récent) et le support. D'autres critères viendront s'y ranger.
function feuilleFiltres() {
  let f = document.querySelector('.feuille');
  if (!f) { f = document.createElement('div'); f.className = 'feuille'; document.body.appendChild(f); }
  const n = selection().length;
  f.innerHTML = `<div class="feuille-fond" data-action="fermer-feuille"></div>
    <div class="feuille-corps" role="dialog" aria-modal="true" aria-labelledby="titre-feuille">
      <h2 id="titre-feuille" tabindex="-1">Filtrer</h2>
      ${groupesFiltres(false)}
      <button type="button" class="principal" data-action="fermer-feuille"><span>Voir ${n > 1 ? `les ${n} œuvres` : n === 1 ? 'l\'œuvre' : 'le mur'}</span></button>
      ${boutonEffacerFiltres()}
    </div>`;
  apostrophes(f);
}

// ---------- Carte : un seul objet, deux faces ----------
function fermerToast() { document.querySelector('.toast')?.remove(); clearTimeout(minuterieToast); }
const grandEcran = () => matchMedia('(min-width: 64em) and (hover: hover) and (pointer: fine)').matches;
function ouvrir(id) {
  fermerToast();
  if (estDuJour(id)) return demarrerSeance(id);
  // Sur ordinateur, en feuilletant, la fiche est visible tout de suite (elle montre aussi l'œuvre, avec ses cotes).
  return aller({ nom: 'carte', mode: 'feuilleter', id, face: grandEcran() ? 'verso' : 'recto' });
}
const seanceVide = () => ({ nom: 'carte', mode: 'seance', face: 'recto', debut: Date.now(), notes: { revoir: 0, difficile: 0, su: 0, facile: 0 }, revues: 0 });
// Séance du jour : la file vient du planificateur. `premiere` : l'œuvre touchée sur le mur passe en tête.
function demarrerSeance(premiere) {
  fermerToast();
  const file = fileDuJour().cartes;
  const suivante = (premiere && file.find((f) => f.id === premiere)) || plan.prochaine(file, new Date());
  if (!suivante) return aller({ nom: 'mur' });
  aller({ ...seanceVide(), id: suivante.id, total: file.length });
}
// Séance libre (tag, programme, aléatoire) : une liste choisie par la personne. Chaque note compte pour le planificateur.
function demarrerSeanceLibre(ids) {
  fermerToast();
  const liste = ids.filter((id) => imageDe(carte(id)));
  if (!liste.length) return toast('Aucune œuvre avec image dans cette sélection', false);
  aller({ ...seanceVide(), libre: true, liste, id: liste[0], total: liste.length });
}
function resteDeLaSeance() { return vue.libre ? vue.liste.length : fileDuJour().cartes.length; }
function listeFeuilleter() {
  return selection().filter((c) => imageDe(c)).map((c) => c.id);
}

// Les tags de l'œuvre, sur sa fiche : ceux ajoutés à la main d'abord, puis ceux déduits de la fiche.
function listeTagsFiche(c) {
  const miens = donnees.tags[c.id]?.ajoutes || [];
  const tags = tagsDe(c);
  // Le nom de l'artiste est déjà écrit en grand juste au-dessus : son tag passe en dernier.
  const rang = (t) => (miens.some((m) => memeTag(m, t)) ? 0 : memeTag(t, c.artiste || '') ? 2 : 1);
  const ordonnes = [0, 1, 2].flatMap((r) => tags.filter((t) => rang(t) === r));
  return ordonnes.map((t) => `<li class="tag">${ech(t)}</li>`).join('') || '<li class="tag tag-aucun">Aucun tag</li>';
}
// Le commentaire de l'œuvre : une ligne sur la fiche, le texte entier dans sa feuille. La fiche ne défile jamais.
function ligneCommentaire(c) {
  const texte = donnees.commentaires[c.id];
  return texte
    ? `<button type="button" class="fiche-commentaire" data-action="commentaire" aria-label="Lire ou modifier le commentaire : ${ech(texte)}">${ICONES.bulle}<span>${ech(texte)}</span></button>`
    : '';
}

// D'où vient la fiche : affiché dans la feuille « Tags », pour garder la carte libre.
function origineDe(c) {
  const source = c.source
    ? `Source : <a href="${ech(c.source.url)}" target="_blank" rel="noopener">${ech(c.source.nom)}</a>, ${c.source.verifiee ? 'vérifiée auprès du musée' : 'à confronter au musée'}`
    : 'Fiche saisie à la main';
  const corrigee = `${c.doutes?.musee ? ` ${ech(c.doutes.musee)}` : ''}${c.corrigee ? ' Fiche corrigée à la main depuis.' : ''}${(c.liens || []).filter((m) => m.url !== c.source?.url).map((m) => ` <a href="${ech(m.url)}" target="_blank" rel="noopener">Fiche ${ech(m.nom)}</a>.`).join('')}`;
  return `${source}.${corrigee}${c.imageSousDroits || imageDe(c)?.sousDroits ? ' Image sous droits, pour ton usage personnel.' : ''} ${QUESTIONS[c.question] ? `Catégorie : ${ech(QUESTIONS[c.question])}.` : 'Sans catégorie.'}`;
}

// La fiche : ce qu'il faut savoir par cœur d'abord et en grand (artiste, titre, date, dimensions), le reste en dessous.
function texteFiche(c, { focus = false } = {}) {
  const doute = (champ) => (c.doutes && c.doutes[champ]
    ? ` <button type="button" class="doute" data-doute="${champ}" aria-label="À vérifier : ${ech(c.doutes[champ])}">${ICONES.doute}<span>à vérifier</span></button>` : '');
  return `<div class="fiche-texte">
      <h2 class="artiste" tabindex="-1" ${focus ? 'data-focus' : ''}>${ech(c.artiste)}</h2>
      <p class="titre">${ech(c.titre)}</p>
      ${c.titreAlt ? `<p class="titre-alt">Aussi : ${ech(c.titreAlt)}</p>` : ''}
      <dl class="fiche">
        <div class="fiche-gros"><dt>Date${doute('date')}</dt><dd>${ech(c.date)}</dd></div>
        <div class="fiche-gros"><dt>Dimensions${doute('dimensions')}</dt><dd class="mesure">${dimensions(c)}</dd></div>
        <div class="fiche-rang"><dt>Technique</dt><dd>${ech(c.technique)}${doute('technique')}</dd></div>
        <div class="fiche-rang"><dt>Lieu</dt><dd>${ech(c.lieu)}${doute('lieu')}</dd></div>
      </dl>
      <div class="fiche-tags">
        <ul class="tags tags-fiche" aria-label="Tags">${listeTagsFiche(c)}</ul>
        ${donnees.commentaires[c.id] ? '' : `<button type="button" class="tag tag-plus tag-rond" data-action="commentaire" aria-label="Ajouter un commentaire">${ICONES.bulle}</button>`}
        <button type="button" class="tag tag-plus" data-action="tags" aria-label="Voir les ${tagsDe(c).length} tags de cette œuvre, en ajouter ou en retirer">${ICONES.tag}<span data-nombre-tags>Tags ${tagsDe(c).length}</span></button>
      </div>
      <div data-commentaire>${ligneCommentaire(c)}</div>
    </div>`;
}

function vueCarte() {
  const c = carte(vue.id);
  const img = imageDe(c);
  const enSeance = vue.mode === 'seance';
  const reste = enSeance ? resteDeLaSeance() : 0;
  const compteur = enSeance ? `<span class="pastille" aria-label="Il reste ${pluriel(reste, 'œuvre')}">Reste ${reste}</span>` : '<span class="pastille">Feuilleter</span>';
  const progression = enSeance ? `<div class="progression" aria-hidden="true"><div style="transform:scaleX(${Math.min(1, 1 - reste / Math.max(vue.total, reste, 1))})"></div></div>` : '';
  const annulable = enSeance && derniereNote && Date.now() < derniereNote.jusqua;
  const barre = `<header class="barre">
      <div class="barre-groupe">
        <button type="button" class="pastille pastille-bouton" data-action="fermer" aria-label="${enSeance ? 'Quitter la séance' : 'Revenir au mur'}">${ICONES.croix}</button>
        ${annulable ? `<button type="button" class="pastille pastille-annuler" data-action="annuler">${ICONES.annuler}<span>Annuler</span></button>` : ''}
      </div>
      <div class="barre-groupe">${compteur}
        <button type="button" class="pastille pastille-bouton" data-action="modifier" aria-label="Modifier la fiche de cette œuvre">${ICONES.crayon}</button>
        <button type="button" class="pastille pastille-bouton" data-action="supprimer" aria-label="Supprimer cette œuvre">${ICONES.corbeille}</button>
        <button type="button" class="pastille pastille-bouton" data-action="plein" aria-label="Voir l'œuvre en plein écran">${ICONES.plein}</button>
      </div>
    </header>${progression}`;

  const recto = vue.face === 'recto';
  const tondo = c.forme === 'tondo';
  let pied;
  if (enSeance) {
    const ap = plan.apercu(etatDe(c), new Date());
    const bouton = (note, touche) => `<button type="button" class="note note-${note}" data-note="${note}"><span>${LIBELLES[note]}</span><small>${ap[note].libelle}</small><kbd aria-hidden="true">${touche}</kbd></button>`;
    pied = `<footer class="pied">
      <div class="pied-recto"><button type="button" class="retourner-bas" data-action="retourner">Voir la fiche</button></div>
      <div class="pied-verso"><div class="notes" role="group" aria-label="Noter cette œuvre">${bouton('revoir', 1)}${bouton('difficile', 2)}${bouton('su', 3)}${bouton('facile', 4)}</div></div>
    </footer>`;
  } else {
    pied = `<footer class="pied"><div class="pied-feuilleter">
      <button type="button" class="pastille pastille-bouton" data-action="precedente" aria-label="Œuvre précédente">${ICONES.gauche}</button>
      <button type="button" class="retourner-bas" data-action="retourner">Retourner la carte</button>
      <button type="button" class="pastille pastille-bouton" data-action="suivante" aria-label="Œuvre suivante">${ICONES.droite}</button>
    </div></footer>`;
  }
  return `<main class="carte" data-face="${vue.face}" data-mode="${vue.mode}">${barre}
    <div class="scene">
      <div class="glissable" data-glisser data-face="${vue.face}">
        <div class="retournable">
          <section class="face face-recto" aria-label="Œuvre" ${recto ? '' : 'inert'}>
            <div class="ambiance" aria-hidden="true" style="background-image:url('${ech(img.src)}')"></div>
            <button type="button" class="zone" data-action="retourner" ${recto ? 'data-focus' : ''} aria-label="Retourner la carte pour voir la fiche. ${ech(c.alt || '')}">
              <span class="oeuvre ${tondo ? 'tondo' : ''}" style="--ratio:${img.ratio}"><img src="${ech(img.src)}" alt="" draggable="false"></span>
            </button>
          </section>
          <section class="face face-verso" aria-label="Fiche" data-retour ${recto ? 'inert' : ''}><div class="fiche-corps">
            <figure class="cotes ${tondo ? 'cotes-tondo' : ''}" style="--ratio:${img.ratio}"><div class="cotes-cadre">
              <button type="button" class="cotes-image" data-action="retourner" aria-label="Retourner la carte pour revoir l'œuvre"><img src="${ech(img.src)}" alt="" draggable="false"></button>
              ${tondo || !c.h ? '' : `<span class="cote cote-v" aria-hidden="true"><b>${fr(c.h)} cm</b></span>`}
              ${c.diam || c.l ? `<span class="cote cote-h" aria-hidden="true"><b>${c.diam ? `diam. ${fr(c.diam)} cm` : `${fr(c.l)} cm`}${c.p ? ` · prof. ${fr(c.p)} cm` : ''}</b></span>` : c.p ? `<span class="cote cote-h" aria-hidden="true"><b>prof. ${fr(c.p)} cm</b></span>` : ''}
            </div></figure>
            ${texteFiche(c, { focus: !recto })}
          </div></section>
        </div>
        <span class="tampon" aria-hidden="true"></span>
      </div>
    </div>${pied}</main>`;
}

// Retourner : la carte tourne sur elle-même, rien n'est redessiné.
function retourner() {
  if (vue.nom !== 'carte') return;
  const c = carte(vue.id);
  vue.face = vue.face === 'recto' ? 'verso' : 'recto';
  const verso = vue.face === 'verso';
  racine.querySelector('.carte').dataset.face = vue.face;
  racine.querySelector('.glissable').dataset.face = vue.face;
  racine.querySelector('.face-recto').inert = verso;
  racine.querySelector('.face-verso').inert = !verso;
  racine.querySelector(verso ? '.face-verso .artiste' : '.zone').focus({ preventScroll: true });
  if (verso) dire(`Fiche. ${c.artiste}, ${c.titre}. ${c.date}. ${dimensions(c)}. ${c.technique}. ${c.lieu}.`);
  else dire('Œuvre.');
  if (verso && vue.mode === 'seance' && !donnees.conseilVu) {
    donnees.conseilVu = true; enregistrer(donnees);
    toast('« Difficile » veut dire : su, mais avec effort. Tu peux aussi glisser la carte : à gauche « À revoir », à droite « Su ».', false);
  }
}

// La carte qui part : un double de la carte s'envole pendant que la suivante est déjà là, utilisable.
function sortie(sens) {
  const el = racine.querySelector('.glissable'); const scene = racine.querySelector('.scene');
  if (!el || !scene || !el.animate || mouvementReduit()) return;
  const r = scene.getBoundingClientRect();
  const double = el.cloneNode(true);
  double.removeAttribute('data-glisser');
  double.classList.add('fantome');
  double.inert = true;
  double.setAttribute('aria-hidden', 'true');
  const depart = el.style.transform || 'translateX(0px) rotate(0deg)';
  Object.assign(double.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transform: depart, transition: 'none' });
  document.body.appendChild(double);
  const fin = () => double.remove();
  double.animate([{ transform: depart }, { transform: `translateX(${sens * 125}vw) rotate(${sens * 18}deg)` }], { duration: 380, easing: 'cubic-bezier(.45,0,.85,.45)', fill: 'forwards' }).onfinish = fin;
  setTimeout(fin, 700);
}

function noter(note) {
  const c = carte(vue.id);
  const avant = etatDe(c);
  const maintenant = new Date();
  const { etat, journal } = plan.noter(avant, note, maintenant);
  derniereNote = {
    id: c.id, etat: avant, jour: { ...donnees.jour }, longueurJournal: donnees.journal.length, jusqua: Date.now() + DUREE_ANNULER,
    vue: { ...vue, notes: vue.notes && { ...vue.notes }, liste: vue.liste && [...vue.liste] },
  };
  // La note est enregistrée avant que l'interface passe à la suite.
  donnees.etats[c.id] = etat;
  donnees.journal.push({ id: c.id, ...journal });
  if (estNeuve(avant)) donnees.jour.nouvelles += 1; else if (!estEnApprentissage(avant)) donnees.jour.revisions += 1;
  enregistrer(donnees);
  const message = `Noté « ${LIBELLES[note]} » : revient ${note === 'revoir' || estEnApprentissage(etat) ? `dans ${libelleIntervalle(etat.due - maintenant.getTime())}` : quand(etat.due)}`;
  vue.notes[note] += 1; vue.revues += 1;
  let suivante;
  if (vue.libre) {
    const faite = vue.liste.shift();
    if (note === 'revoir') vue.liste.push(faite); // revient en fin de séance
    suivante = vue.liste.length ? { id: vue.liste[0] } : null;
  } else {
    suivante = plan.prochaine(fileDuJour().cartes, maintenant);
  }
  if (suivante) {
    sortie(note === 'revoir' ? -1 : 1);
    vue.id = suivante.id; vue.face = 'recto';
    afficher();
    clearTimeout(minuterieAnnuler);
    minuterieAnnuler = setTimeout(() => racine.querySelector('.pastille-annuler')?.remove(), DUREE_ANNULER);
  } else {
    donnees.seancesFaites += 1; enregistrer(donnees);
    aller({ nom: 'fin', notes: vue.notes, revues: vue.revues, duree: Date.now() - vue.debut });
    toast(message, true);
  }
  dire(message);
}

function annuler() {
  if (!derniereNote) return;
  fermerToast();
  donnees.etats[derniereNote.id] = derniereNote.etat;
  donnees.jour = derniereNote.jour;
  donnees.journal.length = derniereNote.longueurJournal;
  enregistrer(donnees);
  const v = derniereNote.vue;
  derniereNote = null;
  aller({ ...v, face: 'verso' });
  dire('Note annulée');
}

function toast(texte, avecAnnuler) {
  fermerToast();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `<span>${ech(texte)}</span>${avecAnnuler ? '<button type="button" data-action="annuler">Annuler</button>' : ''}`;
  apostrophes(t);
  document.body.appendChild(t);
  minuterieToast = setTimeout(() => t.remove(), avecAnnuler ? DUREE_ANNULER : Math.max(2500, texte.length * 70));
}

function deplacer(sens) {
  const liste = listeFeuilleter();
  const i = liste.indexOf(vue.id);
  if (liste.length < 2) return;
  sortie(sens > 0 ? -1 : 1);
  vue.id = liste[((i < 0 ? 0 : i) + sens + liste.length) % liste.length];
  vue.face = grandEcran() ? 'verso' : 'recto';
  afficher();
}

// ---------- Plein écran : l'œuvre entière sur fond noir, puis agrandie d'un toucher ----------
function pleinEcran() {
  const c = carte(vue.id); const img = imageDe(c);
  const z = document.createElement('div');
  z.className = 'plein';
  z.setAttribute('role', 'dialog'); z.setAttribute('aria-modal', 'true'); z.setAttribute('aria-label', 'Œuvre en plein écran');
  z.style.setProperty('--ratio', img.ratio);
  z.classList.toggle('plein-tondo', c.forme === 'tondo');
  z.innerHTML = `<div class="plein-zone"><button type="button" class="plein-image" data-action="loupe" aria-label="Agrandir ou réduire l'œuvre. ${ech(c.alt || '')}"><img src="${ech(img.src)}" alt=""></button></div>
    <button type="button" class="pastille pastille-bouton plein-fermer" data-action="fermer-plein" aria-label="Quitter le plein écran">${ICONES.croix}</button>
    <p class="plein-aide" aria-hidden="true">Touche l'œuvre pour l'agrandir</p>`;
  apostrophes(z);
  document.body.appendChild(z);
  // Le vrai plein écran du navigateur, quand il est permis ; sinon le fond noir couvre déjà toute la fenêtre.
  try { z.requestFullscreen?.()?.catch(() => {}); } catch { /* refusé : on garde le fond noir */ }
  z.querySelector('.plein-fermer').focus();
}
function loupe() {
  const z = document.querySelector('.plein');
  if (!z) return;
  const grand = z.toggleAttribute('data-loupe');
  const zone = z.querySelector('.plein-zone');
  zone.scrollLeft = grand ? (zone.scrollWidth - zone.clientWidth) / 2 : 0;
  zone.scrollTop = grand ? (zone.scrollHeight - zone.clientHeight) / 3 : 0;
  z.querySelector('.plein-aide').textContent = grand ? 'Fais glisser pour explorer, touche pour revenir' : 'Touche l’œuvre pour l’agrandir';
}
function fermerPlein() {
  const z = document.querySelector('.plein');
  if (!z) return;
  z.remove();
  if (document.fullscreenElement) document.exitFullscreen?.()?.catch(() => {});
  racine.querySelector('[data-action="plein"]')?.focus();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) fermerPlein(); });

// ---------- Tags : calculés et montrés seulement quand on les demande ----------
function feuilleTags() {
  const c = carte(vue.id);
  let f = document.querySelector('.feuille');
  if (!f) { f = document.createElement('div'); f.className = 'feuille'; document.body.appendChild(f); }
  const tags = tagsDe(c);
  // Proposés : ce que la fiche web dit de l'œuvre, les notions de son titre, puis tes tags posés sur des œuvres voisines.
  const autres = tagsSuggeres(c, tags, toutesLesCartes().map((carte) => ({ carte, ajoutes: donnees.tags[carte.id]?.ajoutes })));
  f.innerHTML = `<div class="feuille-fond" data-action="fermer-feuille"></div>
    <div class="feuille-corps" role="dialog" aria-modal="true" aria-labelledby="titre-feuille">
      <h2 id="titre-feuille" tabindex="-1">${pluriel(tags.length, 'tag')} pour ${ech(c.titre)}</h2>
      <p class="legende">Les tags viennent de la fiche. Touche un tag pour le retirer, ou ajoute les tiens.</p>
      <ul class="tags tags-edition">${tags.map((t) => `<li><button type="button" class="tag tag-bouton" data-retirer-tag="${ech(t)}" aria-label="Retirer le tag ${ech(t)}">${ech(t)}${ICONES.petiteCroix}</button></li>`).join('') || '<li class="legende">Aucun tag.</li>'}</ul>
      <form class="tag-form" data-form-tag>
        <label class="cache" for="nouveau-tag">Nouveau tag</label>
        <input id="nouveau-tag" maxlength="40" autocomplete="off" placeholder="Nouveau tag, par exemple miroir">
        <button type="submit" class="tag-valider">Ajouter</button>
      </form>
      ${autres.length ? `<p class="legende">Proposés pour cette œuvre</p>
      <ul class="tags tags-edition">${autres.map((t) => `<li><button type="button" class="tag tag-bouton tag-propose" data-ajouter-tag="${ech(t)}" aria-label="Ajouter le tag ${ech(t)}">${ICONES.plus}${ech(t)}</button></li>`).join('')}</ul>` : ''}
      <p class="legende feuille-origine">${origineDe(c)}</p>
      <button type="button" class="secondaire" data-action="fermer-feuille">Terminé</button>
    </div>`;
  apostrophes(f);
}
function feuilleCommentaire() {
  const c = carte(vue.id);
  const f = document.createElement('div');
  f.className = 'feuille';
  f.innerHTML = `<div class="feuille-fond" data-action="fermer-feuille"></div>
    <div class="feuille-corps" role="dialog" aria-modal="true" aria-labelledby="titre-feuille">
      <h2 id="titre-feuille">Commentaire sur ${ech(c.titre)}</h2>
      <form data-form-commentaire>
        <label class="cache" for="commentaire">Ton commentaire</label>
        <textarea id="commentaire" class="commentaire" rows="6" maxlength="2000" placeholder="Ce que tu veux retenir : une idée pour la dissertation, un rapprochement, une citation…">${ech(donnees.commentaires[c.id] || '')}</textarea>
        <button type="submit" class="principal"><span>Enregistrer</span></button>
        <button type="button" class="secondaire secondaire-discret" data-action="fermer-feuille">Fermer sans enregistrer</button>
      </form>
    </div>`;
  apostrophes(f);
  document.body.appendChild(f);
  const champ = document.getElementById('commentaire');
  champ.focus(); champ.setSelectionRange(champ.value.length, champ.value.length);
}
function enregistrerCommentaire(texte) {
  const c = carte(vue.id);
  const propre = texte.trim();
  if (propre) donnees.commentaires[c.id] = propre; else delete donnees.commentaires[c.id];
  marquer(`commentaires:${c.id}`);
  enregistrer(donnees);
  document.querySelector('.feuille')?.remove();
  if (vue.nom === 'carte') { const face = vue.face; afficher(); if (face === 'verso') racine.querySelector('.fiche-commentaire, [data-action="commentaire"]')?.focus({ preventScroll: true }); }
  toast(propre ? 'Commentaire enregistré' : 'Commentaire retiré', false);
}
// Supprimer une œuvre : toujours après une confirmation, car ses notes de révision partent avec elle.
function feuilleSuppression() {
  const c = carte(vue.id);
  const f = document.createElement('div');
  f.className = 'feuille';
  f.innerHTML = `<div class="feuille-fond" data-action="fermer-feuille"></div>
    <div class="feuille-corps" role="alertdialog" aria-modal="true" aria-labelledby="titre-feuille" aria-describedby="texte-suppression">
      <h2 id="titre-feuille" tabindex="-1">Supprimer cette œuvre ?</h2>
      <p class="legende" id="texte-suppression"><b>${ech(c.titre)}</b>, ${ech(c.artiste)}, quitte le mur et tes révisions, avec ses notes, ses tags et son image. Ce n'est pas réversible.</p>
      <button type="button" class="danger" data-action="confirmer-suppression">${ICONES.corbeille}<span>Supprimer l'œuvre</span></button>
      <button type="button" class="secondaire" data-action="fermer-feuille">Garder l'œuvre</button>
    </div>`;
  apostrophes(f);
  document.body.appendChild(f);
  document.getElementById('titre-feuille').focus();
}
function supprimerCarte() {
  const c = carte(vue.id);
  if (!c) return;
  const id = c.id;
  const ajoutee = donnees.ajoutees.findIndex((x) => x.id === id);
  if (ajoutee >= 0) { donnees.ajoutees.splice(ajoutee, 1); donnees.effacees[id] = Date.now(); }
  else if (!donnees.supprimees.includes(id)) donnees.supprimees.push(id);
  delete donnees.etats[id]; delete donnees.tags[id]; delete donnees.images[id]; delete imagesDeSession[id];
  delete donnees.commentaires[id]; delete donnees.modifiees[id]; delete donnees.imagesMaj[id];
  if (baseImages) oublierImage(id).catch(() => {});
  cacheTags.delete(id);
  enregistrer(donnees);
  derniereNote = null; // l'annulation d'une note ne doit pas ramener une œuvre supprimée
  document.querySelector('.feuille')?.remove();
  if (vue.mode === 'seance') {
    // En séance, on passe à l'œuvre suivante, comme après une note.
    if (vue.libre) vue.liste = vue.liste.filter((x) => x !== id);
    const suivante = vue.libre ? vue.liste[0] : plan.prochaine(fileDuJour().cartes, new Date())?.id;
    if (suivante) aller({ ...vue, id: suivante, face: 'recto', total: Math.max(1, vue.total - 1) });
    else if (vue.revues) aller({ nom: 'fin', notes: vue.notes, revues: vue.revues, duree: Date.now() - vue.debut });
    else aller({ nom: 'mur' });
  } else aller({ nom: 'mur' });
  toast(`${c.titre} a été supprimée du mur`, false);
}
function changerTags(operation, tag) {
  const c = carte(vue.id);
  donnees.tags[c.id] = operation(donnees.tags[c.id] || {}, tag, c);
  marquer(`tags:${c.id}`);
  cacheTags.delete(c.id);
  enregistrer(donnees);
  feuilleTags();
  racine.querySelectorAll('.tags-fiche').forEach((liste) => { liste.innerHTML = listeTagsFiche(c); });
  racine.querySelectorAll('[data-nombre-tags]').forEach((n) => { n.textContent = `Tags ${tagsDe(c).length}`; });
}
function fermerFeuille() {
  const f = document.querySelector('.feuille');
  if (!f) return;
  f.remove();
  racine.querySelector('[data-action="tags"], [data-action="choisir-tag"], [data-action="filtrer"]')?.focus();
}

// Révision par tag : on entre un tag, ou on en choisit un dans la liste.
let rechercheTag = '';
function listeTagsAChoisir() {
  const cle = normaliser(rechercheTag);
  const tags = tousLesTags().filter(([t]) => !cle || normaliser(t).includes(cle));
  return tags.map(([t, n]) => `<li><button type="button" class="tag tag-bouton" data-revision="tag:${ech(t)}" aria-label="Réviser le tag ${ech(t)}, ${pluriel(n, 'œuvre')}">${ech(t)}<span class="puce-nombre">${n}</span></button></li>`).join('')
    || '<li class="legende">Aucune œuvre ne porte ce tag.</li>';
}
function feuilleChoixTag() {
  rechercheTag = '';
  const f = document.createElement('div');
  f.className = 'feuille';
  f.innerHTML = `<div class="feuille-fond" data-action="fermer-feuille"></div>
    <div class="feuille-corps" role="dialog" aria-modal="true" aria-labelledby="titre-feuille">
      <h2 id="titre-feuille" tabindex="-1">Réviser par tag</h2>
      <form class="tag-form tag-form-seul" data-form-choix-tag>
        <label class="cache" for="choix-tag">Entre un tag</label>
        <input id="choix-tag" data-tag-recherche maxlength="40" autocomplete="off" enterkeyhint="go" placeholder="Entre un tag : Rembrandt, toile, XVIIe…">
      </form>
      <p class="legende">ou choisis-en un</p>
      <ul class="tags tags-edition" id="tags-a-choisir">${listeTagsAChoisir()}</ul>
      <button type="button" class="secondaire" data-action="fermer-feuille">Fermer</button>
    </div>`;
  apostrophes(f);
  document.body.appendChild(f);
  document.getElementById('titre-feuille').focus();
}

// ---------- Fin de séance, fin de quiz ----------
function vueFin() {
  if (vue.quiz) return vueFinQuiz();
  const demain = revisables().filter((f) => !estNeuve(f.etat) && f.etat.due <= finDeJournee(new Date(Date.now() + 86400000))).length;
  const s = Math.round(vue.duree / 1000);
  const duree = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`;
  const ligne = (note) => `<div><dt>${LIBELLES[note]}</dt><dd>${vue.notes[note]}</dd></div>`;
  const encore = fileDuJour().cartes.length;
  return `<main class="fin">
    <h1 class="marque">MAYART</h1>
    <div class="fin-corps">
      <p class="sur">Séance finie</p>
      <h2 class="chiffre" tabindex="-1" data-focus>${vue.revues}</h2>
      <p class="sous">réponse${vue.revues > 1 ? 's' : ''} en ${duree}</p>
      <dl class="fiche-fin">${ligne('revoir')}${ligne('difficile')}${ligne('su')}${ligne('facile')}</dl>
      <p class="cornichon">${VERRE}<span>Un verre de jus de cornichon, c'est mérité.</span></p>
      <p class="sous">${encore ? `Il reste ${pluriel(encore, 'œuvre')} du jour.` : demain ? `Demain : ${demain} œuvre${demain > 1 ? 's' : ''} prévue${demain > 1 ? 's' : ''}.` : 'Rien de prévu demain pour l\'instant.'}</p>
    </div>
    <button type="button" class="principal" data-action="mur"><span>Revenir au mur</span></button>
  </main>`;
}
function vueFinQuiz() {
  const ratees = vue.ratees.map(carte).filter(Boolean);
  return `<main class="fin">
    <h1 class="marque">MAYART</h1>
    <div class="fin-corps">
      <p class="sur">Quiz terminé</p>
      <h2 class="chiffre" tabindex="-1" data-focus aria-label="${vue.bonnes} bonnes réponses sur ${vue.total}">${vue.bonnes}<span class="chiffre-sur">/${vue.total}</span></h2>
      <p class="sous">bonne${vue.bonnes > 1 ? 's' : ''} réponse${vue.bonnes > 1 ? 's' : ''}. Le quiz ne change pas ton calendrier de révision.</p>
      ${ratees.length ? `<h3 class="fin-titre">À reprendre</h3>
      <ul class="fin-liste">${ratees.map((c) => `<li><b>${ech(c.artiste)}</b>, ${ech(c.titre)}, ${ech(c.date)}</li>`).join('')}</ul>` : ''}
    </div>
    ${ratees.length ? `<button type="button" class="principal" data-action="reviser-ratees"><span>Réviser ${ratees.length > 1 ? `ces ${ratees.length} œuvres` : 'cette œuvre'}</span></button>` : ''}
    <button type="button" class="${ratees.length ? 'secondaire' : 'principal'}" data-action="revisions"><span>Revenir aux révisions</span></button>
  </main>`;
}

// ---------- Révisions : quatre cartes, quatre modes ----------
function vueRevisions() {
  const cartes = avecImage();
  const n = cartes.length;
  const tirage = Math.min(TAILLE_HASARD, n);
  const questions = Math.min(TAILLE_QUIZ, n);
  const mode = (classe, attributs, titre, texte, detail) => `<li><button type="button" class="mode mode-${classe}" ${attributs} ${n ? '' : 'disabled'}>
      <b>${titre}</b><span>${texte}</span><small>${detail}</small></button></li>`;
  let examen = '';
  if (donnees.reglages.examen) {
    const j = Math.ceil((new Date(`${donnees.reglages.examen}T00:00:00`).getTime() - Date.now()) / 86400000);
    examen = `<p class="examen">${j > 0 ? `Écrit dans ${pluriel(j, 'jour')}.` : j === 0 ? 'L\'écrit est aujourd\'hui.' : 'La date de l\'écrit est passée.'}</p>`;
  }
  return `<main class="page page-revisions">
    <h1 class="marque">MAYART</h1>
    <h2 class="page-titre" tabindex="-1" data-focus>Révisions</h2>
    ${examen}
    <ul class="modes">
      ${mode('tag', 'data-action="choisir-tag"', 'Tag', 'Un artiste, un siècle, une technique.', 'À toi de choisir')}
      ${mode('programme', 'data-revision="programme"', 'Programme', 'Toutes les œuvres, dans l\'ordre du programme.', `${pluriel(n, 'œuvre')}, ${minutesPour(n)} min`)}
      ${mode('hasard', 'data-revision="hasard"', 'Aléatoire', `${pluriel(tirage, 'œuvre')} tirée${tirage > 1 ? 's' : ''} au sort.`, `${minutesPour(tirage)} min`)}
      ${mode('quiz', 'data-action="quiz"', 'Quiz', 'Quatre choix, ou la réponse à écrire.', `${pluriel(questions, 'question')}`)}
    </ul>
    <button type="button" class="appareils" data-action="synchroniser" aria-label="Mettre à jour maintenant. ${texteSynchro()}">${ICONES.appareils}<span data-etat-synchro role="status">${texteSynchro()}</span></button>
    <button type="button" class="appareils appareils-version" data-action="recharger-app">Version du ${versionLisible()}. Recharger l'app</button>
  </main>
  <div class="bas">${navigation('revisions')}</div>`;
}
// Date de construction, écrite par `npm run build` : Maya et Rayan voient tout de suite s'ils ont la même version.
function versionLisible() {
  const d = new Date(typeof VERSION_APP === 'string' ? VERSION_APP : Date.now());
  return `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')}`;
}
// Une app posée sur l'écran d'accueil de l'iPhone n'a pas de bouton « actualiser » : celui-ci va chercher
// la dernière version (service worker compris), garde le carnet sur le serveur, puis recharge la page.
async function rechargerApp(bouton) {
  bouton.disabled = true; bouton.textContent = 'Je cherche la dernière version…';
  await Promise.race([Promise.allSettled([lancerSynchro(), navigator.serviceWorker?.getRegistration().then((r) => r?.update())]), new Promise((r) => setTimeout(r, 4000))]);
  location.reload();
}
function reviser(choix) {
  const [mode, ...reste] = choix.split(':');
  const valeur = reste.join(':');
  // Tag et Programme suivent l'ordre du mur ; seul Aléatoire mélange.
  if (mode === 'tag') return demarrerSeanceLibre(ordreDeBase().filter((c) => tagsDe(c).some((t) => memeTag(t, valeur))).map((c) => c.id));
  if (mode === 'programme') return demarrerSeanceLibre(ordreDuProgramme().map((c) => c.id));
  return demarrerSeanceLibre(melanger(avecImage().map((c) => c.id)).slice(0, TAILLE_HASARD));
}

// ---------- Quiz ----------
// Deux niveaux : Facile, quatre réponses au choix ; Difficile, la réponse est tapée puis jugée.
function feuilleNiveauQuiz() {
  const f = document.createElement('div');
  f.className = 'feuille';
  f.innerHTML = `<div class="feuille-fond" data-action="fermer-feuille"></div>
    <div class="feuille-corps" role="dialog" aria-modal="true" aria-labelledby="titre-feuille">
      <h2 id="titre-feuille" tabindex="-1">Quiz</h2>
      <ul class="niveaux">
        <li><button type="button" class="niveau niveau-facile" data-niveau="facile"><b>Facile</b><span>Quatre réponses, tu choisis la bonne.</span></button></li>
        <li><button type="button" class="niveau niveau-difficile" data-niveau="difficile"><b>Difficile ${PIMENT}</b><em>Version Red Hot</em><span>Tu écris la réponse. Une petite faute d'orthographe passe, une erreur sur le fond non.</span></button></li>
      </ul>
      <button type="button" class="secondaire" data-action="fermer-feuille">Fermer</button>
    </div>`;
  apostrophes(f);
  document.body.appendChild(f);
  document.getElementById('titre-feuille').focus();
}
function demarrerQuiz(niveau = 'facile') {
  const libre = niveau === 'difficile';
  const questions = libre ? composerQuizLibre(avecImage(), TAILLE_QUIZ) : composerQuiz(avecImage(), TAILLE_QUIZ);
  document.querySelector('.feuille')?.remove();
  if (!questions.length) return toast(libre ? 'Il faut au moins une œuvre avec image pour lancer un quiz' : 'Il faut au moins 4 œuvres avec image pour lancer un quiz', false);
  fermerToast();
  aller({ nom: 'quiz', questions, i: 0, bonnes: 0, ratees: [], reponse: null, libre });
}
function vueQuiz() {
  const q = vue.questions[vue.i];
  const c = carte(q.id);
  const img = imageDe(c);
  const total = vue.questions.length;
  return `<main class="quiz">
    <header class="barre">
      <div class="barre-groupe"><button type="button" class="pastille pastille-bouton" data-action="revisions" aria-label="Quitter le quiz">${ICONES.croix}</button></div>
      <div class="barre-groupe"><span class="pastille">Question ${vue.i + 1} sur ${total}</span></div>
    </header>
    <div class="progression" aria-hidden="true"><div style="transform:scaleX(${vue.i / total})"></div></div>
    <div class="quiz-image">
      <div class="ambiance" aria-hidden="true" style="background-image:url('${ech(img.src)}')"></div>
      <div class="quiz-cadre"><span class="oeuvre ${c.forme === 'tondo' ? 'tondo' : ''}" style="--ratio:${img.ratio}"><img src="${ech(img.src)}" alt="${ech(c.alt || 'Œuvre à reconnaître')}"></span></div>
      <p class="quiz-legende" hidden></p>
    </div>
    <div class="quiz-bas">
      <h2 class="quiz-question" tabindex="-1" data-focus>${ech(TYPES[q.type].question)}</h2>
      ${q.libre ? `<form class="quiz-libre" data-form-quiz>
        <label class="cache" for="quiz-reponse">Ta réponse</label>
        <input id="quiz-reponse" data-quiz-reponse autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" inputmode="${q.type === 'date' ? 'numeric' : 'text'}" placeholder="${{ artiste: 'Nom de l\'artiste', titre: 'Titre de l\'œuvre', date: 'Année', lieu: 'Musée' }[q.type]}">
        <button type="submit" class="tag-valider">Valider</button>
      </form>
      <p class="quiz-verdict" role="status"></p>`
    : `<ol class="quiz-choix">${q.choix.map((texte, k) => `<li><button type="button" class="choix" data-choix="${k}"><span class="choix-texte">${ech(texte)}</span><kbd aria-hidden="true">${k + 1}</kbd></button></li>`).join('')}</ol>`}
      <div class="quiz-suite">${q.libre ? '<button type="button" class="secondaire secondaire-discret" data-action="quiz-passer">Je ne sais pas</button>' : ''}</div>
    </div>
  </main>`;
}
function repondre(k) {
  if (vue.nom !== 'quiz' || vue.reponse !== null || !vue.questions[vue.i].choix[k]) return;
  const q = vue.questions[vue.i];
  const c = carte(q.id);
  const juste = q.choix[k] === q.bonne;
  vue.reponse = k;
  if (juste) vue.bonnes += 1; else vue.ratees.push(q.id);
  // L'état de chaque réponse est dit par une icône et un mot, pas seulement par la couleur.
  racine.querySelectorAll('.choix').forEach((b, i) => {
    b.setAttribute('aria-disabled', 'true');
    if (q.choix[i] === q.bonne) { b.classList.add('juste'); b.insertAdjacentHTML('beforeend', `<span class="choix-etat">${ICONES.coche}Bonne réponse</span>`); }
    else if (i === k) { b.classList.add('faux'); b.insertAdjacentHTML('beforeend', `<span class="choix-etat">${ICONES.petiteCroix}Ta réponse</span>`); }
  });
  const legende = racine.querySelector('.quiz-legende');
  legende.textContent = `${c.artiste}, ${c.titre}, ${c.date}`.replaceAll("'", '’');
  legende.hidden = false;
  const dernier = vue.i === vue.questions.length - 1;
  const suite = racine.querySelector('.quiz-suite');
  suite.innerHTML = `<button type="button" class="principal" data-action="quiz-suivant"><span>${dernier ? 'Voir le résultat' : 'Question suivante'}</span></button>`;
  suite.querySelector('button').focus({ preventScroll: true });
  dire(juste ? 'Juste.' : `Ce n'était pas ça. Bonne réponse : ${q.bonne}.`);
}
// Niveau difficile : la réponse tapée est jugée, puis la bonne réponse est toujours montrée.
function repondreLibre(passer = false) {
  if (vue.nom !== 'quiz' || vue.reponse !== null) return;
  const q = vue.questions[vue.i];
  const c = carte(q.id);
  const champ = racine.querySelector('[data-quiz-reponse]');
  const tape = passer ? '' : champ.value.trim();
  if (!passer && !tape) { champ.focus(); return; }
  const { verdict, raison } = passer ? { verdict: 'faux' } : juger(tape, q.bonne, q.type, [...new Set(toutesLesCartes().map((x) => x[TYPES[q.type].champ]).filter((v) => v && v !== q.bonne))]);
  const juste = verdict !== 'faux';
  vue.reponse = tape;
  if (juste) vue.bonnes += 1; else vue.ratees.push(q.id);
  champ.readOnly = true;
  racine.querySelector('.quiz-libre').dataset.verdict = verdict;
  racine.querySelector('.quiz-libre [type="submit"]').disabled = true;
  const bonne = `<b>${ech(q.bonne)}</b>`;
  const texte = raison === 'plus' ? `${ICONES.coche} Juste${verdict === 'presque' ? ", à une faute d'orthographe près" : ''}, et plus complet que la fiche, qui dit : ${bonne}.`
    : verdict === 'juste' ? `${ICONES.coche} Juste.`
    : verdict === 'presque' ? `${ICONES.coche} Juste, à une faute d'orthographe près. On écrit : ${bonne}.`
      : passer ? `La réponse : ${bonne}.`
        : raison === 'ville' ? `${ICONES.petiteCroix} C'est la bonne ville, mais il fallait le musée : ${bonne}.`
          : `${ICONES.petiteCroix} Pas tout à fait. La réponse : ${bonne}.`;
  const verdictEl = racine.querySelector('.quiz-verdict');
  verdictEl.innerHTML = texte;
  verdictEl.dataset.verdict = verdict;
  apostrophes(verdictEl);
  const legende = racine.querySelector('.quiz-legende');
  legende.textContent = `${c.artiste}, ${c.titre}, ${c.date}`.replaceAll("'", '’');
  legende.hidden = false;
  const dernier = vue.i === vue.questions.length - 1;
  const suite = racine.querySelector('.quiz-suite');
  suite.innerHTML = `<button type="button" class="principal" data-action="quiz-suivant"><span>${dernier ? 'Voir le résultat' : 'Question suivante'}</span></button>`;
  suite.querySelector('button').focus({ preventScroll: true });
}
function quizSuivant() {
  if (vue.nom !== 'quiz' || vue.reponse === null) return;
  if (vue.i === vue.questions.length - 1) return aller({ nom: 'fin', quiz: true, bonnes: vue.bonnes, total: vue.questions.length, ratees: vue.ratees });
  vue.i += 1; vue.reponse = null;
  afficher();
}

// ---------- Ajouter : chercher, confirmer, c'est sur le mur ----------
// La recherche répond d'abord avec les fiches enregistrées dans l'app (immédiat, même hors connexion),
// puis avec le web (Wikidata et Wikipédia) dès qu'il répond. Si le web est injoignable, on le dit et on continue sans.
let recherche = '';
let web = { etat: 'inconnu', pour: '', resultats: [], suggestion: null, enCours: false }; // etat : inconnu, direct, coupe
let controleurWeb = null; let minuterieWeb = null;
const qDe = (c) => /Q\d+$/.exec(c.source?.url || '')?.[0] || null;
const rechercheDImages = (c) => `https://www.google.com/search?${new URLSearchParams({ tbm: 'isch', q: `${c.artiste} ${c.titre}`.trim() })}`;

function reprendreLeWeb() { if (web.etat === 'coupe') web.etat = 'inconnu'; }
window.addEventListener('online', () => { reprendreLeWeb(); if (vue.nom === 'ajouter') { chercherSurInternet(); majResultats(); } });

function chercherSurInternet() {
  clearTimeout(minuterieWeb);
  controleurWeb?.abort();
  const demande = recherche.trim();
  if (web.etat === 'coupe' || demande.length < 3) { web.enCours = false; return; }
  if (web.pour === demande) { web.enCours = false; return; }
  web.enCours = true;
  minuterieWeb = setTimeout(async () => {
    const controleur = new AbortController();
    controleurWeb = controleur;
    let tropLong = false;
    const patience = setTimeout(() => { tropLong = true; controleur.abort(); }, PATIENCE_WEB);
    try {
      const r = await chercherSurLeWeb(demande, { signal: controleur.signal });
      if (controleur.signal.aborted) return;
      // Si la saisie a continué entre-temps, une autre recherche attend déjà : on garde l'état « en cours ».
      web = { etat: 'direct', pour: demande, resultats: r.resultats.map(avecImageDuMusee), suggestion: r.suggestion, enCours: recherche.trim() !== demande && recherche.trim().length >= 3 };
    } catch {
      if (controleur.signal.aborted && !tropLong) return; // remplacée par une recherche plus récente
      web = { etat: 'coupe', pour: '', resultats: [], suggestion: null, enCours: false };
    } finally { clearTimeout(patience); }
    if (vue.nom === 'ajouter') majResultats();
  }, DELAI_WEB);
}

// Œuvre sous droits : ni Wikidata ni Wikipédia n'ont son image, mais la page du musée la montre. Le serveur de
// Mayart va la chercher (api/vignette) ; s'il ne la trouve pas, la ligne retombe sur « Sans image ».
function avecImageDuMusee(r) {
  if (r.image || !r.pagesImage?.length) return r;
  const adresse = new URL(adresseServeur(`api/vignette?${r.pagesImage.map((p) => `page=${encodeURIComponent(p)}`).join('&')}`), location.href).href;
  return { ...r, image: adresse, imageLibre: false, imageMusee: true };
}
document.addEventListener('error', (ev) => {
  const img = ev.target;
  if (!(img instanceof HTMLImageElement) || !img.closest('.resultat')) return;
  const r = web.resultats.find((x) => x.image === img.getAttribute('src'));
  if (r) Object.assign(r, { image: null, imageMusee: false, imageLibre: undefined });
  const vide = document.createElement('span'); vide.className = 'resultat-vide'; vide.setAttribute('aria-hidden', 'true'); vide.innerHTML = ICONES.image;
  img.replaceWith(vide);
  const note = vide.parentElement?.querySelector('.resultat-note'); if (note) note.textContent = 'Sans image : avec ta photo';
}, true);
function resultatsAffiches() {
  const demande = recherche.trim();
  const { resultats: locaux, suggestions } = chercher(recherche, CATALOGUE);
  const direct = web.pour === demande ? web : null;
  const parQ = new Map((direct?.resultats || []).map((r) => [qDe(r), r]));
  // Une fiche enregistrée garde sa place, sauf si le web lui apporte l'image qui lui manquait.
  const fusion = locaux.map((l) => (!l.image && parQ.get(qDe(l))?.image ? parQ.get(qDe(l)) : l));
  const vus = new Set(locaux.map(qDe));
  const resultats = [...fusion, ...(direct?.resultats || []).filter((r) => !vus.has(qDe(r)))];
  if (direct?.suggestion && !suggestions.some((x) => normaliser(x) === normaliser(direct.suggestion))) suggestions.push(direct.suggestion);
  return { resultats, suggestions, demande };
}
function carteDuMur(r) { return toutesLesCartes().find((c) => c.id === r.id || (qDe(c) && qDe(c) === qDe(r))) || null; }
async function donnerLImage(id, r) {
  toast('Copie de l\'image…', false);
  let image;
  try { image = await lireImage(await telecharger(r.image)); } catch { return toast('L\'image n\'a pas pu être copiée. Réessaie quand la connexion est meilleure.', false); }
  if (r.imageLibre === false) image.sousDroits = true;
  const gardee = await garderImageDe(id, image);
  recherche = '';
  aller({ nom: 'carte', mode: 'feuilleter', id, face: 'recto' });
  return toast(gardee ? 'Image ajoutée : l\'œuvre entre dans tes révisions' : 'Image ajoutée pour cette visite, mais il n\'y a plus de place pour la garder.', false);
}
function resultatParId(id) { return CATALOGUE.find((x) => x.id === id) || web.resultats.find((x) => x.id === id); }

function listeResultats() {
  const surLeMur = (r) => Boolean(carteDuMur(r));
  // Une œuvre déjà sur le mur mais sans image : le résultat sert à lui donner celle trouvée sur le web.
  const aCompleter = (r) => { const c = carteDuMur(r); return c && !imageDe(c) && estDuWeb(r.image) ? c : null; };
  const note = (r) => (aCompleter(r) ? 'Déjà sur le mur, sans image : lui donner celle-ci' : surLeMur(r) ? 'Déjà sur le mur' : !r.image ? 'Sans image : avec ta photo' : r.imageMusee ? 'Image du site du musée, usage personnel' : r.imageLibre === false ? 'Image sous droits, usage personnel' : '');
  const ligne = (r) => `<li><button type="button" class="resultat" data-resultat="${ech(r.id)}" ${aCompleter(r) ? `data-image-pour="${ech(aCompleter(r).id)}"` : surLeMur(r) ? 'disabled' : ''}>
      ${r.image ? `<img src="${ech(r.image)}" alt="" loading="lazy">` : `<span class="resultat-vide" aria-hidden="true">${ICONES.image}</span>`}
      <span class="resultat-texte"><b>${ech(r.artiste || 'Artiste à renseigner')}</b><span>${ech(r.titre)}${r.date && r.date !== 'À renseigner' ? `, ${ech(r.date)}` : ''}</span>
        ${note(r) ? `<span class="resultat-note">${note(r)}</span>` : ''}</span>
    </button></li>`;
  if (!recherche.trim()) return '';
  const { resultats, suggestions, demande } = resultatsAffiches();
  const peutEtre = suggestions.length
    ? `<p class="peut-etre"><span>Tu cherchais peut-être</span>${suggestions.map((x) => `<button type="button" class="puce" data-suggestion="${ech(x)}">${ech(x)}</button>`).join('')}</p>` : '';
  const liste = resultats.length ? `<ul class="resultats">${resultats.map(ligne).join('')}</ul>` : '';
  let etat = '';
  if (web.enCours) etat = '<p class="legende recherche-etat" data-etat="cherche">Recherche sur le web…</p>';
  else if (!resultats.length) etat = `<p class="legende resultat-rien">${suggestions.length ? '' : `Rien trouvé pour « ${ech(demande)} »${web.etat === 'coupe' ? ' dans les fiches enregistrées' : ''}. `}Tu peux aussi prendre l'œuvre en photo, juste en dessous.</p>`;
  return peutEtre + liste + etat;
}
function noteWeb() {
  if (web.etat === 'coupe') return `Le web ne répond pas d'ici : la recherche se limite aux ${CATALOGUE.length} fiches enregistrées dans l'app. Elle reprendra dès que la connexion revient.`;
  return 'La recherche interroge Wikidata et Wikipédia en direct. Les fiches trouvées sont à confronter au musée avant de les apprendre.';
}
function majResultats() {
  const liste = document.getElementById('resultats');
  if (!liste) return;
  liste.innerHTML = listeResultats();
  apostrophes(liste);
  const note = document.getElementById('note-web');
  note.textContent = noteWeb();
  note.dataset.web = web.etat;
  apostrophes(note);
}
function vueAjouter() {
  return `<main class="page page-ajouter">
    <h1 class="marque">MAYART</h1>
    <h2 class="page-titre" tabindex="-1" data-focus>Ajouter une œuvre</h2>
    <label class="champ-recherche">Cherche l'œuvre : l'image et la fiche arrivent toutes seules
      <input type="search" data-recherche value="${ech(recherche)}" placeholder="Artiste ou titre, même approximatif" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
    <div id="resultats" aria-live="polite">${listeResultats()}</div>
    <p class="ou"><span>ou</span></p>
    <div class="photos">
      <label class="principal fichier">${ICONES.appareil}<span>Prendre une photo</span><input type="file" accept="image/*" capture="environment" data-photo class="cache"></label>
      <label class="secondaire fichier">Choisir dans mes photos<input type="file" accept="image/*" data-photo class="cache"></label>
    </div>
    <p class="legende legende-depot">Sur ordinateur, tu peux aussi glisser une image ici depuis ton bureau.</p>
    <p class="legende" id="note-web" data-web="${web.etat}">${noteWeb()}</p>
  </main>
  <div class="bas">${navigation('ajouter')}</div>`;
}

const nombre = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
function carteDepuisBrouillon(b, id) {
  const c = {
    id, question: b.question, artiste: b.artiste || '', titre: b.titre || '', titreAlt: b.titreAlt, date: b.date || 'À renseigner', technique: b.technique || 'À renseigner',
    h: nombre(b.h), l: nombre(b.l), p: nombre(b.p), lieu: b.lieu || 'À renseigner', forme: b.forme, alt: b.alt || '',
    image: b.image && !b.image.startsWith('data:') ? b.image : null, ratio: b.ratio || null,
    source: b.source || null, doutes: b.doutes || {},
  };
  if (b.suggestions?.length) c.suggestions = b.suggestions;
  if (b.liensMusees?.length) c.liens = b.liensMusees;
  if (b.diam && !c.forme) c.diam = nombre(b.diam);
  if ((b.imageLibre === false && estDuWeb(b.image)) || b.imageSousDroitsChoisie) c.imageSousDroits = true;
  if (c.forme === 'tondo' && c.h) { c.diam = c.h; c.l = c.l || c.h; }
  return c;
}

// Après une recherche : un seul écran pour confirmer. La fiche complète ne s'ouvre que si on veut la corriger.
function vueConfirmer() {
  const b = vue.brouillon;
  const c = carteDepuisBrouillon(b, 'brouillon');
  const doutes = Object.values(b.doutes || {});
  const image = b.image
    ? `<div class="apercu-recto"><div class="ambiance" style="background-image:url('${ech(b.image)}')"></div><img src="${ech(b.image)}" alt="${ech(b.alt || '')}"></div>
       <button type="button" class="secondaire changer-image" data-action="changer-image">Ce n'est pas la bonne image ? En choisir une autre</button>`
    : `<div class="sans-image"><button type="button" class="principal" data-action="changer-image"><span>Choisir une image</span></button><p>Pas d'image trouvée pour cette œuvre. Enregistre-en une depuis le web puis choisis-la ici, maintenant ou plus tard depuis le mur.</p>
        <a class="secondaire" href="${ech(rechercheDImages(c))}" target="_blank" rel="noopener">Chercher une image sur le web</a>
        <label class="secondaire fichier">Ajouter ma photo<input type="file" accept="image/*" data-image-brouillon class="cache"></label></div>`;
  return `<main class="page">
    <h1 class="marque">MAYART</h1>
    <h2 class="page-titre" tabindex="-1" data-focus>C'est bien cette œuvre ?</h2>
    ${b.reconnue ? `<div class="reconnue">${b.photo && b.image !== b.photo.src ? `<img src="${ech(b.photo.src)}" alt="Ta photo">` : ''}<p>${ech(b.reconnue)}</p></div>` : ''}
    ${image}
    <div class="confirmer">
      <p class="artiste">${ech(c.artiste)}</p>
      <p class="titre">${ech(c.titre)}</p>
      <dl class="fiche">
        <div class="fiche-gros"><dt>Date</dt><dd>${ech(c.date)}</dd></div>
        <div class="fiche-gros"><dt>Dimensions</dt><dd class="mesure" data-dimensions>${dimensions(c)}</dd></div>
        <div class="fiche-rang"><dt>Technique</dt><dd>${ech(c.technique)}</dd></div>
        <div class="fiche-rang"><dt>Lieu</dt><dd>${ech(c.lieu)}</dd></div>
      </dl>
      <label class="champ-profondeur">Profondeur (cm)${b.p ? '' : ', pour une œuvre en volume'}
        <input data-champ="p" data-profondeur value="${b.p ? fr(nombre(b.p)) : ''}" inputmode="decimal" autocomplete="off" placeholder="Par exemple 35"></label>
      ${doutes.map((d) => `<p class="doute-note">${ICONES.doute} ${ech(d)}</p>`).join('')}
      <p class="legende" role="status">${b.verification === 'encours' ? 'Je confronte la fiche au musée et à Wikipédia…'
    : b.source?.verifiee ? `Fiche vérifiée auprès de <a href="${ech(b.source.url)}" target="_blank" rel="noopener">${ech(b.source.nom)}</a>.`
      : `Fiche remplie depuis <a href="${ech(b.source.url)}" target="_blank" rel="noopener">${ech(b.source.nom)}</a>${b.liensMusees?.length ? ', le musée ne publie pas ses données' : ', aucun musée relié'} : à confronter avant de l'apprendre.`}
      ${(b.liensMusees || []).filter((m) => m.url !== b.source?.url).map((m) => ` <a href="${ech(m.url)}" target="_blank" rel="noopener">Fiche ${ech(m.nom)}</a>`).join(' ·')}${b.imageLibre === false ? ' L\'image vient de Wikipédia et reste sous droits : elle est gardée sur ton téléphone, pour ton usage personnel.' : ''}</p>
    </div>
    <button type="button" class="principal" data-action="confirmer-ajout"><span>Ajouter au mur</span></button>
    <button type="button" class="secondaire" data-action="corriger">Corriger la fiche d'abord</button>
    <button type="button" class="secondaire secondaire-discret" data-action="annuler-ajout">Revenir à la recherche</button>
  </main>`;
}

// Fiche complète : pour partir de sa propre photo (deux champs suffisent) ou corriger une fiche trouvée.
function vueValidation() {
  const b = vue.brouillon;
  const champ = (nom, libelle, attr = '') => `<label>${libelle}<input data-champ="${nom}" value="${ech(typeof b[nom] === 'number' ? fr(b[nom]) : b[nom] ?? '')}" ${attr}>${b.doutes?.[nom] ? `<span class="doute-note">${ICONES.doute} ${ech(b.doutes[nom])}</span>` : ''}</label>`;
  const img = b.image ? `<div class="apercu-recto"><div class="ambiance" style="background-image:url('${ech(b.image)}')"></div><img src="${ech(b.image)}" alt="" class="${b.forme === 'tondo' ? 'rond' : ''}"></div>` : '';
  return `<main class="page">
    <h1 class="marque">MAYART</h1>
    <h2 class="page-titre" tabindex="-1" data-focus>${b.edition ? 'Modifier la fiche' : b.source ? 'Corriger la fiche' : 'Ta nouvelle œuvre'}</h2>
    <p class="legende">${b.edition || b.source ? 'Corrige ce qui doit l\'être : une erreur apprise se paie le jour de l\'écrit.' : 'L\'artiste et le titre suffisent pour commencer. Le reste peut attendre.'}</p>
    ${img}
    <button type="button" class="secondaire changer-image" data-action="changer-image">${b.image ? 'Changer l\'image' : 'Choisir une image'}</button>
    ${b.reconnue ? `<p class="doute-note">${ICONES.doute} ${ech(b.reconnue)}</p>` : ''}
    <form class="formulaire" data-formulaire>
      ${champ('artiste', 'Artiste', 'required autocomplete="off"')}
      ${champ('titre', 'Titre', 'required autocomplete="off"')}
      <details class="plus-details" ${b.edition || b.source || vue.detailsOuverts ? 'open' : ''}>
        <summary>Date, technique, dimensions, lieu, catégorie</summary>
        ${champ('date', 'Date')}
        ${champ('technique', 'Technique')}
        <div class="trois">${champ('h', b.forme === 'tondo' ? 'Diamètre (cm)' : 'Hauteur (cm)', 'inputmode="decimal"')}${b.forme === 'tondo' ? '' : champ('l', 'Largeur (cm)', 'inputmode="decimal"')}${champ('p', 'Profondeur (cm)', 'inputmode="decimal"')}</div>
        <p class="legende">La profondeur ne concerne que les œuvres en volume : sculpture, installation, objet.</p>
        ${b.doutes?.dimensions ? `<span class="doute-note">${ICONES.doute} ${ech(b.doutes.dimensions)}</span>` : ''}
        ${champ('lieu', 'Lieu de conservation')}
        <label>Catégorie<select data-champ="question"><option value="" ${b.question ? '' : 'selected'}>Sans catégorie</option>${Object.entries(QUESTIONS).map(([id, nom]) => `<option value="${id}" ${b.question === id ? 'selected' : ''}>${ech(nom)}</option>`).join('')}</select></label>
      </details>
      <p class="legende" id="erreur-formulaire" role="alert"></p>
      <button type="submit" class="principal"><span>${b.edition ? 'Enregistrer la fiche' : 'Ajouter au mur'}</span></button>
      <button type="button" class="secondaire secondaire-discret" data-action="${b.edition ? 'annuler-modification' : 'annuler-ajout'}">${b.edition ? 'Ne rien changer' : 'Abandonner'}</button>
    </form>
  </main>`;
}

// ---------- Choisir l'image d'une fiche ----------
// Propositions automatiques (Wikidata, Commons, les Wikipédias), ou à la main : Google Images, puis
// « Coller l'image copiée » (appui long > Copier sur téléphone, Copier l'image puis Ctrl+V sur ordinateur),
// ou une photo de l'appareil. L'image choisie est copiée tout de suite sur l'appareil.
let propositions = { pour: null, etat: 'rien', images: [] };
function feuilleImages() {
  const b = vue.brouillon;
  if (!b) return;
  const c = carteDepuisBrouillon(b, 'brouillon');
  if (propositions.pour !== b) {
    propositions = { pour: b, etat: 'cherche', images: [] };
    imagesProposees(b).then((images) => { if (propositions.pour === b) { propositions.images = images; propositions.etat = 'fait'; if (document.querySelector('[data-feuille-images]')) feuilleImages(); } })
      .catch(() => { if (propositions.pour === b) { propositions.etat = 'erreur'; if (document.querySelector('[data-feuille-images]')) feuilleImages(); } });
  }
  let f = document.querySelector('.feuille');
  if (!f) { f = document.createElement('div'); f.className = 'feuille'; document.body.appendChild(f); }
  const vignettes = propositions.images.map((i, n) => `<li><button type="button" class="choix-image" data-choisir-image="${n}" aria-label="Choisir l'image ${n + 1} (${ech(i.source)})"><img src="${ech(i.src)}" alt="" loading="lazy"><span>${ech(i.source)}</span></button></li>`).join('');
  const etat = propositions.etat === 'cherche' ? 'Je cherche les images connues de cette œuvre…'
    : propositions.etat === 'erreur' ? 'Les propositions n\'ont pas pu être chargées (connexion ?).'
      : propositions.images.length ? 'Touche la bonne image.' : 'Aucune autre image connue pour cette œuvre : passe par Google Images ou par tes photos.';
  f.innerHTML = `<div class="feuille-fond" data-action="fermer-feuille"></div>
    <div class="feuille-corps feuille-images" role="dialog" aria-modal="true" aria-labelledby="titre-feuille" data-feuille-images>
      <h2 id="titre-feuille" tabindex="-1">Choisir l'image</h2>
      <p class="legende" role="status">${etat}</p>
      ${vignettes ? `<ul class="choix-images">${vignettes}</ul>` : ''}
      <div class="images-actions">
        <a class="secondaire" href="${ech(rechercheDImages(c))}" target="_blank" rel="noopener">Chercher sur Google Images</a>
        <button type="button" class="secondaire" data-action="coller-image">Coller l'image copiée</button>
        <label class="secondaire fichier">Choisir dans mes photos<input type="file" accept="image/*" data-image-brouillon class="cache"></label>
      </div>
      <p class="legende">Sur Google Images : appui long sur la bonne image, « Copier », puis reviens ici et touche « Coller l'image copiée ». Sur ordinateur : clic droit, « Copier l'image », puis Ctrl+V ici.</p>
      <button type="button" class="secondaire secondaire-discret" data-action="fermer-feuille">Garder l'image actuelle</button>
    </div>`;
  apostrophes(f);
}
async function poserImage(image) {
  const b = vue.brouillon;
  if (!b || !image) return;
  lireBrouillon();
  Object.assign(b, { image: image.src, ratio: image.ratio, imageLibre: undefined, imageMusee: false, attente: null, locale: null });
  if (image.sousDroits) b.imageSousDroitsChoisie = true;
  document.querySelector('.feuille')?.remove();
  afficher();
  toast('Image changée', false);
}
// Une image du web est copiée sur l'appareil ; si son site refuse, le serveur de Mayart la relaie.
async function imageDepuisAdresse(adresse) {
  try { return await lireImage(await telecharger(adresse)); } catch { /* le site refuse les appels d'une page : on passe par le serveur */ }
  return lireImage(await telecharger(adresseServeur(`api/image?${new URLSearchParams({ url: adresse })}`)));
}
async function choisirProposition(n) {
  const i = propositions.images[n];
  if (!i) return;
  toast('Copie de l\'image…', false);
  try { const image = await imageDepuisAdresse(i.src); poserImage({ ...image, sousDroits: !i.libre }); } catch { toast('Cette image n\'a pas pu être copiée. Essaie une autre.', false); }
}
async function collerDepuis(donnees) {
  const fichier = donnees.fichier;
  try {
    if (fichier) return poserImage(await lireImage(fichier));
    const adresse = /https?:\/\/\S+/.exec(donnees.texte || '')?.[0];
    if (adresse) { toast('Copie de l\'image…', false); return poserImage({ ...(await imageDepuisAdresse(adresse)), sousDroits: true }); }
  } catch { return toast('Cette image n\'a pas pu être lue. Sur Google Images, ouvre l\'image en grand avant de la copier.', false); }
  return toast('Rien à coller : copie d\'abord une image (appui long sur l\'image, « Copier »).', false);
}
async function collerImage() {
  try {
    const elements = await navigator.clipboard.read();
    for (const el of elements) {
      const type = el.types.find((t) => t.startsWith('image/'));
      if (type) return collerDepuis({ fichier: await el.getType(type) });
    }
    for (const el of elements) if (el.types.includes('text/plain')) return collerDepuis({ texte: await (await el.getType('text/plain')).text() });
    return collerDepuis({});
  } catch {
    try { return collerDepuis({ texte: await navigator.clipboard.readText() }); } catch { return toast('Le navigateur refuse l\'accès au presse-papiers. Enregistre l\'image puis passe par « Choisir dans mes photos ».', false); }
  }
}
document.addEventListener('paste', (ev) => {
  if (!document.querySelector('[data-feuille-images]')) return;
  const fichier = [...(ev.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
  ev.preventDefault();
  collerDepuis({ fichier, texte: ev.clipboardData?.getData('text') });
});

function lireImage(fichier) {
  return new Promise((resoudre, rejeter) => {
    const url = URL.createObjectURL(fichier);
    const image = new Image();
    image.onload = () => {
      const k = Math.min(1, 1000 / Math.max(image.width, image.height));
      const toile = document.createElement('canvas');
      toile.width = Math.round(image.width * k); toile.height = Math.round(image.height * k);
      toile.getContext('2d').drawImage(image, 0, 0, toile.width, toile.height);
      URL.revokeObjectURL(url);
      resoudre({ src: toile.toDataURL('image/jpeg', 0.82), ratio: toile.width / toile.height });
    };
    image.onerror = () => { URL.revokeObjectURL(url); rejeter(new Error('image illisible')); };
    image.src = url;
  });
}

function lireBrouillon() {
  const b = vue.brouillon;
  racine.querySelectorAll('[data-champ]').forEach((el) => {
    b[el.dataset.champ] = el.value.trim();
  });
  vue.detailsOuverts = racine.querySelector('.plus-details')?.open;
}

// Une image trouvée sur le web est téléchargée dès l'écran de confirmation, pour être gardée sur l'appareil.
const estDuWeb = (adresse) => /^https?:/.test(adresse || '');
// ---------- Partir d'une photo : le serveur demande à Claude de quelle œuvre il s'agit ----------
// Puis la fiche vient de Wikidata, comme pour une recherche, et la personne confirme. Si rien n'est reconnu
// (ou sans serveur, sur une page statique), on garde la photo et la fiche se remplit à la main.
const PATIENCE_RECONNAISSANCE = 45000;
// L'app publiée sur GitHub Pages n'a pas de serveur : elle demande la reconnaissance au serveur Railway.
const SERVEUR_RAILWAY = 'https://mayart-production.up.railway.app';
const adresseReconnaissance = () => adresseServeur('api/reconnaitre');
const PANNES = {
  cle: 'La reconnaissance n\'est pas encore branchée : il manque la clé sur le serveur.',
  limite: 'Beaucoup de photos en peu de temps : réessaie dans une heure.',
  taille: 'Cette photo est trop lourde pour la reconnaissance.',
  service: 'Le service de reconnaissance a répondu une erreur.',
  reseau: 'Le serveur de reconnaissance n\'a pas répondu.',
};
function vueReconnaissance() {
  return `<main class="page">
    <h1 class="marque">MAYART</h1>
    <h2 class="page-titre" tabindex="-1" data-focus>Je regarde ta photo…</h2>
    <div class="apercu-recto"><img src="${ech(vue.photo.src)}" alt="Ta photo"></div>
    <p class="legende" role="status" aria-busy="true">Je cherche de quelle œuvre il s'agit, puis sa fiche. Quelques secondes.</p>
    <button type="button" class="secondaire" data-action="remplir-moi-meme">Remplir la fiche moi-même</button>
  </main>`;
}
// Une œuvre saisie à la main entre dans la catégorie affichée sur le mur ; sinon dans celle que sa fiche suggère.
const brouillonPhoto = (photo, champs = {}) => ({ question: filtre !== 'tout' ? filtre : categorieProposee(champs), doutes: {}, image: photo.src, ratio: photo.ratio, ...champs });
async function reconnaitrePhoto(photo) {
  const jeton = Symbol('reconnaissance');
  aller({ nom: 'reconnaissance', photo, jeton });
  const encore = () => vue.nom === 'reconnaissance' && vue.jeton === jeton;
  let r = null; let panne = null;
  const controleur = new AbortController();
  const patience = setTimeout(() => controleur.abort(), PATIENCE_RECONNAISSANCE);
  try {
    const reponse = await fetch(adresseReconnaissance(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: photo.src }), signal: controleur.signal });
    if (reponse.ok) r = await reponse.json();
    else panne = (await reponse.json().catch(() => ({}))).erreur || (reponse.status === 404 || reponse.status === 405 || reponse.status === 501 ? 'absent' : 'service');
  } catch { panne = 'reseau'; } finally { clearTimeout(patience); }
  if (!encore()) return;
  if (!r?.trouve) {
    aller({ nom: 'validation', brouillon: brouillonPhoto(photo) });
    const pourquoi = r ? 'Je n\'ai pas reconnu cette œuvre.' : PANNES[panne] || 'La reconnaissance n\'est pas disponible sur cette version de l\'app.';
    return toast(`${pourquoi} Remplis la fiche, ta photo est gardée.`, false);
  }
  // La fiche Wikidata n'est retenue que si l'artiste et l'année concordent avec ce que Claude a reconnu.
  const essais = recherchesPour(r);
  const nom = essais[0];
  let fiche = null;
  for (const essai of essais) {
    try { fiche = choisirFiche(r, (await chercherSurLeWeb(essai)).resultats); } catch { fiche = null; break; }
    if (fiche || !encore()) break;
  }
  if (!encore()) return;
  recherche = nom;
  const reconnue = `Reconnue d'après ta photo : ${r.artiste}, ${r.titre}. Vérifie que c'est la bonne œuvre.`;
  if (fiche && !carteDuMur(fiche)) {
    const b = { ...fiche, doutes: { ...fiche.doutes }, photo, reconnue };
    if (!b.image) Object.assign(b, { image: photo.src, ratio: photo.ratio });
    preparerImage(b);
    fiabiliser(b);
    return aller({ nom: 'confirmer', brouillon: b });
  }
  if (fiche) { aller({ nom: 'ajouter' }); return toast(`${r.titre} est déjà sur le mur`, false); }
  // Pas de fiche trouvée sur le web : ce que Claude a reconnu, à vérifier, avec la photo.
  aller({ nom: 'validation', brouillon: brouillonPhoto(photo, { artiste: r.artiste, titre: r.titre, date: r.date, lieu: r.lieu || undefined, reconnue }) });
}

// Fiabiliser une fiche trouvée sur le web, pendant que la personne la regarde : d'abord le musée qui conserve
// l'œuvre (sa fiche l'emporte sur Wikidata), puis l'infobox Wikipédia pour les dimensions qui manquent encore.
function fiabiliser(b) {
  if (b.attenteFiabilite) return b.attenteFiabilite;
  const ids = b.musees || [];
  b.liensMusees = ids.map(({ propriete, id }) => ({ nom: MUSEES[propriete].nom, url: MUSEES[propriete].page(id) }));
  b.verification = 'encours';
  b.attenteFiabilite = (async () => {
    for (const { propriete, id } of ids.filter((x) => MUSEES[x.propriete].donnees)) {
      const musee = MUSEES[propriete];
      try {
        const r = await fetch(adresseServeur(`api/musee?${new URLSearchParams({ source: musee.cle, id })}`), { credentials: 'omit' });
        if (!r.ok) continue;
        Object.assign(b, appliquerReleve(b, await r.json(), { nom: musee.nom, url: musee.page(id) }));
        break;
      } catch { /* musée injoignable : on garde Wikidata et on le dit */ }
    }
    try { Object.assign(b, await completerDimensions(b)); } catch { /* Wikipédia injoignable */ }
  })().finally(() => {
    b.verification = 'faite';
    if (vue.nom === 'confirmer' && vue.brouillon === b && !document.activeElement?.matches('[data-profondeur]')) afficher();
  });
  return b.attenteFiabilite;
}

function preparerImage(b) {
  if (!estDuWeb(b.image) || b.attente) return;
  b.attente = telecharger(b.image).then(lireImage).then((image) => { b.locale = image; }).catch(() => {});
}
const pause = (ms) => new Promise((resoudre) => { setTimeout(resoudre, ms); });

async function enregistrerBrouillon() {
  lireBrouillon();
  const b = vue.brouillon;
  if (!b.artiste || !b.titre) {
    const erreur = document.getElementById('erreur-formulaire');
    if (erreur) erreur.textContent = 'Il manque l\'artiste ou le titre.';
    return;
  }
  if (b.enCours) return;
  if (b.edition) return enregistrerModification();
  b.enCours = true;
  if ((b.attente && !b.locale) || b.verification === 'encours') {
    racine.querySelectorAll('.principal').forEach((bouton) => { bouton.setAttribute('aria-busy', 'true'); bouton.querySelector('span').textContent = 'Ajout en cours…'; });
    await Promise.race([Promise.all([b.attente, b.attenteFiabilite]), pause(PATIENCE_WEB)]);
  }
  const id = b.id || `perso-${Date.now()}`;
  const nouvelle = carteDepuisBrouillon(b, id);
  nouvelle.cree = Date.now(); nouvelle.maj = nouvelle.cree;
  delete donnees.effacees[id];
  const image = b.image?.startsWith('data:') ? { src: b.image, ratio: b.ratio } : b.locale || null;
  if (image && nouvelle.imageSousDroits) image.sousDroits = true;
  donnees.ajoutees.push(nouvelle);
  donnees.supprimees = donnees.supprimees.filter((x) => x !== id);
  donnees.etats[id] = plan.etatNeuf(new Date());
  recherche = '';
  enregistrer(donnees);
  const gardee = image ? await garderImageDe(id, image) : true;
  aller({ nom: 'mur' });
  if (!imageDe(nouvelle)) toast('Œuvre ajoutée. Elle attend son image, en bas du mur.', false);
  else if (!gardee) toast('Œuvre ajoutée, mais l\'image n\'a pas pu être gardée : il n\'y a plus de place sur cet appareil.', false);
  else if (estDuWeb(b.image) && !b.locale) toast('Œuvre ajoutée. Son image n\'a pas pu être copiée : elle ne s\'affichera qu\'avec une connexion.', false);
  else toast('Œuvre ajoutée au mur', false);
}

// ---------- Modifier une fiche ----------
const CHAMPS_FICHE = ['artiste', 'titre', 'date', 'technique', 'h', 'l', 'p', 'diam', 'lieu', 'question'];
function modifierCarte() {
  const c = carte(vue.id);
  if (!c) return;
  const img = imageDe(c);
  aller({ nom: 'validation', retour: { ...vue }, brouillon: { ...c, doutes: { ...c.doutes }, edition: c.id, image: img?.src || null, ratio: img?.ratio || null, imageInitiale: img?.src || null } });
}
async function enregistrerModification() {
  const b = vue.brouillon; const retour = vue.retour;
  const avant = carte(b.edition);
  if (!avant) return aller({ nom: 'mur' });
  b.enCours = true;
  const apres = carteDepuisBrouillon({ ...b, image: avant.image, ratio: avant.ratio }, avant.id);
  if (avant.forme === 'tondo') { apres.forme = 'tondo'; apres.diam = apres.h; apres.l = apres.h; }
  const change = CHAMPS_FICHE.filter((k) => (apres[k] ?? null) !== (avant[k] ?? null));
  // Un champ corrigé à la main n'est plus « à vérifier » : son doute tombe. La fiche garde la trace de la correction.
  const doutes = { ...avant.doutes };
  for (const k of change) delete doutes[['h', 'l', 'p', 'diam'].includes(k) ? 'dimensions' : k];
  const corrections = Object.fromEntries(change.map((k) => [k, apres[k] ?? null]));
  if (change.length) {
    const ajoutee = donnees.ajoutees.findIndex((x) => x.id === avant.id);
    const fiche = change.some((k) => k !== 'question');
    if (ajoutee >= 0) donnees.ajoutees[ajoutee] = { ...donnees.ajoutees[ajoutee], ...corrections, doutes, corrigee: donnees.ajoutees[ajoutee].corrigee || (fiche && Boolean(avant.source)), maj: Date.now() };
    else {
      donnees.modifiees[avant.id] = { ...donnees.modifiees[avant.id], ...corrections, doutes, corrigee: donnees.modifiees[avant.id]?.corrigee || fiche };
      marquer(`modifiees:${avant.id}`);
    }
    cacheTags.delete(avant.id);
  }
  enregistrer(donnees);
  let gardee = true;
  if (b.image && b.image !== b.imageInitiale && b.image.startsWith('data:')) gardee = await garderImageDe(avant.id, { src: b.image, ratio: b.ratio });
  if (retour?.nom === 'carte' && carte(avant.id) && imageDe(carte(avant.id))) aller({ ...retour, face: 'verso' }); else aller({ nom: 'mur' });
  toast(!gardee ? 'Fiche enregistrée, mais la nouvelle image n\'a pas pu être gardée : il n\'y a plus de place sur cet appareil.' : change.length || b.image !== b.imageInitiale ? 'Fiche enregistrée' : 'Rien n\'a changé', false);
}

// ---------- Synchronisation entre appareils ----------
const adresseServeur = (chemin) => `${location.hostname.endsWith('github.io') ? `${SERVEUR_RAILWAY}/` : ''}${chemin}`;
let synchro = { etat: lireReglage().phrase ? 'attente' : 'non', enCours: null, minuterie: null }; // etat : non, attente, encours, ok, reseau, phrase, serveur
const accesSynchro = {
  adresse: adresseServeur,
  carnet: () => donnees,
  remplacer(fusion) {
    Object.assign(donnees, fusion);
    cacheTags.clear();
    for (const id of Object.keys(donnees.images)) if (!carte(id)) { delete donnees.images[id]; if (baseImages) oublierImage(id).catch(() => {}); }
    plan = creerPlanificateur(donnees.reglages);
    enregistrerSansSynchro();
  },
  imagesLocales: async () => donnees.images,
  async garderImage(id, image) {
    donnees.images[id] = image;
    if (baseImages) await garderImage(id, image).catch(() => {});
  },
};
function enregistrerSansSynchro() { return ecrire(donnees); }
function lancerSynchro() {
  if (!lireReglage().phrase) { synchro.etat = 'non'; return Promise.resolve(); }
  if (synchro.enCours) { synchro.encore = true; return synchro.enCours; }
  synchro.etat = 'encours'; majEtatSynchro();
  synchro.enCours = synchroniser(accesSynchro).then(({ change }) => {
    synchro.etat = 'ok';
    // Du nouveau venu d'un autre appareil : le mur et les révisions se redessinent ; une carte ouverte n'est pas dérangée.
    if (change && ['mur', 'revisions'].includes(vue.nom) && !document.querySelector('.feuille') && document.activeElement?.tagName !== 'INPUT') afficher();
  }).catch((e) => { synchro.etat = e.raison || 'serveur'; }).finally(() => {
    synchro.enCours = null; majEtatSynchro();
    if (synchro.encore) { synchro.encore = false; prevoirSynchro(); }
  });
  return synchro.enCours;
}
// Après chaque enregistrement, une synchronisation part au bout de deux secondes de calme.
function prevoirSynchro(delai = 2000) {
  if (!lireReglage().phrase) return;
  clearTimeout(synchro.minuterie);
  synchro.minuterie = setTimeout(lancerSynchro, delai);
}
function texteSynchro() {
  const { dernier } = lireReglage();
  const quandDernier = dernier ? (Date.now() - dernier < 90000 ? 'à l\'instant' : `il y a ${libelleIntervalle(Date.now() - dernier)}`) : '';
  return {
    non: 'Base commune', attente: 'Base commune', encours: 'Mise à jour de la base commune…', ok: `Base commune à jour${quandDernier ? `, ${quandDernier}` : ''}`,
    reseau: `Hors connexion${quandDernier ? `, base commune vue ${quandDernier}` : ''} : tes changements partiront au retour du réseau`, phrase: 'Base commune refusée par le serveur', serveur: 'Le serveur de la base commune ne répond pas bien',
  }[synchro.etat];
}
function majEtatSynchro() {
  document.querySelectorAll('[data-etat-synchro]').forEach((el) => { el.textContent = texteSynchro().replaceAll("'", '’'); });
}
window.addEventListener('online', () => prevoirSynchro(500));
// Pendant que l'app est ouverte, elle regarde toutes les 30 secondes si un autre appareil a changé quelque chose.
setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine !== false) lancerSynchro(); }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') prevoirSynchro(300); else if (lireReglage().phrase && !synchro.enCours) lancerSynchro(); });

// ---------- Événements ----------
document.addEventListener('click', (ev) => {
  const onglet = ev.target.closest('.nav a');
  if (onglet) {
    ev.preventDefault();
    adresse(onglet.getAttribute('href'));
    fermerToast();
    return selonAdresse();
  }
  const el = ev.target.closest('[data-action],[data-ouvrir],[data-note],[data-filtre],[data-resultat],[data-suggestion],[data-revision],[data-choix],[data-doute],[data-retirer-tag],[data-ajouter-tag],[data-niveau],[data-filtrer],[data-ordre],[data-choisir-image]');
  if (!el) {
    // Toucher la fiche, hors lien et bouton, retourne la carte comme toucher l'œuvre.
    if (ev.target.closest('[data-retour]') && !ev.target.closest('a, button, input')) retourner();
    return;
  }
  if (el.dataset.ouvrir) return ouvrir(el.dataset.ouvrir);
  if (el.dataset.note) return noter(el.dataset.note);
  if (el.dataset.filtre) { filtre = el.dataset.filtre; return afficher(); }
  if (el.dataset.choisirImage) return choisirProposition(Number(el.dataset.choisirImage));
  if (el.dataset.ordre) {
    filtres.ordre = el.dataset.ordre;
    return majFiltres(`[data-ordre="${el.dataset.ordre}"]`);
  }
  if (el.dataset.filtrer) {
    const [cle, ...reste] = el.dataset.filtrer.split(':'); const valeur = reste.join(':');
    if (!filtres[cle].delete(valeur)) filtres[cle].add(valeur);
    return majFiltres(`[data-filtrer="${CSS.escape(el.dataset.filtrer)}"]`);
  }
  if (el.dataset.revision) return reviser(el.dataset.revision);
  if (el.dataset.choix) return repondre(Number(el.dataset.choix));
  if (el.dataset.niveau) return demarrerQuiz(el.dataset.niveau);
  if (el.dataset.doute) return toast(`À vérifier. ${carte(vue.id).doutes[el.dataset.doute]}`, false);
  if (el.dataset.retirerTag) return changerTags(retirerTag, el.dataset.retirerTag);
  if (el.dataset.ajouterTag) return changerTags(ajouterTag, el.dataset.ajouterTag);
  if (el.dataset.suggestion) {
    recherche = el.dataset.suggestion;
    const champ = racine.querySelector('[data-recherche]');
    champ.value = recherche; chercherSurInternet(); majResultats();
    return champ.focus();
  }
  if (el.dataset.resultat) {
    const r = resultatParId(el.dataset.resultat);
    if (!r) return undefined;
    if (el.dataset.imagePour) return donnerLImage(el.dataset.imagePour, r);
    const brouillon = { ...r, doutes: { ...r.doutes } };
    preparerImage(brouillon);
    fiabiliser(brouillon);
    return aller({ nom: 'confirmer', brouillon });
  }
  const actions = {
    seance: () => demarrerSeance(),
    retourner,
    fermer: () => { fermerToast(); aller({ nom: 'mur' }); },
    mur: () => aller({ nom: 'mur' }),
    revisions: () => aller({ nom: 'revisions' }),
    plein: pleinEcran,
    loupe,
    'fermer-plein': fermerPlein,
    annuler,
    precedente: () => deplacer(-1),
    suivante: () => deplacer(1),
    tags: () => { feuilleTags(); document.getElementById('titre-feuille').focus(); },
    'choisir-tag': feuilleChoixTag,
    'fermer-feuille': fermerFeuille,
    'remplir-moi-meme': () => aller({ nom: 'validation', brouillon: brouillonPhoto(vue.photo) }),
    filtrer: () => { feuilleFiltres(); document.getElementById('titre-feuille').focus(); },
    'effacer-filtres': () => { const dansLaCote = Boolean(el.closest('[data-filtres-cote]')); effacerFiltres(); majFiltres('legend'); (dansLaCote ? document.querySelector('[data-filtres-cote] .tag-filtre') : document.getElementById('titre-feuille'))?.focus(); },
    'tout-montrer': () => { rechercheMur = ''; effacerFiltres(); afficher(); racine.querySelector('[data-recherche-mur]')?.focus({ preventScroll: true }); },
    'fermer-conseil': () => { donnees.conseilIPhoneVu = true; ecrire(donnees); racine.querySelector('.conseil')?.remove(); },
    commentaire: feuilleCommentaire,
    modifier: modifierCarte,
    'annuler-modification': () => aller(vue.retour?.nom === 'carte' && carte(vue.retour.id) ? vue.retour : { nom: 'mur' }),
    synchroniser: () => lancerSynchro(),
    'changer-image': () => { feuilleImages(); document.getElementById('titre-feuille')?.focus(); },
    'coller-image': () => collerImage(),
    'recharger-app': () => rechargerApp(el),
    supprimer: feuilleSuppression,
    'confirmer-suppression': supprimerCarte,
    quiz: feuilleNiveauQuiz,
    'quiz-passer': () => repondreLibre(true),
    'quiz-suivant': quizSuivant,
    'reviser-ratees': () => demarrerSeanceLibre(vue.ratees),
    'confirmer-ajout': enregistrerBrouillon,
    corriger: () => aller({ nom: 'validation', brouillon: vue.brouillon }),
    'annuler-ajout': () => aller({ nom: 'ajouter' }),
  };
  actions[el.dataset.action]?.();
});

// Ordinateur : une image glissée depuis le bureau sur la page Ajouter (ou sur le mur) part en reconnaissance,
// comme une photo choisie.
const fichierImage = (ev) => [...(ev.dataTransfer?.items || [])].some((i) => i.kind === 'file' && i.type.startsWith('image/'));
document.addEventListener('dragover', (ev) => {
  if (!['mur', 'ajouter'].includes(vue.nom) || !fichierImage(ev)) return;
  ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; document.body.classList.add('depot');
});
document.addEventListener('dragleave', (ev) => { if (!ev.relatedTarget) document.body.classList.remove('depot'); });
document.addEventListener('drop', async (ev) => {
  document.body.classList.remove('depot');
  const fichier = [...(ev.dataTransfer?.files || [])].find((f) => f.type.startsWith('image/'));
  if (!['mur', 'ajouter'].includes(vue.nom) || !fichier) return;
  ev.preventDefault();
  let i;
  try { i = await lireImage(fichier); } catch { toast('Cette image n\'a pas pu être lue', false); return; }
  reconnaitrePhoto(i);
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.dataset.image && el.files[0]) {
    let image;
    try { image = await lireImage(el.files[0]); } catch { return toast('Cette image n\'a pas pu être lue', false); }
    const gardee = await garderImageDe(el.dataset.image, image);
    aller({ nom: 'carte', mode: 'feuilleter', id: el.dataset.image, face: 'recto' });
    toast(gardee ? 'Image ajoutée : l\'œuvre entre dans tes révisions' : 'Image ajoutée pour cette visite, mais il n\'y a plus de place pour la garder.', false);
    return;
  }
  if ('photo' in el.dataset && el.files[0]) {
    let i;
    try { i = await lireImage(el.files[0]); } catch { toast('Cette image n\'a pas pu être lue', false); return; }
    reconnaitrePhoto(i);
    return;
  }
  if ('imageBrouillon' in el.dataset && el.files[0]) {
    lireBrouillon();
    try { const i = await lireImage(el.files[0]); Object.assign(vue.brouillon, { image: i.src, ratio: i.ratio, imageLibre: undefined, attente: null, locale: null }); afficher(); } catch { toast('Cette image n\'a pas pu être lue', false); }
    return;
  }
});

document.addEventListener('input', (ev) => {
  if ('recherche' in ev.target.dataset) { recherche = ev.target.value; chercherSurInternet(); majResultats(); }
  if ('rechercheMur' in ev.target.dataset) { rechercheMur = ev.target.value; majMur(); }
  // Écran de confirmation : les dimensions suivent la profondeur tapée.
  if ('profondeur' in ev.target.dataset && vue.nom === 'confirmer') {
    vue.brouillon.p = ev.target.value.trim();
    const dd = racine.querySelector('[data-dimensions]');
    if (dd) dd.textContent = dimensions(carteDepuisBrouillon(vue.brouillon, 'brouillon'));
  }
  if ('tagRecherche' in ev.target.dataset) {
    rechercheTag = ev.target.value;
    const liste = document.getElementById('tags-a-choisir');
    liste.innerHTML = listeTagsAChoisir();
    apostrophes(liste);
  }
});

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  if ('formulaire' in ev.target.dataset) return enregistrerBrouillon();
  if ('formQuiz' in ev.target.dataset) return repondreLibre();
  if ('formCommentaire' in ev.target.dataset) return enregistrerCommentaire(ev.target.querySelector('textarea').value);
  if ('formTag' in ev.target.dataset) {
    const champ = ev.target.querySelector('input');
    if (nettoyerTag(champ.value)) changerTags(ajouterTag, champ.value);
    document.getElementById('nouveau-tag')?.focus();
  }
  // Entrée dans « Réviser par tag » : le tag tapé, s'il existe, sinon le premier proposé.
  if ('formChoixTag' in ev.target.dataset) {
    const cle = normaliser(rechercheTag);
    const tags = tousLesTags().map(([t]) => t).filter((t) => normaliser(t).includes(cle));
    const choisi = tags.find((t) => normaliser(t) === cle) || (cle && tags[0]);
    if (choisi) reviser(`tag:${choisi}`);
  }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (document.querySelector('.plein')) return fermerPlein();
    if (document.querySelector('.feuille')) return fermerFeuille();
    if (vue.nom === 'carte') return aller({ nom: 'mur' });
    if (vue.nom === 'quiz') return aller({ nom: 'revisions' });
  }
  if (ev.target.matches('input, select, textarea') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (document.querySelector('.feuille, .plein')) return;
  if (vue.nom === 'mur' && ev.key === '/') { ev.preventDefault(); return racine.querySelector('[data-recherche-mur]')?.focus(); }
  if (vue.nom === 'carte' && (ev.key === 'e' || ev.key === 'f')) return racine.querySelector(`[data-action="${ev.key === 'e' ? 'modifier' : 'plein'}"]`)?.click();
  if (vue.nom === 'quiz') {
    if ('1234'.includes(ev.key)) return repondre(Number(ev.key) - 1);
    if (ev.key === 'Enter' && !ev.target.closest('button, a')) return quizSuivant();
    return;
  }
  if (vue.nom !== 'carte') return;
  if (ev.key === ' ') {
    // Sur un bouton, Espace garde son rôle habituel (le recto est lui-même un bouton).
    if (ev.target.closest('button, a, summary')) return;
    ev.preventDefault(); return retourner();
  }
  if (vue.face === 'verso' && vue.mode === 'seance' && '1234'.includes(ev.key)) return noter(['revoir', 'difficile', 'su', 'facile'][Number(ev.key) - 1]);
  if (vue.mode === 'feuilleter' && ev.key === 'ArrowRight') return deplacer(1);
  if (vue.mode === 'feuilleter' && ev.key === 'ArrowLeft') return deplacer(-1);
  if (ev.key === 'z' && derniereNote) annuler();
});

// Glissement : la carte suit le doigt et s'incline, au recto comme au verso. En séance il note
// (à gauche « À revoir », à droite « Su ») ; en mode Feuilleter il change d'œuvre.
// Il ne part jamais des bords de l'écran, réservés aux gestes du téléphone.
let geste = null;
const BORD = 28; const SEUIL = 72;
document.addEventListener('pointerdown', (ev) => {
  const zone = ev.target.closest('[data-glisser]');
  if (!zone || vue.nom !== 'carte' || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  if (ev.clientX < BORD || ev.clientX > window.innerWidth - BORD) return;
  geste = { x: ev.clientX, y: ev.clientY, zone, note: vue.mode === 'seance', actif: false, tampon: zone.querySelector('.tampon') };
});
document.addEventListener('pointermove', (ev) => {
  if (!geste) return;
  const dx = ev.clientX - geste.x; const dy = ev.clientY - geste.y;
  if (!geste.actif) {
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { geste = null; return; }
    if (Math.abs(dx) < 12) return;
    geste.actif = true;
    geste.zone.style.transition = 'none';
  }
  geste.zone.style.transform = `translateX(${dx}px) rotate(${dx / 26}deg)`;
  if (geste.note) {
    const cible = Math.abs(dx) > SEUIL ? (dx < 0 ? 'revoir' : 'su') : null;
    racine.querySelectorAll('.note').forEach((b) => b.classList.toggle('visee', b.dataset.note === cible));
    if (geste.tampon) {
      geste.tampon.textContent = dx < 0 ? LIBELLES.revoir : LIBELLES.su;
      geste.tampon.dataset.note = dx < 0 ? 'revoir' : 'su';
      geste.tampon.style.opacity = String(Math.min(1, Math.abs(dx) / SEUIL));
    }
  }
});
function finDeGeste(ev) {
  if (!geste) return;
  const dx = ev.clientX - geste.x; const g = geste; geste = null;
  racine.querySelectorAll('.note.visee').forEach((b) => b.classList.remove('visee'));
  const valide = g.actif && ev.type !== 'pointercancel' && Math.abs(dx) > SEUIL;
  if (g.actif && ev.pointerType === 'mouse') {
    // À la souris, un clic suit le relâchement : il ne doit pas retourner la carte.
    const avaler = (e) => { e.stopPropagation(); e.preventDefault(); };
    window.addEventListener('click', avaler, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', avaler, { capture: true }), 50);
  }
  if (!valide) {
    g.zone.style.transition = 'transform .24s cubic-bezier(.2,.8,.2,1)';
    g.zone.style.transform = '';
    if (g.tampon) g.tampon.style.opacity = '0';
    return;
  }
  if (g.note) noter(dx < 0 ? 'revoir' : 'su'); else deplacer(dx < 0 ? 1 : -1);
}
document.addEventListener('pointerup', finDeGeste);
document.addEventListener('pointercancel', finDeGeste);
// Safari (iPhone, iPad) : dès qu'un glissement lui paraît être un défilement de page, il le prend pour lui et
// interrompt le geste (pointercancel), même quand il n'y a rien à faire défiler. Tant qu'un geste est en cours
// sur la carte et qu'il part à l'horizontale, on le lui retire avant qu'il ne décide.
document.addEventListener('touchmove', (ev) => {
  if (!geste || ev.touches.length !== 1 || !ev.cancelable) return;
  const t = ev.touches[0];
  const dx = Math.abs(t.clientX - geste.x); const dy = Math.abs(t.clientY - geste.y);
  if (geste.actif || (dx > 4 && dx > dy)) ev.preventDefault();
}, { passive: false });
// Safari sur ordinateur fait glisser l'image elle-même (comme pour la copier ailleurs) au lieu de la carte.
document.addEventListener('dragstart', (ev) => { if (ev.target.closest?.('[data-glisser], .fantome')) ev.preventDefault(); });

// Appui long sur le nom Mayart : une olive traverse l'écran en roulant. Sans animation si l'appareil le demande.
let appuiLogo = null;
function faireRoulerUneOlive() {
  if (document.querySelector('.olive-roule')) return;
  const o = document.createElement('div');
  o.className = 'olive-roule';
  o.innerHTML = OLIVE();
  document.body.appendChild(o);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { o.classList.add('olive-immobile'); setTimeout(() => o.remove(), 1600); return; }
  o.addEventListener('animationend', () => o.remove(), { once: true });
}
document.addEventListener('pointerdown', (ev) => {
  if (!ev.target.closest('.marque')) return;
  clearTimeout(appuiLogo);
  appuiLogo = setTimeout(faireRoulerUneOlive, 600);
});
for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'scroll']) document.addEventListener(type, () => clearTimeout(appuiLogo), { passive: true, capture: true });
document.addEventListener('contextmenu', (ev) => { if (ev.target.closest('.marque')) ev.preventDefault(); });

// Filet de sécurité : juste après un glissement rapide, Chrome n'émet pas le clic du toucher suivant.
// Un toucher net sur un bouton doit toujours agir : si aucun clic ne suit, on le déclenche, une seule fois.
let toucher = null; let secours = null; let clicDeSecours = false; let ignorerClicJusqua = 0; let ignorerSur = null;
document.addEventListener('pointerdown', (ev) => {
  const el = ev.pointerType === 'touch' && ev.target.closest('button, a, summary, label');
  toucher = el ? { x: ev.clientX, y: ev.clientY, t: ev.timeStamp, el } : null;
});
document.addEventListener('pointerup', (ev) => {
  const d = toucher; toucher = null;
  if (!d || ev.timeStamp - d.t > 500 || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 10 || !d.el.contains(ev.target)) return;
  clearTimeout(secours);
  secours = setTimeout(() => {
    if (!d.el.isConnected || d.el.disabled) return;
    ignorerClicJusqua = performance.now() + 400; ignorerSur = d.el;
    clicDeSecours = true; d.el.click(); clicDeSecours = false;
  }, 80);
});
window.addEventListener('click', (ev) => {
  if (clicDeSecours) return;
  clearTimeout(secours);
  if (performance.now() < ignorerClicJusqua && ignorerSur?.contains(ev.target)) { ev.stopPropagation(); ev.preventDefault(); }
}, true);

// ---------- Routage : #mur, #revisions, #ajouter ----------
function selonAdresse() {
  const nom = location.hash.replace('#', '');
  if (['revisions', 'ajouter'].includes(nom)) aller({ nom }); else aller({ nom: 'mur' });
}

// ---------- Bouton retour (Android) ----------
// L'app garde une entrée d'historique « de garde » au-dessus de sa page. Retour la consomme : on ferme ce qui est
// ouvert (plein écran, feuille), sinon on revient au mur, puis on remet la garde. Sur le mur, un premier retour
// prévient ; un second dans les deux secondes quitte l'app, puisque plus rien ne le retient.
const DELAI_QUITTER = 2000;
let minuterieQuitter = null;
function poserGarde() {
  try {
    history.replaceState({ mayart: 'base' }, '', location.href);
    history.pushState({ mayart: 'garde' }, '', location.href);
  } catch { /* cadre sans historique : le bouton retour garde son comportement normal */ }
}
window.addEventListener('popstate', (ev) => {
  if (ev.state?.mayart !== 'base') return;
  clearTimeout(minuterieQuitter);
  if (document.querySelector('.plein')) { fermerPlein(); return poserGarde(); }
  if (document.querySelector('.feuille')) { fermerFeuille(); return poserGarde(); }
  if (vue.nom !== 'mur') { fermerToast(); aller({ nom: 'mur' }); return poserGarde(); }
  toast('Appuie encore sur retour pour quitter Mayart', false);
  minuterieQuitter = setTimeout(() => { if (history.state?.mayart === 'base') poserGarde(); }, DELAI_QUITTER);
  return undefined;
});
window.addEventListener('hashchange', () => { if (!/^#(mur|revisions|ajouter)?$/.test(location.hash)) return; selonAdresse(); poserGarde(); });
const imagesLues = chargerImages().catch(() => {});
Promise.race([imagesLues, pause(300)]).then(() => {
  const place = reprendrePlace();
  // Une adresse explicite (#revisions, #ajouter) l'emporte ; sinon on rouvre la page où l'on était.
  if ((!location.hash || location.hash === '#mur') && place.page === 'carte' && place.carte && carte(place.carte)) aller({ nom: 'carte', mode: 'feuilleter', id: place.carte, face: grandEcran() ? 'verso' : 'recto' });
  else if (!location.hash && ['revisions', 'ajouter'].includes(place.page)) aller({ nom: place.page });
  else selonAdresse();
  if (vue.nom === 'mur' && place.defilement) requestAnimationFrame(() => window.scrollTo(0, place.defilement));
  poserGarde();
});
// Au démarrage, une première mise en commun dès que les images de l'appareil sont lues.
imagesLues.then(() => prevoirSynchro(200));

// Hors connexion : un service worker garde l'app et ses images sur l'appareil. Seulement sur un vrai site
// (pas dans un fichier ouvert à la main, ni dans une page d'essai qui l'interdit).
try {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    // Une app installée reste ouverte en arrière-plan : à chaque retour, elle vérifie s'il existe une nouvelle version.
    // Quand elle arrive, l'app se recharge d'elle-même, sauf au milieu d'une carte ou d'une saisie (elle attend le mur).
    const dejaControlee = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register('sw.js').then((inscription) => {
      if (!inscription) return;
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') inscription.update().catch(() => {}); });
      setInterval(() => inscription.update().catch(() => {}), 10 * 60000);
    }).catch(() => {});
    let nouvelleVersion = false;
    const rechargerSiPossible = () => {
      if (!nouvelleVersion || !['mur', 'revisions'].includes(vue.nom) || document.querySelector('.feuille, .plein') || document.activeElement?.matches('input, textarea')) return;
      nouvelleVersion = false; location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!dejaControlee) return; nouvelleVersion = true; rechargerSiPossible(); });
    document.addEventListener('click', () => setTimeout(rechargerSiPossible, 0));
    document.addEventListener('visibilitychange', rechargerSiPossible);
  }
} catch { /* le navigateur refuse : l'app marche quand même, avec le réseau */ }
