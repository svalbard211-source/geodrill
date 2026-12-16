// Checks the generated data in data/ and flags/ (run `npm run build-data` to regenerate).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const load = (file) => {
  const window = {};
  new Function('window', fs.readFileSync(file, 'utf8'))(window);
  return window;
};
const INDEX = load(path.join(ROOT, 'data/index.js')).GD_INDEX;

test('index lists at least 100 countries with names in English and French', () => {
  assert.ok(INDEX.countries.length >= 100, String(INDEX.countries.length));
  const codes = new Set();
  for (const c of INDEX.countries) {
    assert.match(c.code, /^[a-z]{2}$/);
    assert.ok(!codes.has(c.code));
    codes.add(c.code);
    assert.ok(c.name.en && c.name.fr, c.code);
    assert.ok(Math.max(c.n[0], c.n[1]) >= 4, c.code);
    assert.ok(fs.existsSync(path.join(ROOT, 'data/c', c.code + '.js')), c.code);
  }
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'data/c')).map((f) => f.replace('.js', '')).sort(), [...codes].sort());
});

test('every country file is valid', () => {
  let cities = 0, withL2 = 0;
  for (const c of INDEX.countries) {
    const file = path.join(ROOT, 'data/c', c.code + '.js');
    assert.ok(fs.statSync(file).size < 1.5e6, c.code + ' too big');
    const d = load(file).GD_DATA[c.code];
    assert.equal(d.code, c.code);
    assert.ok(d.w > 0 && d.h > 0);
    assert.equal(d.levels.length, c.n[1] ? 2 : 1, c.code);
    if (c.n[1]) withL2++;
    d.levels.forEach((L, li) => {
      assert.equal(L.items.length, c.n[li], c.code);
      assert.ok(L.t[0] && L.t[1], c.code + ' level title');
      for (const it of L.items) {
        assert.ok(it.n.l, c.code + ' unnamed');
        assert.match(it.d, /^M-?\d/, c.code + ' ' + it.n.l);
        assert.ok(it.c >= 0 && it.c < 6);
        const [x0, y0, x1, y1] = it.b;
        assert.ok(x0 <= it.p[0] && it.p[0] <= x1 && y0 <= it.p[1] && it.p[1] <= y1, `${c.code} ${it.n.l} label outside its box`);
        assert.ok(x0 >= -1 && y0 >= -1 && x1 <= d.w + 1 && y1 <= d.h + 1, `${c.code} ${it.n.l} outside the canvas`);
      }
      if (L.k === 'u' && d.levels.length > 1) for (const it of L.items) assert.ok(it.g >= 0 && it.g < d.levels[L === d.levels[0] ? 1 : 0].items.length);
    });
    assert.equal(d.cities.length, c.n[2]);
    assert.ok(d.cities.length === 0 || d.cities.length >= 4);
    for (const ct of d.cities) {
      assert.ok(ct.n.l && ct.p >= 15000, c.code + ' city');
      assert.ok(ct.x >= 0 && ct.y >= 0 && ct.x <= d.w && ct.y <= d.h, `${c.code} ${ct.n.l} outside the canvas`);
      assert.ok([1, 2, 3].includes(ct.t));
      assert.ok(ct.u >= 0 && ct.u < d.levels.find((L) => L.k === 'u').items.length);
    }
    // cities are sorted: tier, then population
    for (let i = 1; i < d.cities.length; i++) {
      const a = d.cities[i - 1], b = d.cities[i];
      assert.ok(a.t < b.t || (a.t === b.t && a.p >= b.p), c.code + ' city order');
    }
    cities += d.cities.length;
  }
  assert.ok(cities > 3000, String(cities));
  assert.ok(withL2 >= 10, String(withL2));
});

test('second levels from the Natural Earth region field', () => {
  const fr = load(path.join(ROOT, 'data/c/fr.js')).GD_DATA.fr;
  assert.equal(fr.levels[0].items.length, 18);
  assert.equal(fr.levels[1].items.length, 101);
  const bzh = fr.levels[0].items.find((x) => x.n.l === 'Bretagne');
  assert.equal(bzh.n.en, 'Brittany');
  const finis = fr.levels[1].items.find((x) => x.n.l === 'Finistère');
  assert.equal(fr.levels[0].items[finis.g], bzh);
  const it = load(path.join(ROOT, 'data/c/it.js')).GD_DATA.it;
  assert.equal(it.levels[0].items.length, 20);
});

test('Crimea is shown in Ukraine, and the choice is said in the credits', () => {
  const ua = load(path.join(ROOT, 'data/c/ua.js')).GD_DATA.ua;
  assert.ok(ua.levels[0].items.some((x) => /Crim/.test(x.n.l + x.n.en)));
  const ru = load(path.join(ROOT, 'data/c/ru.js')).GD_DATA.ru;
  assert.ok(!ru.levels[0].items.some((x) => /Crim|Sevastopol/.test(x.n.l + x.n.en)));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /Crimea/);
  assert.match(html, /Crimée/);
});

