import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../js/core.js');

test('names: accents, case, local/English/French forms, optional parentheses', () => {
  const bavaria = { l: 'Bayern', en: 'Bavaria', fr: 'Bavière' };
  for (const s of ['bayern', 'BAVARIA', 'baviere', 'Bavière', ' bavi-ère ']) assert.ok(C.matches(s, bavaria), s);
  assert.ok(!C.matches('Bavar', bavaria));
  assert.ok(!C.matches('', bavaria));
  assert.ok(C.matches('Lodz', { l: 'Łódź' }));
  assert.ok(C.matches('Tromso', { l: 'Tromsø' }));
  assert.ok(C.matches('Dungannon', { l: 'Dungannon (and South Tyrone)' }));
  assert.ok(C.matches('st etienne', { l: 'Saint-Étienne' }));
  assert.ok(C.matches('Euskadi', { l: 'País Vasco', en: 'Basque Country', a: ['Euskadi'] }));
  assert.equal(C.label(bavaria, 'fr'), 'Bavière');
  assert.equal(C.label(bavaria, 'en'), 'Bavaria');
  assert.equal(C.label(bavaria, 'l'), 'Bayern');
  assert.equal(C.label({ l: 'Paris' }, 'fr'), 'Paris');
});

test('spaced review: intervals grow, a miss comes back tomorrow, lateness counts', () => {
  const t = 1000;
  const c = C.newCard(t, false);
  assert.deepEqual([c.i, c.d], [1, t + 1]);
  C.review(c, true, t + 1);
  assert.equal(c.i, 3);
  C.review(c, true, t + 4);
  assert.equal(c.i, 7);
  C.review(c, true, t + 11);
  assert.equal(c.i, 15);
  C.review(c, false, t + 26);
  assert.deepEqual([c.i, c.d, c.l], [1, t + 27, 1]);
  const late = { i: 7, d: t, s: 2, l: 0 };
  C.review(late, true, t + 30); // waited 37 days and still knew it
  assert.ok(late.i >= 37, String(late.i));
  const cap = { i: 300, d: t, s: 9, l: 0 };
  C.review(cap, true, t);
  assert.equal(cap.i, 365);
  assert.equal(C.cardState(undefined, t), 'new');
  assert.equal(C.cardState({ i: 1, d: t }, t), 'due');
  assert.equal(C.cardState({ i: 3, d: t + 2 }, t), 'learning');
  assert.equal(C.cardState({ i: 7, d: t + 2 }, t), 'known');
});

test('session queue: a missed place comes back after 1, 2, 4 and 8 questions', () => {
  const ids = 'abcdefghijklmnopqrst'.split('');
  const q = new C.Queue(ids);
  const seq = [];
  let missedOnce = false;
  for (let n = 0; n < 200 && !q.finished(); n++) {
    const id = q.next();
    seq.push(id);
    const ok = !(id === 'a' && !missedOnce);
    if (id === 'a') missedOnce = true;
    q.answer(id, ok);
  }
  assert.ok(q.finished());
  const pos = seq.map((x, i) => (x === 'a' ? i : -1)).filter((i) => i >= 0);
  assert.equal(pos.length, 5, seq.join(''));
  const gaps = pos.slice(1).map((p, i) => p - pos[i] - 1);
  assert.deepEqual(gaps, [1, 2, 4, 8]);
  assert.equal(q.done.size, ids.length);
  assert.equal(q.firstTry.size, ids.length - 1);
  assert.equal(q.left(), 0);
});

test('session queue: never the same question twice in a row', () => {
  for (let run = 0; run < 50; run++) {
    const ids = ['a', 'b', 'c'];
    const q = new C.Queue(ids, { last: 'a' });
    let prev = 'a';
    for (let n = 0; n < 1000 && !q.finished(); n++) {
      const id = q.next();
      assert.notEqual(id, prev);
      q.answer(id, Math.random() < 0.6);
      prev = id;
    }
    assert.ok(q.finished());
  }
});

test('learn queue: the last place of a pack missed never comes twice in a row (a done one is asked between)', () => {
  // the reported case: the last question of a pack is missed, everything else is done
  const q = new C.Queue(['a', 'b', 'c', 'd'], { need: {} });
  const seq = [];
  let fillers = 0;
  for (let n = 0; n < 100 && !q.finished(); n++) {
    const id = q.next();
    seq.push(id);
    if (q.filler === id) fillers++;
    q.answer(id, !(id === 'd' && seq.filter((x) => x === 'd').length === 1)); // 'd', asked last, is missed once
  }
  assert.ok(q.finished());
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1], seq.join(''));
  assert.equal(q.done.size, 4);
  assert.equal(q.firstTry.size, 3);
  assert.equal(seq.filter((x) => x === 'd').length, 4, seq.join('')); // 1 miss + 3 right
  assert.equal(fillers, 3, seq.join(''));
});

