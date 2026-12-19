// Parcours des retours du 19 décembre : recherche et filtres du mur, catégories, modification d'une fiche,
// commentaire, tags proposés, profondeur, synchronisation entre deux appareils.
// Lancer : PORT=8765 MAYART_DONNEES=/tmp/carnets node server.mjs, puis node outils/retours.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const URL = process.env.MAYART_URL || 'http://localhost:8765/';
mkdirSync('/tmp/shots', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const erreurs = [];
const WIKIMEDIA = /^https:\/\/[^/]*(wikidata|wikipedia|wikimedia)\.org\//;
async function appareil(w = 390, h = 844, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 1000, isMobile: w < 700, serviceWorkers: 'block', ...opts });
  const p = await ctx.newPage();
  await p.route(WIKIMEDIA, (route) => route.abort());
  p.on('console', (m) => { if (m.type() === 'error' && !WIKIMEDIA.test(m.location().url)) erreurs.push(m.text()); });
  p.on('pageerror', (e) => erreurs.push(e.message));
  await p.goto(URL); await p.waitForSelector('.tuile'); await p.evaluate(() => document.fonts.ready);
  return p;
}
const shot = (p, nom) => p.screenshot({ path: `/tmp/shots/${nom}.png` });
const clic = (p, sel) => p.evaluate((s) => document.querySelector(s).click(), sel);
const tuiles = (p) => p.evaluate(() => [...document.querySelectorAll('.tuile')].map((t) => t.dataset.ouvrir));
const texte = (p, sel) => p.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? null, sel);
const defile = (p) => p.evaluate(() => { const v = document.querySelector('.face-verso'); return v.scrollHeight - v.clientHeight; });
const ouvreVerso = async (p, id) => { await clic(p, `[data-ouvrir="${id}"]`); await p.waitForSelector('.carte'); await p.waitForTimeout(400); await clic(p, '.zone'); await p.waitForTimeout(900); await p.evaluate(() => document.querySelector('.toast')?.remove()); };