test('flags exist with their licence; total size is reasonable', () => {
  for (const c of INDEX.countries) assert.ok(fs.existsSync(path.join(ROOT, 'flags', c.code + '.svg')), c.code);
  assert.ok(fs.existsSync(path.join(ROOT, 'flags/LICENSE')));
  let total = 0;
  for (const f of fs.readdirSync(path.join(ROOT, 'data/c'))) total += fs.statSync(path.join(ROOT, 'data/c', f)).size;
  assert.ok(total < 30e6, String(total));
});

test('no meta-game content, no personal data, no third-party brands in the app', () => {
  const files = ['index.html', 'css/app.css', ...fs.readdirSync(path.join(ROOT, 'js')).map((f) => 'js/' + f)];
  const banned = /geoguessr|plonkit|street ?view|google|licen[cs]e plate|bollard|area code|cloudflare/i;
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), banned, f);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'data/index.js'), 'utf8'), banned);
});

const country = (cc) => load(path.join(ROOT, 'data/c', cc + '.js')).GD_DATA[cc];
const en = (n) => n.en || n.l;

test('Russia has its 8 federal districts', () => {
  const ru = country('ru');
  const [subjects, districts] = ru.levels;
  assert.equal(districts.items.length, 8);
  const of = (name) => en(districts.items[subjects.items.find((x) => en(x.n) === name || x.n.l === name).g].n);
  assert.equal(of('Krasnodar'), 'Southern');
  assert.equal(of('Chechen Republic'), 'North Caucasian');
  assert.equal(of('Tatarstan'), 'Volga');
  assert.equal(of('Republic of Buryatia'), 'Far Eastern');
  assert.equal(of('Moscow'), 'Central');
  assert.equal(of('Altai Krai'), 'Siberian');
});

test('China and India: no islet as a province, no group of one', () => {
  const cn = country('cn');
  assert.ok(!cn.levels[0].items.some((x) => /Paracel/.test(en(x.n))));
  for (const [cc, min] of [['cn', 3], ['in', 4]]) {
    const d = country(cc);
    const size = d.levels[1].items.map((_, gi) => d.levels[0].items.filter((x) => x.g === gi).length);
    assert.ok(Math.min(...size) >= min, cc + ' ' + size);
  }
});

test('names: no French name cut from a longer phrase, no two places with the same name in a tab', () => {
  for (const c of INDEX.countries) {
    const d = country(c.code);
    for (const L of d.levels) {
      const seen = new Set();
      for (const it of L.items) {
        const fr = it.n.fr || it.n.en || it.n.l;
        assert.doesNotMatch(fr, /^(d['’]|du |des |de |l['’]|canton |voïvodie |londonien )/, `${c.code} ${fr}`);
        assert.doesNotMatch(fr, /^\p{Ll}/u, `${c.code} ${fr}`);
        for (const lang of ['en', 'fr']) {
          const k = (lang === 'fr' ? fr : en(it.n)) + '|' + JSON.stringify(it.n.q || '');
          assert.ok(!seen.has(lang + k), `${c.code} two places named ${k}`);
          seen.add(lang + k);
        }
      }
    }
    for (const t of c.t) for (const s of t) assert.doesNotMatch(s, /\||ss$|shs$|^Administrative/, `${c.code} tab title ${s}`);
  }
  const be = country('be');
  assert.equal(be.levels[0].items.find((x) => x.n.l === 'Antwerp').n.fr, 'Anvers');
  const ie = country('ie');
  assert.equal(ie.levels[0].items.filter((x) => x.n.l === 'Cork').length, 2);
});

test('cities: capitals kept, no city districts or abandoned places', () => {
  const gn = country('gn');
  assert.ok(gn.cities.some((c) => c.cap && c.n.l === 'Conakry'));
  const ind = country('in');
  assert.ok(ind.cities.some((c) => c.cap && /New Delhi/.test(c.n.en || c.n.l)));
  for (const c of INDEX.countries)
    for (const ct of country(c.code).cities) assert.doesNotMatch(ct.n.l, /\(Kreis \d+\)|kerület|Camayenne|Amsterdam-Zuidoost/, c.code);
});

test('every data file carries the credit line; the index has search words and city counts per set', () => {
  for (const c of INDEX.countries) {
    const head = fs.readFileSync(path.join(ROOT, 'data/c', c.code + '.js'), 'utf8').slice(0, 400);
    assert.match(head, /GeoNames.*CC BY 4\.0.*modified/, c.code);
    assert.equal(c.ct.length, 3);
    assert.equal(c.ct[2], c.n[2]);
  }
  const us = INDEX.countries.find((c) => c.code === 'us');
  assert.ok(us.s.includes('USA'));
  assert.ok(INDEX.countries.find((c) => c.code === 'gb').s.includes('UK'));
  assert.equal(INDEX.countries.find((c) => c.code === 'cn').name.en, 'China');
});
