#!/usr/bin/env node
// Builds data/index.js, data/c/<cc>.js and flags/ from public sources.
//   Natural Earth 10m admin-1 + 10m populated places + 50m admin-0 (public domain), pinned commit
//   GeoNames cities (CC BY 4.0) through the `all-the-cities` npm package (a GeoNames dump snapshot)
//   Flags: `country-flag-icons` (MIT)
// Usage: npm install && npm run build-data   (downloads go to tools/.cache, ignored by git)
// If you put the official GeoNames `cities15000.txt` in tools/.cache, it is used instead of the npm snapshot.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as topoServer from 'topojson-server';
import * as topoSimplify from 'topojson-simplify';
import * as topoClient from 'topojson-client';
import { GROUPED, SECONDARY, L1_LABEL, DROP, FORCE_INSET, SKIP, GROUP_NAMES, MOVE, FIX, COUNTRY_NAMES, COUNTRY_SEARCH } from './config.mjs';
import { fixFr } from './names.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'tools', '.cache');
const NE_SHA = 'ca96624a56bd078437bca8184e78163e5039ad19'; // nvkelso/natural-earth-vector, Dec 2026
const NE_FILES = ['ne_10m_admin_1_states_provinces', 'ne_10m_populated_places', 'ne_50m_admin_0_countries'];
const ONLY = process.argv.slice(2).map((s) => s.toUpperCase());

// Map scale: the longest side of each country map is SIZE units; coordinates are stored ×10 as integers.
const SIZE = 1000;
const Q = 10;

