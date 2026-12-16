// Records docs/demo-en.gif and docs/demo-fr.gif: a short round of "find on the map" (one pass, as in the final test), as a player would play it. Needs ffmpeg.
// Usage: npm run demo-gif
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 800, H = 640;

let b, tmp, frames, rec = false;
async function recorder() {
  while (rec) {
    const t = Date.now();
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    frames.push({ t, data: r.data });
    await sleep(Math.max(0, 70 - (Date.now() - t)));
  }
}
// a visible pointer, since a screen recording has none
const CURSOR = `(() => { const c = document.createElement('div'); c.id = 'demo-cursor';
  c.innerHTML = '<svg width="22" height="30" viewBox="0 0 22 30"><path d="M1 1 L1 23 L7 17.5 L11 27 L15 25.3 L11 16 L19 16 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  c.style.cssText = 'position:fixed;left:${W / 2}px;top:${H - 60}px;z-index:99;pointer-events:none;transform-origin:0 0;transition:left .55s ease, top .55s ease, transform .12s';
  document.body.appendChild(c); })()`;
async function tapAt(name, wrongFirst) {
  const p = await b.eval(`(() => { const m = GD.ctx.map, items = GD.ctx.items; const i = items.findIndex((x) => (x.n.en || x.n.l) === ${JSON.stringify(name)}); const it = m.items[i]; const [x, y] = m.toScreen(it.p[0], it.p[1]); return {x, y}; })()`);
  await b.eval(`(() => { const c = document.getElementById('demo-cursor'); c.style.left = '${p.x}px'; c.style.top = '${p.y}px'; })()`);
  await sleep(650);
  await b.eval(`document.getElementById('demo-cursor').style.transform = 'scale(.7)'`);
  await b.click(p.x, p.y, false);
  await sleep(120);
  await b.eval(`document.getElementById('demo-cursor').style.transform = ''`);
}
for (const lang of ['en', 'fr']) {
b = await launch();
tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-gif-'));
frames = [];
try {
  await b.viewport(W, H, false);
  await b.goto(URL + '?lang=' + lang);
  await b.eval('localStorage.clear(); GD.S.guided = true; GD.save()');
  await b.goto(URL + '?lang=' + lang);
  const names = ['Texas', 'Ohio', 'California', 'Florida', 'Colorado', 'Montana'];
  const d = await b.eval('GD.loadCountry("us").then((d) => d.levels[0].items.map((x) => x.n.en || x.n.l))');
  const only = names.map((n) => d.indexOf(n));
  await b.eval(`GD.go(GD.Quiz, [{ kind: 'final', cc: 'us', tab: 'u', mode: 'find', only: ${JSON.stringify(only)} }])`);
  await b.waitFor('GD.ctx && GD.ctx.cur');
  await b.eval(CURSOR);
  await sleep(300);
  rec = true;
  const r = recorder();
  await sleep(700);
  let wrongDone = false;
  for (let k = 0; k < 20 && !(await b.eval('!!document.querySelector("#again")')); k++) {
    const cur = await b.eval('GD.ctx.cur.ref');
    const asked = await b.eval('GD.ctx.cur.n.en || GD.ctx.cur.n.l');
    if (!wrongDone && k === 1) {
      // a wrong tap first: the app says which place it was
      const near = { Ohio: 'Indiana', Texas: 'Oklahoma', California: 'Nevada', Florida: 'Georgia', Colorado: 'Utah', Montana: 'Idaho' }[asked];
      await tapAt(near);
      await sleep(1400);
      wrongDone = true;
    }
    await tapAt(asked);
    await b.waitFor(`!!document.querySelector('#again') || GD.ctx.cur.ref !== ${JSON.stringify(cur)}`, 5000);
    await sleep(250);
  }
  await b.waitFor('!!document.querySelector("#again")', 5000);
  await b.eval(`document.getElementById('demo-cursor').style.opacity = '0'`);
  await sleep(2200);
  rec = false;
  await r;
  // frames with their real durations, then a GIF with a palette made for it
  const list = [];
  frames.forEach((f, i) => {
    const file = path.join(tmp, `f${String(i).padStart(4, '0')}.png`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    const dur = i + 1 < frames.length ? (frames[i + 1].t - f.t) / 1000 : 1.5;
    list.push(`file '${file}'\nduration ${dur.toFixed(3)}`);
  });
  list.push(`file '${path.join(tmp, `f${String(frames.length - 1).padStart(4, '0')}.png`)}'`);
  fs.writeFileSync(path.join(tmp, 'list.txt'), list.join('\n'));
  const out = path.join(ROOT, 'docs', `demo-${lang}.gif`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'),
    '-vf', 'fps=12,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', out]);
  console.log(`${frames.length} frames → docs/demo-${lang}.gif (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
  if (b.errors.length) console.log('errors:', b.errors);
} finally {
  rec = false;
  await b.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
}