test('typed answers: one wrong letter accepted on demand, prefixes of longer names detected', () => {
  assert.ok(C.nearly('Thüringex', { l: 'Thüringen', en: 'Thuringia' }));
  assert.ok(C.nearly('Hessex', { l: 'Hessen', en: 'Hesse' }));
  assert.ok(C.nearly('Bavaira', { l: 'Bayern', en: 'Bavaria' })); // two letters swapped
  assert.ok(!C.nearly('Bern', { l: 'Bremen' })); // too short to guess
  assert.ok(!C.nearly('Bayern', { l: 'Berlin' }));
  assert.ok(C.nearly('Mecklenburg Vorpomern', { l: 'Mecklenburg-Vorpommern' }));
  assert.ok(C.startsOther('Mato Grosso', [{ l: 'Mato Grosso do Sul' }]));
  assert.ok(C.startsOther('para', [{ l: 'Paraná' }, { l: 'Paraíba' }]));
  assert.ok(!C.startsOther('Paraná', [{ l: 'Pará' }]));
});

test('learn queue: a missed place needs 3 right answers in a row, others 1', () => {
  const q = new C.Queue(['a', 'b', 'c', 'd'], { need: {} });
  const count = {};
  let missed = false;
  for (let n = 0; n < 100 && !q.finished(); n++) {
    const id = q.next();
    if (q.filler !== id) count[id] = (count[id] || 0) + 1; // a filler between two repeats is not counted
    const ok = !(id === 'b' && !missed);
    if (id === 'b') missed = true;
    q.answer(id, ok);
  }
  assert.equal(count.a, 1);
  assert.equal(count.b, 4); // 1 miss + 3 right
});

test('learn order: chain grouped by region, packs adapt', () => {
  const items = [
    { id: 1, x: 0, y: 0, g: 0 }, { id: 2, x: 10, y: 0, g: 1 }, { id: 3, x: 1, y: 1, g: 0 }, { id: 4, x: 11, y: 1, g: 1 }, { id: 5, x: 2, y: 0, g: 0 },
  ];
  const o = C.chainOrder(items);
  assert.equal(o.length, 5);
  assert.deepEqual(o.slice(0, 3).sort(), [1, 3, 5]);
  assert.equal(C.nextPackSize(4, 0), 5);
  assert.equal(C.nextPackSize(6, 0), 6);
  assert.equal(C.nextPackSize(4, 3), 3);
  assert.equal(C.nextPackSize(2, 5), 2);
  assert.equal(C.nextPackSize(4, 1), 4);
});

test('review plan: runs of 3 to 6 from one tab, everything kept', () => {
  const due = [];
  for (let i = 0; i < 17; i++) due.push({ key: 'fr|g', id: 'f' + i });
  for (let i = 0; i < 8; i++) due.push({ key: 'de|u', id: 'd' + i });
  const plan = C.reviewPlan(due);
  assert.equal(plan.length, 25);
  const runs = [];
  for (const p of plan) {
    if (runs.length && runs[runs.length - 1].key === p.key) runs[runs.length - 1].n++;
    else runs.push({ key: p.key, n: 1 });
  }
  // adjacent runs of the same key merge, so only check the minimum
  for (const r of runs) assert.ok(r.n >= 3, JSON.stringify(runs));
});

test('progress file validation', () => {
  assert.ok(C.validateProgress({ app: 'geodrill', cards: { 'fr/g': { bretagne: { i: 1, d: 2 } } } }));
  assert.ok(!C.validateProgress({ app: 'other', cards: {} }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: { '../x': {} } }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: { 'fr/g': { x: { i: 'a' } } } }));
  assert.ok(!C.validateProgress(null));
  // files that used to pass and then broke the app (blank screen at every start)
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: null }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: [] }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: { 'fr/u': 5 } }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: { 'fr/u': { x: null } } }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: {}, pack: 'x' }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: {}, pack: { 'fr/u': 3 } }));
  assert.ok(!C.validateProgress({ app: 'geodrill', cards: {}, tier: { fr: 'big' } }));
  assert.ok(C.validateProgress({ app: 'geodrill', cards: {}, pack: { 'fr/u': { size: 4, n: 2 } }, tier: { fr: 3 } }));
  assert.equal(C.countCards({ 'fr/u': { a: {}, b: {} }, 'de/u': { c: {} } }), 3);
});

test('French names cut by Natural Earth are repaired', async () => {
  const { fixFr } = await import('../../tools/names.mjs');
  const cases = { "d'Anvers": 'Anvers', 'canton de Berne': 'Berne', 'londonien d’Ealing': 'Ealing', 'la Mecque': 'La Mecque', 'île de Wight': 'Île de Wight', 'Bretagne': 'Bretagne', 'voïvodie de Basse-Silésie': 'Basse-Silésie' };
  for (const [a, b] of Object.entries(cases)) assert.equal(fixFr(a), b);
});
