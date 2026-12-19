// Parcours complet du prototype : captures à plusieurs tailles et dans les deux thèmes, séances entières,
// gestes, quiz, ajout, clavier, texte agrandi.
// Lancer : python3 -m http.server 8765 -d public, puis node outils/parcours.mjs [etape]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const URL = process.env.MAYART_URL || "http://localhost:8765/";
const CLE = 'mayart-proto-v1';
mkdirSync('/tmp/shots', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const erreurs = [];
const WIKIMEDIA = /^https:\/\/[^/]*(wikidata|wikipedia|wikimedia)\.org\//;
// Par défaut le web est coupé, comme dans la page d'essai publiée : l'app doit se replier sur ses fiches
// enregistrées. `web` : une fonction qui pose de fausses réponses à la place (étape « web »).
async function ouvrir(w, h, opts = {}, init, web) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 1000, isMobile: w < 700, serviceWorkers: 'block', ...opts });
  const p = await ctx.newPage();
  if (init) await p.addInitScript(init);
  if (web) await web(p); else await p.route(WIKIMEDIA, (route) => route.abort());
  // La base commune n'est pas en jeu ici (outils/retours.mjs l'essaie) : chaque parcours part d'un appareil seul.
  await p.route('**/api/carnet**', (route) => route.abort());
  p.on('console', (m) => { if (m.type() === 'error' && !WIKIMEDIA.test(m.location().url) && !/\/api\/(reconnaitre|carnet|musee)/.test(m.location().url)) erreurs.push(`${w}: ${m.text()}`); });
  p.on('pageerror', (e) => erreurs.push(`${w}: ${e.message}`));
  p.on('requestfailed', (r) => { if (!WIKIMEDIA.test(r.url()) && !r.url().includes('/api/carnet')) erreurs.push(`${w}: échec ${r.url()}`); });
  // Sans serveur de reconnaissance (page statique), api/reconnaitre répond une erreur : c'est attendu, l'app passe à la saisie.
  p.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/reconnaitre')) erreurs.push(`${w}: ${r.status()} ${r.url()}`); });
  await p.goto(URL); await p.waitForSelector('.tuile'); await p.evaluate(() => document.fonts.ready);
  return p;
}
const shot = (p, nom) => p.screenshot({ path: `/tmp/shots/${nom}.png` });
const clic = (p, sel) => p.evaluate((s) => document.querySelector(s).click(), sel);
const ouvreCarte = async (p, id) => { await clic(p, `[data-ouvrir="${id}"]`); await p.waitForSelector('.carte'); await p.waitForTimeout(450); };
const retourne = async (p) => { await clic(p, '.zone'); await p.waitForTimeout(1000); await p.evaluate(() => document.querySelector('.toast')?.remove()); };
const defile = (p) => p.evaluate(() => { const v = document.querySelector('.face-verso'); return v.scrollHeight - v.clientHeight; });
const journal = (p) => p.evaluate((c) => JSON.parse(localStorage.getItem(c))?.journal.length ?? 0, CLE);
const petites = async (p, nom) => console.log(`cibles < 44 px (${nom}) :`, await p.evaluate(() => [...document.querySelectorAll('button, a, summary, input:not(.cache), select, label.secondaire, label.ligne')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('[inert]') && (r.height < 43.5 || r.width < 43.5); }).map((e) => `${(e.className || e.tagName).toString().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`)));
const imagesGardees = (p) => p.evaluate(() => new Promise((res) => { const d = indexedDB.open('mayart-images', 1); d.onupgradeneeded = () => d.result.createObjectStore('images'); d.onsuccess = () => { const r = d.result.transaction('images').objectStore('images').getAllKeys(); r.onsuccess = () => { d.result.close(); res(r.result); }; }; d.onerror = () => res([]); }));
const etape = process.argv[2] || 'tout';
const veut = (nom) => etape === 'tout' || etape === nom;

if (veut('tailles')) {
  for (const theme of ['pastel']) {
    for (const [w, h] of [[360, 640], [360, 740], [390, 844], [430, 932], [768, 1024]]) {
      const p = await ouvrir(w, h);
      await shot(p, `${theme}-${w}x${h}-mur`);
      const depassements = []; const parts = [];
      for (const id of ['eyck', 'vigee', 'parmesan', 'atelier', 'menines', 'rembrandt', 'artemisia']) {
        await ouvreCarte(p, id);
        // Part de la carte occupée par l'œuvre, au recto.
        parts.push(await p.evaluate(() => { const o = document.querySelector('.oeuvre').getBoundingClientRect(); const z = document.querySelector('.zone').getBoundingClientRect(); return Math.round(Math.max(o.width / z.width, o.height / z.height) * 100); }));
        if (id === 'eyck') await shot(p, `${theme}-${w}x${h}-recto`);
        await retourne(p);
        if (['eyck', 'rembrandt'].includes(id)) await shot(p, `${theme}-${w}x${h}-verso-${id}`);
        const d = await defile(p); if (d > 1) depassements.push(`${id} +${d}px`);
        await clic(p, '[data-action="fermer"]'); await p.waitForSelector('.mur');
      }
      console.log(`${theme} ${w}×${h} débordement horizontal :`, await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), '| fiches qui défilent :', depassements.length ? depassements : 'aucune', '| l\'œuvre remplit la carte à', `${Math.min(...parts)} % au moins`);
      await p.context().close();
    }
  }
}

