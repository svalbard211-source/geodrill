/* Geodrill app: screens, quiz sessions, storage. Plain browser script, no dependencies. */
(function () {
  'use strict';
  const C = window.GDCore;
  const I18N = window.GDI18N;
  const INDEX = window.GD_INDEX;
  const KEY = 'geodrill.v1';
  const $ = (s, r) => (r || document).querySelector(s);
  const app = document.getElementById('app');

  // ---------- storage ----------
  const DEFAULTS = { v: 1, lang: null, theme: 'auto', names: 'ui', smartZoom: true, dots: true, guided: false, tier: {}, cards: {}, pack: {} };
  let S;
  let storageLost = false;
  {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      S = Object.assign({}, DEFAULTS, JSON.parse(raw || '{}'));
      if (!S || typeof S !== 'object' || Array.isArray(S)) throw new Error('bad');
    } catch (e) {
      S = Object.assign({}, DEFAULTS);
      storageLost = !!raw;
    }
    // progress that the app cannot read is kept aside (geodrill.v1.bak), never silently overwritten
    if (!C.validCards(S.cards)) {
      storageLost = true;
      S.cards = {};
    }
    for (const k of ['tier', 'pack']) if (!S[k] || typeof S[k] !== 'object' || Array.isArray(S[k])) S[k] = {};
    if (storageLost) {
      try {
        localStorage.setItem(KEY + '.bak', raw);
      } catch (e) {
        /* ignore */
      }
    }
  }
  if (!S.lang) S.lang = /^fr\b/i.test(navigator.language || '') ? 'fr' : 'en';
  const urlLang = (location.search.match(/[?&]lang=(en|fr)\b/) || [])[1];
  if (urlLang) S.lang = urlLang;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
    } catch (e) {
      /* private mode: progress lives in memory only */
    }
  };
  let T = I18N[S.lang];
  const today = () => C.dayNum();

  function applyTheme() {
    const dark = S.theme === 'dark' || (S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.lang = S.lang;
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = dark ? '#16191d' : '#f6f4ef';
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // ---------- helpers ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const nameLang = () => (S.names === 'local' ? 'l' : S.lang);
  const qual = (q) => (Array.isArray(q) ? (S.lang === 'fr' ? q[1] : q[0]) : q);
  const show = (n) => C.label(n, nameLang()) + (n.q ? ` (${qual(n.q)})` : '');
  const cname = (c) => (c.name[S.lang] || c.name.en);
  const tl = (t) => (S.lang === 'fr' ? t[1] : t[0]);
  const flag = (cc) => `<img class="flag" src="flags/${cc}.svg" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
  function toast(msg, ms) {
    let t = $('#toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.setAttribute('role', 'status');
      t.setAttribute('aria-live', 'polite');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('on'), ms || 2600);
  }
  const countryOf = (cc) => INDEX.countries.find((c) => c.code === cc);

  // ---------- data loading (script tags: works from file://) ----------
  const loading = {};
  function loadCountry(cc) {
    window.GD_DATA = window.GD_DATA || {};
    if (window.GD_DATA[cc] && window.GD_DATA[cc]._prep) return Promise.resolve(window.GD_DATA[cc]);
    if (!loading[cc])
      loading[cc] = new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = `data/c/${cc}.js`;
        s.onload = () => (window.GD_DATA[cc] ? res(prep(window.GD_DATA[cc])) : rej(new Error('no data')));
        s.onerror = () => {
          delete loading[cc];
          rej(new Error('load failed'));
        };
        document.head.appendChild(s);
      });
    return loading[cc];
  }
  function ids(list) {
    const seen = {};
    return list.map((n) => {
      let k = C.norm(n.l) + (n.q ? '~' + C.norm(n.q) : '');
      if (seen[k]) k += '~' + ++seen[k];
      else seen[k] = 1;
      return k;
    });
  }
  function prep(d) {
    d.levels.forEach((L) => {
      const k = ids(L.items.map((it) => it.n));
      L.items.forEach((it, i) => (it.id = k[i]));
    });
    const k = ids(d.cities.map((c) => c.n));
    d.cities.forEach((c, i) => (c.id = k[i]));
    d._prep = true;
    purgeOrphans(d);
    return d;
  }
  // After a data update a place may be renamed or gone: its cards would stay due for ever. Remove them.
  function purgeOrphans(d) {
    let n = 0;
    const keys = { c: new Set(d.cities.map((c) => c.id)) };
    d.levels.forEach((L) => (keys[L.k] = new Set(L.items.map((it) => it.id))));
    for (const key in S.cards) {
      const [cc, k] = key.split('/');
      if (cc !== d.code) continue;
      for (const id in S.cards[key])
        if (!keys[k] || !keys[k].has(id)) {
          delete S.cards[key][id];
          n++;
        }
      if (!Object.keys(S.cards[key]).length) delete S.cards[key];
    }
    if (n) save();
    return n;
  }
  // Check, in the background, the countries that have places due (they may hold orphans).
  function checkDueCountries() {
    const ccs = [...new Set(allDue().map((x) => x.key.split('/')[0]))];
    return Promise.all(ccs.map((cc) => loadCountry(cc).catch(() => null)));
  }
  // tabs of a country: its levels, then cities
  function tabsOf(d) {
    const t = d.levels.map((L, li) => ({ key: L.k, li, title: tl(L.t), n: L.items.length }));
    if (d.cities.length) t.push({ key: 'c', cities: true, title: T.cities, n: d.cities.length });
    return t;
  }
  const tier = (cc) => S.tier[cc] || 2;
  function poolOf(d, tab) {
    if (!tab.cities) return d.levels[tab.li].items.map((_, i) => i);
    const tr = tier(d.code);
    return d.cities.map((c, i) => (c.t <= tr ? i : -1)).filter((i) => i >= 0);
  }
  const itemsOf = (d, tab) => (tab.cities ? d.cities : d.levels[tab.li].items);
  const cardsOf = (cc, key) => (S.cards[cc + '/' + key] = S.cards[cc + '/' + key] || {});
  function tabStats(d, tab) {
    const cards = S.cards[d.code + '/' + tab.key] || {};
    const items = itemsOf(d, tab);
    const pool = poolOf(d, tab);
    const td = today();
    let k = 0, due = 0;
    for (const i of pool) {
      const c = cards[items[i].id];
      if (c) {
        k++;
        if (c.d <= td) due++;
      }
    }
    return { k, n: pool.length, due };
  }
  function allDue() {
    const td = today(), out = [];
    for (const key in S.cards) {
      if (!countryOf(key.split('/')[0])) continue; // a country no longer in the data
      for (const id in S.cards[key]) if (S.cards[key][id].d <= td) out.push({ key, id, d: S.cards[key][id].d });
    }
    return out;
  }
  // The next day with places to review, and how many: {days, n} or null
  function nextDue() {
    const td = today();
    let best = Infinity, n = 0;
    for (const key in S.cards)
      for (const id in S.cards[key]) {
        const d = S.cards[key][id].d;
        if (d < best) (best = d), (n = 1);
        else if (d === best) n++;
      }
    return best === Infinity ? null : { days: Math.max(1, best - td), n };
  }

  // ---------- navigation (with the phone's back button) ----------
  let screen = null;
  const stack = [];
  function go(fn, args, replace) {
    if (screen && screen.leave) screen.leave();
    if (!replace) stack.push({ fn, args });
    else stack[stack.length - 1] = { fn, args };
    try {
      replace ? history.replaceState({ d: stack.length }, '') : history.pushState({ d: stack.length }, '');
    } catch (e) {
      /* file:// in some browsers */
    }
    render();
  }
  function render() {
    const top = stack[stack.length - 1];
    if (screen && screen.leave) screen.leave();
    screen = null;
    app.textContent = '';
    window.scrollTo(0, 0);
    screen = top.fn.apply(null, top.args || []) || null;
  }
  function back() {
    if (stack.length > 1) {
      stack.pop();
      render();
    }
  }
  window.addEventListener('popstate', () => {
    if (stack.length > 1) back();
  });
  const goBack = () => {
    if (stack.length > 1) history.back();
  };

  // ---------- home ----------
  function Home() {
    const due = allDue().length;
    const started = INDEX.countries.filter((c) => Object.keys(S.cards).some((k) => k.startsWith(c.code + '/') && Object.keys(S.cards[k]).length));
    app.innerHTML = `
      <header class="bar home-bar">
        <div class="brand"><svg viewBox="0 0 32 32" class="logo" aria-hidden="true"><circle cx="16" cy="16" r="14" class="logo-c"/><path d="M8 18l5-7 5 5 3-3 4 5v3H8z" class="logo-m"/><circle cx="16" cy="16" r="3" class="logo-p"/></svg><span>Geodrill</span></div>
        <div class="bar-actions">
          <button type="button" class="chip" id="lang" aria-label="${T.language}">${S.lang === 'fr' ? 'EN' : 'FR'}</button>
          <button type="button" class="icon" id="theme" aria-label="${T.theme}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/></svg></button>
          <button type="button" class="icon" id="menu" aria-label="${T.settings}" aria-haspopup="true">⋯</button>
        </div>
      </header>
      <main class="page">
        <p class="tagline">${T.tagline}</p>
        <section class="card review-card ${due ? 'has-due' : ''}">
          <div><h2>${T.review}</h2><p>${due ? T.reviewDue(due) : started.length ? T.reviewDue(0) + (nextDue() ? ' · ' + T.nextReview(nextDue().n, nextDue().days) : '') : T.reviewNone}</p></div>
          <button type="button" class="btn primary" id="rev" ${due ? '' : 'disabled'}>${T.reviewAll}</button>
        </section>
        <div class="search"><input id="q" type="search" placeholder="${T.search}" aria-label="${T.search}" autocomplete="off"></div>
        <div id="list"></div>
      </main>`;
    $('#lang').onclick = () => {
      S.lang = S.lang === 'fr' ? 'en' : 'fr';
      T = I18N[S.lang];
      save();
      applyTheme();
      render();
    };
    $('#theme').onclick = () => {
      const dark = document.documentElement.dataset.theme === 'dark';
      S.theme = dark ? 'light' : 'dark';
      save();
      applyTheme();
    };
    $('#menu').onclick = () => go(Settings);
    $('#rev').onclick = () => startReview();
    const list = $('#list');
    const q = $('#q');
    const draw = () => {
      const s = C.norm(q.value);
      const match = (c) => !s || [c.name.en, c.name.fr, c.name.l, c.code, ...(c.s || [])].some((x) => C.norm(x).includes(s));
      const row = (c) => {
        const learned = Object.keys(S.cards).filter((k) => k.startsWith(c.code + '/')).reduce((t, k) => t + Object.keys(S.cards[k]).length, 0);
        const low = (t) => (/^(Länder|[A-Z]{2})/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
        const parts = [`${c.n[0]} ${esc(low(tl(c.t[0])))}`];
        if (c.n[1]) parts.push(`${c.n[1]} ${esc(low(tl(c.t[1])))}`);
        if (c.n[2]) parts.push(T.levelCities(c.ct ? c.ct[tier(c.code) - 1] : c.n[2]));
        return `<li><button type="button" class="country" data-cc="${c.code}">${flag(c.code)}<span class="cn">${esc(cname(c))}</span><span class="meta">${parts.join(' · ')}</span>${learned ? `<span class="badge">${learned}</span>` : ''}</button></li>`;
      };
      const sorted = INDEX.countries.filter(match).sort((a, b) => cname(a).localeCompare(cname(b), S.lang));
      let h = '';
      if (!sorted.length) h = `<p class="empty">${T.noMatch}</p>`;
      if (!s && started.length) h += `<h3>${T.myCountries}</h3><ul class="countries">${started.sort((a, b) => cname(a).localeCompare(cname(b), S.lang)).map(row).join('')}</ul>`;
      if (s) h += `<ul class="countries">${sorted.map(row).join('')}</ul>`;
      else {
        const conts = ['Europe', 'Africa', 'Asia', 'North America', 'South America', 'Oceania', 'Seven seas (open ocean)'];
        for (const ct of conts) {
          const l = sorted.filter((c) => c.cont === ct);
          if (l.length) h += `<h3>${T.continents[ct] || ct}</h3><ul class="countries">${l.map(row).join('')}</ul>`;
        }
      }
      list.innerHTML = h;
    };
    q.oninput = draw;
    list.onclick = (e) => {
      const b = e.target.closest('[data-cc]');
      if (b) go(Country, [b.dataset.cc, null]);
    };
    draw();
    if (!S.guided) Guide();
    if (storageLost) {
      storageLost = false;
      toast(T.storageLost, 8000);
    }
  }

  // ---------- first launch guide ----------
  function Guide() {
    const steps = [
      [T.guide1t, T.guide1],
      [T.guide2t, T.guide2],
      [T.guide3t, T.guide3],
    ];
    let k = 0;
    const box = document.createElement('div');
    box.className = 'overlay';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const draw = () => {
      box.innerHTML = `<div class="dialog guide"><div class="dots-step">${steps.map((_, i) => `<span class="${i === k ? 'on' : ''}"></span>`).join('')}</div>
        <h2>${steps[k][0]}</h2><p>${steps[k][1]}</p>
        ${k === 1 ? legendHTML('quiz') : ''}
        <div class="row end"><button type="button" class="btn ghost" data-a="skip">${T.skipGuide}</button><button type="button" class="btn primary" data-a="next">${k < steps.length - 1 ? T.next : T.gotIt}</button></div></div>`;
      box.querySelector('[data-a=next]').focus();
    };
    box.onclick = (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      if (a.dataset.a === 'next' && k < steps.length - 1) {
        k++;
        draw();
        return;
      }
      S.guided = true;
      save();
      box.remove();
    };
    draw();
    document.body.appendChild(box);
  }

  function legendHTML(kind) {
    const L =
      kind === 'quiz'
        ? [['ok', T.lgOk], ['late', T.lgLate], ['miss', T.lgMiss], ['target', T.lgTarget]]
        : [['new', T.lgNew], ['learning', T.lgLearning], ['known', T.lgKnown], ['due', T.lgDue]];
    return `<ul class="legend" aria-label="${T.legend}">${L.map(([k, t]) => `<li><span class="sw sw-${k}"></span>${t}</li>`).join('')}</ul>`;
  }

  // ---------- settings / about ----------
  function Settings() {
    const opt = (name, val, cur, label) => `<label class="opt"><input type="radio" name="${name}" value="${val}" ${cur === val ? 'checked' : ''}> ${label}</label>`;
    app.innerHTML = `
      <header class="bar"><button type="button" class="icon" id="back" aria-label="${T.back}">←</button><h1>${T.settings}</h1></header>
      <main class="page settings">
        <section class="card"><h3>${T.language}</h3>${opt('lang', 'en', S.lang, 'English')}${opt('lang', 'fr', S.lang, 'Français')}</section>
        <section class="card"><h3>${T.placeNames}</h3>${opt('names', 'ui', S.names, T.namesUi)}${opt('names', 'local', S.names, T.namesLocal)}</section>
        <section class="card"><h3>${T.theme}</h3>${opt('theme', 'auto', S.theme, T.themeAuto)}${opt('theme', 'light', S.theme, T.themeLight)}${opt('theme', 'dark', S.theme, T.themeDark)}</section>
        <section class="card">
          <label class="opt"><input type="checkbox" id="sz" ${S.smartZoom ? 'checked' : ''}> ${T.smartZoom}</label>
          <label class="opt"><input type="checkbox" id="dots" ${S.dots ? 'checked' : ''}> ${T.showDots}</label>
        </section>
        <section class="card actions">
          <button type="button" class="btn" id="exp">${T.exportP}</button>
          <label class="btn" for="imp">${T.importP}</label><input type="file" id="imp" accept=".json,application/json" hidden>
          <button type="button" class="btn danger" id="reset">${T.resetAll}</button>
        </section>
        <section class="card actions">
          <button type="button" class="btn" id="help">${T.help}</button>
          <button type="button" class="btn" id="about">${T.about}</button>
        </section>
      </main>`;
    $('#back').onclick = goBack;
    app.querySelectorAll('input[type=radio]').forEach((r) =>
      r.addEventListener('change', () => {
        S[r.name] = r.value;
        if (r.name === 'lang') T = I18N[S.lang];
        save();
        applyTheme();
        if (r.name === 'lang') render();
      })
    );
    $('#sz').onchange = (e) => {
      S.smartZoom = e.target.checked;
      save();
    };
    $('#dots').onchange = (e) => {
      S.dots = e.target.checked;
      save();
    };
    $('#exp').onclick = () => {
      const blob = new Blob([JSON.stringify({ app: 'geodrill', v: 1, date: new Date().toISOString(), cards: S.cards, pack: S.pack, tier: S.tier }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `geodrill-progress-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(T.exported);
    };
    $('#imp').onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const o = JSON.parse(r.result);
          if (!C.validateProgress(o)) throw new Error('bad');
          const now = C.countCards(S.cards);
          if (now && !confirm(T.importQ(now, C.countCards(o.cards), o.date ? String(o.date).slice(0, 10) : '?'))) return;
          S.cards = o.cards;
          S.pack = o.pack || {};
          S.tier = o.tier || {};
          save();
          toast(T.imported);
          checkDueCountries();
        } catch (err) {
          toast(T.importBad);
        }
      };
      r.readAsText(f);
      e.target.value = '';
    };
    $('#reset').onclick = () => {
      if (!confirm(T.resetAllQ)) return;
      S.cards = {};
      S.pack = {};
      save();
      toast('✓');
    };
    $('#help').onclick = () => Guide();
    $('#about').onclick = () => go(About);
  }

  function About() {
    const tpl = document.getElementById(T.aboutText);
    app.innerHTML = `<header class="bar"><button type="button" class="icon" id="back" aria-label="${T.back}">←</button><h1>${T.about}</h1></header>
      <main class="page about">${tpl ? tpl.innerHTML : ''}<p class="small">${T.aboutCount(INDEX.countries.length)}</p></main>`;
    $('#back').onclick = goBack;
  }

  // ---------- country ----------
  function Country(cc, tabKey) {
    const c = countryOf(cc);
    app.innerHTML = `<header class="bar"><button type="button" class="icon" id="back" aria-label="${T.back}">←</button>${flag(cc)}<h1>${esc(cname(c))}</h1></header><main class="page" id="cp"><p class="loading">${T.loading}</p></main>`;
    $('#back').onclick = goBack;
    let alive = true;
    loadCountry(cc).then(
      (d) => {
        if (alive) drawCountry(d, tabKey);
      },
      () => alive && ($('#cp').innerHTML = `<p class="empty">${T.loadFail}</p>`)
    );
    return { leave: () => (alive = false) };
  }
  function drawCountry(d, tabKey) {
    const tabs = tabsOf(d);
    const tab = tabs.find((t) => t.key === tabKey) || tabs[0];
    stack[stack.length - 1].args = [d.code, tab.key]; // come back to the same tab
    const st = tabStats(d, tab);
    const pct = st.n ? Math.round((100 * st.k) / st.n) : 0;
    const allLearned = st.n && st.k === st.n;
    const cp = $('#cp');
    const modes = [
      ['find', T.find, T.findSub, '◎'],
      ['choice', T.choice, T.choiceSub, '☰'],
      ['type', T.type, T.typeSub, '⌨'],
      ['all', T.nameAll, T.nameAllSub, '✎'],
      ['explore', T.explore, T.exploreSub, '⌖'],
      ['placement', T.placement, T.placementSub, '⚑'],
    ];
    const tr = tier(d.code);
    const tierCount = (t) => d.cities.filter((c) => c.t <= t).length;
    cp.innerHTML = `
      <div class="tabs" role="tablist">${tabs.map((t) => `<button type="button" role="tab" aria-selected="${t === tab}" class="tab ${t === tab ? 'on' : ''}" data-tab="${t.key}">${esc(t.title)} <small>${t.cities ? tierCount(tr) : t.n}</small></button>`).join('')}</div>
      ${tab.cities ? `<div class="tiers" role="radiogroup" aria-label="${T.citiesSet}">${[1, 2, 3].map((t) => `<button type="button" role="radio" aria-checked="${t === tr}" class="seg ${t === tr ? 'on' : ''}" data-tier="${t}">${T['tier' + t]} <small>${tierCount(t)}</small></button>`).join('')}</div>` : ''}
      <div class="progress"><div class="pbar"><span style="width:${pct}%"></span></div><span>${T.progress(st.k, st.n, st.due)}</span></div>
      <button type="button" class="btn primary big" id="learn"><strong>${allLearned ? T.finalTest : st.k ? T.continueLearn : T.learn}</strong><span>${allLearned ? T.learnDone : T.learnSub}</span></button>
      <h3>${T.practice}</h3>
      <div class="modes">${modes.map(([m, t, s, ic]) => (m === 'placement' && allLearned ? '' : `<button type="button" class="mode" data-mode="${m}"><span class="ic" aria-hidden="true">${ic}</span><strong>${t}</strong><span>${s}</span></button>`)).join('')}</div>
      ${st.k ? `<p class="center"><button type="button" class="link" id="rtab">${T.resetTab}</button></p>` : ''}`;
    cp.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => drawCountry(d, b.dataset.tab)));
    cp.querySelectorAll('[data-tier]').forEach(
      (b) =>
        (b.onclick = () => {
          S.tier[d.code] = +b.dataset.tier;
          save();
          drawCountry(d, tab.key);
        })
    );
    $('#learn').onclick = () => go(Quiz, [{ kind: allLearned ? 'final' : 'learn', cc: d.code, tab: tab.key, mode: 'find' }]);
    cp.querySelectorAll('[data-mode]').forEach((b) => {
      b.onclick = () => {
        const m = b.dataset.mode;
        if (m === 'placement') go(Quiz, [{ kind: 'placement', cc: d.code, tab: tab.key, mode: 'find' }]);
        else go(Quiz, [{ kind: m === 'explore' ? 'explore' : 'practice', cc: d.code, tab: tab.key, mode: m }]);
      };
    });
    const r = $('#rtab');
    if (r)
      r.onclick = () => {
        if (!confirm(T.resetTabQ)) return;
        delete S.cards[d.code + '/' + tab.key];
        delete S.pack[d.code + '/' + tab.key];
        save();
        drawCountry(d, tab.key);
      };
  }

  // ---------- quiz ----------
  // One screen for every kind of session: practice (find/choice/type/all), explore, learn, placement, final, review.
  let lastAsked = null; // never the same question twice in a row, even across sessions
  function Quiz(opts) {
    app.innerHTML = `
      <div class="quiz">
        <header class="bar qbar">
          <button type="button" class="icon" id="back" aria-label="${T.quit}">←</button>
          <div class="qtitle" id="qtitle"></div>
          <div class="pill" id="count" aria-live="polite"></div>
        </header>
        <div class="prompt" id="prompt" aria-live="polite"></div>
        <div class="mapwrap" id="mapwrap"></div>
        <div class="answer" id="answer"></div>
        <div class="foot"><div id="feedback" class="feedback" role="status" aria-live="polite"></div><div id="legend"></div></div>
      </div>`;
    $('#back').onclick = goBack;
    const map = new window.GDMap($('#mapwrap'));
    map.smartZoom = S.smartZoom;
    const ctx = { opts, map, alive: true, timers: [] };
    window.GD.ctx = ctx; // read by the end-to-end test
    ctx.later = (fn, ms) => ctx.timers.push(setTimeout(() => ctx.alive && fn(), ms));
    map.onTap = (hit) => ctx.onTap && ctx.onTap(hit);
    $('#prompt').innerHTML = `<span class="muted">${T.loading}</span>`;
    const start = opts.kind === 'review' ? startReviewSession : startCountrySession;
    start(ctx).catch((e) => {
      console.error(e);
      $('#prompt').textContent = T.loadFail;
    });
    return {
      leave() {
        ctx.alive = false;
        ctx.timers.forEach(clearTimeout);
        clearTimeout(ctx.wait);
        if (map._ro) map._ro.disconnect();
        document.removeEventListener('keydown', ctx.keys);
      },
    };
  }
  const setPrompt = (h) => ($('#prompt').innerHTML = h);
  const setAnswer = (h) => ($('#answer').innerHTML = h);
  const setFeedback = (h, cls) => {
    const f = $('#feedback');
    if (!f) return;
    f.className = 'feedback ' + (cls || '');
    f.innerHTML = h || '';
  };
  const setCount = (t) => ($('#count').textContent = t);
  const setTitle = (t) => ($('#qtitle').textContent = t);

  // The map shows one country tab: (d, tab, pool)
  function mapTab(ctx, d, tab, pool) {
    ctx.d = d;
    ctx.tab = tab;
    ctx.pool = pool;
    ctx.items = itemsOf(d, tab);
    if (tab.cities) {
      ctx.map.load(d, { cities: pool, title: tab.title });
      ctx.idx = (i) => pool.indexOf(i); // item index -> map index
      ctx.of = (mi) => pool[mi];
      if (!S.dots) ctx.map.svg.classList.add('nodots');
    } else {
      ctx.map.load(d, { level: tab.li, title: tab.title });
      ctx.idx = (i) => i;
      ctx.of = (mi) => mi;
      // places outside the pool are dimmed
    }
    ctx.mapKey = d.code + '/' + tab.key;
  }
  const refOf = (cc, key, i) => `${cc}|${key}|${i}`;
  const parseRef = (r) => {
    const [cc, key, i] = r.split('|');
    return { cc, key, i: +i };
  };

  async function startCountrySession(ctx) {
    const o = ctx.opts;
    const d = await loadCountry(o.cc);
    if (!ctx.alive) return;
    const tab = tabsOf(d).find((t) => t.key === o.tab) || tabsOf(d)[0];
    const pool = poolOf(d, tab);
    mapTab(ctx, d, tab, pool);
    const c = countryOf(o.cc);
    const modeName = { find: T.find, choice: T.choice, type: T.type, all: T.nameAll, explore: T.explore }[o.mode];
    const kindName = { learn: T.learn, placement: T.placement, final: T.finalTest }[o.kind];
    setTitle(`${cname(c)} · ${tab.title} · ${kindName || modeName}`);
    if (pool.length < 2) {
      setPrompt(T.nothingHere);
      return;
    }
    if (o.kind === 'explore') return runExplore(ctx);
    if (o.mode === 'all') return runNameAll(ctx);
    if (o.kind === 'learn') return runLearn(ctx);
    const cards = cardsOf(d.code, tab.key);
    let list = pool.slice();
    if (o.kind === 'placement') list = list.filter((i) => !cards[ctx.items[i].id]);
    if (o.only) list = o.only.slice();
    if (!list.length) {
      setPrompt(T.learnedAll);
      return;
    }
    C.shuffle(list);
    const once = o.kind === 'placement' || o.kind === 'final';
    const q = new C.Queue(list.map((i) => refOf(d.code, tab.key, i)), { last: lastAsked, gaps: once ? [1e9] : undefined });
    runQueue(ctx, q, {
      mode: () => o.mode,
      onAnswer(ref, ok, first) {
        const r = parseRef(ref);
        const id = ctx.items[r.i].id;
        const card = cards[id];
        if (o.kind === 'placement' && first && ok) cards[id] = C.newCard(today(), true);
        else if (first && !ok && card) C.review(card, false, today()); // a learned place missed comes back tomorrow
        save();
        if (once) return true; // one pass only
      },
      onEnd: () => endScreen(ctx, q),
    });
  }

  // ---------- explore ----------
  function runExplore(ctx) {
    const { d, tab, map } = ctx;
    const cards = S.cards[d.code + '/' + tab.key] || {};
    const td = today();
    ctx.pool.forEach((i, mi) => map.setState(mi, C.cardState(cards[ctx.items[i].id], td)));
    $('#legend').innerHTML = legendHTML('srs');
    setPrompt(`<span class="muted">${T.exploreSub}</span>`);
    setCount(String(ctx.pool.length));
    ctx.onTap = (hit) => {
      if (hit.type === 'zoom') return toast(T.zoomed);
      if (hit.type !== 'item') return;
      const it = ctx.items[ctx.of(hit.i)];
      map.gLabels.textContent = '';
      map.gMarks.textContent = '';
      map.label(hit.i, show(it.n), 'sel');
      map.halo(hit.i);
      const n = it.n;
      const alts = [n.l, n.en, n.fr].filter((x, k, a) => x && a.indexOf(x) === k && x !== show(n));
      setPrompt(`<strong>${esc(show(n))}</strong>${alts.length ? ` <span class="muted">(${alts.map(esc).join(' · ')})</span>` : ''}${it.cap ? ` <span class="tag">${T.capital}</span>` : ''}${it.g !== undefined && d.levels[0].k === 'g' && !tab.cities ? ` <span class="muted">— ${esc(show(d.levels[0].items[it.g].n))}</span>` : ''}`);
    };
  }

  // ---------- name them all ----------
  function runNameAll(ctx) {
    const { map } = ctx;
    const named = new Set();
    const n = ctx.pool.length;
    $('#legend').innerHTML = legendHTML('quiz');
    setPrompt(`${T.nameAllSub}`);
    setCount(T.counter(0, n));
    setAnswer(`<div class="typebox"><input id="inp" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${T.nameAllPh}" aria-label="${T.nameAllPh}"><button type="button" class="btn" id="give">${T.giveUp}</button></div>`);
    const inp = $('#inp');
    inp.focus();
    const finish = (gave) => {
      clearTimeout(ctx.wait);
      inp.disabled = true;
      setPrompt(`<strong>${T.results}</strong> · ${T.namedN(named.size, n)}`);
      map.fit(true);
      ctx.pool.forEach((i, mi) => {
        if (!named.has(mi)) {
          map.setState(mi, 'miss');
          map.label(mi, show(ctx.items[i].n), 'miss');
        }
      });
      setAnswer(`<div class="row center"><button type="button" class="btn primary" id="again">${T.again}</button><button type="button" class="btn" id="out">${T.backToCountry}</button></div>`);
      $('#again').onclick = () => render();
      $('#out').onclick = goBack;
      setFeedback(gave ? '' : '✓ ' + T.namedN(named.size, n), gave ? '' : 'good');
    };
    const names = ctx.pool.map((i) => ctx.items[i].n);
    const take = (mi, spelling) => {
      clearTimeout(ctx.wait);
      named.add(mi);
      map.setState(mi, 'ok');
      map.label(mi, show(names[mi]), 'ok');
      inp.value = '';
      setCount(T.counter(named.size, n));
      setFeedback(esc(show(names[mi])) + (spelling ? ` <span class="muted">(${T.spelling})</span>` : ''), 'good');
      if (named.size === n) finish(false);
    };
    const exact = (v) => names.findIndex((nm, mi) => !named.has(mi) && C.matches(v, nm));
    inp.oninput = () => {
      clearTimeout(ctx.wait);
      const v = inp.value;
      const mi = exact(v);
      if (mi < 0) return;
      // "Mato Grosso" while typing "Mato Grosso do Sul": wait for Enter or a pause
      const longer = names.filter((nm, k) => k !== mi && !named.has(k));
      if (C.startsOther(v, longer)) return (ctx.wait = setTimeout(() => ctx.alive && exact(inp.value) === mi && take(mi), 1200));
      take(mi);
    };
    inp.onkeydown = (e) => {
      if (e.key !== 'Enter' || !inp.value.trim()) return;
      const v = inp.value;
      const mi = exact(v);
      if (mi >= 0) return take(mi);
      if (names.some((nm, k) => named.has(k) && C.matches(v, nm))) return setFeedback(T.already(esc(v.trim())), 'warn');
      const near = names.map((nm, k) => k).filter((k) => !named.has(k) && C.nearly(v, names[k]));
      if (near.length === 1) return take(near[0], true);
      setFeedback('✗ ' + T.notHere(esc(v.trim())), 'bad');
      inp.select();
    };
    $('#give').onclick = () => finish(true);
    ctx.onTap = (hit) => {
      if (hit.type === 'zoom') toast(T.zoomed);
    };
  }

  // ---------- the question loop ----------
  // h: {mode(ref) -> 'find'|'choice'|'type', onAnswer(ref, ok, first) -> true to stop asking it, onEnd(), before(ref) async, counter()}
  function runQueue(ctx, q, h) {
    $('#legend').innerHTML = legendHTML('quiz');
    const firstSeen = new Set();
    const nextQ = async () => {
      if (!ctx.alive) return;
      if (q.finished()) return h.onEnd();
      const ref = q.next();
      if (ref === null) return h.onEnd();
      if (h.before) await h.before(ref);
      if (!ctx.alive) return;
      lastAsked = ref;
      ask(ref);
    };
    const updCount = () => setCount(h.counter ? h.counter() : T.counter(q.done.size, q.total));
    const ask = (ref) => {
      const r = parseRef(ref);
      const mi = ctx.idx(r.i);
      const it = ctx.items[r.i];
      const mode = h.mode(ref);
      const map = ctx.map;
      let errors = 0;
      let state = 'ask'; // ask | reveal | done
      ctx.cur = { ref, mi, mode, n: it.n, name: show(it.n) };
      clearTimeout(ctx.wait);
      map.clearMarks();
      // an automatic zoom (hint, answer shown) is undone for the next question; a zoom made by the user stays
      if (map._auto) map.fit(true);
      updCount();
      setFeedback('');
      // the place being asked is never left coloured from a previous answer
      map.setState(mi, mode === 'find' ? null : 'target');
      const result = (ok) => {
        const first = !firstSeen.has(ref);
        firstSeen.add(ref);
        const stop = h.onAnswer && h.onAnswer(ref, ok, first);
        if (stop) {
          q.answer(ref, true); // finished either way
          q.done.add(ref);
          if (!ok) q.missed.add(ref), q.firstTry.delete(ref);
          q.later = q.later.filter((x) => x.id !== ref);
        } else q.answer(ref, ok);
        updCount();
      };
      const finish = (how) => {
        state = 'done';
        // an item keeps its worst colour of the session (found late stays "late")
        const RANK = { ok: 0, late: 1, miss: 2 };
        const wk = ctx.mapKey + '|' + mi;
        ctx.worst = ctx.worst || {};
        if (ctx.worst[wk] && RANK[ctx.worst[wk]] > RANK[how]) how = ctx.worst[wk];
        ctx.worst[wk] = how;
        map.setState(mi, how);
        map.clearMarks();
        if (how !== 'ok') map.label(mi, show(it.n), how);
        ctx.later(nextQ, how === 'ok' ? 650 : 1300);
      };
      const reveal = () => {
        state = 'reveal';
        map.setState(mi, 'miss target');
        map.clearMarks();
        map.label(mi, show(it.n), 'miss');
        map.halo(mi, 'miss');
        map.showItem(mi, 26);
        result(false);
      };
      const hint = () => {
        map.halo(mi, 'hint');
        map.setState(mi, 'hint');
        map.showItem(mi, 26);
        setFeedback(T.hint, 'warn');
      };
      ctx.keys && document.removeEventListener('keydown', ctx.keys);
      ctx.keys = null;
      if (mode === 'find') {
        setPrompt(T.whereQ(`<strong class="ask">${esc(show(it.n))}</strong>`));
        setAnswer(`<div class="row center"><button type="button" class="btn" id="idk">${T.idk}</button></div>`);
        $('#idk').onclick = () => {
          if (state !== 'ask') return;
          reveal();
          setPrompt(`${T.answerWas(`<strong>${esc(show(it.n))}</strong>`)} <span class="muted">— ${T.tapToGoOn}</span>`);
        };
        ctx.onTap = (hit) => {
          if (state === 'done') return;
          if (hit.type === 'zoom') return toast(T.zoomed);
          if (hit.type !== 'item') return setFeedback(T.tapAPlace);
          if (hit.i === mi) {
            if (state === 'reveal') return finish('miss');
            result(errors === 0);
            setFeedback('✓ ' + T.right, 'good');
            return finish(errors ? 'late' : 'ok');
          }
          if (state === 'reveal') return;
          errors++;
          const other = ctx.items[ctx.of(hit.i)];
          map.gLabels.textContent = '';
          map.label(hit.i, show(other.n), 'wrong');
          setFeedback('✗ ' + T.wrongIs(`<strong>${esc(show(other.n))}</strong>`), 'bad');
          if (errors === 3) hint();
        };
      } else if (mode === 'choice') {
        map.halo(mi, 'target');
        map.showItem(mi, 26);
        setPrompt(T.whichName);
        const opts = choicesFor(ctx, r.i);
        setAnswer(`<div class="choices">${opts.map((i, k) => `<button type="button" class="btn choice" data-i="${i}"><kbd>${k + 1}</kbd> ${esc(show(ctx.items[i].n))}</button>`).join('')}</div><div class="row center"><button type="button" class="btn ghost small" id="idk">${T.idk}</button></div>`);
        const pick = (b) => {
          if (state !== 'ask' || !b || b.disabled) return;
          const i = +b.dataset.i;
          if (i === r.i) {
            b.classList.add('good');
            result(errors === 0);
            return finish(errors ? 'late' : 'ok');
          }
          errors++;
          b.classList.add('bad');
          b.disabled = true;
          // show where the chosen place really is
          const wm = ctx.idx(i);
          if (wm >= 0) {
            map.gLabels.textContent = '';
            map.label(wm, show(ctx.items[i].n), 'wrong');
            map.halo(wm, 'wrong');
          }
          setFeedback('✗ ' + T.choiceWrong(`<strong>${esc(show(ctx.items[i].n))}</strong>`), 'bad');
        };
        $('#answer').querySelectorAll('.choice').forEach((b) => (b.onclick = () => pick(b)));
        $('#idk').onclick = () => {
          if (state !== 'ask') return;
          const b = $(`#answer .choice[data-i="${r.i}"]`);
          b.classList.add('good');
          reveal();
          finish('miss');
        };
        ctx.keys = (e) => {
          const k = +e.key;
          if (k >= 1 && k <= opts.length) pick($(`#answer .choice[data-i="${opts[k - 1]}"]`));
        };
        document.addEventListener('keydown', ctx.keys);
        ctx.onTap = () => {};
      } else {
        // type
        map.halo(mi, 'target');
        map.showItem(mi, 26);
        setPrompt(T.typeIt);
        setAnswer(`<div class="typebox"><input id="inp" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${T.typePh}" aria-label="${T.typeIt}"><button type="button" class="btn" id="idk">${T.idk}</button></div>`);
        const inp = $('#inp');
        inp.focus({ preventScroll: true });
        const others = ctx.pool.filter((k) => k !== r.i).map((k) => ctx.items[k].n);
        const accept = (spelling) => {
          clearTimeout(ctx.wait);
          if (state === 'reveal') {
            setFeedback('✓', 'good');
            return finish('miss');
          }
          result(errors === 0);
          setFeedback('✓ ' + esc(show(it.n)) + (spelling ? ` <span class="muted">(${T.spelling})</span>` : ''), 'good');
          finish(errors ? 'late' : 'ok');
        };
        inp.oninput = () => {
          if (state === 'done') return;
          clearTimeout(ctx.wait);
          if (C.matches(inp.value, it.n)) {
            // "Para" is right for Pará, but maybe the player is typing "Paraná": wait for Enter or a pause
            if (C.startsOther(inp.value, others)) return (ctx.wait = setTimeout(() => ctx.alive && state !== 'done' && C.matches(inp.value, it.n) && accept(), 1200));
            accept();
          }
        };
        const giveAnswer = () => {
          reveal();
          setFeedback(`${T.answerWas(`<strong>${esc(show(it.n))}</strong>`)} ${T.typeAgain}.`, 'bad');
          inp.value = '';
          inp.placeholder = show(it.n);
          inp.focus({ preventScroll: true });
        };
        inp.onkeydown = (e) => {
          if (e.key === 'Tab') {
            // keyboard skip = "I don't know"
            e.preventDefault();
            if (state === 'ask') giveAnswer();
          }
          if (e.key !== 'Enter' || state === 'done' || !inp.value.trim()) return;
          if (C.matches(inp.value, it.n)) return accept();
          if (state !== 'ask') return;
          if (C.nearly(inp.value, it.n) && !others.some((n) => C.matches(inp.value, n))) return accept(true);
          errors++;
          inp.classList.remove('shake');
          void inp.offsetWidth;
          inp.classList.add('shake');
          const name = show(it.n);
          if (errors >= 3) setFeedback(T.hintLetters(esc(name.slice(0, Math.min(name.length - 1, 1 + errors - 2)))), 'warn');
          else setFeedback('✗', 'bad');
          inp.select();
        };
        $('#idk').onclick = () => state === 'ask' && giveAnswer();
        ctx.onTap = () => {};
      }
    };
    ctx.nextQ = nextQ;
    nextQ();
  }

  // Three wrong names, picked among the nearest places (harder than random).
  function choicesFor(ctx, i) {
    const pos = (k) => {
      const it = ctx.items[k];
      return Array.isArray(it.p) ? it.p : [it.x, it.y];
    };
    const [x, y] = pos(i);
    const others = ctx.pool.filter((k) => k !== i && C.norm(show(ctx.items[k].n)) !== C.norm(show(ctx.items[i].n)));
    others.sort((a, b) => Math.hypot(pos(a)[0] - x, pos(a)[1] - y) - Math.hypot(pos(b)[0] - x, pos(b)[1] - y));
    const near = C.shuffle(others.slice(0, 6)).slice(0, 3);
    return C.shuffle([i, ...near]);
  }

  function endScreen(ctx, q, extra) {
    if (!ctx.alive) return;
    ctx.onTap = () => {};
    if (ctx.map && !ctx.map._isFit) ctx.map.fit(true);
    const o = ctx.opts;
    const missed = [...q.missed].map((r) => parseRef(r).i);
    let msg = T.firstTry(q.firstTry.size, q.total);
    if (o.kind === 'placement') msg = T.placementDone(q.firstTry.size);
    setPrompt(`<strong>${T.results}</strong> · ${msg}${extra ? ' · ' + extra : ''}`);
    setFeedback('');
    setCount(o.kind === 'review' ? T.leftN(q.left()) : T.counter(q.done.size, q.total));
    setAnswer(`<div class="row center wrap">${missed.length && o.kind !== 'review' ? `<button type="button" class="btn primary" id="pm">${T.practiceMissed}</button>` : ''}<button type="button" class="btn" id="again">${T.again}</button><button type="button" class="btn" id="out">${o.kind === 'review' ? T.back : T.backToCountry}</button></div>`);
    const pm = $('#pm');
    if (pm) pm.onclick = () => go(Quiz, [Object.assign({}, o, { kind: 'practice', only: missed, mode: o.mode === 'all' ? 'find' : o.mode })], true);
    $('#again').onclick = () => (o.kind === 'review' ? goBack() : render());
    $('#out').onclick = goBack;
  }

  // ---------- learn ----------
  function runLearn(ctx) {
    const { d, tab, map } = ctx;
    const key = d.code + '/' + tab.key;
    const cards = cardsOf(d.code, tab.key);
    const P = (S.pack[key] = S.pack[key] || { size: 4, n: 0 });
    const order = C.chainOrder(ctx.pool.map((i) => {
      const it = ctx.items[i];
      const [x, y] = Array.isArray(it.p) ? it.p : [it.x, it.y];
      // for cities, follow the level-1 units; for fine levels, their group
      const g = tab.cities ? (it.g !== undefined ? it.g : it.u) : it.g;
      return { id: i, x, y, g };
    }));
    const learnedNow = [];
    let packNo = 0;
    const total = ctx.pool.length;
    const learnedCount = () => ctx.pool.filter((i) => cards[ctx.items[i].id]).length;
    const counter = () => T.packN(packNo, learnedCount(), total);
    const nextPack = () => {
      if (!ctx.alive) return;
      const todo = order.filter((i) => !cards[ctx.items[i].id]);
      if (!todo.length) {
        map.clearStates();
        map.clearMarks();
        setCount(T.counter(total, total));
        setPrompt(`✓ ${T.learnedAll}`);
        setAnswer(`<div class="row center wrap"><button type="button" class="btn primary" id="fin">${T.finalTest}</button><button type="button" class="btn" id="out">${T.backToCountry}</button></div>`);
        $('#fin').onclick = () => go(Quiz, [{ kind: 'final', cc: d.code, tab: tab.key, mode: 'find' }], true);
        $('#out').onclick = goBack;
        return;
      }
      packNo++;
      // the last pack takes the 1 left over rather than leaving it alone
      let size = P.size;
      if (todo.length - size === 1) size++;
      const pack = todo.slice(0, size);
      // intro: the pack's places with their names
      map.clearStates();
      map.clearMarks();
      ctx.pool.forEach((i, mi) => map.setState(mi, pack.includes(i) ? 'pack' : cards[ctx.items[i].id] ? null : 'dim'));
      pack.forEach((i) => {
        map.label(ctx.idx(i), show(ctx.items[i].n), 'pack');
        map.halo(ctx.idx(i), 'pack');
      });
      // zoom to the pack if it is small on screen
      zoomToSet(map, pack.map((i) => ctx.idx(i)));
      setCount(counter());
      setPrompt(T.packIntro(pack.length) + `<div class="packnames">${pack.map((i) => `<span>${esc(show(ctx.items[i].n))}</span>`).join('')}</div>`);
      setFeedback('');
      setAnswer(`<div class="row center"><button type="button" class="btn primary" id="go">${T.start}</button></div>`);
      $('#go').focus({ preventScroll: true });
      ctx.onTap = (hit) => {
        if (hit.type === 'item') {
          map.gLabels.textContent = '';
          pack.forEach((i) => map.label(ctx.idx(i), show(ctx.items[i].n), 'pack'));
          if (!pack.includes(ctx.of(hit.i))) map.label(hit.i, show(ctx.items[ctx.of(hit.i)].n), 'sel');
        }
      };
      $('#go').onclick = () => drill(pack);
    };
    const drill = (pack) => {
      ctx.worst = {};
      map.clearStates();
      map.clearMarks();
      map.fit(true);
      // plus up to 2 places learned before, to keep them fresh
      const old = learnedNow.filter((i) => !pack.includes(i)).slice(-6);
      const extra = C.shuffle(old).slice(0, 2);
      const ids = C.shuffle(pack.slice()).concat(extra).map((i) => refOf(d.code, tab.key, i));
      const q = new C.Queue(C.shuffle(ids), { last: lastAsked, need: {} });
      runQueue(ctx, q, {
        mode: () => 'find',
        counter,
        onAnswer(ref, ok, first) {
          const i = parseRef(ref).i;
          if (!pack.includes(i) && first && !ok && cards[ctx.items[i].id]) C.review(cards[ctx.items[i].id], false, today());
        },
        onEnd() {
          const misses = pack.filter((i) => q.missed.has(refOf(d.code, tab.key, i))).length;
          for (const i of pack) if (!cards[ctx.items[i].id]) cards[ctx.items[i].id] = C.newCard(today(), false);
          learnedNow.push(...pack);
          P.size = C.nextPackSize(P.size, misses);
          P.n++;
          save();
          const msg = T.packDone(pack.length - misses, pack.length);
          if (P.n % 3 === 0 && learnedNow.length >= 6) return recap(msg);
          between(msg);
        },
      });
    };
    const between = (msg) => {
      map.clearMarks();
      setCount(counter());
      setPrompt(msg);
      setFeedback('');
      const left = order.some((i) => !cards[ctx.items[i].id]);
      setAnswer(`<div class="row center"><button type="button" class="btn primary" id="np">${left ? T.nextPack : T.next}</button><button type="button" class="btn" id="out">${T.done}</button></div>`);
      $('#np').focus({ preventScroll: true });
      $('#np').onclick = nextPack;
      $('#out').onclick = goBack;
      ctx.onTap = () => {};
    };
    const recap = (msg) => {
      toast(msg);
      ctx.worst = {};
      map.clearStates();
      map.clearMarks();
      const set = C.shuffle(learnedNow.slice(-12));
      const q = new C.Queue(set.map((i) => refOf(d.code, tab.key, i)), { last: lastAsked, need: {} });
      setFeedback(T.recap, 'warn');
      runQueue(ctx, q, {
        mode: (ref) => (tab.cities || q.asked % 2 === 0 ? 'find' : 'type'),
        counter: () => T.recap.split(' ')[0] + ' · ' + T.counter(q.done.size, q.total),
        onAnswer(ref, ok, first) {
          const c = cards[ctx.items[parseRef(ref).i].id];
          if (first && !ok && c) C.review(c, false, today());
        },
        onEnd: () => between(T.firstTry(q.firstTry.size, q.total)),
      });
    };
    nextPack();
  }
  function zoomToSet(map, mis) {
    if (!mis.length) return;
    let b = null;
    for (const mi of mis) {
      const x = map.itemBox(mi);
      b = b ? { x0: Math.min(b.x0, x.x), y0: Math.min(b.y0, x.y), x1: Math.max(b.x1, x.x + x.w), y1: Math.max(b.y1, x.y + x.h) } : { x0: x.x, y0: x.y, x1: x.x + x.w, y1: x.y + x.h };
    }
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const s = map.scale();
    if (Math.max(w, h) * s > 160 || !map.box) return; // big enough already
    const side = Math.max(w, h) * 1.8 + map.minW * 0.08;
    map._isFit = false;
    map._animate(map._fitBox({ x: b.x0 + w / 2 - side / 2, y: b.y0 + h / 2 - side / 2, w: side, h: side }, 0));
  }

  // ---------- review ----------
  function startReview() {
    go(Quiz, [{ kind: 'review' }]);
  }
  async function startReviewSession(ctx) {
    setTitle(T.review);
    // load the countries first: loading removes the cards of places that no longer exist
    const ccs = [...new Set(allDue().map((x) => x.key.split('/')[0]))];
    const data = {};
    for (const cc of ccs) {
      try {
        data[cc] = await loadCountry(cc);
      } catch (e) {
        /* skip a country that cannot load */
      }
    }
    if (!ctx.alive) return;
    const due = allDue().filter((x) => data[x.key.split('/')[0]]).sort((a, b) => a.d - b.d).slice(0, 80);
    if (!due.length) {
      setPrompt(T.reviewNone);
      return;
    }
    const refs = [];
    for (const x of due) {
      const [cc, key] = x.key.split('/');
      const d = data[cc];
      if (!d) continue;
      const tab = tabsOf(d).find((t) => t.key === key);
      if (!tab) continue;
      const i = itemsOf(d, tab).findIndex((it) => it.id === x.id);
      if (i >= 0) refs.push({ key: cc + '|' + key, ref: refOf(cc, key, i) });
    }
    const plan = C.reviewPlan(refs).map((r) => r.ref);
    const q = new C.Queue(plan, { last: lastAsked });
    const modeOf = {};
    runQueue(ctx, q, {
      counter: () => T.leftN(q.left()),
      async before(ref) {
        const r = parseRef(ref);
        const d = data[r.cc];
        const tab = tabsOf(d).find((t) => t.key === r.key);
        // cities outside the current tier still get reviewed: show all cities in review
        const pool = tab.cities ? d.cities.map((_, i) => i) : poolOf(d, tab);
        if (ctx.mapKey !== r.cc + '/' + r.key) {
          mapTab(ctx, d, tab, pool);
          setTitle(`${T.review} · ${cname(countryOf(r.cc))} · ${tab.title}`);
        }
      },
      mode(ref) {
        if (modeOf[ref]) return modeOf[ref];
        const r = parseRef(ref);
        const d = data[r.cc];
        const tab = tabsOf(d).find((t) => t.key === r.key);
        const c = S.cards[r.cc + '/' + r.key][itemsOf(d, tab)[r.i].id];
        return (modeOf[ref] = !c || c.i < 7 ? 'find' : c.s % 2 ? 'type' : 'find');
      },
      onAnswer(ref, ok, first) {
        if (!first) return;
        const r = parseRef(ref);
        const d = data[r.cc];
        const tab = tabsOf(d).find((t) => t.key === r.key);
        const c = S.cards[r.cc + '/' + r.key][itemsOf(d, tab)[r.i].id];
        if (c) C.review(c, ok, today());
        save();
      },
      onEnd: () => endScreen(ctx, q, T.reviewDone),
    });
  }

  // ---------- boot ----------
  applyTheme();
  stack.push({ fn: Home, args: [] });
  try {
    history.replaceState({ d: 1 }, '');
  } catch (e) {
    /* ignore */
  }
  render();
  // places due in countries whose data changed may be orphans: check them, then refresh the home screen
  const due0 = allDue().length;
  checkDueCountries().then(() => {
    if (allDue().length !== due0 && stack.length === 1) render();
  });
  window.GD = { S, go, Country, Quiz, loadCountry, render, save, purgeOrphans }; // for tests and the console
})();
