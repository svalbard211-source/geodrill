/* Geodrill map: SVG drawing, zoom and pan (mouse, wheel, touch), tolerant hit testing. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };

  function MapView(host) {
    const wrap = document.createElement('div');
    wrap.className = 'map';
    host.appendChild(wrap);
    host = wrap;
    this.host = host;
    this.svg = el('svg', { class: 'map-svg', role: 'img' }, host);
    const defs = el('defs', {}, this.svg);
    const pat = (this.pat = el('pattern', { id: 'hatch', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs));
    this.patR = el('rect', { width: 8, height: 8, class: 'hatch-bg' }, pat);
    this.patL = el('line', { x1: 0, y1: 0, x2: 0, y2: 8, class: 'hatch-line' }, pat);
    this.gIns = el('g', { class: 'ins' }, this.svg);
    this.gBase = el('g', { class: 'base' }, this.svg);
    this.gItems = el('g', { class: 'items' }, this.svg);
    this.gBorders = el('g', { class: 'borders' }, this.svg);
    this.gDots = el('g', { class: 'dots' }, this.svg);
    this.gMarks = el('g', { class: 'marks' }, this.svg);
    this.gLabels = el('g', { class: 'labels' }, this.svg);
    this.onTap = null;
    this.onView = null;
    this.smartZoom = true;
    this._ptr = new Map();
    this._bind();
    // zoom buttons
    const z = document.createElement('div');
    z.className = 'zoom-btns';
    z.innerHTML = '<button type="button" class="zb" data-z="in" aria-label="+">+</button><button type="button" class="zb" data-z="out" aria-label="−">−</button><button type="button" class="zb" data-z="fit" aria-label="fit">⤢</button>';
    z.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const r = this.svg.getBoundingClientRect();
      if (b.dataset.z === 'fit') this.fit(true, true);
      else this.zoomAt(r.left + r.width / 2, r.top + r.height / 2, b.dataset.z === 'in' ? 1.6 : 1 / 1.6, true);
    });
    host.appendChild(z);
    this.zoomBtns = z;
    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(host);
  }

  MapView.prototype.load = function (country, spec) {
    // spec: {level: index} or {cities: [indices], base: levelIndex}
    this.c = country;
    this.spec = spec;
    for (const g of [this.gIns, this.gBase, this.gItems, this.gBorders, this.gDots, this.gMarks, this.gLabels]) g.textContent = '';
    this.svg.setAttribute('aria-label', spec.title || '');
    for (const r of country.ins) el('rect', { x: r[0], y: r[1], width: r[2], height: r[3], rx: 40, class: 'ins-frame' }, this.gIns);
    this.paths = [];
    this.dots = [];
    const lv = country.levels;
    if (spec.cities) {
      const base = lv[0];
      for (const it of base.items) el('path', { d: it.d, class: 'shape c' + it.c, 'fill-rule': 'evenodd' }, this.gBase);
      this.items = spec.cities.map((ci) => country.cities[ci]);
      this.items.forEach((c, i) => {
        const g = el('g', { class: 'dot', 'data-i': i }, this.gDots);
        el('circle', { cx: c.x, cy: c.y, r: 50, class: 'dot-hit' }, g);
        el('circle', { cx: c.x, cy: c.y, r: 40, class: 'dot-v' }, g);
        this.dots.push(g);
      });
    } else {
      const L = lv[spec.level];
      this.items = L.items;
      L.items.forEach((it, i) => {
        const p = el('path', { d: it.d, class: 'it c' + it.c, 'data-i': i, 'fill-rule': 'evenodd' }, this.gItems);
        this.paths.push(p);
      });
      // borders of the coarser level on top of a fine level
      if (L.k === 'u' && lv.length > 1 && lv[0].k === 'g') {
        for (const it of lv[0].items) el('path', { d: it.d, class: 'border', 'fill-rule': 'evenodd' }, this.gBorders);
      }
    }
    this.full = { x: 0, y: 0, w: country.w, h: country.h };
    const r = this.host.getBoundingClientRect();
    if (r.width && r.height) this.box = { w: r.width, h: r.height };
    this.fit(false);
  };

  MapView.prototype._resize = function () {
    const r = this.host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const was = this.box;
    this.box = { w: r.width, h: r.height };
    if (!this.vb) return;
    if (!was || this._isFit) this.fit(false);
    else this._apply();
  };
  // viewBox with the aspect of the screen box
  MapView.prototype._fitBox = function (b, pad) {
    const box = this.box || { w: 400, h: 400 };
    pad = pad === undefined ? 0.03 : pad;
    const w = b.w * (1 + 2 * pad), h = b.h * (1 + 2 * pad);
    const ar = box.w / box.h;
    let vw = w, vh = h;
    if (w / h > ar) vh = w / ar;
    else vw = h * ar;
    return { x: b.x + b.w / 2 - vw / 2, y: b.y + b.h / 2 - vh / 2, w: vw, h: vh };
  };
  // Start view: the whole country; on a tall screen, a very wide country (Russia, Indonesia, Chile on its side)
  // is cropped a little at the sides so it is not a thin strip. The ⤢ button always shows everything.
  MapView.prototype.fit = function (anim, whole) {
    this._isFit = true;
    this._auto = false;
    let to = this._fitBox(this.full);
    this.minW = to.w;
    const box = this.box;
    if (!whole && box && box.h > box.w && this.items && this.items.length) {
      const frac = (this.full.h * (box.w / to.w)) / box.h; // share of the screen height the map uses
      if (frac < 0.5 && this.full.w > 1.6 * this.full.h) {
        const z = Math.min(0.55 / frac, 1.8);
        let cx = 0;
        for (const it of this.items) cx += Array.isArray(it.p) ? it.p[0] : it.x;
        cx /= this.items.length;
        const w = to.w / z, h = to.h / z;
        cx = Math.min(Math.max(cx, this.full.x + w / 2), this.full.x + this.full.w - w / 2);
        to = { x: cx - w / 2, y: this.full.y + this.full.h / 2 - h / 2, w, h };
      }
    }
    anim ? this._animate(to) : this._set(to);
  };
  MapView.prototype._clamp = function (v) {
    const maxW = this.minW || v.w, minW = (this.minW || v.w) / 40;
    if (v.w > maxW) {
      const k = maxW / v.w;
      v = { x: v.x + (v.w - maxW) / 2, y: v.y + (v.h - v.h * k) / 2, w: maxW, h: v.h * k };
    }
    if (v.w < minW) {
      const k = minW / v.w;
      v = { x: v.x - (minW - v.w) / 2, y: v.y - (v.h * k - v.h) / 2, w: minW, h: v.h * k };
    }
    // keep some of the map on screen
    const f = this.full;
    const mx = v.w * 0.5, my = v.h * 0.5;
    v.x = Math.min(Math.max(v.x, f.x - mx), f.x + f.w - v.w + mx);
    v.y = Math.min(Math.max(v.y, f.y - my), f.y + f.h - v.h + my);
    return v;
  };
  MapView.prototype._set = function (v) {
    if (!(v.w > 0 && v.h > 0) || !isFinite(v.x + v.y + v.w + v.h)) return; // a view computed while the layout was changing
    this.vb = this._clamp(v);
    this._apply();
  };
  MapView.prototype._apply = function () {
    const v = this.vb;
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    const s = this.scale();
    // sizes that stay constant on screen
    const r = 6.5 / s;
    for (const g of this.dots) {
      g.children[0].setAttribute('r', (16 / s).toFixed(1));
      g.children[1].setAttribute('r', r.toFixed(1));
    }
    // hatch of missed places: about 7 px on screen whatever the zoom
    const hs = (7 / s).toFixed(2);
    for (const [e, a] of [[this.pat, ['width', 'height']], [this.patR, ['width', 'height']], [this.patL, ['y2']]]) for (const k of a) e.setAttribute(k, hs);
    this.patL.style.strokeWidth = (3.5 / s).toFixed(2) + 'px';
    this.gLabels.style.fontSize = (13 / s).toFixed(1) + 'px';
    this.gLabels.style.strokeWidth = (3 / s).toFixed(1) + 'px';
    for (const h of this.gMarks.querySelectorAll('[data-pr]')) h.setAttribute('r', (+h.dataset.pr / s).toFixed(1));
    if (this.onView) this.onView();
  };
  MapView.prototype.scale = function () {
    return this.box && this.vb ? this.box.w / this.vb.w : 1;
  };
  MapView.prototype.toScreen = function (x, y) {
    const r = this.svg.getBoundingClientRect(), s = this.scale();
    return [r.left + (x - this.vb.x) * s, r.top + (y - this.vb.y) * s];
  };
  MapView.prototype.toMap = function (cx, cy) {
    const r = this.svg.getBoundingClientRect(), s = this.scale();
    return [this.vb.x + (cx - r.left) / s, this.vb.y + (cy - r.top) / s];
  };
  MapView.prototype.zoomAt = function (cx, cy, f, anim) {
    this._isFit = false;
    this._auto = false;
    const [mx, my] = this.toMap(cx, cy);
    const v = this.vb;
    const to = { x: mx - (mx - v.x) / f, y: my - (my - v.y) / f, w: v.w / f, h: v.h / f };
    anim ? this._animate(to) : this._set(to);
  };
  MapView.prototype._animate = function (to) {
    if (!(to.w > 0 && to.h > 0) || !isFinite(to.x + to.y + to.w + to.h)) return;
    to = this._clamp(to);
    const from = this.vb;
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return this._set(to);
    const t0 = performance.now(), D = 260;
    cancelAnimationFrame(this._raf);
    this.animating = true;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
      this.vb = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e };
      this._apply();
      if (k < 1) this._raf = requestAnimationFrame(step);
      else this.animating = false;
    };
    this._raf = requestAnimationFrame(step);
  };
  // bbox of an item in map units
  MapView.prototype.itemBox = function (i) {
    const it = this.items[i];
    if (it.b) return { x: it.b[0], y: it.b[1], w: it.b[2] - it.b[0], h: it.b[3] - it.b[1] };
    // a city: a small neighbourhood around it, so zooming on it keeps some context
    const r = (this.minW || this.full.w) * 0.02;
    return { x: it.x - r, y: it.y - r, w: 2 * r, h: 2 * r };
  };
  // Zoom on an item only when it is too small on screen (minPx), keeping context around it.
  MapView.prototype.showItem = function (i, minPx) {
    const b = this.itemBox(i);
    const s = this.scale();
    const sizePx = Math.max(b.w, b.h) * s;
    const [sx, sy] = this.toScreen(b.x + b.w / 2, b.y + b.h / 2);
    const r = this.svg.getBoundingClientRect();
    const inside = sx > r.left + 20 && sx < r.right - 20 && sy > r.top + 20 && sy < r.bottom - 20;
    if (sizePx >= minPx && inside) return false;
    this._isFit = false;
    this._auto = true;
    if (sizePx >= minPx) {
      // big enough but off screen: pan to it
      const v = this.vb;
      this._animate({ x: b.x + b.w / 2 - v.w / 2, y: b.y + b.h / 2 - v.h / 2, w: v.w, h: v.h });
      return true;
    }
    const want = Math.max(b.w, b.h) * (Math.min(r.width, r.height) / (minPx * 1.2));
    const side = Math.min(this.minW, Math.max(want, Math.max(b.w, b.h) * 3));
    const to = this._fitBox({ x: b.x + b.w / 2 - side / 2, y: b.y + b.h / 2 - side / 2, w: side, h: side }, 0);
    this._animate(to);
    return true;
  };

  // ---------- states and marks ----------
  MapView.prototype.setState = function (i, st) {
    const e = this.spec.cities ? this.dots[i] : this.paths[i];
    if (!e) return;
    e.classList.remove('s-ok', 's-late', 's-miss', 's-target', 's-dim', 's-hint', 's-new', 's-learning', 's-known', 's-due', 's-pack', 's-sel');
    if (st) for (const x of st.split(' ')) e.classList.add('s-' + x);
  };
  MapView.prototype.clearStates = function () {
    for (let i = 0; i < this.items.length; i++) this.setState(i, null);
  };
  MapView.prototype.clearMarks = function () {
    this.gMarks.textContent = '';
    this.gLabels.textContent = '';
  };
  // ring around a small target so it can be seen
  MapView.prototype.halo = function (i, cls) {
    const b = this.itemBox(i);
    const s = this.scale();
    const px = Math.max(b.w, b.h) * s;
    if (!this.spec.cities && px > 26) return;
    const pr = this.spec.cities ? 15 : Math.max(14, px / 2 + 9);
    el('circle', { cx: b.x + b.w / 2, cy: b.y + b.h / 2, r: pr / s, 'data-pr': pr, class: 'halo ' + (cls || '') }, this.gMarks);
  };
  MapView.prototype.label = function (i, text, cls) {
    const it = this.items[i];
    const [x, y] = Array.isArray(it.p) ? it.p : [it.x, it.y];
    const t = el('text', { x, y, class: 'lbl ' + (cls || ''), 'text-anchor': 'middle', dy: this.spec.cities ? '-0.75em' : '0.35em' }, this.gLabels);
    t.textContent = text;
    return t;
  };

  // ---------- input ----------
  MapView.prototype._bind = function () {
    const svg = this.svg;
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(e.clientX, e.clientY, Math.pow(1.0018, -e.deltaY * (e.deltaMode ? 30 : 1)));
    }, { passive: false });
    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId);
      this._ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: Date.now() });
      if (this._ptr.size === 1) this._moved = false;
      if (this._ptr.size === 2) this._pinch = this._pinchState();
    });
    svg.addEventListener('pointermove', (e) => {
      const p = this._ptr.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (Math.hypot(p.x - p.x0, p.y - p.y0) > 8) this._moved = true;
      if (this._ptr.size === 1 && this._moved) {
        const s = this.scale();
        this._isFit = false;
        this._set({ x: this.vb.x - dx / s, y: this.vb.y - dy / s, w: this.vb.w, h: this.vb.h });
      } else if (this._ptr.size === 2 && this._pinch) {
        const now = this._pinchState();
        const f = now.d / this._pinch.d;
        if (isFinite(f) && f > 0) {
          this.zoomAt(now.x, now.y, f);
          const s = this.scale();
          this._set({ x: this.vb.x - (now.x - this._pinch.x) / s, y: this.vb.y - (now.y - this._pinch.y) / s, w: this.vb.w, h: this.vb.h });
        }
        this._pinch = now;
        this._moved = true;
      }
    });
    const up = (e) => {
      const p = this._ptr.get(e.pointerId);
      if (!p) return;
      this._ptr.delete(e.pointerId);
      if (this._ptr.size < 2) this._pinch = null;
      if (e.type === 'pointerup' && !this._moved && this._ptr.size === 0 && e.button <= 0) this._tap(e.clientX, e.clientY);
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  MapView.prototype._pinchState = function () {
    const [a, b] = [...this._ptr.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  MapView.prototype._tap = function (cx, cy) {
    const hit = this.hitTest(cx, cy);
    if (hit.type === 'zoom') this.zoomAt(cx, cy, 2.6, true);
    if (this.onTap) this.onTap(hit);
  };
  const itemAt = (x, y, root) => {
    for (const e of document.elementsFromPoint(x, y)) {
      const g = e.closest && e.closest('[data-i]');
      if (g && root.contains(g)) return +g.dataset.i;
    }
    return -1;
  };
  // Hit test: what did a tap at screen (cx, cy) mean?
  //   {type:'item', i} a place; {type:'zoom', ids} several small places under the finger; {type:'none'}
  MapView.prototype.hitTest = function (cx, cy) {
    const s = this.scale();
    const R = 22; // finger radius, px
    const canZoom = this.smartZoom && this.vb.w > this.minW / 39;
    if (this.spec.cities) {
      const near = [];
      this.items.forEach((c, i) => {
        if (this.dots[i].classList.contains('s-off')) return;
        const [sx, sy] = this.toScreen(c.x, c.y);
        const d = Math.hypot(sx - cx, sy - cy);
        if (d <= R * 1.6) near.push({ i, d });
      });
      near.sort((a, b) => a.d - b.d);
      if (!near.length) return { type: 'none' };
      if (canZoom && near.length > 1 && near[1].d < R && near[1].d - near[0].d < 10) return { type: 'zoom', ids: near.map((n) => n.i) };
      return { type: 'item', i: near[0].i };
    }
    const direct = itemAt(cx, cy, this.gItems);
    // sample rings around the tap
    const found = new Map(); // i -> smallest radius
    for (const r of [7, 14, 22]) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const i = itemAt(cx + r * Math.cos(a), cy + r * Math.sin(a), this.gItems);
        if (i >= 0 && !found.has(i)) found.set(i, r);
      }
    }
    const px = (i) => {
      const b = this.itemBox(i);
      return Math.max(b.w, b.h) * s;
    };
    if (direct >= 0) {
      if (canZoom && px(direct) < 18) {
        const smallNear = [...found.entries()].filter(([i, r]) => i !== direct && r <= 14 && px(i) < 40);
        if (smallNear.length) return { type: 'zoom', ids: [direct, ...smallNear.map((x) => x[0])] };
      }
      return { type: 'item', i: direct };
    }
    if (!found.size) return { type: 'none' };
    const minR = Math.min(...found.values());
    const closest = [...found.entries()].filter(([, r]) => r === minR).map(([i]) => i);
    if (closest.length === 1) return { type: 'item', i: closest[0], near: true };
    if (canZoom) return { type: 'zoom', ids: closest };
    return { type: 'item', i: closest[0], near: true };
  };

  window.GDMap = MapView;
})();