if (veut('etats')) {
  const p = await ouvrir(390, 844);
  await petites(p, 'mur');
  await ouvreCarte(p, 'parmesan'); await shot(p, 'etat-recto-tondo'); await clic(p, '[data-action="fermer"]');
  await ouvreCarte(p, 'atelier'); await shot(p, 'etat-recto-paysage');
  await clic(p, '.zone'); await p.waitForTimeout(170); await shot(p, 'etat-retournement');
  await p.waitForTimeout(900); await shot(p, 'etat-verso-feuilleter'); await petites(p, 'verso feuilleter');
  console.log('tags affichés sur la fiche :', await p.evaluate(() => [...document.querySelectorAll('.face-verso .tags-fiche .tag')].filter((t) => { const r = t.getBoundingClientRect(); const l = t.parentElement.getBoundingClientRect(); return r.bottom <= l.bottom + 1; }).map((t) => t.textContent).join(' | ')));
  await clic(p, '.doute'); await p.waitForTimeout(200); await shot(p, 'etat-doute');
  await p.evaluate(() => document.querySelector('.toast')?.remove());
  // Tags à la demande : ouvrir la feuille, ajouter « allégorie réelle », retirer « grand format ».
  await p.tap('[data-action="tags"]'); await p.waitForSelector('.feuille'); await petites(p, 'feuille tags');
  await p.fill('#nouveau-tag', 'allégorie réelle'); await p.tap('.tag-valider'); await p.waitForTimeout(100);
  await clic(p, '[data-retirer-tag="grand format"]'); await p.waitForTimeout(100);
  await shot(p, 'etat-tags');
  console.log('la fiche suit la feuille :', await p.evaluate(() => [...document.querySelectorAll('.face-verso .tags-fiche .tag')].map((t) => t.textContent).join(' | ')));
  console.log('tags de la feuille après modification :', await p.evaluate(() => [...document.querySelectorAll('[data-retirer-tag]')].map((t) => t.dataset.retirerTag).join(' | ')));
  await p.tap('[data-action="fermer-feuille"].secondaire');
  // Plein écran.
  await p.tap('[data-action="plein"]'); await p.waitForSelector('.plein'); await p.waitForTimeout(200); await shot(p, 'etat-plein');
  const mesure = () => p.evaluate(() => { const i = document.querySelector('.plein-image').getBoundingClientRect(); const z = document.querySelector('.plein').getBoundingClientRect(); return `fond ${Math.round(z.width)}×${Math.round(z.height)}, œuvre ${Math.round(i.width)}×${Math.round(i.height)}`; });
  console.log('plein écran :', await mesure(), '| fenêtre 390×844');
  await p.tap('.plein-image'); await p.waitForTimeout(200); await shot(p, 'etat-plein-loupe');
  console.log('plein écran agrandi :', await mesure());
  await p.tap('.plein-image'); await p.waitForTimeout(100);
  await p.tap('[data-action="fermer-plein"]'); await p.waitForTimeout(100);
  console.log('plein écran fermé :', await p.evaluate(() => !document.querySelector('.plein')), '| focus revenu sur le bouton :', await p.evaluate(() => document.activeElement.dataset.action));
  await clic(p, '[data-action="fermer"]');
  // Révisions : quatre cartes.
  await p.tap('.nav a[href="#revisions"]'); await p.waitForSelector('.modes'); await shot(p, 'etat-revisions'); await petites(p, 'révisions');
  console.log('modes :', await p.evaluate(() => [...document.querySelectorAll('.mode b')].map((b) => b.textContent).join(' | ')), '| police des titres :', await p.evaluate(() => { const st = getComputedStyle(document.querySelector('.mode b')); return `${st.fontFamily.split(',')[0]} ${st.fontWeight} ${st.fontSize}`; }), '| « Où tu en es » présent :', await p.evaluate(() => /Où tu en es|Solide/.test(document.querySelector('.page').innerText)));
  await p.tap('.mode-tag'); await p.waitForSelector('.feuille'); await petites(p, 'choix du tag');
  console.log('tag ajouté proposé :', await p.evaluate(() => !!document.querySelector('[data-revision="tag:allégorie réelle"]')));
  await p.fill('[data-tag-recherche]', 'xviie'); await p.waitForTimeout(100); await shot(p, 'etat-choix-tag');
  console.log('tags proposés pour « xviie » :', await p.evaluate(() => [...document.querySelectorAll('#tags-a-choisir [data-revision]')].map((b) => b.dataset.revision).join(' | ')));
  await p.press('[data-tag-recherche]', 'Enter'); await p.waitForSelector('.carte');
  const pastille = () => p.evaluate(() => document.querySelector('.barre .pastille:not(.pastille-bouton):not(.pastille-annuler)').textContent);
  console.log('Entrée lance la séance du tag :', await pastille());
  await clic(p, '[data-action="fermer"]');
  await p.tap('.nav a[href="#revisions"]'); await p.waitForSelector('.modes');
  await p.tap('.mode-programme'); await p.waitForSelector('.carte');
  console.log('Programme se lance tout seul :', await pastille(), '| première œuvre :', await p.evaluate(() => document.querySelector('.face-verso .artiste').textContent));
  await clic(p, '[data-action="fermer"]');
  await p.tap('.nav a[href="#revisions"]'); await p.waitForSelector('.modes');
  await p.tap('.mode-hasard'); await p.waitForSelector('.carte');
  console.log('Aléatoire se lance tout seul :', await pastille());
  await clic(p, '[data-action="fermer"]');
  await p.context().close();
}

