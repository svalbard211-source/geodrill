// Helpers that play the app like a user (used by e2e.mjs and screenshots.mjs).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = () => {};
export const setReporter = (f) => (ok = f);

// Screen point inside map item mi that really hits it (first point of a grid inside its box)
const POINT = (mi) => `(() => {
  const m = GD.ctx.map, i = ${mi};
  const r = m.svg.getBoundingClientRect();
  const zb = m.zoomBtns.getBoundingClientRect();
  if (m.spec.cities) { const c = m.items[i]; const [x, y] = m.toScreen(c.x, c.y); return (x > r.left + 2 && y > r.top + 2 && x < r.right - 2 && y < r.bottom - 2 && !(x > zb.left - 4 && y > zb.top - 4)) ? {x, y} : null; }
  const b = m.itemBox(i);
  const [x0, y0] = m.toScreen(b.x, b.y), [x1, y1] = m.toScreen(b.x + b.w, b.y + b.h);
  const it = m.items[i]; const [px, py] = m.toScreen(it.p[0], it.p[1]);
  const pts = [[px, py]];
  for (let a = 1; a < 12; a++) for (let c = 1; c < 12; c++) pts.push([x0 + (x1 - x0) * a / 12, y0 + (y1 - y0) * c / 12]);
  for (const [x, y] of pts) {
    if (x < r.left + 2 || y < r.top + 2 || x > r.right - 2 || y > r.bottom - 2) continue;
    if (x > zb.left - 4 && y > zb.top - 4) continue;
    const e = document.elementFromPoint(x, y);
    if (e && e.dataset && e.dataset.i == i && m.gItems.contains(e)) return {x, y};
  }
  return null;
})()`;

export async function tapItem(b, mi, touch) {
  for (let k = 0; k < 8; k++) {
    await sleep(k ? 300 : 0);
    await b.waitFor('!GD.ctx.map.animating', 3000); // let a zoom animation end, as a user would
    let p = await b.eval(POINT(mi));
    if (!p) {
      // too small or off screen: zoom on it like a user would
      await b.eval(`GD.ctx.map.showItem(${mi}, 60)`);
      await sleep(400);
      p = await b.eval(POINT(mi));
      if (!p) {
        await b.eval(`(() => { const m = GD.ctx.map, bb = m.itemBox(${mi}); m._set(m._fitBox({x: bb.x - bb.w, y: bb.y - bb.h, w: bb.w * 3, h: bb.h * 3}, 0)); })()`);
        await sleep(100);
        p = await b.eval(POINT(mi));
      }
    }
    if (!p) throw new Error('cannot find a point for item ' + mi);
    const before = await b.eval('JSON.stringify([GD.ctx.cur && GD.ctx.cur.ref, document.querySelector("#feedback").textContent, document.querySelector("#np") && 1])');
    await b.eval('document.querySelector("#toast") && (document.querySelector("#toast").textContent = "")');
    if (process.env.DBG) console.log("tap", mi, JSON.stringify(p), await b.eval("JSON.stringify(GD.ctx.map.hitTest(" + p.x + "," + p.y + "))"));
    await b.click(p.x, p.y, touch);
    await sleep(80);
    const after = await b.eval('JSON.stringify([GD.ctx.cur && GD.ctx.cur.ref, document.querySelector("#feedback").textContent, document.querySelector("#np") && 1])');
    const zoomed = await b.eval('(document.querySelector("#toast")||{}).textContent || ""');
    if (/zoom/i.test(zoomed)) { await sleep(350); continue; } // smart zoom happened: tap again
    if (after !== before && !/Tap a place|Touchez un lieu/.test(after)) return;
    await sleep(200);
  }
}
export const waitQuestionChange = async (b, ref) => b.waitFor(`!GD.ctx.cur || GD.ctx.cur.ref !== ${JSON.stringify(ref)} || /Result|Résultat/.test(document.querySelector('#prompt').textContent)`, 6000);
export const isEnd = (b) => b.eval(`/Result|Résultat/.test(document.querySelector('#prompt').textContent)`);

export async function playFind(b, touch, max, wrongFirst) {
  let n = 0, wrongDone = !wrongFirst;
  while (!(await isEnd(b)) && n < max) {
    await b.waitFor('GD.ctx.cur && GD.ctx.cur.mode === "find"');
    const cur = await b.eval('({ref: GD.ctx.cur.ref, mi: GD.ctx.cur.mi, n: GD.ctx.map.items.length})');
    if (!wrongDone) {
      const other = (cur.mi + 1) % cur.n;
      await tapItem(b, other, touch);
      wrongDone = true;
      const fb = await b.eval('document.querySelector("#feedback").textContent');
      ok(/No, that is|Non, ça c/.test(fb), 'a wrong tap says which place it was: ' + fb.trim());
    }
    await tapItem(b, cur.mi, touch);
    await waitQuestionChange(b, cur.ref);
    n++;
  }
  return n;
}

