/* Geodrill core: pure logic (names, answers, spaced review, session queues, learn packs).
   No DOM here, so it can be tested in Node: `require('./js/core.js')`. */
(function (root) {
  'use strict';
  const DAY = 86400000;

  // ---------- names ----------
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[øǿ]/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ß/g, 'ss').replace(/[łƚ]/g, 'l')
      .replace(/[đð]/g, 'd').replace(/ı/g, 'i').replace(/þ/g, 'th')
      .replace(/\b(saint|sankt|san)\b/g, 'st').replace(/\bsainte\b/g, 'ste').replace(/\bmount\b/g, 'mt')
      .replace(/[^a-z0-9Ѐ-ӿ]/g, '');
  }
  // All accepted spellings of a place, normalized. Parenthesised parts are optional.
  function forms(n) {
    const out = new Set();
    const add = (s) => {
      if (!s) return;
      out.add(norm(s));
      const noPar = s.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
      if (noPar && noPar !== s) out.add(norm(noPar));
      const inPar = s.match(/\(([^)]*)\)/);
      if (inPar && inPar[1].length > 2) out.add(norm(inPar[1]));
    };
    [n.l, n.en, n.fr].concat(n.a || []).forEach(add);
    out.delete('');
    return out;
  }
  // Display name in the wanted language ('en' | 'fr' | 'l' local).
  function label(n, lang) {
    if (lang === 'l') return n.l;
    if (lang === 'fr') return n.fr || n.en || n.l;
    return n.en || n.l;
  }
  function matches(input, n) {
    const k = norm(input);
    return !!k && forms(n).has(k);
  }
  // Edit distance (a swap of two letters counts as one), stopped early once above max.
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let pp = null;
    let p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (pp && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1);
        low = Math.min(low, c[j]);
      }
      if (low > max) return max + 1;
      pp = p;
      p = c;
    }
    return p[b.length];
  }
  // A typed answer with a small spelling mistake: 1 letter off from 5 letters, 2 from 10.
  function nearly(input, n) {
    const k = norm(input);
    if (k.length < 5) return false;
    const max = k.length >= 10 ? 2 : 1;
    for (const f of forms(n)) if (f.length >= 5 && dist(k, f, max) <= max) return true;
    return false;
  }
  // Is the input also the start of a longer name in the list? ("Mato Grosso" while typing "Mato Grosso do Sul")
  function startsOther(input, names) {
    const k = norm(input);
    if (!k) return false;
    for (const n of names) for (const f of forms(n)) if (f.length > k.length && f.startsWith(k)) return true;
    return false;
  }

  // ---------- days ----------
  function dayNum(t) {
    const d = new Date(t === undefined ? Date.now() : t);
    return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY);
  }

  // ---------- spaced review ----------
  // A card: {i: interval in days, d: due day, s: successes in a row, l: lapses}
  function newCard(today, known) {
    return known ? { i: 3, d: today + 3, s: 1, l: 0 } : { i: 1, d: today + 1, s: 0, l: 0 };
  }
  function isDue(c, today) {
    return !!c && c.d <= today;
  }
  // Answer of a review. Late reviews that succeed count the real delay.
  function review(c, ok, today) {
    if (!ok) {
      c.i = 1;
      c.d = today + 1;
      c.s = 0;
      c.l = (c.l || 0) + 1;
      return c;
    }
    const waited = Math.max(c.i, c.i + (today - c.d));
    let n = c.i < 3 ? 3 : c.i < 7 ? 7 : Math.round(c.i * 2.2);
    if (waited > c.i) n = Math.max(n, Math.round(waited * 1.6));
    n = Math.min(365, n);
    c.i = n;
    c.d = today + n;
    c.s = (c.s || 0) + 1;
    return c;
  }
  // State used for colours: 'new' | 'learning' | 'known' | 'due'
  function cardState(c, today) {
    if (!c) return 'new';
    if (c.d <= today) return 'due';
    return c.i >= 7 ? 'known' : 'learning';
  }

  // ---------- session queue ----------
  // Questions are asked in order; a missed item comes back after 1, 2, 4 then 8 other questions,
  // and is done once it is answered right at the 8-question gap. Never the same item twice in a row.
  const GAPS = [1, 2, 4, 8];
  function Queue(ids, opts) {
    opts = opts || {};
    this.todo = ids.slice();
    this.later = []; // {id, at, step}
    this.asked = 0;
    this.last = opts.last === undefined ? null : opts.last;
    this.total = ids.length;
    this.done = new Set();
    this.firstTry = new Set();
    this.missed = new Set();
    this.tries = {};
    this.need = opts.need || null; // per-id needed right answers in a row (learn)
    this.streak = {};
    this.gaps = opts.gaps || GAPS;
  }
  Queue.prototype.next = function () {
    const pick = this._pick();
    // never the same question twice in a row: if only the last one is left, ask again one that is done
    if (pick !== null && pick === this.last && this.done.size) {
      const others = [...this.done].filter((id) => id !== this.last);
      if (others.length) {
        // put the item back where it was, and ask a filler first
        this.later.unshift({ id: pick, at: 0, step: 0 });
        const f = others[Math.floor(Math.random() * others.length)];
        this.filler = f;
        this.cur = f;
        return f;
      }
    }
    this.filler = null;
    this.cur = pick;
    return pick;
  };
  Queue.prototype._pick = function () {
    // a due reminder first, unless it would repeat the last question
    this.later.sort((a, b) => a.at - b.at);
    let pick = null;
    const dueIdx = this.later.findIndex((r) => r.at <= this.asked && r.id !== this.last);
    if (dueIdx >= 0) pick = this.later.splice(dueIdx, 1)[0].id;
    if (pick === null) {
      const i = this.todo.findIndex((id) => id !== this.last);
      if (i >= 0) pick = this.todo.splice(i, 1)[0];
    }
    if (pick === null && this.later.length) {
      // only reminders left: the earliest that is not the last one; if none, the item has to repeat
      let i = this.later.findIndex((r) => r.id !== this.last);
      if (i < 0) i = 0;
      pick = this.later.splice(i, 1)[0].id;
    }
    if (pick === null && this.todo.length) pick = this.todo.shift();
    return pick;
  };
  // ok: answered right without help; returns true when the item is finished
  Queue.prototype.answer = function (id, ok) {
    this.asked++;
    this.last = id;
    if (this.filler === id && this.done.has(id)) {
      // a filler question between two repeats: it changes nothing
      this.filler = null;
      return true;
    }
    const r = (this._steps = this._steps || {});
    if (!(id in this.tries)) {
      this.tries[id] = 0;
      if (ok) this.firstTry.add(id);
    }
    this.tries[id]++;
    if (!ok) {
      this.missed.add(id);
      this.streak[id] = 0;
      r[id] = 0;
      this.later.push({ id, at: this.asked + this.gaps[0], step: 0 });
      return false;
    }
    this.streak[id] = (this.streak[id] || 0) + 1;
    if (!this.missed.has(id)) {
      const need = (this.need && this.need[id]) || 1;
      if (this.streak[id] >= need) return this._finish(id);
      this.later.push({ id, at: this.asked + this.gaps[0], step: 0 });
      return false;
    }
    // missed before: walk the gaps
    const step = (r[id] || 0) + 1;
    r[id] = step;
    const needSteps = this.need ? Math.min(this.gaps.length, 3) : this.gaps.length;
    if (step >= needSteps) return this._finish(id);
    this.later.push({ id, at: this.asked + this.gaps[step], step });
    return false;
  };
  Queue.prototype._finish = function (id) {
    this.done.add(id);
    return true;
  };
  Queue.prototype.left = function () {
    return this.total - this.done.size;
  };
  Queue.prototype.finished = function () {
    return this.todo.length === 0 && this.later.length === 0;
  };

  // ---------- learn: geographic order and packs ----------
  // items: [{id, x, y, g}] ; returns ids in a chain: groups in a chain, then items within each group.
  function chainOrder(items) {
    const chain = (pts) => {
      if (!pts.length) return [];
      const left = pts.slice();
      left.sort((a, b) => a.y - b.y || a.x - b.x);
      // start at the north-west-most
      let cur = left.reduce((a, b) => (b.x + b.y < a.x + a.y ? b : a));
      const out = [cur];
      left.splice(left.indexOf(cur), 1);
      while (left.length) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < left.length; i++) {
          const d = Math.hypot(left[i].x - cur.x, left[i].y - cur.y);
          if (d < bd) (bd = d), (bi = i);
        }
        cur = left.splice(bi, 1)[0];
        out.push(cur);
      }
      return out;
    };
    const hasG = items.some((it) => it.g !== undefined && it.g !== null);
    if (!hasG) return chain(items).map((it) => it.id);
    const groups = {};
    for (const it of items) (groups[it.g] = groups[it.g] || []).push(it);
    const gpts = Object.keys(groups).map((g) => {
      const l = groups[g];
      return { id: g, x: l.reduce((s, i) => s + i.x, 0) / l.length, y: l.reduce((s, i) => s + i.y, 0) / l.length };
    });
    return chain(gpts).flatMap((g) => chain(groups[g.id]).map((it) => it.id));
  }
  // Next pack size from the last pack's result.
  function nextPackSize(size, misses) {
    if (misses === 0) return Math.min(6, size + 1);
    if (misses >= 3) return Math.max(2, size - 1);
    return size;
  }

  function shuffle(a, rnd) {
    rnd = rnd || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- review plan ----------
  // due: [{key: 'fr/g', id}] -> runs of 3..6 from the same key, runs shuffled together.
  function reviewPlan(due, rnd) {
    rnd = rnd || Math.random;
    const by = {};
    for (const d of due) (by[d.key] = by[d.key] || []).push(d);
    const runs = [];
    for (const k in by) {
      const l = shuffle(by[k].slice(), rnd);
      while (l.length) {
        let n = 3 + Math.floor(rnd() * 4);
        if (l.length - n > 0 && l.length - n < 3) n = l.length; // no tiny tail
        runs.push(l.splice(0, n));
      }
    }
    shuffle(runs, rnd);
    return runs.flat();
  }

  // ---------- progress file ----------
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const num = (x) => typeof x === 'number' && isFinite(x);
  // Only what the app itself writes is accepted, so an odd file can never break it.
  function validCards(cards) {
    if (!isObj(cards)) return false;
    for (const k in cards) {
      if (!/^[a-z]{2}\/[a-z]$/.test(k) || !isObj(cards[k])) return false;
      for (const id in cards[k]) {
        const c = cards[k][id];
        if (!isObj(c) || !num(c.i) || !num(c.d) || c.i < 0 || c.i > 400) return false;
        if (c.s !== undefined && !num(c.s)) return false;
        if (c.l !== undefined && !num(c.l)) return false;
      }
    }
    return true;
  }
  function validProgress(o) {
    if (!isObj(o) || o.app !== 'geodrill' || !validCards(o.cards)) return false;
    if (o.pack !== undefined) {
      if (!isObj(o.pack)) return false;
      for (const k in o.pack) if (!isObj(o.pack[k]) || !num(o.pack[k].size) || o.pack[k].size < 2 || o.pack[k].size > 6 || !num(o.pack[k].n)) return false;
    }
    if (o.tier !== undefined) {
      if (!isObj(o.tier)) return false;
      for (const k in o.tier) if (![1, 2, 3].includes(o.tier[k])) return false;
    }
    return true;
  }
  const validateProgress = validProgress;
  const countCards = (cards) => Object.keys(cards || {}).reduce((t, k) => t + Object.keys(cards[k]).length, 0);

  const api = { norm, forms, label, matches, nearly, startsOther, dist, validCards, countCards, dayNum, newCard, isDue, review, cardState, Queue, GAPS, chainOrder, nextPackSize, shuffle, reviewPlan, validateProgress, DAY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GDCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