if (veut('ajout')) {
  const p = await ouvrir(390, 844);
  await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]'); await shot(p, 'ajout-accueil'); await petites(p, 'ajouter');
  for (const faute of ['rembrant', 'delacrois', 'durer gants', 'vigé lebrun', 'tintoretto', 'hokney', 'zzzz']) {
    await p.fill('[data-recherche]', faute); await p.waitForTimeout(80);
    console.log(`recherche « ${faute} » :`, await p.evaluate(() => `${document.querySelectorAll('.resultat').length} résultat(s)${document.querySelector('.resultat b') ? `, 1er : ${document.querySelector('.resultat b').textContent}` : ''}${document.querySelector('[data-suggestion]') ? ` | suggestion : ${[...document.querySelectorAll('[data-suggestion]')].map((b) => b.textContent).join(', ')}` : ''}`), '| champ toujours actif :', await p.evaluate(() => document.activeElement.matches('[data-recherche]')));
    if (faute === 'delacrois') await shot(p, 'ajout-faute');
  }
  await p.fill('[data-recherche]', 'hokney'); await p.waitForTimeout(80);
  await p.tap('[data-suggestion]'); await p.waitForTimeout(100);
  console.log('toucher la suggestion :', await p.inputValue('[data-recherche]'), '|', await p.evaluate(() => document.querySelectorAll('.resultat').length), 'résultats');
  // Deux touchers pour ajouter une œuvre trouvée.
  await p.fill('[data-recherche]', 'delacrois'); await p.waitForTimeout(80);
  await p.tap('[data-resultat="delacroix-gilet"]'); await p.waitForSelector('[data-action="confirmer-ajout"]'); await shot(p, 'ajout-confirmer'); await petites(p, 'confirmer');
  await p.tap('[data-action="confirmer-ajout"]'); await p.waitForSelector('.tuile'); await shot(p, 'ajout-fait');
  console.log('œuvre ajoutée en tête du mur :', await p.evaluate(() => document.querySelector('.tuile').dataset.ouvrir));
  // Œuvre sous droits : ajoutée sans image, puis photo choisie d'un toucher sur sa ligne.
  await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]');
  await p.fill('[data-recherche]', 'hockney clark'); await p.waitForTimeout(80);
  await p.tap('[data-resultat="hockney-clark"]'); await p.waitForSelector('[data-action="confirmer-ajout"]'); await shot(p, 'ajout-confirmer-sans-image');
  await p.tap('[data-action="confirmer-ajout"]'); await p.waitForSelector('.mur');
  await p.evaluate(() => { document.querySelector('.toast')?.remove(); window.scrollTo(0, document.body.scrollHeight); }); await p.waitForTimeout(100); await shot(p, 'ajout-sans-image-mur'); await petites(p, 'bas du mur');
  writeFileSync('/tmp/shots/photo-test.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAOCAIAAACZwRr8AAAAF0lEQVR4nGNkaPjPgBsw4ZEblaa7NAAkPQGbzkyMrgAAAABJRU5ErkJggg==', 'base64'));
  await p.setInputFiles('[data-image="hockney-clark"]', '/tmp/shots/photo-test.png'); await p.waitForSelector('.carte'); await p.waitForTimeout(300);
  console.log('photo ajoutée depuis la ligne :', await p.evaluate(() => `${document.querySelector('.carte').dataset.mode}, ${document.querySelector('.toast')?.textContent}`));
  await clic(p, '[data-action="fermer"]');
  // Partir de sa photo : artiste et titre suffisent.
  await p.tap('.nav-plus'); await p.waitForSelector('[data-photo]');
  await p.setInputFiles('[data-photo]', '/tmp/shots/photo-test.png'); await p.waitForSelector('.formulaire'); await shot(p, 'ajout-ma-photo'); await petites(p, 'ma photo');
  console.log('champs visibles au départ :', await p.evaluate(() => [...document.querySelectorAll('.formulaire input, .formulaire select')].filter((e) => e.checkVisibility()).map((e) => e.dataset.champ).join(', ')));
  await p.fill('[data-champ="artiste"]', 'Essai'); await p.fill('[data-champ="titre"]', 'Photo de test');
  await p.tap('.formulaire [type="submit"]'); await p.waitForSelector('.mur');
  console.log('ajout par photo :', await p.evaluate((c) => { const d = JSON.parse(localStorage.getItem(c)); return `${d.ajoutees.length} œuvres ajoutées, ${Object.keys(d.images).length} images dans localStorage`; }, CLE), '|', (await imagesGardees(p)).length, 'images dans IndexedDB');
  console.log('web coupé :', await p.evaluate(() => 0) || '', await (async () => { await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]'); await p.fill('[data-recherche]', 'rembrandt'); await p.waitForTimeout(900); return p.evaluate(() => `${document.querySelectorAll('.resultat').length} résultats des fiches enregistrées | état ${document.getElementById('note-web').dataset.web} | « ${document.getElementById('note-web').textContent.slice(0, 60)}… » | recherche en attente : ${!!document.querySelector('.recherche-etat')}`); })());
  await p.context().close();
}

if (veut('seance')) {
  // Séance du jour complète au doigt : toucher l'œuvre, toucher une note. 1,2 s de « lecture » simulée par face.
  const p = await ouvrir(390, 844);
  console.log('en-tête du mur :', await p.evaluate(() => document.querySelector('.mur-actions').innerText.replace(/\n/g, ' ')));
  const t0 = Date.now(); let taps = 0; let reponses = 0; const delais = [];
  await p.tap('.tuile:has(.etiquette)'); taps++;
  const notes = ['su', 'su', 'revoir', 'facile', 'su', 'difficile', 'su', 'su', 'revoir', 'su'];
  while (await p.$('.carte')) {
    await p.waitForTimeout(1200);
    await p.tap('.zone'); taps++;
    await p.waitForTimeout(1200);
    const note = notes[reponses % notes.length];
    // Mesure : du toucher de la note à l'affichage de l'œuvre suivante.
    const d = await p.evaluate((n) => new Promise((res) => {
      const b = document.querySelector(`[data-note="${n}"]`); const t = performance.now();
      b.click();
      const img = document.querySelector('#app .oeuvre img');
      if (!img) return res(performance.now() - t);
      const fin = () => requestAnimationFrame(() => res(performance.now() - t));
      if (img.complete) fin(); else img.addEventListener('load', fin, { once: true });
    }), note);
    delais.push(d); taps++; reponses++;
    if (reponses === 3) { await p.waitForTimeout(120); await shot(p, 'seance-envol'); }
    if (reponses > 40) break;
  }
  await p.waitForSelector('.fin'); await p.waitForTimeout(200);
  console.log(`séance : ${reponses} réponses, ${taps} touchers, ${Math.round((Date.now() - t0) / 1000)} s (dont ${Math.round(reponses * 2.4)} s de lecture simulée)`);
  console.log('carte suivante après la note, ms : max', Math.max(...delais).toFixed(1), 'médiane', delais.sort((a, b) => a - b)[Math.floor(delais.length / 2)].toFixed(1));
  await shot(p, 'seance-fin');
  await p.tap('[data-action="mur"]'); await p.waitForSelector('.mur');
  console.log('mur après séance :', await p.evaluate(() => `${document.querySelector('.mur-actions').innerText.trim()} | ${document.querySelector('.info-mur')?.innerText}`));
  await p.reload(); await p.waitForSelector('.mur');
  console.log('après rechargement :', await p.evaluate(() => document.querySelector('.info-mur')?.innerText), '| journal :', await journal(p), '| doubles restés dans la page :', await p.evaluate(() => document.querySelectorAll('.fantome').length));
  // Séance aléatoire : « À revoir » remet l'œuvre en fin de liste.
  await p.tap('.nav a[href="#revisions"]'); await p.waitForSelector('.modes');
  await p.tap('.mode-hasard'); await p.waitForSelector('.carte');
  const reste = () => p.evaluate(() => document.querySelector('.barre .pastille:not(.pastille-bouton):not(.pastille-annuler)').textContent);
  const r0 = await reste();
  await p.tap('.zone'); await p.waitForTimeout(700); await p.tap('[data-note="revoir"]'); await p.waitForTimeout(500);
  const r1 = await reste();
  await p.tap('.zone'); await p.waitForTimeout(700); await p.tap('[data-note="su"]'); await p.waitForTimeout(500);
  console.log('séance aléatoire :', r0, '| après « À revoir » :', r1, '| après « Su » :', await reste());
  await p.context().close();
}

if (veut('quiz')) {
  const p = await ouvrir(360, 640);
  await p.tap('.nav a[href="#revisions"]'); await p.waitForSelector('.modes');
  const avant = await journal(p);
  await p.tap('.mode-quiz'); await p.tap('.niveau-facile'); await p.waitForSelector('.quiz'); await p.waitForTimeout(300); await shot(p, 'quiz-question'); await petites(p, 'quiz');
  let bonnes = 0; let n = 0; const delais = [];
  while (await p.$('.quiz')) {
    const q = await p.evaluate(() => ({ question: document.querySelector('.quiz-question').textContent, choix: [...document.querySelectorAll('.choix-texte')].map((c) => c.textContent), page: document.documentElement.scrollWidth > innerWidth, bas: document.querySelector('.quiz').scrollHeight - document.querySelector('.quiz').clientHeight }));
    if (new Set(q.choix).size !== 4) console.log('  ! choix en double :', q.choix);
    if (q.page || q.bas > 1) console.log(`  ! question ${n + 1} déborde : horizontal ${q.page}, vertical +${q.bas}px`);
    await p.tap(`[data-choix="${n % 4}"]`); await p.waitForTimeout(150);
    const r = await p.evaluate(() => ({ juste: document.querySelector('.choix.juste .choix-texte')?.textContent, faux: document.querySelector('.choix.faux .choix-texte')?.textContent, legende: document.querySelector('.quiz-legende').textContent, focus: document.activeElement.dataset.action, bas: document.querySelector('.quiz').scrollHeight - document.querySelector('.quiz').clientHeight }));
    if (!r.faux) bonnes++;
    if (r.bas > 1) console.log(`  ! après réponse, question ${n + 1} déborde de ${r.bas}px`);
    if (n === 0) { await shot(p, 'quiz-reponse'); console.log('1re question :', q.question, q.choix, '| bonne :', r.juste, '| légende :', r.legende, '| focus :', r.focus); }
    await clic(p, '[data-choix="3"]'); // une seconde réponse ne doit rien changer
    const t = Date.now(); await p.tap('[data-action="quiz-suivant"]'); await p.waitForSelector('.quiz-question, .fin'); delais.push(Date.now() - t);
    n++; if (n > 20) break;
  }
  await p.waitForSelector('.fin'); await shot(p, 'quiz-fin');
  console.log(`quiz : ${n} questions, ${bonnes} justes comptées par le test | écran de fin :`, await p.evaluate(() => `${document.querySelector('.chiffre').textContent} | ${document.querySelectorAll('.fin-liste li').length} à reprendre`), '| journal inchangé :', await journal(p) === avant);
  await p.tap('[data-action="reviser-ratees"]'); await p.waitForSelector('.carte');
  console.log('réviser les œuvres manquées :', await p.evaluate(() => document.querySelector('.barre .pastille:not(.pastille-bouton)').textContent));
  await p.context().close();
}

if (veut('gestes')) {
  const p = await ouvrir(390, 844);
  const c = await p.context().newCDPSession(p);
  const glisse = async (x1, x2, y, capture) => {
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y }] });
    for (let i = 1; i <= 8; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / 8, y }] }); await p.waitForTimeout(16); }
    if (capture) await shot(p, capture);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(600);
  };
  const etat = () => p.evaluate(() => { const c = document.querySelector('.carte'); return c ? `${c.dataset.mode}/${c.dataset.face} ${document.querySelector('.barre .pastille:not(.pastille-bouton):not(.pastille-annuler)')?.textContent}` : document.querySelector('#app').dataset.vue; });
  await p.tap('.tuile:has(.etiquette)'); await p.waitForSelector('.zone'); await p.waitForTimeout(400);
  await glisse(120, 330, 420, 'geste-recto'); console.log('glisser à droite au recto (note Su, reste 9) :', await etat(), '| journal', await journal(p), '| Annuler visible :', await p.evaluate(() => !!document.querySelector('.pastille-annuler')));
  await p.tap('.pastille-annuler'); await p.waitForTimeout(500);
  console.log('après Annuler (reste 10) :', await etat(), '| journal', await journal(p));
  await clic(p, '[data-action="retourner"]'); await p.waitForTimeout(700);
  await glisse(330, 100, 300); console.log('glisser à gauche au recto (À revoir, reste 10) :', await etat(), '| journal', await journal(p));
  await p.tap('.zone'); await p.waitForTimeout(800); console.log('toucher juste après un glissement retourne :', await etat());
  await p.evaluate(() => document.querySelector('.toast')?.remove());
  await glisse(120, 330, 300, 'geste-verso'); console.log('glisser à droite au verso (Su, reste 9) :', await etat(), '| journal', await journal(p));
  await glisse(10, 250, 300); console.log('glisser depuis le bord (rien) :', await etat(), '| journal', await journal(p));
  await glisse(200, 215, 300); await glisse(200, 200, 100); console.log('petit mouvement ou geste vertical (rien) :', await etat(), '| journal', await journal(p));
  await p.tap('.zone'); await p.waitForTimeout(800);
  await p.tap('.fiche dt'); await p.waitForTimeout(700); console.log('toucher la fiche revient au recto :', await etat());
  await p.tap('[data-action="fermer"]'); await p.waitForSelector('.mur');
  // Feuilleter : une œuvre qui n'est pas du jour, au recto puis au verso.
  await clic(p, '.tuile:not(:has(.etiquette))'); await p.waitForSelector('.zone'); await p.waitForTimeout(400);
  const image = () => p.evaluate(() => document.querySelector('#app .oeuvre img').src);
  let avant = await image();
  await glisse(300, 80, 420); console.log('Feuilleter, glisser au recto change d\'œuvre :', avant !== await image(), await etat());
  await p.tap('.zone'); await p.waitForTimeout(800); avant = await image();
  await glisse(300, 80, 300); console.log('Feuilleter, glisser au verso change d\'œuvre :', avant !== await image(), await etat(), '| journal', await journal(p));
  await p.context().close();
}

