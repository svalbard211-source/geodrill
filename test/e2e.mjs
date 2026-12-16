// End-to-end test in headless Chrome: opens index.html from file://, on a phone and on a PC,
// and plays a regions quiz, a cities quiz, a typing quiz, a learn pack and "name them all".
// Usage: node test/e2e.mjs
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
import { tapItem, waitQuestionChange, isEnd, playFind, setReporter } from './play.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (cond, msg) => {
  if (!cond) {
    failures++;
    console.log('  FAIL', msg);
  } else console.log('  ok', msg);
};
setReporter(ok);
const GD_cardsHas = (json, key) => Object.keys(JSON.parse(json)).includes(key);

async function run(viewport) {
  const [w, h, mobile] = viewport;
  const tag = mobile ? 'phone' : 'pc';
  console.log(`\n== ${tag} ${w}x${h}`);
  const b = await launch();
  try {
    await b.viewport(w, h, mobile);
    await b.goto(URL);
    await b.eval('localStorage.clear()');
    await b.goto(URL + '?lang=en');
    ok(await b.eval('!!document.querySelector(".overlay .guide")'), 'first launch shows the short guide');
    ok(await b.eval('!/Review now/.test(document.body.innerText) || document.querySelector("#rev").disabled'), 'new user starts with nothing to review');
    await b.eval('document.querySelector("[data-a=skip]").click()');
    ok(await b.eval('document.querySelectorAll(".country").length >= 100'), 'country list has 100+ countries');
    // search
    await b.eval('const q = document.querySelector("#q"); q.value = "portu"; q.dispatchEvent(new Event("input"))');
    ok(await b.eval('[...document.querySelectorAll(".country")].map(e => e.dataset.cc).join() === "pt"'), 'search finds Portugal');
    await b.eval('document.querySelector("[data-cc=pt]").click()');
    await b.waitFor('!!document.querySelector("#learn")');
    // ---- regions: find on the map (Portugal, 20 districts and the Azores/Madeira insets)
    await b.eval('document.querySelector("[data-mode=find]").click()');
    await b.waitFor('GD.ctx && GD.ctx.cur');
    const nq = await playFind(b, mobile, 80, true);
    ok(await isEnd(b), `regions quiz finished (${nq} questions)`);
    const count = await b.eval('document.querySelector("#count").textContent');
    ok(count.trim() === '20 / 20', 'counter at the end: ' + count);
    const res = await b.eval('document.querySelector("#prompt").textContent');
    ok(/19 \/ 20 right first time/.test(res), 'score counts the one mistake: ' + res);
    ok((await b.eval('document.querySelectorAll(".it.s-late").length')) === 1, 'the place found after a mistake is coloured "late"');
    // ---- cities: find on the map
    await b.eval('history.back()');
    await b.waitFor('!!document.querySelector("[data-tab=c]")');
    await b.eval('document.querySelector("[data-tab=c]").click()');
    await b.eval('document.querySelector("[data-tier=\'1\']").click()');
    await b.eval('document.querySelector("[data-mode=find]").click()');
    await b.waitFor('GD.ctx && GD.ctx.cur && GD.ctx.map.spec.cities');
    // "I don't know" on a city: the answer is shown, the user taps it to go on
    {
      const cur = await b.eval('({ref: GD.ctx.cur.ref, mi: GD.ctx.cur.mi})');
      await b.eval('document.querySelector("#idk").click()');
      await sleep(450);
      ok(/It was|C’était/.test(await b.eval('document.querySelector("#prompt").textContent')), 'the answer is shown after "I don\'t know"');
      await tapItem(b, cur.mi, mobile);
      await waitQuestionChange(b, cur.ref);
    }
    const nc = await playFind(b, mobile, 60, false);
    ok(await isEnd(b), `cities quiz finished (${nc} questions)`);
    ok(/right first time/.test(await b.eval('document.querySelector("#prompt").textContent')), 'cities quiz shows a score');
    // ---- typing: regions of Germany, in English, French and local names
    await b.eval('history.back()');
    await b.waitFor('!!document.querySelector("#learn")');
    await b.eval('history.back()');
    await b.waitFor('!!document.querySelector("#q")');
    await b.eval('document.querySelector("[data-cc=de]").click()');
    await b.waitFor('!!document.querySelector("[data-mode=type]")');
    await b.eval('document.querySelector("[data-mode=type]").click()');
    await b.waitFor('GD.ctx && GD.ctx.cur && document.querySelector("#inp")');
    let typed = 0;
    const variants = ['en', 'fr', 'l'];
    while (!(await isEnd(b)) && typed < 40) {
      await b.waitFor('GD.ctx.cur && document.querySelector("#inp")');
      const cur = await b.eval('({ref: GD.ctx.cur.ref, n: GD.ctx.cur.n})');
      if (typed === 0) {
        await b.eval('document.querySelector("#inp").focus()');
        await b.type('Atlantis');
        await b.key('Enter');
        await sleep(60);
        ok(/✗/.test(await b.eval('document.querySelector("#feedback").textContent')), 'a wrong typed name is refused');
        await b.eval('document.querySelector("#inp").value = ""');
      }
      const v = variants[typed % 3];
      const name = (cur.n[v] || cur.n.en || cur.n.l).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      await b.eval('document.querySelector("#inp").focus()');
      await b.type(name);
      await waitQuestionChange(b, cur.ref);
      typed++;
    }
    ok(await isEnd(b), `typing quiz finished (${typed} names, in English, French and local spellings, without accents)`);
    ok(/15 \/ 16 right first time/.test(await b.eval('document.querySelector("#prompt").textContent')), 'typing score 15/16 first time (the refused guess counts as one mistake)');
    // ---- learn: one pack
    await b.eval('history.back()');
    await b.waitFor('!!document.querySelector("#learn")');
    await b.eval('document.querySelector("#learn").click()');
    await b.waitFor('!!document.querySelector("#go")');
    const packN = await b.eval('document.querySelectorAll(".packnames span").length');
    ok(packN >= 2 && packN <= 6, `learn shows a pack of ${packN} places with their names`);
    await b.eval('document.querySelector("#go").click()');
    await b.waitFor('GD.ctx.cur && GD.ctx.cur.mode === "find"');
    for (let k = 0; k < 20 && !(await b.eval('!!document.querySelector("#np")')); k++) {
      const cur = await b.eval('({ref: GD.ctx.cur.ref, mi: GD.ctx.cur.mi})');
      await tapItem(b, cur.mi, mobile);
      await b.waitFor(`!!document.querySelector("#np") || GD.ctx.cur.ref !== ${JSON.stringify(cur.ref)}`, 6000);
    }
    ok(await b.eval('!!document.querySelector("#np")'), 'pack finished');
    const saved = await b.eval('Object.keys(JSON.parse(localStorage.getItem("geodrill.v1")).cards["de/u"] || {}).length');
    ok(saved === packN, `learned places saved in localStorage (${saved})`);
    ok(new RegExp(`${packN}/16 learned`).test(await b.eval('document.querySelector("#count").textContent')), 'learn counter moves: ' + (await b.eval('document.querySelector("#count").textContent')));
    // ---- name them all
    await b.eval('history.back()');
    await b.waitFor('!!document.querySelector("[data-mode=all]")');
    ok(/6|5|4|3|2/.test(await b.eval('document.querySelector(".progress").textContent')), 'country page shows progress');
    await b.eval('document.querySelector("[data-mode=all]").click()');
    await b.waitFor('!!document.querySelector("#inp")');
    ok((await b.eval('document.querySelectorAll(".labels text").length')) === 0, 'name-them-all starts with no stale label');
    for (const nm of ['bavaria', 'Berlin', 'Sachsen']) {
      await b.eval('document.querySelector("#inp").focus()');
      await b.type(nm);
    }
    // "Sachsen" is also the start of "Sachsen-Anhalt": it waits for Enter (or a pause)
    ok((await b.eval('document.querySelector("#count").textContent')).trim() === '2 / 16', 'name-them-all waits when a name is the start of another');
    await b.key('Enter');
    ok((await b.eval('document.querySelector("#count").textContent')).trim() === '3 / 16', 'name-them-all counts 3 / 16');
    await b.type('Berlin');
    await b.key('Enter');
    ok(/already/.test(await b.eval('document.querySelector("#feedback").textContent')), 'a name already found is said so');
    await b.eval('document.querySelector("#inp").value = ""');
    await b.type('Hessex');
    await b.key('Enter');
    ok((await b.eval('document.querySelector("#count").textContent')).trim() === '4 / 16', 'one wrong letter is accepted on Enter (Hessex → Hesse)');
    await b.type('Atlantis');
    await b.key('Enter');
    ok(/not a name/.test(await b.eval('document.querySelector("#feedback").textContent')), 'an unknown name is said so');
    await b.eval('document.querySelector("#give").click()');
    ok((await b.eval('document.querySelectorAll(".labels text").length')) === 16, 'giving up shows all 16 names');
    ok(/Results/.test(await b.eval('document.querySelector("#prompt").textContent')), 'giving up shows the results');
    // ---- review: make the learned places due, then review them
    await b.eval('history.back()');
    await b.waitFor('!!document.querySelector("#learn")');
    await b.eval('history.back()');
    await b.waitFor('!!document.querySelector("#rev")');
    await b.eval('(() => { const t = GDCore.dayNum(); for (const k in GD.S.cards) for (const id in GD.S.cards[k]) GD.S.cards[k][id].d = t - 1; GD.save(); })()');
    await b.goto(URL + '?lang=en');
    const dueTxt = await b.eval('document.querySelector(".review-card p").textContent');
    ok(/to review today/.test(dueTxt), 'home shows what is due: ' + dueTxt);
    await b.eval('document.querySelector("#rev").click()');
    await b.waitFor('GD.ctx && GD.ctx.cur');
    const left0 = await b.eval('document.querySelector("#count").textContent');
    let rq = 0, lefts = [left0];
    while (!(await isEnd(b)) && rq < 30) {
      await b.waitFor('GD.ctx.cur');
      const cur = await b.eval('({ref: GD.ctx.cur.ref, mi: GD.ctx.cur.mi, mode: GD.ctx.cur.mode, n: GD.ctx.cur.n})');
      if (cur.mode === 'find') await tapItem(b, cur.mi, mobile);
      else {
        await b.eval('document.querySelector("#inp").focus()');
        await b.type(cur.n.en || cur.n.l);
      }
      await waitQuestionChange(b, cur.ref);
      lefts.push(await b.eval('document.querySelector("#count").textContent'));
      rq++;
    }
    ok(await isEnd(b), `review finished (${rq} questions); counter: ${lefts.join(' → ')}`);
    ok(/^0 left/.test(lefts[lefts.length - 1].trim()) && parseInt(left0) > 0, 'review counter goes down to 0');
    const after = await b.eval('(() => { const t = GDCore.dayNum(); let n = 0; for (const k in GD.S.cards) for (const id in GD.S.cards[k]) if (GD.S.cards[k][id].d <= t) n++; return n; })()');
    ok(after === 0, 'nothing left to review after the session');
    // ---- multiple choice: a wrong pick shows where that place is
    await b.eval('GD.go(GD.Quiz, [{ kind: "practice", cc: "de", tab: "u", mode: "choice" }])');
    await b.waitFor('!!document.querySelector("#answer .choice")');
    await b.eval('(() => { const i = GD.ctx.cur.ref.split("|")[2]; [...document.querySelectorAll("#answer .choice")].find((x) => x.dataset.i !== i).click(); })()');
    ok(await b.eval('!!document.querySelector(".labels text.wrong")'), 'a wrong multiple-choice pick is shown on the map: ' + (await b.eval('document.querySelector("#feedback").textContent')));
    // ---- after a data update: a card whose place no longer exists is removed, it is never "due" for ever
    await b.eval('history.back()');
    await b.eval('(() => { const t = GDCore.dayNum(); GD.S.cards["de/u"].atlantis = { i: 1, d: t - 1, s: 0, l: 0 }; GD.save(); })()');
    await b.goto(URL + '?lang=en');
    await b.waitFor('!GD.S.cards["de/u"].atlantis');
    await b.waitFor('!/to review today/.test(document.querySelector(".review-card p").textContent) || /Nothing/.test(document.querySelector(".review-card p").textContent)');
    ok(/Nothing to review today/.test(await b.eval('document.querySelector(".review-card p").textContent')), 'a card of a place that no longer exists is removed: ' + (await b.eval('document.querySelector(".review-card p").textContent')));
    // ---- import: a broken file is refused, a good one asks before replacing
    await b.eval('document.querySelector("#menu").click()');
    await b.waitFor('!!document.querySelector("#imp")');
    const importFile = (o) => b.eval(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(o))}], "p.json", { type: "application/json" })); const i = document.querySelector("#imp"); i.files = dt.files; i.dispatchEvent(new Event("change")); })()`);
    await b.eval('window.asked = 0; window.confirm = () => (++window.asked, true)');
    await importFile({ app: 'geodrill', cards: null });
    await b.waitFor('/not a Geodrill/.test((document.querySelector("#toast") || {}).textContent || "")');
    ok(await b.eval('GD.S.cards && Object.keys(GD.S.cards["de/u"]).length > 0'), 'an import with cards: null is refused, progress kept');
    await importFile({ app: 'geodrill', v: 1, cards: { 'fr/g': { bretagne: { i: 1, d: 1, s: 0, l: 0 } } } });
    await b.waitFor('window.asked === 1 && !!GD.S.cards["fr/g"]');
    ok(!GD_cardsHas(await b.eval('JSON.stringify(GD.S.cards)'), 'de/u'), 'a good import asks first, then replaces the progress');
    await b.goto(URL + '?lang=en');
    ok(await b.eval('!!document.querySelector(".country")'), 'the app still starts after the imports');
    ok(b.errors.length === 0, 'no JavaScript error' + (b.errors.length ? ': ' + b.errors.join(' | ') : ''));
  } catch (e) {
    failures++;
    console.log('  FAIL', e.message);
    try {
      await b.screenshot(`/tmp/geodrill-fail-${tag}.png`);
      console.log('  (screenshot in /tmp/geodrill-fail-' + tag + '.png)');
    } catch (x) { /* */ }
  } finally {
    await b.close();
  }
}

await run([412, 880, true]);
await run([1440, 900, false]);
console.log(failures ? `\n${failures} failure(s)` : '\nall end-to-end checks passed');
process.exit(failures ? 1 : 0);
