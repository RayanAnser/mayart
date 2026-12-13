import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerPlanificateur, libelleIntervalle, estSolide, estNeuve, estEnApprentissage } from '../src/scheduler.js';

const T0 = new Date('2026-12-13T19:00:00');
const jours = (n) => new Date(T0.getTime() + n * 86400000);
const minutes = (n) => new Date(T0.getTime() + n * 60000);

test('une carte neuve : « À revoir » revient dans 10 min, « Su » dans plusieurs jours', () => {
  const p = creerPlanificateur();
  const a = p.apercu(p.etatNeuf(T0), T0);
  assert.equal(a.revoir.libelle, '10 min');
  assert.match(a.su.libelle, /^\d+ j$/);
  assert.ok(a.revoir.echeance < a.difficile.echeance);
  assert.ok(a.difficile.echeance < a.su.echeance);
  assert.ok(a.su.echeance < a.facile.echeance);
});

test('le libellé du bouton dit exactement l\'intervalle appliqué', () => {
  const p = creerPlanificateur();
  const etat = p.etatNeuf(T0);
  const a = p.apercu(etat, T0);
  for (const note of ['revoir', 'difficile', 'su', 'facile']) {
    assert.equal(p.noter(etat, note, T0).etat.due, a[note].echeance);
  }
});

test('noter ne modifie pas l\'état reçu (annulation possible)', () => {
  const p = creerPlanificateur();
  const etat = p.etatNeuf(T0);
  const copie = JSON.stringify(etat);
  p.noter(etat, 'su', T0);
  assert.equal(JSON.stringify(etat), copie);
});

test('les intervalles s\'allongent quand on sait, et raccourcissent après un oubli', () => {
  const p = creerPlanificateur();
  let etat = p.noter(p.etatNeuf(T0), 'su', T0).etat;
  let t = new Date(etat.due);
  const i1 = etat.scheduled_days;
  etat = p.noter(etat, 'su', t).etat;
  assert.ok(etat.scheduled_days > i1);
  t = new Date(etat.due);
  const oubli = p.noter(etat, 'revoir', t).etat;
  assert.ok(estEnApprentissage(oubli));
  assert.equal(oubli.lapses, 1);
});

test('une rétention visée plus haute donne des intervalles plus courts', () => {
  const bas = creerPlanificateur({ retention: 0.85 });
  const haut = creerPlanificateur({ retention: 0.95 });
  const faire = (p) => {
    let e = p.noter(p.etatNeuf(T0), 'su', T0).etat;
    e = p.noter(e, 'su', new Date(e.due)).etat;
    return e.scheduled_days;
  };
  assert.ok(faire(bas) > faire(haut));
});

test('file du jour : plafond de nouvelles cartes', () => {
  const p = creerPlanificateur({ nouvellesParJour: 3 });
  const fiches = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, etat: p.etatNeuf(T0) }));
  const f = p.fileDuJour(fiches, T0);
  assert.equal(f.cartes.length, 3);
  assert.equal(f.nouvellesEnAttente, 7);
  assert.equal(p.fileDuJour(fiches, T0, { nouvelles: 2, revisions: 0 }).cartes.length, 1);
});

test('retour après une absence : le retard est étalé, les plus anciennes d\'abord', () => {
  const p = creerPlanificateur({ revisionsParJour: 5 });
  const fiches = Array.from({ length: 20 }, (_, i) => {
    const etat = p.noter(p.etatNeuf(jours(-30 - i)), 'su', jours(-30 - i)).etat;
    return { id: `c${i}`, etat };
  });
  const f = p.fileDuJour(fiches, T0);
  assert.equal(f.cartes.length, 5);
  assert.equal(f.reportees, 15);
  assert.deepEqual(f.cartes.map((c) => c.id), ['c19', 'c18', 'c17', 'c16', 'c15']);
});

test('une carte prévue plus tard n\'entre pas dans la file', () => {
  const p = creerPlanificateur();
  const etat = p.noter(p.etatNeuf(T0), 'facile', T0).etat;
  assert.equal(p.fileDuJour([{ id: 'a', etat }], T0).cartes.length, 0);
  assert.equal(p.fileDuJour([{ id: 'a', etat }], new Date(etat.due)).cartes.length, 1);
});

test('séance : une carte « À revoir » revient après les autres, et jamais on n\'attend', () => {
  const p = creerPlanificateur();
  const a = { id: 'a', etat: p.noter(p.etatNeuf(T0), 'revoir', T0).etat };
  const b = { id: 'b', etat: p.etatNeuf(T0) };
  assert.equal(p.prochaine([a, b], minutes(1)).id, 'b');
  assert.equal(p.prochaine([a, b], minutes(11)).id, 'a');
  assert.equal(p.prochaine([a], minutes(1)).id, 'a');
  assert.equal(p.prochaine([], T0), null);
});

test('une séance complète de 20 cartes se termine', () => {
  const p = creerPlanificateur({ nouvellesParJour: 20 });
  let fiches = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, etat: p.etatNeuf(T0) }));
  let t = T0; let tours = 0; const fait = { nouvelles: 0, revisions: 0 };
  for (;;) {
    const file = p.fileDuJour(fiches, t, fait).cartes;
    const carte = p.prochaine(file, t);
    if (!carte) break;
    if (estNeuve(carte.etat)) fait.nouvelles += 1;
    const note = tours % 5 === 0 && estNeuve(carte.etat) ? 'revoir' : 'su';
    const suite = p.noter(carte.etat, note, t).etat;
    fiches = fiches.map((f) => (f.id === carte.id ? { ...f, etat: suite } : f));
    t = new Date(t.getTime() + 20000); tours += 1;
    assert.ok(tours < 200, 'la séance boucle');
  }
  assert.equal(tours, 24); // 20 cartes, dont 4 revues une seconde fois
  assert.ok(fiches.every((f) => !estNeuve(f.etat) && !estEnApprentissage(f.etat)));
});

test('« solide » à partir de 21 jours d\'intervalle', () => {
  const p = creerPlanificateur();
  let etat = p.noter(p.etatNeuf(T0), 'facile', T0).etat;
  assert.equal(estSolide(etat), false);
  for (let i = 0; i < 3; i++) etat = p.noter(etat, 'su', new Date(etat.due)).etat;
  assert.equal(estSolide(etat), true);
});

test('libellés d\'intervalle', () => {
  assert.equal(libelleIntervalle(10 * 60000), '10 min');
  assert.equal(libelleIntervalle(3 * 3600000), '3 h');
  assert.equal(libelleIntervalle(3 * 86400000), '3 j');
  assert.equal(libelleIntervalle(75 * 86400000), '2 mois');
  assert.equal(libelleIntervalle(550 * 86400000), '1,5 an');
});