if (veut('bureau')) {
  const p = await ouvrir(1280, 800);
  await shot(p, '1280-mur');
  await p.click('.tuile:has(.etiquette)'); await p.waitForSelector('.zone'); await p.waitForTimeout(450); await shot(p, '1280-recto');
  await p.keyboard.press('Space'); await p.waitForTimeout(1000); await shot(p, '1280-verso');
  console.log('clavier, Espace retourne :', await p.evaluate(() => document.querySelector('.carte').dataset.face), '| focus :', await p.evaluate(() => document.activeElement.className), '| fiche qui défile :', await defile(p));
  await p.keyboard.press('3'); await p.waitForTimeout(100);
  console.log('clavier, 3 note Su :', await p.evaluate(() => document.querySelector('.barre').innerText.replace(/\n/g, ' ')));
  await p.keyboard.press('z'); await p.waitForTimeout(100);
  console.log('clavier, z annule :', await p.evaluate(() => document.querySelector('.barre').innerText.replace(/\n/g, ' ')));
  await p.click('[data-action="plein"]'); await p.waitForSelector('.plein'); await p.waitForTimeout(150); await shot(p, '1280-plein');
  console.log('plein écran 1280×800 :', await p.evaluate(() => { const i = document.querySelector('.plein-image').getBoundingClientRect(); return `œuvre ${Math.round(i.width)}×${Math.round(i.height)}`; }));
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  console.log('Échap ferme le plein écran d\'abord :', await p.evaluate(() => `${!document.querySelector('.plein')}, vue ${document.querySelector('#app').dataset.vue}`));
  await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  console.log('Échap revient au mur :', await p.evaluate(() => document.querySelector('#app').dataset.vue));
  await p.click('.nav a[href="#revisions"]'); await p.waitForSelector('.modes'); await shot(p, '1280-revisions');
  await p.click('.mode-quiz'); await p.click('.niveau-facile'); await p.waitForSelector('.quiz'); await p.waitForTimeout(200); await shot(p, '1280-quiz');
  await p.keyboard.press('2'); await p.waitForTimeout(100);
  console.log('quiz au clavier, 2 répond :', await p.evaluate(() => `${document.querySelectorAll('.choix.juste').length} bonne réponse marquée, focus ${document.activeElement.dataset.action}`));
  await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  console.log('quiz au clavier, Entrée passe à la suite :', await p.evaluate(() => document.querySelector('.barre .pastille:not(.pastille-bouton)').textContent));
  await p.context().close();
}

