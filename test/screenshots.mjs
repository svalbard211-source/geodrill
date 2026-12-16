// Writes docs/phone-choice-{en,fr}.png and docs/phone-dark-{en,fr}.png (phone, 412x880)
// by playing the app in headless Chrome. Usage: npm run screenshots
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { tapItem, waitQuestionChange } from './play.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'docs');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(b, lang, cc, tab, mode) {
  await b.goto(`${URL}?lang=${lang}`);
  await b.eval('localStorage.clear(); GD.S.guided = true; GD.save()');
  await b.goto(`${URL}?lang=${lang}`);
  await b.eval(`document.querySelector("[data-cc=${cc}]").click()`);
  await b.waitFor(`!!document.querySelector("[data-tab=${tab}]")`);
  await b.eval(`document.querySelector("[data-tab=${tab}]").click()`);
  await b.eval(`document.querySelector("[data-mode=${mode}]").click()`);
  await b.waitFor('GD.ctx && GD.ctx.cur');
}
// answer n questions: some right, one late, one missed
async function play(b, n, touch) {
  for (let k = 0; k < n; k++) {
    const cur = await b.eval('({ref: GD.ctx.cur.ref, mi: GD.ctx.cur.mi, n: GD.ctx.map.items.length})');
    if (k === n - 1) return; // leave the last question open, with its feedback
    if (k === 3) {
      await b.eval('document.querySelector("#idk").click()');
      await sleep(500);
    }
    if (k === 1) await tapItem(b, (cur.mi + 5) % cur.n, touch);
    await tapItem(b, cur.mi, touch);
    await waitQuestionChange(b, cur.ref);
  }
}

const b = await launch();
try {
  for (const lang of ['en', 'fr']) {
    await b.viewport(412, 880, true);
    // multiple choice on the regions of Italy, with one wrong pick shown on the map
    await open(b, lang, 'it', 'g', 'choice');
    for (let k = 0; k < 3; k++) {
      const cur = await b.eval('GD.ctx.cur.ref');
      await b.eval('document.querySelector(`.choice[data-i="${GD.ctx.cur.ref.split("|")[2]}"]`).click()');
      await waitQuestionChange(b, cur);
    }
    await b.eval('[...document.querySelectorAll(".choice")].find((e) => e.dataset.i !== GD.ctx.cur.ref.split("|")[2]).click()');
    await sleep(600);
    await b.screenshot(path.join(OUT, `phone-choice-${lang}.png`));

    // cities of Germany, dark theme
    await b.eval('GD.S.theme = "dark"; GD.save()');
    await b.goto(`${URL}?lang=${lang}`);
    await b.eval(`document.querySelector("[data-cc=de]").click()`);
    await b.waitFor('!!document.querySelector("[data-tab=c]")');
    await b.eval('document.querySelector("[data-tab=c]").click()');
    await b.eval('document.querySelector("[data-mode=find]").click()');
    await b.waitFor('GD.ctx && GD.ctx.cur');
    await play(b, 8, true);
    await sleep(300);
    await b.screenshot(path.join(OUT, `phone-dark-${lang}.png`));
  }
  if (b.errors.length) console.log('errors:', b.errors);
} finally {
  await b.close();
}
console.log('screenshots written to docs/');