// ---------- Mur : recherche, filtres, catégories ----------
const p = await appareil();
console.log('en-tête :', await p.evaluate(() => [...document.querySelectorAll('.mur-tete input, .mur-tete button')].map((e) => e.getAttribute('aria-label') || e.placeholder).join(' | ')), '| catégories :', await p.evaluate(() => [...document.querySelectorAll('.puce')].map((e) => e.textContent).join(' | ')));
console.log('débordement horizontal 390 :', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), '| cibles < 44 px :', await p.evaluate(() => [...document.querySelectorAll('.mur button, .mur input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).map((e) => e.className)));
await shot(p, 'r-mur');
await p.fill('[data-recherche-mur]', 'courbet'); await p.waitForTimeout(100);
console.log('« courbet » :', await tuiles(p), '|', await texte(p, '.info-mur'), '| champ toujours actif :', await p.evaluate(() => document.activeElement.matches('[data-recherche-mur]')));
await p.fill('[data-recherche-mur]', 'rembrant'); await p.waitForTimeout(100);
console.log('« rembrant » (faute) :', await tuiles(p));
await p.fill('[data-recherche-mur]', 'pastel'); await p.waitForTimeout(100);
console.log('« pastel » (technique) :', await tuiles(p));
await p.fill('[data-recherche-mur]', 'zzzz'); await p.waitForTimeout(100);
console.log('« zzzz » :', await texte(p, '.mur-vide')); await shot(p, 'r-mur-vide');
await clic(p, '[data-action="tout-montrer"]'); await p.waitForTimeout(100);
await p.tap('[data-action="filtrer"]'); await p.waitForSelector('.feuille'); await shot(p, 'r-filtres');
console.log('filtres proposés :', await p.evaluate(() => [...document.querySelectorAll('.feuille .filtre-groupe')].map((g) => `${g.querySelector('legend').textContent} : ${[...g.querySelectorAll('button')].map((b) => b.textContent).join(', ')}`).join(' || ')));
await clic(p, '.feuille [data-ordre="ancien"]'); await p.waitForTimeout(100);
console.log('du plus ancien, 4 premières :', await p.evaluate(() => [...document.querySelectorAll('#mur-corps .tuile')].slice(0, 4).map((t) => t.getAttribute('aria-label').slice(0, 40))));
await clic(p, '.feuille [data-ordre="recent"]'); await p.waitForTimeout(100);
console.log('du plus récent, 4 premières :', await p.evaluate(() => [...document.querySelectorAll('#mur-corps .tuile')].slice(0, 4).map((t) => t.getAttribute('aria-label').slice(0, 40))), '| un seul ordre actif :', await p.evaluate(() => document.querySelectorAll('.feuille [data-ordre][aria-pressed="true"]').length));
await clic(p, '.feuille [data-filtrer="supports:toile"]'); await p.waitForTimeout(100);
console.log('récent + toile :', await texte(p, '.feuille .principal'), '| focus gardé sur le filtre :', await p.evaluate(() => document.activeElement.dataset.filtrer));
await clic(p, '.feuille .principal'); await p.waitForTimeout(100);
console.log('mur filtré :', await tuiles(p), '| pastille :', await texte(p, '.pastille-nombre')); await shot(p, 'r-mur-filtre');
// Feuilleter suit la sélection.
await clic(p, '.tuile:not(:has(.etiquette))').catch(() => {});
await clic(p, '[data-action="tout-montrer"]').catch(() => {});
await p.goto(URL); await p.waitForSelector('.tuile');
for (const cat of ['figurations', 'contemporain', 'mondes']) { await clic(p, `.mur [data-filtre="${cat}"]`); await p.waitForTimeout(80); console.log(`catégorie ${cat} :`, (await tuiles(p)).length, 'tuile(s) |', await texte(p, '.info-mur') || await texte(p, '.sans-liste h2')); }
await clic(p, '.mur [data-filtre="tout"]');

// ---------- Fiche : modifier, profondeur, commentaire, tags ----------
await ouvreVerso(p, 'eyck');
console.log('barre de la carte :', await p.evaluate(() => [...document.querySelectorAll('.barre button')].map((b) => b.getAttribute('aria-label')).join(' | ')), '| débordement :', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
await p.tap('[data-action="modifier"]'); await p.waitForSelector('[data-formulaire]'); await shot(p, 'r-modifier');
console.log('formulaire :', await texte(p, '.page-titre'), '| champs :', await p.evaluate(() => [...document.querySelectorAll('[data-champ]')].map((e) => `${e.dataset.champ}=${e.value}`).join(' ; ')), '| case « œuvre ronde » :', await p.evaluate(() => Boolean(document.querySelector('[type="checkbox"]'))));
await p.fill('[data-champ="p"]', '3,5'); await p.fill('[data-champ="date"]', '1433 (21 octobre)'); await p.selectOption('[data-champ="question"]', 'mondes');
await clic(p, '[data-formulaire] .principal'); await p.waitForSelector('.carte'); await p.waitForTimeout(900);
console.log('après modification :', await texte(p, '.toast'), '| date :', await texte(p, '.fiche-gros dd'), '| dimensions :', await texte(p, '.mesure'), '| cote profondeur :', await texte(p, '.cote-h'), '| face :', await p.evaluate(() => document.querySelector('.carte').dataset.face), '| défile de', await defile(p), 'px');
await p.evaluate(() => document.querySelector('.toast')?.remove()); await shot(p, 'r-verso-profondeur');
// Commentaire.
await p.tap('[data-action="commentaire"]'); await p.waitForSelector('#commentaire'); await shot(p, 'r-commentaire-feuille');
await p.fill('#commentaire', 'Devise « Als ich can » sur le cadre : à rapprocher de la signature comme affirmation de l\'artiste. Regard direct, premier autoportrait autonome supposé de la peinture occidentale (à nuancer en dissertation).');
await clic(p, '[data-form-commentaire] .principal'); await p.waitForTimeout(900);
console.log('commentaire sur la fiche :', await p.evaluate(() => { const b = document.querySelector('.fiche-commentaire'); const r = b.getBoundingClientRect(); return `${Math.round(r.height)} px de haut, « ${b.textContent.slice(0, 30)}… »`; }), '| face :', await p.evaluate(() => document.querySelector('.carte').dataset.face), '| défile de', await defile(p), 'px');
await p.evaluate(() => document.querySelector('.toast')?.remove()); await shot(p, 'r-verso-commentaire');
// Tags : compte, liste entière, propositions.
console.log('bouton tags :', await texte(p, '[data-action="tags"]'));
await p.tap('[data-action="tags"]'); await p.waitForSelector('.feuille');
console.log('feuille tags :', await texte(p, '#titre-feuille'), '| proposés :', await p.evaluate(() => [...document.querySelectorAll('[data-ajouter-tag]')].map((b) => b.dataset.ajouterTag).join(', ') || '(aucun)'));
await p.fill('#nouveau-tag', 'regard direct'); await clic(p, '.tag-valider'); await p.waitForTimeout(80);
await clic(p, '[data-action="fermer-feuille"].secondaire'); await clic(p, '[data-action="fermer"]'); await p.waitForSelector('.mur');
// Une autre œuvre du même siècle et de la même catégorie d'origine : le tag posé à la main est proposé, pas les villes ni les artistes des autres.
await ouvreVerso(p, 'durer'); await p.tap('[data-action="tags"]'); await p.waitForSelector('.feuille');
console.log('proposés pour Dürer :', await p.evaluate(() => [...document.querySelectorAll('[data-ajouter-tag]')].map((b) => b.dataset.ajouterTag).join(', ') || '(aucun)')); await shot(p, 'r-tags');
await clic(p, '[data-action="fermer-feuille"].secondaire'); await clic(p, '[data-action="fermer"]'); await p.waitForSelector('.mur');
await clic(p, '.mur [data-filtre="mondes"]'); await p.waitForTimeout(80); console.log('Mondes de l\'art après reclassement :', await tuiles(p)); await clic(p, '.mur [data-filtre="tout"]');
// Toutes les fiches, avec un commentaire partout : aucune ne défile, à quatre tailles.
for (const [w, h] of [[360, 640], [390, 844], [430, 932]]) {
  const q = await appareil(w, h, {});
  await q.evaluate(() => { const d = JSON.parse(localStorage.getItem('mayart-proto-v1')) || { version: 1, niveau: 2, etats: {}, ajoutees: [], supprimees: [], images: {}, tags: {}, journal: [], jour: { date: 'x', nouvelles: 0, revisions: 0 }, reglages: { retention: 0.9, nouvellesParJour: 15, examen: '' }, seancesFaites: 0, commentaires: {}, modifiees: {} }; for (const id of ['eyck', 'durer', 'parmesan', 'rembrandt', 'vigee', 'desespere', 'artemisia', 'menines', 'poussin', 'vangogh', 'leyster', 'chardin', 'bacchus', 'atelier']) d.commentaires[id] = 'Un commentaire assez long pour dépasser largement la largeur de la fiche, et même deux lignes.'; d.modifiees.menines = { p: 12 }; localStorage.setItem('mayart-proto-v1', JSON.stringify(d)); });
  await q.reload(); await q.waitForSelector('.tuile');
  const depassent = [];
  for (const id of await tuiles(q)) { await ouvreVerso(q, id); const d = await defile(q); if (d > 1) depassent.push(`${id} +${d}`); if (id === 'menines' && w === 360) await shot(q, 'r-360-verso-menines'); await clic(q, '[data-action="fermer"]'); await q.waitForSelector('.mur'); }
  console.log(`${w}×${h}, fiches avec commentaire qui défilent :`, depassent.length ? depassent : 'aucune', '| barre de carte qui déborde :', await q.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  await q.context().close();
}

// ---------- Synchronisation : deux appareils, une phrase ----------
// Plus de phrase à saisir : chaque appareil rejoint seul la base commune.
const relier = async (page) => {
  await clic(page, '.nav a[href="#revisions"]'); await page.waitForSelector('.appareils');
  await page.waitForFunction(() => /à jour/.test(document.querySelector('[data-etat-synchro]')?.textContent || ''), null, { timeout: 8000 });
};
const synchroniser = async (page) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1500); };
await relier(p); await shot(p, 'r-relie'); console.log('téléphone, sans rien faire :', await texte(p, '.appareils'));
const o = await appareil(1280, 800);
// L'ordinateur a de son côté une note sur Dürer et supprime Poussin avant d'être relié.
await o.click('[data-ouvrir="poussin"]'); await o.waitForSelector('.carte'); await o.click('[data-action="supprimer"]'); await o.click('[data-action="confirmer-suppression"]'); await o.waitForTimeout(200); await o.keyboard.press('Escape'); await o.waitForSelector('.mur');
await relier(o); await o.waitForTimeout(2600); console.log('ordinateur, sans rien faire :', await texte(o, '.appareils'));
await o.click('.nav a[href="#mur"]'); await o.waitForSelector('.tuile');
const lire = (page) => page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mayart-proto-v1')); return { commentaire: (d.commentaires.eyck || '').slice(0, 20), tags: d.tags.eyck?.ajoutes, correction: d.modifiees.eyck, supprimees: d.supprimees, journal: d.journal.length }; });
console.log('ordinateur, reçu du téléphone :', JSON.stringify(await lire(o)));
await o.click('.puce-cote[data-filtre="mondes"]'); await o.waitForTimeout(80); console.log('ordinateur, Mondes de l\'art :', await tuiles(o)); await o.click('.puce-cote[data-filtre="tout"]');
// Le téléphone reçoit la suppression faite sur l'ordinateur.
await synchroniser(p); await clic(p, '.nav a[href="#mur"]'); await p.waitForSelector('.tuile');
console.log('téléphone, Poussin supprimé là-bas :', !(await tuiles(p)).includes('poussin'));
// Une note sur le téléphone hors connexion, une autre œuvre notée sur l'ordinateur : les deux se retrouvent.
await p.context().setOffline(true);
await clic(p, '[data-ouvrir="vangogh"]'); await p.waitForSelector('.carte'); await clic(p, '.zone'); await p.waitForTimeout(700); await clic(p, '[data-note="su"]'); await p.waitForTimeout(300);
await clic(p, '[data-action="fermer"]'); await p.waitForSelector('.mur'); await p.waitForTimeout(2600);
await clic(p, '.nav a[href="#revisions"]'); await p.waitForSelector('.appareils'); console.log('téléphone hors connexion :', await texte(p, '.appareils'), '| journal local :', (await lire(p)).journal);
await o.click('[data-ouvrir="chardin"]'); await o.waitForSelector('.carte'); await o.keyboard.press(' '); await o.waitForTimeout(700); await o.keyboard.press('4'); await o.waitForTimeout(300); await o.keyboard.press('Escape'); await o.waitForTimeout(2800);
await p.context().setOffline(false); await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(2000);
await synchroniser(o);
const etats = (page) => page.evaluate(() => { const d = JSON.parse(localStorage.getItem('mayart-proto-v1')); return ['vangogh', 'chardin'].map((id) => `${id}:${d.etats[id]?.reps ?? 0}`).join(' ') + ` journal:${d.journal.length}`; });
console.log('après retour du réseau, téléphone :', await etats(p), '| ordinateur :', await etats(o), '| état :', await texte(p, '.appareils'));
// Image ajoutée sur le téléphone (photo pour Bacon) : elle arrive sur l'ordinateur.
await clic(p, '.nav a[href="#mur"]'); await p.waitForSelector('.tuile');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAOCAYAAAAWo42rAAAAGklEQVR42mNkYPhfz0AEYBxVOKpwVCHtFAIAyCoP8bOxLfMAAAAASUVORK5CYII=', 'base64');
await p.setInputFiles('[data-image="bacon-freud"]', { name: 'bacon.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('.carte'); await p.waitForTimeout(3000);
await synchroniser(o); await o.reload(); await o.waitForSelector('.tuile'); await o.waitForTimeout(500);
console.log('image du téléphone arrivée sur l\'ordinateur :', (await tuiles(o)).includes('bacon-freud'));
// Un troisième appareil neuf saisit la phrase : il retrouve tout.
const t = await appareil(768, 1024); await relier(t); await clic(t, '.nav a[href="#mur"]'); await t.waitForSelector('.tuile');
console.log('tablette neuve :', JSON.stringify(await lire(t)), '| Bacon avec image :', (await tuiles(t)).includes('bacon-freud'), '|', await etats(t));
// Profondeur depuis une recherche : l'écran de confirmation la propose et les dimensions suivent.
const c = await appareil();
await clic(c, '.nav-plus'); await c.fill('[data-recherche]', 'delacroix'); await c.waitForSelector('[data-resultat]:not([disabled])');
await clic(c, '[data-resultat]:not([disabled])'); await c.waitForSelector('[data-profondeur]');
await c.fill('[data-profondeur]', '4,5'); console.log('confirmation, dimensions avec profondeur :', await texte(c, '[data-dimensions]')); await shot(c, 'r-confirmer-profondeur');
await clic(c, '[data-action="confirmer-ajout"]'); await c.waitForSelector('.mur'); await c.waitForTimeout(300);
console.log('œuvre ajoutée, profondeur gardée :', await c.evaluate(() => JSON.parse(localStorage.getItem('mayart-proto-v1')).ajoutees.at(-1).p));
console.log('erreurs :', erreurs);
await browser.close();