if (veut('texte')) {
  // Texte à 200 % : taille de police racine doublée, comme le réglage du navigateur.
  const p = await ouvrir(390, 844, {}, () => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }); });
  await shot(p, '200-mur');
  await p.tap('.tuile:has(.etiquette)'); await p.waitForSelector('.zone'); await p.waitForTimeout(400); await shot(p, '200-recto');
  await p.tap('.zone'); await p.waitForTimeout(1000); await p.evaluate(() => document.querySelector('.toast')?.remove()); await shot(p, '200-verso');
  console.log('200 % : notes visibles sans défiler :', await p.evaluate(() => [...document.querySelectorAll('.note')].every((b) => { const r = b.getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0 && b.scrollWidth <= b.clientWidth + 1; })), '| la fiche défile (attendu à cette taille) :', await defile(p), 'px | débordement horizontal :', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  await clic(p, '[data-action="fermer"]');
  await p.tap('.nav a[href="#revisions"]'); await p.waitForSelector('.modes'); await shot(p, '200-revisions');
  console.log('200 % Révisions, débordement horizontal :', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth));
  await p.tap('.mode-quiz'); await p.tap('.niveau-facile'); await p.waitForSelector('.quiz'); await p.waitForTimeout(200); await shot(p, '200-quiz');
  console.log('200 % quiz : débordement horizontal :', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), '| réponses atteignables en défilant :', await p.evaluate(() => { const q = document.querySelector('.quiz'); return q.scrollHeight > q.clientHeight ? getComputedStyle(q).overflowY : 'tout tient'; }));
  await p.context().close();
  // Paysage et mouvement réduit.
  const q = await ouvrir(844, 390, { reducedMotion: 'reduce', isMobile: true, hasTouch: true });
  await q.tap('.tuile:has(.etiquette)'); await q.waitForSelector('.zone'); await shot(q, 'paysage-recto');
  await q.tap('.zone'); await q.waitForTimeout(200); await q.evaluate(() => document.querySelector('.toast')?.remove()); await shot(q, 'paysage-verso');
  console.log('mouvement réduit, animations actives :', await q.evaluate(() => document.getAnimations().length), '| paysage, fiche qui défile :', await defile(q));
  await q.tap('[data-note="su"]'); await q.waitForTimeout(100);
  console.log('mouvement réduit, aucun double de carte :', await q.evaluate(() => document.querySelectorAll('.fantome').length === 0));
  await clic(q, '[data-action="fermer"]');
  await q.tap('.nav a[href="#revisions"]'); await q.waitForSelector('.modes'); await q.tap('.mode-quiz'); await q.tap('.niveau-facile'); await q.waitForSelector('.quiz'); await q.waitForTimeout(150); await shot(q, 'paysage-quiz');
  await q.context().close();
}