function download() {
  fs.mkdirSync(CACHE, { recursive: true });
  for (const f of NE_FILES) {
    const out = path.join(CACHE, f + '.geojson');
    if (fs.existsSync(out) && fs.statSync(out).size > 1e5) continue;
    const u = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_SHA}/geojson/${f}.geojson`;
    console.log('download', u);
    execFileSync('curl', ['-sSfL', '-o', out, u], { stdio: 'inherit' });
  }
}
const readJSON = (f) => JSON.parse(fs.readFileSync(path.join(CACHE, f + '.geojson'), 'utf8'));

// ---------- names ----------
const norm = (s) =>
  (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[øǿ]/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ß/g, 'ss').replace(/[łƚ]/g, 'l')
    .replace(/[đð]/g, 'd').replace(/ı/g, 'i').replace(/þ/g, 'th').replace(/[^a-z0-9Ѐ-ӿ]/g, '');
const LATIN = /^[\p{Script=Latin}\p{Script=Common}\p{Mn}]+$/u;
const STRIP_EN = [/^Free and Hanseatic City of /, /^Free Hanseatic City of /, /^Free Hanseatic /, /^Free State of /, /^State of /, /^Province of /, /^Autonomous Republic of /, / Prefecture$/, / Province$/, / Region$/, / County$/, / Governorate$/, / District$/, / Department$/, / Oblast$/, / Krai$/, / Municipality$/, /^Republic of /, / Republic$/, /^City of /, / City$/];
const STRIP_FR = [/^(Préfecture|Province|Région|Commune|Municipalité|Ville|Comté|District|Gouvernorat|Département|Oblast|Kraï|République|Canton|État|Paroisse|Wilaya) (de |d'|du |des |de la |de l')/i, /^(préfecture|province|région|commune|municipalité|ville|comté|district|gouvernorat|département|oblast|kraï|république|canton|état) (de |d'|du |des |de la |de l')/i];
function clean(s, pats, ...refs) {
  if (!s) return s;
  for (const p of pats) {
    const t = s.replace(p, '').trim();
    if (t && t !== s && refs.some((r) => r && norm(r) === norm(t))) return t;
  }
  return s;
}
const uniq = (a) => {
  const seen = new Set(), out = [];
  for (const s of a) {
    if (!s || typeof s !== 'string') continue;
    const k = norm(s);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(s.trim());
  }
  return out;
};
// Names object: {l: local, en, fr} (only keys that differ from l), and aliases `a` (extra accepted spellings).
function nameObj(l, en, fr, extra) {
  const n = { l };
  if (en && en !== l) n.en = en;
  if (fr && fr !== (en || l)) n.fr = fr;
  const a = uniq(extra).filter((s) => ![l, en, fr].some((x) => x && norm(x) === norm(s)) && LATIN.test(s) && s.length < 60);
  if (a.length) n.a = a;
  return n;
}

// ---------- geometry ----------
const R = 6371;
const rad = Math.PI / 180;
function laea(lon0, lat0) {
  const s0 = Math.sin(lat0 * rad), c0 = Math.cos(lat0 * rad);
  return ([lon, lat]) => {
    let dl = lon - lon0;
    while (dl > 180) dl -= 360;
    while (dl < -180) dl += 360;
    const l = dl * rad, p = lat * rad;
    const cp = Math.cos(p), sp = Math.sin(p), cl = Math.cos(l);
    const k = Math.sqrt(2 / (1 + s0 * sp + c0 * cp * cl));
    return [R * k * cp * Math.sin(l), -R * k * (c0 * sp - s0 * cp * cl)];
  };
}
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
function ringArea(r) {
  let a = 0;
  for (let i = 0, n = r.length, j = n - 1; i < n; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2;
}
const bboxOf = (pts, b = [Infinity, Infinity, -Infinity, -Infinity]) => {
  for (const [x, y] of pts) {
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  }
  return b;
};
const bboxDist = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
const diag = (b) => Math.hypot(b[2] - b[0], b[3] - b[1]);
function inRing(x, y, r) {
  let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const inPoly = (x, y, poly) => inRing(x, y, poly[0]) && !poly.slice(1).some((h) => inRing(x, y, h));
function segDist2(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  const x = ax + t * dx - px, y = ay + t * dy - py;
  return x * x + y * y;
}
function polyDist(x, y, poly) {
  let m = Infinity;
  for (const r of poly) for (let i = 1; i < r.length; i++) m = Math.min(m, segDist2(x, y, r[i - 1], r[i]));
  return Math.sqrt(m);
}
// Point inside the polygon, far from its edges (simple grid search, 2 passes).
function labelPoint(poly) {
  const b = bboxOf(poly[0]);
  let best = null, bd = -1;
  const pass = (x0, y0, x1, y1, n) => {
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++) {
        const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * j) / n;
        if (!inPoly(x, y, poly)) continue;
        const d = polyDist(x, y, poly);
        if (d > bd) (bd = d), (best = [x, y]);
      }
  };
  pass(b[0], b[1], b[2], b[3], 16);
  if (best) {
    const w = (b[2] - b[0]) / 16, h = (b[3] - b[1]) / 16;
    pass(best[0] - w, best[1] - h, best[0] + w, best[1] + h, 8);
  }
  if (!best) {
    const r = poly[0];
    best = r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
  }
  return best;
}

// SVG path, integer coords ×Q, relative moves.
function pathD(polys) {
  let s = '';
  for (const poly of polys)
    for (const ring of poly) {
      let px = 0, py = 0, first = true, out = [];
      let lastX = null, lastY = null;
      for (let k = 0; k < ring.length - 1; k++) {
        const x = Math.round(ring[k][0] * Q), y = Math.round(ring[k][1] * Q);
        if (x === lastX && y === lastY) continue;
        lastX = x;
        lastY = y;
        if (first) {
          s += 'M' + x + ' ' + y;
          first = false;
        } else out.push(x - px, y - py);
        px = x;
        py = y;
      }
      if (out.length < 4) {
        // degenerate ring: keep a tiny triangle so the unit stays visible
        s += 'l1 0 0 1z';
        continue;
      }
      s += 'l' + out.join(' ').replace(/ -/g, '-') + 'z';
    }
  return s;
}

// ---------- cities ----------
// GeoNames feature codes kept: populated place, seats of admin divisions, capital, seat of government.
// Left out: sections of a city (PPLX), abandoned (PPLQ), destroyed (PPLW), historical (PPLH, PPLCH), localities, farms…
const CITY_CODES = /^(PPL|PPLA\d?|PPLC|PPLG)$/;
function loadCities() {
  const off = path.join(CACHE, 'cities15000.txt');
  if (fs.existsSync(off)) {
    console.log('cities: official GeoNames cities15000.txt');
    return fs.readFileSync(off, 'utf8').split('\n').filter(Boolean).map((l) => {
      const f = l.split('\t');
      return { id: +f[0], name: f[1], ascii: f[2], lat: +f[4], lon: +f[5], fc: f[7], cc: f[8], pop: +f[14] };
    }).filter((c) => CITY_CODES.test(c.fc));
  }
  console.log('cities: GeoNames snapshot from the all-the-cities npm package (pop >= 15000)');
  return require('all-the-cities')
    .filter((c) => c.population >= 15000 && CITY_CODES.test(c.featureCode))
    .map((c) => ({ id: +c.cityId, name: c.name, ascii: c.altName, lat: c.loc.coordinates[1], lon: c.loc.coordinates[0], fc: c.featureCode, cc: c.country, pop: c.population }));
}
// Local language of a country, for Natural Earth's NAME_xx city fields (Latin-script languages only).
const LOCAL_LANG = {
  DE: 'DE', AT: 'DE', CH: 'DE', LI: 'DE', IT: 'IT', SM: 'IT', ES: 'ES', MX: 'ES', AR: 'ES', CO: 'ES', CL: 'ES', PE: 'ES', VE: 'ES', EC: 'ES',
  BO: 'ES', PY: 'ES', UY: 'ES', CU: 'ES', DO: 'ES', GT: 'ES', HN: 'ES', NI: 'ES', SV: 'ES', CR: 'ES', PA: 'ES', PT: 'PT', BR: 'PT', AO: 'PT',
  MZ: 'PT', NL: 'NL', BE: 'NL', SR: 'NL', PL: 'PL', SE: 'SV', TR: 'TR', HU: 'HU', VN: 'VI', ID: 'ID', FR: 'FR',
};

// ---------- main ----------
download();
const admin0 = readJSON('ne_50m_admin_0_countries').features.map((f) => f.properties);
const A0 = {};
for (const p of admin0) {
  const cc = p.ISO_A2_EH;
  if (!cc || cc === '-99' || A0[cc]) continue;
  if (!['Sovereign country', 'Country', 'Sovereignty', 'Disputed'].includes(p.TYPE)) continue;
  A0[cc] = { en: p.NAME_EN, fr: p.NAME_FR, continent: p.CONTINENT, sub: p.SUBREGION, local: p.NAME, abbrev: p.ABBREV, long: p.NAME_LONG, formal: p.FORMAL_EN };
}
const admin1 = readJSON('ne_10m_admin_1_states_provinces').features;
const byCC = {};
for (const f of admin1) {
  const p = f.properties;
  if (!(p.name || p.name_en || p.gn_name || p.woe_name)) continue; // a few unnamed slivers
  // Crimea: shown inside Ukraine's internationally recognised border (see README and About)
  const cc = MOVE[p.name] && p.iso_a2 === MOVE[p.name][0] ? MOVE[p.name][1] : p.iso_a2;
  (byCC[cc] ||= []).push(f);
}

const places = readJSON('ne_10m_populated_places').features.map((f) => f.properties);
const NEPL = new Map();
for (const p of places) if (p.GEONAMESID > 0) NEPL.set(p.GEONAMESID, p);
const allCities = loadCities();
const citiesBy = {};
for (const c of allCities) (citiesBy[c.cc] ||= []).push(c);

fs.mkdirSync(path.join(ROOT, 'data', 'c'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'flags'), { recursive: true });
const index = [];
const report = [];
const HEADER = '/* Geodrill data, generated by tools/build-data.mjs. Shapes and region names: Natural Earth (public domain), simplified and reprojected. ' +
  'Cities: GeoNames (geonames.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0/), modified: selected by population, reprojected, names merged with Natural Earth populated places. */\n';

for (const cc of Object.keys(byCC).sort()) {
  if (ONLY.length && !ONLY.includes(cc)) continue;
  if (!A0[cc] || SKIP.includes(cc)) continue;
  const drop = DROP[cc] || [];
  const dropped = (p) => (typeof drop === 'function' ? drop(p) : drop.includes(p.name));
  let feats = byCC[cc].filter((f) => !dropped(f.properties) && polysOf(f.geometry).length);
  if (feats.length < 4) continue;
  try {
    const out = buildCountry(cc, feats);
    if (!out) continue;
    const js = `${HEADER}(window.GD_DATA=window.GD_DATA||{})[${JSON.stringify(cc.toLowerCase())}]=${JSON.stringify(out.data)};\n`;
    fs.writeFileSync(path.join(ROOT, 'data', 'c', cc.toLowerCase() + '.js'), js);
    index.push(out.entry);
    report.push(`${cc} ${out.entry.n.join('/')} ${(js.length / 1024).toFixed(0)}KB`);
    const flag = path.join(ROOT, 'node_modules', 'country-flag-icons', '3x2', cc + '.svg');
    if (fs.existsSync(flag)) fs.copyFileSync(flag, path.join(ROOT, 'flags', cc.toLowerCase() + '.svg'));
  } catch (e) {
    console.error('FAILED', cc, e.stack);
  }
}
if (!ONLY.length) {
  index.sort((a, b) => a.code.localeCompare(b.code));
  const meta = { ne: NE_SHA };
  fs.writeFileSync(path.join(ROOT, 'data', 'index.js'), `window.GD_INDEX=${JSON.stringify({ meta, countries: index })};\n`);
  fs.copyFileSync(path.join(ROOT, 'node_modules', 'country-flag-icons', 'LICENSE'), path.join(ROOT, 'flags', 'LICENSE'));
}
console.log(report.join('\n'));
console.log(index.length, 'countries');

// single-linkage clusters of parts whose bboxes are within T of each other
function clusterParts(ps, T) {
  const par = ps.map((_, i) => i);
  const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  const order = ps.map((p, i) => i).sort((a, b) => ps[a].b[0] - ps[b].b[0]);
  for (let x = 0; x < order.length; x++) {
    const i = order[x];
    for (let y = x + 1; y < order.length; y++) {
      const j = order[y];
      if (ps[j].b[0] - ps[i].b[2] > T) break;
      if (bboxDist(ps[i].b, ps[j].b) <= T) par[find(i)] = find(j);
    }
  }
  const m = new Map();
  ps.forEach((p, i) => {
    const r = find(i);
    if (!m.has(r)) m.set(r, { ps: [], area: 0 });
    m.get(r).ps.push(p);
    m.get(r).area += p.area;
  });
  return [...m.values()];
}

function buildCountry(cc, feats) {
  const grp = GROUPED[cc], sec = SECONDARY[cc];
  // ---- units and their level-1 group key
  const units = feats.map((f, i) => {
    const p = f.properties;
    let g = null;
    if (grp) g = grp.group ? grp.group(p) : p.region;
    else if (sec) g = (sec.set && sec.set[p.name]) || p.region || (sec.fill && sec.fill[p.name]) || null;
    return { i, p, g, polys: polysOf(f.geometry) };
  });
  if ((grp || sec) && units.some((u) => !u.g)) {
    for (const u of units) if (!u.g) u.g = u.p.name; // singleton group
  }
  // ---- rough projection, clustering into main mass and remote parts
  const lab = units.reduce((a, u) => (u.p.area_sqkm || 0) > (a.p.area_sqkm || 0) ? u : a, units[0]);
  let proj = laea(lab.p.longitude, lab.p.latitude);
  let parts = [];
  for (const u of units)
    for (const poly of u.polys) {
      const pr = poly.map((r) => r.map(proj));
      parts.push({ u, poly, pr, b: bboxOf(pr[0]), area: Math.abs(ringArea(pr[0])) });
    }
  const force = FORCE_INSET[cc] || [];
  const totalArea = parts.reduce((t, p) => t + p.area, 0);
  const T = Math.max(60, 0.3 * Math.sqrt(totalArea));
  const clusters = clusterParts(parts.filter((p) => !force.includes(p.u.p.name)), T);
  clusters.sort((a, b) => b.area - a.area);
  const inMain = new Set(clusters[0].ps);
  // per unit: share of its area in main
  const unitMain = new Map();
  for (const p of parts) {
    const s = unitMain.get(p.u) || { m: 0, t: 0 };
    s.t += p.area;
    if (inMain.has(p)) s.m += p.area;
    unitMain.set(p.u, s);
  }
  const keyOf = (u) => (grp ? u.g : u.p.name);
  const remote = parts.filter((p) => !inMain.has(p));
  const insetGroups = new Map();
  for (const p of remote) {
    const s = unitMain.get(p.u);
    if (s.m / s.t > 0.5 && !force.includes(p.u.p.name)) { p.dropped = true; continue; } // small far islands of a mainland unit
    const k = keyOf(p.u);
    if (!insetGroups.has(k)) insetGroups.set(k, []);
    insetGroups.get(k).push(p);
  }
  // merge inset groups that are near each other
  let groups = [...insetGroups.values()].map((ps) => ({ ps, b: ps.reduce((b, p) => bboxOf([[p.b[0], p.b[1]], [p.b[2], p.b[3]]], b), [Infinity, Infinity, -Infinity, -Infinity]) }));
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < groups.length && !changed; i++)
      for (let j = i + 1; j < groups.length && !changed; j++) {
        const a = groups[i], b = groups[j];
        if (bboxDist(a.b, b.b) < 0.3 * Math.min(diag(a.b), diag(b.b)) + 20) {
          a.ps.push(...b.ps);
          a.b = bboxOf([[b.b[0], b.b[1]], [b.b[2], b.b[3]]], a.b);
          groups.splice(j, 1);
          changed = true;
        }
      }
  }
  // inside each inset, drop tiny islands far from the rest (e.g. the NW Hawaiian Islands)
  for (const g of groups) {
    const big = g.ps.reduce((a, p) => (p.area > a.area ? p : a));
    const sub = clusterParts(g.ps, Math.max(150, diag(big.b)));
    const tot = sub.reduce((t, c) => t + c.area, 0);
    for (const c of sub) if (c.area < 0.01 * tot) for (const p of c.ps) p.dropped = true;
    g.ps = g.ps.filter((p) => !p.dropped);
    g.b = g.ps.reduce((b, p) => bboxOf([[p.b[0], p.b[1]], [p.b[2], p.b[3]]], b), [Infinity, Infinity, -Infinity, -Infinity]);
  }
  if (groups.length > 6) {
    groups.sort((a, b) => b.ps.reduce((s, p) => s + p.area, 0) - a.ps.reduce((s, p) => s + p.area, 0));
    for (const g of groups.slice(6)) for (const p of g.ps) p.dropped = true;
    groups = groups.slice(0, 6);
  }
  // units entirely dropped disappear
  const alive = new Set(parts.filter((p) => !p.dropped).map((p) => p.u));
  const live = units.filter((u) => alive.has(u));
  if (live.length < 4) return null;
  if (live.length < units.length) console.log(cc, 'dropped units:', units.filter((u) => !alive.has(u)).map((u) => u.p.name).join(', '));

  // ---- specks far out at sea (Trindade off Brazil…) would widen the map for nothing: drop them,
  // but never the biggest part of a unit
  {
    const mp = parts.filter((p) => inMain.has(p));
    const mainArea = mp.reduce((t, p) => t + p.area, 0);
    const mbb = mp.reduce((b, p) => bboxOf([[p.b[0], p.b[1]], [p.b[2], p.b[3]]], b), [Infinity, Infinity, -Infinity, -Infinity]);
    const big = new Map();
    for (const p of parts) if (!big.has(p.u) || big.get(p.u).area < p.area) big.set(p.u, p);
    const specks = [];
    for (const p of mp) {
      if (p.area > 0.0005 * mainArea || big.get(p.u) === p) continue;
      let d = Infinity;
      for (const o of mp) if (o !== p && o.area > p.area) d = Math.min(d, bboxDist(p.b, o.b));
      if (d > 0.08 * diag(mbb)) specks.push(p);
    }
    for (const p of specks) inMain.delete(p), (p.dropped = true);
    if (specks.length) console.log(cc, 'specks dropped:', [...new Set(specks.map((p) => p.u.p.name))].join(', '));
  }
  // ---- final projection of the main mass, centred on it
  const mainParts = parts.filter((p) => inMain.has(p));
  {
    // centre: bbox centre of main parts, in lon/lat (unwrapped around the label point)
    let lb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of mainParts) for (const [lon, lat] of p.poly[0]) {
      let x = lon;
      while (x - lab.p.longitude > 180) x -= 360;
      while (x - lab.p.longitude < -180) x += 360;
      lb = bboxOf([[x, lat]], lb);
    }
    proj = laea((lb[0] + lb[2]) / 2, (lb[1] + lb[3]) / 2);
  }
  for (const p of mainParts) p.pr = p.poly.map((r) => r.map(proj));
  let mb = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of mainParts) bboxOf(p.pr[0], mb);
  const mw = mb[2] - mb[0], mh = mb[3] - mb[1];
  const k = (SIZE * 0.94) / Math.max(mw, mh);
  const pad = SIZE * 0.03;
  let W = mw * k + 2 * pad, H = mh * k + 2 * pad;
  const tMain = ([x, y]) => [(x - mb[0]) * k + pad, (y - mb[1]) * k + pad];
  const transforms = new Map(); // part -> fn lonlat->map
  for (const p of mainParts) transforms.set(p, (ll) => tMain(proj(ll)));

  // ---- insets: occupancy grid of the main map, then place each inset box in a free spot
  const G = 40;
  const occ = new Uint8Array(G * G);
  const cell = (x, y) => [Math.min(G - 1, Math.max(0, Math.floor((x / W) * G))), Math.min(G - 1, Math.max(0, Math.floor((y / H) * G)))];
  const mapPolysMain = mainParts.map((p) => p.pr.map((r) => r.map(tMain)));
  for (let i = 0; i < G; i++)
    for (let j = 0; j < G; j++) {
      const x = ((i + 0.5) / G) * W, y = ((j + 0.5) / G) * H;
      for (const poly of mapPolysMain) {
        const b = bboxOf(poly[0]);
        if (x < b[0] - W / G || x > b[2] + W / G || y < b[1] - H / G || y > b[3] + H / G) continue;
        if (inPoly(x, y, poly) || polyDist(x, y, poly) < W / G) { occ[j * G + i] = 1; break; }
      }
    }
  const free = (x0, y0, w, h) => {
    if (x0 < 0 || y0 < 0 || x0 + w > W + 0.01 || y0 + h > H + 0.01) return false;
    const [i0, j0] = cell(x0, y0), [i1, j1] = cell(x0 + w - 0.01, y0 + h - 0.01);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (occ[j * G + i]) return false;
    return true;
  };
  const ins = [];
  let strip = null;
  groups.sort((a, b) => diag(b.b) - diag(a.b));
  for (const g of groups) {
    // own projection centred on the group
    let lb = [Infinity, Infinity, -Infinity, -Infinity];
    const ref = g.ps[0].poly[0][0][0];
    for (const p of g.ps) for (const [lon, lat] of p.poly[0]) {
      let x = lon;
      while (x - ref > 180) x -= 360;
      while (x - ref < -180) x += 360;
      lb = bboxOf([[x, lat]], lb);
    }
    const gp = laea((lb[0] + lb[2]) / 2, (lb[1] + lb[3]) / 2);
    let gb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of g.ps) bboxOf(p.poly[0].map(gp), gb);
    const gw = gb[2] - gb[0] || 1, gh = gb[3] - gb[1] || 1;
    // display size: real scale, clamped to 14%..32% of the map's long side
    const L = Math.max(W, H);
    let s = k;
    const longSide = Math.max(gw, gh) * s;
    if (longSide < 0.14 * L) s = (0.14 * L) / Math.max(gw, gh);
    if (longSide > 0.27 * L) s = (0.27 * L) / Math.max(gw, gh);
    const m = 0.02 * L;
    const bw = gw * s + 2 * m, bh = gh * s + 2 * m;
    // candidate spots: corners and edge middles, then a new strip at the bottom
    const spots = [[0, H - bh], [W - bw, H - bh], [0, 0], [W - bw, 0], [(W - bw) / 2, H - bh], [0, (H - bh) / 2], [W - bw, (H - bh) / 2], [(W - bw) / 2, 0]];
    let spot = strip ? null : spots.find(([x, y]) => free(x, y, bw, bh));
    if (!spot) {
      // no free corner: a strip of insets under the map (or on its right if the map is tall)
      if (!strip) strip = H > W * 1.15 ? { side: 'r', at: W, used: 0 } : { side: 'b', at: H, used: 0 };
      if (strip.side === 'b') {
        spot = [strip.used, strip.at];
        strip.used += bw;
        H = Math.max(H, strip.at + bh);
        W = Math.max(W, spot[0] + bw);
      } else {
        spot = [strip.at, strip.used];
        strip.used += bh;
        W = Math.max(W, strip.at + bw);
        H = Math.max(H, spot[1] + bh);
      }
    }
    const [x0, y0] = spot;
    // grow occupancy grid is not needed for later insets in a strip; mark cells
    for (let i = 0; i < G; i++)
      for (let j = 0; j < G; j++) {
        const cx = ((i + 0.5) / G) * W, cy = ((j + 0.5) / G) * H;
        if (cx >= x0 && cx <= x0 + bw && cy >= y0 && cy <= y0 + bh) occ[j * G + i] = 1;
      }
    ins.push([x0, y0, bw, bh]);
    const tf = (ll) => {
      const [x, y] = gp(ll);
      return [x0 + m + (x - gb[0]) * s, y0 + m + (y - gb[1]) * s];
    };
    for (const p of g.ps) transforms.set(p, tf);
  }
  // the canvas may have grown in a strip: insets in the strip were placed with the final W/H at that time; fine.

  // ---- topology in map coordinates
  const livParts = parts.filter((p) => !p.dropped && transforms.has(p));
  const objs = {};
  const geoms = live.map((u) => ({
    type: 'MultiPolygon',
    coordinates: livParts.filter((p) => p.u === u).map((p) => {
      const tf = transforms.get(p);
      return p.poly.map((r) => {
        const rr = r.map(tf);
        return rr;
      });
    }),
  }));
  objs.u = { type: 'GeometryCollection', geometries: geoms.map((g, i) => ({ ...g, id: i })) };
  let topo = topoServer.topology(objs, 1e6);
  topo = topoSimplify.presimplify(topo);
  // threshold in map units² (map is ~1000 units wide); smaller countries in insets keep enough detail
  const minW = 0.012 * (SIZE / 1000) ** 2;
  topo = topoSimplify.simplify(topo, minW);
  const ufeats = topoClient.feature(topo, topo.objects.u).features;
  const minArea = 0.25; // map units²: drop smaller islands, but never a unit's biggest polygon
  const polysFor = (geom) => {
    let ps = polysOf(geom || { type: 'Polygon', coordinates: [] }).filter((pl) => pl[0] && pl[0].length >= 4);
    if (!ps.length) return [];
    const areas = ps.map((pl) => Math.abs(ringArea(pl[0])));
    const max = Math.max(...areas);
    return ps.filter((pl, i) => areas[i] >= minArea || areas[i] === max).map((pl) => [pl[0], ...pl.slice(1).filter((h) => Math.abs(ringArea(h)) >= minArea)]);
  };
  const uPolys = live.map((u, i) => polysFor(ufeats[i].geometry));
  const neigh = topoClient.neighbors(topo.objects.u.geometries);

  // ---- names
  const fixOf = (p) => (FIX[cc] || []).find((f) => Object.entries(f.match).every(([k, v]) => p[k] === v)) || {};
  const nm = (p) => {
    const en0 = p.name_en || p.name, fr0 = p.name_fr || p.name_en || p.name;
    const en = clean(en0, STRIP_EN, p.name, p.gn_name, p.woe_name);
    const fr = fixFr(clean(fr0, STRIP_FR, p.name, en, p.gn_name));
    const f = fixOf(p);
    const l = f.l || p.name || en || p.gn_name || p.woe_name;
    return { l, en: f.en || en || p.name || p.gn_name || p.woe_name, fr: f.fr || fr || en || p.name || p.gn_name, fixed: f };
  };
  const raw = live.map((u) => nm(u.p));
  // duplicates (NE sometimes repeats a translated name for several units): fall back to the local name
  for (const key of ['en', 'fr']) {
    const cnt = {};
    for (const r of raw) cnt[norm(r[key])] = (cnt[norm(r[key])] || 0) + 1;
    for (const r of raw) if (cnt[norm(r[key])] > 1 && !r.fixed[key]) r[key] = r.l;
  }
  const dupL = {};
  for (const r of raw) dupL[norm(r.l)] = (dupL[norm(r.l)] || 0) + 1;
  const items = live.map((u, i) => {
    const p = u.p, r = raw[i];
    const f = r.fixed;
    const ban = new Set((f.drop || []).map(norm));
    const extra = [p.name_local, p.gn_name, p.woe_name, p.name_en, p.name_fr && fixFr(p.name_fr), p.name_de, p.name_es, p.name_it, p.name_pt, ...(p.name_alt || '').split('|'), ...(f.a || [])]
      .filter((x) => x && !ban.has(norm(x)) && !/^[`']/.test(x));
    return { u, n: nameObj(r.l, r.en, r.fr, extra), polys: uPolys[i] };
  });
  // the same name twice in one tab (a county and its city, or two units NE names alike): add a qualifier
  const TYPE_FR = { City: 'ville', County: 'comté', Province: 'province', Municipality: 'municipalité', District: 'district', Region: 'région', 'Statistical Region': 'région statistique' };
  const typeOf = (p) => {
    const t = (p.type_en || '').split('|').pop();
    if (/city|urban|sahari|shahri|cidade/i.test(t + ' ' + (p.gn_name || ''))) return 'City';
    return t;
  };
  const qualify = (list, groupName) => {
    const by = {};
    list.forEach((it, i) => (by[norm(it.n.l)] ||= []).push(i));
    for (const k in by) {
      const ix = by[k];
      if (ix.length < 2) continue;
      const types = ix.map((i) => typeOf(list[i].u.p));
      const groups = groupName ? ix.map((i) => groupName(i)) : null;
      const gns = ix.map((i) => list[i].u.p.gn_name || '');
      const pts = ix.map((i) => [list[i].u.p.longitude, list[i].u.p.latitude]);
      ix.forEach((i, j) => {
        const it = list[i];
        if (new Set(types).size === ix.length && types.every(Boolean)) it.n.q = [types[j].toLowerCase(), TYPE_FR[types[j]] || types[j].toLowerCase()];
        else if (groups && new Set(groups.map((g) => g[0])).size === ix.length) it.n.q = groups[j];
        else if (gns.every(Boolean) && new Set(gns).size === ix.length) it.n.q = [gns[j], gns[j]];
        else if (ix.length === 2) {
          // two places alike: say which one by where it is
          const o = pts[1 - j], dx = pts[j][0] - o[0], dy = pts[j][1] - o[1];
          it.n.q = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? ['east', 'est'] : ['west', 'ouest']) : dy > 0 ? ['north', 'nord'] : ['south', 'sud'];
        } else it.n.q = [String(j + 1), String(j + 1)];
      });
    }
  };

  // ---- levels
  const color = (n, nb) => {
    const col = new Array(n).fill(-1);
    const order = [...Array(n).keys()].sort((a, b) => nb[b].length - nb[a].length);
    const use = new Array(6).fill(0);
    for (const i of order) {
      const bad = new Set(nb[i].map((j) => col[j]));
      let best = -1;
      for (let c = 0; c < 6; c++) if (!bad.has(c) && (best < 0 || use[c] < use[best])) best = c;
      if (best < 0) best = i % 6;
      col[i] = best;
      use[best]++;
    }
    return col;
  };
  const lvItem = (n, polys, c) => {
    const lp = polys.length ? labelPoint(polys.reduce((a, b) => (Math.abs(ringArea(b[0])) > Math.abs(ringArea(a[0])) ? b : a))) : [0, 0];
    const bb = polys.reduce((b, pl) => bboxOf(pl[0], b), [Infinity, Infinity, -Infinity, -Infinity]);
    return { n, d: pathD(polys), c, p: [Math.round(lp[0] * Q), Math.round(lp[1] * Q)], b: bb.map((v) => Math.round(v * Q)) };
  };
  const typeLabel = () => {
    if (L1_LABEL[cc]) return L1_LABEL[cc];
    const t = {};
    for (const it of items) t[it.u.p.type_en || ''] = (t[it.u.p.type_en || ''] || 0) + 1;
    const top = Object.entries(t).sort((a, b) => b[1] - a[1])[0][0];
    const FR = { Province: 'Provinces', Region: 'Régions', State: 'États', District: 'Districts', County: 'Comtés', Department: 'Départements', Governorate: 'Gouvernorats', Canton: 'Cantons', Municipality: 'Municipalités', Parish: 'Paroisses', Prefecture: 'Préfectures', Oblast: 'Oblasts', Voivodeship: 'Voïvodies', 'Autonomous Community': 'Communautés autonomes' };
    if (Object.keys(t).length > 2 || !top || !FR[top] || top.includes('|')) return ['Subdivisions', 'Subdivisions'];
    const EN = /y$/.test(top) ? top.slice(0, -1) + 'ies' : /(sh|ch|s|x)$/.test(top) ? top + 'es' : top + 's';
    return [EN, FR[top]];
  };
  const rawCol = color(items.length, neigh);
  const rawLevel = { k: 'u', t: grp ? grp.l2 : typeLabel(), items: items.map((it, i) => lvItem(it.n, it.polys, rawCol[i])) };
  let levels;
  let groupOf = null; // raw index -> group index
  if (grp || sec) {
    const keys = [...new Set(items.map((it) => it.u.g))];
    groupOf = items.map((it) => keys.indexOf(it.u.g));
    const gn = GROUP_NAMES[cc] || {};
    const gItems = keys.map((key, gi) => {
      const members = items.map((it, i) => i).filter((i) => groupOf[i] === gi);
      const merged = topoClient.merge(topo, members.map((i) => topo.objects.u.geometries[i]));
      const polys = polysFor(merged);
      const t = gn[key];
      // a group made of one unit keeps the unit's names
      const n = t ? nameObj(key, t[0], t[1], t.slice(2)) : members.length === 1 ? items[members[0]].n : nameObj(key, key, key, []);
      return { polys, n, members };
    });
    const gNeigh = gItems.map((g, gi) => [...new Set(g.members.flatMap((i) => neigh[i].map((j) => groupOf[j])).filter((x) => x !== gi))]);
    const gCol = color(gItems.length, gNeigh);
    const gLevel = { k: 'g', t: grp ? grp.l1 : sec.l2, items: gItems.map((g, i) => lvItem(g.n, g.polys, gCol[i])) };
    for (let i = 0; i < rawLevel.items.length; i++) rawLevel.items[i].g = groupOf[i];
    qualify(items, (i) => { const n = gItems[groupOf[i]].n; return [n.en || n.l, n.fr || n.en || n.l]; });
    levels = grp ? [gLevel, rawLevel] : [rawLevel, gLevel];
  } else {
    levels = [rawLevel];
    qualify(items, null);
  }

  // ---- cities: point in the original polygons (lon/lat), then same transform as that polygon
  const cs = citiesBy[cc] || [];
  const placed = [];
  const lonlatParts = livParts.map((p) => ({ p, b: bboxOf(p.poly[0]) }));
  for (const c of cs) {
    let hit = null;
    for (const lp of lonlatParts) {
      // longitude wrap for parts near the antimeridian
      for (const lon of [c.lon, c.lon + 360, c.lon - 360]) {
        if (lon < lp.b[0] || lon > lp.b[2] || c.lat < lp.b[1] || c.lat > lp.b[3]) continue;
        if (inPoly(lon, c.lat, lp.p.poly)) { hit = lp.p; break; }
      }
      if (hit) break;
    }
    if (!hit) {
      // coastal city slightly outside the shapes: nearest part within ~0.15°
      let best = null, bd = 0.15;
      for (const lp of lonlatParts) {
        if (c.lon < lp.b[0] - 0.2 || c.lon > lp.b[2] + 0.2 || c.lat < lp.b[1] - 0.2 || c.lat > lp.b[3] + 0.2) continue;
        const d = polyDist(c.lon, c.lat, lp.p.poly);
        if (d < bd) (bd = d), (best = lp.p);
      }
      hit = best;
    }
    if (!hit) continue;
    const [x, y] = transforms.get(hit)([c.lon, c.lat]);
    placed.push({ c, x, y, ui: live.indexOf(hit.u) });
  }
  placed.sort((a, b) => b.c.pop - a.c.pop);
  // selection by population only
  const nL1 = levels[0].items.length;
  const target = Math.max(0, Math.min(placed.length, Math.round(Math.min(130, Math.max(25, 20 + 1.3 * nL1 + 0.3 * (levels[1] ? levels[1].items.length : 0))))));
  const chosen = [];
  const tooClose = (x, y, d) => chosen.some((s) => Math.hypot(s.x - x, s.y - y) < d);
  const L1of = (pl) => (grp ? groupOf[pl.ui] : pl.ui);
  // tier 1: capital + biggest city of each level-1 unit
  const seenL1 = new Set();
  // the capital first, so a big city or a neighbourhood right next to it never hides it (Conakry, New Delhi)
  const byCap = [...placed.filter((pl) => pl.c.fc === 'PPLC'), ...placed.filter((pl) => pl.c.fc !== 'PPLC')];
  for (const pl of byCap) {
    const isCap = pl.c.fc === 'PPLC';
    if (isCap || !seenL1.has(L1of(pl))) {
      if (!tooClose(pl.x, pl.y, 4)) chosen.push({ ...pl, t: 1 });
      seenL1.add(L1of(pl));
    }
  }
  // tier 2: next biggest, spaced out
  const tier2Max = Math.round(target * 0.7);
  for (const pl of placed) {
    if (chosen.length >= tier2Max) break;
    if (chosen.includes(pl) || chosen.some((c) => c.c === pl.c)) continue;
    if (tooClose(pl.x, pl.y, 22)) continue;
    chosen.push({ ...pl, t: 2 });
  }
  // tier 3: more, a bit denser
  for (const pl of placed) {
    if (chosen.length >= target) break;
    if (chosen.some((c) => c.c === pl.c) || tooClose(pl.x, pl.y, 14)) continue;
    chosen.push({ ...pl, t: 3 });
  }
  // isolated small towns: far from everything chosen
  const iso = placed.filter((pl) => !chosen.some((c) => c.c === pl.c)).map((pl) => ({ pl, d: Math.min(...chosen.map((s) => Math.hypot(s.x - pl.x, s.y - pl.y)), 1e9) })).filter((o) => o.d > 70).sort((a, b) => b.d - a.d);
  for (const o of iso.slice(0, 8)) if (!tooClose(o.pl.x, o.pl.y, 70)) chosen.push({ ...o.pl, t: 3 });
  const cityNames = chosen.map(({ c }) => {
    const ne = NEPL.get(c.id);
    const lang = LOCAL_LANG[cc];
    const l = (ne && lang && ne['NAME_' + lang]) || c.name;
    const en = (ne && ne.NAME_EN) || c.name;
    const fr = (ne && ne.NAME_FR) || en;
    return nameObj(l, en, fr, [c.name, c.ascii, ne && ne.NAMEASCII, ne && ne.NAME, ne && ne.NAMEALT, ne && ne.NAME_DE, ne && ne.NAME_ES, ne && ne.NAME_IT]);
  });
  const cities = chosen.map((s, i) => {
    const o = { n: cityNames[i], x: Math.round(s.x * Q), y: Math.round(s.y * Q), p: s.c.pop, t: s.t, u: s.ui };
    if (s.c.fc === 'PPLC') o.cap = 1;
    if (groupOf) o.g = groupOf[s.ui];
    return o;
  });
  // the same city name twice in one country: add the unit name
  const cdup = {};
  for (const c of cities) cdup[norm(c.n.l)] = (cdup[norm(c.n.l)] || 0) + 1;
  for (const c of cities) if (cdup[norm(c.n.l)] > 1) c.n.q = rawLevel.items[c.u].n.l;
  cities.sort((a, b) => a.t - b.t || b.p - a.p);

  // an alternative name that is another place's own name is not accepted for this one ("Greater London" for a borough)
  const prim = [...new Set(levels.flatMap((L) => L.items.map((it) => it.n)))];
  const own = new Map();
  for (const n of prim) for (const y of [n.l, n.en, n.fr]) if (y) (own.get(norm(y)) || own.set(norm(y), new Set()).get(norm(y))).add(n);
  for (const n of prim) {
    if (!n.a) continue;
    n.a = n.a.filter((x) => ![...(own.get(norm(x)) || [])].some((o) => o !== n));
    if (!n.a.length) delete n.a;
  }

  const a0 = A0[cc];
  const data = {
    code: cc.toLowerCase(),
    w: Math.round(W * Q), h: Math.round(H * Q),
    ins: ins.map((r) => r.map((v) => Math.round(v * Q))),
    levels,
    cities: cities.length >= 4 ? cities : [],
  };
  const cn = COUNTRY_NAMES[cc];
  const entry = {
    code: cc.toLowerCase(),
    n: [levels[0].items.length, levels[1] ? levels[1].items.length : 0, data.cities.length],
    ct: [1, 2, 3].map((t) => data.cities.filter((c) => c.t <= t).length),
    name: { l: a0.local, en: cn ? cn[0] : a0.en, fr: cn ? cn[1] : a0.fr },
    cont: a0.continent,
    t: levels.map((l) => l.t),
  };
  const sw = uniq([...(COUNTRY_SEARCH[cc] || []), /\..+\./.test(a0.abbrev || '') && a0.abbrev, a0.long, a0.formal, cn && a0.en, cn && a0.fr]).filter((x) => ![entry.name.l, entry.name.en, entry.name.fr].some((y) => norm(y) === norm(x)));
  if (sw.length) entry.s = sw;
  return { data, entry };
}