if (veut('theme')) {
  const p = await ouvrir(390, 844);
  console.log('un seul thème :', await p.evaluate(() => `bascule présente : ${!!document.querySelector('[data-action="theme"]')}, fond ${getComputedStyle(document.body).backgroundColor}, barre du navigateur ${document.querySelector('meta[name="theme-color"]').content}`));
  await p.tap('.tuile:has(.etiquette)'); await p.waitForSelector('.zone'); await p.waitForTimeout(400);
  await p.tap('.zone'); await p.waitForTimeout(1000); await p.evaluate(() => document.querySelector('.toast')?.remove());
  // Contraste réel des textes de la fiche et des notes, lu dans la page.
  console.log('contrastes mesurés (pastel) :', await p.evaluate(() => {
    const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const fond = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && !/rgba\(.*, 0\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const ratio = (sel) => { const el = document.querySelector(sel); const a = lum(getComputedStyle(el).color); const b = lum(fond(el)); return `${sel} ${((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1)}`; };
    return ['.face-verso .artiste', '.fiche-gros dt', '.fiche-gros dd', '.fiche-gros dd.mesure', '.fiche-rang dt', '.cote', '.note-revoir small', '.note-difficile small', '.note-su small', '.note-facile small', '[data-action="tags"]', '.pastille'].map(ratio).join(' | ');
  }));
  await p.context().close();
}


if (veut('web')) {
  // Fausses réponses, au format des API de Wikidata et de Wikipédia (valeurs relevées en direct le 13 décembre 2026).
  const v = (x) => ({ rank: 'normal', mainsnak: { snaktype: 'value', datavalue: { value: x } } });
  const o = (id) => v({ id }); const an = (a) => v({ time: `+${a}-00-00T00:00:00Z`, precision: 9 }); const cm = (n) => v({ amount: `+${n}`, unit: 'http://www.wikidata.org/entity/Q174728' });
  const LIB = { Q5598: 'Rembrandt', Q190804: 'Rijksmuseum', Q180788: 'National Gallery', Q296955: 'peinture à l\'huile', Q12321255: 'toile', Q159907: 'David Hockney', Q430682: 'Tate', Q207849: 'peinture acrylique', Q1: 'Kerry James Marshall', Q2: 'Musée d\'Art de Birmingham' };
  const ENT = {
    Q3630743: { id: 'Q3630743', labels: { fr: { value: 'Autoportrait à l\'âge de 63 ans' } }, claims: { P170: [o('Q5598')], P571: [an(1669)], P2048: [cm(86)], P2049: [cm(70.5)], P186: [o('Q296955'), o('Q12321255')], P195: [o('Q180788')], P18: [v('a.jpg')] }, sitelinks: {} },
    Q219831: { id: 'Q219831', labels: { fr: { value: 'La Ronde de nuit' } }, claims: { P170: [o('Q5598')], P571: [an(1642)], P2048: [cm(363)], P2049: [cm(437)], P186: [o('Q296955'), o('Q12321255')], P195: [o('Q190804')], P18: [v('b.jpg')] }, sitelinks: { frwiki: { title: 'La Ronde de nuit' } } },
    Q673984: { id: 'Q673984', labels: { en: { value: 'A Bigger Splash' } }, claims: { P170: [o('Q159907')], P571: [an(1967)], P2048: [cm(243.9)], P2049: [cm(242.5)], P186: [o('Q207849'), o('Q12321255')], P195: [o('Q430682')] }, sitelinks: { enwiki: { title: 'A Bigger Splash' } } },
    Q9000001: { id: 'Q9000001', labels: { en: { value: 'School of Beauty, School of Culture' } }, claims: { P170: [o('Q1')], P571: [an(2012)], P195: [o('Q2')] }, sitelinks: {} },
  };
  const RECHERCHES = { 'rembrandt ronde nuit': ['Q219831'], rembrant: [], rembrandt: ['Q219831', 'Q3630743'], 'hockney splash': ['Q673984'], 'kerry james marshall': ['Q9000001'] };
  const appels = [];
  const fauxWeb = (lent = 0) => async (p) => {
    await p.route(WIKIMEDIA, async (route) => {
      const u = new globalThis.URL(route.request().url()); const q = u.searchParams; appels.push(`${u.host} ${q.get('srsearch') || q.get('ids') || q.get('titles') || u.pathname}`.slice(0, 70));
      const json = (corps) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(corps) });
      if (lent) await new Promise((r) => setTimeout(r, lent));
      if (u.host === 'upload.wikimedia.org') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'image/png', path: '/tmp/shots/photo-test.png' });
      if (q.get('list') === 'search' && u.host === 'fr.wikipedia.org') return json({ query: { searchinfo: q.get('srsearch') === 'rembrant' ? { suggestion: 'rembrandt' } : {} } });
      if (q.get('list') === 'search') { const trouves = RECHERCHES[q.get('srsearch').split(' haswbstatement')[0]] || []; return json({ query: { searchinfo: { totalhits: trouves.length }, search: trouves.map((title) => ({ title })) } }); }
      if (q.get('action') === 'wbgetentities' && q.get('props') === 'labels') return json({ entities: Object.fromEntries(q.get('ids').split('|').map((id) => [id, { id, labels: { fr: { value: LIB[id] } } }])) });
      if (q.get('action') === 'wbgetentities') return json({ entities: Object.fromEntries(q.get('ids').split('|').map((id) => [id, ENT[id] || { id, missing: '' }])) });
      if (q.get('prop') === 'pageimages' && u.host === 'www.wikidata.org') return json({ query: { pages: Object.fromEntries(q.get('titles').split('|').map((t, i) => [i, { title: t, thumbnail: { source: `https://upload.wikimedia.org/libre-${t}.png`, width: 10, height: 14 } }])) } });
      if (q.get('prop') === 'pageimages' && u.host === 'en.wikipedia.org' && q.get('titles').includes('A Bigger Splash')) return json({ query: { pages: { 1: { title: 'A Bigger Splash', thumbnail: { source: 'https://upload.wikimedia.org/droits-splash.png', width: 10, height: 14 } } } } });
      return json({ query: { pages: {} } });
    });
  };
  writeFileSync('/tmp/shots/photo-test.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAOCAIAAACZwRr8AAAAF0lEQVR4nGNkaPjPgBsw4ZEblaa7NAAkPQGbzkyMrgAAAABJRU5ErkJggg==', 'base64'));
  const p = await ouvrir(390, 844, {}, null, fauxWeb(120));
  const etat = () => p.evaluate(() => `${[...document.querySelectorAll('.resultat')].map((r) => `${r.dataset.resultat}${r.querySelector('img') ? '' : ' (sans image)'}${r.querySelector('.resultat-note') ? ` [${r.querySelector('.resultat-note').textContent}]` : ''}`).join(' ; ')}${document.querySelector('[data-suggestion]') ? ` | suggestion : ${[...document.querySelectorAll('[data-suggestion]')].map((b) => b.textContent).join(', ')}` : ''} | web ${document.getElementById('note-web').dataset.web}${document.querySelector('.recherche-etat') ? ' | recherche en cours' : ''}`);
  await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]');
  // Faute de frappe : les fiches enregistrées répondent tout de suite, le web complète ensuite.
  await p.type('[data-recherche]', 'rembrant', { delay: 40 });
  console.log('« rembrant », tout de suite :', await etat());
  await p.waitForSelector('[data-resultat="wd-Q219831"]');
  console.log('« rembrant », après le web :', await etat());
  console.log('une seule recherche web pour toute la frappe :', appels.filter((a) => a.startsWith('www.wikidata.org rembr')).length, 'appels de recherche |', appels.length, 'appels en tout');
  await shot(p, 'web-resultats'); await petites(p, 'résultats du web');
  // Ajouter une œuvre trouvée sur le web : deux touchers, l'image est copiée sur l'appareil.
  await p.tap('[data-resultat="wd-Q219831"]'); await p.waitForSelector('[data-action="confirmer-ajout"]'); await p.waitForTimeout(500); await shot(p, 'web-confirmer');
  console.log('aperçu à la confirmation :', await p.evaluate(() => { const i = document.querySelector('.apercu-recto img'); const r = i.getBoundingClientRect(); return `${i.naturalWidth}×${i.naturalHeight} affichée en ${Math.round(r.width)}×${Math.round(r.height)}`; }));
  console.log('confirmation :', await p.evaluate(() => `${document.querySelector('.confirmer .artiste').textContent} | ${document.querySelector('.confirmer .titre').textContent} | ${[...document.querySelectorAll('.confirmer dd')].map((d) => d.textContent).join(' | ')}`));
  await p.tap('[data-action="confirmer-ajout"]'); await p.waitForSelector('.tuile');
  console.log('sur le mur :', await p.evaluate(() => `${document.querySelector('.tuile').dataset.ouvrir}, image ${document.querySelector('.tuile img').src.slice(0, 22)}…, « ${document.querySelector('.toast')?.textContent} »`), '| IndexedDB :', (await imagesGardees(p)).join(', '));
  // Œuvre sous droits : image de Wikipédia, signalée.
  await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]');
  await p.fill('[data-recherche]', 'hockney splash'); await p.waitForSelector('[data-resultat="wd-Q673984"]');
  console.log('« hockney splash » :', await etat());
  // Elle est déjà sur le mur, sans image : un toucher lui donne l'image trouvée.
  await p.tap('[data-resultat="wd-Q673984"]'); await p.waitForSelector('.carte'); await p.waitForTimeout(400);
  console.log('image donnée à l\'œuvre du mur :', await p.evaluate(() => `${location.hash || 'carte'} | « ${document.querySelector('.toast')?.textContent} »`), '| IndexedDB :', (await imagesGardees(p)).join(', '));
  await retourne(p); await shot(p, 'web-fiche-droits');
  console.log('fiche :', await p.evaluate(() => `${document.querySelector('.face-verso .artiste').textContent} | rien sous les tags : ${!document.querySelector('.face-verso .fiche-tags ~ *')} | tags : ${[...document.querySelectorAll('.face-verso .tags-fiche .tag')].map((t) => t.textContent).join(', ')}`), '| défile de', await defile(p), 'px');
  await clic(p, '[data-action="fermer"]');
  // Œuvre sans aucune image : lien vers une recherche d'images, puis photo.
  await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]');
  await p.fill('[data-recherche]', 'kerry james marshall'); await p.waitForSelector('[data-resultat="wd-Q9000001"]');
  console.log('« kerry james marshall » :', await etat());
  await p.tap('[data-resultat="wd-Q9000001"]'); await p.waitForSelector('[data-action="confirmer-ajout"]'); await shot(p, 'web-confirmer-sans-image'); await petites(p, 'confirmer sans image');
  console.log('lien de recherche d\'images :', await p.evaluate(() => document.querySelector('.sans-image a').href));
  await p.tap('[data-action="confirmer-ajout"]'); await p.waitForSelector('.mur');
  await p.evaluate(() => { document.querySelector('.toast')?.remove(); window.scrollTo(0, document.body.scrollHeight); }); await p.waitForTimeout(100); await shot(p, 'web-sans-image-mur'); await petites(p, 'bas du mur');
  console.log('en attente d\'image :', await p.evaluate(() => [...document.querySelectorAll('.lignes li')].map((l) => `${l.querySelector('b').textContent} / ${l.querySelector('.ligne-lien').textContent}`).join(' ; ')));
  // Tout survit à une fermeture : fiches dans localStorage, images dans IndexedDB.
  await p.reload(); await p.waitForSelector('.tuile');
  console.log('après rechargement :', await p.evaluate((c) => { const d = JSON.parse(localStorage.getItem(c)); return `${d.ajoutees.map((a) => a.id).join(', ')} | images dans localStorage : ${Object.keys(d.images).length} | tuiles avec image locale : ${[...document.querySelectorAll('.tuile')].filter((t) => /^wd-/.test(t.dataset.ouvrir) && t.querySelector('img').src.startsWith('data:')).length}`; }, CLE));
  // Déjà sur le mur : la même œuvre n'est pas proposée deux fois.
  await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]');
  await p.fill('[data-recherche]', 'rembrandt'); await p.waitForSelector('[data-resultat="wd-Q219831"]');
  console.log('« rembrandt », œuvre déjà ajoutée et doublon du catalogue :', await etat());
  // Partir d'une photo : le serveur (simulé ici) reconnaît l'œuvre, puis la fiche vient de Wikidata.
  await p.evaluate((c) => { const d = JSON.parse(localStorage.getItem(c)); d.ajoutees = d.ajoutees.filter((x) => !/Q219831/.test(JSON.stringify(x))); localStorage.setItem(c, JSON.stringify(d)); }, CLE);
  await p.goto(URL + '#ajouter'); await p.reload(); await p.waitForSelector('[data-photo]');
  let reponseIA = { trouve: true, artiste: 'Rembrandt', titre: 'La Ronde de nuit', titreOriginal: 'De Nachtwacht', date: '1642', lieu: 'Amsterdam, Rijksmuseum', certitude: 'haute' };
  await p.route('**/api/reconnaitre', async (route) => { await new Promise((r) => setTimeout(r, 400)); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reponseIA) }); });
  await p.setInputFiles('[data-photo]', '/tmp/shots/photo-test.png'); await p.waitForSelector('.page-titre'); await shot(p, 'photo-reconnaissance');
  console.log('photo, attente :', await p.evaluate(() => document.querySelector('.page-titre').textContent));
  await p.waitForSelector('.reconnue', { timeout: 8000 }); await shot(p, 'photo-reconnue');
  console.log('photo reconnue :', await p.evaluate(() => `${document.querySelector('.page-titre').textContent} | ${document.querySelector('.confirmer .artiste').textContent}, ${document.querySelector('.confirmer .titre').textContent} | ${document.querySelector('.reconnue').textContent.trim()} | vignette ${!!document.querySelector('.reconnue img')}`));
  reponseIA = { trouve: false, artiste: '', titre: '', date: '', certitude: 'faible' };
  await clic(p, '[data-action="annuler-ajout"]'); await p.waitForSelector('[data-photo]', { state: 'attached' });
  await p.setInputFiles('[data-photo]', '/tmp/shots/photo-test.png'); await p.waitForSelector('.formulaire', { timeout: 8000 });
  console.log('photo non reconnue :', await p.evaluate(() => `${document.querySelector('.page-titre').textContent} | ${document.querySelector('.toast')?.textContent}`));
  await p.context().close();

  // Web lent puis coupé en route : la recherche abandonne et le dit.
  const q = await ouvrir(390, 844, {}, null, async (page) => { await page.route(WIKIMEDIA, (route) => route.abort()); });
  await q.tap('.nav-plus'); await q.waitForSelector('[data-recherche]');
  await q.fill('[data-recherche]', 'delacrois'); await q.waitForTimeout(700);
  console.log('web injoignable :', await q.evaluate(() => `${document.querySelectorAll('.resultat').length} résultat(s) des fiches enregistrées | web ${document.getElementById('note-web').dataset.web} | ${document.getElementById('note-web').textContent}`));
  await shot(q, 'web-coupe');
  await q.context().close();
}

if (veut('horsligne')) {
  // Installable et utilisable sans réseau : le service worker garde l'app, les images et les polices.
  const p = await ouvrir(390, 844, { serviceWorkers: 'allow' });
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated'));
  await p.waitForTimeout(800);
  const manifeste = await p.evaluate(async () => { const m = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json(); const tailles = await Promise.all(m.icons.map(async (i) => { const b = await createImageBitmap(await (await fetch(i.src.startsWith('http') ? i.src : new URL(i.src, document.querySelector('link[rel="manifest"]').href))).blob()); return `${i.sizes}${i.purpose ? ` ${i.purpose}` : ''} → ${b.width}×${b.height}`; })); return `${m.name}, ${m.display}, départ ${m.start_url}, icônes ${tailles.join(' ; ')}`; });
  console.log('manifeste :', manifeste);
  console.log('fichiers gardés :', await p.evaluate(async () => { const noms = await caches.keys(); const c = await caches.open(noms[0]); return `${noms.join(', ')} : ${(await c.keys()).length} fichiers`; }));
  await p.context().setOffline(true);
  await p.reload(); await p.waitForSelector('.tuile'); await p.evaluate(() => document.fonts.ready);
  console.log('hors connexion, après rechargement :', await p.evaluate(() => `${document.querySelectorAll('.tuile').length} tuiles, images chargées : ${[...document.querySelectorAll('.tuile img')].slice(0, 6).every((i) => i.complete && i.naturalWidth > 0)}, police des titres chargée : ${document.fonts.check('800 20px Panchang')}`));
  await p.tap('.tuile:has(.etiquette)'); await p.waitForSelector('.zone'); await p.waitForTimeout(400);
  await p.tap('.zone'); await p.waitForTimeout(900); await p.tap('[data-note="su"]'); await p.waitForTimeout(600);
  console.log('hors connexion, une note :', await journal(p), 'note(s) au journal');
  await clic(p, '[data-action="fermer"]');
  await p.tap('.nav-plus'); await p.waitForSelector('[data-recherche]'); await p.fill('[data-recherche]', 'rembrandt'); await p.waitForTimeout(700);
  console.log('hors connexion, ajout :', await p.evaluate(() => `${document.querySelectorAll('.resultat').length} résultats, web ${document.getElementById('note-web').dataset.web}`));
  await shot(p, 'horsligne-ajout');
  await p.context().close();
}

if (veut('quizlibre')) {
  const { CARTES } = await import('../src/cards.js');
  const p = await ouvrir(360, 640);
  await p.tap('.nav a[href="#revisions"]'); await p.waitForSelector('.modes');
  const avant = await journal(p);
  await p.tap('.mode-quiz'); await p.waitForSelector('.niveaux'); await p.waitForTimeout(300); await shot(p, 'quiz-niveaux'); await petites(p, 'niveaux');
  console.log('feuille des niveaux :', await p.evaluate(() => [...document.querySelectorAll('.niveau b')].map((b) => b.textContent)), '| focus :', await p.evaluate(() => document.activeElement.id));
  await p.tap('.niveau-difficile'); await p.waitForSelector('.quiz-libre'); await p.waitForTimeout(300); await shot(p, 'libre-question'); await petites(p, 'quiz libre');
  const faute = (t) => t.length > 5 ? t.slice(0, 2) + t.slice(3) : t; // une lettre en moins
  const attendus = { 0: 'juste', 1: 'presque', 2: 'faux', 3: 'passer' };
  let n = 0; let comptees = 0;
  while (await p.$('.quiz')) {
    const q = await p.evaluate(() => ({ question: document.querySelector('.quiz-question').textContent, src: document.querySelector('.quiz-cadre img').getAttribute('src'), page: document.documentElement.scrollWidth > innerWidth, bas: document.querySelector('.quiz').scrollHeight - document.querySelector('.quiz').clientHeight, legende: document.querySelector('.quiz-legende').hidden }));
    const c = CARTES.find((x) => x.image === q.src);
    const type = /Qui/.test(q.question) ? 'artiste' : /titre/i.test(q.question) ? 'titre' : /quand|date|année/i.test(q.question) ? 'date' : 'lieu';
    const bonne = { artiste: c.artiste, titre: c.titre, date: c.date, lieu: c.lieu }[type];
    if (q.page || q.bas > 1 || !q.legende) console.log(`  ! question ${n + 1} : horizontal ${q.page}, vertical +${q.bas}px, légende cachée ${q.legende}`);
    const mode = attendus[n % 4];
    if (mode === 'passer') await p.tap('[data-action="quiz-passer"]');
    else {
      const texte = mode === 'juste' ? bonne.toLowerCase() : mode === 'presque' ? faute(type === 'lieu' ? bonne.split(', ').pop() : type === 'artiste' ? bonne.split(' ').pop() : bonne) : 'zzzz';
      await p.fill('[data-quiz-reponse]', texte); await p.keyboard.press('Enter');
      q.tape = texte;
    }
    await p.waitForSelector('[data-action="quiz-suivant"]'); await p.waitForTimeout(120);
    const r = await p.evaluate(() => ({ verdict: document.querySelector('.quiz-verdict').dataset.verdict, texte: document.querySelector('.quiz-verdict').textContent, focus: document.activeElement.dataset.action, bas: document.querySelector('.quiz').scrollHeight - document.querySelector('.quiz').clientHeight, page: document.documentElement.scrollWidth > innerWidth }));
    if (r.verdict !== 'faux') comptees++;
    if (r.bas > 1 || r.page) console.log(`  ! après réponse ${n + 1} : déborde de ${r.bas}px, horizontal ${r.page}`);
    console.log(`  ${n + 1}. [${type}] « ${bonne} » | tapé : ${q.tape ?? '(je ne sais pas)'} | voulu ${mode}, obtenu ${r.verdict} | ${r.texte.trim()} | focus ${r.focus}`);
    if (n < 4) await shot(p, `libre-${mode}`);
    await p.evaluate(() => document.querySelector('.quiz-libre').requestSubmit()); await p.waitForTimeout(100); // une 2e validation ne doit rien changer
    await p.tap('[data-action="quiz-suivant"]'); await p.waitForSelector('.quiz-question, .fin');
    n++; if (n > 20) break;
  }
  await p.waitForSelector('.fin'); await shot(p, 'libre-fin');
  console.log(`quiz difficile : ${n} questions, ${comptees} comptées justes par le test | écran de fin :`, await p.evaluate(() => `${document.querySelector('.chiffre').textContent} | ${document.querySelectorAll('.fin-liste li').length} à reprendre`), '| journal inchangé :', await journal(p) === avant);
  await p.context().close();
}

await browser.close();
console.log('erreurs :', erreurs);
