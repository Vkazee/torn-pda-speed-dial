// ==UserScript==
// @name         Speed Dial (bundle)
// @namespace    speeddial
// @version      0.19.2
// @description  One floating circle for Torn PDA. Tap it to fan out your tools (Item Dock, Travel Helper). Each tool only runs while its panel is open. Page features run only while switched on in Settings.
// @match        https://www.torn.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  // ---- touch guard: must run BEFORE Torn's own scripts (hence @run-at document-start) ----
  // Torn's swipe handlers (sidebar that follows your finger) must never see a gesture that starts on Speed Dial.
  // A gesture that starts inside #sdial stays ours until the last finger lifts, even if the element under it is re-rendered.
  if (!window.__sdGuard) {
    window.__sdGuard = true;
    let own = false;
    const inUI = t => { const r = document.getElementById('sdial'); return !!(r && t && r.contains(t)); };
    const cut = e => {
      if (e.type === 'touchstart') own = (e.touches.length > 1 && own) || inUI(e.target);
      if (own) e.stopImmediatePropagation();
      if ((e.type === 'touchend' || e.type === 'touchcancel') && e.touches.length === 0) own = false;
    };
    ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(t => window.addEventListener(t, cut, { capture: true, passive: true }));
  }

})();

// ---- native storage: PDA_storage only exists in this script's own scope, so it is handed to store.js first ----
(async function () {
  'use strict';
  try {
    for (let i = 0; i < 20 && typeof PDA_httpGet !== 'function'; i++) await new Promise(r => setTimeout(r, 100));   // PDA's bridge may not exist yet at document-start
    window.__sdNative = typeof PDA_storage !== 'undefined' ? PDA_storage : null;
try {
// Speed Dial store v0.3.0
// Keeps your saved data (Targets, menu layout, shortcuts, window positions, Item Dock items, Travel Helper settings, Gym Guide choices)
// in Torn PDA's native storage (PDA_storage): on disk in the app, not wiped when the browser cache is cleared.
// PDA_storage is asynchronous, so everything is loaded ONCE before core.js and the modules start, then read from memory.
// Writes go to memory at once and to the app in one batch about half a second later (and when the page is hidden).
// localStorage still gets a copy of every write, and is the fallback when this PDA has no native storage.
// The first time, anything already in localStorage is copied into the app, so nothing is lost.
// The loader (or bundle) hands PDA_storage over as window.__sdNative, because it only exists in the userscript's own scope.
(function () {
  'use strict';
  if (window.__sdStore) return;

  // Only keys starting with one of these go to the app. A new module must name its key 'speedDial.<name>' or it silently stays in localStorage only.
  const PFX = ['speedDial.', 'itemDock.', 'travelHelper.', 'gymGuide.'];
  const mine = k => PFX.some(p => k.indexOf(p) === 0) && !/^speedDial\.(src\.|data1$)/.test(k);   // not the downloaded-source cache
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, s) => { try { localStorage.setItem(k, s); } catch (e) { log('localStorage write ' + k + ' failed: ' + (e && e.message || e), 'w'); } }
  };

  const odd = new Set();                // keys already warned about (wrong prefix), so the log gets one line per key
  let nat = null;                       // PDA_storage, once loaded
  const cache = Object.create(null);    // key -> JSON text (only while nat is on)
  const dirty = new Set();              // keys not yet written to the app
  let timer = 0, busy = false, warned = false;

  // debug log (Terminal in Settings). core.js does not exist yet while this file loads, so early lines wait in window.__sdBoot and core.js picks them up.
  const log = (m, l) => {
    try {
      const S = window.SpeedDial;
      if (S && S.log) S.log('store', m, l);
      else (window.__sdBoot = window.__sdBoot || []).push(['store', m, l || 'i', Date.now()]);
    } catch (e) { /* the logger itself must never throw (and cannot log its own failure) */ }
  };
  const say = m => { try { window.SpeedDial && window.SpeedDial.toast(m); } catch (e) { /* toast is only a courtesy; the failure is already in the log */ } };
  const sched = ms => { if (!timer) timer = setTimeout(flush, ms); };

  async function flush() {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (!nat || busy || !dirty.size) return;
    busy = true;
    const keys = Array.from(dirty);
    dirty.clear();
    const o = {};
    keys.forEach(k => { try { o[k] = JSON.parse(cache[k]); } catch (e) { log('could not save ' + k + ' to the app (bad JSON): ' + (e && e.message || e), 'e'); } });
    let ok = true;
    try { await nat.setMany(o); log('saved ' + keys.length + ' key(s) to the app'); }
    catch (e) {
      ok = false;
      log('save to the app FAILED' + (e && e.code ? ' (' + e.code + ')' : '') + ': ' + (e && e.message || e), 'e');
      keys.forEach(k => dirty.add(k));   // try again later
      if (!warned) { warned = true; say(e && e.code === 'QuotaExceeded' ? 'Speed Dial: PDA storage is full' : 'Speed Dial: could not save to PDA storage'); }
    }
    busy = false;
    if (dirty.size) sched(ok ? 400 : 15000);
  }

  window.__sdInit = async () => {
    const n = window.__sdNative;
    if (!n || typeof n.loadAll !== 'function' || typeof n.setMany !== 'function') { log('no native storage in this PDA: localStorage only', 'w'); return; }   // old PDA: stay on localStorage
    const all = (await n.loadAll()) || {};
    Object.keys(all).forEach(k => { if (mine(k) && all[k] != null) cache[k] = JSON.stringify(all[k]); });
    const move = {};
    try {   // first run: copy what is in localStorage but not yet in the app
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !mine(k) || k in cache) continue;
        const raw = localStorage.getItem(k);
        try { move[k] = JSON.parse(raw); cache[k] = raw; } catch (e) { log('skipped ' + k + ' (not valid JSON in localStorage)', 'w'); }
      }
    } catch (e) { log('could not read localStorage for the first-run copy: ' + (e && e.message || e), 'w'); }
    nat = n;
    log('native storage on: ' + Object.keys(all).filter(mine).length + ' key(s) loaded, ' + Object.keys(move).length + ' copied from localStorage');
    Object.keys(move).forEach(k => dirty.add(k));
    if (dirty.size) await flush();
  };

  window.__sdStore = {
    get: k => (nat && mine(k)) ? (k in cache ? cache[k] : null) : ls.get(k),
    set(k, s) {
      if (!PFX.some(p => k.indexOf(p) === 0) && !odd.has(k)) { odd.add(k); log('key "' + k + '" has no known prefix: it stays in localStorage only (name it speedDial.<n>)', 'w'); }
      ls.set(k, s);   // copy in the browser too
      if (nat && mine(k)) { cache[k] = s; dirty.add(k); sched(500); }
    },
    get native() { return !!nat; },
    // for Settings > Backup: every key that belongs to Speed Dial (same rule as the app copy), whichever storage holds it
    accepts: k => mine(k),
    keys() {
      const out = new Set();
      if (nat) Object.keys(cache).forEach(k => { if (mine(k)) out.add(k); });
      else {
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && mine(k)) out.add(k); } }
        catch (e) { log('could not list localStorage keys: ' + (e && e.message || e), 'w'); }
      }
      return Array.from(out);
    },
    get pending() { return dirty.size + (busy ? 1 : 0); },   // writes not yet in the app (0 = everything saved)
    flush
  };

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', () => { flush(); });
})();

} catch (e) { console.error('Speed Dial: store.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'store.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

    if (typeof window.__sdInit === 'function') { const init = window.__sdInit; window.__sdInit = null; try { await init(); } catch (e) {} }
try {
// Speed Dial core v0.19.2
// One floating circle. Tap it and one circle per module fans out. Tap a module circle to open or close its floating window.
// A module may also be a shortcut circle: { emoji, href } opens a page on tap instead of a panel.
// At most 3 modules are shown as circles (default: Item Dock, Travel Helper, Targets). Everything else (calculator, your shortcuts, new modules)
// lives in the pinned "Show More" circle. The Settings module (pinned, always last) lets you choose which 3 stay on screen and drag them into your own order.
// A module only builds its UI, timers and API calls while its window is open (lazy).
// A feature (SD.feature) runs on a Torn page itself, outside the circles. It only runs while it is switched on in Settings and the page matches.
(function () {
  'use strict';
  if (window.SpeedDial) return;

  let KEY = '';   // the API key lives only in this closure, NOT on window.SpeedDial (page scripts could read it there)
  const SD = window.SpeedDial = { mods: [], hasKey: false, started: false, ver: '0.19.2' };
  const POS = 'speedDial.pos1';
  const DK = 'speedDial.data1';
  const TTL = 30000;
  const FAB = 40;              // main circle (px)
  const MOD = 36;              // module circles (px)
  const OFF = (FAB - MOD) / 2; // centres a module circle under the main one
  const GAP = MOD + 10;        // distance between circle tops
  const IDLE_MS = 5000;        // main circle fades and slides partly off the screen edge after this long without a touch (0 = never)
  const IDLE_HIDE = 0.25;      // ... and this fraction of it (0.25 = a quarter) goes past the edge
  const LAY = 'speedDial.layout1';   // { order: [ids], front: [ids] | null }

  // ---------- debug log (the Terminal page in Settings) ----------
  // Kept in memory only: a ring buffer of the last LOGMAX lines. No timer, no API call, nothing is drawn unless the Terminal page is open.
  // It reaches storage only when you tap Save in Terminal (key speedDial.log1), with ONE exception: warnings and errors are also kept automatically
  // (key speedDial.problems1, the Problems view in Terminal) so a problem that happens while the Terminal is closed is not lost.
  // Anything that looks like your API key is masked before it is stored.
  // New modules and features: call SD.log('tag', 'message') for what they do, and SD.log('tag', 'message', 'w') (warn) or 'e' (error) when something goes wrong,
  // especially inside a catch block, so errors are never silent.
  const LOGMAX = 300;
  const DBG = 'speedDial.dbg1';     // { on: true | false }, logging switch (default on)
  const LOGK = 'speedDial.log1';    // the saved copy of the log
  const PK = 'speedDial.problems1'; // warnings + errors, kept automatically: [{ t: last time, g, m, l, c: how many times }]
  const PMAX = 50;                  // most distinct problems kept (the oldest drop out first)
  const buf = [];
  const subs = new Set();
  let prob = null, inProb = false;
  const loadProb = () => {
    if (!prob) { const v = SD.read(PK, []); prob = Array.isArray(v) ? v.filter(x => x && typeof x.m === 'string') : []; }
    return prob;
  };
  const probKey = e => e.g + '|' + e.l + '|' + e.m.replace(/\d+/g, '#');   // numbers (ms, ids, counts) do not make a problem "different"
  // the same problem again only raises its counter and its time, so an offline phone cannot flood the list
  function keepProblem(e) {
    if (inProb || typeof SD.read !== 'function' || typeof SD.write !== 'function') return;   // inProb: writing may log, never loop
    inProb = true;
    try {
      const p = loadProb(), k = probKey(e), i = p.findIndex(x => probKey(x) === k);
      if (i > -1) { const x = p.splice(i, 1)[0]; x.c = (x.c || 1) + 1; x.t = e.t; x.m = e.m; p.push(x); }
      else p.push({ t: e.t, g: e.g, m: e.m.slice(0, 300), l: e.l, c: 1 });
      while (p.length > PMAX) p.shift();
      SD.write(PK, p);
    } catch (x) { /* the problem log must never break logging */ } finally { inProb = false; }
  }
  let dbgOn = true;
  const mask = s => {
    s = String(s);
    if (KEY && KEY.length > 4) s = s.split(KEY).join('***');
    return s.replace(/([?&]key=)[^&\s"']+/gi, '$1***');
  };
  const tell = e => subs.forEach(f => { try { f(e); } catch (x) { /* a broken subscriber must not break logging; cannot log here (would loop) */ } });
  // lvl: 'i' (default) | 'w' | 'e'; ts is only used for lines that waited in window.__sdBoot
  SD.log = (tag, msg, lvl, ts) => {
    if (!dbgOn) return;
    let m;
    try { m = typeof msg === 'string' ? msg : ((msg && msg.message) || JSON.stringify(msg)); } catch (x) { m = String(msg); }
    const e = { t: ts || Date.now(), g: String(tag).slice(0, 10), m: mask(m).slice(0, 400), l: (lvl === 'e' || lvl === 'w') ? lvl : 'i' };
    buf.push(e);
    if (buf.length > LOGMAX) buf.shift();
    if (e.l !== 'i') keepProblem(e);
    tell(e);
  };
  SD.logs = () => buf.slice();
  SD.logSub = fn => { subs.add(fn); return () => subs.delete(fn); };   // fn(entry) per new line, fn(null) after Clear; returns the unsubscribe function
  SD.logClear = () => { buf.length = 0; tell(null); };
  SD.logIsOn = () => dbgOn;
  SD.logSet = on => {
    on = !!on;
    if (!on) SD.log('log', 'logging switched off');
    dbgOn = on;
    SD.write(DBG, { on });
    if (on) SD.log('log', 'logging switched on');
  };
  SD.logSave = () => { SD.write(LOGK, buf.slice()); return buf.length; };
  SD.problems = () => loadProb().slice();
  SD.problemsClear = () => { prob = []; SD.write(PK, []); };
  SD.logSaved = () => { const v = SD.read(LOGK, []); return Array.isArray(v) ? v : []; };
  SD.logUnsave = () => SD.write(LOGK, []);
  SD.logTime = t => new Date(t).toTimeString().slice(0, 8);
  // only errors that come from Speed Dial's own files (the loader names them speeddial/<file>); Torn's own errors are not our business
  const ours = s => /speeddial|speed-dial/i.test(String(s || ''));
  addEventListener('error', e => {
    if (ours(e.filename) || ours(e.error && e.error.stack)) SD.log('error', (e.message || 'error') + ' @ ' + String(e.filename || '').split('/').pop() + ':' + e.lineno, 'e');
  });
  addEventListener('unhandledrejection', e => {
    const r = e.reason;
    if (ours(r && r.stack)) SD.log('promise', 'unhandled: ' + ((r && r.message) || r), 'e');
  });

  // ---------- helpers shared by modules ----------
  // saved data goes through store.js (Torn PDA native storage, with localStorage as copy/fallback).
  // New modules/features: ALWAYS use SD.read / SD.write, never localStorage directly, and start the key with 'speedDial.' (see store.js PFX).
  SD.read = (k, def) => {
    try { const v = JSON.parse(window.__sdStore ? window.__sdStore.get(k) : localStorage.getItem(k)); return v == null ? def : v; }
    catch (e) { if (SD.log) SD.log('store', 'read ' + k + ' failed, default used: ' + e.message, 'w'); return def; }
  };
  SD.write = (k, v) => {
    try {
      const t = JSON.stringify(v);
      if (window.__sdStore) window.__sdStore.set(k, t); else localStorage.setItem(k, t);
      if (SD.log && k !== LOGK && k !== DBG) SD.log('store', 'write ' + k + ' (' + t.length + ' B)');
    } catch (e) { if (SD.log) SD.log('store', 'write ' + k + ' FAILED: ' + e.message, 'e'); }
  };
  dbgOn = (SD.read(DBG, {}) || {}).on !== false;
  (window.__sdBoot || []).forEach(a => SD.log(a[0], a[1], a[2], a[3]));   // lines store.js wrote before this file existed
  window.__sdBoot = null;
  SD.log('boot', 'core v' + SD.ver + ' loaded');
  // (SD.read exists from here on, so the logging switch and the lines that waited for core.js are handled now)
  // Links (shortcuts) may only go to a torn.com page: "/page.php" or https://torn.com/... Anything else (other sites, javascript:, // or \ tricks, hidden control characters) gives ''.
  SD.safeHref = h => {
    h = String(h == null ? '' : h).trim();
    if (!h || /[\u0000-\u001f\u007f\\]/.test(h)) return '';
    if (h[0] === '/') return h[1] === '/' ? '' : h;
    return /^https:\/\/(www\.)?torn\.com\//i.test(h) ? h : '';
  };
  SD.go = h => { const u = SD.safeHref(h); if (u) location.href = u; else SD.log('nav', 'blocked a link that is not a torn.com page', 'w'); };
  SD.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // minutes precision: 2h 14m
  SD.dur = sec => {
    const m = Math.ceil(Math.max(0, sec) / 60), h = Math.floor(m / 60);
    return h ? h + 'h ' + (m % 60) + 'm' : m + 'm';
  };
  // seconds precision: 5m 12s
  SD.durS = s => {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h ? h + 'h ' + m + 'm' : m ? m + 'm ' + sec + 's' : sec + 's';
  };
  SD.hhmm = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // spin a refresh button while a promise runs (at least 0.7s so the tap is visible)
  SD.spin = (btn, p) => {
    const t0 = Date.now();
    btn.classList.add('spin');
    return Promise.resolve(p).catch(() => {}).then(() => {
      setTimeout(() => btn.classList.remove('spin'), Math.max(0, 700 - (Date.now() - t0)));
    });
  };
  // Edit / Done toggle button: same wording and the same green "on" look in every window
  SD.editBtn = (btn, on) => {
    btn.textContent = on ? 'Done' : 'Edit';
    btn.classList.toggle('sd-on', !!on);
  };
  // shared icons (full <svg> markup, styled by #sdial svg)
  SD.icons = {
    refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.5L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.5L20 15.5"/><path d="M20 20v-4.5h-4.5"/></svg>'
  };
  SD.css = (id, text) => {
    if (document.getElementById(id)) return;
    const s = document.createElement('style');
    s.id = id; s.textContent = text;
    document.head.appendChild(s);
  };

  let toastEl = null, toastTimer;
  SD.toast = msg => {
    SD.log('toast', msg);
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);max-width:82vw;z-index:2147483647;display:none;background:#1c1c1c;border:1px solid #3a3a3a;color:#e6e6e6;padding:8px 12px;border-radius:10px;font:12px/1.35 -apple-system,Roboto,sans-serif;text-align:center';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.display = 'none'; }, 3500);
  };

  // official API (throws on API errors)
  // Torn caches identical requests for up to 30s (service cache) and the WebView may also keep a copy of a GET, so a plain
  // refresh could hand back the very same answer. Every call therefore carries a unique `timestamp` (Torn's documented way to
  // bypass the service cache) and fetch is told not to use the HTTP cache. opts.cached = true keeps the plain URL (used for data
  // that is cached on our side anyway). Some data has a server-side cache that cannot be bypassed; nothing here can change that.
  // Every request also has a timeout: a stalled connection used to leave "busy" flags set forever (window stuck until closed).
  const API_TIMEOUT = 15000;
  const RETRY_PLAIN = [0, 3, 4, 15, 17];   // answers that could mean "timestamp not understood": retry once without it
  SD.api = async (url, opts) => {
    url = String(url);
    // the key is only ever sent to Torn's own API host (a wrong URL from a module or a changed setting must not leak it)
    if (!/^https:\/\/api\.torn\.com\/[^\s\\]*$/.test(url)) { SD.log('api', 'blocked: not an api.torn.com URL', 'e'); throw new Error('Blocked: not an api.torn.com URL'); }
    const t0 = Date.now(), ep = String(url).replace(/^https:\/\/api\.torn\.com/, '');
    let fresh = !(opts && opts.cached) && !/[?&]timestamp=/.test(url);
    for (;;) {
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), API_TIMEOUT) : 0;
      let j;
      try {
        const full = url + (url.indexOf('?') > -1 ? '&' : '?') + (fresh ? 'timestamp=' + (Math.floor(Date.now() / 1000) - 1) + '&' : '') + 'key=' + encodeURIComponent(KEY);
        const r = await fetch(full, ctl ? { cache: 'no-store', signal: ctl.signal } : { cache: 'no-store' });
        j = await r.json();
      } catch (e) {
        const to = !!(e && e.name === 'AbortError');
        SD.log('api', ep + (to ? ' TIMED OUT after ' + (API_TIMEOUT / 1000) + 's' : ' network/parse FAILED after ' + (Date.now() - t0) + 'ms: ' + (e && e.message)), 'e');
        throw to ? new Error('Timed out (' + (API_TIMEOUT / 1000) + 's)') : e;
      } finally { clearTimeout(timer); }
      if (j && j.error) {
        if (fresh && RETRY_PLAIN.indexOf(j.error.code) > -1) {
          SD.log('api', ep + ' error ' + j.error.code + ' with timestamp, trying once without it', 'w');
          fresh = false;
          continue;
        }
        SD.log('api', ep + ' error ' + j.error.code + ': ' + (j.error.error || ''), 'e');
        const er = new Error(j.error.error || 'API error');
        er.api = true;                 // an answer from Torn (bad key, rate limit, ...), not a network failure
        er.code = j.error.code;
        throw er;
      }
      SD.log('api', ep + ' ok ' + (Date.now() - t0) + 'ms');
      return j;
    }
  };

  // ---------- shared item list: ONE call for every module (Item Dock, Travel Helper, Price Checker), cached 30 min in memory ----------
  // Resolves to the "items" object of torn/?selections=items ({ id: { name, type, market_value, buy_price, sell_price, ... } }).
  let ITEMS = null, itemsT = 0, itemsP = null;
  const ITEMS_TTL = 30 * 60 * 1000;
  SD.items = force => {
    if (!force && ITEMS && Date.now() - itemsT < ITEMS_TTL) return Promise.resolve(ITEMS);
    if (itemsP) return itemsP;
    itemsP = SD.api('https://api.torn.com/torn/?selections=items', { cached: !force })
      .then(j => { ITEMS = j.items || {}; itemsT = Date.now(); return ITEMS; })
      .finally(() => { itemsP = null; });
    return itemsP;
  };

  // ---------- shared player data: ONE call for every module, cached 30s ----------
  let D = null, inflight = null, err = '', errCode = 0;
  const readCache = () => {
    try { const c = JSON.parse(sessionStorage.getItem(DK)); if (c && c.t) D = c; } catch (e) { SD.log('data', 'session cache unreadable, ignored: ' + e.message, 'w'); }
  };
  SD.peek = () => { if (!D) readCache(); return D; };
  SD.error = () => err;
  SD.errorCode = () => errCode;   // Torn API error code of the last failed status call (0 = none / network)

  // maxAge (ms, optional) = how old the cached status may be before it is fetched again (default TTL = 30s)
  SD.data = function (force, maxAge) {
    if (!SD.hasKey) return Promise.resolve(null);
    SD.peek();
    if (!force && D && Date.now() - D.t < (typeof maxAge === 'number' ? maxAge : TTL)) { SD.log('data', 'cache hit (' + Math.round((Date.now() - D.t) / 1000) + 's old)'); ring(); return Promise.resolve(D); }   // cache masih segar: tetap gambar outline
    if (inflight) return inflight;
    const t0 = Date.now();
    SD.log('data', 'fetching status' + (force ? ' (forced)' : ''));
    inflight = SD.api('https://api.torn.com/user/?selections=basic,travel,cooldowns,bars')   // SD.api logs the call and throws on API errors
      .then(j => {
        const st = j.status || {}, tr = j.travel || {}, c = j.cooldowns || {};
        const state = st.state || 'Okay';
        const desc = String(st.description || '').replace(/<[^>]*>/g, '').trim();
        const dest = tr.destination ? String(tr.destination) : '';
        const away = !!dest && dest.toLowerCase() !== 'torn';
        D = {
          t: Date.now(),
          state,
          level: typeof j.level === 'number' ? j.level : 0,   // 0 = unknown
          until: state === 'Okay' ? 0 : (st.until || 0),
          desc,
          dest,
          // outside Torn, or in a foreign hospital ("In a Mexican hospital ...")
          abroad: away || (state === 'Hospital' && /\bin an? [a-z' -]+ hospital\b/i.test(desc)),
          left: typeof tr.time_left === 'number' ? tr.time_left : Math.max(0, (tr.timestamp || 0) - Math.floor(Date.now() / 1000)),
          energy: j.energy || null,
          nerve: j.nerve || null,
          cd: { drug: c.drug || 0, medical: c.medical || 0, booster: c.booster || 0 }
        };
        err = ''; errCode = 0;
        SD.log('data', 'ok ' + (Date.now() - t0) + 'ms state=' + state + ' dest=' + (dest || '-') + ' abroad=' + D.abroad);
        try { sessionStorage.setItem(DK, JSON.stringify(D)); } catch (e) { SD.log('data', 'sessionStorage cache failed: ' + e.message, 'w'); }
        return D;
      })
      .catch(e => { errCode = (e && e.api && e.code) || 0; err = e && e.api ? (e.message || 'API error') : 'Network error'; SD.log('data', (e && e.api ? 'API error: ' : 'network error: ') + (e && e.message), 'e'); return D; })
      .then(r => { inflight = null; ring(); return r; });
    return inflight;
  };

  // home | flying | abroad | none
  SD.mode = d => {
    if (!d) return 'none';
    if (d.state === 'Traveling') return 'flying';
    return (d.abroad || d.state === 'Abroad') ? 'abroad' : 'home';
  };

  // ---------- module registry ----------
  // m = { id, label, icon (inner SVG markup, 24x24, stroke style) | emoji, width, mount(ctx) -> { unmount() }?, href?, ord? }
  // emoji replaces the SVG icon; href makes the circle a shortcut (no panel); ord sorts circles (default 0, same ord = order of registering)
  // pinned: true keeps the circle last and always visible (Show More and Settings); pinned circles sit after the 3 on-screen ones, sorted by ord
  // more: true marks the Show More circle itself (it gets a dot while a window of something inside Show More is open)
  SD.register = m => {
    SD.mods.push(m);
    SD.log('mod', 'register ' + m.id);
    if (stack) refreshCircles();
  };
  SD.unregister = id => {
    const i = SD.mods.findIndex(m => m.id === id);
    if (i < 0) return;
    const m = SD.mods[i];
    SD.log('mod', 'unregister ' + id);
    closeWin(id);
    SD.mods.splice(i, 1);
    const ly = layout0();                       // forget a removed module in the saved layout
    ly.order = ly.order.filter(x => x !== id);
    if (ly.front) ly.front = ly.front.filter(x => x !== id);
    SD.write(LAY, ly);
    if (stack) refreshCircles();
  };

  // ---------- menu layout: your order + which modules stay on screen (edited in Settings) ----------
  // front = ids of the (max 3) modules shown as circles. null = never chosen yet, so the default three are used.
  // Every other module is listed in Show More. (An old saved "hidden" list is ignored: nothing is hidden any more.)
  const MAXF = 3;
  const HOME = ['itemdock', 'travel', 'targets'];   // default on-screen modules
  SD.maxFront = MAXF;
  let LY = null;
  const layout0 = () => {
    if (!LY) {
      const v = SD.read(LAY, {}) || {};
      const ids = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string') : []);
      LY = { order: ids(v.order), front: Array.isArray(v.front) ? ids(v.front) : null };
    }
    return LY;
  };
  // every module except pinned ones, in menu order.
  // modules you never placed (new ones) come after the placed ones, in their default order.
  SD.ordered = () => {
    const ly = layout0();
    return SD.mods.map((m, i) => [m, i]).filter(x => !x[0].pinned)
      .sort((a, b) => {
        const ia = ly.order.indexOf(a[0].id), ib = ly.order.indexOf(b[0].id);
        if (ia > -1 && ib > -1) return ia - ib;
        if (ia > -1) return -1;
        if (ib > -1) return 1;
        return ((a[0].ord || 0) - (b[0].ord || 0)) || (a[1] - b[1]);
      }).map(x => x[0]);
  };
  // modules shown as circles (max 3), in menu order
  SD.front = () => {
    const ly = layout0(), ids = ly.front || HOME;
    return SD.ordered().filter(m => ids.indexOf(m.id) > -1).slice(0, MAXF);
  };
  // modules inside Show More, in menu order
  SD.more = () => {
    const f = SD.front().map(m => m.id);
    return SD.ordered().filter(m => f.indexOf(m.id) < 0);
  };
  SD.isFront = id => SD.front().some(m => m.id === id);
  // order / front = arrays of module ids (front: max 3). Ids of modules that are not loaded right now are kept as they were.
  SD.setLayout = (order, front) => {
    const ly = layout0();
    const here = id => SD.mods.some(m => m.id === id);
    LY = {
      order: order.concat(ly.order.filter(id => order.indexOf(id) < 0 && !here(id))),
      front: front.filter(here).slice(0, MAXF).concat((ly.front || []).filter(id => !here(id)))
    };
    SD.write(LAY, LY);
    SD.log('layout', 'on screen: ' + LY.front.join(', ') + ' | order: ' + LY.order.length + ' module(s)');
    if (stack) refreshCircles();
  };

  // ---------- page features: things that run ON a Torn page, outside the circles ----------
  // f = { id, label, group (category: filter chip and section title on the Settings > Features page; default "Other"),
  //       info (short explanation shown behind the "!" in Settings), where (page name, for humans),
  //       was (id of an older feature this one was split off from: until the user flips this switch itself it follows the old switch),
  //       match (RegExp on location.pathname | function(location) | string path prefix | omitted = every page),
  //       def (true = on until the user switches it off; default off), start(ctx) -> { stop() } }
  // ctx = { alive, every(fn, ms), after(fn, ms), css(text), on(target, type, fn, opts) }  - all of these are undone when the feature stops.
  // start() may throw to refuse (for example when an old standalone copy is still running); the message is shown as a toast.
  const FK = 'speedDial.features1';   // { id: true | false }
  const fon = new Map();              // running features: id -> { timers, styles, ons, inst }
  let FS = null;
  const fstate = () => FS || (FS = SD.read(FK, {}) || {});
  SD.features = [];
  const fget = id => SD.features.find(f => f.id === id);

  SD.featureOn = id => {
    const v = fstate()[id], f = fget(id);
    if (typeof v === 'boolean') return v;
    const w = f && f.was ? fstate()[f.was] : undefined;
    return typeof w === 'boolean' ? w : !!(f && f.def);
  };
  SD.featureFits = id => {
    const f = fget(id);
    if (!f) return false;
    const m = f.match;
    try {
      if (!m) return true;
      if (typeof m === 'function') return !!m(location);
      if (typeof m.test === 'function') return m.test(location.pathname);   // RegExp
      return location.pathname.indexOf(String(m)) === 0;
    } catch (e) { return false; }
  };
  SD.featureActive = id => fon.has(id);

  function fstop(id) {
    const me = fon.get(id);
    if (!me) return;
    fon.delete(id);
    me.timers.forEach(t => (t[0] === 'i' ? clearInterval(t[1]) : clearTimeout(t[1])));
    me.ons.forEach(o => { try { o[0].removeEventListener(o[1], o[2], o[3]); } catch (e) { SD.log('feature', id + ' could not remove a listener: ' + e.message, 'w'); } });
    const inst = me.inst;
    me.inst = null;
    if (inst && typeof inst.stop === 'function') { try { inst.stop(); } catch (e) { SD.log('feature', id + ' stop() threw: ' + e.message, 'e'); } }
    me.styles.forEach(st => st.remove());
    SD.log('feature', 'stop ' + id);
  }

  function fstart(f) {
    const me = { timers: [], styles: [], ons: [], inst: null };
    fon.set(f.id, me);
    const ok = () => fon.get(f.id) === me;
    const ctx = {
      get alive() { return ok(); },
      every: (fn, ms) => { if (!ok()) return 0; const id = setInterval(fn, ms); me.timers.push(['i', id]); return id; },
      after: (fn, ms) => { if (!ok()) return 0; const id = setTimeout(fn, ms); me.timers.push(['t', id]); return id; },
      css: text => { const st = document.createElement('style'); st.textContent = text; document.head.appendChild(st); me.styles.push(st); return st; },
      on: (t, type, fn, o) => { t.addEventListener(type, fn, o); me.ons.push([t, type, fn, o]); }
    };
    SD.log('feature', 'start ' + f.id);
    try { me.inst = f.start(ctx) || null; }
    catch (e) { fstop(f.id); SD.log('feature', f.id + ' refused/failed to start: ' + (e && e.message || e), 'w'); SD.toast(f.label + ': ' + (e && e.message || 'could not start')); }
  }

  // start or stop one feature so it matches "switched on AND on the right page"
  function fsync(f) {
    const want = SD.featureOn(f.id) && SD.featureFits(f.id);
    const run = fon.has(f.id);
    if (want && !run) fstart(f);
    else if (!want && run) fstop(f.id);
  }

  SD.feature = f => {
    if (!f || !f.id || typeof f.start !== 'function' || fget(f.id)) return;
    SD.features.push(f);
    if (SD.started) fsync(f);
  };
  SD.setFeature = (id, on) => {
    const f = fget(id);
    if (!f) return;
    fstate()[id] = !!on;
    SD.log('feature', id + ' switched ' + (on ? 'on' : 'off'));
    SD.write(FK, FS);
    fsync(f);
  };

  // ---------- hub UI ----------
  let root, fab, stack, wrap, P, menuOpen = false, WP = null;
  // idle look: after IDLE_MS without a touch the main circle turns see-through and slides partly off the screen edge (like a floating assistive button).
  // Any touch on Speed Dial brings it back. It never goes idle while the circles are fanned out.
  // The moment of the last touch is kept in sessionStorage (this tab only, a convenience, not saved data), so opening a new Torn page continues
  // the countdown, or starts already idle, instead of showing the full circle and fading it again on every page.
  let idleT = 0;
  const IK = 'speedDial.idleAt';
  const bump = () => { try { sessionStorage.setItem(IK, String(Date.now())); } catch (e) { /* only a convenience: without it the circle fades again on each page */ } };
  const wake = () => { clearTimeout(idleT); idleT = 0; if (fab) fab.classList.remove('idle'); };
  const arm = ms => {
    clearTimeout(idleT); idleT = 0;
    if (!IDLE_MS || !fab) return;
    idleT = setTimeout(() => { idleT = 0; if (!menuOpen && fab) fab.classList.add('idle'); }, typeof ms === 'number' ? ms : IDLE_MS);
  };
  // page load: carry on from the previous page's countdown
  const resumeIdle = () => {
    if (!IDLE_MS || !fab) return;
    let last = 0;
    try { last = +sessionStorage.getItem(IK) || 0; } catch (e) { /* no sessionStorage: behave like a fresh page */ }
    if (!last) bump();
    const left = last ? Math.min(IDLE_MS, IDLE_MS - (Date.now() - last)) : IDLE_MS;
    if (left > 0) return arm(left);
    fab.classList.add('idle', 'still');   // it was already idle on the previous page: start that way, without animating again
    requestAnimationFrame(() => requestAnimationFrame(() => { if (fab) fab.classList.remove('still'); }));
  };
  const circles = [];
  const wins = new Map();
  const zorder = [];
  const WIN = 'speedDial.win1';   // { moduleId: [x, y] }
  const WM = 4;
  const TBH = 34;   // title bar height (= --sd-h): the part of a window that always stays visible
  const NAVB = 0;   // extra px kept free at the bottom (navigation line); raise it if the title bar sinks under a bar

  const CSS = `
    #sdial{position:fixed;z-index:2147483647;font:13px/1.25 -apple-system,Roboto,sans-serif;-webkit-tap-highlight-color:transparent;
      --sd-bg:#1c1c1c;--sd-bg2:#242424;--sd-hov:#2e2e2e;--sd-line:#333;--sd-line2:#3a3a3a;
      --sd-text:#e6e6e6;--sd-text2:#d0d0d0;--sd-dim:#8a8a8a;
      --sd-red:#e5534b;--sd-redt:#f1807a;--sd-blue:#4a8fd9;--sd-bluet:#6fa8e8;--sd-yel:#d9a441;--sd-green:#85b200;
      --sd-h:34px;--sd-hi:36px;--sd-hl:38px;
      --st:var(--sd-text2)}
    #sdial *{box-sizing:border-box}
    #sdial svg{width:20px;height:20px;stroke:var(--sd-text2);fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #sdial button.sd-on.sd-on.sd-on{border-color:var(--sd-green);background:#25360f;color:#c6e66a}   /* triple class on purpose: must beat every module's own button rule */
    @keyframes sdspin{to{transform:rotate(360deg)}}
    #sdial .spin svg{animation:sdspin .8s linear infinite}
    #sdial .fab{position:relative;z-index:2000;touch-action:none;width:${FAB}px;height:${FAB}px;border-radius:50%;border:1px solid var(--sd-line2);background:var(--sd-bg);display:flex;align-items:center;justify-content:center;opacity:.85;box-shadow:0 2px 6px rgba(0,0,0,.4);padding:0;transition:opacity .25s,transform .25s}
    #sdial .fab.on{opacity:1;border-color:var(--sd-text2)}
    #sdial .fab.away{opacity:1;border-color:var(--sd-blue);box-shadow:0 0 0 2px rgba(74,143,217,.3),0 2px 6px rgba(0,0,0,.4)}
    #sdial .fab.hosp{opacity:1;border-color:var(--sd-yel);box-shadow:0 0 0 2px rgba(217,164,65,.3),0 2px 6px rgba(0,0,0,.4)}
    #sdial .fab.blk{opacity:1;border-color:var(--sd-red);box-shadow:0 0 0 2px rgba(229,83,75,.35),0 2px 6px rgba(0,0,0,.4)}
    #sdial .fab.idle{opacity:.4;transform:translateX(var(--sd-idle-x,0px))}   /* after the status looks above, so it also dims them */
    #sdial .fab.still{transition:none}
    #sdial .mod{position:absolute;z-index:2000;left:${OFF}px;width:${MOD}px;height:${MOD}px;border-radius:50%;border:1px solid var(--sd-line2);background:var(--sd-bg);display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.4);padding:0;opacity:0;transform:scale(.5);pointer-events:none;transition:opacity .12s,transform .12s}
    #sdial .stack.show .mod{opacity:1;transform:scale(1);pointer-events:auto}
    #sdial[data-st="away"]{--st:var(--sd-blue)}
    #sdial[data-st="hosp"]{--st:var(--sd-yel)}
    #sdial[data-st="blk"]{--st:var(--sd-red)}
    #sdial .mod.act{border-color:var(--st)}
    #sdial .mod:active{background:var(--sd-hov)}
    #sdial .mod.nw::before{content:'';position:absolute;top:-1px;right:-1px;width:6px;height:6px;border-radius:50%;background:var(--sd-red);border:1px solid var(--sd-bg);pointer-events:none}   /* Settings gear: What's new not opened yet */
    #sdial .mod.sub::after{content:'';position:absolute;top:-1px;right:-1px;width:6px;height:6px;border-radius:50%;background:var(--st);border:1px solid var(--sd-bg)}   /* every dot: 6px, same corner */
    #sdial .emo{font-size:18px;line-height:1;pointer-events:none}
    #sdial .lb{position:absolute;top:50%;left:${FAB}px;transform:translateY(-50%);white-space:nowrap;padding:3px 8px;border-radius:8px;background:var(--sd-bg);border:1px solid var(--sd-line);color:var(--sd-text);font-size:12px;pointer-events:none}
    #sdial.r .lb{left:auto;right:${FAB}px}
    #sdial.pnl .lb{display:none}
    #sdial .win{position:fixed;left:0;top:0;display:flex;flex-direction:column;overflow:hidden;background:var(--sd-bg);border:1px solid var(--st);border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.5);color:var(--sd-text);max-height:calc(100vh - 8px)}
    #sdial .win.mv{will-change:transform}
    #sdial[data-st="away"] .win{box-shadow:0 0 0 2px rgba(74,143,217,.3),0 6px 18px rgba(0,0,0,.5)}
    #sdial[data-st="hosp"] .win{box-shadow:0 0 0 2px rgba(217,164,65,.3),0 6px 18px rgba(0,0,0,.5)}
    #sdial[data-st="blk"] .win{box-shadow:0 0 0 2px rgba(229,83,75,.35),0 6px 18px rgba(0,0,0,.5)}
    #sdial .win .tb{flex:0 0 var(--sd-h);height:var(--sd-h);display:flex;align-items:center;padding:0 0 0 10px;background:var(--sd-bg2);border-bottom:1px solid #2c2c2c;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
    #sdial .win.mv .tb{cursor:grabbing}
    #sdial .win .tt{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--sd-text2);pointer-events:none}
    #sdial .win .cl{flex:0 0 44px;width:44px;height:var(--sd-h);border:0;background:none;color:var(--sd-text2);font-size:14px;padding:0}
    #sdial .win .cl:active{background:var(--sd-hov)}
    #sdial .win .bd{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y;padding:6px}
  `;

  let lastRing = null;
  function ring() {
    if (!fab) return;
    const d = D;
    const m = SD.mode(d);
    // one colour per situation: red = jail / federal, yellow = hospital (at home or abroad), blue = traveling / abroad
    const red = !!d && (d.state === 'Jail' || d.state === 'Federal');
    const hosp = !!d && d.state === 'Hospital';
    const away = !red && !hosp && (m === 'flying' || m === 'abroad');
    fab.classList.toggle('blk', red);
    fab.classList.toggle('hosp', hosp);
    fab.classList.toggle('away', away);
    root.dataset.st = red ? 'blk' : hosp ? 'hosp' : away ? 'away' : '';   // the window outline follows the main circle
    const now = root.dataset.st || 'none';
    if (now !== lastRing) { SD.log('ring', 'outline ' + (lastRing || '-') + ' -> ' + now + (d ? ' (state=' + d.state + ')' : ' (no data)')); lastRing = now; }
    if (!root.isConnected) SD.log('ring', 'WARNING: the Speed Dial element is not in the page any more', 'w');
  }

  function layout() {
    if (!root) return;
    P.x = Math.max(0, Math.min(P.x, innerWidth - FAB));
    P.y = Math.max(0, Math.min(P.y, innerHeight - FAB));
    root.style.left = P.x + 'px';
    root.style.top = P.y + 'px';
    const down = P.y < innerHeight / 2, right = P.x > innerWidth / 2;
    root.classList.toggle('r', right);
    root.style.setProperty('--sd-idle-x', Math.round(right ? innerWidth - P.x - FAB * (1 - IDLE_HIDE) : -(P.x + FAB * IDLE_HIDE)) + 'px');   // idle: IDLE_HIDE of the circle past the screen edge
    circles.forEach((c, i) => {
      const off = GAP * (i + 1);
      c.b.style.top = (OFF + (down ? off : -off)) + 'px';
    });
  }

  function addCircle(m) {
    const b = document.createElement('button');
    b.className = 'mod';
    b.setAttribute('aria-label', m.label);
    b.innerHTML = (m.emoji ? '<span class="emo"></span>' : '<svg viewBox="0 0 24 24">' + m.icon + '</svg>') + '<span class="lb"></span>';
    if (m.emoji) b.querySelector('.emo').textContent = m.emoji;
    b.querySelector('.lb').textContent = m.label;
    b.addEventListener('click', () => { if (m.href) SD.go(m.href); else pick(m); });
    stack.appendChild(b);
    circles.push({ m, b });
    layout();
  }

  // rebuild every circle in order (after a module is added or removed)
  function refreshCircles() {
    circles.splice(0).forEach(c => c.b.remove());
    SD.front()
      .concat(SD.mods.map((m, i) => [m, i]).filter(x => x[0].pinned)
        .sort((a, b) => ((a[0].ord || 0) - (b[0].ord || 0)) || (a[1] - b[1])).map(x => x[0]))
      .forEach(addCircle);
    markActive();
    layout();
  }

  SD.paintDots = () => { if (root) markActive(); };   // called by Settings when What's new was opened

  function markActive() {
    circles.forEach(c => c.b.classList.toggle('act', wins.has(c.m.id)));
    const sub = SD.more().some(m => wins.has(m.id));   // something that lives in Show More is open
    circles.forEach(c => c.b.classList.toggle('sub', !!c.m.more && sub));
    const nw = !!(SD.about && SD.about.unseen && SD.about.unseen());   // the gear gets the same red dot as the Settings menu button
    circles.forEach(c => c.b.classList.toggle('nw', nw && c.m.id === 'settings'));
    root.classList.toggle('pnl', wins.size > 0);
  }

  const winPos = () => WP || (WP = SD.read(WIN, {}) || {});
  const clampN = (v, a, b) => Math.max(a, Math.min(v, b));

  // show the window where it wants to be (px, py) but always fully on screen; h = known height (skips the layout read while dragging)
  function place(me, h) {
    const el = me.win, ww = Math.min(me.w, innerWidth - 2 * WM);
    if (h === undefined) {
      el.style.width = ww + 'px';
      el.style.maxHeight = (innerHeight - 2 * WM) + 'px';
      h = el.offsetHeight;
    }
    me.cx = Math.round(clampN(me.px, WM, Math.max(WM, innerWidth - ww - WM)));
    // the window may sink below the bottom edge: only its title bar must stay visible, above the navigation line
    me.cy = Math.round(clampN(me.py, WM, Math.max(WM, innerHeight - TBH - NAVB - WM)));
    el.style.transform = 'translate3d(' + me.cx + 'px,' + me.cy + 'px,0)';
  }

  function front(me) {
    const i = zorder.indexOf(me);
    if (i > -1 && i === zorder.length - 1) return;
    if (i > -1) zorder.splice(i, 1);
    zorder.push(me);
    zorder.forEach((w, k) => { w.win.style.zIndex = k + 1; });
  }

  // stop everything the window's module started and throw its DOM away
  function closeWin(id) {
    const me = wins.get(id);
    if (!me) return;
    wins.delete(id);
    const i = zorder.indexOf(me);
    if (i > -1) zorder.splice(i, 1);
    me.timers.forEach(t => (t[0] === 'i' ? clearInterval(t[1]) : clearTimeout(t[1])));
    me.timers = [];
    if (me.ro) me.ro.disconnect();
    const inst = me.inst;
    me.inst = null;
    if (inst && typeof inst.unmount === 'function') { try { inst.unmount(); } catch (e) { SD.log('win', id + ' unmount() threw: ' + e.message, 'e'); } }
    me.win.remove();
    SD.log('win', 'close ' + id);
    if (root) markActive();
  }

  // drag by the title bar only; a plain tap on the bar just raises the window
  function bindWin(me) {
    const el = me.win, tb = el.querySelector('.tb');
    el.addEventListener('pointerdown', () => front(me), true);
    el.querySelector('.cl').addEventListener('click', () => closeWin(me.m.id));
    let g = null;
    tb.addEventListener('pointerdown', e => {
      if (e.button > 0 || e.target.closest('.cl')) return;
      g = { sx: e.clientX, sy: e.clientY, ox: me.cx, oy: me.cy, h: el.offsetHeight, nx: me.cx, ny: me.cy, raf: 0, moved: false };
      try { tb.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone: the drag simply does not start */ }
    });
    tb.addEventListener('pointermove', e => {
      if (!g) return;
      const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
      if (!g.moved && Math.abs(dx) + Math.abs(dy) > 3) { g.moved = true; el.classList.add('mv'); }
      if (!g.moved) return;
      g.nx = g.ox + dx;
      g.ny = g.oy + dy;
      if (g.raf) return;
      const gg = g;   // one move per frame, no layout read
      g.raf = requestAnimationFrame(() => { gg.raf = 0; me.px = gg.nx; me.py = gg.ny; place(me, gg.h); });
    });
    const end = () => {
      if (!g) return;
      const gg = g;
      g = null;
      cancelAnimationFrame(gg.raf);
      el.classList.remove('mv');
      if (!gg.moved) return;
      me.px = gg.nx;
      me.py = gg.ny;
      place(me, gg.h);
      me.px = me.cx;
      me.py = me.cy;
      winPos()[me.m.id] = [me.cx, me.cy];
      SD.write(WIN, WP);
    };
    tb.addEventListener('pointerup', end);
    tb.addEventListener('pointercancel', end);
  }

  function openWin(m, arg) {
    const el = document.createElement('div');
    el.className = 'win';
    el.innerHTML = '<div class="tb"><span class="tt"></span><button class="cl" aria-label="Close">\u2715</button></div><div class="bd"><div></div></div>';
    el.querySelector('.tt').textContent = m.label;
    const inner = el.querySelector('.bd').firstChild;
    const me = { m, win: el, w: m.width || 220, px: 0, py: 0, cx: 0, cy: 0, timers: [], inst: null, ro: null };
    const sv = winPos()[m.id];
    const saved = Array.isArray(sv) && isFinite(sv[0]) && isFinite(sv[1]);
    me.px = saved ? +sv[0] : (P.x > innerWidth / 2 ? P.x - me.w - 8 : P.x + 48);
    me.py = saved ? +sv[1] : P.y;
    wins.set(m.id, me);
    wrap.appendChild(el);
    front(me);
    bindWin(me);
    markActive();
    const ctx = {
      el: inner,
      arg,   // whatever SD.open(id, arg) was called with (or undefined)
      get alive() { return wins.get(m.id) === me; },
      every: (fn, ms) => { if (wins.get(m.id) !== me) return 0; const id = setInterval(fn, ms); me.timers.push(['i', id]); return id; },
      after: (fn, ms) => { if (wins.get(m.id) !== me) return 0; const id = setTimeout(fn, ms); me.timers.push(['t', id]); return id; },
      setWidth: w => { me.w = w; place(me); },
      close: () => closeWin(m.id)
    };
    SD.log('win', 'open ' + m.id);
    try { me.inst = m.mount(ctx) || null; } catch (e) { inner.textContent = 'Error: ' + e.message; SD.log('win', m.id + ' mount() threw: ' + e.message + (e.stack ? ' | ' + String(e.stack).split('\n').slice(1, 3).join(' | ') : ''), 'e'); }
    if (wins.get(m.id) !== me) return;
    place(me);
    // two windows never start on exactly the same spot
    for (let i = 0; i < 12 && Array.from(wins.values()).some(o => o !== me && Math.abs(o.cx - me.cx) < 10 && Math.abs(o.cy - me.cy) < 10); i++) {
      me.px = me.cx + 24;
      me.py = me.cy + 28;
      if (me.px + el.offsetWidth > innerWidth - WM) me.px = WM;
      if (me.py + el.offsetHeight > innerHeight - WM) me.py = WM;
      place(me);
    }
    if (typeof ResizeObserver === 'function') {
      me.ro = new ResizeObserver(() => { if (wins.get(m.id) === me) place(me); });
      me.ro.observe(el);
    }
  }

  function showMenu(on) {
    menuOpen = on;
    stack.classList.toggle('show', on);
    fab.classList.toggle('on', on);
    bump();
    if (on) wake(); else arm();
  }
  function pick(m) {
    if (wins.has(m.id)) closeWin(m.id); else openWin(m);
  }
  // for modules that open other modules (Show More): open or close one window by module id
  // arg (optional) is handed to the module as ctx.arg; when given, an already open window is closed and opened again so it can start from it
  SD.open = (id, arg) => {
    const m = SD.mods.find(x => x.id === id);
    if (!m || m.href) return;
    if (wins.has(id)) { if (arg === undefined) return; closeWin(id); }
    openWin(m, arg);
  };
  SD.close = id => closeWin(id);
  SD.isOpen = id => wins.has(id);

  SD.start = function (opts) {
    if (SD.started) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => SD.start(opts)); return; }
    SD.started = true;
    KEY = String((opts && opts.apiKey) || '');
    SD.hasKey = !!KEY && KEY.indexOf('###') !== 0;
    P = Object.assign({ x: 8, y: 220 }, SD.read(POS, {}));

    SD.css('sd-core', CSS);
    root = document.createElement('div');
    root.id = 'sdial';
    root.innerHTML =
      '<button class="fab" aria-label="Speed Dial"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/></svg></button>' +
      '<div class="stack"></div><div class="wins"></div>';
    document.body.appendChild(root);
    // Torn's swipe handlers are kept away from our touches by the guard at the top of the loader/bundle (document-start)
    fab = root.querySelector('.fab');
    stack = root.querySelector('.stack');
    wrap = root.querySelector('.wins');
    refreshCircles();

    // any touch on Speed Dial (circle, fanned-out circles, windows) wakes the main circle; the idle countdown starts again when the finger lifts
    root.addEventListener('pointerdown', () => { bump(); wake(); }, true);
    root.addEventListener('pointerup', () => { bump(); arm(); }, true);
    root.addEventListener('pointercancel', () => { bump(); arm(); }, true);
    layout();
    resumeIdle();

    // drag + tap on the main circle
    let sx, sy, ox, oy, moved = false;
    fab.addEventListener('pointerdown', e => {
      sx = e.clientX; sy = e.clientY; ox = P.x; oy = P.y; moved = false;
      fab.setPointerCapture(e.pointerId);
    });
    fab.addEventListener('pointermove', e => {
      if (sx === undefined) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (moved) { P.x = ox + dx; P.y = oy + dy; layout(); }
    });
    fab.addEventListener('pointerup', () => {
      sx = undefined;
      if (moved) {
        P.x = P.x < innerWidth / 2 ? 8 : innerWidth - 48; // snap to nearest edge
        layout(); SD.write(POS, P);
      } else { layout(); showMenu(!menuOpen); }   // the windows stay open; only the circles fold away
    });
    const refit = () => { layout(); wins.forEach(w => place(w)); };
    addEventListener('resize', refit);
    addEventListener('orientationchange', () => setTimeout(refit, 300));

    // pakai status terakhir dari cache dulu supaya outline langsung muncul di tiap halaman,
    // lalu satu pengecekan ringan per page load untuk menyegarkannya
    SD.log('boot', 'start: key=' + (SD.hasKey ? 'yes' : 'NO') + ', native storage=' + (window.__sdStore && window.__sdStore.native ? 'yes' : 'no') + ', page=' + location.pathname, SD.hasKey ? 'i' : 'w');

    // for the Terminal only (events, no timers): page changes inside Torn, and the moment our element leaves or re-enters the page
    const nav = type => SD.log('nav', type + ' -> ' + location.pathname + location.hash + ' | speed dial ' + (root.isConnected ? 'in page' : 'MISSING'), root.isConnected ? 'i' : 'w');
    addEventListener('hashchange', () => nav('hashchange'));
    addEventListener('popstate', () => nav('popstate'));
    try {
      let was = true;
      new MutationObserver(() => {
        const now = root.isConnected;
        if (now !== was) { was = now; SD.log('ui', now ? 'Speed Dial is back in the page' : 'Speed Dial was REMOVED from the page', now ? 'i' : 'w'); }
      }).observe(document.body, { childList: true });
    } catch (e) { SD.log('ui', 'could not watch the page: ' + e.message, 'w'); }

    SD.peek();
    ring();
    SD.data(false, 5000);   // cached outline first, then a fresh check unless the cache is under 5s old

    // Live status (always on, no switch): keeps the circle colour current WITHOUT reloading the page. One light API call per POLL while the page is visible.
    // It looks again right when the current status should end (hospital / jail timer, flight landing), 1.5 s after any tap on the page
    // (attacking, travelling, using items change your status), and when you come back to the app or the connection returns.
    (function live() {
      if (!SD.hasKey) { SD.log('live', 'no API key: not watching', 'w'); return; }
      const POLL = 5000;         // ms between checks while nothing is about to change
      const MIN = 2500;          // never fetch more often than this (shared cache, API rate limit)
      const key = d => d ? d.state + '|' + (d.abroad ? 'abroad' : '') + '|' + d.dest : '-';
      const endsAt = d => !d ? 0 : (d.state === 'Traveling' && d.left) ? d.t + d.left * 1000 : (d.until ? d.until * 1000 : 0);
      const gap = () => {
        const x = endsAt(SD.peek()), now = Date.now();
        if (!x) return POLL;
        if (x > now) return Math.max(3000, Math.min(POLL, x - now + 1500));   // check right after it should end
        return now - x < 120000 ? 3000 : POLL;                                // just overdue: look again soon
      };
      let next = Date.now() + gap(), busy = false;
      const tick = async () => {
        if (busy || document.hidden || Date.now() < next) return;
        busy = true;
        const was = key(SD.peek());
        try { await SD.data(false, MIN); } finally { busy = false; }
        const now = key(SD.peek());
        if (now !== was) SD.log('live', 'status changed: ' + was + ' -> ' + now);
        next = Date.now() + (SD.error() ? (SD.errorCode() === 2 ? 600000 : 60000) : gap());   // back off on API errors (bad key: 10 min)
      };
      const wake = () => { next = 0; tick(); };
      setInterval(tick, 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
      addEventListener('pageshow', wake);
      addEventListener('focus', wake);
      addEventListener('online', wake);
      document.addEventListener('click', () => { if (!SD.error()) next = Math.min(next, Date.now() + 1500); }, { capture: true, passive: true });   // not while backing off after an API error
      SD.log('live', 'always on: every ' + POLL / 1000 + 's while the page is visible');
    })();

    SD.features.forEach(fsync);   // switched-on features whose page matches start now
  };
})();

} catch (e) { console.error('Speed Dial: core.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'core.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Item Dock v0.9.4
// Tap an item, confirm, and it is used in place. Own items show stock; faction armoury items do not.
// In Edit mode, drag the handle to reorder (the list scrolls by itself near its edges). A long list scrolls inside the panel. Nothing runs until the panel is opened, except on
// Torn's own Items page, where item counts are read from the page (live, no API cache).
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'itemDock.v2';   // same key as the standalone Item Dock, so your items carry over
  const LOW = 2;              // stock at or below this turns yellow
  const BLOCKED = ['Jail', 'Federal', 'Traveling'];
  const LABEL = { Hospital: 'In hospital', Jail: 'In jail', Federal: 'In federal jail', Traveling: 'Traveling', Abroad: 'Abroad' };
  const ID_KEYS = ['id', 'ID', 'item_id', 'itemID'];
  const QTY_KEYS = ['amount', 'available', 'quantity', 'qty'];

  const S = SD.read(LS, null) || { items: [] };
  if (!Array.isArray(S.items)) S.items = [];
  const save = () => SD.write(LS, S);

  let ui = null;              // helpers of the currently open panel (null while closed)
  let busy = false, lastExpiry = 0;
  const refresh = () => { if (ui) ui.fillList(); };

  // ---------- stock (own items only, loaded when the panel is opened) ----------
  // okCat = inventory categories that loaded fine (so "Out" is only trusted for those)
  // Torn caches /user/inventory for up to 1 hour per category, so right after you use an item the API
  // still reports the old number. We remember our own uses (adj) and keep showing them until the API
  // number changes (it has caught up) or the cache window has passed. Saved with SD.write (native storage) so a page
  // change does not bring the old number back.
  // Counts read from Torn's Items page are live, so they are stored with base = null: they stay until
  // the window passes (and are corrected by later uses), whatever the cached API says.
  const ADJK = 'itemDock.adj', ADJ_TTL = 65 * 60 * 1000;
  let adj = SD.read(ADJK, null) || {};
  const saveAdj = () => SD.write(ADJK, adj);
  const stock = { raw: null, own: null, t: 0, warned: false, okCat: {} };

  function tally(node, map) {
    if (Array.isArray(node)) { node.forEach(n => tally(n, map)); return map; }
    if (node && typeof node === 'object') {
      const idk = ID_KEYS.find(k => typeof node[k] === 'number' || /^\d+$/.test(node[k] || ''));
      const qk = QTY_KEYS.find(k => typeof node[k] === 'number');
      if (idk && qk) map[+node[idk]] = (map[+node[idk]] || 0) + node[qk];
      else Object.values(node).forEach(v => tally(v, map));
    }
    return map;
  }

  async function apiGet(url) {
    const m = tally(await SD.api(url), {});
    return Object.keys(m).length ? m : null;
  }

  // item catalog (one API call, kept in memory): used for item types and for the Add search
  let catalog = null;
  async function loadCatalog() {
    if (catalog) return catalog;
    const items = await SD.items();
    catalog = Object.entries(items).map(([id, v]) => ({ id: +id, name: v.name, type: v.type, l: String(v.name).toLowerCase() }));
    return catalog;
  }

  async function ensureTypes() {
    if (S.items.every(i => i.type)) return;
    const types = {};
    (await loadCatalog()).forEach(c => { types[c.id] = c.type; });
    S.items.forEach(i => { if (!i.type && types[i.id]) i.type = types[i.id]; });
    save();
  }

  function applyAdj() {
    if (!stock.raw) { stock.own = null; return; }
    stock.own = Object.assign({}, stock.raw);
    const now = Date.now();
    let dirty = false;
    Object.keys(adj).forEach(id => {
      const a = adj[id];
      if (now - a.t > ADJ_TTL || (a.base !== null && (stock.raw[id] || 0) !== a.base)) { delete adj[id]; dirty = true; }  // expired, or the API caught up
      else stock.own[id] = a.n;
    });
    if (dirty) saveAdj();
  }

  function bump(id, d) {
    if (!stock.raw) return;
    const n = Math.max(0, (stock.own[id] || 0) + d);
    adj[id] = { n, base: adj[id] ? adj[id].base : (stock.raw[id] || 0), t: Date.now() };
    stock.own[id] = n;
    saveAdj();
    refresh();
  }

  // stock count for an own item, or null when we do not reliably know it
  function qtyOf(it) {
    if (it.fac || !stock.own || !stock.okCat[it.type]) return null;
    return stock.own[it.id] || 0;
  }
  const outOf = it => qtyOf(it) === 0;

  async function loadStock(force) {
    if (!SD.hasKey || !S.items.length) return;
    if (!force && Date.now() - stock.t < 30000) return;
    stock.t = Date.now();
    const errs = [];
    try { await ensureTypes(); } catch (e) { errs.push('items: ' + e.message); }

    const own = S.items.filter(i => !i.fac && i.type);
    if (own.length) {
      const merged = {}, okCat = {};
      for (const cat of Array.from(new Set(own.map(i => i.type)))) {
        try {
          const m = await apiGet('https://api.torn.com/v2/user/inventory?cat=' + encodeURIComponent(cat));
          if (m) { Object.assign(merged, m); okCat[cat] = true; }
        } catch (e) { errs.push(cat + ': ' + e.message); }
      }
      stock.raw = Object.keys(merged).length ? merged : null;
      stock.okCat = stock.raw ? okCat : {};
      applyAdj();
    }
    refresh();
    if (errs.length && !stock.warned) { stock.warned = true; SD.toast('Stock unavailable (' + errs.join('; ') + ')'); }
  }

  // ---------- status (shared data, no polling of its own) ----------
  // Items cannot be used while Jail / Federal / Traveling, or in hospital while abroad.
  // Hospital at home is fine (medical items still work).
  const dd = () => SD.peek() || { state: 'Okay', until: 0, desc: '', abroad: false, cd: {}, t: 0 };
  const isBlocked = () => { const d = dd(); return BLOCKED.indexOf(d.state) > -1 || (d.state === 'Hospital' && d.abroad); };
  const stLabel = () => {
    const d = dd();
    if (d.state === 'Traveling' && d.desc) return d.desc;
    if (d.state === 'Hospital' && d.abroad) return 'In hospital abroad';
    return LABEL[d.state] || d.state;
  };

  // ---------- use item in place (one tap = one use, same request Torn itself sends) ----------
  async function go(it) {
    if (busy) return;
    if (isBlocked()) return SD.toast("Can't use items: " + stLabel());
    if (outOf(it)) return SD.toast(it.name + ' is out of stock');
    busy = true;
    SD.toast('Using ' + it.name + '...');
    try {
      const m = document.cookie.match(/(?:^|;\s*)rfc_v=([^;]+)/);
      const url = '/item.php' + (m ? '?rfcv=' + m[1] : '');
      const r = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body: it.fac ? 'step=useItem&fac=1&itemID=' + it.id : 'step=useItem&id=' + it.id + '&itemID=' + it.id
      });
      const t = await r.text();
      let msg = t, ok = r.ok;
      try {
        const j = JSON.parse(t);
        msg = j.text || j.msg || j.message || t;
        if (j.success === false || j.error) ok = false;
      } catch (e) { /* reply was not JSON: the raw text is used */ }
      msg = String(msg).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      SD.log('item', 'use ' + it.name + ' (id ' + it.id + ') HTTP ' + r.status + ' -> ' + (ok ? 'ok' : 'FAILED') + ': ' + msg.slice(0, 80), ok ? 'i' : 'w');
      SD.toast(msg ? msg.slice(0, 160) : 'Done');
      if (ok && !it.fac) bump(it.id, -1);                 // update the count right away
      SD.data(true).then(() => { if (ui) ui.status(); });  // fresh status + cooldowns
    } catch (e) {
      SD.log('item', 'use ' + it.name + ' threw: ' + e.message, 'e');
      SD.toast('Failed: ' + e.message);
    }
    busy = false;
  }

  // ---------- live counts from Torn's own Items page ----------
  // Only runs on /item.php. The page shows your real, current counts, so we copy them for the dock items.
  function readPageCounts() {
    const ids = {};
    S.items.forEach(i => { if (!i.fac) ids[String(i.id)] = true; });
    if (!Object.keys(ids).length) return 0;
    let changed = 0;
    const now = Date.now();
    document.querySelectorAll('li[data-item]').forEach(li => {
      const id = li.getAttribute('data-item');
      const q = li.querySelector('.qty');
      if (!ids[id] || !q) return;
      const v = parseInt(String(q.textContent).replace(/[^\d]/g, ''), 10);
      if (!(v >= 0)) return;
      const a = adj[id];
      if (a && a.base === null && a.n === v && now - a.t < 60000) return;
      if (!(a && a.base === null && a.n === v)) changed++;
      adj[id] = { n: v, base: null, t: now };
    });
    saveAdj();
    if (changed) { if (stock.raw) applyAdj(); refresh(); }
    return changed;
  }

  function startPageSync() {
    let timer = null;
    const run = () => {
      timer = null;
      const n = readPageCounts();
      if (n) SD.toast('Item Dock: synced ' + n + ' count' + (n > 1 ? 's' : '') + ' from your Items page');
    };
    const kick = () => { if (!timer) timer = setTimeout(run, 400); };
    const inList = node => { const t = node.nodeType === 1 ? node : node.parentElement; return !!(t && t.closest && t.closest('li[data-item]')); };
    new MutationObserver(recs => {
      for (const r of recs) {
        if (inList(r.target)) return kick();
        for (const n of r.addedNodes) {
          if (n.nodeType === 1 && ((n.matches && n.matches('li[data-item]')) || (n.querySelector && n.querySelector('li[data-item]')))) return kick();
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    kick();
  }
  if (/^\/item\.php/.test(location.pathname)) startPageSync();

  // ---------- panel (built only when opened) ----------
  const CSS = `
    #sdial .idock .banner{display:none;margin-bottom:6px;padding:8px 10px;border-radius:8px;background:#3a2f1a;border:1px solid #6b5522;color:#f0d9a0;font-size:12px;line-height:1.35;text-align:center;white-space:pre-line}
    #sdial .idock .banner.blk{background:#3a1f1d;border-color:#6b2c28;color:#f1b5b0}
    #sdial .idock .banner.away{background:#2a3140;border-color:#2d4a73;color:#a9c3e8}
    #sdial .idock .banner.show{display:block}
    #sdial .idock .list{max-height:48vh;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .idock.blocked .list{opacity:.45}
    #sdial .idock .cd{display:none;flex-wrap:wrap;gap:4px;margin-bottom:6px}
    #sdial .idock .chip{padding:3px 7px;border-radius:6px;background:var(--sd-bg2);border:1px solid var(--sd-line);color:var(--sd-text2);font-size:11px}
    #sdial .idock .ir{display:flex;align-items:center;min-height:40px;box-sizing:border-box;padding:6px 10px;border-radius:8px;color:var(--sd-text);margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid #4a8f4e;user-select:none;-webkit-user-select:none}
    #sdial .idock .ir:active{background:var(--sd-hov)}
    #sdial .idock .ir.out{border-left-color:var(--sd-red);cursor:not-allowed}
    #sdial .idock .ir.out:active{background:var(--sd-bg2)}
    #sdial .idock .ir.low{border-left-color:var(--sd-yel)}
    #sdial .idock .ir.fac{border-left-color:var(--sd-blue)}
    #sdial .idock .ir.low .qty{color:var(--sd-yel)}
    #sdial .idock .ir.drag{position:relative;z-index:5;background:var(--sd-line);box-shadow:0 4px 12px rgba(0,0,0,.55);opacity:1!important}
    #sdial .idock .ir .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .idock .ir .grip{display:none;align-items:center;justify-content:center;width:32px;height:40px;margin:0 2px 0 -8px;touch-action:none;cursor:grab}
    #sdial .idock .ir .grip svg{width:18px;height:18px;stroke:var(--sd-dim)}
    #sdial .idock.edit .ir .grip{display:flex}
    #sdial .idock .ir.drag .grip svg{stroke:var(--sd-text)}
    #sdial .idock .ir .x{display:none;width:28px;height:28px;margin-right:-6px;border:0;background:none;color:var(--sd-red);font-size:18px;padding:0}
    #sdial .idock.edit .ir .x{display:block}
    #sdial .idock .qty{margin-left:8px;color:var(--sd-dim);font-size:12px;white-space:nowrap}
    #sdial .idock .ir.out .qty{color:var(--sd-red)}
    #sdial .idock .tag{margin-left:6px;padding:1px 6px;border-radius:6px;background:#2d3b52;color:#9bb8e0;font-size:10px}
    #sdial .idock.asking .list,#sdial .idock.asking .foot{display:none}
    #sdial .idock .confirm{display:none;padding:8px 6px 4px;text-align:center;color:var(--sd-text)}
    #sdial .idock.asking .confirm{display:block}
    #sdial .idock .confirm .q{margin-bottom:10px;line-height:1.4}
    #sdial .idock .confirm .q b{display:block;font-size:14px;margin-top:2px}
    #sdial .idock .confirm .btns{display:flex;gap:6px}
    #sdial .idock .confirm button{flex:1;height:var(--sd-hl);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:13px}
    #sdial .idock .confirm button.ok{background:#2f6b34;border-color:#3f8a45;color:#fff}
    #sdial .idock .empty{color:var(--sd-dim);padding:10px;text-align:center}
    #sdial .idock .foot{display:flex;gap:6px;margin-top:4px;padding-top:6px;border-top:1px solid #2c2c2c}
    #sdial .idock .foot button{flex:1;height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0 4px}
    #sdial .idock .foot button:active{background:var(--sd-hov)}
    #sdial .idock .foot .ico{flex:0 0 44px}
    #sdial .idock .addv{display:none}
    #sdial .idock.adding .addv{display:block}
    #sdial .idock.adding .list,#sdial .idock.adding .foot,#sdial .idock.adding .banner,#sdial .idock.adding .cd{display:none!important}
    #sdial .idock .ah{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:var(--sd-text);font-size:13px}
    #sdial .idock .ah .back{flex:0 0 var(--sd-h);height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);display:flex;align-items:center;justify-content:center;padding:0}
    #sdial .idock .ah .back:active{background:var(--sd-hov)}
    #sdial .idock .sq{box-sizing:border-box;width:100%;height:var(--sd-hi);border-radius:8px;border:1px solid var(--sd-line2);background:var(--sd-bg2);color:var(--sd-text);font-size:16px;padding:0 10px;margin-bottom:6px;outline:none}
    #sdial .idock .sq:focus{border-color:var(--sd-blue)}
    #sdial .idock .seg{display:flex;gap:6px;margin-bottom:6px}
    #sdial .idock .seg button{flex:1;height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0}
    #sdial .idock .seg button.on{background:#2a3140;border-color:var(--sd-blue);color:#fff}
    #sdial .idock .res{max-height:38vh;overflow-y:auto;touch-action:pan-y}
    #sdial .idock .res .r{display:flex;align-items:center;gap:8px;min-height:44px;padding:4px 10px;border-radius:8px;margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid var(--sd-blue)}
    #sdial .idock .res .r:active{background:var(--sd-hov)}
    #sdial .idock .res .r.have{opacity:.5}
    #sdial .idock .res .t{flex:1;min-width:0}
    #sdial .idock .res .nm{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .idock .res .ty{display:block;color:var(--sd-dim);font-size:11px}
    #sdial .idock .res .pl{color:#7fd08a;font-size:18px;line-height:1}
    #sdial .idock .res .hint{color:var(--sd-dim);padding:12px 6px;text-align:center;font-size:12px}
  `;

  function mount(ctx) {
    SD.css('sd-itemdock', CSS);
    const el = ctx.el;
    el.className = 'idock';
    el.innerHTML =
      '<div class="banner"></div><div class="cd"></div>' +
      '<div class="confirm"><div class="q"></div><div class="btns"><button class="no">Cancel</button><button class="ok">Use</button></div></div>' +
      '<div class="addv">' +
        '<div class="ah"><button class="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><span>Add item</span></div>' +
        '<input class="sq" type="text" placeholder="Search item name" autocomplete="off" autocapitalize="off" spellcheck="false">' +
        '<div class="seg"><button class="s1 on">My items</button><button class="s2">Faction</button></div>' +
        '<div class="res"></div>' +
      '</div>' +
      '<div class="list"></div>' +
      '<div class="foot"><button class="add">Add</button><button class="edit">Edit</button><button class="sync ico" aria-label="Refresh">' + SD.icons.refresh + '</button></div>';
    const banner = el.querySelector('.banner');
    const cdEl = el.querySelector('.cd');
    const list = el.querySelector('.list');
    let pendingItem = null, drag = null;

    // ----- list -----
    function fillList() {
      if (drag) return;                 // a refresh must not wipe the row being dragged
      const keep = list.scrollTop;      // rebuilding the list must not jump it back to the top
      list.innerHTML = '';
      if (!S.items.length) {
        list.innerHTML = '<div class="empty">No items yet.<br>Tap Add.</div>';
        return;
      }
      S.items.forEach((it, idx) => {
        const row = document.createElement('div');
        row.className = 'ir';
        row.innerHTML = '<span class=\"grip\" aria-label=\"Drag to reorder\"><svg viewBox=\"0 0 24 24\"><line x1=\"5\" y1=\"8\" x2=\"19\" y2=\"8\"/><line x1=\"5\" y1=\"12\" x2=\"19\" y2=\"12\"/><line x1=\"5\" y1=\"16\" x2=\"19\" y2=\"16\"/></svg></span><span class="nm"></span><span class="qty"></span><button class="x" aria-label="Remove">\u00d7</button>';
        const n = qtyOf(it);
        if (n !== null) {
          row.querySelector('.qty').textContent = n === 0 ? 'Out' : '\u00d7' + n;
          if (n === 0) { row.classList.add('out'); row.style.opacity = '.6'; }
          else if (n <= LOW) row.classList.add('low');
        }
        row.querySelector('.nm').textContent = it.name;
        if (it.fac) {
          row.classList.add('fac');
          const tag = document.createElement('span');
          tag.className = 'tag';
          tag.textContent = 'Faction';
          row.querySelector('.nm').appendChild(tag);
        }
        row.addEventListener('click', e => {
          if (e.target.classList.contains('x')) {
            S.items.splice(idx, 1); save(); fillList();
          } else if (!el.classList.contains('edit')) {
            if (outOf(it)) return SD.toast(it.name + ' is out of stock');
            ask(it);
          }
        });
        row._it = it;
        bindDrag(row);
        list.appendChild(row);
      });
      list.scrollTop = keep;
    }

    // ----- drag the grip handle (edit mode only) to reorder; the list scrolls itself near its top/bottom edge -----
    function bindDrag(row) {
      const grip = row.querySelector('.grip');
      grip.addEventListener('pointerdown', e => {
        if (e.button > 0 || !el.classList.contains('edit')) return;
        e.preventDefault();
        drag = { row, startY: e.clientY, y: e.clientY, raf: 0 };
        try { grip.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone: the drag simply does not start */ }
        row.classList.add('drag');
        drag.raf = requestAnimationFrame(autoScroll);
      });
      grip.addEventListener('pointermove', e => { if (drag && drag.row === row) { drag.y = e.clientY; moveDrag(); } });
      grip.addEventListener('pointerup', endDrag);
      grip.addEventListener('pointercancel', endDrag);
    }

    function moveDrag() {
      const row = drag.row;
      const h = row.offsetHeight + 3;
      let dy = drag.y - drag.startY;
      while (dy > h / 2 && row.nextElementSibling) {
        list.insertBefore(row.nextElementSibling, row); drag.startY += h; dy -= h;
      }
      while (dy < -h / 2 && row.previousElementSibling) {
        list.insertBefore(row.previousElementSibling, row.nextSibling); drag.startY -= h; dy += h;   // move the neighbour, not the dragged row
      }
      row.style.transform = 'translateY(' + dy + 'px)';
    }

    const EDGE = 44;   // px from the list's top/bottom edge where scrolling starts
    function autoScroll() {
      if (!drag) return;
      if (!ctx.alive) { drag = null; return; }
      const r = list.getBoundingClientRect();
      let v = 0;
      if (drag.y < r.top + EDGE) v = -(2 + 10 * Math.min(1, (r.top + EDGE - drag.y) / EDGE));
      else if (drag.y > r.bottom - EDGE) v = 2 + 10 * Math.min(1, (drag.y - (r.bottom - EDGE)) / EDGE);
      if (v) {
        const before = list.scrollTop;
        list.scrollTop = before + v;
        const moved = list.scrollTop - before;
        if (moved) { drag.startY -= moved; moveDrag(); }   // the row keeps following the finger
      }
      drag.raf = requestAnimationFrame(autoScroll);
    }

    function endDrag() {
      if (!drag) return;
      cancelAnimationFrame(drag.raf);
      const order = Array.from(list.children).map(r => r._it).filter(Boolean);
      drag = null;
      if (order.length === S.items.length) { S.items = order; save(); }
      fillList();
    }

    // ----- confirm -----
    function ask(it) {
      if (isBlocked()) return SD.toast("Can't use items: " + stLabel());
      if (outOf(it)) return SD.toast(it.name + ' is out of stock');
      pendingItem = it;
      el.querySelector('.q').innerHTML = 'Use this item?<b></b>';
      const sq = qtyOf(it);
      el.querySelector('.q b').textContent = it.name + (it.fac ? ' (Faction armoury)' : '') + (sq !== null ? ' \u00b7 stock ' + sq : '');
      el.classList.add('asking');
    }
    function endAsk() { pendingItem = null; el.classList.remove('asking'); }
    el.querySelector('.no').addEventListener('click', endAsk);
    el.querySelector('.ok').addEventListener('click', () => {
      const it = pendingItem;
      endAsk();
      if (it) go(it);
    });

    // ----- status banner + cooldown chips -----
    function updateBanner() {
      const d = dd(), blk = isBlocked();
      if (d.state === 'Okay') { banner.classList.remove('show', 'blk', 'away'); return; }
      let txt = stLabel();
      if (d.until && d.state !== 'Hospital') {
        const s = d.until - Math.floor(Date.now() / 1000);
        if (s > 0) txt += ' \u00b7 ' + SD.durS(s) + ' left';
      }
      if (blk) txt += "\nItems can't be used right now";
      if (banner.textContent !== txt) banner.textContent = txt;
      banner.classList.add('show');
      // same colours as the main circle: red = jail / federal, yellow = hospital, blue = traveling / abroad (the text says when items are blocked)
      const red = d.state === 'Jail' || d.state === 'Federal', md = SD.mode(d);
      banner.classList.toggle('blk', red);
      banner.classList.toggle('away', !red && d.state !== 'Hospital' && (md === 'flying' || md === 'abroad'));
    }

    function renderCd() {
      const d = dd(), el2 = Math.floor((Date.now() - d.t) / 1000);
      const parts = [['Drug', 'drug'], ['Med', 'medical'], ['Boost', 'booster']].map(([l, k]) => {
        const s = ((d.cd || {})[k] || 0) - el2;
        return s > 0 ? '<span class="chip">' + l + ' ' + SD.durS(s) + '</span>' : '';
      }).join('');
      if (cdEl._h === parts) return;
      cdEl._h = parts;
      cdEl.innerHTML = parts;
      cdEl.style.display = parts ? 'flex' : 'none';
    }

    function status() {
      const blk = isBlocked();
      el.classList.toggle('blocked', blk);
      if (blk) endAsk();
      updateBanner();
      renderCd();
    }

    // ----- add item view (search the catalog, tap a result to add) -----
    const addv = el.querySelector('.addv'), qIn = addv.querySelector('.sq'), res = addv.querySelector('.res');
    let addFac = false, added = false;

    function renderRes() {
      if (!catalog) return;
      const q = qIn.value.trim().toLowerCase();
      if (q.length < 2) { res.innerHTML = '<div class="hint">Type at least 2 letters</div>'; return; }
      const words = q.split(/\s+/);
      const hits = catalog.filter(c => words.every(w => c.l.indexOf(w) > -1))
        .sort((a, b) => (b.l.indexOf(q) === 0) - (a.l.indexOf(q) === 0) || a.l.localeCompare(b.l))
        .slice(0, 25);
      if (!hits.length) { res.innerHTML = '<div class="hint">No item found</div>'; return; }
      res.innerHTML = '';
      hits.forEach(c => {
        const have = S.items.some(i => i.id === c.id && !!i.fac === addFac);
        const r = document.createElement('div');
        r.className = 'r' + (have ? ' have' : '');
        r.innerHTML = '<span class="t"><span class="nm"></span><span class="ty"></span></span><span class="pl"></span>';
        r.querySelector('.nm').textContent = c.name;
        r.querySelector('.ty').textContent = c.type || '';
        r.querySelector('.pl').textContent = have ? '\u2713' : '+';
        if (!have) {
          r.addEventListener('click', () => {
            S.items.push({ id: c.id, name: c.name, type: c.type, fac: addFac });
            save(); added = true;
            SD.toast('Added ' + c.name);
            renderRes();
          });
        }
        res.appendChild(r);
      });
    }

    async function openAdd() {
      if (!SD.hasKey) return SD.toast('No API key available');
      added = false;
      el.classList.add('adding');
      qIn.value = '';
      qIn.focus();
      if (!catalog) {
        res.innerHTML = '<div class="hint">Loading items...</div>';
        try { await loadCatalog(); }
        catch (e) { res.innerHTML = '<div class="hint">Could not load items (' + SD.esc(e.message) + ')</div>'; return; }
      }
      if (ctx.alive) renderRes();
    }

    function closeAdd() {
      el.classList.remove('adding');
      qIn.blur();
      fillList();
      if (added) loadStock(true);   // show stock for the new items
    }

    qIn.addEventListener('input', renderRes);
    addv.querySelector('.back').addEventListener('click', closeAdd);
    [['.s1', false], ['.s2', true]].forEach(([sel, fac]) => {
      addv.querySelector(sel).addEventListener('click', () => {
        addFac = fac;
        addv.querySelector('.s1').classList.toggle('on', !fac);
        addv.querySelector('.s2').classList.toggle('on', fac);
        renderRes();
      });
    });

    // ----- footer buttons -----
    const syncBtn = el.querySelector('.sync');
    syncBtn.addEventListener('click', () => {
      SD.spin(syncBtn, Promise.all([loadStock(true), SD.data(true).then(() => { if (ctx.alive) status(); })])).then(() => {
        if (!ctx.alive) return;
        SD.toast(Object.keys(adj).length ? 'Refreshed. Torn caches stock for up to 1h; open your Items page to sync live counts' : 'Refreshed');
      });
    });
    el.querySelector('.add').addEventListener('click', openAdd);
    el.querySelector('.edit').addEventListener('click', e => {
      SD.editBtn(e.currentTarget, el.classList.toggle('edit'));
    });

    // ----- go -----
    ui = { fillList, status, after: ctx.after };
    fillList();
    status();
    loadStock(false);
    SD.data(false).then(() => { if (ctx.alive) status(); });

    // live countdowns only while the panel is open
    ctx.every(() => {
      renderCd();
      const d = dd();
      if (d.state === 'Okay') return;
      updateBanner();
      // when the timer runs out, re-check the status (at most every 15s)
      if (d.until && Date.now() / 1000 >= d.until && Date.now() - lastExpiry > 15000) {
        lastExpiry = Date.now();
        SD.data(true).then(() => { if (ctx.alive) status(); });
      }
    }, 1000);

    return { unmount() { ui = null; } };
  }

  SD.register({
    id: 'itemdock',
    label: 'Item Dock',
    width: 200,
    // bag
    icon: '<path d="M5.6 8h12.8l1.5 10.6a2 2 0 0 1-2 2.4H6.1a2 2 0 0 1-2-2.4L5.6 8z"/><path d="M8.5 8V7a3.5 3.5 0 0 1 7 0v1"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/itemdock.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/itemdock.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Travel Helper v0.8.0
// One-way and round-trip flight time, the time you will be back, and warnings when your status,
// bars or cooldowns clash with the trip. The Stocks box shows foreign shop stock with profit
// (YATA first, Prometheus as fallback; profit is measured against the cheapest live item market listing of the best items, Torn's market value for the rest); sort by Profit, Value or Per hour (profit x carry / round trip), with your carry
// capacity and cash as settings (edit them from the trip plan). Tapping a country shows a trip plan (what to bring, profit, per hour) and offers "Go to travel agency", which only opens
// Torn's travel page (nothing on that page is read or clicked). Below level 15 the whole panel shows only a red notice.
// Nothing runs until the panel is opened.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'travelHelper.v1'; // same key as the standalone Travel Helper, so your settings carry over
  const S = Object.assign({ method: 0, book: false, stay: 0, sc: 'all', ss: 'profit', cap: 15, cash: 0 }, SD.read(LS, null) || {});
  S.stay = +S.stay || 0;   // from storage: must be a number (it is written into HTML below)
  S.cap = Math.floor(+S.cap) >= 1 ? Math.min(999, Math.floor(+S.cap)) : 15;   // items you can carry
  S.cash = +S.cash > 0 ? Math.round(+S.cash) : 0;                              // 0 = no cash limit
  if (!['profit', 'value', 'hour'].includes(S.ss)) S.ss = 'profit';
  const save = () => SD.write(LS, S);

  // flight times (minutes, one way) from the Torn wiki
  // a = without book, b = with "Mailing Yourself Abroad"; order: Standard, Airstrip, Private (WLT), Business
  const METHODS = ['Standard', 'Airstrip', 'Private', 'Business'];
  const STAYS = [0, 15, 30, 60, 120];
  const DEST = [
    { n: 'Mexico',         k: ['mexico'],               a: [26, 18, 13, 8],      b: [19, 14, 10, 6] },
    { n: 'Cayman Islands', k: ['cayman'],               a: [35, 25, 18, 11],     b: [26, 18, 13, 8] },
    { n: 'Canada',         k: ['canada'],               a: [41, 29, 20, 12],     b: [31, 22, 15, 9] },
    { n: 'Hawaii',         k: ['hawaii'],               a: [134, 94, 67, 40],    b: [100, 70, 50, 30] },
    { n: 'United Kingdom', k: ['united kingdom', 'uk'], a: [159, 111, 80, 48],   b: [119, 84, 60, 36] },
    { n: 'Argentina',      k: ['argentina'],            a: [167, 117, 83, 50],   b: [125, 87, 62, 37] },
    { n: 'Switzerland',    k: ['switzerland'],          a: [175, 123, 88, 53],   b: [132, 92, 66, 39] },
    { n: 'Japan',          k: ['japan'],                a: [225, 158, 113, 68],  b: [169, 118, 84, 51] },
    { n: 'China',          k: ['china'],                a: [242, 169, 121, 72],  b: [181, 127, 91, 54] },
    { n: 'UAE',            k: ['emirates', 'uae'],      a: [271, 190, 135, 81],  b: [203, 142, 102, 61] },
    { n: 'South Africa',   k: ['south africa'],         a: [297, 208, 149, 89],  b: [223, 156, 112, 67] }
  ];
  const oneWay = d => (S.book ? d.b : d.a)[S.method]; // minutes
  const findDest = name => {
    const s = String(name || '').toLowerCase();
    return DEST.find(d => d.k.some(k => s.includes(k)));
  };

  // ---------- foreign stocks ----------
  // YATA and Prometheus return the same shape: { stocks: { <code>: { update, stocks: [{ id, name, quantity, cost }] } }, timestamp }
  const CTRY = { mex: 'Mexico', cay: 'Cayman Islands', can: 'Canada', haw: 'Hawaii', uni: 'United Kingdom', arg: 'Argentina', swi: 'Switzerland', jap: 'Japan', chi: 'China', uae: 'UAE', sou: 'South Africa' };
  if (S.sc !== 'all' && !CTRY[S.sc]) S.sc = 'all';   // a stored country that no longer exists
  const SOURCES = [
    { n: 'YATA', u: 'https://yata.yt/api/v1/travel/export/' },
    { n: 'Prometheus', u: 'https://api.prombot.co.uk/api/travel' }
  ];
  const MVK = 'travelHelper.mv';          // cached market values: { t, v: { itemId: value } }
  const MV_TTL = 30 * 60 * 1000;
  const STK_TTL = 60 * 1000;
  const MVC = SD.read(MVK, null) || {};
  const mv = { t: MVC.t || 0, v: MVC.v || {}, err: '' };
  const stk = { rows: null, src: '', t: 0, ts: 0, note: '' };

  // live item market price (cheapest listing), memory only. Torn's "market value" moves slowly, so for the items that matter
  // (best profit first, LIVE_MAX per list) the cheapest real listing is used instead; everything else keeps the market value.
  const LIVE_TTL = 2 * 60 * 1000;     // a live price is reused for 2 minutes
  const LIVE_RETRY = 60 * 1000;       // after a failed try, wait this long before asking again
  const LIVE_MAX = 15;                // items priced live per list (1 API call each)
  const live = {};                    // itemId -> { p: cheapest listing, q: amount at that price, t }
  const liveTry = {};                 // itemId -> time of the last failed try
  let liveBusy = null, liveErr = '';
  const isLive = id => !!(live[id] && live[id].p > 0);
  const val = id => isLive(id) ? live[id].p : (mv.v[id] || 0);   // price that profit is measured against

  // PDA's own HTTP bridge (no CORS limits), plain fetch as a fallback; 12s timeout so the fallback source can kick in
  const http = url => new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), 12000);
    const ok = v => { clearTimeout(t); res(v); }, bad = e => { clearTimeout(t); rej(e); };
    if (typeof PDA_httpGet === 'function') {
      PDA_httpGet(url).then(r => (r && r.status >= 400) ? bad(new Error('HTTP ' + r.status)) : ok(r.responseText), bad);
    } else {
      fetch(url, { cache: 'no-store' }).then(r => r.ok ? r.text().then(ok, bad) : bad(new Error('HTTP ' + r.status)), bad);
    }
  });

  function parseStocks(j) {
    const st = j && j.stocks, rows = [];
    if (!st || typeof st !== 'object') throw new Error('bad data');
    let ts = +j.timestamp || 0;
    Object.keys(st).forEach(c => {
      const arr = st[c] && st[c].stocks;
      if (!Array.isArray(arr)) return;
      if (!j.timestamp && st[c].update > ts) ts = st[c].update;
      arr.forEach(i => {
        if (i && i.id && i.name) rows.push({ c, id: +i.id, name: String(i.name), q: +i.quantity || 0, cost: +i.cost || 0 });
      });
    });
    if (!rows.length) throw new Error('empty');
    return { rows, ts };
  }

  // first source that answers with usable data wins
  async function fetchStocks() {
    const failed = [];
    for (const s of SOURCES) {
      try {
        const r = parseStocks(JSON.parse(await http(s.u)));
        SD.log('travel', 'stocks from ' + s.n + ': ' + r.rows.length + ' row(s)');
        return { rows: r.rows, ts: r.ts, src: s.n, t: Date.now(), note: failed.join(', ') };
      } catch (e) { failed.push(s.n + ' failed (' + e.message + ')'); SD.log('travel', 'stocks source ' + s.n + ' failed: ' + e.message, 'w'); }
    }
    throw new Error(failed.join(', '));
  }

  async function loadMV(force) {
    if (!SD.hasKey) return;
    if (!force && mv.t && Date.now() - mv.t < MV_TTL) return;
    const items = await SD.items(force);
    const v = {};
    Object.keys(items).forEach(id => { const x = items[id]; if (x && x.market_value) v[id] = x.market_value; });
    mv.t = Date.now(); mv.v = v;
    SD.write(MVK, { t: mv.t, v });
  }

  // in-stock items of one country (or all) worth pricing live: best profit by market value first, each item once
  function liveIds(code) {
    if (!stk.rows) return [];
    const seen = new Set(), out = [];
    stk.rows.filter(r => r.q > 0 && mv.v[r.id] && (code === 'all' || r.c === code))
      .sort((a, b) => (mv.v[b.id] - b.cost) - (mv.v[a.id] - a.cost))
      .forEach(r => { if (!seen.has(r.id) && out.length < LIVE_MAX) { seen.add(r.id); out.push(r.id); } });
    return out;
  }
  const needsLive = id => { const n = Date.now(); return !(live[id] && n - live[id].t < LIVE_TTL) && !(liveTry[id] && n - liveTry[id] < LIVE_RETRY); };

  // cheapest item market listing per item, 4 requests at a time; force = ask again even when the saved price is young
  async function loadLive(ids, force) {
    if (!SD.hasKey) return;
    const todo = ids.filter(id => force || needsLive(id));
    if (!todo.length) return;
    let bad = 0, first = '', stop = false;
    for (let i = 0; i < todo.length && !stop; i += 4) {
      await Promise.all(todo.slice(i, i + 4).map(async id => {
        try {
          const j = await SD.api('https://api.torn.com/v2/market/' + id + '/itemmarket');
          const node = j && j.itemmarket;
          if (!node || !Array.isArray(node.listings)) throw new Error('item market reply not understood');
          let best = 0, q = 0;
          node.listings.forEach(l => {
            const p = +(l && (l.price != null ? l.price : l.cost)), a = +(l && l.amount) || 1;
            if (!(p > 0)) return;
            if (!best || p < best) { best = p; q = a; } else if (p === best) q += a;
          });
          live[id] = { p: best, q, t: Date.now() };   // best = 0 (no listings) falls back to the market value
          delete liveTry[id];
        } catch (e) {
          liveTry[id] = Date.now();
          bad++;
          first = first || (e && e.message) || 'error';
          if (e && e.api && e.code === 5) stop = true;   // too many requests: stop asking
          SD.log('travel', 'live price ' + id + ' failed: ' + ((e && e.message) || e), 'w');
        }
      }));
    }
    if (stop) todo.forEach(id => { if (!(live[id] && Date.now() - live[id].t < LIVE_TTL)) liveTry[id] = Date.now(); });   // not asked yet: no instant retry loop
    liveErr = bad ? 'Live prices: ' + bad + ' failed (' + first + ')' : '';
    SD.log('travel', 'live prices: ' + (todo.length - bad) + '/' + todo.length + ' ok');
  }
  // called while drawing: starts the missing prices once and redraws when they arrive (no loop: a finished try is not repeated for a while)
  function ensureLive(ids) {
    if (liveBusy || !SD.hasKey || !ids.some(needsLive)) return;
    liveBusy = loadLive(ids, false).catch(e => SD.log('travel', 'live prices failed: ' + ((e && e.message) || e), 'w')).finally(() => { liveBusy = null; ping(); });
    ping();   // shows "Pricing..."
  }

  const money = n => {
    const a = Math.abs(n), sg = n < 0 ? '-' : '';
    if (a >= 1e9) return sg + '$' + +(a / 1e9).toFixed(2) + 'b';
    if (a >= 1e6) return sg + '$' + +(a / 1e6).toFixed(2) + 'm';
    if (a >= 1e3) return sg + '$' + +(a / 1e3).toFixed(1) + 'k';
    return sg + '$' + Math.round(a);
  };

  // ---------- shared stock loading (list in the Stocks box and the trip plan under a country both read it) ----------
  let stkLoading = false, stkErr = '', stkP = null;
  const subs = new Set();   // open panels register a redraw here
  const ping = () => subs.forEach(f => { try { f(); } catch (e) { SD.log('travel', 'redraw failed: ' + e.message, 'w'); } });

  function loadStocks(force) {
    if (stkP) return stkP;
    if (!force && stk.rows && Date.now() - stk.t < STK_TTL) return Promise.resolve();
    stkLoading = true; stkErr = ''; ping();
    stkP = Promise.all([
      fetchStocks().then(v => v, e => { stkErr = 'Stocks unavailable: ' + e.message; return null; }),
      loadMV(force).catch(e => { stkErr = stkErr || 'Values: ' + e.message; })
    ]).then(async ([rs]) => {
      if (rs) Object.assign(stk, rs);
      if (stk.rows) {
        try { if (liveBusy) await liveBusy; await loadLive(liveIds(S.sc), !!force); }
        catch (e) { SD.log('travel', 'live prices failed: ' + ((e && e.message) || e), 'w'); }
      }
    }).finally(() => { stkLoading = false; stkP = null; ping(); });
    return stkP;
  }

  // ---------- trip maths ----------
  const CODES = Object.keys(CTRY);
  const destOf = code => DEST.find(d => d.n === CTRY[code]);
  const hours = d => (oneWay(d) * 2 + S.stay) / 60;                 // round trip incl. stay, in hours
  const afford = cost => {                                           // items you can carry, ignoring shop stock
    const byCash = S.cash > 0 && cost > 0 ? Math.floor(S.cash / cost) : Infinity;
    return Math.max(0, Math.min(S.cap, byCash));
  };
  const parseMoney = s => {                                          // "20m", "500k", "1.5b", "$2,000,000"
    const m = /^\s*\$?\s*([\d.,]+)\s*([kmb]?)\s*$/i.exec(String(s));
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, ''));
    if (!isFinite(n) || n < 0) return null;
    return Math.round(n * { '': 1, k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()]);
  };
  const fmtIn = n => !(n > 0) ? '' : n % 1e9 === 0 ? n / 1e9 + 'b' : n % 1e6 === 0 ? n / 1e6 + 'm' : n % 1e3 === 0 ? n / 1e3 + 'k' : String(n);

  // fills the carry capacity with the most profitable items that are in stock (and affordable) in one country
  function plan(d) {
    const code = CODES.find(c => CTRY[c] === d.n);
    const items = stk.rows.filter(r => r.c === code && r.q > 0)
      .map(r => ({ r, p: val(r.id) ? val(r.id) - r.cost : null }))
      .filter(x => x.p != null && x.p > 0)
      .sort((a, b) => b.p - a.p);
    let room = S.cap, cash = S.cash > 0 ? S.cash : Infinity, cost = 0, profit = 0, n = 0, cashLim = false;
    const picks = [];
    items.forEach(x => {
      if (room <= 0) return;
      const byCash = x.r.cost > 0 ? Math.floor(cash / x.r.cost) : Infinity;
      const k = Math.min(room, x.r.q, byCash);
      if (byCash < Math.min(room, x.r.q)) cashLim = true;
      if (k <= 0) return;
      picks.push({ name: x.r.name, k });
      room -= k; n += k; cost += k * x.r.cost; profit += k * x.p; cash -= k * x.r.cost;
    });
    return { picks, n, cost, profit, cashLim };
  }

  function planHtml(d) {
    const head = '<div class="tp">';
    const tail = '<button class="tset">Carry ' + S.cap + ' \u00b7 Cash ' + (S.cash ? money(S.cash) : 'no limit') + ' \u00b7 Edit</button></div>';
    if (!stk.rows) return head + '<div class="sub">' + SD.esc(stkLoading ? 'Loading stock...' : (stkErr || 'Stock not loaded')) + '</div></div>';
    if (!Object.keys(mv.v).length) return head + '<div class="sub">' + (SD.hasKey ? 'Values unavailable, no trip plan' : 'No API key: no trip plan') + '</div></div>';
    ensureLive(liveIds(CODES.find(c => CTRY[c] === d.n)));
    const pl = plan(d), h = hours(d);
    if (!pl.picks.length) return head + '<div class="sub">Nothing profitable in stock here</div>' + tail;
    const shown = pl.picks.slice(0, 3).map(x => SD.esc(x.name) + ' \u00d7' + x.k).join(' \u00b7 ') + (pl.picks.length > 3 ? ' +' + (pl.picks.length - 3) + ' more' : '');
    return head +
      '<div class="tr"><span>Bring</span><b>' + money(pl.cost) + '</b></div>' +
      '<div class="tr"><span>Profit</span><b class="up">+' + money(pl.profit) + '</b></div>' +
      '<div class="tr"><span>Per hour</span><b class="up">+' + money(pl.profit / h) + '/h</b></div>' +
      '<div class="pk2">' + shown + '</div>' +
      '<div class="sub">' + pl.n + '/' + S.cap + ' items' + (pl.n < S.cap ? (pl.cashLim ? ' \u00b7 limited by cash' : ' \u00b7 limited by stock') : '') + ' \u00b7 ticket not included</div>' +
      tail;
  }

  // ---------- pop-ups (same look as the Targets sort pop-up): the screen dims, one card, Cancel ----------
  let pop = null;
  const closePop = () => { if (pop) { pop.remove(); pop = null; } };
  function showPop(inner, onTap) {
    closePop();
    const t = document.createElement('div');
    t.className = 'tvpop';
    t.innerHTML = '<div class="tc" role="dialog">' + inner + '</div>';
    t.addEventListener('click', e => {
      if (e.target === t || e.target.closest('.cx')) { closePop(); return; }
      onTap(e);
    });
    (document.getElementById('sdial') || document.body).appendChild(t);
    pop = t;
    return t;
  }
  // opts: [{ k, l, d (small text under the label), r (right side), r2 (small text under r) }]
  function openPick(title, opts, cur, pick) {
    const t = showPop('<div class="th">' + SD.esc(title) + '</div><div class="tl">' +
      opts.map(o => '<button class="op' + (o.k === cur ? ' on' : '') + '" data-k="' + SD.esc(o.k) + '"><i></i><span>' + SD.esc(o.l) +
        (o.d ? '<small>' + SD.esc(o.d) + '</small>' : '') + '</span>' +
        (o.r ? '<em>' + SD.esc(o.r) + (o.r2 ? '<small>' + SD.esc(o.r2) + '</small>' : '') + '</em>' : '') + '</button>').join('') +
      '</div><button class="cx">Cancel</button>', e => {
      const op = e.target.closest('.op');
      if (op) { const k = op.dataset.k; closePop(); pick(k); }
    });
    const tl = t.querySelector('.tl'), on = t.querySelector('.op.on');
    if (tl && on) tl.scrollTop = Math.max(0, on.offsetTop - (tl.clientHeight - on.offsetHeight) / 2);
  }
  // carry capacity and cash: set once, used by Per hour and the trip plan
  function openTrip() {
    const t = showPop('<div class="th">Trip settings</div>' +
      '<label class="fld">Carry (items you can carry)<input class="ic" type="text" inputmode="numeric" autocomplete="off"></label>' +
      '<label class="fld">Cash to spend<input class="is" type="text" autocomplete="off" autocapitalize="off" placeholder="no limit, e.g. 20m"></label>' +
      '<div class="hint">Used for Per hour and the trip plan. Cash only limits how much the plan buys.</div>' +
      '<button class="ok">Save</button><button class="cx">Cancel</button>', e => {
      if (!e.target.closest('.ok')) return;
      const n = Math.floor(+String(t.querySelector('.ic').value).replace(/[^\d.]/g, ''));
      const sv = t.querySelector('.is').value.trim(), c = sv === '' ? 0 : parseMoney(sv);
      if (!(n >= 1 && n <= 999)) { SD.toast('Carry must be a whole number, 1 or more'); return; }
      if (c == null) { SD.toast('Cash: use a number like 20m or 500k'); return; }
      S.cap = n; S.cash = c; save(); closePop(); ping();
    });
    t.querySelector('.ic').value = String(S.cap);
    t.querySelector('.is').value = fmtIn(S.cash);
  }

  const SORTS = [
    { k: 'profit', l: 'Profit', d: 'Per item: market value minus cost' },
    { k: 'value',  l: 'Value',  d: 'Market value of the item' },
    { k: 'hour',   l: 'Per hour', d: 'Profit \u00d7 carry \u00f7 round trip time' }
  ];
  const ICON_CHEV = '<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg>';
  const ICON_SORT = '<svg viewBox="0 0 24 24"><path d="M8 5v14M8 5L5 8M8 5l3 3M16 19V5M16 19l-3-3M16 19l3-3"/></svg>';

  // builds the Stocks box inside the panel; returns { refresh(force), unmount() }
  function setupStocks(ctx, el) {
    const btn = el.querySelector('.skb'), box = el.querySelector('.skbox');
    box.innerHTML =
      '<div class="skh"><button class="skback" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><span>Stocks</span><button class="skr" aria-label="Refresh">' + SD.icons.refresh + '</button></div>' +
      '<div class="bar"><button class="pk pc"><span></span>' + ICON_CHEV + '</button><button class="pk ps"><span></span>' + ICON_SORT + '</button></div>' +
      '<div class="meta"></div><div class="skl"></div>';
    const meta = box.querySelector('.meta'), skl = box.querySelector('.skl');
    const pcB = box.querySelector('.pc'), psB = box.querySelector('.ps');
    let open = false;

    function render() {
      pcB.firstChild.textContent = S.sc === 'all' ? 'All countries' : (CTRY[S.sc] || 'All countries');
      psB.firstChild.textContent = (SORTS.find(s => s.k === S.ss) || SORTS[0]).l;
      const info = [];
      if (stkLoading) info.push('Loading...'); else if (liveBusy) info.push('Pricing...');
      if (stk.rows) {
        info.push(stk.src + (stk.ts ? ' \u00b7 updated ' + (Date.now() / 1000 - stk.ts < 90 ? 'just now' : SD.dur(Date.now() / 1000 - stk.ts) + ' ago') : ''));
        if (stk.note) info.push(stk.note);
      }
      if (stkErr) info.push(stkErr);
      if (liveErr) info.push(liveErr);
      if (stk.rows && !Object.keys(mv.v).length) info.push(SD.hasKey ? 'Values unavailable, profit hidden' : 'No API key: profit hidden');
      meta.textContent = info.join(' \u00b7 ');
      if (!stk.rows) { skl.innerHTML = ''; return; }

      const byValue = S.ss === 'value', byHour = S.ss === 'hour';
      ensureLive(liveIds(S.sc));
      let rows = stk.rows.filter(r => S.sc === 'all' || r.c === S.sc).map(r => {
        const v = val(r.id), p = v ? v - r.cost : null;
        const d = destOf(r.c), h = d ? hours(d) : 0, n = afford(r.cost);
        return { r, v, p, n, ph: (p != null && h > 0) ? p * n / h : null };   // Per hour ignores shop stock, so an empty shelf keeps its place
      });
      const key = x => byValue ? (x.v || null) : byHour ? x.ph : x.p;
      const num = x => { const k = key(x); return k == null ? -1e18 : k; };
      rows.sort((a, b) => num(b) - num(a));   // out-of-stock rows stay where they rank (just dimmed)
      const total = rows.length;
      rows = rows.slice(0, 60);

      skl.innerHTML = '';
      rows.forEach(x => {
        const d = document.createElement('div');
        const fig = byHour ? x.ph : x.p;
        const dir = fig == null ? '' : (fig >= 0 ? 'up' : 'dn');
        d.className = 'sk ' + dir + (x.r.q > 0 ? '' : ' out');
        d.innerHTML = '<div class="l1"><span class="nm">' + SD.esc(x.r.name) + '</span><span class="pf ' + dir + '">' +
          (fig == null ? '-' : (fig >= 0 ? '+' : '') + money(fig) + (byHour ? '/h' : '')) + '</span></div><div class="l2"></div>';
        d.querySelector('.l2').textContent = (S.sc === 'all' ? (CTRY[x.r.c] || x.r.c.toUpperCase()) + ' \u00b7 ' : '') +
          (x.r.q > 0 ? '\u00d7' + x.r.q.toLocaleString() : 'out of stock') +
          ' \u00b7 cost ' + money(x.r.cost) + (x.v ? ' \u00b7 ' + (isLive(x.r.id) ? 'market ' : 'value ') + money(x.v) : '') +
          (byHour && x.p != null && x.n > 0 ? ' \u00b7 ' + money(x.p * x.n) + '/trip' + (x.r.q > 0 && x.r.q < x.n ? ' (stock-limited)' : '') : '');
        skl.appendChild(d);
      });
      if (total > rows.length) {
        const n = document.createElement('div');
        n.className = 'meta'; n.style.textAlign = 'center';
        n.textContent = 'Top ' + rows.length + ' of ' + total + ' - pick a country to narrow down';
        skl.appendChild(n);
      }
    }

    pcB.addEventListener('click', () => {
      const now = Date.now();
      openPick('Country', [{ k: 'all', l: 'All countries' }].concat(CODES.map(c => {
        const d = destOf(c);
        return { k: c, l: CTRY[c], r: d ? SD.dur(oneWay(d) * 60) : '', r2: d ? 'arrive ' + SD.hhmm(now + oneWay(d) * 60000) : '' };
      })), S.sc, k => { S.sc = k; save(); render(); });
    });
    psB.addEventListener('click', () => {
      openPick('Sort by', SORTS, S.ss, k => { S.ss = k; save(); render(); ping(); });
    });
    const setOpen = on => {
      open = on;
      if (!on) closePop();
      el.classList.toggle('stk', on);
      if (ctx.setWidth) ctx.setWidth(on ? 300 : 230);
      if (on) { render(); loadStocks(false); }
    };
    btn.addEventListener('click', () => setOpen(true));
    box.querySelector('.skback').addEventListener('click', () => setOpen(false));
    const skr = box.querySelector('.skr');
    skr.addEventListener('click', () => {
      SD.spin(skr, loadStocks(true)).then(() => { if (ctx.alive) SD.toast('Stocks updated'); });
    });

    const redraw = () => { if (ctx.alive && open) render(); };
    subs.add(redraw);

    return {
      refresh: force => (open ? loadStocks(force) : Promise.resolve()),
      unmount() { subs.delete(redraw); closePop(); }
    };
  }

  let lastLoad = 0;
  const elapsed = () => { const d = SD.peek(); return d ? (Date.now() - d.t) / 1000 : 0; };

  // ---------- conflict checks ----------
  // secs = how long until you are back in Torn; depart = true when leaving from Torn now
  function warns(secs, depart) {
    const D = SD.peek(), w = [];
    if (!D) return w;
    const e = elapsed();
    if (depart && (D.state === 'Hospital' || D.state === 'Jail' || D.state === 'Federal')) {
      w.push(['bad', 'You are in ' + (D.state === 'Hospital' ? 'hospital' : 'jail') + " - you can't fly"]);
    }
    if (!depart && D.state === 'Hospital') {
      const left = D.until - Math.floor(Date.now() / 1000);
      w.push(['bad', 'In hospital abroad - you cannot fly back until released' + (left > 0 ? ' (' + SD.dur(left) + ')' : '')]);
    }
    [['energy', 'Energy'], ['nerve', 'Nerve']].forEach(([k, l]) => {
      const b = D[k];
      if (!b) return;
      const f = (b.fulltime || 0) - e;
      if (f > 0 && f < secs) w.push(['warn', l + ' will be full in ' + SD.dur(f) + ', before you are back']);
    });
    [['drug', 'Drug'], ['medical', 'Medical'], ['booster', 'Booster']].forEach(([k, l]) => {
      const r = ((D.cd || {})[k] || 0) - e;
      if (r > 0 && r < secs) w.push(['info', l + ' cooldown ends in ' + SD.dur(r) + ' (while you are away)']);
    });
    return w;
  }
  const warnHtml = w => w.map(x => '<div class="w ' + x[0] + '">' + SD.esc(x[1]) + '</div>').join('');

  const TRAVEL_URL = '/page.php?sid=travel';
  const MIN_LEVEL = 15;                        // Torn unlocks travelling at level 15
  const level = () => { const D = SD.peek(); return D && D.level ? D.level : 0; };   // 0 = unknown, never blocks
  const locked = () => { const l = level(); return l > 0 && l < MIN_LEVEL; };

  const CSS = `
    #sdial .trv .stat{margin-bottom:6px;padding:6px 10px;border-radius:8px;background:var(--sd-bg2);line-height:1.4}
    #sdial .trv .stat b{color:#fff}
    #sdial .trv .opts,#sdial .trv .foot{display:flex;gap:6px;margin-bottom:6px}
    #sdial .trv .foot{margin:6px 0 0;padding-top:6px;border-top:1px solid #2c2c2c}
    #sdial .trv button{flex:1;height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0 4px}
    #sdial .trv button:active{background:var(--sd-hov)}
    #sdial .trv .list{max-height:46vh;overflow-y:auto;touch-action:pan-y}
    #sdial .trv .cr{display:flex;align-items:center;min-height:34px;box-sizing:border-box;padding:6px 10px;border-radius:8px;margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid var(--st,#5a5a5a)}
    #sdial .trv .cr:active{background:var(--sd-hov)}
    #sdial .trv .cr.sel{background:#2a3140}
    #sdial .trv .cr .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .trv .cr .tm{color:var(--sd-text2);font-size:12px;white-space:nowrap}
    #sdial .trv .cr .tm i{font-style:normal;color:var(--sd-dim);margin-left:6px}
    #sdial .trv .dt{margin:0 0 6px;padding:8px 10px;border-radius:8px;background:#20242c;line-height:1.4}
    #sdial .trv .dt .sub{color:var(--sd-dim);font-size:11px;margin-bottom:4px}
    #sdial .trv .go{width:100%;flex:none;margin-top:6px;height:var(--sd-h);font-size:12px}
    #sdial .trv .go:disabled{opacity:.4}
    #sdial .trv .w{margin-top:4px;padding:5px 8px;border-radius:6px;font-size:12px}
    #sdial .trv .w.info{background:#26303f;color:#a9c3e8}
    #sdial .trv .w.warn{background:#3a2f1a;color:#f0d9a0}
    #sdial .trv .w.bad{background:#3a1f1d;color:#f1b5b0}
    #sdial .trv .foot .ico{flex:0 0 44px}
    #sdial .trv .skbox{display:none}
    #sdial .trv.stk .skbox{display:block}
    #sdial .trv.stk .main{display:none}
    #sdial .trv .skh{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:13px}
    #sdial .trv .skh span{flex:1}
    #sdial .trv .skh button{flex:0 0 36px;padding:0}
    #sdial .trv .skbox .bar{display:flex;gap:6px;margin-bottom:6px}
    #sdial .trv .skbox .meta{color:var(--sd-dim);font-size:11px;margin-bottom:5px;line-height:1.35}
    #sdial .trv .skbox .pk{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0;padding:0 10px;text-align:left;color:var(--sd-text)}
    #sdial .trv .skbox .pk span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .trv .skbox .pk svg{flex:0 0 14px;width:14px;height:14px}
    #sdial .trv .skbox .ps{flex:0 0 auto;min-width:104px}
    #sdial .trv .dt .tp{margin-top:6px;padding:6px 8px;border-radius:6px;background:#1a1e25;border:1px solid #2c3340}
    #sdial .trv .dt .tp .tr{display:flex;justify-content:space-between;gap:8px;font-size:12px;line-height:1.5}
    #sdial .trv .dt .tp .tr span{color:var(--sd-dim)}
    #sdial .trv .dt .tp .tr b{color:#fff;font-weight:600}
    #sdial .trv .dt .tp .tr b.up{color:#7fd08a}
    #sdial .trv .dt .tp .pk2{margin-top:3px;color:var(--sd-text2);font-size:11px;line-height:1.35}
    #sdial .trv .dt .tp .sub{margin:3px 0 0}
    #sdial .trv .dt .tp .tset{width:100%;flex:none;height:28px;margin-top:5px;font-size:11px;color:var(--sd-dim)}
    #sdial .tvpop{position:fixed;left:0;top:0;right:0;bottom:0;z-index:5000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)}
    #sdial .tvpop .tc{display:flex;flex-direction:column;width:100%;max-width:280px;max-height:calc(100vh - 32px);padding:12px;border-radius:14px;border:1px solid var(--st);background:var(--sd-bg);color:var(--sd-text);box-shadow:0 8px 24px rgba(0,0,0,.6)}
    #sdial .tvpop .th{flex:0 0 auto;padding:2px 4px 8px;font-size:14px;font-weight:700}
    #sdial .tvpop .tl{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;touch-action:pan-y}
    #sdial .tvpop .op{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;margin-top:4px;padding:6px 12px;border-radius:10px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text);font-size:14px;text-align:left}
    #sdial .tvpop .op:first-child{margin-top:0}
    #sdial .tvpop .op:active{background:var(--sd-hov)}
    #sdial .tvpop .op i{flex:0 0 16px;width:16px;height:16px;border-radius:50%;border:2px solid #5a5a5a}
    #sdial .tvpop .op.on{border-color:var(--sd-blue);background:#2a3140}
    #sdial .tvpop .op.on i{border-color:var(--sd-blue);background:radial-gradient(circle,var(--sd-blue) 0 40%,transparent 45%)}
    #sdial .tvpop .op span{flex:1;min-width:0}
    #sdial .tvpop .op small{display:block;margin-top:1px;color:var(--sd-dim);font-size:11px;line-height:1.3}
    #sdial .tvpop .op em{font-style:normal;color:var(--sd-text2);font-size:12px;white-space:nowrap;text-align:right;line-height:1.25}
    #sdial .tvpop .op em small{display:block;margin-top:1px;color:var(--sd-dim);font-size:11px}
    #sdial .tvpop .fld{display:block;margin-top:8px;color:var(--sd-dim);font-size:12px}
    #sdial .tvpop .fld input{display:block;width:100%;box-sizing:border-box;margin-top:4px;height:40px;border-radius:10px;border:1px solid var(--sd-line2);background:var(--sd-bg2);color:var(--sd-text);font-size:16px;padding:0 10px;outline:none}
    #sdial .tvpop .fld input:focus{border-color:var(--sd-blue)}
    #sdial .tvpop .hint{margin-top:8px;color:var(--sd-dim);font-size:11px;line-height:1.35}
    #sdial .tvpop .ok{flex:0 0 auto;width:100%;height:40px;margin-top:10px;border-radius:10px;border:1px solid var(--sd-blue);background:#2a3140;color:#fff;font-size:14px}
    #sdial .tvpop .ok:active{background:#33405a}
    #sdial .tvpop .cx{flex:0 0 auto;width:100%;height:38px;margin-top:8px;border-radius:10px;border:1px solid var(--sd-line);background:none;color:var(--sd-text2);font-size:13px}
    #sdial .tvpop .cx:active{background:var(--sd-hov)}
    #sdial .trv .skl{max-height:52vh;overflow-y:auto;touch-action:pan-y}
    #sdial .trv .sk{padding:6px 10px;border-radius:8px;margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid #555}
    #sdial .trv .sk.up{border-left-color:#4a8f4e}
    #sdial .trv .sk.dn{border-left-color:var(--sd-red)}
    #sdial .trv .sk.out{opacity:.5}
    #sdial .trv .sk .l1{display:flex;align-items:center;gap:8px}
    #sdial .trv .sk .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .trv .sk .pf{font-weight:600;white-space:nowrap;color:var(--sd-dim)}
    #sdial .trv .sk .pf.up{color:#7fd08a}
    #sdial .trv .sk .pf.dn{color:var(--sd-redt)}
    #sdial .trv .sk .l2{color:var(--sd-dim);font-size:11px;margin-top:1px}
  `;

  function build(ctx) {
    const el = ctx.el;
    el.className = 'trv';
    el.innerHTML =
      '<div class="main"><div class="stat"></div>' +
      '<div class="opts"><button class="m"></button><button class="bk"></button><button class="st"></button></div>' +
      '<div class="list"></div>' +
      '<div class="foot"><button class="skb">Stocks</button><button class="sync ico" aria-label="Refresh">' + SD.icons.refresh + '</button></div></div>' +
      '<div class="skbox"></div>';
    const statEl = el.querySelector('.stat');
    const list = el.querySelector('.list');
    const bM = el.querySelector('.m'), bBk = el.querySelector('.bk'), bSt = el.querySelector('.st');
    let sel = -1;
    const put = (e, h) => { if (e._h !== h) { e._h = h; e.innerHTML = h; } };   // skip identical writes (the clock ticks every second)

    const mode = () => SD.mode(SD.peek());

    function load(force) {
      lastLoad = Date.now();
      return SD.data(force).then(() => { if (ctx.alive) renderAll(); });
    }

    function renderOpts() {
      bM.textContent = METHODS[S.method];
      bBk.textContent = 'Book: ' + (S.book ? 'on' : 'off');
      bSt.textContent = 'Stay ' + S.stay + 'm';
    }

    function renderStat() {
      const D = SD.peek();
      if (!SD.hasKey) { statEl._h = null; statEl.textContent = 'No API key available.'; return; }
      if (SD.error() && !D) { statEl._h = null; statEl.textContent = SD.error(); return; }
      if (!D) { statEl._h = null; statEl.textContent = 'Loading...'; return; }
      const m = mode(), e = elapsed(), now = Date.now();
      if (m === 'home') {
        put(statEl, 'In Torn \u00b7 <b>' + SD.esc(D.state) + '</b>');
        return;
      }
      if (m === 'flying') {
        const dest = String(D.dest || ''), toTorn = dest.toLowerCase() === 'torn' || !dest;
        const left = Math.max(0, D.left - e);
        let html = (toTorn ? 'Returning to Torn' : 'Flying to <b>' + SD.esc(dest) + '</b>') +
          '<br>Lands \u2248 <b>' + SD.hhmm(now + left * 1000) + '</b> (' + SD.dur(left) + ' left)';
        let secs = left;
        if (!toTorn) {
          const d = findDest(dest);
          if (d) {
            secs += S.stay * 60 + oneWay(d) * 60;
            html += '<br>Back in Torn \u2248 <b>' + SD.hhmm(now + secs * 1000) + '</b>';
          }
        }
        put(statEl, html + warnHtml(warns(secs, false)));
        return;
      }
      // abroad
      const dest = String(D.dest || 'abroad'), d = findDest(dest);
      let html = 'Abroad: <b>' + SD.esc(dest) + '</b>';
      let secs = 0;
      if (d) {
        secs = oneWay(d) * 60;
        html += '<br>Return flight <b>' + SD.dur(secs) + '</b> \u00b7 back \u2248 <b>' + SD.hhmm(now + secs * 1000) + '</b>';
      }
      put(statEl, html + warnHtml(warns(secs, false)));
    }

    function detailHtml(d) {
      const secs = oneWay(d) * 120 + S.stay * 60;
      const one = oneWay(d) * 60, now = Date.now();
      let h = '<div>Arrive \u2248 <b>' + SD.hhmm(now + one * 1000) + '</b> \u00b7 ' + SD.dur(one) + ' flight</div>' +
        '<div>Round trip <b>' + SD.dur(secs) + '</b> \u00b7 back \u2248 <b>' + SD.hhmm(now + secs * 1000) + '</b></div>' +
        '<div class="sub">' + (S.stay ? 'incl. ' + S.stay + 'm stay \u00b7 ' : '') + '\u00b13% flight variance</div>';
      h += planHtml(d);
      h += SD.peek() ? warnHtml(warns(secs, true)) : '<div class="w info">Status and cooldown checks need the API</div>';
      return h;
    }

    function renderDetail() {
      const x = list.querySelector('.dtx');
      if (!x || sel < 0) return;
      put(x, detailHtml(DEST[sel]));
      const go = list.querySelector('.go');
      if (go) go.disabled = !!x.querySelector('.w.bad');
    }

    function renderList() {
      const m = mode();
      if (m === 'flying' || m === 'abroad') { list.style.display = 'none'; return; }
      list.style.display = 'block';
      list.innerHTML = '';
      DEST.forEach((d, i) => {
        const row = document.createElement('div');
        row.className = 'cr' + (i === sel ? ' sel' : '');
        const one = oneWay(d) * 60, rt = one * 2 + S.stay * 60;
        row.innerHTML = '<span class="nm">' + SD.esc(d.n) + '</span><span class="tm">' + SD.dur(one) + '<i>\u21c4 ' + SD.dur(rt) + '</i></span>';
        row.addEventListener('click', () => { sel = (sel === i ? -1 : i); if (sel >= 0) loadStocks(false); renderList(); });
        list.appendChild(row);
        if (i === sel) {
          const box = document.createElement('div');
          box.className = 'dt';
          box.innerHTML = '<div class="dtx">' + detailHtml(d) + '</div><button class="go">Go to travel agency</button>';
          box.querySelector('.go').addEventListener('click', () => { location.href = TRAVEL_URL; });
          list.appendChild(box);
          box.querySelector('.go').disabled = !!box.querySelector('.w.bad');
        }
      });
    }

    function renderAll() { renderOpts(); renderStat(); renderList(); }

    bM.addEventListener('click', () => { S.method = (S.method + 1) % METHODS.length; save(); renderAll(); });
    bBk.addEventListener('click', () => { S.book = !S.book; save(); renderAll(); });
    bSt.addEventListener('click', () => { S.stay = STAYS[(STAYS.indexOf(S.stay) + 1) % STAYS.length]; save(); renderAll(); });
    const stocksUI = setupStocks(ctx, el);
    list.addEventListener('click', e => { if (e.target.closest('.tset')) openTrip(); });
    const sub = () => { if (ctx.alive) renderDetail(); };
    subs.add(sub);
    const syncBtn = el.querySelector('.sync');
    syncBtn.addEventListener('click', () => {
      SD.spin(syncBtn, Promise.all([load(true), stocksUI.refresh(true)])).then(() => { if (ctx.alive) SD.toast('Updated'); });
    });

    renderAll();
    load(false);

    // live clock only while the panel is open
    ctx.every(() => {
      renderStat();
      renderDetail();
      // flight just ended: refresh the status (at most every 15s)
      const D = SD.peek();
      if (D && mode() === 'flying' && D.left - elapsed() <= 0 && Date.now() - lastLoad > 15000) load(true);
    }, 1000);

    return { unmount() { subs.delete(sub); stocksUI.unmount(); closePop(); } };
  }

  // the circle stays tappable below level 15: the panel then shows only a red notice
  function mount(ctx) {
    SD.css('sd-travel', CSS);
    const el = ctx.el;
    el.className = 'trv';
    const gate = () => {
      if (!locked()) return false;
      el.innerHTML = '<div class="w bad">Travel unlocks at level ' + MIN_LEVEL + ' (you are level ' + level() + ')</div>';
      return true;
    };
    if (gate()) return;
    let inst = null;
    const wrap = { unmount() { if (inst) { inst.unmount(); inst = null; } } };
    if (SD.hasKey && !SD.peek()) {   // level not known yet: wait for the status check
      el.textContent = 'Loading...';
      SD.data(false).then(() => { if (ctx.alive && !gate()) inst = build(ctx); });
      return wrap;
    }
    inst = build(ctx);
    return wrap;
  }

  SD.register({
    id: 'travel',
    label: 'Travel Helper',
    width: 230,
    // airplane
    icon: '<path d="M12 2.5c.9 0 1.5.9 1.5 2V9l7 4.5v2l-7-2v3.5l2 1.5V21l-3.5-1-3.5 1v-1.5l2-1.5V13.5l-7 2v-2L10.5 9V4.5c0-1.1.6-2 1.5-2z"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/travelhelper.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/travelhelper.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Targets v0.6.3
// Bottom bar: Add | Edit | Filter | Refresh. Add opens its own view (like Item Dock) with a search box: digits / profile link = ID,
// anything else = name search with a pick list. Filter opens a pop-up (screen dimmed) to pick the order: Sort by Default (as added), A-Z, or Time (Okay first, then the shortest cooldown).
// Each row shows name, ID (dark grey) with the player's level, and status with a live cooldown (Okay green, Hospital, Jail, ...).
// Tap a row to see the status details (for example who put them in hospital). The name is plain text (no link); nothing opens a profile.
// Each row has a single thin-sword Attack button (plain, follows the row background, grey outline): one tap opens that player's attack page (page.php?sid=attack). It is dimmed while the
// target is not Okay (hospital, jail, traveling...) but still works, and it is hidden in Edit mode so it cannot be hit by mistake.
// Refresh reloads only the targets on screen and can be used once every 30 seconds (also after closing and reopening the window).
// Auto-refresh: the targets on screen are also refreshed when the window opens, when you change page and when you change the sort.
// It only loads targets whose data is older than 30 seconds, does not start the Refresh button cooldown and stays silent unless something fails.
// From 15 targets on, the list switches to pages (15 per page, arrows with "page / total" in the middle) instead of scrolling,
// and Refresh only asks for the current page, so the number of API requests stays small.
// Nothing runs while the window is closed.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.targets1';   // { list: [{ id, name, st }], rt: last refresh (ms) }
  const PER = 15;                    // targets per page; from this many targets on, pages replace scrolling
  const MAX = 150;                   // most targets you can save
  const COOL = 30000;                // Refresh button cooldown (also the age after which auto-refresh reloads a target)
  const BATCH = 5;                   // parallel requests while refreshing

  const S = SD.read(LS, null) || {};
  if (!Array.isArray(S.list)) S.list = [];
  // numbers stay numbers, so a hand-edited or pasted backup can never put markup into the list HTML
  S.list = S.list.filter(t => t && Number.isInteger(+t.id) && +t.id > 0).map(t => { t.id = +t.id; t.lv = +t.lv || 0; t.name = String(t.name == null ? '' : t.name); return t; });
  if (typeof S.rt !== 'number') S.rt = 0;
  const save = () => SD.write(LS, S);

  const strip = s => String(s || '').replace(/<[^>]*>/g, '').trim();
  const COLOR = { Okay: '#7fd08a', Hospital: '#d9a441', Jail: '#f1807a', Federal: '#f1807a', Traveling: '#6fa8e8', Abroad: '#6fa8e8', Fallen: '#8a8a8a' };
  const colorOf = s => COLOR[s] || '#cfcfcf';

  // one profile request -> { name, st }
  async function pull(id) {
    const j = await SD.api('https://api.torn.com/user/' + id + '?selections=profile');
    const s = j.status || {};
    return {
      name: String(j.name || ('#' + id)),
      lv: typeof j.level === 'number' ? j.level : 0,
      st: { state: s.state || 'Okay', desc: strip(s.description), det: strip(s.details), until: s.until || 0, t: Date.now() }
    };
  }

  // ---- name search (Torn API v2 user/search, flagged Unstable by Torn) ----
  // The name filter syntax could not be checked against Torn's docs, and a wrong one is NOT an error: the API just ignores it
  // and returns unrelated players. So every result is checked against what you typed, and a try only counts when it gives matches.
  // Each try = the query string part for the typed name. The first one that works is remembered (S.nt) and used first next time.
  const NAME_TRIES = [
    q => 'filters=' + encodeURIComponent('name:=:' + q),
    q => 'filters=' + encodeURIComponent('name:like:' + q),
    q => 'filters=' + encodeURIComponent('name:contains:' + q),
    q => 'name=' + encodeURIComponent(q)
  ];
  const arr = j => {   // first list of objects in the response, whatever the key is called
    if (Array.isArray(j)) return j;
    for (const v of Object.values(j || {})) {
      if (Array.isArray(v) && (!v.length || typeof v[0] === 'object')) return v;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const o = Object.values(v);
        if (o.length && typeof o[0] === 'object' && o[0] && (o[0].name || o[0].id || o[0].player_id)) return o;
      }
    }
    return [];
  };
  async function findName(q) {
    const low = q.toLowerCase();
    const order = NAME_TRIES.map((t, i) => i);
    if (typeof S.nt === 'number' && S.nt >= 0 && S.nt < order.length) order.unshift(order.splice(S.nt, 1)[0]);
    let err = null, ok = false, empty = false, junk = false;
    for (const i of order) {
      try {
        const j = await SD.api('https://api.torn.com/v2/user/search?' + NAME_TRIES[i](q));
        ok = true;
        const all = arr(j).map(o => ({ id: +(o.id || o.player_id || o.user_id || 0), name: String(o.name || ''), level: o.level || 0 })).filter(o => o.id && o.name);
        const hit = all.filter(o => o.name.toLowerCase().indexOf(low) > -1).slice(0, 15);
        if (hit.length) { if (S.nt !== i) { S.nt = i; save(); } return hit; }
        if (all.length) junk = true; else empty = true;   // unrelated players = filter ignored; nobody = filter works
      } catch (e) { err = e; SD.log('targets', 'name search attempt ' + i + ' failed: ' + e.message, 'w'); }
    }
    if (!ok) throw err || new Error('search failed');
    if (empty) return [];
    if (junk) throw new Error('the API ignored the name filter');
    return [];
  }

  // what to show right now: the saved status, but once the cooldown has run out it counts as Okay
  function view(st) {
    if (!st) return { label: '...', color: '#8a8a8a', rem: 0 };
    const rem = st.until ? st.until - Date.now() / 1000 : 0;
    if (st.state !== 'Okay' && st.until && rem <= 0) return { label: 'Okay', color: COLOR.Okay, rem: 0 };
    return { label: st.state, color: colorOf(st.state), rem: Math.max(0, rem) };
  }

  const CSS = `
    #sdial .tg button{height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0 10px}
    #sdial .tg button:active{background:var(--sd-hov)}
    #sdial .tg button:disabled{opacity:.4}
    #sdial .tg input{flex:1;min-width:0;height:var(--sd-hi);border-radius:8px;border:1px solid var(--sd-line2);background:var(--sd-bg2);color:var(--sd-text);font-size:16px;padding:0 10px;outline:none}
    #sdial .tg input:focus{border-color:var(--sd-blue)}
    #sdial .tg .addv{display:none}
    #sdial .tg.adding .addv{display:block}
    #sdial .tg.adding .main{display:none}
    #sdial .tg .ah{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:var(--sd-text);font-size:13px}
    #sdial .tg .ah .back{flex:0 0 36px;width:36px;padding:0;display:flex;align-items:center;justify-content:center}
    #sdial .tg .ad{display:flex;gap:6px;margin-bottom:6px}
    #sdial .tg .ad .go{flex:0 0 auto;height:var(--sd-hi);padding:0 14px}
    #sdial .tg .res{max-height:44vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .tg .res .r{display:flex;align-items:center;gap:8px;min-height:44px;padding:4px 10px;border-radius:8px;margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid var(--sd-blue)}
    #sdial .tg .res .r:active{background:var(--sd-hov)}
    #sdial .tg .res .r.have{opacity:.5}
    #sdial .tg .res .lv{flex:0 0 auto;color:var(--sd-dim);font-size:11px}
    #sdial .tg .res .pl{flex:0 0 18px;text-align:center;color:#7fd08a;font-size:18px;line-height:1}
    #sdial .tg .res .hint{color:var(--sd-dim);padding:12px 6px;text-align:center;font-size:12px;line-height:1.4}
    #sdial .tg .lst{max-height:46vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .tg .em{padding:14px 6px;text-align:center;color:var(--sd-dim);font-size:12px;line-height:1.4}
    #sdial .tg .tr{margin-bottom:3px;padding:5px 8px;border-radius:8px;background:var(--sd-bg2);border-left:3px solid var(--c,#5a5a5a)}
    #sdial .tg .tr:active:not(:has(button:active)){background:var(--sd-hov)}   /* pressing a button highlights only that button, not the whole row */
    #sdial .tg .r1{display:flex;align-items:center;gap:8px}
    #sdial .tg .who{flex:1;min-width:0}
    #sdial .tg .nm{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--sd-text);text-decoration:none;font-size:13px}
    #sdial .tg .id{display:block;color:#6b6b6b;font-size:11px;margin-top:1px}
    #sdial .tg .id em{font-style:normal;color:var(--sd-dim);margin-left:8px}
    #sdial .tg .sx{flex:0 0 auto;text-align:right;max-width:46%}
    #sdial .tg .sl{display:block;font-weight:600;font-size:12px;color:var(--c)}
    #sdial .tg .cd{display:block;color:var(--sd-text2);font-size:11px;margin-top:1px;min-height:13px}
    #sdial .tg .dt{display:none;margin-top:4px;padding-top:4px;border-top:1px solid #2f2f2f;color:var(--sd-dim);font-size:11px;line-height:1.35;word-break:break-word}
    #sdial .tg .tr.open .dt{display:block}
    #sdial .tg .atk{flex:0 0 34px;width:34px;height:34px;padding:0;display:flex;align-items:center;justify-content:center;border:1px solid #6e6e6e;background:var(--sd-bg2)}
    #sdial .tg .atk svg{width:22px;height:22px;stroke:#b8b8b8;stroke-width:1.7}
    #sdial .tg .atk:active{background:var(--sd-hov)}
    #sdial .tg .tr.nk .atk{opacity:.4}
    #sdial .tg.ed .atk{display:none}
    #sdial .tg .rm{display:none;flex:0 0 var(--sd-h);width:var(--sd-h);height:var(--sd-h);padding:0;color:var(--sd-redt)}
    #sdial .tg.ed .rm{display:block}
    #sdial .tg .pg{display:none;align-items:center;gap:6px;margin:6px 0 0}
    #sdial .tg.pgd .pg{display:flex}
    #sdial .tg .pg button{flex:0 0 44px;padding:0}
    #sdial .tg .pg button svg{width:18px;height:18px}
    #sdial .tg .pn{flex:1;text-align:center;color:var(--sd-text2);font-size:13px}
    #sdial .tg .foot{display:flex;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid #2c2c2c}
    #sdial .tg .foot .add,#sdial .tg .foot .edit{flex:1;padding:0 4px}
    #sdial .tg .foot .fb{flex:0 0 40px;padding:0;display:flex;align-items:center;justify-content:center}
    #sdial .tg .foot .fb.act{background:#2a3140;border-color:var(--sd-blue)}
    #sdial .tg .foot .rf{flex:0 0 auto;min-width:52px;padding:0 8px;display:flex;align-items:center;justify-content:center;gap:4px}
    #sdial .tg .rf .rs{font-size:11px;text-align:left}
    #sdial .tg .rf .rs:empty{display:none}
    #sdial .tgpop{position:fixed;left:0;top:0;right:0;bottom:0;z-index:5000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)}
    #sdial .tgpop .tc{width:100%;max-width:260px;padding:12px;border-radius:14px;border:1px solid var(--st);background:var(--sd-bg);color:var(--sd-text);box-shadow:0 8px 24px rgba(0,0,0,.6)}
    #sdial .tgpop .th{padding:2px 4px 8px;font-size:14px;font-weight:700}
    #sdial .tgpop .op{display:flex;align-items:center;gap:10px;width:100%;height:44px;margin-top:4px;padding:0 12px;border-radius:10px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text);font-size:14px;text-align:left}
    #sdial .tgpop .op:active{background:var(--sd-hov)}
    #sdial .tgpop .op i{flex:0 0 16px;width:16px;height:16px;border-radius:50%;border:2px solid #5a5a5a}
    #sdial .tgpop .op.on{border-color:var(--sd-blue);background:#2a3140}
    #sdial .tgpop .op.on i{border-color:var(--sd-blue);background:radial-gradient(circle,var(--sd-blue) 0 40%,transparent 45%)}
    #sdial .tgpop .op span{flex:1}
    #sdial .tgpop .cx{width:100%;height:38px;margin-top:8px;border-radius:10px;border:1px solid var(--sd-line);background:none;color:var(--sd-text2);font-size:13px}
    #sdial .tgpop .cx:active{background:var(--sd-hov)}
  `;

  const ARROW_L = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
  const ARROW_R = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
  const FUNNEL = '<svg viewBox="0 0 24 24"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg>';
  const SWORDS = '<svg viewBox=\"0 0 24 24\"><polyline points=\"14.5 17.5 3 6 3 3 6 3 17.5 14.5\"/><line x1=\"13\" x2=\"19\" y1=\"19\" y2=\"13\"/><line x1=\"16\" x2=\"20\" y1=\"16\" y2=\"20\"/><line x1=\"19\" x2=\"21\" y1=\"21\" y2=\"19\"/></svg>';
  const SORTS = [['def', 'Sort by Default'], ['name', 'Sort by A-Z'], ['okay', 'Sort by Time']];

  function mount(ctx) {
    SD.css('sd-targets', CSS);
    const el = ctx.el;
    el.innerHTML =
      '<div class="tg">' +
        '<div class="addv">' +
          '<div class="ah"><button class="back" aria-label="Back">' + ARROW_L + '</button><span>Add target</span></div>' +
          '<div class="ad"><input class="in" type="text" placeholder="Name or ID" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="go">Go</button></div>' +
          '<div class="res"></div>' +
        '</div>' +
        '<div class="main">' +
          '<div class="lst"></div>' +
          '<div class="pg"><button class="pp" aria-label="Previous page">' + ARROW_L + '</button><span class="pn"></span><button class="pnx" aria-label="Next page">' + ARROW_R + '</button></div>' +
          '<div class="foot"><button class="add">Add</button><button class="edit">Edit</button><button class="fb" aria-label="Sort">' + FUNNEL + '</button><button class="rf" aria-label="Refresh">' + SD.icons.refresh + '<span class="rs"></span></button></div>' +
        '</div>' +
      '</div>';
    const q = s => el.querySelector(s);
    const root = q('.tg'), lst = q('.lst'), res = q('.res'), inp = q('.in'), goB = q('.go'), pn = q('.pn');
    const prev = q('.pp'), next = q('.pnx'), edit = q('.edit'), rf = q('.rf'), rs = q('.rs'), fb = q('.fb');
    let page = 0, busy = false, found = [];

    // ---- order: Default (as added), A-Z, Okay first (then the shortest cooldown first) ----
    const sortKey = () => (S.sort === 'name' || S.sort === 'okay') ? S.sort : 'def';
    function sorted() {
      const l = S.list.slice();
      const k = sortKey();
      if (k === 'name') l.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      else if (k === 'okay') {
        const w = t => { const v = view(t.st); return v.label === 'Okay' ? 0 : v.label === '...' ? 2 : 1; };
        l.sort((a, b) => (w(a) - w(b)) || (view(a.st).rem - view(b.st).rem) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
      }
      return l;
    }
    const paged = () => S.list.length >= PER;
    const pages = () => Math.max(1, Math.ceil(S.list.length / PER));
    const shown = () => { const l = sorted(); return paged() ? l.slice(page * PER, page * PER + PER) : l; };

    function render() {
      if (page > pages() - 1) page = pages() - 1;
      if (page < 0) page = 0;
      root.classList.toggle('pgd', paged());
      fb.classList.toggle('act', sortKey() !== 'def');
      if (!SD.hasKey) { lst.innerHTML = '<div class="em">No API key available.</div>'; return; }
      if (!S.list.length) { lst.innerHTML = '<div class="em">No targets yet.<br>Tap Add.</div>'; return; }
      const keep = lst.scrollTop;
      lst.innerHTML = shown().map(t => {
        const v = view(t.st);
        const det = t.st ? [t.st.desc, t.st.det].filter(Boolean).join(' - ') : '';
        return '<div class="tr' + (v.label === 'Okay' ? '' : ' nk') + '" data-id="' + (+t.id) + '" style="--c:' + v.color + '">' +
          '<div class="r1">' +
            '<div class="who"><span class="nm">' + SD.esc(t.name) + '</span><span class="id">[' + (+t.id) + ']' + (+t.lv ? '<em>Lv ' + (+t.lv) + '</em>' : '') + '</span></div>' +
            '<div class="sx"><b class="sl">' + SD.esc(v.label) + '</b><span class="cd" data-u="' + (v.rem ? (+t.st.until || 0) : 0) + '">' + (v.rem ? SD.durS(v.rem) : '') + '</span></div>' +
            '<button class="atk" aria-label="Attack ' + SD.esc(t.name) + '">' + SWORDS + '</button>' +
            '<button class="rm" aria-label="Remove">\u2715</button>' +
          '</div>' +
          '<div class="dt">' + SD.esc(det || 'No details') + '</div>' +
        '</div>';
      }).join('');
      lst.scrollTop = keep;
      pn.textContent = (page + 1) + ' / ' + pages();
      prev.disabled = page <= 0;
      next.disabled = page >= pages() - 1;
    }

    // every second: cooldown numbers + Refresh button; a row whose cooldown just ended is redrawn as Okay
    function tick() {
      const now = Date.now() / 1000;
      let redraw = false;
      lst.querySelectorAll('.cd[data-u]').forEach(c => {
        const u = +c.dataset.u;
        if (!u) return;
        const rem = u - now;
        if (rem <= 0) redraw = true; else c.textContent = SD.durS(rem);
      });
      if (redraw && !root.classList.contains('adding')) render();
      const left = Math.ceil((COOL - (Date.now() - S.rt)) / 1000);
      rs.textContent = left > 0 ? left + 's' : '';
      rf.disabled = left > 0 || busy;
    }

    // ---- add view (like Item Dock: its own view with a back button) ----
    function renderRes(msg) {
      if (msg) { res.innerHTML = '<div class="hint">' + SD.esc(msg) + '</div>'; return; }
      if (!found.length) { res.innerHTML = '<div class="hint">Type a name or an ID, then tap Go.</div>'; return; }
      res.innerHTML = '';
      found.forEach(o => {
        const have = S.list.some(t => t.id === o.id);
        const r = document.createElement('div');
        r.className = 'r' + (have ? ' have' : '');
        r.innerHTML = '<div class="who"><span class="nm"></span><span class="id">[' + (+o.id) + ']</span></div>' + (+o.level ? '<span class="lv">Lv ' + (+o.level) + '</span>' : '') + '<span class="pl">' + (have ? '\u2713' : '+') + '</span>';
        r.querySelector('.nm').textContent = o.name;
        if (!have) r.addEventListener('click', () => { if (!busy) addId(o.id); });
        res.appendChild(r);
      });
    }

    function openAdd() {
      if (!SD.hasKey) return SD.toast('No API key available');
      root.classList.add('adding');
      found = [];
      inp.value = '';
      renderRes();
      inp.focus();
    }
    function closeAdd() {
      root.classList.remove('adding');
      inp.blur();
      render();
      tick();
    }

    async function addId(id) {
      if (S.list.some(t => t.id === id)) return SD.toast('Already in your list');
      if (S.list.length >= MAX) return SD.toast('Max ' + MAX + ' targets');
      busy = true; goB.disabled = true;
      try {
        const r = await pull(id);
        S.list.push({ id, name: r.name, lv: r.lv, st: r.st });
        save();
        if (ctx.alive) {
          if (sortKey() === 'def') page = pages() - 1;   // show the new one at the end
          if (!found.some(o => o.id === id)) found = [{ id, name: r.name, level: r.lv }];   // typed an ID: show it as added
          inp.value = '';
          renderRes();
        }
        SD.toast(r.name + ' added');
      } catch (e) {
        SD.log('targets', 'add failed: ' + e.message, 'e');
        SD.toast('Could not add: ' + e.message);
      }
      busy = false;
      if (ctx.alive) { goB.disabled = false; tick(); }
    }

    async function byName(name) {
      busy = true; goB.disabled = true;
      renderRes('Searching...');
      let list = null;
      try { list = await findName(name); }
      catch (e) { found = []; SD.log('targets', 'name search failed: ' + e.message, 'e'); if (ctx.alive) renderRes('Name search is not working (' + e.message + '). Use the player ID instead.'); }
      busy = false;
      if (!ctx.alive) return;
      goB.disabled = false;
      tick();
      if (!list) return;
      found = list;
      renderRes(list.length ? '' : 'No player found for "' + name + '".');
    }

    // one box: a profile link, "[123]" or plain digits = ID; anything else = a name
    function go() {
      if (busy) return;
      const raw = String(inp.value).trim();
      if (!raw) return SD.toast('Enter a name or ID');
      const m = raw.match(/XID=(\d+)/i) || raw.match(/^\[?\s*(\d+)\s*\]?$/);
      if (m) return addId(+m[1]);
      if (raw.length < 2) return SD.toast('Type at least 2 letters');
      byName(raw.replace(/^[@\s]+|\s+$/g, ''));
    }

    // ---- refresh: only the targets on screen ----
    // manual (button): at most once per 30 seconds, starts the cooldown, always shows a toast.
    // auto (window open, page change, sort change): only targets whose data is older than 30 seconds,
    // no button cooldown, and a toast only when something failed.
    async function refresh(auto) {
      if (busy) return auto ? undefined : SD.toast('Still loading...');
      if (!SD.hasKey) return auto ? undefined : SD.toast('No API key available');
      if (!auto) {
        const left = Math.ceil((COOL - (Date.now() - S.rt)) / 1000);
        if (left > 0) return SD.toast('Wait ' + left + 's');
      }
      let todo = shown().slice();
      if (auto) todo = todo.filter(t => !t.st || Date.now() - t.st.t > COOL);   // only stale ones
      if (!todo.length) return;
      busy = true;
      if (!auto) {
        S.rt = Date.now();   // manual refresh starts the cooldown right away, so a double tap cannot send twice
        save();
      }
      tick();
      let failed = 0, last = '';
      const job = (async () => {
        for (let i = 0; i < todo.length; i += BATCH) {
          await Promise.all(todo.slice(i, i + BATCH).map(async t => {
            try {
              const r = await pull(t.id);
              t.name = r.name;
              if (r.lv) t.lv = r.lv;
              t.st = r.st;
            } catch (e) { failed++; last = e.message; SD.log('targets', 'refresh of ' + t.id + ' failed: ' + e.message, 'w'); }   // keep the old status when one request fails
          }));
        }
        save();
      })();
      await SD.spin(rf, job);
      busy = false;
      if (!ctx.alive) return;
      render();
      tick();
      if (!auto || failed) SD.toast(failed ? 'Updated, ' + failed + ' failed (' + last + ')' : 'Updated');
    }

    // ---- sort pop-up: lives in #sdial (not inside the window, which clips and moves), so it dims the whole screen ----
    let pop = null;
    function closePop() { if (pop) { pop.remove(); pop = null; } }
    function openPop() {
      closePop();
      const t = document.createElement('div');
      t.className = 'tgpop';
      t.innerHTML = '<div class="tc" role="dialog"><div class="th">Sort</div>' +
        SORTS.map(x => '<button class="op' + (x[0] === sortKey() ? ' on' : '') + '" data-s="' + x[0] + '"><i></i><span>' + x[1] + '</span></button>').join('') +
        '<button class="cx">Cancel</button></div>';
      t.addEventListener('click', e => {
        const op = e.target.closest('.op');
        if (op) { S.sort = op.dataset.s; save(); page = 0; closePop(); render(); refresh(true); return; }
        if (e.target === t || e.target.closest('.cx')) closePop();
      });
      (document.getElementById('sdial') || document.body).appendChild(t);
      pop = t;
    }

    // ---- events ----
    q('.add').addEventListener('click', openAdd);
    q('.back').addEventListener('click', closeAdd);
    goB.addEventListener('click', go);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    rf.addEventListener('click', () => refresh(false));
    fb.addEventListener('click', openPop);
    edit.addEventListener('click', () => { SD.editBtn(edit, root.classList.toggle('ed')); });
    prev.addEventListener('click', () => { if (page > 0) { page--; render(); refresh(true); } });
    next.addEventListener('click', () => { if (page < pages() - 1) { page++; render(); refresh(true); } });
    lst.addEventListener('click', e => {
      const row = e.target.closest('.tr');
      if (!row) return;
      if (e.target.closest('.rm')) {
        const id = +row.dataset.id;
        S.list = S.list.filter(t => t.id !== id);
        save();
        render();
        return;
      }
      if (e.target.closest('.atk')) { location.href = '/page.php?sid=attack&user2ID=' + row.dataset.id; return; }   // sword button: attack page
      row.classList.toggle('open');
    });

    render();
    tick();
    ctx.every(tick, 1000);
    refresh(true);   // refresh on open
    return { unmount() { busy = false; closePop(); } };
  }

  SD.register({
    id: 'targets',
    label: 'Targets',
    width: 270,
    // crosshair
    icon: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/targets.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/targets.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Calculator v0.3.0
// A plain calculator: + - x / with the usual precedence (2+3x4 = 14), %, +/-, backspace, AC.
// Display like Google's calculator: what you type is the big line, the live result sits under it (smaller, purple).
// After "=" the sum shrinks to the top and the result becomes the big line.
// The typed line has a caret: tap the display to put it there, drag along the display to slide it (hold at the left/right edge to keep going).
// Keys insert at the caret and backspace deletes the character before it.
// % stays in the sum as typed (25% stays 25%); it is only worked out in the live result and at "=".
// % after + or - is a percentage of the sum before it (200+10% = 220); otherwise it divides by 100 (25% = 0.25).
// Nothing is saved and nothing is sent anywhere. No eval (Torn's CSP blocks it): the sum is worked out by hand below.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const CSS = `
    #sdial .calc{user-select:none;-webkit-user-select:none}
    #sdial .calc .dp{height:68px;padding:4px 8px 6px;margin-bottom:6px;border-radius:8px;background:var(--sd-bg2);display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;touch-action:none}
    #sdial .calc .ex{position:relative;height:32px;line-height:32px;font-size:26px;color:#f0f0f0;text-align:right;white-space:nowrap;overflow:hidden;cursor:text}
    #sdial .calc .ex.sm{font-size:20px}
    #sdial .calc .ex.xs{font-size:15px}
    #sdial .calc .ex.dn{height:18px;line-height:18px;font-size:12px;color:var(--sd-dim);cursor:default}
    #sdial .calc .ex .bo{margin:0 .28em}
    #sdial .calc .ex .cr{display:inline-block;width:2px;height:.9em;margin:0 -1px;vertical-align:middle;border-radius:1px;background:#c6e66a;animation:sdcalc-blink 1s steps(1) infinite}
    @keyframes sdcalc-blink{50%{opacity:0}}
    #sdial .calc .rs{height:20px;line-height:20px;font-size:16px;color:#9b93d4;text-align:right;white-space:nowrap;overflow:hidden}
    #sdial .calc .rs.dn{height:32px;line-height:32px;font-size:26px;color:#f0f0f0}
    #sdial .calc .rs.sm{font-size:20px}
    #sdial .calc .rs.xs{font-size:15px}
    #sdial .calc .gr{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
    #sdial .calc .gr button{height:var(--sd-hl);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text);font-size:16px;padding:0;touch-action:manipulation}
    #sdial .calc .gr button:active{background:var(--sd-line)}
    #sdial .calc .gr .fn{background:#2b2b2b;color:var(--sd-text2);font-size:14px}
    #sdial .calc .gr .op{background:#2f2f2f;border-color:#444;color:var(--sd-text2);font-size:18px}
    #sdial .calc .gr .op.cur{background:var(--sd-line);border-color:var(--sd-dim);color:#fff}
    #sdial .calc .gr .eq{background:#25360f;border-color:var(--sd-green);color:#c6e66a}
    #sdial .calc .gr .eq:active{background:#33491a}
  `;

  const SYM = { '+': '+', '-': '\u2212', '*': '\u00D7', '/': '\u00F7' };
  const MAXLEN = 15;    // digits in one number
  const MAXEXP = 200;   // characters in the whole sum

  // 12 significant digits hides 0.1+0.2 = 0.30000000000000004
  const clean = n => parseFloat(n.toPrecision(12));
  const group = s => {                              // 1234567.5 -> 1,234,567.5 (display only)
    if (/e/i.test(s)) return s;
    const m = /^(-?)(\d*)(\.?.*)$/.exec(s);
    return m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + m[3];
  };
  // 1e-7 -> 0.0000001 : a result that carries on into a new sum must be plain digits
  const expand = str => {
    const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/i.exec(str);
    if (!m) return str;
    const d = m[2] + (m[3] || ''), p = m[2].length + parseInt(m[4], 10);
    return m[1] + (p <= 0 ? '0.' + '0'.repeat(-p) + d : p >= d.length ? d + '0'.repeat(p - d.length) : d.slice(0, p) + '.' + d.slice(p));
  };

  const isOp = c => c === '+' || c === '-' || c === '*' || c === '/';
  const isNum = c => !!c && (c === '.' || (c >= '0' && c <= '9'));

  // t = [number, op, number, op, number ...] ; x and / first, then + and -
  function calc(t) {
    const a = [t[0]];
    for (let i = 1; i < t.length; i += 2) {
      const op = t[i], n = t[i + 1];
      if (op === '*' || op === '/') {
        const p = a.pop();
        if (op === '/' && n === 0) throw new Error('div0');
        a.push(op === '*' ? p * n : p / n);
      } else a.push(op, n);
    }
    let r = a[0];
    for (let i = 1; i < a.length; i += 2) r = a[i] === '+' ? r + a[i + 1] : r - a[i + 1];
    if (!isFinite(r)) throw new Error('range');
    return clean(r);
  }

  // The sum is one string ("200+10%", "-5x3"). parse turns it into [{v, p}, op, {v, p} ...]  (p = has a % after it).
  // A minus right before a number is that number's sign; trailing operators are dropped; anything else odd throws.
  function parse(src) {
    const str = src.replace(/[+\-*/]+$/, '');
    const t = [];
    let i = 0;
    while (i < str.length) {
      const neg = str[i] === '-';
      if (neg) i++;
      const m = /^(\d+\.?\d*|\.\d+)(%?)/.exec(str.slice(i));
      if (!m) throw new Error('syntax');
      t.push({ v: (neg ? -1 : 1) * Number(m[1]), p: m[2] === '%' });
      i += m[0].length;
      if (i >= str.length) break;
      if (!isOp(str[i])) throw new Error('syntax');
      t.push(str[i++]);
    }
    return t;
  }

  // Works out the % signs, then the sum. 200 + 10% = 200 + 20 ; 2x3 + 10% = 6 + 0.6 ; 25% = 0.25
  function evaluate(t) {
    const n = [];
    for (let i = 0; i < t.length; i += 2) {
      let v = t[i].v;
      if (t[i].p) v = i >= 2 && (t[i - 1] === '+' || t[i - 1] === '-') ? calc(n) * v / 100 : v / 100;
      if (i) n.push(t[i - 1]);
      n.push(v);
    }
    return calc(n);
  }

  // The sum as it is drawn: one cell per typed character (i = its index in the string) plus thousand separators (i = -1).
  function cells(s) {
    const out = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (isNum(c)) {
        let j = i;
        while (j < s.length && isNum(s[j])) j++;
        const run = s.slice(i, j), dot = run.indexOf('.'), ip = dot < 0 ? run.length : dot;
        for (let k = 0; k < run.length; k++) {
          if (k > 0 && k < ip && (ip - k) % 3 === 0) out.push({ c: ',', i: -1, cls: '' });
          out.push({ c: run[k], i: i + k, cls: '' });
        }
        i = j;
      } else {
        out.push({ c: SYM[c] || c, i: i, cls: isOp(c) && i > 0 && !isOp(s[i - 1]) ? 'bo' : '' });   // spaces only around a real operator, not a sign
        i++;
      }
    }
    return out;
  }
  const shown = s => cells(s).map(x => (x.cls === 'bo' ? ' ' + x.c + ' ' : x.c)).join('').trim();

  function mount(ctx) {
    SD.css('sd-calc', CSS);
    const el = ctx.el;
    el.className = 'calc';
    const KEYS = [
      ['AC', 'fn'], ['\u232B', 'fn'], ['%', 'fn'], ['/', 'op'],
      ['7'], ['8'], ['9'], ['*', 'op'],
      ['4'], ['5'], ['6'], ['-', 'op'],
      ['1'], ['2'], ['3'], ['+', 'op'],
      ['\u00B1', 'fn'], ['0'], ['.'], ['=', 'eq']
    ];
    el.innerHTML = '<div class="dp"><div class="ex">0</div><div class="rs"></div></div><div class="gr"></div>';
    const dp = el.querySelector('.dp'), ex = el.querySelector('.ex'), rs = el.querySelector('.rs'), gr = el.querySelector('.gr');
    const btn = {};
    KEYS.forEach(k => {
      const b = document.createElement('button');
      b.className = k[1] || '';
      b.textContent = SYM[k[0]] || k[0];
      b.dataset.k = k[0];
      if (k[0] === '\u232B') b.setAttribute('aria-label', 'Backspace');
      gr.appendChild(b);
      btn[k[0]] = b;
    });

    let s = '';         // the sum being typed, e.g. "200+10%"
    let pos = 0;        // caret: 0 = before the first character, s.length = at the end
    let res = null;     // result string right after "="
    let err = false;
    let line = '';      // top line after "="

    const size = (n, str) => (str.length > (n ? 11 : 17) ? ' xs' : str.length > (n ? 8 : 11) ? ' sm' : '');
    const put = (node, base, str, sz) => {          // plain text in a line; long ones shrink, and the end stays in view
      node.className = base + sz;
      node.textContent = str;
      node.scrollLeft = node.scrollWidth;
    };
    const edit = (node, cls) => {                   // the typed line with the caret in it
      const cs = cells(s), caret = '<i class="cr"></i>';
      let h = '', placed = false;
      if (!cs.length) h = '0' + caret;
      else {
        cs.forEach(c => {
          if (!placed && c.i >= pos) { h += caret; placed = true; }
          h += '<span' + (c.i >= 0 ? ' data-i="' + c.i + '"' : '') + (c.cls ? ' class="' + c.cls + '"' : '') + '>' + c.c + '</span>';
        });
        if (!placed) h += caret;
      }
      const sl = node.scrollLeft;
      node.className = cls;
      node.innerHTML = h;
      node.scrollLeft = sl;
      const cr = node.querySelector('.cr');
      if (!cr) return;
      const l = cr.offsetLeft, w = node.clientWidth;
      if (pos >= s.length) node.scrollLeft = node.scrollWidth;      // typing at the end: the end stays in view
      else if (l < node.scrollLeft + 12) node.scrollLeft = Math.max(0, l - 28);   // caret slid off to the left / right: bring it back
      else if (l > node.scrollLeft + w - 12) node.scrollLeft = l - w + 28;
    };

    function paint() {
      if (err) {
        put(ex, 'ex', 'Error', size(true, 'Error'));
        put(rs, 'rs', '', '');
      } else if (res !== null) {                     // after "=": sum small on top, result big below
        const top = group(res);
        put(ex, 'ex dn', line, '');
        put(rs, 'rs dn', top, size(false, top));
      } else {
        edit(ex, 'ex' + size(true, shown(s) || '0'));
        let sub = '';                                // live result under the line, once there is something to work out
        try {
          const t = parse(s);
          if (t.length >= 3 || t.some(x => x.p)) sub = group(String(evaluate(t)));
        } catch (e) { sub = ''; /* half-typed or odd sum: no preview yet */ }
        put(rs, 'rs', sub, '');
      }
      const last = s[s.length - 1];
      Object.keys(SYM).forEach(o => btn[o].classList.toggle('cur', res === null && !err && pos === s.length && last === o));
    }

    const reset = () => { s = ''; pos = 0; res = null; err = false; line = ''; };
    const fresh = () => { if (res !== null || err) reset(); };   // typing after "=" starts over
    const carry = () => { s = expand(res); pos = s.length; res = null; line = ''; };   // keep working on the result as a number
    const ins = str => { s = s.slice(0, pos) + str + s.slice(pos); pos += str.length; };
    const runAt = p => {                             // the number (digits and dot) touching position p
      let a = p, b = p;
      while (a > 0 && isNum(s[a - 1])) a--;
      while (b < s.length && isNum(s[b])) b++;
      return [a, b];
    };

    function digit(d) {
      fresh();
      if (s.length >= MAXEXP || s[pos - 1] === '%') return;
      const r = runAt(pos), run = s.slice(r[0], r[1]);
      if (run.replace('.', '').length >= MAXLEN) return;
      if (run === '0' && pos === r[1]) { s = s.slice(0, r[0]) + d + s.slice(r[1]); pos = r[0] + 1; }   // a lone 0 is replaced
      else ins(d);
    }
    function dot() {
      fresh();
      if (s.length >= MAXEXP || s[pos - 1] === '%') return;
      const r = runAt(pos);
      if (s.slice(r[0], r[1]).indexOf('.') > -1) return;
      ins(isNum(s[pos - 1]) ? '.' : '0.');
    }
    function op(o) {
      if (err) reset();
      if (res !== null) carry();
      if (s.length >= MAXEXP) return;
      let ran = false;
      while (pos > 0 && isOp(s[pos - 1])) { s = s.slice(0, pos - 1) + s.slice(pos); pos--; ran = true; }   // operator pressed twice: replace it
      if (pos > 0 && !ran && isOp(s[pos])) s = s.slice(0, pos) + s.slice(pos + 1);                         // caret just before an operator: replace that one
      if (pos === 0) {
        if (o === '-') { if (isOp(s[0])) return; ins('-'); }                                              // a minus at the very start is a sign
        else ins('0' + o);
      } else ins(o);
    }
    function equals() {
      if (err || res !== null || !s) return;
      try {
        const t = parse(s);
        if (!t.length) return;                                      // only operators typed: nothing to work out
        const r = evaluate(t);
        line = shown(s.replace(/[+\-*/]+$/, '')) + ' =';
        res = String(r);
        s = ''; pos = 0;
      } catch (e) { err = true; s = ''; pos = 0; res = null; /* e.g. divide by zero: shown as an error on the display, not a bug */ }
    }
    function percent() {
      if (err) return;
      if (res !== null) carry();
      if (s.length >= MAXEXP || !isNum(s[pos - 1]) || isNum(s[pos]) || s[pos] === '%') return;   // only right after a number, once
      ins('%');                                                      // stays in the sum as typed: 25% is shown as 25%
    }
    function sign() {
      if (err) return;
      if (res !== null) carry();
      const r = runAt(pos), a = r[0];
      if (a === r[1]) {                                              // no number at the caret: start a negative one
        if (s.length >= MAXEXP - 1 || s[pos - 1] === '%') return;
        ins('-0');
        return;
      }
      if (a > 0 && s[a - 1] === '-' && (a === 1 || isOp(s[a - 2]))) { s = s.slice(0, a - 1) + s.slice(a); if (pos >= a) pos--; }   // already negative: drop the sign
      else if (s.length < MAXEXP) { s = s.slice(0, a) + '-' + s.slice(a); if (pos >= a) pos++; }
    }
    function back() {
      if (res !== null || err) { reset(); return; }
      if (pos > 0) { s = s.slice(0, pos - 1) + s.slice(pos); pos--; }
    }

    gr.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || !ctx.alive) return;
      const k = b.dataset.k;
      if (/^\d$/.test(k)) digit(k);
      else if (k === '.') dot();
      else if (SYM[k]) op(k);
      else if (k === '=') equals();
      else if (k === '%') percent();
      else if (k === '\u00B1') sign();
      else if (k === '\u232B') back();
      else if (k === 'AC') reset();
      paint();
    });

    // Caret: tap the display to put it between two characters, drag to slide it.
    // Holding the finger at the left or right edge keeps moving it (so a long sum can be walked through).
    let drag = false, edge = 0, edgeAt = 0;
    const hit = x => {                               // x on screen -> caret position
      const sp = ex.querySelectorAll('[data-i]');
      for (let k = 0; k < sp.length; k++) {
        const r = sp[k].getBoundingClientRect();
        if (x < r.left + r.width / 2) return +sp[k].dataset.i;
      }
      return s.length;
    };
    const setEdge = x => {
      const r = ex.getBoundingClientRect();
      const e = x < r.left + 14 ? -1 : x > r.right - 14 ? 1 : 0;
      if (e !== edge) { edge = e; edgeAt = Date.now(); }
    };
    dp.addEventListener('pointerdown', e => {
      if (!ctx.alive || res !== null || err) return;
      drag = true;
      try { dp.setPointerCapture(e.pointerId); } catch (x) { /* pointer already gone: a tap still places the caret */ }
      pos = hit(e.clientX);
      setEdge(e.clientX);
      paint();
    });
    dp.addEventListener('pointermove', e => {
      if (!drag || !ctx.alive) return;
      pos = hit(e.clientX);
      setEdge(e.clientX);
      paint();
    });
    const release = () => { drag = false; edge = 0; };
    dp.addEventListener('pointerup', release);
    dp.addEventListener('pointercancel', release);
    ctx.every(() => {
      if (!drag || !edge || Date.now() - edgeAt < 250) return;
      pos = Math.max(0, Math.min(s.length, pos + edge));
      paint();
    }, 80);

    paint();
  }

  SD.register({
    id: 'calculator',
    label: 'Calculator',
    width: 224,
    // calculator: rounded body, screen, key dots
    icon: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><rect x="8" y="5.5" width="8" height="3.5" rx=".8"/>' + [[9, 13], [12, 13], [15, 13], [9, 16.5], [12, 16.5], [15, 16.5]].map(c => '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="1.1" fill="#d0d0d0" stroke="none"/>').join(''),
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/calculator.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/calculator.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Price Checker v0.4.3 (file pricechecker.js; internal id stays 'market' so saved menu positions and the watchlist under speedDial.market1 keep working)
// Looks at what other players sell, straight from the official API. Four tools in one window:
//   - Price checker: Add (search) an item, then the tab Market shows its cheapest item market listings.
//   - Watchlist: the main view. Each item shows its lowest item market price; green = at or below the alert price you set.
//   - Margin: the lowest listing against Torn's market value and the shop prices (shop to market, market to shop). Before fees.
//   - Sell: a price for your own bazaar listing, a little under the lowest item market listing (Torn's API has no bazaar prices) (you choose how much). Copy puts the number on the clipboard.
// Nothing runs while the window is closed: no polling and no alerts in the background. Prices load when you open an item,
// when you tap Refresh (once every 30 seconds, with the countdown on the button like Targets) and, for watchlist items older than 2 minutes, when the window opens.
// Look and wording follow Targets and the Travel Helper Stocks box: prices are green (#7fd08a) like the Stocks profit, a loss is red,
// the bottom bar is Add | Edit | Refresh, the remove button is the red cross of Targets, header buttons are 36px like Stocks, toasts say "Updated".
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.market1';   // { w: [{ id, name, th }], last: { id: { im } }, npc: { id: { mv, b, s } }, uc, rt }
  const MAX = 25;                   // most items on the watchlist (1 API call per item per refresh)
  const COOL = 30000;               // Refresh button cooldown of the watchlist (also the age under which an opened item is not loaded again)
  const MIN_ONE = 5000;             // an open item can be refreshed by hand every 5 seconds
  const OLD = 20;                   // seconds: Torn's own data older than this gets a note
  const AUTO = 120000;              // on open, watchlist items older than this are refreshed (silently)
  const BATCH = 4;                  // items refreshed in parallel
  const SHOW = 8;                   // listings shown per source
  const UC = 5;                     // default undercut for the Sell tab ($)

  const S = SD.read(LS, null) || {};
  if (!Array.isArray(S.w)) S.w = [];
  S.w = S.w.filter(w => w && typeof w.id === 'number' && w.name);
  if (!S.last || typeof S.last !== 'object') S.last = {};   // lowest listing per watched item: { im: { p, q, t } }
  if (!S.npc || typeof S.npc !== 'object') S.npc = {};      // shop numbers per watched item: { mv, b (shop price), s (shop pays) }
  if (typeof S.uc !== 'number' || !(S.uc >= 0)) S.uc = UC;
  delete S.sm;
  delete S.bz; delete S.bzna;                                // bazaar prices are gone from Torn's API (old saved data is dropped)
  Object.keys(S.last).forEach(k => { if (S.last[k]) delete S.last[k].bz; });
  if (typeof S.rt !== 'number') S.rt = 0;
  const save = () => SD.write(LS, S);

  const isW = id => S.w.some(w => w.id === id);
  const num = v => { const n = +v; return isFinite(n) ? n : 0; };
  const money = n => '$' + Math.round(n).toLocaleString('en-US');
  const srcName = () => 'Item market';
  // "850000", "850k", "1.2m", "$1,200,000" -> number; anything else -> null
  const parseMoney = s => {
    const m = /^\$?\s*(\d[\d,]*(?:\.\d+)?)\s*([kmb])?$/i.exec(String(s).trim());
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1);
    return isFinite(n) ? Math.round(n) : null;
  };

  // ---------- API ----------
  // Item market v2 answers { itemmarket: { item: { average_price }, listings: [{ price, amount }] } }.
  // Bazaar prices are NOT available: Torn removed them from the API (v1 selections=bazaar now answers ok but empty, v2 market/{id}/bazaar only lists which bazaars specialise in an item).
  // Torn flags the v2 market as still changing, so the reader accepts a list under "listings", a plain list, or an object of listings.
  const isL = x => x && typeof x === 'object' && ('cost' in x || 'price' in x);
  function findList(node, depth) {      // first list of listings anywhere in the reply (an array, or an object of listings)
    if (!node || typeof node !== 'object' || depth > 3) return null;
    if (Array.isArray(node)) {
      if (node.some(isL)) return node;
      for (const v of node) { const r = findList(v, depth + 1); if (r) return r; }
      return null;
    }
    const vals = Object.values(node);
    if (vals.some(isL)) return vals.filter(isL);
    if (node.listings) { const r = findList(node.listings, depth + 1); if (r) return r; }
    for (const v of vals) { const r = findList(v, depth + 1); if (r) return r; }
    return null;
  }
  function parseListings(node) {
    return (findList(node, 0) || []).map(l => ({
      p: num(l.price != null ? l.price : l.cost),
      q: num(l.amount != null ? l.amount : (l.quantity != null ? l.quantity : 1))
    })).filter(l => l.p > 0).sort((a, b) => a.p - b.p);
  }
  // an empty node is a real "nobody sells it"; a node with content but no readable listings means the reply format changed
  const hasBody = node => !!node && typeof node === 'object' && (Array.isArray(node) ? node.length > 0 : Object.keys(node).some(k => k !== 'item'));

  async function fetchIM(id) {
    const j = await SD.api('https://api.torn.com/v2/market/' + id + '/itemmarket');
    const node = j && j.itemmarket;
    if (!node) throw new Error('item market reply not understood');
    return { l: parseListings(node), avg: node.item ? num(node.item.average_price) : 0, t: Date.now(), ct: num(node.cache_timestamp) };   // ct = when Torn built this answer (s)
  }

  // item list with shop prices (one call, kept in memory); Torn's buy_price is what the shop sells at, sell_price what it pays you
  let catalog = null, catById = null, catP = null;
  function loadCatalog() {
    if (catalog) return Promise.resolve(catalog);
    if (catP) return catP;
    catP = SD.items().then(items => {
      catalog = Object.entries(items).map(([id, v]) => ({ id: +id, name: v.name, type: v.type, l: String(v.name).toLowerCase(), mv: num(v.market_value), b: num(v.buy_price), s: num(v.sell_price) }));
      catById = new Map(catalog.map(c => [c.id, c]));
      let ch = false;
      S.w.forEach(w => { const c = catById.get(w.id); if (c) { S.npc[w.id] = { mv: c.mv, b: c.b, s: c.s }; ch = true; } });
      if (ch) save();
      return catalog;
    }).finally(() => { catP = null; });
    return catP;
  }
  const npcOf = id => (catById && catById.get(id)) || S.npc[id] || null;

  // ---------- data ----------
  const mem = {};                   // id -> { im: { l, avg, t } } (listings of this page visit, not saved)
  let dirty = false, rbusy = false;

  function persist(id) {            // lowest listing of a watched item goes into the saved data
    const m = mem[id];
    if (!m || !isW(id)) return;
    const o = (S.last[id] = S.last[id] || {});
    if (m.im) o.im = { p: m.im.l[0] ? m.im.l[0].p : 0, q: m.im.l[0] ? m.im.l[0].q : 0, t: m.im.t };
    dirty = true;
  }
  const commit = () => { if (dirty) { dirty = false; save(); } };
  function record(id, kind, v) { (mem[id] = mem[id] || {})[kind] = v; persist(id); }

  function pickK(id, k) {
    const m = mem[id] && mem[id][k];
    if (m) return m.l[0] ? { p: m.l[0].p, q: m.l[0].q, t: m.t } : { p: 0, q: 0, t: m.t };
    const o = S.last[id] && S.last[id][k];
    return o ? { p: o.p || 0, q: o.q || 0, t: o.t || 0 } : null;
  }
  function lowOf(id) {
    const im = pickK(id, 'im');
    return { im, best: im && im.p > 0 ? { p: im.p, q: im.q, src: 'im' } : null };
  }
  const oldest = id => { const L = lowOf(id); return L.im ? L.im.t : 0; };
  const stale = id => oldest(id) < Date.now() - AUTO;

  // refresh items (both sources each). Returns { bad, first, errs: [{ id, kind, msg }] }
  async function refreshItems(ids) {
    const out = { bad: 0, first: null, errs: [] };
    if (!SD.hasKey) { SD.toast('No API key available'); return out; }
    let stop = false;
    for (let i = 0; i < ids.length && !stop; i += BATCH) {
      await Promise.all(ids.slice(i, i + BATCH).map(id => {
        const one = (kind, f) => f(id).then(v => record(id, kind, v), e => {
          out.bad++;
          out.first = out.first || e;
          out.errs.push({ id, kind, msg: (e && e.message) || 'error' });
          if (e && e.api && e.code === 5) stop = true;
          SD.log('market', srcName(kind) + ' ' + id + ' failed: ' + ((e && e.message) || e), 'w');
        });
        return one('im', fetchIM);
      }));
    }
    commit();
    SD.log('market', 'refreshed ' + ids.length + ' item(s), ' + out.bad + ' request(s) failed');
    return out;
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) { SD.log('market', 'clipboard API failed: ' + ((e && e.message) || e), 'w'); }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) { SD.log('market', 'copy fallback failed: ' + ((e && e.message) || e), 'e'); return false; }
  }

  // ---------- panel (built only when opened) ----------
  const CSS = `
    #sdial .mk button:disabled{opacity:.4}
    #sdial .mk .mainv,#sdial .mk .srv,#sdial .mk .dtv{display:none}
    #sdial .mk:not(.searching):not(.detail) .mainv{display:block}
    #sdial .mk.searching .srv{display:block}
    #sdial .mk.detail .dtv{display:block}
    #sdial .mk .banner{display:none;margin-bottom:6px;padding:6px 10px;border-radius:8px;background:#1f3a22;border:1px solid #2f6b34;color:#b6e3bb;font-size:12px;line-height:1.35;text-align:center}
    #sdial .mk .banner.show{display:block}
    #sdial .mk .list{max-height:46vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .mk .ir{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:8px;color:var(--sd-text);margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid #555;user-select:none;-webkit-user-select:none}
    #sdial .mk .ir:active{background:var(--sd-hov)}
    #sdial .mk .ir.hit{border-left-color:#4a8f4e}
    #sdial .mk .ir.none{opacity:.5}
    #sdial .mk .ir .t{flex:1;min-width:0}
    #sdial .mk .ir .nm{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
    #sdial .mk .ir .sub{display:block;color:var(--sd-dim);font-size:11px;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .mk .ir .pr{flex:0 0 auto;font-size:12px;font-weight:600;white-space:nowrap;text-align:right;color:#7fd08a}
    #sdial .mk .ir.none .pr{color:var(--sd-dim)}
    #sdial .mk .ir .rm{display:none;flex:0 0 var(--sd-h);width:var(--sd-h);height:var(--sd-h);padding:0;color:var(--sd-redt)}
    #sdial .mk.edit .ir .rm{display:block}
    #sdial .mk .empty,#sdial .mk .hint{color:var(--sd-dim);padding:12px 6px;text-align:center;font-size:12px;line-height:1.4}
    #sdial .mk .stamp{color:var(--sd-dim);font-size:11px;margin-top:4px;line-height:1.35}
    #sdial .mk .foot{display:flex;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid #2c2c2c}
    #sdial .mk button{height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0 10px}
    #sdial .mk button:active{background:var(--sd-hov)}
    #sdial .mk .foot .add,#sdial .mk .foot .edit{flex:1;padding:0 4px}
    #sdial .mk .foot .rf{flex:0 0 auto;min-width:52px;padding:0 8px;display:flex;align-items:center;justify-content:center;gap:4px}
    #sdial .mk .rf .rs{font-size:11px;text-align:left}
    #sdial .mk .rf .rs:empty{display:none}
    #sdial .mk .ah{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:var(--sd-text);font-size:13px}
    #sdial .mk .ah .dn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .mk .ah button{flex:0 0 36px;width:36px;padding:0;display:flex;align-items:center;justify-content:center}
    #sdial .mk .sq,#sdial .mk .fi{width:100%;height:var(--sd-hi);border-radius:8px;border:1px solid var(--sd-line2);background:var(--sd-bg2);color:var(--sd-text);font-size:16px;padding:0 10px;margin-bottom:6px;outline:none}
    #sdial .mk .sq:focus,#sdial .mk .fi:focus{border-color:var(--sd-blue)}
    #sdial .mk .seg{display:flex;gap:6px;margin-bottom:6px}
    #sdial .mk .seg button{flex:1;min-width:0;padding:0 2px}
    #sdial .mk .seg button.on{background:#2a3140;border-color:var(--sd-blue);color:#fff}
    #sdial .mk .res{max-height:44vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .mk .res .r{display:flex;align-items:center;gap:8px;min-height:44px;padding:4px 10px;border-radius:8px;margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid var(--sd-blue)}
    #sdial .mk .res .r:active{background:var(--sd-hov)}
    #sdial .mk .res .t{flex:1;min-width:0}
    #sdial .mk .res .nm{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .mk .res .ty{display:block;color:var(--sd-dim);font-size:11px}
    #sdial .mk .res .st{color:var(--sd-yel);font-size:14px}
    #sdial .mk .dc{max-height:46vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .mk .dc .note{color:var(--sd-yel);font-size:11px;line-height:1.35;margin:0 0 5px}
    #sdial .mk .dc .hd{display:flex;justify-content:space-between;color:var(--sd-dim);font-size:11px;margin-bottom:5px;line-height:1.35}
    #sdial .mk .dc .lr,#sdial .mk .dc .kv{display:flex;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:8px;background:var(--sd-bg2);margin-bottom:3px;border-left:3px solid #555}
    #sdial .mk .dc .lr.lo{border-left-color:#4a8f4e}
    #sdial .mk .dc .lr .p,#sdial .mk .dc .kv .v.pr{font-weight:600;color:#7fd08a}
    #sdial .mk .dc .lr .q,#sdial .mk .dc .kv .k{color:var(--sd-dim)}
    #sdial .mk .dc .kv .v{text-align:right;font-weight:600}
    #sdial .mk .dc .kv .v.pos{color:#7fd08a}
    #sdial .mk .dc .kv .v.neg{color:var(--sd-redt)}
    #sdial .mk .dc .kv .v.pr.dm{color:var(--sd-dim)}
    #sdial .mk .dc .ur{display:flex;align-items:center;gap:8px;margin:2px 0 6px;color:var(--sd-text2);font-size:12px}
    #sdial .mk .dc .ur .fi{flex:1;margin:0}
    #sdial .mk .dc .sg{padding:8px 10px;border-radius:8px;background:var(--sd-bg2);border-left:3px solid #4a8f4e;text-align:center;margin-bottom:4px}
    #sdial .mk .dc .sg .k{color:var(--sd-dim);font-size:11px}
    #sdial .mk .dc .sg .v{font-size:18px;font-weight:600;color:#7fd08a;margin:2px 0 8px}
    #sdial .mk .dc .sg button{width:100%;background:var(--sd-bg)}
    #sdial .mk .wr{display:flex;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid #2c2c2c}
    #sdial .mk .wr button{flex:0 0 auto}
    #sdial .mk .wr button.on{border-color:var(--sd-yel);color:var(--sd-yel)}
    #sdial .mk .wr .fi{flex:1;min-width:0;height:var(--sd-h);margin:0;font-size:14px}
  `;

  function mount(ctx) {
    SD.css('sd-market', CSS);
    const el = ctx.el;
    el.className = 'mk';
    const backSvg = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
    el.innerHTML =
      '<div class="mainv">' +
        '<div class="banner"></div><div class="list"></div><div class="stamp"></div>' +
        '<div class="foot"><button class="add">Add</button><button class="edit">Edit</button><button class="rf" aria-label="Refresh">' + SD.icons.refresh + '<span class="rs"></span></button></div>' +
      '</div>' +
      '<div class="srv">' +
        '<div class="ah"><button class="back" aria-label="Back">' + backSvg + '</button><span class="dn">Add item</span></div>' +
        '<input class="sq" type="text" placeholder="Item name" autocomplete="off" autocapitalize="off" spellcheck="false">' +
        '<div class="res"></div>' +
      '</div>' +
      '<div class="dtv">' +
        '<div class="ah"><button class="back" aria-label="Back">' + backSvg + '</button><span class="dn"></span><button class="ref" aria-label="Refresh">' + SD.icons.refresh + '</button></div>' +
        '<div class="seg"><button data-t="im" class="on">Market</button><button data-t="mg">Margin</button><button data-t="sl">Sell</button></div>' +
        '<div class="dc"></div>' +
        '<div class="wr"><button class="wt">\u2606 Watch</button><input class="fi th" type="text" inputmode="numeric" placeholder="Alert at or below $" autocomplete="off"></div>' +
      '</div>';
    const q = s => el.querySelector(s);
    const list = q('.list'), banner = q('.banner'), stamp = q('.stamp');
    const srv = q('.srv'), qIn = q('.sq'), res = q('.res');
    const dtv = q('.dtv'), dc = q('.dc'), wt = q('.wt'), thIn = q('.th'), rf = q('.rf'), rs = q('.rs');
    let cur = null;     // the item open in the detail view: { id, name, tab, from, loading, err, catTried }

    // ----- watchlist (main view) -----
    function fillList() {
      const keep = list.scrollTop;
      list.innerHTML = '';
      const hits = [];
      let latest = 0;
      if (!S.w.length) {
        list.innerHTML = '<div class="empty">Nothing watched yet.<br>Tap Add, open an item and tap Watch.</div>';
      }
      S.w.forEach(w => {
        const L = lowOf(w.id);
        const hit = !!(w.th > 0 && L.best && L.best.p <= w.th);
        if (hit) hits.push(w.name);
        latest = Math.max(latest, L.im ? L.im.t : 0);
        const row = document.createElement('div');
        row.className = 'ir' + (hit ? ' hit' : '') + (L.best ? '' : ' none');
        row.innerHTML = '<span class="t"><span class="nm"></span><span class="sub"></span></span><span class="pr"></span><button class="rm" aria-label="Remove">\u2715</button>';
        row.querySelector('.nm').textContent = w.name;
        let sub = L.best ? srcName(L.best.src) + (L.best.q > 1 ? ' \u00d7' + L.best.q : '') : (L.im ? 'No listings' : 'Not loaded yet');
        if (w.th > 0) sub += ' \u00b7 alert ' + money(w.th);
        row.querySelector('.sub').textContent = sub;
        row.querySelector('.pr').textContent = L.best ? money(L.best.p) : '\u2013';
        row.addEventListener('click', e => {
          if (e.target.closest('.rm')) {
            S.w = S.w.filter(x => x.id !== w.id);
            delete S.last[w.id]; delete S.npc[w.id];
            save();
            SD.log('market', 'removed ' + w.name + ' from the watchlist');
            fillList();
          } else if (!el.classList.contains('edit')) openDetail(w.id, w.name, 'main');
        });
        list.appendChild(row);
      });
      list.scrollTop = keep;
      if (hits.length) {
        banner.textContent = hits.length + ' at or below your price: ' + hits.slice(0, 3).join(', ') + (hits.length > 3 ? ' +' + (hits.length - 3) : '');
        banner.classList.add('show');
      } else banner.classList.remove('show');
      stamp.textContent = latest ? 'Updated ' + SD.hhmm(latest) : '';
    }

    // every second: Refresh button countdown (same as Targets)
    function tick() {
      const left = Math.ceil((COOL - (Date.now() - S.rt)) / 1000);
      rs.textContent = left > 0 ? left + 's' : '';
      rf.disabled = left > 0 || rbusy;
    }

    async function refreshWatch(manual) {
      if (rbusy) return manual ? SD.toast('Still loading...') : undefined;
      if (!SD.hasKey) return manual ? SD.toast('No API key available') : undefined;
      if (!S.w.length) return;
      if (manual) {
        const left = Math.ceil((COOL - (Date.now() - S.rt)) / 1000);
        if (left > 0) return SD.toast('Wait ' + left + 's');
        S.rt = Date.now();   // manual refresh starts the cooldown right away, so a double tap cannot send twice
        save();
      }
      const ids = manual ? S.w.map(w => w.id) : S.w.filter(w => stale(w.id)).map(w => w.id);
      if (!ids.length) return;
      rbusy = true;
      tick();
      let r;
      try { r = await refreshItems(ids); } finally { rbusy = false; }
      if (!ctx.alive) return;
      fillList();
      tick();
      if (r.bad) SD.toast('Updated, ' + r.bad + ' failed (' + ((r.first && r.first.message) || 'error') + ')');
      else if (manual) SD.toast('Updated');
    }

    // ----- search view -----
    function renderRes() {
      if (!catalog) return;
      const s = qIn.value.trim().toLowerCase();
      if (s.length < 2) { res.innerHTML = '<div class="hint">Type at least 2 letters</div>'; return; }
      const words = s.split(/\s+/);
      const hits = catalog.filter(c => words.every(w => c.l.indexOf(w) > -1))
        .sort((a, b) => (b.l.indexOf(s) === 0) - (a.l.indexOf(s) === 0) || a.l.localeCompare(b.l))
        .slice(0, 25);
      if (!hits.length) { res.innerHTML = '<div class="hint">No item found</div>'; return; }
      res.innerHTML = '';
      hits.forEach(c => {
        const r = document.createElement('div');
        r.className = 'r';
        r.innerHTML = '<span class="t"><span class="nm"></span><span class="ty"></span></span><span class="st"></span>';
        r.querySelector('.nm').textContent = c.name;
        r.querySelector('.ty').textContent = c.type || '';
        r.querySelector('.st').textContent = isW(c.id) ? '\u2605' : '';
        r.addEventListener('click', () => openDetail(c.id, c.name, 'search'));
        res.appendChild(r);
      });
    }

    async function openSearch() {
      if (!SD.hasKey) return SD.toast('No API key available');
      el.classList.add('searching');
      qIn.focus();
      if (!catalog) {
        res.innerHTML = '<div class="hint">Loading items...</div>';
        try { await loadCatalog(); }
        catch (e) {
          SD.log('market', 'item list failed: ' + ((e && e.message) || e), 'e');
          if (ctx.alive) res.innerHTML = '<div class="hint">Could not load items (' + SD.esc((e && e.message) || 'error') + ')</div>';
          return;
        }
      }
      if (ctx.alive) renderRes();
    }
    function closeSearch() { el.classList.remove('searching'); qIn.blur(); fillList(); }

    qIn.addEventListener('input', renderRes);
    srv.querySelector('.back').addEventListener('click', closeSearch);

    // ----- detail view -----
    function openDetail(id, name, from) {
      cur = { id, name, tab: 'im', from, loading: false, err: {}, catTried: false };
      el.classList.remove('searching');
      el.classList.add('detail');
      qIn.blur();
      dtv.querySelector('.dn').textContent = name;
      syncTabs();
      syncWatch();
      renderDetail();
      loadDetail(false);
      SD.log('market', 'open ' + name + ' (id ' + id + ')');
    }

    function closeDetail() {
      const from = cur && cur.from;
      cur = null;
      el.classList.remove('detail');
      if (from === 'search') { el.classList.add('searching'); renderRes(); } else fillList();
    }

    async function loadDetail(manual) {
      const c = cur;
      if (!c) return;
      const m = mem[c.id];
      if (m && m.im && Date.now() - m.im.t < (manual ? MIN_ONE : COOL)) {
        if (manual) SD.toast('Just updated (' + SD.hhmm(m.im.t) + ')');
        return;
      }
      c.loading = true;
      delete c.err.im;
      renderDetail();
      const r = await refreshItems([c.id]);
      if (!ctx.alive || cur !== c) return;
      c.loading = false;
      r.errs.forEach(e => { c.err[e.kind] = e.msg; });
      renderDetail();
      if (r.bad) SD.toast('Updated, ' + r.bad + ' failed (' + ((r.first && r.first.message) || 'error') + ')');
      else if (manual) SD.toast('Updated');
    }

    function syncTabs() {
      dtv.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.getAttribute('data-t') === cur.tab));
    }
    dtv.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
      if (!cur) return;
      cur.tab = b.getAttribute('data-t');
      syncTabs();
      renderDetail();
    }));
    dtv.querySelector('.back').addEventListener('click', closeDetail);
    dtv.querySelector('.ref').addEventListener('click', e => { SD.spin(e.currentTarget, loadDetail(true)); });

    function syncWatch() {
      const w = cur && S.w.find(x => x.id === cur.id);
      wt.textContent = w ? '\u2605 Watching' : '\u2606 Watch';
      wt.classList.toggle('on', !!w);
      thIn.style.display = w ? '' : 'none';
      thIn.value = w && w.th ? String(w.th) : '';
    }
    wt.addEventListener('click', () => {
      const c = cur;
      if (!c) return;
      if (isW(c.id)) {
        S.w = S.w.filter(x => x.id !== c.id);
        delete S.last[c.id]; delete S.npc[c.id];
        SD.log('market', 'unwatch ' + c.name);
      } else {
        if (S.w.length >= MAX) return SD.toast('Watchlist is full (' + MAX + ' items)');
        S.w.push({ id: c.id, name: c.name, th: 0 });
        const n = catById && catById.get(c.id);
        if (n) S.npc[c.id] = { mv: n.mv, b: n.b, s: n.s };
        persist(c.id);
        SD.log('market', 'watch ' + c.name);
      }
      dirty = false;
      save();
      syncWatch();
    });
    thIn.addEventListener('change', () => {
      const w = cur && S.w.find(x => x.id === cur.id);
      if (!w) return;
      const raw = thIn.value.trim();
      const v = raw === '' ? 0 : parseMoney(raw);
      if (v === null) { SD.toast('Use a number like 850000, 850k or 1.2m'); thIn.value = w.th ? String(w.th) : ''; return; }
      w.th = v;
      thIn.value = v ? String(v) : '';
      save();
      SD.toast(v ? 'Alert at or below ' + money(v) : 'Alert removed');
    });

    function renderDetail() {
      const c = cur;
      if (!c) return;
      dc.innerHTML = '';
      dc.appendChild(c.tab === 'mg' ? marginView(c) : c.tab === 'sl' ? sellView(c) : listView(c, c.tab));
    }

    function listView(c, kind) {
      const w = document.createElement('div');
      const d = mem[c.id] && mem[c.id][kind];
      if (!d) {
        w.innerHTML = '<div class="hint">' + (c.loading ? 'Loading...' : c.err[kind] ? 'Could not load (' + SD.esc(c.err[kind]) + ')' : 'No data yet. Tap refresh.') + '</div>';
        return w;
      }
      let h = '<div class="hd"><span>Cheapest listings' + (kind === 'im' && d.avg ? ' \u00b7 avg ' + money(d.avg) : '') + '</span><span>Updated ' + SD.hhmm(d.t) + '</span></div>';
      const age = kind === 'im' && d.ct ? Math.round(d.t / 1000 - d.ct) : 0;   // how old the answer already was when it reached us
      if (age > OLD) h += '<div class="note">Torn built this answer ' + SD.durS(age) + ' ago (before we asked), so it can differ from the market page.</div>';
      if (!d.l.length) h += '<div class="hint">' + 'No listings' + '</div>';
      d.l.slice(0, SHOW).forEach((x, i) => { h += '<div class="lr' + (i === 0 ? ' lo' : '') + '"><span class="p">' + money(x.p) + '</span><span class="q">\u00d7' + x.q.toLocaleString('en-US') + '</span></div>'; });
      if (d.l.length > SHOW) h += '<div class="hint">+' + (d.l.length - SHOW) + ' more</div>';
      w.innerHTML = h;
      return w;
    }

    function marginView(c) {
      const w = document.createElement('div');
      const npc = npcOf(c.id);
      if (!npc) {
        if (!c.catTried) {
          c.catTried = true;
          loadCatalog().then(() => { if (ctx.alive && cur === c && c.tab === 'mg') renderDetail(); })
            .catch(e => { SD.log('market', 'shop prices failed: ' + ((e && e.message) || e), 'e'); c.err.cat = (e && e.message) || 'error'; if (ctx.alive && cur === c && c.tab === 'mg') renderDetail(); });
          w.innerHTML = '<div class="hint">Loading shop prices...</div>';
        } else w.innerHTML = '<div class="hint">' + (c.err.cat ? 'Could not load shop prices (' + SD.esc(c.err.cat) + ')' : 'No shop prices for this item') + '</div>';
        return w;
      }
      const L = lowOf(c.id);
      const sg = n => (n >= 0 ? '+' : '\u2212') + money(Math.abs(n));
      const cls = n => (n >= 0 ? 'pos' : 'neg');
      const row = (k, v, cl) => '<div class="kv"><span class="k">' + k + '</span><span class="v' + (cl ? ' ' + cl : '') + '">' + v + '</span></div>';
      let h = row('Lowest listing', L.best ? money(L.best.p) + ' \u00b7 ' + srcName(L.best.src) : (c.loading ? 'Loading...' : 'none'), L.best ? 'pr' : 'pr dm');
      if (npc.mv > 0) {
        let t = money(npc.mv);
        if (L.best) { const p = (L.best.p - npc.mv) / npc.mv * 100; t += ' (' + (p >= 0 ? '+' : '\u2212') + Math.abs(p).toFixed(1) + '%)'; }
        h += row('Market value', t, 'pr');
      }
      if (npc.b > 0) h += row('Shop price', money(npc.b), 'pr');
      if (npc.s > 0) h += row('Shop pays', money(npc.s), 'pr');
      if (L.best && npc.b > 0) { const m = L.best.p - npc.b; h += row('Shop \u2192 market', sg(m) + ' (' + (m / npc.b * 100).toFixed(0) + '%)', cls(m)); }
      if (L.best && npc.s > 0) { const m = npc.s - L.best.p; h += row('Market \u2192 shop', sg(m) + ' (' + (m / L.best.p * 100).toFixed(0) + '%)', cls(m)); }
      if (!(npc.b > 0) && !(npc.s > 0)) h += '<div class="hint">Shops do not trade this item</div>';
      h += '<div class="hint">Before fees. Compared with the lowest listing.</div>';
      w.innerHTML = h;
      return w;
    }

    function sellView(c) {
      const w = document.createElement('div');
      const L = lowOf(c.id);
      const ref = L.best ? L.best.p : 0;
      const sug = ref > 0 ? Math.max(1, ref - S.uc) : 0;
      w.innerHTML =
        '<div class="ur"><span>Undercut by $</span><input class="fi uc" type="text" inputmode="numeric" autocomplete="off"></div>' +
        '<div class="sg"><div class="k">Suggested price</div><div class="v"></div><button class="cp">Copy</button></div>' +
        '<div class="hint"></div>';
      const uc = w.querySelector('.uc');
      uc.value = String(S.uc);
      uc.addEventListener('change', () => {
        const v = parseMoney(uc.value);
        if (v === null) { SD.toast('Use a number like 5 or 1k'); uc.value = String(S.uc); return; }
        S.uc = v;
        save();
        renderDetail();
      });
      w.querySelector('.v').textContent = sug ? money(sug) : '\u2013';
      const cp = w.querySelector('.cp');
      cp.disabled = !sug;
      cp.addEventListener('click', async () => {
        if (!sug) return;
        SD.toast((await copy(String(sug))) ? 'Copied ' + sug : 'Could not copy. Price: ' + sug);
      });
      w.querySelector('.hint').textContent = c.loading && !ref ? 'Loading...'
        : ref ? 'Lowest item market listing: ' + money(ref) + '. Your own listing counts too.'
        : 'No item market listings to compare with';
      return w;
    }

    // ----- footer -----
    q('.add').addEventListener('click', openSearch);
    q('.edit').addEventListener('click', e => { SD.editBtn(e.currentTarget, el.classList.toggle('edit')); });
    rf.addEventListener('click', () => { SD.spin(rf, refreshWatch(true)); });

    // ----- go -----
    fillList();
    tick();
    ctx.every(tick, 1000);
    refreshWatch(false);
    SD.log('market', 'opened: ' + S.w.length + ' watched item(s)');
    return { unmount() { cur = null; } };
  }

  SD.register({
    id: 'market',
    label: 'Price Checker',
    width: 270,
    // stack of coins (not a tag or label, on purpose)
    icon: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v4c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 10v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4"/><path d="M5 14v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/pricechecker.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/pricechecker.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Quick Notes v0.1.0
// A list of notes, each with its own title and text. Bottom bar: Add | Edit (same layout as Targets and Market).
//   - Add: opens a new empty note (title box + text box). Nothing is kept if you leave it empty.
//   - Tap a note to open it. Everything you type is saved as you type (a moment after you stop) and when you tap back or close the window.
//   - Edit: shows a red cross per note. Tap it once to arm it (it turns into "Delete?"), tap again to delete the note.
// Newest notes are on top. No API, nothing leaves the phone. Saved under speedDial.notes1 (Torn PDA's native storage, like everything else).
// Nothing runs while the window is closed.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.notes1';   // { list: [{ id, t: title, x: text, u: last change (ms) }], n: next id }
  const MAX = 60;                  // most notes
  const MAXT = 60;                 // title length
  const MAXX = 5000;               // text length
  const SAVE_MS = 400;             // wait after the last key press before saving

  const S = SD.read(LS, null) || {};
  if (!Array.isArray(S.list)) S.list = [];
  S.list = S.list.filter(n => n && typeof n.id === 'number').map(n => ({ id: n.id, t: String(n.t || ''), x: String(n.x || ''), u: +n.u || 0 }));
  if (typeof S.n !== 'number' || S.n <= S.list.reduce((m, n) => Math.max(m, n.id), 0)) S.n = S.list.reduce((m, n) => Math.max(m, n.id), 0) + 1;
  const save = () => SD.write(LS, S);

  const day = ms => {
    const d = new Date(ms), n = new Date();
    return d.toDateString() === n.toDateString() ? SD.hhmm(ms) : d.toLocaleDateString([], { day: '2-digit', month: 'short' });
  };

  const CSS = `
    #sdial .qn button{height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0 10px}
    #sdial .qn button:active{background:var(--sd-hov)}
    #sdial .qn button:disabled{opacity:.4}
    #sdial .qn .mainv,#sdial .qn .ev{display:none}
    #sdial .qn:not(.editing) .mainv{display:block}
    #sdial .qn.editing .ev{display:block}
    #sdial .qn .list{max-height:46vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .qn .nr{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:8px;margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid #555;color:var(--sd-text);user-select:none;-webkit-user-select:none}
    #sdial .qn .nr:active{background:var(--sd-hov)}
    #sdial .qn .nr .t{flex:1;min-width:0}
    #sdial .qn .nr .nm{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
    #sdial .qn .nr .nm.un{color:var(--sd-dim)}
    #sdial .qn .nr .sub{display:block;color:var(--sd-dim);font-size:11px;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .qn .nr .dt{flex:0 0 auto;color:var(--sd-dim);font-size:11px;white-space:nowrap}
    #sdial .qn .nr .rm{display:none;flex:0 0 var(--sd-h);width:var(--sd-h);height:var(--sd-h);padding:0;color:var(--sd-redt)}
    #sdial .qn .nr .rm.arm{flex:0 0 auto;width:auto;padding:0 8px;border-color:var(--sd-red);background:#3a1f1d;color:#f1b5b0}
    #sdial .qn.ed .nr .rm{display:block}
    #sdial .qn.ed .nr .dt{display:none}
    #sdial .qn .em{padding:14px 6px;text-align:center;color:var(--sd-dim);font-size:12px;line-height:1.4}
    #sdial .qn .foot{display:flex;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid #2c2c2c}
    #sdial .qn .foot .add,#sdial .qn .foot .edit{flex:1;padding:0 4px}
    #sdial .qn .ah{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:var(--sd-text);font-size:13px}
    #sdial .qn .ah .back{flex:0 0 36px;width:36px;padding:0;display:flex;align-items:center;justify-content:center}
    #sdial .qn .ti,#sdial .qn .tx{width:100%;box-sizing:border-box;border-radius:8px;border:1px solid var(--sd-line2);background:var(--sd-bg2);color:var(--sd-text);font-size:16px;padding:0 10px;outline:none;font-family:inherit}
    #sdial .qn .ti{flex:1;min-width:0;width:auto;height:var(--sd-hi)}
    #sdial .qn .tx{display:block;height:38vh;min-height:150px;padding:8px 10px;line-height:1.4;resize:none;touch-action:pan-y;overscroll-behavior:contain}
    #sdial .qn .ti:focus,#sdial .qn .tx:focus{border-color:var(--sd-blue)}
    #sdial .qn .meta{color:var(--sd-dim);font-size:11px;margin-top:5px;display:flex;justify-content:space-between;line-height:1.35}
  `;

  const BACK = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';

  function mount(ctx) {
    SD.css('sd-notes', CSS);
    const el = ctx.el;
    el.innerHTML =
      '<div class="qn">' +
        '<div class="mainv">' +
          '<div class="list"></div>' +
          '<div class="foot"><button class="add">Add</button><button class="edit">Edit</button></div>' +
        '</div>' +
        '<div class="ev">' +
          '<div class="ah"><button class="back" aria-label="Back">' + BACK + '</button><input class="ti" type="text" maxlength="' + MAXT + '" placeholder="Title" autocomplete="off" spellcheck="false"></div>' +
          '<textarea class="tx" maxlength="' + MAXX + '" placeholder="Write here..." spellcheck="false"></textarea>' +
          '<div class="meta"><span class="sv"></span><span class="ct"></span></div>' +
        '</div>' +
      '</div>';
    const q = s => el.querySelector(s);
    const root = q('.qn'), list = q('.list'), ti = q('.ti'), tx = q('.tx'), sv = q('.sv'), ct = q('.ct');
    let cur = null, timer = 0, armed = 0, armT = 0;   // cur = the note open in the editor

    // ----- list -----
    function render() {
      const keep = list.scrollTop;
      list.innerHTML = '';
      if (!S.list.length) {
        list.innerHTML = '<div class="em">No notes yet.<br>Tap Add.</div>';
        return;
      }
      S.list.forEach(n => {
        const row = document.createElement('div');
        row.className = 'nr';
        row.dataset.id = n.id;
        row.innerHTML = '<span class="t"><span class="nm"></span><span class="sub"></span></span><span class="dt"></span><button class="rm" aria-label="Delete">\u2715</button>';
        const nm = row.querySelector('.nm');
        nm.textContent = n.t.trim() || 'Untitled';
        if (!n.t.trim()) nm.classList.add('un');
        row.querySelector('.sub').textContent = n.x.replace(/\s+/g, ' ').trim() || 'Empty';
        row.querySelector('.dt').textContent = n.u ? day(n.u) : '';
        if (armed === n.id) { const b = row.querySelector('.rm'); b.textContent = 'Delete?'; b.classList.add('arm'); }
        list.appendChild(row);
      });
      list.scrollTop = keep;
    }

    // ----- editor -----
    function counter() { ct.textContent = tx.value.length + ' / ' + MAXX; }
    function commit() {   // DOM -> note (only touches the note when something changed)
      clearTimeout(timer); timer = 0;
      if (!cur) return;
      if (cur.t !== ti.value || cur.x !== tx.value) {
        cur.t = ti.value; cur.x = tx.value; cur.u = Date.now();
        save();
        sv.textContent = 'Saved ' + SD.hhmm(cur.u);
      }
    }
    const later = () => { counter(); sv.textContent = 'Typing...'; clearTimeout(timer); timer = setTimeout(commit, SAVE_MS); };
    ti.addEventListener('input', later);
    tx.addEventListener('input', later);

    function open(n, fresh) {
      cur = n;
      ti.value = n.t;
      tx.value = n.x;
      sv.textContent = n.u && !fresh ? 'Saved ' + day(n.u) : '';
      counter();
      root.classList.add('editing');
      if (fresh) ti.focus();
    }
    function back() {
      commit();
      const n = cur;
      cur = null;
      root.classList.remove('editing');
      ti.blur(); tx.blur();
      if (n && !n.t.trim() && !n.x.trim()) {   // nothing written: do not keep an empty note
        S.list = S.list.filter(x => x !== n);
        save();
      }
      render();
    }
    q('.back').addEventListener('click', back);

    function add() {
      if (S.list.length >= MAX) return SD.toast('Max ' + MAX + ' notes');
      const n = { id: S.n++, t: '', x: '', u: 0 };
      S.list.unshift(n);   // newest on top (dropped again by back() when left empty)
      open(n, true);
    }

    // ----- events -----
    q('.add').addEventListener('click', add);
    q('.edit').addEventListener('click', e => {
      const on = root.classList.toggle('ed');
      SD.editBtn(e.currentTarget, on);
      armed = 0; render();
    });
    list.addEventListener('click', e => {
      const row = e.target.closest('.nr');
      if (!row) return;
      const id = +row.dataset.id;
      if (e.target.closest('.rm')) {
        if (armed !== id) {   // first tap arms, second tap deletes
          armed = id;
          clearTimeout(armT);
          armT = setTimeout(() => { armed = 0; if (ctx.alive && !cur) render(); }, 3000);
          render();
          return;
        }
        S.list = S.list.filter(n => n.id !== id);
        armed = 0;
        save();
        SD.log('notes', 'deleted note ' + id);
        render();
        return;
      }
      if (root.classList.contains('ed')) return;   // in Edit mode a tap on the row does nothing (avoids opening by accident)
      const n = S.list.find(x => x.id === id);
      if (n) open(n, false);
    });

    render();
    SD.log('notes', 'opened: ' + S.list.length + ' note(s)');
    return {
      unmount() {
        commit();
        clearTimeout(armT);
        if (cur && !cur.t.trim() && !cur.x.trim()) { S.list = S.list.filter(x => x !== cur); save(); }   // window closed on an empty new note
        cur = null;
      }
    };
  }

  SD.register({
    id: 'notes',
    label: 'Quick Notes',
    width: 270,
    // note with lines
    icon: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/quicknotes.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/quicknotes.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Daily Checklist v0.2.0
// A plain checklist of your own tasks that clears itself every day at midnight Torn time (TCT = UTC).
//   - Add: type a task (several in a row is fine). Tap a row to check it.
//   - Edit: shows a red cross per task. Tap it once to arm it ("Delete?"), tap again to delete the task.
//   - Progress at the top ("3/7" with a bar, "All done" when everything is checked).
//   - Every check is cleared when a new TCT day starts; the tasks stay. The new day is noticed when the window opens
//     (and while it stays open); nothing runs while the window is closed.
// No API at all. (An earlier version had auto-checking refill and daily-log items; they were dropped on purpose.)
// Saved under speedDial.daily1.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.daily1';
  const MAX = 30;      // most tasks
  const MAXT = 60;     // task title length

  const S = SD.read(LS, null) || {};
  S.d = typeof S.d === 'string' ? S.d : '';
  S.list = (Array.isArray(S.list) ? S.list : []).filter(t => t && typeof t.id === 'number').map(t => ({ id: t.id, t: String(t.t || ''), done: !!t.done }));
  const maxId = S.list.reduce((m, t) => Math.max(m, t.id), 0);
  if (typeof S.n !== 'number' || S.n <= maxId) S.n = maxId + 1;
  ['done', 'on', 'na', 'rt', 'ft'].forEach(k => { delete S[k]; });   // leftovers of the auto-item version
  const save = () => SD.write(LS, S);

  const today = () => new Date().toISOString().slice(0, 10);   // TCT date
  function rollover() {   // new TCT day: clear every check, keep the tasks
    const d = today();
    if (S.d === d) return false;
    S.d = d;
    S.list.forEach(t => { t.done = false; });
    save();
    SD.log('daily', 'new day ' + d + ': checks cleared');
    return true;
  }

  const CSS = `
    #sdial .dl button{height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0 10px}
    #sdial .dl button:active{background:var(--sd-hov)}
    #sdial .dl .mainv,#sdial .dl .addv{display:none}
    #sdial .dl:not(.adding) .mainv{display:block}
    #sdial .dl.adding .addv{display:block}
    #sdial .dl .pg{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:12px;color:var(--sd-text2)}
    #sdial .dl .pg .bar{flex:1;height:6px;border-radius:3px;background:#2c2c2c;overflow:hidden}
    #sdial .dl .pg .bar i{display:block;height:100%;width:0;background:#4a8f4e;transition:width .2s}
    #sdial .dl .pg .tx.all{color:#7fd08a}
    #sdial .dl .list{max-height:46vh;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;touch-action:pan-y}
    #sdial .dl .tr{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:8px;margin-bottom:3px;background:var(--sd-bg2);border-left:3px solid #555;color:var(--sd-text);min-height:36px;user-select:none;-webkit-user-select:none}
    #sdial .dl .tr:active{background:var(--sd-hov)}
    #sdial .dl .tr.done{border-left-color:#4a8f4e}
    #sdial .dl .tr.done .nm{text-decoration:line-through;color:var(--sd-dim)}
    #sdial .dl .cb{flex:0 0 20px;width:20px;height:20px;border-radius:5px;border:2px solid #666;box-sizing:border-box;display:flex;align-items:center;justify-content:center}
    #sdial .dl .tr.done .cb{background:#4a8f4e;border-color:#4a8f4e}
    #sdial .dl .tr.done .cb::after{content:"\\2713";color:#fff;font-size:13px;line-height:1}
    #sdial .dl .tr .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
    #sdial .dl .tr .rm{display:none}
    #sdial .dl.ed .tr .rm{display:block;flex:0 0 var(--sd-h);width:var(--sd-h);height:var(--sd-h);padding:0;color:var(--sd-redt)}
    #sdial .dl.ed .tr .rm.arm{flex:0 0 auto;width:auto;padding:0 8px;border-color:var(--sd-red);background:#3a1f1d;color:#f1b5b0}
    #sdial .dl .em{padding:14px 6px;text-align:center;color:var(--sd-dim);font-size:12px;line-height:1.4}
    #sdial .dl .foot{display:flex;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid #2c2c2c}
    #sdial .dl .foot .add,#sdial .dl .foot .edit{flex:1;padding:0 4px}
    #sdial .dl .ah{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:var(--sd-text);font-size:13px}
    #sdial .dl .ah .back{flex:0 0 36px;width:36px;padding:0;display:flex;align-items:center;justify-content:center}
    #sdial .dl .ah .ok{flex:0 0 auto}
    #sdial .dl .ti{flex:1;min-width:0;height:var(--sd-hi);border-radius:8px;border:1px solid var(--sd-line2);background:var(--sd-bg2);color:var(--sd-text);font-size:16px;padding:0 10px;outline:none;box-sizing:border-box}
    #sdial .dl .ti:focus{border-color:var(--sd-blue)}
    #sdial .dl .hint{color:var(--sd-dim);padding:12px 6px;text-align:center;font-size:12px;line-height:1.4}
  `;
  const BACK = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';

  function mount(ctx) {
    SD.css('sd-daily', CSS);
    const el = ctx.el;
    el.innerHTML =
      '<div class="dl">' +
        '<div class="mainv">' +
          '<div class="pg"><span class="tx"></span><span class="bar"><i></i></span></div>' +
          '<div class="list"></div>' +
          '<div class="foot"><button class="add">Add</button><button class="edit">Edit</button></div>' +
        '</div>' +
        '<div class="addv">' +
          '<div class="ah"><button class="back" aria-label="Back">' + BACK + '</button><input class="ti" type="text" maxlength="' + MAXT + '" placeholder="New task" autocomplete="off" spellcheck="false"><button class="ok">Add</button></div>' +
          '<div class="hint">Checks are cleared every day at midnight Torn time.</div>' +
        '</div>' +
      '</div>';
    const q = s => el.querySelector(s);
    const root = q('.dl'), list = q('.list'), ptx = q('.pg .tx'), pbar = q('.pg i'), ti = q('.ti');
    let armed = 0, armT = 0;

    function render() {
      const keep = list.scrollTop;
      const total = S.list.length, done = S.list.filter(t => t.done).length;
      ptx.textContent = total ? (done === total ? 'All done' : done + '/' + total) : '';
      ptx.classList.toggle('all', total > 0 && done === total);
      pbar.style.width = total ? Math.round(done / total * 100) + '%' : '0';
      list.innerHTML = '';
      if (!total) { list.innerHTML = '<div class="em">No tasks yet.<br>Tap Add.</div>'; return; }
      S.list.forEach(t => {
        const r = document.createElement('div');
        r.className = 'tr' + (t.done ? ' done' : '');
        r.dataset.id = t.id;
        r.innerHTML = '<span class="cb"></span><span class="nm"></span><button class="rm" aria-label="Delete"></button>';
        r.querySelector('.nm').textContent = t.t;
        const b = r.querySelector('.rm');
        if (armed === t.id) { b.textContent = 'Delete?'; b.classList.add('arm'); } else b.textContent = '\u2715';
        list.appendChild(r);
      });
      list.scrollTop = keep;
    }

    list.addEventListener('click', e => {
      const row = e.target.closest('.tr');
      if (!row) return;
      const id = +row.dataset.id, t = S.list.find(x => x.id === id);
      if (!t) return;
      if (e.target.closest('.rm')) {
        if (armed !== id) {   // first tap arms, second tap deletes
          armed = id;
          clearTimeout(armT);
          armT = setTimeout(() => { armed = 0; if (ctx.alive) render(); }, 3000);
          render();
          return;
        }
        S.list = S.list.filter(x => x.id !== id);
        armed = 0; save(); render();
        return;
      }
      if (root.classList.contains('ed')) return;   // in Edit mode a tap on the row does nothing (avoids checking by accident)
      t.done = !t.done; save(); render();
    });
    q('.edit').addEventListener('click', e => {
      const on = root.classList.toggle('ed');
      SD.editBtn(e.currentTarget, on);
      armed = 0; render();
    });

    function addTask() {
      const v = ti.value.trim();
      if (!v) return ti.focus();
      if (S.list.length >= MAX) return SD.toast('Max ' + MAX + ' tasks');
      S.list.push({ id: S.n++, t: v.slice(0, MAXT), done: false });
      save();
      ti.value = '';
      SD.toast('Added');
      ti.focus();
    }
    q('.add').addEventListener('click', () => { root.classList.add('adding'); ti.value = ''; ti.focus(); });
    q('.ok').addEventListener('click', addTask);
    ti.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addTask(); } });
    q('.back').addEventListener('click', () => { root.classList.remove('adding'); ti.blur(); render(); });

    rollover();
    render();
    ctx.every(() => { if (rollover()) render(); }, 30000);   // a new day while the window stays open
    SD.log('daily', 'opened: ' + S.list.length + ' task(s)');
    return { unmount() { clearTimeout(armT); } };
  }

  SD.register({
    id: 'daily',
    label: 'Daily Checklist',
    width: 270,
    // checklist: boxes with a tick and lines
    icon: '<path d="M4 6l1.5 1.5L8 5"/><path d="M4 12l1.5 1.5L8 11"/><path d="M4 18l1.5 1.5L8 17"/><path d="M12 6h8M12 12h8M12 18h8"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/dailychecklist.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/dailychecklist.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Show More v0.6.0
// The pinned "..." circle (sits just before Settings). It opens a launcher grid with every module that is NOT one of the
// (max 3) circles on screen: calculator, your own shortcuts, new modules. Tap a tile to open it.
//   - a module opens in its own window (the launcher closes); tap an already-open tile to close that window
//   - a shortcut (small arrow in the corner) leaves the page and opens its torn.com page
//   - Settings: opens Settings > Menu already in edit mode (the one place that reorders, pins and deletes)
// Which modules stay on screen, and the order of everything, is chosen in Settings > Menu. The newest module or shortcut always lands at the END of the grid.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const CSS = `
    #sdial .mr .gd{display:grid;grid-template-columns:repeat(4,1fr);gap:8px 2px}
    #sdial .mr .tl{min-width:0;padding:0;border:0;background:none;color:var(--sd-text2);display:flex;flex-direction:column;align-items:center;gap:4px;touch-action:manipulation}
    #sdial .mr .tl .bx{position:relative;width:44px;height:44px;border-radius:12px;border:1px solid var(--sd-line);background:var(--sd-bg2);display:flex;align-items:center;justify-content:center;font-size:22px;line-height:1}
    #sdial .mr .tl:active .bx{background:var(--sd-hov)}
    #sdial .mr .tl.act .bx{border-color:var(--st);background:#2b2b2b}
    #sdial .mr .tl .bx svg{width:22px;height:22px}
    #sdial .mr .tl .go{position:absolute;right:-4px;bottom:-4px;width:16px;height:16px;border-radius:50%;background:var(--sd-bg);border:1px solid var(--sd-line2);display:flex;align-items:center;justify-content:center}
    #sdial .mr .tl .go svg{width:10px;height:10px;stroke:var(--sd-bluet);stroke-width:2.6}
    #sdial .mr .tl .nm{width:100%;font-size:10.5px;line-height:1.15;text-align:center;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    #sdial .mr .em{padding:14px 6px;text-align:center;color:var(--sd-dim);font-size:12px;line-height:1.4}
    #sdial .mr .rw{display:flex;gap:6px;margin-top:10px}
    #sdial .mr .rw button{flex:1;height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0}
    #sdial .mr .rw button:active{background:var(--sd-hov)}
  `;

  function mount(ctx) {
    SD.css('sd-more', CSS);
    const el = ctx.el;
    el.className = 'mr';
    el.innerHTML = '<div class="gd"></div>' +
      '<div class="rw"><button class="st-b">Settings</button></div>';
    const gd = el.querySelector('.gd');

    function render() {
      gd.innerHTML = '';
      gd.style.display = '';
      const list = SD.more();
      if (!list.length) {
        gd.style.display = 'block';
        const e = document.createElement('div');
        e.className = 'em';
        e.textContent = 'Nothing here. Every module is on screen.';
        gd.appendChild(e);
        return;
      }
      list.forEach(m => {
        const b = document.createElement('button');
        b.className = 'tl' + (SD.isOpen(m.id) ? ' act' : '');
        b._id = m.id;
        b.setAttribute('aria-label', m.label);
        b.innerHTML = '<span class="bx"></span><span class="nm"></span>';
        const bx = b.querySelector('.bx');
        if (m.emoji) bx.textContent = m.emoji; else bx.innerHTML = '<svg viewBox="0 0 24 24">' + m.icon + '</svg>';
        if (m.href) { const g = document.createElement('span'); g.className = 'go'; g.setAttribute('aria-hidden', 'true'); g.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 17L17 7"/><path d="M8 7h9v9"/></svg>'; bx.appendChild(g); }
        b.querySelector('.nm').textContent = m.label;
        b.addEventListener('click', () => {
          if (m.href) { SD.go(m.href); return; }
          if (SD.isOpen(m.id)) { SD.close(m.id); render(); return; }   // already open: this tap closes it
          ctx.close();                                                  // launcher out of the way, then open the module
          SD.open(m.id);
        });
        gd.appendChild(b);
      });
    }

    // Settings = Settings > Menu in edit mode (it reorders both groups, pins/unpins and deletes shortcuts); this window only launches
    el.querySelector('.st-b').addEventListener('click', () => { ctx.close(); SD.open('settings', { page: 'pm', edit: true }); });
    render();
  }

  SD.register({
    id: 'more',
    label: 'Show More',
    width: 244,
    pinned: true,
    more: true,
    ord: 900,
    // three dots
    icon: '<circle cx="5" cy="12" r="1.7" fill="#d0d0d0" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="#d0d0d0" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="#d0d0d0" stroke="none"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/showmore.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/showmore.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Generated by build.sh from CHANGELOG.md. Do not edit: change CHANGELOG.md and run ./build.sh.
(function () { 'use strict'; if (window.SpeedDial) window.SpeedDial.changelogMd = `
# Changelog

<!--
FORMAT RULES (for people and for AI assistants). Every new entry MUST look like 0.16.0 below:
- Heading: \`## X.Y.Z\` (add \` (loader X.Y.Z)\` only when the loader changed). Newest first. Same X.Y.Z as the first line of core.js.
- Sections, in this order, only the ones needed: \`### Added\`, \`### Changed\`, \`### Fixed\`, \`### Removed\`, \`### Docs\`.
  Only Added, Changed, Fixed and Removed show in Settings > About > What's new, so write them for players, not developers.
- One bullet = one change: \`- **Short title.** One or two plain sentences.\` Bold title first, no long paragraphs.
- Details of a single change go in sub-bullets (two spaces + \`- \`), one fact per line. Max one level deep.
- Name the tool when it is not obvious (\`Travel Helper:\`, \`Price Checker:\`). Code, keys and file names in backticks.
- When the user must paste the loader again, start the entry with one \`> **Action needed: ...**\` line.
- Never edit changelog.js by hand: edit this file and run ./build.sh.
-->

The release version is the first line of \`core.js\`. Only the loader needs pasting into PDA again, and only when its version changes (0.6.0 is the latest). History before 0.15.0 was not recorded here (see the Git history).

## 0.19.2

### Fixed
- **D-pad: sliding to another direction kept walking the old way.** The pad now sends only what changed (it lets go of the old arrow, then presses the new one) and no longer repeats key presses while you hold.
- **D-pad: it bounced when you scrolled.** It is now fixed to the screen, in plain CSS, so scrolling never moves it. It only hides while there is no map on the page (a chest, a mini game).
- **D-pad: it showed on top of Speed Dial's own windows.** It now sits under them.
- **Christmas Town finds: the table was cramped and unreadable.** Each find is now a row with its picture, name, amount, price and total, and the totals are shown underneath.

### Changed
- **D-pad: diagonal walking.** Four small diagonal buttons in the corners, so you can walk in 8 directions. Sliding from one direction to a next one only changes the arrow that differs.
- **D-pad: new setting "Height on screen"** (CT Helper options > D-pad), next to Transparency.

## 0.19.1

### Fixed
- **Christmas Town Helper: the D-pad did not respond to touch.** It listened to touch events, which Speed Dial's touch guard hides on purpose for everything inside Speed Dial. It now uses pointer events, like the rest of Speed Dial. The Chest Decoder bar drags the same way.
- **Christmas Town Helper options: titles and rows overlapped.** The section titles now keep to their own space.

### Changed
- **D-pad: smaller, fixed spot.** It sits centred at the bottom of the map and stays there. It hides when no map is on screen (a chest, a mini game).
- **D-pad: smoother.** The glow glides from one button to the next while you slide, it does not flicker on diagonals, it keeps walking while you hold (like a held key) and gives a short buzz when you turn.
- **Christmas Town Helper: new look in the style of the Gym guide**, with its own icons instead of emoji: the CT Helper box, Chest Decoder, options, finds and mini game boxes.

## 0.19.0

### Changed
- **Christmas Town Helper: new D-pad instead of the joystick.** Four arrow buttons like in Guardian Tales. Hold one to walk, slide your finger to another one to change direction.
  - It sits in the middle of the screen, right above the dialog text, so it no longer covers it. It follows the text when the page scrolls.
  - Transparency: gear in the CT Helper box > D-pad > Transparency (20% to 100%).
- **Christmas Town Helper: new look.** The box, the Chest Decoder, the options and the mini game boxes now use the Speed Dial colours and buttons, in dark mode and light mode alike.
- **Chest Decoder: smarter advice.** The chest only gives 3 guesses, so the advice now counts the guesses you have left.
  - Last guess: it always suggests a code that can still be right, and shows your real chance.
  - Two guesses left: it picks the guess that tells the most codes apart, so the last guess has the best chance.
  - The header shows how many codes are possible and how many guesses are left. \`PROBE\` means a test guess that cannot win by itself, \`TRY\` means a possible code.

### Fixed
- **Christmas Town Helper: sliding left no longer moves the page.** Sliding on the D-pad (or dragging the Chest Decoder bar) used to pull Torn's sidebar along. Both now sit inside Speed Dial, which Torn's swipe handlers cannot see.
- **Chest Decoder: wrong "next code".** On the last guess it suggested a scan of new digits that could never open the chest.

## 0.18.0

### Added
- **Christmas Town Helper (new page feature).** Switch it on in Settings > Features (group Events); it runs on the Christmas Town page.
  - Highlights items, chests, keys, Santa and other NPCs on the map, and lists what is near you.
  - Mini game helpers: Word Fixer, Hangman, Typocalypse and Garland Assemble, and it hides the wrong prizes in Christmas Wreath, Snowball Shooter and Santa Claws.
  - Chest Decoder: type your guess, tap R / O / G like the game shows, and it suggests the next code.
  - Bigger map, fog and an on-screen joystick. These hide while a mini game is open.
  - Items Table: the items you found, with their value from the Torn API.
  - It only reads the page and never clicks for you. Its options are behind the gear in its box on the page.
  - Remove the standalone "Christmas Town Helper +" script from PDA first. The feature refuses to start while it is installed.

### Changed
- **Settings > About > Info: credits.** Each credit is now its own card (name, author, licence, where it is used) instead of one long line. The Christmas Town Helper credit is in there.

### Docs
- \`README.md\` and \`docs/using.md\` describe the new feature and credit its authors.

## 0.17.1

### Added
- **Red dot on the Settings gear.** The gear circle in the fan-out now shows the same dot, so you see that there is news before opening Settings.

### Changed
- **The "new" dot is red** (it was blue) on the gear, the menu button and the About row.
- **Smaller, same-size dots.** The dots on the gear, the menu button, the About row and Show More are now all the same small size.
- **The dot sits outside the box.** In Settings it now hangs on the outer corner of the menu button and the About row instead of inside them.

### Docs
- The changelog format is now written down (top of \`CHANGELOG.md\`, [docs/developing.md](docs/developing.md) and \`AGENTS.md\`), so every new entry follows the 0.16.0 layout.

## 0.17.0

### Added
- **Travel Helper 0.8.0: live market prices in Stocks.** Profit now uses the cheapest item market listing instead of Torn's slow market value.
  - Used for the best items of the list (up to 15, in stock, best profit first).
  - A row says \`market $X\` when the price is live and \`value $X\` when it is still Torn's market value.
  - The trip plan uses the same prices.
  - The Stocks refresh button asks again; otherwise a live price is reused for 2 minutes.
- **Price Checker: age note.** A yellow note says how old the data is when Torn built its answer more than 20 seconds before we asked. A refresh cannot make such data newer; it is the likely reason a listing is already gone on the market page.

### Changed
- Price Checker and Targets: the refresh button inside an item can be used every 5 seconds (it was 30) and says "Still loading..." while a refresh runs.

### Fixed
- **Refresh buttons that seemed to do nothing** (Price Checker, Targets, Travel Helper, Item Dock and the shared status check). Two causes, both fixed in the core:
  - Torn answers two identical requests within 30 seconds with the very same data, and the phone's browser could keep a copy too. Every request now asks for fresh data.
  - A request that stalled (bad connection) kept the window "busy" until you closed it. Requests now give up after 15 seconds and you can try again.

## 0.16.2

### Fixed
- About > Modules: the description of a tool no longer squeezes into a narrow column on the right and overlaps the rows below when you tap a row.

## 0.16.1

### Added
- Travel Helper: the card under a country now shows when you would **arrive** (and the one-way flight time) above the round trip and the time you are back.

### Changed
- Travel Helper: the country list and its card are taller (46% of the screen instead of 30%), so the trip plan fits without scrolling. The Stocks box is unchanged.

## 0.16.0

### Added
- **Settings > About** (the last page of the Settings menu). Three tabs:
  - **Modules**: every tool and page feature with a one-line explanation (tap a row), built from what is installed, so new tools appear by themselves.
  - **What's new**: this changelog. It opens first when a new version has not been looked at yet; a dot on the menu button and the About row shows that.
  - **Info**: version, API key and storage status, the hosts Speed Dial talks to, credits.
- \`build.sh\` now creates \`changelog.js\` from \`CHANGELOG.md\`, so the changelog is written once.
- Travel Helper: the country picker shows when you would arrive (for example \`arrive 01:46 PM\`) next to the flight time.

### Changed
- Travel Helper: Carry and Cash are no longer in the Stocks box. They are set from the trip plan under a country (**Carry ... Edit**).

## 0.15.3

### Added
- **Travel Helper 0.7.0: trip planning.**
  - New sort **Per hour** in the Stocks box (profit x carry / round trip time, stay included). It ignores shop stock, so an empty shelf keeps its place.
  - New settings **Carry** (items you can carry) and **Cash** (e.g. \`20m\`, \`500k\`; empty = no limit) in the Stocks box. Per hour and the trip plan use them.
  - Tapping a country shows a trip plan: **Bring** (cash to carry, ticket not included), **Profit**, **Per hour**, which items to buy, and whether stock or cash is the limit.
  - The plan fills your carry with the most profitable in-stock items.

### Changed
- **Out-of-stock items keep their rank.** They are no longer moved to the bottom of the Stocks list; they stay where they rank, dimmed.
- **New pop-ups for the country and sort pickers.** Same style as the Targets sort pop-up; they replace the plain white drop-down and the two Profit/Value buttons. The country list also shows each flight time.

## 0.15.2

### Changed
- **Idle circle slides less.** It now slides a **quarter** (not half) past the screen edge. The share is \`IDLE_HIDE\` at the top of \`core.js\`.

### Fixed
- **The idle look no longer starts over on every new page.** The time of the last touch is kept for the tab (sessionStorage).
  - A new page continues the countdown.
  - A page that follows an idle one starts already idle, without animating.

## 0.15.1

### Added
- **Idle look for the main circle.** After a few seconds without a touch it turns see-through and slides partly off the screen edge.
  - A touch on Speed Dial brings it back.
  - It stays visible while the tool circles are fanned out.
  - Tune or disable it with \`IDLE_MS\` at the top of \`core.js\`.

## 0.15.0 (loader 0.6.0)

> **Action needed: paste the new \`speed-dial.loader.user.js\` into PDA once.** Everything else arrives by itself. Before your next push, run \`./build.sh\` (see [docs/developing.md](docs/developing.md)).

### Changed
- **The loader downloads only what changed.** \`manifest.json\` now has a version per file.
  - A saved manifest younger than two minutes is trusted without any request.
  - Files whose version is unchanged are never requested again.
  - A changed file is fetched from a URL that carries its version, with a size check against stale copies from GitHub's cache.
  - A normal page load goes from about 15 downloads to none.
- **One broken file no longer stops everything.** Only \`store.js\` and \`core.js\` are required.
  - A module or feature that fails to download, has a syntax error or throws while loading is skipped.
  - A red box (tap to dismiss) and a Terminal line say which; the rest starts.
  - If GitHub is unreachable the saved copies are used, and the manifest is retried after 30 seconds.
- **\`build.sh\` does more.** It rewrites the \`v\` list in \`manifest.json\`, keeps \`SD.ver\` in step with \`core.js\`, and has a \`--check\` mode that changes nothing and fails when the manifest or the bundle is out of date.
- **The loader writes to the Terminal** (\`loader\`): files downloaded or reused, skipped files, manifest problems.
- **The loader's saved copies** now include the manifest and a version list under \`speedDial.src.@...\`. The old manifest copy and copies of files that left the manifest are removed automatically. None of it is in the Backup.

### Fixed
- **Wrong version in the Terminal and backups.** \`SD.ver\` said 0.14.1 while the file header said 0.14.2. It now always comes from the first line of \`core.js\`.

### Docs
- The README is now short; usage and development are split into [docs/using.md](docs/using.md) and [docs/developing.md](docs/developing.md).
- Newly written down: dragging the main circle, Item Dock, Gym Guide (and its GymIQ credit), the hosts Speed Dial talks to and what is sent to each, the release steps and versioning, and a reference for the shared helpers (\`SD.data\`, \`SD.dur\`, \`SD.spin\`, ...).
`; })();

} catch (e) { console.error('Speed Dial: changelog.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'changelog.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial: About page v0.1.1
// Not a circle of its own: Settings shows it as the last page of its menu (Settings > About) by calling SD.about.render(box, onSeen).
// Three tabs:
//   Modules     - every tool and every page feature, one line each; tap a row for what it does. Built from SD.mods / SD.features,
//                 so a new tool or feature shows up by itself. Text comes from `about` in SD.register({ ... }) or from DESC below.
//   What's new  - the changelog. CHANGELOG.md is embedded by build.sh as SD.changelogMd (file changelog.js); only Added / Changed / Fixed show.
//   Info        - version, API key and storage status, the hosts Speed Dial talks to, credits (one card per project, see CREDITS).
// The "new" dot (on the menu button and the About row in Settings) shows until What's new has been opened for the current version.
// Nothing here calls the API or touches the page.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const SEEN = 'speedDial.aboutSeen1';   // last version whose What's new was opened

  // one line per tool; a module can also bring its own: SD.register({ ..., about: '...' }) wins over this list
  const DESC = {
    itemdock: 'Your own short list of items. Tap one, confirm, and it is used without leaving the page.',
    travel: 'Flight times, when you are back, warnings, and foreign shop stock with profit and a trip plan.',
    targets: 'Players you keep an eye on, with live status and an Attack button.',
    market: 'Watchlist with alert prices, cheapest listings, margin check and a bazaar price suggestion.',
    calculator: 'A plain calculator with correct precedence and percentages.',
    notes: 'Titled notes, saved as you type. Nothing leaves the phone.',
    daily: 'Your own daily tasks. Ticks clear every day at midnight Torn time (TCT).',
    more: 'The launcher for every tool that is not on screen.',
    settings: 'Menu, Features, Shortcut, Backup, Terminal and this About page.'
  };

  const HOSTS = [
    ['api.torn.com', 'Player status, items, market and target data. Your API key goes here and nowhere else.'],
    ['www.torn.com', 'Using an item and your own navigation, with your normal logged-in session.'],
    ['raw.githubusercontent.com', 'Downloading Speed Dial\'s own code (the loader).'],
    ['yata.yt, api.prombot.co.uk', 'Foreign shop stock for the Travel Helper. No API key sent.']
  ];

  // credits, one card per project: [name, by, licence ('' when none), where it is used]. Add a line here when code or data from someone else is used.
  const CREDITS = [
    ['Christmas Town Helper +', 'Hardy [2131687] and zstorm [2268511]', 'MIT License', 'Christmas Town Helper (page feature)'],
    ['GymIQ', 'ClasixTV', 'MIT License', 'Gym Guide (page feature), ratio logic'],
    ['YATA and Prometheus', 'community services', '', 'Travel Helper, foreign stock data']
  ];

  const CSS = `
    #sdial .ab .tabs{display:flex;gap:4px;margin-bottom:6px}
    #sdial .ab .tabs button{flex:1;min-width:0;height:30px;padding:0 4px;border-radius:15px;font-size:12px;white-space:nowrap}
    #sdial .ab .tabs button.on{background:#25360f;border-color:var(--sd-green);color:#c6e66a}
    #sdial .ab .v{max-height:48vh;overflow-y:auto;touch-action:pan-y}
    #sdial .ab .h{display:flex;align-items:center;gap:6px;margin:8px 2px 5px;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:var(--sd-text2)}
    #sdial .ab .h:first-child{margin-top:2px}
    #sdial .ab .h:before{content:'';flex:0 0 auto;width:3px;height:14px;border-radius:2px;background:var(--sd-green)}
    #sdial .ab .it,#sdial .cz .ab .it{display:block;height:auto;padding:0;gap:0;margin-bottom:3px;border-radius:8px;background:var(--sd-bg2);border:1px solid var(--sd-line)}
    #sdial .ab .it .r{display:flex;align-items:center;gap:8px;width:100%;height:auto;min-height:38px;padding:0 10px;border:0;background:none;text-align:left;color:var(--sd-text);font-size:13px}
    #sdial .ab .it .ic{flex:0 0 20px;width:20px;display:flex;align-items:center;justify-content:center;font-size:15px}
    #sdial .ab .it .ic:empty{display:none}
    #sdial .ab .it .ic svg{width:18px;height:18px;stroke:var(--sd-text2);fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #sdial .ab .it .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .ab .it .tg{flex:0 0 auto;font-size:11px;color:var(--sd-dim)}
    #sdial .ab .it .tg.on{color:#c6e66a}
    #sdial .ab .it .ds{display:none;padding:0 10px 9px;font-size:12px;line-height:1.4;color:#bdbdbd}
    #sdial .ab .it .ds small{display:block;margin-top:4px;color:var(--sd-dim);font-size:11px}
    #sdial .ab .it.open .ds{display:block}
    #sdial .ab .rl{margin-bottom:4px;border-radius:8px;background:var(--sd-bg2);border:1px solid var(--sd-line)}
    #sdial .ab .rl .r{display:flex;align-items:center;gap:6px;width:100%;height:auto;min-height:38px;padding:0 10px;border:0;background:none;text-align:left;color:var(--sd-text);font-size:13px}
    #sdial .ab .rl .r b{font-weight:700}
    #sdial .ab .rl .r .rs{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--sd-dim);font-size:11px}
    #sdial .ab .rl .r .bd{flex:0 0 auto;padding:1px 7px;border-radius:9px;border:1px solid #4a4a4a;color:var(--sd-text2);font-size:10px}
    #sdial .ab .rl .r .bd.cur{border-color:var(--sd-green);color:#c6e66a}
    #sdial .ab .rl .rb{display:none;padding:0 10px 8px;font-size:12px;line-height:1.4;color:#bdbdbd}
    #sdial .ab .rl.open .rb{display:block}
    #sdial .ab .rb h4{margin:8px 0 3px;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:var(--sd-text2)}
    #sdial .ab .rb ul{margin:0;padding-left:16px}
    #sdial .ab .rb li{margin-bottom:3px}
    #sdial .ab .rb ul ul{margin-top:3px;list-style:circle}
    #sdial .ab .rb code{padding:0 3px;border-radius:3px;background:#2a2a2a;color:var(--sd-text2);font-size:11px}
    #sdial .ab .rb b{color:var(--sd-text)}
    #sdial .ab .kv{display:flex;gap:8px;justify-content:space-between;min-height:30px;align-items:center;padding:0 10px;margin-bottom:3px;border-radius:8px;background:var(--sd-bg2);border:1px solid var(--sd-line);font-size:12px}
    #sdial .ab .kv span{color:var(--sd-dim)}
    #sdial .ab .kv b{font-weight:600;color:var(--sd-text);text-align:right}
    #sdial .ab .hs{margin-bottom:3px;padding:6px 10px;border-radius:8px;background:var(--sd-bg2);border:1px solid var(--sd-line);font-size:12px;line-height:1.4}
    #sdial .ab .hs b{display:block;font-weight:600;color:var(--sd-text)}
    #sdial .ab .hs span{color:#bdbdbd}
    #sdial .ab .hs small{display:block;margin-top:2px;font-size:11px;color:var(--sd-dim)}
    #sdial .ab .nt{padding:6px 4px;font-size:11px;line-height:1.4;color:var(--sd-dim)}
    #sdial .ab .em{padding:10px 4px;font-size:12px;color:var(--sd-dim);text-align:center}
  `;

  // ---------- changelog: only the sections people care about, as plain data ----------
  const SHOW = /^(added|changed|fixed|removed)$/i;
  function parseLog(md) {
    const rel = [];
    let r = null, sec = null, last = null;
    String(md || '').split('\n').forEach(line => {
      let m;
      if ((m = /^##\s+(.+)$/.exec(line))) { r = { t: m[1].trim(), s: [] }; rel.push(r); sec = null; last = null; return; }
      if (!r) return;
      if ((m = /^###\s+(.+)$/.exec(line))) {
        sec = SHOW.test(m[1].trim()) ? { t: m[1].trim(), b: [] } : null;   // Docs and the like are left out
        if (sec) r.s.push(sec);
        last = null;
        return;
      }
      if (!sec) return;
      if ((m = /^(\s*)[-*]\s+(.+)$/.exec(line))) {
        if (m[1].length >= 2 && last) { last.sub.push(m[2]); return; }
        last = { x: m[2], sub: [] };
        sec.b.push(last);
        return;
      }
      if (/^\s+\S/.test(line) && last) {   // wrapped line of the previous bullet
        if (last.sub.length) last.sub[last.sub.length - 1] += ' ' + line.trim(); else last.x += ' ' + line.trim();
      }
    });
    return rel.filter(x => x.s.length);
  }
  // `code`, **bold** and [text](link) -> text; everything else is escaped first
  const fmt = s => SD.esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // ---------- tabs ----------
  function item(icon, name, tag, tagOn, desc, extra) {
    const d = document.createElement('div');
    d.className = 'it';
    d.innerHTML = '<button class="r"><span class="ic"></span><span class="nm"></span><span class="tg"></span></button><div class="ds"></div>';
    const ic = d.querySelector('.ic');
    if (icon && icon.charAt(0) === '<') ic.innerHTML = icon; else ic.textContent = icon || '';
    d.querySelector('.nm').textContent = name;
    const tg = d.querySelector('.tg');
    tg.textContent = tag;
    if (tagOn) tg.classList.add('on');
    const ds = d.querySelector('.ds');
    ds.appendChild(document.createTextNode(desc || 'No description yet.'));
    if (extra) { const sm = document.createElement('small'); sm.textContent = extra; ds.appendChild(sm); }
    d.querySelector('.r').addEventListener('click', () => d.classList.toggle('open'));
    return d;
  }
  const head = t => { const h = document.createElement('div'); h.className = 'h'; h.textContent = t; return h; };

  function tabModules(v) {
    v.appendChild(head('Tools'));
    SD.mods.filter(m => !m.href && typeof m.mount === 'function').forEach(m => {
      const tag = m.pinned ? 'always' : (SD.isFront && SD.isFront(m.id) ? 'on screen' : 'show more');
      v.appendChild(item(m.icon ? '<svg viewBox="0 0 24 24">' + m.icon + '</svg>' : (m.emoji || ''), m.label || m.id, tag, false, m.about || DESC[m.id]));
    });
    const groups = [], by = {};
    (SD.features || []).forEach(f => {
      const g = f.group || 'Other';
      if (!by[g]) { by[g] = []; groups.push(g); }
      by[g].push(f);
    });
    if (groups.length) {
      v.appendChild(head('Page features'));
      groups.forEach(g => by[g].forEach(f => {
        const on = !!(SD.featureOn && SD.featureOn(f.id));
        v.appendChild(item('', f.label || f.id, on ? 'on' : 'off', on, f.info, f.where ? 'Works on: ' + f.where : ''));
      }));
      const n = document.createElement('div');
      n.className = 'nt';
      n.textContent = 'Switch features on or off in Settings > Features. Choose which tools stay on screen in Settings > Menu.';
      v.appendChild(n);
    }
  }

  function tabNew(v) {
    const rel = parseLog(SD.changelogMd);
    if (!rel.length) {
      const e = document.createElement('div');
      e.className = 'em';
      e.textContent = 'The changelog is not available (changelog.js did not load).';
      v.appendChild(e);
      return;
    }
    rel.forEach((r, i) => {
      const ver = r.t.split(/\s+/)[0], rest = r.t.slice(ver.length).trim();
      const d = document.createElement('div');
      d.className = 'rl' + (i === 0 ? ' open' : '');
      d.innerHTML = '<button class="r"><b></b><span class="rs"></span></button><div class="rb"></div>';
      d.querySelector('b').textContent = 'v' + ver;
      d.querySelector('.rs').textContent = rest;
      if (ver === SD.ver) {
        const bd = document.createElement('span');
        bd.className = 'bd cur';
        bd.textContent = 'installed';
        d.querySelector('.r').appendChild(bd);
      }
      let h = '';
      r.s.forEach(sc => {
        h += '<h4>' + SD.esc(sc.t) + '</h4><ul>' + sc.b.map(b =>
          '<li>' + fmt(b.x) + (b.sub.length ? '<ul>' + b.sub.map(x => '<li>' + fmt(x) + '</li>').join('') + '</ul>' : '') + '</li>').join('') + '</ul>';
      });
      d.querySelector('.rb').innerHTML = h;
      d.querySelector('.r').addEventListener('click', () => d.classList.toggle('open'));
      v.appendChild(d);
    });
  }

  function tabInfo(v) {
    const st = window.__sdStore;
    const kv = (k, val) => {
      const d = document.createElement('div');
      d.className = 'kv';
      d.innerHTML = '<span></span><b></b>';
      d.querySelector('span').textContent = k;
      d.querySelector('b').textContent = val;
      v.appendChild(d);
    };
    v.appendChild(head('This install'));
    kv('Speed Dial', 'v' + (SD.ver || '?'));
    kv('API key', SD.hasKey ? 'available' : 'not available');
    kv('Storage', st && st.native ? 'PDA storage' : 'browser storage only');
    v.appendChild(head('Talks to'));
    HOSTS.forEach(h => {
      const d = document.createElement('div');
      d.className = 'hs';
      d.innerHTML = '<b></b><span></span>';
      d.querySelector('b').textContent = h[0];
      d.querySelector('span').textContent = h[1];
      v.appendChild(d);
    });
    const n = document.createElement('div');
    n.className = 'nt';
    n.textContent = 'Links only go to torn.com pages. Nothing else is sent anywhere. What Speed Dial did, including warnings and errors: Settings > Terminal.';
    v.appendChild(n);
    v.appendChild(head('Credits'));
    CREDITS.forEach(c => {
      const d = document.createElement('div');
      d.className = 'hs';
      d.innerHTML = '<b></b><span></span><small></small>';
      d.querySelector('b').textContent = c[0];
      d.querySelector('span').textContent = 'By ' + c[1];
      d.querySelector('small').textContent = (c[2] ? c[2] + ' \u00b7 ' : '') + c[3];
      v.appendChild(d);
    });
    const cn = document.createElement('div');
    cn.className = 'nt';
    cn.textContent = 'Code adapted from other projects keeps its authors and licence.';
    v.appendChild(cn);
  }

  const TABS = [['mods', 'Modules', tabModules], ['new', 'What\'s new', tabNew], ['info', 'Info', tabInfo]];

  SD.about = {
    // true until What's new has been opened for this version
    unseen: () => SD.read(SEEN, '') !== SD.ver,
    markSeen() { if (SD.read(SEEN, '') !== SD.ver) SD.write(SEEN, SD.ver); },
    // fills `box` (the About page of Settings); onSeen() runs after What's new was opened, so Settings can clear its dots
    render(box, onSeen) {
      SD.css('sd-about', CSS);
      box.innerHTML = '<div class="ab"><div class="tabs"></div><div class="v"></div></div>';
      const tabs = box.querySelector('.tabs'), v = box.querySelector('.v');
      function show(id) {
        tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === id));
        v.innerHTML = '';
        v.scrollTop = 0;
        try { TABS.find(t => t[0] === id)[2](v); } catch (e) { SD.log('about', id + ' tab failed: ' + e.message, 'e'); v.textContent = 'This tab failed to load.'; }
        if (id === 'new') { SD.about.markSeen(); if (onSeen) onSeen(); }
      }
      TABS.forEach(t => {
        const b = document.createElement('button');
        b.dataset.t = t[0];
        b.textContent = t[1];
        b.addEventListener('click', () => show(t[0]));
        tabs.appendChild(b);
      });
      show(SD.about.unseen() ? 'new' : 'mods');
    }
  };
})();

} catch (e) { console.error('Speed Dial: modules/about.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/about.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial module: Settings v0.12.1
// The pinned gear circle (always last, cannot be hidden). Pages are chosen from a Torn-style menu:
// tap the 3-line button, a list of pages opens, tap one to go there. To add a page later, add an entry
// to PAGES (id, label, icon, optional show hook) and a matching <div class="pg ID"> in the markup.
//   Menu          - two groups: "On screen" (max 3 circles) and "Show More" (everything else). The pin moves a module
//                   between the groups. Edit mode: drag the handle to reorder inside a group, and remove your own shortcuts.
//   Features      - on/off switch for every page feature (things that run on a Torn page, outside the circles).
//                   A row of filter chips on top (All + one per category, swipe it sideways), then one section per category
//                   (title + count) with a card per feature: name, "!" and the switch. The "!" opens a small pop-up with the
//                   one-line explanation and the page it works on. The chosen filter is remembered (speedDial.featcat1).
//   Shortcut      - your own emoji circles that open a torn.com page (this is the old "Add shortcut" module).
//   Backup        - Copy puts every saved item (Targets, notes, layout, shortcuts, ...) into one text, gzip-compressed (starts with SDB1:)
//                   when this phone supports it, plain JSON otherwise; Restore reads either kind back from the box (tap twice to confirm),
//                   writes it through SD.write and reloads the page. No API key is inside.
//   Terminal      - the debug log (SD.log in core.js): what Speed Dial did, API calls, storage writes, warnings and errors.
//                   Lines live in memory only; Save keeps a copy in storage so it survives a reload (view it with Saved).
//   About         - the last page of the menu: what each tool and feature does, the changelog and some info about this install
//                   (modules/about.js). The gear circle, the menu button and the About row show a red dot until What's new was opened for the current version.
// Nothing is read from or clicked on the page. Only torn.com pages are accepted.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.shortcuts1';   // same key as the old Shortcuts module, so saved shortcuts carry over
  const MAX = 8;
  const QUICK = ['\u{1F3E0}', '\u{1F6D2}', '\u{1F3E6}', '\u{1F3B0}', '\u2694\uFE0F', '\u{1F3E5}', '\u{1F4BC}', '\u{1F4E6}', '\u{1F3AF}', '\u2B50'];
  // shortcuts from storage/backup are re-checked every load: only torn.com links survive
  const cleanSc = a => (Array.isArray(a) ? a : []).filter(s => s && typeof s === 'object' && SD.safeHref(s.u)).slice(0, MAX).map(s => ({ id: String(s.id == null ? '' : s.id).replace(/[^a-z0-9]/gi, '').slice(0, 20) || Date.now().toString(36), e: String(s.e == null ? '' : s.e).slice(0, 16), n: String(s.n == null ? '' : s.n).slice(0, 40), u: SD.safeHref(s.u) }));
  let list = cleanSc(SD.read(LS, []));
  const save = () => SD.write(LS, list);

  const sid = s => 'sc-' + s.id;
  const reg = s => SD.register({ id: sid(s), label: s.n, emoji: s.e, href: s.u, ord: 500 });
  list.forEach(reg);

  // torn.com page only: "/bazaar.php", "torn.com/bazaar.php" or "https://www.torn.com/bazaar.php"
  const fixUrl = raw => {
    let u = String(raw || '').trim();
    if (/^(www\.)?torn\.com\//i.test(u)) u = 'https://' + u;
    return SD.safeHref(u);
  };

  // first emoji of the input (keeps skin tones and combined emoji in one piece)
  let PICT;
  try { PICT = new RegExp('\\p{Extended_Pictographic}', 'u'); } catch (e) { PICT = /[^\x00-\x7F]/; }
  const firstChar = s => {
    try {
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        const it = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)[Symbol.iterator]().next();
        return it.done ? '' : it.value.segment;
      }
    } catch (e) { /* Segmenter unsupported: fall through to Array.from below */ }
    return Array.from(s)[0] || '';
  };
  const emojiOf = raw => {
    const s = String(raw || '').trim();
    if (!s) return '\u2B50';
    const g = firstChar(s);
    return PICT.test(g) ? g : '';
  };

  const PIN = '<svg viewBox="0 0 24 24"><path d="M9 3.5h6l-.8 5.2 2.8 3.3v1.2H7V12l2.8-3.3z"/><line x1="12" y1="13.2" x2="12" y2="20.5"/></svg>';
  const GRIP = '<svg viewBox="0 0 24 24"><line x1="5" y1="8" x2="19" y2="8"/><line x1="5" y1="12" x2="19" y2="12"/><line x1="5" y1="16" x2="19" y2="16"/></svg>';
  const HAMB = '<svg viewBox="0 0 24 24"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>';

  // pages shown in the menu (order = order in the list). show(): optional, runs every time the page opens
  const ICON_MENU = '<svg viewBox="0 0 24 24"><line x1="9" y1="7" x2="20" y2="7"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="17" x2="20" y2="17"/><circle cx="5" cy="7" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17" r="1"/></svg>';
  const ICON_FEAT = '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="16" cy="12" r="2.5"/></svg>';
  const ICON_BK = '<svg viewBox="0 0 24 24"><line x1="12" y1="4" x2="12" y2="14"/><polyline points="8 10 12 14 16 10"/><line x1="5" y1="19" x2="19" y2="19"/></svg>';
  const ICON_TERM = '<svg viewBox="0 0 24 24"><polyline points="4 7 9 12 4 17"/><line x1="12" y1="17" x2="20" y2="17"/></svg>';
  const ICON_ABOUT = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="7.8" r=".6"/></svg>';
  const ICON_ADD = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>';

  const CSS = `
    #sdial .cz .nav{display:flex;align-items:center;gap:8px;height:34px;margin-bottom:6px}
    #sdial .cz .nw::after{content:'';position:absolute;top:-1px;right:-1px;width:6px;height:6px;border-radius:50%;background:var(--sd-red);border:1px solid var(--sd-bg);pointer-events:none}   /* red dot sits on the outer corner of the box, not inside it */
    #sdial .cz .nav .hb{position:relative;flex:0 0 auto;width:38px;height:var(--sd-h);padding:0;display:flex;align-items:center;justify-content:center}
    #sdial .cz .nav .hb svg{width:20px;height:20px;fill:none;stroke:var(--sd-text2);stroke-width:2;stroke-linecap:round}
    #sdial .cz .nav .hb.on{background:var(--sd-line);border-color:#5a5a5a}
    #sdial .cz .nav .cur{flex:1;min-width:0;font-size:13px;font-weight:700;color:var(--sd-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .cz .mn{display:none;max-height:42vh;overflow-y:auto;touch-action:pan-y;margin-bottom:2px;padding:2px 3px 0 0}   /* room for the dot on the corner of a row */
    #sdial .cz.nav-open .mn{display:block}
    #sdial .cz.nav-open .pg{display:none !important}
    #sdial .cz .mn .mi{position:relative;display:flex;align-items:center;gap:10px;width:100%;height:40px;padding:0 10px;margin-bottom:3px;border-radius:8px;border:1px solid transparent;background:var(--sd-bg2);color:var(--sd-text2);font-size:13px;text-align:left}
    #sdial .cz .mn .mi.on{background:var(--sd-line);color:#fff;border-color:#5a5a5a}
    #sdial .cz .mn .mi svg{flex:0 0 auto;width:18px;height:18px;fill:none;stroke:var(--sd-dim);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    #sdial .cz .mn .mi.on svg{stroke:var(--sd-text)}
    #sdial .cz .pg{display:none}
    #sdial .cz .pg.on{display:block}
    #sdial .cz .qk{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px}
    #sdial .cz .qk button{flex:0 0 auto;width:var(--sd-h);height:var(--sd-h);font-size:16px;padding:0}
    #sdial .cz .rw{display:flex;gap:6px;margin-bottom:6px}
    #sdial .cz input{min-width:0;height:var(--sd-hi);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text);font-size:13px;padding:0 8px}
    #sdial .cz .ie{flex:0 0 64px;text-align:center;font-size:16px}
    #sdial .cz .in,#sdial .cz .iu{flex:1}
    #sdial .cz button{height:var(--sd-h);border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px;padding:0 8px}
    #sdial .cz button:active{background:var(--sd-hov)}
    #sdial .cz .add,#sdial .cz .edit{width:100%}
    #sdial .cz .lst{touch-action:pan-y;margin-bottom:6px}
    #sdial .cz .lst.lm{max-height:30vh;overflow-y:auto}
    #sdial .cz .gh{display:flex;align-items:center;justify-content:space-between;height:22px;padding:0 4px;margin-bottom:3px;font-size:11px;color:var(--sd-dim);letter-spacing:.3px;text-transform:uppercase}
    #sdial .cz .gh b{font-weight:700;color:var(--sd-text2)}
    #sdial .cz .gh b.full{color:var(--sd-green)}
    #sdial .cz .ge{padding:8px 4px 10px;font-size:12px;color:#6f6f6f;text-align:center}
    #sdial .cz .it .pin{color:var(--sd-dim)}
    #sdial .cz .it .pin svg{stroke:var(--sd-dim)}
    #sdial .cz .it .pin.on{border-color:var(--sd-green);background:#25360f}
    #sdial .cz .it .pin.on svg{stroke:var(--sd-green);fill:rgba(133,178,0,.35)}
    #sdial .cz .it{display:flex;align-items:center;gap:8px;height:34px;padding:0 4px 0 10px;border-radius:8px;background:var(--sd-bg2);margin-bottom:3px;user-select:none;-webkit-user-select:none}
    #sdial .cz .it.drag{position:relative;z-index:5;background:var(--sd-line);box-shadow:0 4px 12px rgba(0,0,0,.55)}
    #sdial .cz .it .ix{width:20px;display:flex;align-items:center;justify-content:center;font-size:16px;flex:0 0 auto}
    #sdial .cz .it .ix svg{width:18px;height:18px}
    #sdial .cz .it .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .cz .it.off .ix,#sdial .cz .it.off .nm{opacity:.4}
    #sdial .cz .it .grip{display:none;align-items:center;justify-content:center;width:30px;height:34px;margin:0 0 0 -10px;touch-action:none;cursor:grab;flex:0 0 auto}
    #sdial .cz .it .grip svg{width:18px;height:18px;stroke:var(--sd-dim)}
    #sdial .cz.edit .it .grip{display:flex}
    #sdial .cz .it.drag .grip svg{stroke:var(--sd-text)}
    #sdial .cz .it .btn{height:26px;width:30px;padding:0;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
    #sdial .cz .it .btn svg{width:16px;height:16px}
    #sdial .cz .it .del{display:none;color:var(--sd-redt)}
    #sdial .cz.edit .it.cu .del{display:flex}
    #sdial .cz .fl{max-height:42vh;overflow-y:auto;touch-action:pan-y;margin-bottom:2px}
    #sdial .cz .fc{display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;touch-action:pan-x;margin:0 0 6px;padding-bottom:2px;-webkit-overflow-scrolling:touch;scrollbar-width:none}
    #sdial .cz .fc::-webkit-scrollbar{display:none}
    #sdial .cz .fc button{flex:0 0 auto;height:30px;padding:0 14px;border-radius:15px;white-space:nowrap;font-size:12px}
    #sdial .cz .fc button.on{background:#25360f;border-color:var(--sd-green);color:#c6e66a}
    #sdial .cz .fh{display:flex;align-items:center;gap:6px;margin:8px 2px 5px;font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:var(--sd-text2)}
    #sdial .cz .fh:first-child{margin-top:2px}
    #sdial .cz .fh:before{content:'';flex:0 0 auto;width:3px;height:14px;border-radius:2px;background:var(--sd-green)}
    #sdial .cz .fh i{font-style:normal;font-weight:400;color:var(--sd-dim)}
    #sdial .cz .fe{padding:10px 4px;color:var(--sd-dim);font-size:12px;text-align:center}
    #sdial .cz .fw{border-radius:8px;background:var(--sd-bg2);border:1px solid var(--sd-line);margin-bottom:4px}
    #sdial .cz .fr{display:flex;align-items:center;gap:8px;min-height:40px;padding:0 8px 0 10px}
    #sdial .cz .fr .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #sdial .cz .fr .inf{flex:0 0 auto;width:26px;height:26px;padding:0;border-radius:50%;border:1px solid #4a4a4a;background:none;color:var(--sd-dim);font-size:13px;font-weight:700;line-height:1}
    #sdial .cz .fr .inf:active{background:var(--sd-line);border-color:var(--sd-dim);color:var(--sd-text)}
    #sdial .cz .fr .sw{flex:0 0 auto;position:relative;width:40px;height:24px;padding:0;border-radius:12px;border:1px solid #444;background:#1a1a1a;transition:background .12s,border-color .12s}
    #sdial .cz .fr .sw i{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#777;transition:transform .12s,background .12s}
    #sdial .cz .fr .sw.on{background:#25360f;border-color:var(--sd-green)}
    #sdial .cz .fr .sw.on i{transform:translateX(16px);background:var(--sd-green)}
    #sdial .cz .tm .fr{padding:0 4px 0 6px;min-height:34px;margin-bottom:4px}
    #sdial .cz .tm .fr .sw{flex:0 0 auto;position:relative;width:40px;height:24px;padding:0;border-radius:12px;border:1px solid #444;background:#1a1a1a;transition:background .12s,border-color .12s}
    #sdial .cz .tm .fr .sw i{position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#777;transition:transform .12s,background .12s}
    #sdial .cz .tm .fr .sw.on{background:#25360f;border-color:var(--sd-green)}
    #sdial .cz .tm .fr .sw.on i{transform:translateX(16px);background:var(--sd-green)}
    #sdial .cz .tm .bar{display:flex;gap:4px;margin-bottom:4px}
    #sdial .cz .tm .bar button{flex:1 1 0;min-width:0;height:28px;padding:0 2px;font-size:11px}
    #sdial .cz .tm .bar button.on{background:var(--sd-line);border-color:#5a5a5a;color:#fff}
    #sdial .cz .tm .bar button:disabled{opacity:.35}
    #sdial .cz .tm .out{height:34vh;min-height:120px;overflow-y:auto;overflow-x:hidden;touch-action:pan-y;overscroll-behavior:contain;padding:4px 5px;border-radius:8px;background:#0f0f0f;border:1px solid #2c2c2c;font:10px/1.35 ui-monospace,Menlo,Consolas,monospace;margin-bottom:4px;-webkit-user-select:text;user-select:text}
    #sdial .cz .tm .ln{word-break:break-all;color:var(--sd-text2);padding:1px 0}
    #sdial .cz .tm .ln .tt{color:#6f6f6f}
    #sdial .cz .tm .ln .tg{color:#7f93b8}
    #sdial .cz .tm .ln.w{color:var(--sd-yel)}
    #sdial .cz .tm .ln.e{color:var(--sd-redt)}
    #sdial .cz .tm .ln.w .tg,#sdial .cz .tm .ln.e .tg{color:inherit}
    #sdial .cz .tm .none{padding:10px 4px;text-align:center;color:#6f6f6f}
    #sdial .cz .tm .ct{margin-bottom:4px;font-size:10px;color:var(--sd-dim);text-align:right}
    #sdial .cz .bk .bn{margin:0 2px 6px;font-size:12px;line-height:1.4;color:var(--sd-dim)}
    #sdial .cz .bk .bi{margin:0 2px 6px;font-size:12px;color:var(--sd-text2)}
    #sdial .cz .bk .bx{display:block;width:100%;box-sizing:border-box;height:96px;resize:none;padding:6px 8px;border-radius:8px;border:1px solid var(--sd-line2);background:#0f0f0f;color:var(--sd-text2);font:10px/1.35 ui-monospace,Menlo,Consolas,monospace;word-break:break-all;outline:none;touch-action:pan-y;user-select:text;-webkit-user-select:text;margin-bottom:6px}
    #sdial .cz .bk .bx:focus{border-color:var(--sd-blue)}
    #sdial .cz .bk .brow{display:flex;gap:6px}
    #sdial .cz .bk .brow button{flex:1 1 0;min-width:0;padding:0 4px}
    #sdial .cz .bk .br.arm{border-color:var(--sd-red);background:#3a1f1d;color:#f1b5b0}
    #sdial .sdtip{position:fixed;left:0;top:0;right:0;bottom:0;z-index:5000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.5)}
    #sdial .sdtip .tc{width:100%;max-width:240px;padding:12px 14px;border-radius:12px;border:1px solid var(--st);background:var(--sd-bg);color:var(--sd-text);box-shadow:0 8px 24px rgba(0,0,0,.6)}
    #sdial .sdtip .th{font-size:13px;font-weight:700}
    #sdial .sdtip .tx{margin-top:4px;font-size:12px;line-height:1.4;color:#bdbdbd}
    #sdial .sdtip .tp{display:flex;align-items:center;gap:6px;margin-top:10px;font-size:12px;color:var(--sd-bluet)}
    #sdial .sdtip .tp svg{flex:0 0 auto;width:16px;height:16px;stroke:var(--sd-bluet)}
    #sdial .sdtip .tk{width:100%;height:var(--sd-h);margin-top:10px;padding:0 8px;border-radius:8px;border:1px solid var(--sd-line);background:var(--sd-bg2);color:var(--sd-text2);font-size:12px}
    #sdial .sdtip .tk:active{background:var(--sd-hov)}
  `;

  function mount(ctx) {
    SD.css('sd-settings', CSS);
    const el = ctx.el;
    el.className = 'cz';
    el.innerHTML =
      '<div class="nav"><button class="hb" aria-label="Pages" aria-expanded="false">' + HAMB + '</button><span class="cur"></span></div>' +
      '<div class="mn"></div>' +
      '<div class="pg pm on">' +
        '<div class="gh"><span>On screen</span><b class="cnt"></b></div><div class="lst lf"></div>' +
        '<div class="gh"><span>Show More</span></div><div class="lst lm"></div>' +
        '<button class="edit">Edit</button></div>' +
      '<div class="pg pf"><div class="fc"></div><div class="fl"></div></div>' +
      '<div class="pg pb"><div class="bk">' +
        '<div class="bi"></div>' +
        '<textarea class="bx" placeholder="Copy puts your backup here. To restore, paste a backup here and tap Restore." autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>' +
        '<div class="brow"><button class="bc">Copy</button><button class="br">Restore</button></div>' +
        '<div class="bn">The backup is a short compressed text (starts with SDB1:). Restore writes the items in the box over your current ones (items not in the backup stay) and reloads the page. Not included: API key (never stored), Terminal logs, price caches.</div>' +
      '</div></div>' +
      '<div class="pg pt"><div class="tm">' +
        '<div class="fr"><span class="nm">Logging</span><button class="sw" role="switch" aria-label="Logging"><i></i></button></div>' +
        '<div class="bar"><button data-v="live">Live</button><button data-v="saved">Saved</button><button data-v="prob">Problems</button></div>' +
        '<div class="bar"><button data-f="i">All</button><button data-f="w">Warn+</button><button data-f="e">Errors</button></div>' +
        '<div class="out"></div><div class="ct"></div>' +
        '<div class="bar"><button class="tp">Pause</button><button class="tc">Clear</button><button class="tcp">Copy</button><button class="ts">Save</button></div>' +
      '</div></div>' +
      '<div class="pg pa">' +
        '<div class="qk"></div>' +
        '<div class="rw"><input class="ie" maxlength="12" placeholder="Emoji" autocomplete="off"><input class="in" maxlength="20" placeholder="Name" autocomplete="off"></div>' +
        '<div class="rw"><input class="iu" placeholder="/page.php?sid=..." autocomplete="off" autocapitalize="off" spellcheck="false"><button class="here">This page</button></div>' +
        '<button class="add">Add</button>' +
      '</div>' +
      '<div class="pg pi"></div>';
    const qk = el.querySelector('.qk'), lf = el.querySelector('.lf'), lm = el.querySelector('.lm'), cnt = el.querySelector('.cnt'), fl = el.querySelector('.fl'), fc = el.querySelector('.fc');
    const inE = el.querySelector('.ie'), inN = el.querySelector('.in'), inU = el.querySelector('.iu');
    const hb = el.querySelector('.hb'), cur = el.querySelector('.cur'), mn = el.querySelector('.mn');
    let drag = null;

    // ----- page navigation: 3-line button opens the list of pages, tapping one opens that page -----
    const PAGES = [
      { id: 'pm', label: 'Menu', icon: ICON_MENU, show: () => renderList() },
      { id: 'pf', label: 'Features', icon: ICON_FEAT, show: () => renderFeat() },
      { id: 'pa', label: 'Shortcut', icon: ICON_ADD },
      { id: 'pb', label: 'Backup', icon: ICON_BK, show: () => paintBk() },
      { id: 'pt', label: 'Terminal', icon: ICON_TERM, show: () => startTerm() },
      { id: 'pi', label: 'About', icon: ICON_ABOUT, show: () => renderAbout() }   // keep last: it sits at the bottom of the menu
    ];

    // ----- About page (modules/about.js): drawn on demand; the dot says "What's new" has not been opened for this version -----
    function paintNew() {
      const nw = !!(SD.about && SD.about.unseen && SD.about.unseen());
      hb.classList.toggle('nw', nw);
      const mi = mn.querySelector('.mi[data-p="pi"]');
      if (mi) mi.classList.toggle('nw', nw);
      if (SD.paintDots) SD.paintDots();   // the gear circle follows
    }
    function renderAbout() {
      const box = el.querySelector('.pg.pi');
      if (SD.about && SD.about.render) SD.about.render(box, paintNew);
      else box.innerHTML = '<div class="fe">About is not available (modules/about.js did not load).</div>';
    }

    function setNav(open) {
      el.classList.toggle('nav-open', open);
      hb.classList.toggle('on', open);
      hb.setAttribute('aria-expanded', open ? 'true' : 'false');
      closeTip();
    }

    function showPage(id) {
      const p = PAGES.find(x => x.id === id) || PAGES[0];
      stopTerm();
      cur.textContent = p.label;
      el.querySelectorAll('.pg').forEach(g => g.classList.toggle('on', g.classList.contains(p.id)));
      mn.querySelectorAll('.mi').forEach(b => b.classList.toggle('on', b.dataset.p === p.id));
      setNav(false);
      if (p.show) p.show();
    }

    PAGES.forEach(p => {
      const b = document.createElement('button');
      b.className = 'mi';
      b.dataset.p = p.id;
      b.innerHTML = p.icon + '<span></span>';
      b.querySelector('span').textContent = p.label;
      b.addEventListener('click', () => showPage(p.id));
      mn.appendChild(b);
    });
    hb.addEventListener('click', () => setNav(!el.classList.contains('nav-open')));
    paintNew();

    // ----- backup page: Copy = every saved key as one JSON text, Restore = write such a text back -----
    const bk = el.querySelector('.bk');
    const bx = bk.querySelector('.bx'), bInfo = bk.querySelector('.bi'), bCopy = bk.querySelector('.bc'), bRest = bk.querySelector('.br');
    const BK_EXCL = /^(speedDial\.(log1|problems1)|itemDock\.adj|travelHelper\.mv)$/;   // debug logs and caches are not worth carrying over
    const bkOk = k => { const st = window.__sdStore; return !!(st && st.accepts && st.accepts(k)) && !BK_EXCL.test(k); };
    const bkKeys = () => { const st = window.__sdStore; return st && st.keys ? st.keys().filter(bkOk) : []; };
    let rArm = 0, rT = 0;
    function disarmRest() { clearTimeout(rT); rArm = 0; bRest.classList.remove('arm'); bRest.textContent = 'Restore'; }
    function paintBk() {
      const ks = bkKeys();
      let n = 0;
      ks.forEach(k => { const r = window.__sdStore.get(k); if (r) n += r.length; });
      bInfo.textContent = ks.length + ' saved item' + (ks.length === 1 ? '' : 's') + ' (' + (n / 1024).toFixed(1) + ' KB)' + (window.__sdStore && window.__sdStore.native ? '' : ' - no PDA storage here, browser storage only');
    }
    function buildBackup() {
      const data = {};
      bkKeys().sort().forEach(k => {
        try { const v = JSON.parse(window.__sdStore.get(k)); if (v != null) data[k] = v; }
        catch (e) { SD.log('backup', 'skipped ' + k + ' (bad JSON)', 'w'); }
      });
      return { n: Object.keys(data).length, text: JSON.stringify({ app: 'speed-dial', fmt: 1, ver: SD.ver, t: new Date().toISOString(), data }) };
    }
    // gzip + base64 with the browser's own streams (no library). Needs CompressionStream; without it Copy falls back to plain JSON.
    const MAGIC = 'SDB1:';
    async function gz(text) {
      const cs = new CompressionStream('gzip');
      const w = cs.writable.getWriter();
      w.write(new TextEncoder().encode(text)).catch(() => {});   // a failure shows up on the read side below
      w.close().catch(() => {});
      const buf = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
      return btoa(s);
    }
    async function gunz(b64) {
      const bin = atob(b64.replace(/\s+/g, ''));
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const ds = new DecompressionStream('gzip');
      const w = ds.writable.getWriter();
      w.write(u).catch(() => {});
      w.close().catch(() => {});
      return await new Response(ds.readable).text();
    }
    // the box holds either a compressed backup (SDB1:...) or plain JSON (older copies, or phones without CompressionStream)
    async function readBackup(txt) {
      if (txt.indexOf(MAGIC) !== 0) return parseBackup(txt);
      if (typeof DecompressionStream !== 'function') return { err: 'This phone cannot unpack a compressed backup' };
      let plain;
      try { plain = await gunz(txt.slice(MAGIC.length)); }
      catch (e) { return { err: 'Could not unpack the backup (text cut off or changed)' }; }
      return parseBackup(plain);
    }
    // ----- restore safety: a backup is text from outside, so values are checked before they are saved -----
    // generic: drop dangerous object keys, cap depth / size / string length. specific: shortcuts (links) and Targets (ids, names, numbers).
    const BAD = new Set(['__proto__', 'constructor', 'prototype']);
    const deep = (v, d) => {
      if (d > 8) return null;
      if (typeof v === 'string') return v.slice(0, 5000);
      if (v === null || typeof v === 'number' || typeof v === 'boolean') return (typeof v === 'number' && !isFinite(v)) ? 0 : v;
      if (Array.isArray(v)) return v.slice(0, 1000).map(x => deep(x, d + 1));
      if (typeof v === 'object') { const r = {}; Object.keys(v).slice(0, 500).forEach(k => { if (!BAD.has(k)) r[k] = deep(v[k], d + 1); }); return r; }
      return null;
    };
    const num = (x, dflt) => { x = +x; return isFinite(x) ? x : (dflt || 0); };
    const noTag = s => String(s == null ? '' : s).replace(/[<>]/g, '').trim();
    function cleanBk(k, v) {
      v = deep(v, 0);
      if (k === 'speedDial.shortcuts1') return cleanSc(v);
      if (k === 'speedDial.targets1') {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
        v.rt = num(v.rt);
        v.list = (Array.isArray(v.list) ? v.list : []).filter(t => t && typeof t === 'object' && Number.isInteger(+t.id) && +t.id > 0).slice(0, 150).map(t => {
          const st = t.st && typeof t.st === 'object' ? { state: noTag(t.st.state).slice(0, 30), desc: noTag(t.st.desc).slice(0, 200), det: noTag(t.st.det).slice(0, 200), until: num(t.st.until), t: num(t.st.t) } : null;
          return { id: +t.id, name: noTag(t.name).slice(0, 40), lv: num(t.lv), st };
        });
        return v;
      }
      if (k === 'travelHelper.v1' && v && typeof v === 'object' && !Array.isArray(v)) { v.stay = num(v.stay); }
      return v;
    }
    function parseBackup(txt) {
      let o;
      try { o = JSON.parse(txt); } catch (e) { return { err: 'Not a valid backup (text cut off or changed)' }; }
      if (!o || o.app !== 'speed-dial' || !o.data || typeof o.data !== 'object' || Array.isArray(o.data)) return { err: 'This is not a Speed Dial backup' };
      const all = Object.keys(o.data), keys = all.filter(k => bkOk(k) && o.data[k] != null);
      keys.forEach(k => { o.data[k] = cleanBk(k, o.data[k]); });   // never trust the pasted text: clean every value before it is written
      for (let i = keys.length - 1; i >= 0; i--) if (o.data[keys[i]] == null) keys.splice(i, 1);
      if (all.length > keys.length) SD.log('backup', 'restore: ignored ' + (all.length - keys.length) + ' key(s) not allowed or empty', 'w');
      if (!keys.length) return { err: 'The backup has no data to restore' };
      return { o, keys };
    }
    bCopy.addEventListener('click', async () => {
      disarmRest();
      const b = buildBackup();
      if (!b.n) return SD.toast('Nothing saved yet');
      let out = b.text, how = 'plain';
      if (typeof CompressionStream === 'function') {
        try {
          const z = MAGIC + await gz(b.text);
          if (z.length < b.text.length) { out = z; how = 'gzip'; }
        } catch (e) { SD.log('backup', 'compression failed, plain JSON used: ' + (e && e.message || e), 'w'); }
      } else SD.log('backup', 'no CompressionStream in this phone: plain JSON used', 'w');
      if (!ctx.alive) return;
      bx.value = out;
      const kb = n => (n / 1024).toFixed(1) + ' KB';
      SD.log('backup', 'copy: ' + b.n + ' key(s), ' + b.text.length + ' B -> ' + out.length + ' B (' + how + ')');
      const ok = await copyText(out);
      SD.toast(ok ? 'Copied backup (' + b.n + ' items, ' + kb(out.length) + (how === 'gzip' ? ' instead of ' + kb(b.text.length) : '') + ')' : 'Could not copy. Select the text in the box and copy it by hand.');
      if (!ok) { bx.focus(); bx.select(); }
    });
    bx.addEventListener('input', disarmRest);
    let rBusy = false;
    bRest.addEventListener('click', async () => {
      if (rBusy) return;
      const txt = bx.value.trim();
      if (!txt) return SD.toast('Paste a backup into the box first');
      if (txt.length > 1500000) return SD.toast('That text is too big for a backup');
      rBusy = true;
      let p;
      try { p = await readBackup(txt); } finally { rBusy = false; }
      if (!ctx.alive) return;
      if (p.err) { disarmRest(); SD.log('backup', 'restore refused: ' + p.err, 'w'); return SD.toast(p.err); }
      if (!rArm) {   // first tap arms, second tap restores
        rArm = 1;
        bRest.classList.add('arm');
        bRest.textContent = 'Restore ' + p.keys.length + '? Tap again';
        rT = setTimeout(() => { if (ctx.alive) disarmRest(); }, 4000);
        return;
      }
      disarmRest();
      p.keys.forEach(k => SD.write(k, p.o.data[k]));
      SD.log('backup', 'restore: wrote ' + p.keys.length + ' key(s) from a backup made with v' + (p.o.ver || '?'));
      SD.toast('Restored ' + p.keys.length + ' items. Reloading...');
      const st = window.__sdStore;
      let tries = 0;
      const wait = () => {   // reload only once PDA storage really has the new data, or the old data would come back
        if (!st || !st.pending) { setTimeout(() => location.reload(), 500); return; }
        if (tries++ > 25) { SD.log('backup', 'restore: could not save to PDA storage in time', 'e'); SD.toast('Restored, but PDA storage did not confirm. Not reloading; try again.'); return; }
        st.flush();
        setTimeout(wait, 160);
      };
      wait();
    });

    // ----- terminal page: the debug log. Lines are only drawn while this page is open (no timers: new lines arrive as events) -----
    const tm = el.querySelector('.tm');
    const out = tm.querySelector('.out'), ct = tm.querySelector('.ct'), tsw = tm.querySelector('.sw');
    const bP = tm.querySelector('.tp'), bC = tm.querySelector('.tc'), bCp = tm.querySelector('.tcp'), bS = tm.querySelector('.ts');
    const T = { view: 'live', lvl: 'i', paused: false, unsub: null, n: 0 };
    const RANK = { i: 0, w: 1, e: 2 };
    const MAXLINES = 300;

    const source = () => (T.view === 'saved' ? SD.logSaved() : T.view === 'prob' ? SD.problems() : SD.logs());
    const when = t => {   // problems can be old: add the date when it is not today
      const d = new Date(t), n = new Date();
      return (d.toDateString() === n.toDateString() ? '' : d.toLocaleDateString([], { day: '2-digit', month: 'short' }) + ' ') + SD.logTime(t);
    };
    const passes = e => RANK[e.l] >= RANK[T.lvl];
    const lineEl = e => {
      const d = document.createElement('div');
      d.className = 'ln ' + e.l;
      const a = document.createElement('span'), b = document.createElement('span');
      a.className = 'tt'; a.textContent = (T.view === 'prob' ? when(e.t) : SD.logTime(e.t)) + ' ';
      b.className = 'tg'; b.textContent = e.g + ' ';
      d.appendChild(a); d.appendChild(b); d.appendChild(document.createTextNode(e.m + (T.view === 'prob' && e.c > 1 ? '  (x' + e.c + ')' : '')));
      return d;
    };
    const count = () => {
      ct.textContent = T.n + (T.view === 'prob' ? ' problem' : ' line') + (T.n === 1 ? '' : 's') + (T.view === 'live' && T.paused ? ' (paused)' : '') + (T.view === 'live' && !SD.logIsOn() ? ' (logging is off)' : '');
    };
    function drawTerm() {
      out.innerHTML = '';
      const rows = source().filter(passes);
      T.n = rows.length;
      if (!rows.length) {
        const n = document.createElement('div');
        n.className = 'none';
        n.textContent = T.view === 'saved' ? 'Nothing saved yet. Tap Save in Live.' : T.view === 'prob' ? 'No problems saved. Warnings and errors are kept here automatically.' : 'No lines.';
        out.appendChild(n);
      } else rows.forEach(e => out.appendChild(lineEl(e)));
      out.scrollTop = out.scrollHeight;
      count();
    }
    const onLine = e => {
      if (T.view === 'prob') { if (e === null || e.l !== 'i') { drawTerm(); paintTerm(); } return; }   // a new problem while Problems is open
      if (T.view !== 'live') return;
      if (e === null) { drawTerm(); return; }                    // Clear
      if (T.paused || !passes(e)) return;
      const nearEnd = out.scrollHeight - out.scrollTop - out.clientHeight < 30;
      const none = out.querySelector('.none');
      if (none) none.remove();
      out.appendChild(lineEl(e));
      T.n++;
      while (out.children.length > MAXLINES) { out.removeChild(out.firstChild); T.n--; }
      if (nearEnd) out.scrollTop = out.scrollHeight;
      count();
    };
    function paintTerm() {
      tm.querySelectorAll('.bar button[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === T.view));
      tm.querySelectorAll('.bar button[data-f]').forEach(b => b.classList.toggle('on', b.dataset.f === T.lvl));
      const on = SD.logIsOn();
      tsw.classList.toggle('on', on);
      tsw.setAttribute('aria-checked', on ? 'true' : 'false');
      bP.textContent = T.paused ? 'Resume' : 'Pause';
      bP.disabled = T.view !== 'live';
      bS.disabled = T.view === 'prob' || (!SD.logIsOn() && !SD.logs().length);
      const np = SD.problems().length, pb = tm.querySelector('.bar button[data-v="prob"]');
      if (pb) pb.textContent = 'Problems' + (np ? ' (' + np + ')' : '');
    }
    function startTerm() {
      stopTerm();
      T.unsub = SD.logSub(onLine);
      paintTerm();
      drawTerm();
    }
    function stopTerm() { if (T.unsub) { T.unsub(); T.unsub = null; } }

    tm.querySelectorAll('.bar button[data-v]').forEach(b => b.addEventListener('click', () => { T.view = b.dataset.v; paintTerm(); drawTerm(); }));
    tm.querySelectorAll('.bar button[data-f]').forEach(b => b.addEventListener('click', () => { T.lvl = b.dataset.f; paintTerm(); drawTerm(); }));
    tsw.addEventListener('click', () => { SD.logSet(!SD.logIsOn()); paintTerm(); count(); });
    bP.addEventListener('click', () => { T.paused = !T.paused; if (!T.paused) drawTerm(); paintTerm(); count(); });
    bC.addEventListener('click', () => {
      if (T.view === 'saved') { SD.logUnsave(); drawTerm(); SD.toast('Saved log cleared'); }
      else if (T.view === 'prob') { SD.problemsClear(); paintTerm(); drawTerm(); SD.toast('Problems cleared'); }
      else SD.logClear();
    });
    bS.addEventListener('click', () => {
      const n = SD.logSave();
      SD.toast('Saved ' + n + ' line' + (n === 1 ? '' : 's'));
      if (T.view === 'saved') drawTerm();
    });
    bCp.addEventListener('click', () => {
      const rows = source().filter(passes);
      const head = 'Speed Dial v' + SD.ver + ' | ' + (T.view === 'saved' ? 'saved log' : T.view === 'prob' ? 'problem log' : 'live log') + ' | native storage: ' + (window.__sdStore && window.__sdStore.native ? 'yes' : 'no') + ' | ' + rows.length + ' line(s)';
      const text = head + '\n' + rows.map(e => (T.view === 'prob' ? when(e.t) : SD.logTime(e.t)) + ' [' + e.g + '] ' + (e.l === 'e' ? 'ERROR ' : e.l === 'w' ? 'WARN ' : '') + e.m + (T.view === 'prob' && e.c > 1 ? ' (x' + e.c + ')' : '')).join('\n');
      copyText(text).then(ok => SD.toast(ok ? 'Copied ' + rows.length + ' line(s)' : 'Could not copy. Select the text and copy it by hand.'));
    });
    // clipboard API when the page allows it, otherwise the old selection trick
    function copyText(text) {
      const old = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0;width:1px;height:1px';
          (document.getElementById('sdial') || document.body).appendChild(ta);
          ta.focus(); ta.select();
          const ok = document.execCommand('copy');
          ta.remove();
          return ok;
        } catch (e) { return false; }
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => old());
      } catch (e) { /* clipboard API blocked: fall through to the execCommand copy below */ }
      return Promise.resolve(old());
    }

    // ----- features page: on/off per feature, "!" opens a small pop-up -----
    let tip = null;
    function closeTip() { if (tip) { tip.remove(); tip = null; } }
    // lives in #sdial (not inside the window, which clips and moves), so it is centred on the screen
    function openTip(f) {
      closeTip();
      const t = document.createElement('div');
      t.className = 'sdtip';
      t.innerHTML = '<div class="tc" role="dialog"><div class="th"></div><div class="tx"></div><div class="tp"><svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.2a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.5"/></svg><span></span></div><button class="tk">OK</button></div>';
      t.querySelector('.th').textContent = f.label;
      t.querySelector('.tx').textContent = f.info || '';
      const tp = t.querySelector('.tp');
      if (f.where) tp.querySelector('span').textContent = f.where; else tp.remove();
      t.addEventListener('click', e => { if (e.target === t || e.target.closest('.tk')) closeTip(); });
      (document.getElementById('sdial') || document.body).appendChild(t);
      tip = t;
    }

    const FCK = 'speedDial.featcat1';   // the filter chip you picked last
    let fcat = SD.read(FCK, 'All');
    if (typeof fcat !== 'string') fcat = 'All';
    const groupOf = f => f.group || 'Other';

    function renderFeat() {
      closeTip();
      const keep = fc.scrollLeft;
      fc.innerHTML = '';
      fl.innerHTML = '';
      if (!SD.features.length) {
        const e = document.createElement('div');
        e.className = 'fe';
        e.textContent = 'No features installed yet.';
        fl.appendChild(e);
        return;
      }
      // categories: alphabetical, "Other" last
      const names = Array.from(new Set(SD.features.map(groupOf))).sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b));
      if (fcat !== 'All' && names.indexOf(fcat) < 0) fcat = 'All';
      ['All'].concat(names).forEach(n => {
        const b = document.createElement('button');
        b.textContent = n;
        b.className = n === fcat ? 'on' : '';
        b.addEventListener('click', () => { fcat = n; SD.write(FCK, fcat); renderFeat(); });
        fc.appendChild(b);
      });
      fc.scrollLeft = keep;
      names.filter(n => fcat === 'All' || n === fcat).forEach(n => {
        const list = SD.features.filter(f => groupOf(f) === n).sort((a, b) => a.label.localeCompare(b.label));
        const h = document.createElement('div');
        h.className = 'fh';
        h.innerHTML = '<span></span><i>' + list.length + '</i>';
        h.firstChild.textContent = n;
        fl.appendChild(h);
        list.forEach(f => {
          const w = document.createElement('div');
          w.className = 'fw';
          w.innerHTML = '<div class="fr"><span class="nm"></span><button class="inf" aria-label="About this feature">!</button>' +
            '<button class="sw" role="switch"><i></i></button></div>';
          w.querySelector('.nm').textContent = f.label;
          const sw = w.querySelector('.sw');
          const paint = () => {
            const on = SD.featureOn(f.id);
            sw.classList.toggle('on', on);
            sw.setAttribute('aria-checked', on ? 'true' : 'false');
          };
          paint();
          w.querySelector('.inf').addEventListener('click', () => openTip(f));
          sw.addEventListener('click', () => {
            const now = !SD.featureOn(f.id);
            SD.setFeature(f.id, now);
            paint();
            if (now && !SD.featureFits(f.id) && f.where) SD.toast(f.label + ' is on. It starts on: ' + f.where);
          });
          fl.appendChild(w);
        });
      });
    }

    // ----- add shortcut page -----
    QUICK.forEach(e => {
      const b = document.createElement('button');
      b.textContent = e;
      b.addEventListener('click', () => { inE.value = e; });
      qk.appendChild(b);
    });

    // fill the form from the page you are on right now (address only, nothing else is read)
    el.querySelector('.here').addEventListener('click', () => {
      inU.value = location.pathname + location.search + location.hash;
      if (!inN.value) inN.value = (document.title || '').replace(/\s*[|\u2013-]\s*TORN.*$/i, '').trim().slice(0, 20);
    });

    el.querySelector('.add').addEventListener('click', () => {
      if (list.length >= MAX) { SD.toast('Maximum ' + MAX + ' shortcuts'); return; }
      const e = emojiOf(inE.value), n = inN.value.trim().slice(0, 20), u = fixUrl(inU.value);
      if (!e) { SD.toast('Emoji must be an emoji'); return; }
      if (!n) { SD.toast('Enter a name'); return; }
      if (!u) { SD.toast('Use a torn.com page'); return; }
      const s = { id: Date.now().toString(36), e, n, u };
      list.push(s);
      save();
      reg(s);
      inE.value = inN.value = inU.value = '';
      SD.toast('Added ' + n);
    });

    // ----- menu page: "On screen" (max SD.maxFront) and "Show More" -----
    const frontIds = () => SD.front().map(m => m.id);
    const moreIds = () => SD.more().map(m => m.id);

    function empty(box, txt) {
      const e = document.createElement('div');
      e.className = 'ge';
      e.textContent = txt;
      box.appendChild(e);
    }

    function togglePin(id) {
      const A = frontIds(), B = moreIds();
      if (A.indexOf(id) > -1) {                         // back to Show More: it goes to the END, like anything new
        A.splice(A.indexOf(id), 1);
        B.push(id);
      } else {
        if (A.length >= SD.maxFront) { SD.toast('Max ' + SD.maxFront + ' on screen. Unpin one first.'); return; }
        B.splice(B.indexOf(id), 1);
        A.push(id);
      }
      SD.setLayout(A.concat(B), A);
      renderList();
    }

    function row(m, box, front) {
      const custom = list.some(s => sid(s) === m.id);
      const r = document.createElement('div');
      r.className = 'it' + (custom ? ' cu' : '');
      r._id = m.id;
      r.innerHTML = '<span class="grip" aria-label="Drag to reorder">' + GRIP + '</span><span class="ix"></span><span class="nm"></span>' +
        '<button class="btn del" aria-label="Delete">\u2715</button><button class="btn pin' + (front ? ' on' : '') + '" aria-label="' + (front ? 'Move to Show More' : 'Show on screen') + '">' + PIN + '</button>';
      const ix = r.querySelector('.ix');
      if (m.emoji) ix.textContent = m.emoji; else ix.innerHTML = '<svg viewBox="0 0 24 24">' + m.icon + '</svg>';
      r.querySelector('.nm').textContent = m.label;
      r.querySelector('.pin').addEventListener('click', () => togglePin(m.id));
      r.querySelector('.del').addEventListener('click', () => {
        list = list.filter(s => sid(s) !== m.id);
        save();
        SD.unregister(m.id);
        renderList();
      });
      bindDrag(r, box);
      box.appendChild(r);
    }

    function renderList() {
      if (drag) return;
      lf.innerHTML = '';
      lm.innerHTML = '';
      const A = SD.front(), B = SD.more();
      cnt.textContent = A.length + '/' + SD.maxFront;
      cnt.classList.toggle('full', A.length >= SD.maxFront);
      A.forEach(m => row(m, lf, true));
      B.forEach(m => row(m, lm, false));
      if (!A.length) empty(lf, 'Nothing on screen. Pin up to ' + SD.maxFront + '.');
      if (!B.length) empty(lm, 'Empty');
    }

    // ----- drag the grip handle (edit mode only) to reorder; the list scrolls itself near its top/bottom edge -----
    function bindDrag(row, box) {
      const grip = row.querySelector('.grip');
      grip.addEventListener('pointerdown', e => {
        if (e.button > 0 || !el.classList.contains('edit')) return;
        e.preventDefault();
        drag = { row, box, startY: e.clientY, y: e.clientY, raf: 0 };
        try { grip.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone: the drag simply does not start */ }
        row.classList.add('drag');
        drag.raf = requestAnimationFrame(autoScroll);
      });
      grip.addEventListener('pointermove', e => { if (drag && drag.row === row) { drag.y = e.clientY; moveDrag(); } });
      grip.addEventListener('pointerup', endDrag);
      grip.addEventListener('pointercancel', endDrag);
    }

    function moveDrag() {
      const row = drag.row, lst = drag.box;
      const h = row.offsetHeight + 3;
      let dy = drag.y - drag.startY;
      while (dy > h / 2 && row.nextElementSibling) {
        lst.insertBefore(row.nextElementSibling, row); drag.startY += h; dy -= h;
      }
      while (dy < -h / 2 && row.previousElementSibling) {
        lst.insertBefore(row.previousElementSibling, row.nextSibling); drag.startY -= h; dy += h;   // move the neighbour, not the dragged row
      }
      row.style.transform = 'translateY(' + dy + 'px)';
    }

    const EDGE = 36;   // px from the list's top/bottom edge where scrolling starts
    function autoScroll() {
      if (!drag) return;
      if (!ctx.alive) { drag = null; return; }
      const lst = drag.box;
      const r = lst.getBoundingClientRect();
      let v = 0;
      if (drag.y < r.top + EDGE) v = -(2 + 10 * Math.min(1, (r.top + EDGE - drag.y) / EDGE));
      else if (drag.y > r.bottom - EDGE) v = 2 + 10 * Math.min(1, (drag.y - (r.bottom - EDGE)) / EDGE);
      if (v) {
        const before = lst.scrollTop;
        lst.scrollTop = before + v;
        const moved = lst.scrollTop - before;
        if (moved) { drag.startY -= moved; moveDrag(); }   // the row keeps following the finger
      }
      drag.raf = requestAnimationFrame(autoScroll);
    }

    function endDrag() {
      if (!drag) return;
      cancelAnimationFrame(drag.raf);
      const ids = box => Array.from(box.children).map(r => r._id).filter(Boolean);
      const A = ids(lf), B = ids(lm);   // a row only moves inside its own group; the pin moves it between groups
      drag = null;
      if (A.length + B.length) SD.setLayout(A.concat(B), A);
      renderList();
    }

    el.querySelector('.edit').addEventListener('click', e => {
      SD.editBtn(e.currentTarget, el.classList.toggle('edit'));
    });

    const a = ctx.arg || {};                         // e.g. { page: 'pm', edit: true } from Show More > Arrange
    showPage(a.page || 'pm');
    if (a.edit && el.querySelector('.pm.on')) { el.classList.add('edit'); SD.editBtn(el.querySelector('.edit'), true); }
    return { unmount() { closeTip(); stopTerm(); clearTimeout(rT); } };
  }

  SD.register({
    id: 'settings',
    label: 'Settings',
    width: 250,
    pinned: true,
    ord: 1000,
    // gear
    icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    mount
  });
})();

} catch (e) { console.error('Speed Dial: modules/settings.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'modules/settings.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial feature: Gym Guide v0.7.2
// Highlights the gym tile to train next (Baldr / Hank ratios) and shows a progress panel under the gym icons.
// Reads only what the page shows. No API. Switch it on or off in Settings > Features.
// Ratio logic (roles, eligibility checks, recommendation order) is adapted from
// GymIQ by ClasixTV, MIT License: https://github.com/CLASIX/GymIQ---Torn-Ratio-Helper
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'gymGuide.v2';   // same key as the old standalone script, so your ratio / high stat / war mode carry over

  const KEYS = ['str', 'def', 'spd', 'dex'];
  const NAMES = { str: 'Strength', def: 'Defense', spd: 'Speed', dex: 'Dexterity' };
  const SHORT = { str: 'STR', def: 'DEF', spd: 'SPD', dex: 'DEX' };
  const OFFENSIVE = ['str', 'spd'];
  const DEFENSIVE = ['def', 'dex'];
  const SINGLE_GYM = { str: 'Gym 3000', spd: 'Total Rebound', def: 'Mr. Isoyamas', dex: 'Elites' };
  const WAR_W = { str: 1, spd: 1, def: 1.5, dex: 1.5 };

  const MULTS = {
    baldr: { high: 1, secondary: 0.8, tert1: 0.72, tert2: 0.72 },
    hank:  { high: 1, secondary: 0.8, tert1: 0.8,  tert2: 0.28 }
  };
  const BALDR_ROLES = {
    str: { high: 'str', secondary: 'spd', tert1: 'def', tert2: 'dex' },
    spd: { high: 'spd', secondary: 'str', tert1: 'def', tert2: 'dex' },
    def: { high: 'def', secondary: 'dex', tert1: 'str', tert2: 'spd' },
    dex: { high: 'dex', secondary: 'def', tert1: 'str', tert2: 'spd' }
  };
  const HANK_ROLES = {
    str: { high: 'str', secondary: 'def', tert1: 'dex', tert2: 'spd' },
    spd: { high: 'spd', secondary: 'def', tert1: 'dex', tert2: 'str' },
    def: { high: 'def', secondary: 'str', tert1: 'spd', tert2: 'dex' },
    dex: { high: 'dex', secondary: 'str', tert1: 'spd', tert2: 'def' }
  };

  const rolesFor = (ratio, high) => (ratio === 'hank' ? HANK_ROLES : BALDR_ROLES)[high];
  const isDump = (ratio, roles, k) => ratio === 'hank' && roles.tert2 === k;

  const NUM = /^(str|strength|def|defense|defence|spd|speed|dex|dexterity)([\d,]+(?:\.\d+)?)$/;
  const KEYMAP = { str: 'str', strength: 'str', def: 'def', defense: 'def', defence: 'def', spd: 'spd', speed: 'spd', dex: 'dex', dexterity: 'dex' };

  const CSS = `
    .ggd-hl{outline:3px solid #85b200 !important;outline-offset:-3px;
      box-shadow:inset 0 0 8px rgba(133,178,0,.3), 0 0 4px rgba(133,178,0,.45) !important}
    .ggd-tag{position:absolute;right:6px;bottom:4px;height:12px;line-height:12px;padding:0 5px;
      font-size:8px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;white-space:nowrap;color:#111;background:#85b200;border-radius:2px;pointer-events:none;z-index:2}
    .ggd-hl.bad{outline-color:#e0584a !important;box-shadow:inset 0 0 8px rgba(224,88,74,.3), 0 0 4px rgba(224,88,74,.45) !important}
    .ggd-tag.bad{background:#e0584a;color:#fff}
    #ggd,#ggd-b{box-sizing:border-box;max-width:100%;font-family:inherit;font-size:12px;line-height:1.4;color:#ccc;text-align:left;font-weight:400}
    #ggd *,#ggd-b *{box-sizing:border-box;font-family:inherit}
    #ggd button,#ggd-b button{font-family:inherit;font-size:12px;font-weight:400;cursor:pointer}
    #ggd{margin:10px 0 0;width:100%}
    #ggd .hd{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;
      background:linear-gradient(to bottom,#454545,#363636);border-top:1px solid #555;border-bottom:1px solid #1c1c1c}
    #ggd .hd b{color:#fff;font-size:13px;font-weight:700}
    #ggd .badge{font-size:12px;font-weight:400}
    #ggd .bd{padding:8px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #ggd .sr{display:flex;align-items:center;gap:10px;height:24px}
    #ggd .sr .k{flex:none;width:30px;font-weight:400;color:#999}
    #ggd .sr .bar{flex:1;height:5px;border-radius:3px;background:#161616;overflow:hidden}
    #ggd .sr .bar i{display:block;height:100%;border-radius:3px;background:#5b7fa8}
    #ggd .sr .p{flex:none;width:48px;text-align:right;white-space:nowrap;color:#999}
    #ggd .sr.n .k,#ggd .sr.n .p{color:#85b200}
    #ggd .sr.n .bar i{background:#85b200}
    #ggd .sr .bar i.over{background:#d9a441}
    #ggd .sr.x{opacity:.45}
    #ggd .why{margin-top:6px;padding-top:6px;border-top:1px solid #3a3a3a;color:#ddd}
    #ggd-b{width:100%;padding:10px 12px 12px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #ggd-b .bt{margin-bottom:4px;color:#fff;font-weight:700}
    #ggd-b .gr{display:flex;align-items:center;gap:10px;padding:4px 0}
    #ggd-b .gr .dt{flex:none;width:8px;height:8px;border-radius:50%}
    #ggd-b .gr .gn{flex:1;min-width:0;color:#ccc}
    #ggd-b .gr .gn small{display:block;font-size:11px;color:#888}
    #ggd-b .gr .gv{flex:none;white-space:nowrap;font-weight:400;text-align:right}
    #ggd .ok,#ggd-b .ok{color:#85b200}#ggd .warn,#ggd-b .warn{color:#d9a441}#ggd .bad,#ggd-b .bad{color:#e0584a}
    #ggd-b .dt.ok{background:#85b200}#ggd-b .dt.warn{background:#d9a441}#ggd-b .dt.bad{background:#e0584a}
    #ggd-b .opt{display:flex;align-items:center;justify-content:space-between;width:100%;height:32px;margin-top:8px;padding:0 10px;
      border:1px solid #1a1a1a;border-radius:4px;color:#ccc;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #ggd-b .set{margin-top:6px}
    #ggd-b .set label{display:block;margin:8px 0 4px;font-size:11px;color:#888}
    #ggd-b .seg{display:flex}
    #ggd-b .seg button{flex:1;height:30px;border:1px solid #1a1a1a;margin-left:-1px;color:#bbb;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #ggd-b .seg button:first-child{margin-left:0;border-radius:4px 0 0 4px}
    #ggd-b .seg button:last-child{border-radius:0 4px 4px 0}
    #ggd-b .seg button.on{color:#fff;background:linear-gradient(to bottom,#555,#444);box-shadow:inset 0 -2px 0 #85b200}
  `;

  function start(ctx) {
    // the old standalone Gym Guide userscript sets this flag; two copies would fight over the same elements
    if (window.__gymGuide) throw new Error('the old standalone Gym Guide script is still installed. Remove it from PDA.');

    // ---------- prefs ----------
    let P;
    P = SD.read(LS, null);
    P = Object.assign({ ratio: 'baldr', high: 'auto', war: false }, P || {});
    if (!MULTS[P.ratio]) P.ratio = 'baldr';
    const savePrefs = () => SD.write(LS, P);

    // ---------- logic ----------
    function resolveHigh(stats) {
      if (P.high !== 'auto' && KEYS.indexOf(P.high) > -1) return P.high;
      return KEYS.reduce((a, b) => (stats[b] > stats[a] ? b : a));
    }

    function targetsFor(stats, ratio, high) {
      const roles = rolesFor(ratio, high), m = MULTS[ratio], t = {};
      Object.keys(roles).forEach(r => { t[roles[r]] = stats[high] * m[r]; });
      return t;
    }

    function eligibility(stats, ratio, high) {
      const total = KEYS.reduce((s, k) => s + stats[k], 0);
      if (total <= 0) return [];
      const second = Math.max.apply(null, KEYS.filter(k => k !== high).map(k => stats[k]));
      const highOff = OFFENSIVE.indexOf(high) > -1;
      const highSide = highOff ? OFFENSIVE : DEFENSIVE;
      const oppSide = highOff ? DEFENSIVE : OFFENSIVE;
      const primary = ratio === 'hank' ? oppSide : highSide;
      const secondary = ratio === 'hank' ? highSide : oppSide;
      const sum = a => a.reduce((s, k) => s + stats[k], 0);
      const mk = (id, gym, actual, required, qual, vs) => ({ id, gym, actual, required, margin: actual - required, ok: actual >= required, qual, vs });
      return [
        mk('single', SINGLE_GYM[high], stats[high], second * 1.25, [high], SHORT[high] + ' vs next highest stat'),
        mk('combo', primary === OFFENSIVE ? 'Frontline Fitness' : 'Balboas Gym', sum(primary), sum(secondary) * 1.25, primary,
          primary.map(k => SHORT[k]).join(' + ') + ' vs ' + secondary.map(k => SHORT[k]).join(' + '))
      ];
    }

    function recommend(stats, ratio, high, war) {
      const roles = rolesFor(ratio, high), m = MULTS[ratio], t = targetsFor(stats, ratio, high);
      const w = k => (war ? WAR_W[k] : 1);

      const el = eligibility(stats, ratio, high);
      const combo = el.find(c => c.id === 'combo' && !c.ok);
      if (combo) {
        const under = combo.qual.filter(k => t[k] > 0 && stats[k] < t[k] * 0.98);
        const cands = under.length ? under : combo.qual;
        const pick = (!under.length && cands.indexOf(high) > -1) ? high
          : cands.reduce((lo, k) => (stats[k] / (t[k] || 1) < stats[lo] / (t[lo] || 1) ? k : lo));
        return { stat: pick, reason: 'access', gym: combo.gym, need: -combo.margin };
      }
      const single = el.find(c => c.id === 'single' && !c.ok);
      if (single) return { stat: high, reason: 'access', gym: single.gym, need: -single.margin };

      let best = null;
      Object.keys(roles).forEach(r => {
        const k = roles[r];
        if (r === 'high' || isDump(ratio, roles, k) || !(t[k] > 0) || stats[k] >= t[k] * 0.98) return;
        const sev = ((t[k] - stats[k]) / t[k]) * w(k);
        if (!best || sev > best.sev) best = { stat: k, reason: 'below', sev, pct: Math.round((stats[k] / t[k]) * 100) };
      });
      if (best) return best;

      let reqHigh = stats[high];
      Object.keys(roles).forEach(r => {
        if (r === 'high' || !(m[r] > 0)) return;
        const tol = isDump(ratio, roles, roles[r]) ? 1 : 1.05;
        reqHigh = Math.max(reqHigh, stats[roles[r]] / (m[r] * tol));
      });
      if (reqHigh > stats[high] * 1.001) {
        if (ratio === 'hank') {
          let prep = null;
          ['secondary', 'tert1'].forEach(r => {
            const k = roles[r], fut = reqHigh * m[r];
            if (stats[k] >= fut * 0.98) return;
            const sev = ((fut - stats[k]) / fut) * w(k);
            if (!prep || sev > prep.sev) prep = { stat: k, reason: 'prepare', sev };
          });
          if (prep) return prep;
        }
        return { stat: high, reason: 'raise' };
      }

      if (ratio === 'hank') {
        const k = ['secondary', 'tert1'].map(r => roles[r])
          .reduce((lo, x) => (stats[x] / (t[x] || 1) / w(x) < stats[lo] / (t[lo] || 1) / w(lo) ? x : lo));
        return { stat: k, reason: 'maintain' };
      }
      return { stat: high, reason: 'maintain' };
    }

    function grade(stats, ratio, high) {
      const roles = rolesFor(ratio, high), t = targetsFor(stats, ratio, high);
      let sum = 0;
      KEYS.forEach(k => {
        const a = stats[k], g = t[k];
        if (g === 0) sum += a === 0 ? 1 : 0;
        else if (isDump(ratio, roles, k) && a <= g) sum += 1;
        else sum += Math.min(a, g) / Math.max(a, g);
      });
      const score = Math.round((sum / 4) * 100);
      const letter = score >= 98 ? 'A+' : score >= 93 ? 'A' : score >= 88 ? 'B+' : score >= 83 ? 'B'
        : score >= 78 ? 'C+' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F';
      return { score, letter };
    }

    // ---------- read stats (from the page only) ----------
    // Tile of a stat = the biggest ancestor of its number element that does not contain
    // the number element of any other stat (so it works whatever the tile's inner markup is).
    function tileOf(el, k) {
      const others = [];
      KEYS.forEach(o => { if (o !== k) (tiles[o] || []).forEach(x => others.push(x)); });
      let node = el;
      while (node.parentElement && node.parentElement !== document.body) {
        const p = node.parentElement;
        if (others.some(x => p.contains(x))) break;
        node = p;
      }
      return node;
    }

    let tiles = { str: [], def: [], spd: [], dex: [] };
    let blocked = {};   // stats shown as "Unavailable" in the current gym

    function readDom() {
      const out = {}, found = { str: [], def: [], spd: [], dex: [] };
      document.querySelectorAll('li, div, span, p, h3, h4').forEach(el => {
        if (el.children.length > 4 || el.closest('#ggd') || el.closest('#ggd-b')) return;
        const txt = el.textContent.replace(/[\s:]+/g, '').toLowerCase();
        if (txt.length > 20) return;
        const m = txt.match(NUM);
        if (m) { const k = KEYMAP[m[1]]; out[k] = parseFloat(m[2].replace(/,/g, '')); found[k].push(el); }
      });
      if (!KEYS.every(k => typeof out[k] === 'number')) return null;
      tiles = found;
      const bl = {};
      KEYS.forEach(k => {
        bl[k] = found[k].some(el => {
          const t = tileOf(el, k);
          return !!(t && /unavailable/i.test(t.textContent));
        });
      });
      blocked = bl;
      return out;
    }

    let curRec = null;

    function clearHighlight() {
      document.querySelectorAll('.ggd-hl').forEach(n => {
        n.classList.remove('ggd-hl', 'bad');
        if (n.dataset.ggdPos) { n.style.position = ''; delete n.dataset.ggdPos; }
      });
      document.querySelectorAll('.ggd-tag').forEach(n => n.remove());
    }

    function applyHighlight() {
      clearHighlight();
      if (!curRec) return;
      const done = [];
      (tiles[curRec] || []).forEach(el => {
        const t = tileOf(el, curRec);
        if (!t || done.indexOf(t) > -1) return;
        done.push(t);
        const bad = !!blocked[curRec];
        if (getComputedStyle(t).position === 'static') { t.style.position = 'relative'; t.dataset.ggdPos = '1'; }
        t.classList.add('ggd-hl');
        if (bad) t.classList.add('bad');
        const tag = document.createElement('span');
        tag.className = 'ggd-tag' + (bad ? ' bad' : '');
        tag.textContent = bad ? 'Not Available' : 'Recommended';
        t.appendChild(tag);
      });
    }

    // ---------- UI ----------
    ctx.css(CSS);

    const box = document.createElement('div');   // stat progress
    box.id = 'ggd';
    const bbox = document.createElement('div');  // gym access + settings
    bbox.id = 'ggd-b';
    let stats = null, optOpen = false;

    const fmtK = n => { n = Math.abs(n); return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n)); };

    function render() {
      if (!stats) {
        box.innerHTML = '<div class="hd"><b>Gym guide</b><span style="color:#999">Reading your stats...</span></div>';
        bbox.innerHTML = '';
        return;
      }
      const high = resolveHigh(stats);
      const ratio = P.ratio;
      const roles = rolesFor(ratio, high);
      const t = targetsFor(stats, ratio, high);
      const rec = recommend(stats, ratio, high, P.war);
      const g = grade(stats, ratio, high);
      const el = eligibility(stats, ratio, high);
      curRec = rec.stat;

      const why =
        blocked[rec.stat] ? '<b>' + NAMES[rec.stat] + '</b> is recommended but not available in this gym'
        : rec.reason === 'below' ? 'Train <b>' + NAMES[rec.stat] + '</b> \u00b7 ' + rec.pct + '% of target'
        : rec.reason === 'access' ? 'Train <b>' + NAMES[rec.stat] + '</b> to restore ' + rec.gym
        : rec.reason === 'prepare' ? 'Train <b>' + NAMES[rec.stat] + '</b> before raising ' + SHORT[high]
        : rec.reason === 'raise' ? 'Train <b>' + NAMES[rec.stat] + '</b> \u00b7 other stats are over target'
        : 'Balanced. Train <b>' + NAMES[rec.stat] + '</b> to start the next cycle';

      const gc = g.score >= 90 ? 'ok' : g.score >= 75 ? 'warn' : 'bad';
      let top = '<div class="hd"><b>Gym guide</b><span class="badge ' + gc + '">' + g.letter + ' \u00b7 ' + g.score + '%</span></div><div class="bd">';
      KEYS.forEach(k => {
        const dump = isDump(ratio, roles, k);
        const rp = t[k] > 0 ? stats[k] / t[k] : 0;
        const pct = Math.round(rp * 100);
        const over = k !== high && (dump ? rp > 1 : rp > 1.05);
        const lbl = blocked[k] ? 'n/a' : k === high ? 'High' : dump ? 'max' : pct + '%';
        top += '<div class="sr' + (k === rec.stat ? ' n' : '') + (blocked[k] ? ' x' : '') + '"><span class="k">' + SHORT[k] + '</span>' +
          '<div class="bar"><i class="' + (over ? 'over' : '') + '" style="width:' + Math.min(pct, 100) + '%"></i></div><span class="p">' + lbl + '</span></div>';
      });
      top += '<div class="why">' + why + '</div></div>';
      box.innerHTML = top;

      let bot = '<div class="bt">Your build: gym access</div>';
      el.forEach(c => {
        const near = c.ok && c.margin <= Math.max(c.required * 0.005, 1);
        const cls = !c.ok ? 'bad' : near ? 'warn' : 'ok';
        const val = c.ok ? '+' + fmtK(c.margin) : 'needs ' + fmtK(c.margin);
        bot += '<div class="gr"><span class="dt ' + cls + '"></span><span class="gn">' + c.gym + '<small>' + c.vs + '</small></span><span class="gv ' + cls + '">' + val + '</span></div>';
      });
      bot += '<button class="opt" data-o="1"><span>' + (ratio === 'hank' ? 'Hank' : 'Baldr') + ' \u00b7 High: ' + SHORT[high] +
        (P.high === 'auto' ? ' (auto)' : '') + (P.war ? ' \u00b7 War' : '') + '</span><span>' + (optOpen ? '\u25b2' : '\u25bc') + '</span></button>';
      if (optOpen) {
        bot += '<div class="set"><label>Ratio</label><div class="seg">' +
          '<button data-r="baldr" class="' + (ratio === 'baldr' ? 'on' : '') + '">Baldr</button>' +
          '<button data-r="hank" class="' + (ratio === 'hank' ? 'on' : '') + '">Hank</button></div>' +
          '<label>High stat</label><div class="seg">' +
          ['auto'].concat(KEYS).map(h => '<button data-h="' + h + '" class="' + (P.high === h ? 'on' : '') + '">' + (h === 'auto' ? 'Auto' : SHORT[h]) + '</button>').join('') +
          '</div><label>War mode (favor DEF and DEX)</label><div class="seg">' +
          '<button data-w="0" class="' + (!P.war ? 'on' : '') + '">Off</button><button data-w="1" class="' + (P.war ? 'on' : '') + '">On</button></div></div>';
      }
      bbox.innerHTML = bot;
      applyHighlight();
    }

    function onClick(e) {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.o) optOpen = !optOpen;
      else if (b.dataset.r) { P.ratio = b.dataset.r; savePrefs(); }
      else if (b.dataset.h) { P.high = b.dataset.h; savePrefs(); }
      else if (b.dataset.w) { P.war = b.dataset.w === '1'; savePrefs(); }
      else return;
      render();
    }
    box.addEventListener('click', onClick);
    bbox.addEventListener('click', onClick);

    // ---------- mounting: below the gym icon grid ----------
    function findGymGrid() {
      const items = document.querySelectorAll('li[id^="gym-"], li[class*="gymButton"], [class*="gymButton"]');
      if (items.length) {
        const last = items[items.length - 1];
        if (last.parentElement) return last.parentElement;
      }
      let found = null;
      document.querySelectorAll('ul').forEach(ul => {
        if (ul.closest('#ggd') || ul.closest('#ggd-b')) return;
        if (ul.children.length >= 12) found = ul;
      });
      return found;
    }

    let gridMisses = 0;
    function mount() {
      const grid = findGymGrid();
      if (grid) {
        // keep box + bbox directly after the grid
        if (grid.nextElementSibling !== box || box.nextElementSibling !== bbox) {
          grid.insertAdjacentElement('afterend', box);
          box.insertAdjacentElement('afterend', bbox);
        }
        return;
      }
      if (box.isConnected) return;
      if (++gridMisses < 8) return;
      // fallback: under the "What would you like to train" message
      for (const el of document.querySelectorAll('div, p, span, h3, h4')) {
        if (el.children.length < 3 && /^What would you like to train/i.test(el.textContent.trim()) && el.parentNode) {
          el.insertAdjacentElement('afterend', box);
          box.insertAdjacentElement('afterend', bbox);
          return;
        }
      }
    }

    let last = '';
    function tick() {
      if (document.hidden) return;
      mount();
      const s = readDom();
      if (!s) { if (box.isConnected && !stats) render(); return; }
      // include which stats are unavailable, so switching gyms re-renders even when the numbers are the same
      const key = KEYS.map(k => s[k]).join('|') + '#' + KEYS.map(k => (blocked[k] ? 1 : 0)).join('');
      if (key !== last) { last = key; stats = s; render(); }
      applyHighlight();
    }

    render();
    tick();
    ctx.every(tick, 1500);   // cleared by the core when the feature is switched off
    window.__gymGuide = true;

    return {
      // undo everything this feature put on the page (timer and <style> are removed by the core)
      stop() {
        box.remove();
        bbox.remove();
        clearHighlight();
        delete window.__gymGuide;
      }
    };
  }

  SD.feature({
    id: 'gymguide',
    label: 'Gym Guide',
    group: 'Gym',
    where: 'Gym',
    info: 'Highlights the best gym to train next, with stat progress and gym access info.',
    match: /^\/gym\.php/,
    start
  });
})();

} catch (e) { console.error('Speed Dial: features/gymguide.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'features/gymguide.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial feature: High-Low Helper v0.2.0
// Casino High-Low (page.php?sid=highlow): the chance that YOUR face-down card is higher or lower than the DEALER's card, and which one to pick.
// Split off the old Casino Helper (one page = one feature file). Reads only the cards and buttons the page shows. It NEVER clicks anything and uses no API.
// Switch it on or off in Settings > Features.
//   - The dealer card is picked by name (a dealer ancestor), then by position. Face-down, hidden, faded-out and covered cards are ignored.
//   - Odds: a full deck minus the dealer card (51 left). The chance of the same rank is shown too and counts for neither side.
//   - Manual mode: tap the dealer card yourself if the page markup is not recognised. Settings > Terminal tells what was (not) read.
//   - Between rounds (Higher / Lower buttons gone or greyed out) the panel goes back to "waiting" and the typed-in card is cleared.
//   - Rules: ace high or low. Saved under speedDial.highlow1 (the ace rule of the old combined helper, speedDial.casino1, is carried over).
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.highlow1';
  const OLD = 'speedDial.casino1';

  // ---------- cards ----------
  const RL = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];   // rank 1..13

  const RK = '13|12|11|10|[1-9]|[ajqk]|ace|king|queen|jack|ten';
  const SU = 'hearts?|diamonds?|spades?|clubs?';
  const RA = new RegExp('(?:^|[\\s_\\-./])(' + SU + ')[\\s_\\-.]*(' + RK + ')(?![a-z0-9])', 'i');                       // hearts-10, spades_A, clubs K
  const RB = new RegExp('(?:^|[\\s_\\-./])(' + RK + ')[\\s_\\-.]*(?:of[\\s_\\-.]*)?(' + SU + ')(?![a-z])', 'i');         // 7 of hearts, 10-spades
  const WORD = { a: 1, ace: 1, j: 11, jack: 11, q: 12, queen: 12, k: 13, king: 13, ten: 10 };
  const SYM = { '\u2660': 's', '\u2665': 'h', '\u2666': 'd', '\u2663': 'c' };
  const rankOf = s => { s = String(s).toLowerCase(); return WORD[s] || parseInt(s, 10) || 0; };

  // el needs: className, getAttribute(), textContent. Returns { r: 1..13, s: suit letter c/d/h/s or '?' } or null.
  function parseCard(el) {
    const cn = el.className && typeof el.className === 'object' ? (el.className.baseVal || '') : (el.className || '');
    const g = n => (el.getAttribute && el.getAttribute(n)) || '';
    const src = String(g('src')).split('/').pop();
    // every attribute is tested on its own: joining them could glue a suit from one onto a rank from another
    const fields = [cn, g('aria-label'), g('alt'), g('title'), g('data-card'), (g('data-rank') + ' ' + g('data-suit')).trim(), src];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f) continue;
      let m = RA.exec(f);
      if (m) { const r = rankOf(m[2]); if (r >= 1 && r <= 13) return { r, s: m[1][0].toLowerCase() }; }
      m = RB.exec(f);
      if (m) { const r = rankOf(m[1]); if (r >= 1 && r <= 13) return { r, s: m[2][0].toLowerCase() }; }
    }
    const tx = String(el.textContent || '').trim();
    if (tx.length && tx.length <= 4) {
      const m = /^(10|[2-9]|[AJQK])\s*([\u2660\u2665\u2666\u2663])$/.exec(tx) || /^([\u2660\u2665\u2666\u2663])\s*(10|[2-9]|[AJQK])$/.exec(tx);
      if (m) {
        const sym = SYM[m[1]] ? m[1] : m[2], rk = sym === m[1] ? m[2] : m[1], r = rankOf(rk);
        if (r) return { r, s: SYM[sym] };
      }
    }
    return null;
  }


  // ---------- High-Low ----------
  // every draw comes from a full 52-card deck minus the card on the table
  function highLow(rank, o) {
    const val = r => (o.aceHigh && r === 1 ? 14 : r);
    const cur = val(rank);
    let hi = 0, lo = 0, tie = 0;
    for (let r = 1; r <= 13; r++) {
      const n = r === rank ? 3 : 4, v = val(r);
      if (v > cur) hi += n; else if (v < cur) lo += n; else tie += n;
    }
    return { higher: hi / 51, lower: lo / 51, tie: tie / 51, pick: hi >= lo ? 'Higher' : 'Lower' };
  }


  // ---------- page reading ----------
  const SEL = '[class*="hearts" i],[class*="diamonds" i],[class*="spades" i],[class*="clubs" i],[class*="heart-" i],[class*="spade-" i],[class*="club-" i],[class*="diamond-" i],' +
    '[class*="card" i],img[alt],[aria-label],[data-card],[title]';
  const DEALER = /dealer|croupier/i;
  const PLAYER = /(^|[^a-z])(player|you|your|user)([^a-z]|$)/i;
  const BTN = 'button,a,li,[role="button"],input[type="button"],input[type="submit"],[class*="btn" i],[class*="button" i],[class*="action" i]';
  // label = letters only, so "Higher" and "HIGHER" both match. Exact words only.
  const LABEL = { higher: 'U', high: 'U', lower: 'L', low: 'L' };
  const OFF = /(^|[\s_-])(disabled|inactive|unavailable)([\s_-]|$)/i;
  const mine = el => !!el.closest('#csh, #sdial');
  const seen = el => !!(el.getClientRects && el.getClientRects().length);

  const BACKS = /^(back|facedown|face-down|cardback|card-back)$/i;   // class token of a card lying face down
  const faceDown = el => String(typeof el.className === 'string' ? el.className : '').split(/\s+/).some(t => BACKS.test(t));

  function shown(el) {   // really on screen: has a size, not hidden, not (almost) transparent
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 6; i++, n = n.parentElement) {
      let cs;
      try { cs = getComputedStyle(n); } catch (e) { break; }
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.1) return false;
    }
    return true;
  }


  function onTop(el) {   // nothing unrelated is painted over the middle of the card (an old card under a new one, a flipped-away face)
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true;   // cannot test off screen
    const hit = document.elementFromPoint(x, y);
    return !hit || el.contains(hit) || hit.contains(el) || mine(hit);
  }

  function readCards() {
    const root = document.querySelector('.content-wrapper') || document;   // the game only: not Torn's sidebar, chat or header
    const list = [];
    root.querySelectorAll(SEL).forEach(el => {
      if (mine(el) || !seen(el) || faceDown(el)) return;
      const c = parseCard(el);
      if (c) list.push({ el, r: c.r, s: c.s });
    });
    const inner = list.filter(a => !list.some(b => b !== a && a.el.contains(b.el)));   // innermost element of each card only
    inner.forEach((c, i) => {
      const b = c.el.getBoundingClientRect();
      c.i = i; c.x = b.left + b.width / 2;
      c.shown = shown(c.el); c.top = c.shown && onTop(c.el); c.role = roleOf(c.el);
    });
    return inner;
  }

  function roleOf(el) {
    let n = el;
    for (let i = 0; n && n !== document.body && i < 7; i++, n = n.parentElement) {
      const id = (n.id || '') + ' ' + (typeof n.className === 'string' ? n.className : '');
      if (DEALER.test(id)) return 'd';
      if (PLAYER.test(id)) return 'p';
    }
    return null;
  }

  // High-Low: the card the odds are about is the DEALER's face-up card (yours is face down until you choose).
  // Order: visible cards only, then not-yours, then named "dealer", then on top, then leftmost (the dealer sits left), then newest in the page.
  function pickDealer(cards) {
    if (!cards.length) return null;
    const vis = cards.filter(c => c.shown), pool = vis.length ? vis : cards;
    const notMine = pool.filter(c => c.role !== 'p'), base = notMine.length ? notMine : pool;
    const named = base.filter(c => c.role === 'd'), from = named.length ? named : base;
    const better = (a, b) => {
      if (a.top !== b.top) return a.top;
      if (!named.length && Math.abs(a.x - b.x) > 8) return a.x < b.x;
      return a.i > b.i;
    };
    return from.reduce((x, c) => (x === null || better(c, x) ? c : x), null);
  }

  function describe(cards, pick) {   // one short line for Settings > Terminal: what was seen and which one was used
    return cards.slice(0, 6).map(c => (c === pick ? '*' : '') + RL[c.r] + (c.s !== '?' ? c.s : '') + '/' + (c.role || '-') + (c.shown ? '' : '!hid') + (c.shown && !c.top ? '!cov' : '') + '@' + Math.round(c.x)).join(' ');
  }

  function isOff(el) {   // greyed out: disabled attribute, a disabled class on the button or its two parents, or taps ignored
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return true;
    try { if (getComputedStyle(el).pointerEvents === 'none') return true; } catch (e) { /* ignore */ }
    for (let n = el, i = 0; n && i < 3; i++, n = n.parentElement) if (OFF.test(typeof n.className === 'string' ? n.className : '')) return true;
    return false;
  }

  function readButtons() {
    const root = document.querySelector('.content-wrapper') || document;
    const st = {};
    root.querySelectorAll(BTN).forEach(el => {
      if (mine(el) || el.children.length > 3 || !seen(el)) return;
      const k = LABEL[String(el.value && el.tagName === 'INPUT' ? el.value : el.textContent || '').toLowerCase().replace(/[^a-z]/g, '')];
      if (!k) return;
      const x = st[k] || (st[k] = { n: 0, off: 0 });
      x.n++;
      if (isOff(el)) x.off++;
    });
    const on = new Set(), blocked = new Set();
    Object.keys(st).forEach(k => { if (st[k].off === st[k].n) blocked.add(k); else on.add(k); });
    return { on, blocked };
  }

  // ---------- UI ----------
  const CSS = `
    #csh,#csh *{box-sizing:border-box;font-family:inherit}
    #csh{max-width:100%;margin:10px 0 0;width:100%;font-size:12px;line-height:1.4;color:#ccc;text-align:left;font-weight:400}
    #csh button{font-family:inherit;font-size:12px;font-weight:400;cursor:pointer;touch-action:manipulation}
    #csh .hd{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:linear-gradient(to bottom,#454545,#363636);border-top:1px solid #555;border-bottom:1px solid #1c1c1c}
    #csh .hd b{color:#fff;font-size:13px;font-weight:700}
    #csh .bd{padding:10px 12px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .big{font-size:22px;font-weight:700;letter-spacing:.02em;line-height:1.1}
    #csh .big small{font-size:12px;font-weight:400;color:#999;letter-spacing:0;margin-left:6px}
    #csh .why{margin-top:6px;color:#bbb}
    #csh .nt{margin-top:6px;color:#d9a441}
    #csh .ok{color:#85b200}#csh .warn{color:#d9a441}#csh .bad{color:#e0584a}#csh .dim{color:#999}
    #csh .hl{display:flex;align-items:center;gap:8px;padding:3px 0}
    #csh .hl .k{flex:none;width:54px;color:#999}
    #csh .hl .t{flex:1;height:6px;border-radius:3px;background:#161616;overflow:hidden}
    #csh .hl .t i{display:block;height:100%;background:#5b7fa8}
    #csh .hl.n .k{color:#85b200}#csh .hl.n .t i{background:#85b200}
    #csh .hl .v{flex:none;width:40px;text-align:right}
    #csh .ft{display:flex;gap:6px;padding:8px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .ft button,#csh .opt button{flex:1;height:30px;border:1px solid #1a1a1a;border-radius:4px;color:#ccc;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .ft button.on{color:#fff;box-shadow:inset 0 -2px 0 #85b200}
    #csh .pn{padding:2px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .pn label{display:block;margin:8px 0 4px;font-size:11px;color:#888}
    #csh .seg{display:flex}
    #csh .seg button{flex:1;height:30px;border:1px solid #1a1a1a;margin-left:-1px;color:#bbb;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .seg button:first-child{margin-left:0;border-radius:4px 0 0 4px}
    #csh .seg button:last-child{border-radius:0 4px 4px 0}
    #csh .seg button.on{color:#fff;background:linear-gradient(to bottom,#555,#444);box-shadow:inset 0 -2px 0 #85b200}
    #csh .kp{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:6px}
    #csh .kp button{height:32px;border:1px solid #1a1a1a;border-radius:4px;color:#ddd;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f);padding:0}
    #csh .mh{display:flex;align-items:center;gap:8px;padding:4px 0}
    #csh .mh button{flex:none;min-width:64px;height:28px;border:1px solid #1a1a1a;border-radius:4px;color:#bbb;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .mh button.on{color:#fff;box-shadow:inset 0 -2px 0 #85b200}
    #csh .mh span{flex:1;min-width:0;color:#fff;font-weight:700;letter-spacing:.04em}
    #csh.fx{position:fixed;left:0;right:0;bottom:0;z-index:99998;margin:0}
  `;


  const pc = x => Math.round(x * 100);
  const cls = p => (p >= 0.55 ? 'ok' : p >= 0.45 ? 'warn' : 'bad');

  function start(ctx) {
    const oldAce = (SD.read(OLD, null) || {}).aceHigh;
    let P = Object.assign({ aceHigh: typeof oldAce === 'boolean' ? oldAce : true }, SD.read(LS, null) || {});
    const save = () => SD.write(LS, P);
    const M = { on: false, cur: null };   // manual entry (not saved)
    let rulesOpen = false, last = '', misses = 0, dumped = false, readCount = '', sawTurn = false, wasOver = false, active = false;

    ctx.css(CSS);
    const box = document.createElement('div');
    box.id = 'csh';

    // ----- what the page (or the manual keypad) says right now -----
    function readState() {
      // is a round being played? Over = the Higher / Lower buttons were seen on this page and none is enabled now
      const b = readButtons(), keys = ['U', 'L'];
      if (keys.some(k => b.on.has(k) || b.blocked.has(k))) sawTurn = true;
      const turn = keys.some(k => b.on.has(k)), over = sawTurn && !turn;
      if (over !== wasOver) { wasOver = over; if (over) M.cur = null; }   // round just ended: forget the card typed in
      if (M.on) return { src: 'manual', cur: M.cur };
      if (over) return { src: 'idle' };
      const cards = readCards();
      if (!cards.length) return { src: 'none' };
      const pk = pickDealer(cards);
      return { src: 'page', cur: pk.r, count: cards.length, sig: describe(cards, pk) };
    }

    // ----- drawing -----
    function renderHL(s) {
      if (!s.cur) return '<div class="bd"><span class="dim">' + (s.src === 'manual' ? 'Tap the dealer card.' : 'Waiting for the dealer card...') + '</span></div>';
      const r = highLow(s.cur, P), top = r.pick === 'Higher' ? r.higher : r.lower;
      const row = (k, v, best) => '<div class="hl' + (best ? ' n' : '') + '"><span class="k">' + k + '</span><div class="t"><i style="width:' + v * 100 + '%"></i></div><span class="v ' + (best ? cls(v) : 'dim') + '">' + pc(v) + '%</span></div>';
      return '<div class="bd"><div class="big ' + cls(top) + '">' + r.pick.toUpperCase() + '<small>' + pc(top) + '% \u00b7 dealer ' + RL[s.cur] + '</small></div>' +
        '<div style="margin-top:6px">' + row('Higher', r.higher, r.pick === 'Higher') + row('Lower', r.lower, r.pick === 'Lower') + '</div>' +
        '<div class="why dim">Same rank: ' + pc(r.tie) + '%' + (P.aceHigh ? ' \u00b7 ace = high' : ' \u00b7 ace = low') + '</div>' +
        (top < 0.5 ? '<div class="nt">Under 50%: if the game lets you take your winnings now, that is the safer move.</div>' : '') +
        '</div>';
    }

    function renderNone() {
      return '<div class="bd"><span class="dim">Cards not found on this page yet.</span></div>';
    }

    function renderIdle() {   // standard state between rounds
      return '<div class="bd"><span class="dim">Waiting for the next round...</span></div>';
    }


    function render(s) {
      const sg = (k, la, lb) => '<div class="seg"><button data-s="' + k + '" data-v="0" class="' + (!P[k] ? 'on' : '') + '">' + la + '</button><button data-s="' + k + '" data-v="1" class="' + (P[k] ? 'on' : '') + '">' + lb + '</button></div>';
      let h = '<div class="hd"><b>High-Low Helper</b></div>';
      h += s.src === 'none' ? renderNone() : s.src === 'idle' ? renderIdle() : renderHL(s);
      h += '<div class="ft"><button data-a="man" class="' + (M.on ? 'on' : '') + '">Manual</button><button data-a="rules">Rules ' + (rulesOpen ? '\u25b2' : '\u25bc') + '</button></div>';
      if (M.on) {
        h += '<div class="pn"><div class="kp">';
        for (let r = 1; r <= 13; r++) h += '<button data-r="' + r + '">' + RL[r] + '</button>';
        h += '<button data-a="clear">\u232b</button></div></div>';
      }
      if (rulesOpen) h += '<div class="pn"><label>Ace counts as</label>' + sg('aceHigh', 'Low', 'High') + '</div>';
      box.innerHTML = h;
    }

    // ----- taps -----
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.a === 'man') { M.on = !M.on; last = ''; }
      else if (d.a === 'rules') { rulesOpen = !rulesOpen; last = ''; }
      else if (d.a === 'clear') { M.cur = null; last = ''; }
      else if (d.r) { M.cur = parseInt(d.r, 10); last = ''; }
      else if (d.s) { P[d.s] = d.v === '1'; save(); last = ''; }
      else return;
      tick(true);
    });

    // ----- mounting and loop -----
    // The title row (game name + its icons) is drawn late on some pages, so the panel is put right under it on every tick, not only once.
    let titleEl = null, anchor = '';
    const elName = e => e.tagName.toLowerCase() + '.' + String(typeof e.className === 'string' ? e.className : '').trim().replace(/\s+/g, '.').slice(0, 60);
    function findTitle() {
      if (titleEl && titleEl.isConnected) return titleEl;
      titleEl = document.querySelector('.content-title');
      if (titleEl) return titleEl;
      const root = document.querySelector('.content-wrapper') || document.body, want = 'high-low';
      const hs = root.querySelectorAll('h1,h2,h3,h4,[class*="title" i]');
      for (let i = 0; i < hs.length; i++) {
        const h = hs[i], tx = (h.textContent || '').trim().toLowerCase();
        if (mine(h) || box.contains(h) || tx.indexOf(want) !== 0 || tx.length > want.length + 25) continue;
        let el = h;   // up to the whole title row: the biggest ancestor that is still a thin strip
        while (el.parentElement && el.parentElement !== root && el.parentElement !== document.body && el.parentElement.getBoundingClientRect().height <= 100) el = el.parentElement;
        titleEl = el;
        return el;
      }
      return null;
    }

    function mount() {
      const t = findTitle(), w = document.querySelector('.content-wrapper');
      if (t && t.nextElementSibling === box) return;   // already right under the title
      box.classList.remove('fx');
      if (t) {
        t.insertAdjacentElement('afterend', box);
        if (anchor !== 't') { anchor = 't'; SD.log('highlow', 'panel placed under the title: ' + elName(t)); }
      } else if (!box.isConnected) {
        if (w) w.insertBefore(box, w.firstChild); else { box.classList.add('fx'); document.body.appendChild(box); }
        if (anchor !== 'f') { anchor = 'f'; SD.log('highlow', 'title not found (yet): panel put at the top of the page', 'w'); }
      }
    }

    function tick(force) {
      if (document.hidden && force !== true) return;
      const sid = (new URLSearchParams(location.search).get('sid') || '').toLowerCase();
      if (sid !== 'highlow') { if (box.isConnected) box.remove(); active = false; return; }
      if (!active) { active = true; last = ''; misses = 0; dumped = false; sawTurn = false; wasOver = false; SD.log('highlow', 'page: highlow'); }
      mount();
      const s = readState();
      if (s.src === 'none') {
        misses++;
        if (misses >= 4 && !dumped) {
          dumped = true;
          const sample = [];
          document.querySelectorAll('[class*="card" i]').forEach(el => { if (sample.length < 8 && !mine(el)) sample.push(el.tagName.toLowerCase() + '.' + String(typeof el.className === 'string' ? el.className : '').trim().replace(/\s+/g, '.').slice(0, 70)); });
          SD.log('highlow', 'no cards read. card-like elements: ' + (sample.join(' | ') || 'none'), 'w');
        }
      } else misses = 0;
      const key = JSON.stringify([s.src, s.cur, s.sig, M.on, rulesOpen, P]);
      if (key === last) return;
      last = key;
      if (s.src !== 'none') {
        const line = s.src === 'idle' ? 'round over: panel reset' : 'highlow dealer=' + (s.cur ? RL[s.cur] : '?') + ' (' + (s.count || 1) + ' on page, ' + s.src + ')' + (s.sig ? ' [' + s.sig + ']' : '');
        if (line !== readCount) { readCount = line; SD.log('highlow', line); }
      }
      render(s);
    }

    tick(true);
    ctx.every(tick, 700);   // cleared by the core when the feature is switched off

    return { stop() { box.remove(); } };
  }

  SD.feature({
    id: 'highlow',
    was: 'casinohelper',   // starts out with the switch of the old combined Casino Helper
    group: 'Casino',
    label: 'High-Low Helper',
    where: 'Casino (High-Low)',
    info: 'Win chance for Higher and Lower against the dealer card.',
    match: /^\/page\.php$/,
    start,
    engine: { parseCard, highLow, pickDealer }   // exposed for tests only
  });
})();

} catch (e) { console.error('Speed Dial: features/highlowhelper.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'features/highlowhelper.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial feature: Blackjack Helper v0.2.0
// Casino Blackjack (page.php?sid=blackjack): the chance of every move and which one to take next.
// Split off the old Casino Helper (one page = one feature file). Reads only the cards and buttons the page shows. It NEVER clicks anything and uses no API.
// Switch it on or off in Settings > Features.
//   - Exact odds (win / push / lose) for Stand, Hit, Double and Split, worked out for the dealer card you see.
//     Infinite deck, dealer stands on all 17 and checks for blackjack (all changeable in Rules).
//     Only moves whose buttons are enabled on the page are recommended; a button that is not recognised counts as available.
//   - Manual mode: tap the ranks yourself if the page markup is not recognised. Settings > Terminal tells what was (not) read.
//   - Between rounds (play buttons gone or greyed out) the panel goes back to "waiting" and typed-in cards are cleared.
//   - Rules are saved under speedDial.blackjack1 (the rules of the old combined helper, speedDial.casino1, are carried over).
// No strategy beats the house over time. This only stops you from making a worse choice than necessary.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.blackjack1';
  const OLD = 'speedDial.casino1';

  // ---------- cards ----------
  const RL = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];   // rank 1..13
  const PV = [0, 11, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10];                            // blackjack value of rank (ace = 11)
  const DRAW = [[2, 1 / 13], [3, 1 / 13], [4, 1 / 13], [5, 1 / 13], [6, 1 / 13], [7, 1 / 13], [8, 1 / 13], [9, 1 / 13], [10, 4 / 13], [11, 1 / 13]];

  const RK = '13|12|11|10|[1-9]|[ajqk]|ace|king|queen|jack|ten';
  const SU = 'hearts?|diamonds?|spades?|clubs?';
  const RA = new RegExp('(?:^|[\\s_\\-./])(' + SU + ')[\\s_\\-.]*(' + RK + ')(?![a-z0-9])', 'i');                       // hearts-10, spades_A, clubs K
  const RB = new RegExp('(?:^|[\\s_\\-./])(' + RK + ')[\\s_\\-.]*(?:of[\\s_\\-.]*)?(' + SU + ')(?![a-z])', 'i');         // 7 of hearts, 10-spades
  const WORD = { a: 1, ace: 1, j: 11, jack: 11, q: 12, queen: 12, k: 13, king: 13, ten: 10 };
  const SYM = { '\u2660': 's', '\u2665': 'h', '\u2666': 'd', '\u2663': 'c' };
  const rankOf = s => { s = String(s).toLowerCase(); return WORD[s] || parseInt(s, 10) || 0; };

  // el needs: className, getAttribute(), textContent. Returns { r: 1..13, s: suit letter c/d/h/s or '?' } or null.
  function parseCard(el) {
    const cn = el.className && typeof el.className === 'object' ? (el.className.baseVal || '') : (el.className || '');
    const g = n => (el.getAttribute && el.getAttribute(n)) || '';
    const src = String(g('src')).split('/').pop();
    // every attribute is tested on its own: joining them could glue a suit from one onto a rank from another
    const fields = [cn, g('aria-label'), g('alt'), g('title'), g('data-card'), (g('data-rank') + ' ' + g('data-suit')).trim(), src];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f) continue;
      let m = RA.exec(f);
      if (m) { const r = rankOf(m[2]); if (r >= 1 && r <= 13) return { r, s: m[1][0].toLowerCase() }; }
      m = RB.exec(f);
      if (m) { const r = rankOf(m[1]); if (r >= 1 && r <= 13) return { r, s: m[2][0].toLowerCase() }; }
    }
    const tx = String(el.textContent || '').trim();
    if (tx.length && tx.length <= 4) {
      const m = /^(10|[2-9]|[AJQK])\s*([\u2660\u2665\u2666\u2663])$/.exec(tx) || /^([\u2660\u2665\u2666\u2663])\s*(10|[2-9]|[AJQK])$/.exec(tx);
      if (m) {
        const sym = SYM[m[1]] ? m[1] : m[2], rk = sym === m[1] ? m[2] : m[1], r = rankOf(rk);
        if (r) return { r, s: SYM[sym] };
      }
    }
    return null;
  }


  // ---------- Blackjack ----------
  // hand state = (h: total with every ace as 1, a: has an ace). An ace counts 11 whenever that does not bust.
  const tot = (h, a) => (a && h + 10 <= 21 ? h + 10 : h);
  const nxt = (h, a, v) => [h + (v === 11 ? 1 : v), a || v === 11];

  // dealer outcome distribution: [17, 18, 19, 20, 21, blackjack, bust]
  function dealerDist(up, h17) {
    const memo = new Map();
    function go(h, a, n) {
      const key = h * 8 + (a ? 4 : 0) + Math.min(n, 3);
      if (memo.has(key)) return memo.get(key);
      const t = tot(h, a), soft = a && h + 10 <= 21;
      let r;
      if (t > 21) r = [0, 0, 0, 0, 0, 0, 1];
      else if (t >= 18 || (t === 17 && !(soft && h17))) {
        r = [0, 0, 0, 0, 0, 0, 0];
        if (t === 21 && n === 2) r[5] = 1; else r[t - 17] = 1;
      } else {
        r = [0, 0, 0, 0, 0, 0, 0];
        DRAW.forEach(d => {
          const x = nxt(h, a, d[0]), y = go(x[0], x[1], n + 1);
          for (let i = 0; i < 7; i++) r[i] += d[1] * y[i];
        });
      }
      memo.set(key, r);
      return r;
    }
    return go(up === 11 ? 1 : up, up === 11, 1);
  }

  const solvers = new Map();
  function solver(up, h17, das, peek) {
    const k = up + '|' + h17 + '|' + das + '|' + peek;
    if (solvers.has(k)) return solvers.get(k);
    const dist = dealerDist(up, h17);
    if (peek && dist[5] > 0) {   // dealer checks for blackjack first: if we are still playing, he does not have one
      const f = 1 / (1 - dist[5]);
      for (let i = 0; i < 7; i++) dist[i] = i === 5 ? 0 : dist[i] * f;
    }

    function stand(t) {   // player stops on t (not a natural): dealer blackjack counts as a loss
      let w = dist[6], p = 0;
      for (let d = 17; d <= 21; d++) { if (d < t) w += dist[d - 17]; else if (d === t) p += dist[d - 17]; }
      return { ev: w - (1 - w - p), w, p, l: 1 - w - p };
    }
    const memo = new Map();
    function best(h, a) {   // best of stand / keep hitting, with its odds
      const key = h * 2 + (a ? 1 : 0);
      if (memo.has(key)) return memo.get(key);
      const t = tot(h, a);
      let r;
      if (t > 21) r = { ev: -1, w: 0, p: 0, l: 1, act: 'B' };
      else {
        const s = stand(t);
        r = { ev: s.ev, w: s.w, p: s.p, l: s.l, act: 'S', S: s };
        if (t < 21) {
          let w = 0, p = 0, l = 0;
          DRAW.forEach(d => { const x = nxt(h, a, d[0]), y = best(x[0], x[1]); w += d[1] * y.w; p += d[1] * y.p; l += d[1] * y.l; });
          r.H = { ev: w - l, w, p, l };
          if (r.H.ev > r.ev) { r.ev = r.H.ev; r.w = w; r.p = p; r.l = l; r.act = 'H'; }
        }
      }
      memo.set(key, r);
      return r;
    }
    function dbl(h, a) {   // one card, then stand; the bet is doubled
      let w = 0, p = 0, l = 0;
      DRAW.forEach(d => {
        const x = nxt(h, a, d[0]), t = tot(x[0], x[1]);
        if (t > 21) l += d[1];
        else { const s = stand(t); w += d[1] * s.w; p += d[1] * s.p; l += d[1] * s.l; }
      });
      return { ev: 2 * (w - l), w, p, l };
    }
    function split(v) {    // per hand odds; ev is for both hands together. No re-split. Split aces get one card each.
      const h0 = v === 11 ? 1 : v, a0 = v === 11;
      let w = 0, p = 0, l = 0, e = 0;
      DRAW.forEach(d => {
        const x = nxt(h0, a0, d[0]), t = tot(x[0], x[1]);
        let st;
        if (v === 11) st = stand(t);
        else {
          const b = best(x[0], x[1]);
          st = { ev: b.ev, w: b.w, p: b.p, l: b.l };
          if (das && t < 21) { const dd = dbl(x[0], x[1]); if (dd.ev > st.ev) st = dd; }
        }
        w += d[1] * st.w; p += d[1] * st.p; l += d[1] * st.l; e += d[1] * st.ev;
      });
      return { ev: 2 * e, w, p, l };
    }
    const api = { dist, stand, best, dbl, split };
    solvers.set(k, api);
    return api;
  }

  // ranks = your cards (1..13), upRank = dealer card, blocked = Set of 'S','H','D','P' that the page shows greyed out (null = none known)
  function analyze(ranks, upRank, o, blocked) {
    const vals = ranks.map(r => PV[r]);
    let h = 0, a = false;
    vals.forEach(v => { h += v === 11 ? 1 : v; if (v === 11) a = true; });
    const t = tot(h, a), soft = a && h + 10 <= 21, n = ranks.length;
    const out = { t, soft, n, up: PV[upRank] };
    if (t > 21) { out.bust = true; return out; }
    if (n === 2 && t === 21) { out.natural = true; return out; }
    const S = solver(PV[upRank], !!o.h17, !!o.das, !!o.peek);
    const b = S.best(h, a);
    const opts = { S: b.S };
    if (b.H) opts.H = b.H;
    if (n === 2 && t < 21) opts.D = S.dbl(h, a);
    if (n === 2 && vals[0] === vals[1]) opts.P = S.split(vals[0]);
    const ok = k => !blocked || !blocked.has(k);
    const pickBest = list => list.filter(k => opts[k]).reduce((x, k) => (x === null || opts[k].ev > opts[x].ev ? k : x), null);
    let pick = pickBest(Object.keys(opts).filter(ok)) || pickBest(Object.keys(opts));
    out.opts = opts;
    out.pick = pick;
    out.stats = opts[pick];
    out.ok = {};
    Object.keys(opts).forEach(k => { out.ok[k] = ok(k); });
    if (pick === 'D' || pick === 'P') out.fallback = pickBest(['H', 'S'].filter(ok)) || pickBest(['H', 'S']);   // when the page refuses it
    return out;
  }


  // ---------- page reading ----------
  const SEL = '[class*="hearts" i],[class*="diamonds" i],[class*="spades" i],[class*="clubs" i],[class*="heart-" i],[class*="spade-" i],[class*="club-" i],[class*="diamond-" i],' +
    '[class*="card" i],img[alt],[aria-label],[data-card],[title]';
  const DEALER = /dealer|croupier/i;
  const PLAYER = /(^|[^a-z])(player|you|your|user)([^a-z]|$)/i;
  const BTN = 'button,a,li,[role="button"],input[type="button"],input[type="submit"],[class*="btn" i],[class*="button" i],[class*="action" i]';
  // label = letters only, so "HIT ME", "Double<br>Down" and "double down" all match. Exact words only (a "Hit list" link must not count).
  const LABEL = { hit: 'H', hitme: 'H', stand: 'S', double: 'D', doubledown: 'D', split: 'P' };
  const OFF = /(^|[\s_-])(disabled|inactive|unavailable)([\s_-]|$)/i;
  const mine = el => !!el.closest('#csh, #sdial');
  const seen = el => !!(el.getClientRects && el.getClientRects().length);

  const BACKS = /^(back|facedown|face-down|cardback|card-back)$/i;   // class token of a card lying face down
  const faceDown = el => String(typeof el.className === 'string' ? el.className : '').split(/\s+/).some(t => BACKS.test(t));

  function shown(el) {   // really on screen: has a size, not hidden, not (almost) transparent
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 6; i++, n = n.parentElement) {
      let cs;
      try { cs = getComputedStyle(n); } catch (e) { break; }
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.1) return false;
    }
    return true;
  }


  function readCards() {
    const root = document.querySelector('.content-wrapper') || document;   // the game only: not Torn's sidebar, chat or header
    const list = [];
    root.querySelectorAll(SEL).forEach(el => {
      if (mine(el) || !seen(el) || faceDown(el)) return;
      const c = parseCard(el);
      if (c) list.push({ el, r: c.r, s: c.s });
    });
    const inner = list.filter(a => !list.some(b => b !== a && a.el.contains(b.el)));   // innermost element of each card only
    inner.forEach(c => { c.shown = shown(c.el); });
    return inner;
  }

  function roleOf(el) {
    let n = el;
    for (let i = 0; n && n !== document.body && i < 7; i++, n = n.parentElement) {
      const id = (n.id || '') + ' ' + (typeof n.className === 'string' ? n.className : '');
      if (DEALER.test(id)) return 'd';
      if (PLAYER.test(id)) return 'p';
    }
    return null;
  }

  function split2(cards) {   // dealer / player by ancestor names first, then by how high they sit on the screen
    cards.forEach(c => { c.role = roleOf(c.el); c.top = c.el.getBoundingClientRect().top; c.hgt = c.el.getBoundingClientRect().height || 60; });
    const known = cards.filter(c => c.role), rest = cards.filter(c => !c.role);
    if (rest.length) {
      const avg = role => { const x = known.filter(c => c.role === role); return x.length ? x.reduce((s, c) => s + c.top, 0) / x.length : null; };
      const d = avg('d'), p = avg('p');
      if (d !== null && p !== null) rest.forEach(c => { c.role = Math.abs(c.top - d) <= Math.abs(c.top - p) ? 'd' : 'p'; });
      else if (!known.length) {
        const tops = rest.map(c => c.top).sort((x, y) => x - y), gap = rest[0].hgt * 0.6;
        const cut = tops.length > 1 ? tops.find((t, i) => i > 0 && t - tops[i - 1] > gap) : undefined;
        rest.forEach(c => { c.role = cut !== undefined && c.top < cut ? 'd' : 'p'; });
      } else rest.forEach(c => { c.role = known[0].role === 'd' ? 'p' : 'd'; });
    }
    return { dealer: cards.filter(c => c.role === 'd'), player: cards.filter(c => c.role === 'p') };
  }

  function hands(player) {   // several hands only when cards sit in different containers that each hold something
    const by = new Map();
    player.forEach(c => { const k = c.el.parentElement; if (!by.has(k)) by.set(k, []); by.get(k).push(c); });
    const groups = Array.from(by.values());
    if (groups.length < 2 || groups.every(g => g.length === 1)) return { list: [player], active: 0 };
    let active = groups.findIndex(g => { let n = g[0].el; for (let i = 0; n && i < 4; i++, n = n.parentElement) { if (/active|current|selected|turn/i.test(typeof n.className === 'string' ? n.className : '')) return true; } return false; });
    if (active < 0) active = Math.max(0, groups.findIndex(g => tot(g.reduce((s, c) => s + (PV[c.r] === 11 ? 1 : PV[c.r]), 0), g.some(c => c.r === 1)) < 21));
    return { list: groups, active };
  }

  function isOff(el) {   // greyed out: disabled attribute, a disabled class on the button or its two parents, or taps ignored
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return true;
    try { if (getComputedStyle(el).pointerEvents === 'none') return true; } catch (e) { /* ignore */ }
    for (let n = el, i = 0; n && i < 3; i++, n = n.parentElement) if (OFF.test(typeof n.className === 'string' ? n.className : '')) return true;
    return false;
  }

  function readButtons() {
    const root = document.querySelector('.content-wrapper') || document;
    const st = {};
    root.querySelectorAll(BTN).forEach(el => {
      if (mine(el) || el.children.length > 3 || !seen(el)) return;
      const k = LABEL[String(el.value && el.tagName === 'INPUT' ? el.value : el.textContent || '').toLowerCase().replace(/[^a-z]/g, '')];
      if (!k) return;
      const x = st[k] || (st[k] = { n: 0, off: 0 });
      x.n++;
      if (isOff(el)) x.off++;
    });
    const on = new Set(), blocked = new Set();
    Object.keys(st).forEach(k => { if (st[k].off === st[k].n) blocked.add(k); else on.add(k); });
    return { on, blocked };
  }

  // ---------- UI ----------
  const CSS = `
    #csh,#csh *{box-sizing:border-box;font-family:inherit}
    #csh{max-width:100%;margin:10px 0 0;width:100%;font-size:12px;line-height:1.4;color:#ccc;text-align:left;font-weight:400}
    #csh button{font-family:inherit;font-size:12px;font-weight:400;cursor:pointer;touch-action:manipulation}
    #csh .hd{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:linear-gradient(to bottom,#454545,#363636);border-top:1px solid #555;border-bottom:1px solid #1c1c1c}
    #csh .hd b{color:#fff;font-size:13px;font-weight:700}
    #csh .bd{padding:10px 12px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .big{font-size:22px;font-weight:700;letter-spacing:.02em;line-height:1.1}
    #csh .big small{font-size:12px;font-weight:400;color:#999;letter-spacing:0;margin-left:6px}
    #csh .bar{display:flex;height:8px;margin:8px 0 4px;border-radius:4px;overflow:hidden;background:#161616}
    #csh .bar i{display:block;height:100%}
    #csh .bar .w{background:#85b200}#csh .bar .p{background:#777}#csh .bar .l{background:#e0584a}
    #csh .lg{display:flex;justify-content:space-between;color:#999}
    #csh .alts{margin-top:8px;padding-top:6px;border-top:1px solid #3a3a3a;color:#999}
    #csh .alts span{white-space:nowrap;margin-right:10px;display:inline-block}
    #csh .alts .b{color:#fff;font-weight:700}#csh .alts .x{opacity:.45;text-decoration:line-through}
    #csh .why{margin-top:6px;color:#bbb}
    #csh .nt{margin-top:6px;color:#d9a441}
    #csh .ok{color:#85b200}#csh .warn{color:#d9a441}#csh .bad{color:#e0584a}#csh .dim{color:#999}
    #csh .ft{display:flex;gap:6px;padding:8px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .ft button,#csh .opt button{flex:1;height:30px;border:1px solid #1a1a1a;border-radius:4px;color:#ccc;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .ft button.on{color:#fff;box-shadow:inset 0 -2px 0 #85b200}
    #csh .pn{padding:2px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .pn label{display:block;margin:8px 0 4px;font-size:11px;color:#888}
    #csh .seg{display:flex}
    #csh .seg button{flex:1;height:30px;border:1px solid #1a1a1a;margin-left:-1px;color:#bbb;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .seg button:first-child{margin-left:0;border-radius:4px 0 0 4px}
    #csh .seg button:last-child{border-radius:0 4px 4px 0}
    #csh .seg button.on{color:#fff;background:linear-gradient(to bottom,#555,#444);box-shadow:inset 0 -2px 0 #85b200}
    #csh .kp{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:6px}
    #csh .kp button{height:32px;border:1px solid #1a1a1a;border-radius:4px;color:#ddd;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f);padding:0}
    #csh .mh{display:flex;align-items:center;gap:8px;padding:4px 0}
    #csh .mh button{flex:none;min-width:64px;height:28px;border:1px solid #1a1a1a;border-radius:4px;color:#bbb;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .mh button.on{color:#fff;box-shadow:inset 0 -2px 0 #85b200}
    #csh .mh span{flex:1;min-width:0;color:#fff;font-weight:700;letter-spacing:.04em}
    #csh.fx{position:fixed;left:0;right:0;bottom:0;z-index:99998;margin:0}
  `;


  const NAME = { S: 'Stand', H: 'Hit', D: 'Double', P: 'Split' };
  const pc = x => Math.round(x * 100);
  const evs = x => (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(2);
  const cls = p => (p >= 0.55 ? 'ok' : p >= 0.45 ? 'warn' : 'bad');


  function start(ctx) {
    const old = SD.read(OLD, null) || {}, keep = {};
    ['h17', 'das', 'peek'].forEach(k => { if (typeof old[k] === 'boolean') keep[k] = old[k]; });
    let P = Object.assign({ h17: false, das: true, peek: true }, keep, SD.read(LS, null) || {});
    const save = () => SD.write(LS, P);
    const M = { on: false, tgt: 'd', d: [], p: [] };   // manual entry (not saved)
    let rulesOpen = false, last = '', misses = 0, dumped = false, readCount = '', sawTurn = false, wasOver = false, active = false;

    ctx.css(CSS);
    const box = document.createElement('div');
    box.id = 'csh';

    // ----- what the page (or the manual keypad) says right now -----
    function readState() {
      // is a round being played? Over = the play buttons (Hit / Stand) were seen on this page and none is enabled now
      const b = readButtons(), keys = ['H', 'S'];
      if (keys.some(k => b.on.has(k) || b.blocked.has(k))) sawTurn = true;
      const turn = keys.some(k => b.on.has(k)), over = sawTurn && !turn;
      if (over !== wasOver) { wasOver = over; if (over) { M.d = []; M.p = []; } }   // round just ended: forget the cards typed in
      if (M.on) return { src: 'manual', dealer: M.d.slice(0, 1), hand: M.p.slice(), extraDealer: Math.max(0, M.d.length - 1), blocked: b.blocked };
      if (over) return { src: 'idle' };
      const cards = readCards();
      if (!cards.length) return { src: 'none' };
      const vis = cards.filter(c => c.shown), sp = split2(vis.length ? vis : cards), hs = hands(sp.player);
      if (sp.dealer.length > 1 && !turn) return { src: 'idle' };   // dealer turned his second card and you cannot act: round over
      const h = hs.list[hs.active] || [];
      return {
        src: 'page',
        dealer: sp.dealer.slice(0, 1).map(c => c.r),
        extraDealer: Math.max(0, sp.dealer.length - 1),
        hand: h.map(c => c.r),
        multi: hs.list.length > 1 ? hs.list.length : 0,
        blocked: b.blocked
      };
    }

    // ----- drawing -----
    const bar = (w, p, l) => '<div class="bar"><i class="w" style="width:' + w * 100 + '%"></i><i class="p" style="width:' + p * 100 + '%"></i><i class="l" style="width:' + l * 100 + '%"></i></div>';

    function renderBJ(s) {
      if (!s.dealer || !s.dealer.length) return '<div class="bd"><span class="dim">' + (s.src === 'manual' ? 'Tap the dealer card first.' : 'Waiting for the dealer card...') + '</span></div>';
      if (!s.hand.length) return '<div class="bd"><span class="dim">Waiting for your cards...</span></div>';
      const a = analyze(s.hand, s.dealer[0], P, s.blocked);
      const hand = s.hand.map(r => RL[r]).join(' ');
      const info = 'Dealer ' + RL[s.dealer[0]] + ' \u00b7 You ' + hand + ' = ' + a.t + (a.soft ? ' (soft)' : '') + (s.multi ? ' \u00b7 ' + s.multi + ' hands' : '');
      if (a.bust) return '<div class="bd"><div class="big bad">BUST</div><div class="why">' + info + '</div></div>';
      if (a.natural) return '<div class="bd"><div class="big ok">BLACKJACK</div><div class="why">' + info + '</div></div>';
      const st = a.stats, c = cls(st.w + st.p / 2);
      let h = '<div class="bd"><div class="big ' + c + '">' + NAME[a.pick].toUpperCase() + (a.fallback ? '<small>or ' + NAME[a.fallback] + ' if refused</small>' : '') + '</div>' +
        bar(st.w, st.p, st.l) +
        '<div class="lg"><span class="ok">Win ' + pc(st.w) + '%</span><span>Push ' + pc(st.p) + '%</span><span class="bad">Lose ' + pc(st.l) + '%</span></div>' +
        '<div class="alts">';
      ['S', 'H', 'D', 'P'].forEach(k => {
        if (!a.opts[k]) return;
        h += '<span class="' + (k === a.pick ? 'b' : a.ok[k] ? '' : 'x') + '">' + NAME[k] + ' ' + evs(a.opts[k].ev) + '</span>';
      });
      h += '</div><div class="why">' + info + '</div>';
      if (a.pick === 'P') h += '<div class="why dim">Split: odds are per hand.</div>';
      if (a.up === 11) h += '<div class="nt">Dealer shows an ace: skip insurance.</div>';
      return h + '</div>';
    }

    function renderNone() {
      return '<div class="bd"><span class="dim">Cards not found on this page yet.</span></div>';
    }

    function renderIdle() {   // standard state between rounds
      return '<div class="bd"><span class="dim">Waiting for the next round...</span></div>';
    }


    function render(s) {
      const sg = (k, la, lb) => '<div class="seg"><button data-s="' + k + '" data-v="0" class="' + (!P[k] ? 'on' : '') + '">' + la + '</button><button data-s="' + k + '" data-v="1" class="' + (P[k] ? 'on' : '') + '">' + lb + '</button></div>';
      let h = '<div class="hd"><b>Blackjack Helper</b></div>';
      h += s.src === 'none' ? renderNone() : s.src === 'idle' ? renderIdle() : renderBJ(s);
      h += '<div class="ft"><button data-a="man" class="' + (M.on ? 'on' : '') + '">Manual</button><button data-a="rules">Rules ' + (rulesOpen ? '\u25b2' : '\u25bc') + '</button></div>';
      if (M.on) {
        const chips = a => a.length ? a.map(r => RL[r]).join(' ') : '-';
        h += '<div class="pn"><div class="mh"><button data-t="d" class="' + (M.tgt === 'd' ? 'on' : '') + '">Dealer</button><span>' + chips(M.d.slice(0, 1)) + '</span></div>' +
          '<div class="mh"><button data-t="p" class="' + (M.tgt === 'p' ? 'on' : '') + '">You</button><span>' + chips(M.p) + '</span></div><div class="kp">';
        for (let r = 1; r <= 13; r++) h += '<button data-r="' + r + '">' + RL[r] + '</button>';
        h += '<button data-a="undo">\u232b</button></div><div class="mh" style="margin-top:6px"><button data-a="clear" style="flex:1">Clear</button></div></div>';
      }
      if (rulesOpen) h += '<div class="pn"><label>Dealer on soft 17</label>' + sg('h17', 'Stands', 'Hits') + '<label>Double after split</label>' + sg('das', 'No', 'Yes') + '<label>Dealer checks for blackjack</label>' + sg('peek', 'No', 'Yes') + '</div>';
      box.innerHTML = h;
    }

    // ----- taps -----
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.a === 'man') { M.on = !M.on; last = ''; }
      else if (d.a === 'rules') { rulesOpen = !rulesOpen; last = ''; }
      else if (d.a === 'clear') { M.d = []; M.p = []; last = ''; }
      else if (d.a === 'undo') { (M.tgt === 'd' ? M.d : M.p).pop(); last = ''; }
      else if (d.t) { M.tgt = d.t; last = ''; }
      else if (d.r) {
        const r = parseInt(d.r, 10);
        if (M.tgt === 'd') M.d = [r];
        else if (M.p.length < 8) M.p.push(r);
        last = '';
      } else if (d.s) { P[d.s] = d.v === '1'; save(); last = ''; }
      else return;
      tick(true);
    });

    // ----- mounting and loop -----
    // The title row (game name + its icons) is drawn late on some pages, so the panel is put right under it on every tick, not only once.
    let titleEl = null, anchor = '';
    const elName = e => e.tagName.toLowerCase() + '.' + String(typeof e.className === 'string' ? e.className : '').trim().replace(/\s+/g, '.').slice(0, 60);
    function findTitle() {
      if (titleEl && titleEl.isConnected) return titleEl;
      titleEl = document.querySelector('.content-title');
      if (titleEl) return titleEl;
      const root = document.querySelector('.content-wrapper') || document.body, want = 'blackjack';
      const hs = root.querySelectorAll('h1,h2,h3,h4,[class*="title" i]');
      for (let i = 0; i < hs.length; i++) {
        const h = hs[i], tx = (h.textContent || '').trim().toLowerCase();
        if (mine(h) || box.contains(h) || tx.indexOf(want) !== 0 || tx.length > want.length + 25) continue;
        let el = h;   // up to the whole title row: the biggest ancestor that is still a thin strip
        while (el.parentElement && el.parentElement !== root && el.parentElement !== document.body && el.parentElement.getBoundingClientRect().height <= 100) el = el.parentElement;
        titleEl = el;
        return el;
      }
      return null;
    }

    function mount() {
      const t = findTitle(), w = document.querySelector('.content-wrapper');
      if (t && t.nextElementSibling === box) return;   // already right under the title
      box.classList.remove('fx');
      if (t) {
        t.insertAdjacentElement('afterend', box);
        if (anchor !== 't') { anchor = 't'; SD.log('blackjack', 'panel placed under the title: ' + elName(t)); }
      } else if (!box.isConnected) {
        if (w) w.insertBefore(box, w.firstChild); else { box.classList.add('fx'); document.body.appendChild(box); }
        if (anchor !== 'f') { anchor = 'f'; SD.log('blackjack', 'title not found (yet): panel put at the top of the page', 'w'); }
      }
    }

    function tick(force) {
      if (document.hidden && force !== true) return;
      const sid = (new URLSearchParams(location.search).get('sid') || '').toLowerCase();
      if (sid !== 'blackjack') { if (box.isConnected) box.remove(); active = false; return; }
      if (!active) { active = true; last = ''; misses = 0; dumped = false; sawTurn = false; wasOver = false; SD.log('blackjack', 'page: blackjack'); }
      mount();
      const s = readState();
      if (s.src === 'none') {
        misses++;
        if (misses >= 4 && !dumped) {
          dumped = true;
          const sample = [];
          document.querySelectorAll('[class*="card" i]').forEach(el => { if (sample.length < 8 && !mine(el)) sample.push(el.tagName.toLowerCase() + '.' + String(typeof el.className === 'string' ? el.className : '').trim().replace(/\s+/g, '.').slice(0, 70)); });
          SD.log('blackjack', 'no cards read. card-like elements: ' + (sample.join(' | ') || 'none'), 'w');
        }
      } else misses = 0;
      const key = JSON.stringify([s.src, s.dealer, s.extraDealer, s.hand, s.multi, s.blocked ? Array.from(s.blocked).sort() : null, M.on, M.tgt, rulesOpen, P]);
      if (key === last) return;
      last = key;
      if (s.src !== 'none') {
        const line = s.src === 'idle' ? 'round over: panel reset'
          : 'blackjack dealer=' + (s.dealer && s.dealer.length ? s.dealer.map(r => RL[r]) : '?') + ' you=' + (s.hand && s.hand.length ? s.hand.map(r => RL[r]).join(',') : '?') + ' greyed=' + (s.blocked && s.blocked.size ? Array.from(s.blocked).join('') : '-') + ' (' + s.src + ')';
        if (line !== readCount) { readCount = line; SD.log('blackjack', line); }
      }
      render(s);
    }

    tick(true);
    ctx.every(tick, 700);   // cleared by the core when the feature is switched off

    return { stop() { box.remove(); } };
  }

  SD.feature({
    id: 'blackjack',
    was: 'casinohelper',   // starts out with the switch of the old combined Casino Helper
    group: 'Casino',
    label: 'Blackjack Helper',
    where: 'Casino (Blackjack)',
    info: 'Win chance and the best next move (Stand, Hit, Double, Split).',
    match: /^\/page\.php$/,
    start,
    engine: { parseCard, analyze, dealerDist }   // exposed for tests only
  });
})();

} catch (e) { console.error('Speed Dial: features/blackjackhelper.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'features/blackjackhelper.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial feature: Poker Helper v0.2.0
// Casino Poker (page.php?sid=holdem): your chance to win against random hands, your outs, and whether a call pays off.
// Reads only the cards the page shows. It NEVER clicks anything and uses no API. Switch it on or off in Settings > Features.
//   - Win / tie / lose chance by playing the hand out 2,500 times against the number of opponents set in Rules (random hands, so it flatters
//     your hand a little: real opponents who stay in usually hold more than random cards). The rating compares it with a fair share (1 / players).
//   - Outs (flop and turn): unseen cards that lift your hand to a better type than before AND than the board alone, with the chance to hit.
//   - Pot odds: type the pot (with their bet) and the amount to call; you see the equity you need against the equity you have.
//   - Your two cards and the board are told apart by name (hero / community ancestors) and, failing that, by position (a row of 3+ cards is the board).
//   - Manual mode: tap rank then suit yourself if the page markup is not recognised. Settings > Terminal lists every card it saw (rank+suit/role@x,y).
//   - The number of opponents is saved under speedDial.poker1.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const LS = 'speedDial.poker1';
  const TRIALS = 2500;

  // ---------- cards ----------
  const RL = [null, 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];   // rank 1..13

  const RK = '13|12|11|10|[1-9]|[ajqk]|ace|king|queen|jack|ten';
  const SU = 'hearts?|diamonds?|spades?|clubs?';
  const RA = new RegExp('(?:^|[\\s_\\-./])(' + SU + ')[\\s_\\-.]*(' + RK + ')(?![a-z0-9])', 'i');                       // hearts-10, spades_A, clubs K
  const RB = new RegExp('(?:^|[\\s_\\-./])(' + RK + ')[\\s_\\-.]*(?:of[\\s_\\-.]*)?(' + SU + ')(?![a-z])', 'i');         // 7 of hearts, 10-spades
  const WORD = { a: 1, ace: 1, j: 11, jack: 11, q: 12, queen: 12, k: 13, king: 13, ten: 10 };
  const SYM = { '\u2660': 's', '\u2665': 'h', '\u2666': 'd', '\u2663': 'c' };
  const rankOf = s => { s = String(s).toLowerCase(); return WORD[s] || parseInt(s, 10) || 0; };

  // el needs: className, getAttribute(), textContent. Returns { r: 1..13, s: suit letter c/d/h/s or '?' } or null.
  function parseCard(el) {
    const cn = el.className && typeof el.className === 'object' ? (el.className.baseVal || '') : (el.className || '');
    const g = n => (el.getAttribute && el.getAttribute(n)) || '';
    const src = String(g('src')).split('/').pop();
    // every attribute is tested on its own: joining them could glue a suit from one onto a rank from another
    const fields = [cn, g('aria-label'), g('alt'), g('title'), g('data-card'), (g('data-rank') + ' ' + g('data-suit')).trim(), src];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!f) continue;
      let m = RA.exec(f);
      if (m) { const r = rankOf(m[2]); if (r >= 1 && r <= 13) return { r, s: m[1][0].toLowerCase() }; }
      m = RB.exec(f);
      if (m) { const r = rankOf(m[1]); if (r >= 1 && r <= 13) return { r, s: m[2][0].toLowerCase() }; }
    }
    const tx = String(el.textContent || '').trim();
    if (tx.length && tx.length <= 4) {
      const m = /^(10|[2-9]|[AJQK])\s*([\u2660\u2665\u2666\u2663])$/.exec(tx) || /^([\u2660\u2665\u2666\u2663])\s*(10|[2-9]|[AJQK])$/.exec(tx);
      if (m) {
        const sym = SYM[m[1]] ? m[1] : m[2], rk = sym === m[1] ? m[2] : m[1], r = rankOf(rk);
        if (r) return { r, s: SYM[sym] };
      }
    }
    return null;
  }


  // ---------- poker maths ----------
  // a card is one number: rank (2..14, ace = 14) * 4 + suit (0 clubs, 1 diamonds, 2 hearts, 3 spades)
  const SUITS = 'cdhs';
  const SYMS = ['\u2663', '\u2666', '\u2665', '\u2660'];
  const RLC = [null, null, '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const HANDS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  const toCode = c => { const s = SUITS.indexOf(c.s); return s < 0 ? null : (c.r === 1 ? 14 : c.r) * 4 + s; };
  const CAT = 759375;   // 15^5: score = category * CAT + kickers

  const CNT = new Int8Array(15), SCN = new Int8Array(4), SMK = new Int32Array(4);
  const pack = (c, a, b, d, e, f) => ((((c * 15 + (a || 0)) * 15 + (b || 0)) * 15 + (d || 0)) * 15 + (e || 0)) * 15 + (f || 0);

  function straightTop(mask) {   // bit r = rank r (2..14); the ace also counts low. Returns the top rank of the best straight, or 0
    if (mask & 16384) mask |= 2;
    for (let h = 14; h >= 5; h--) { const need = 31 << (h - 4); if ((mask & need) === need) return h; }
    return 0;
  }
  function kick(x1, x2, n) {   // the n highest ranks present that are not x1 / x2
    const k = [];
    for (let r = 14; r >= 2 && k.length < n; r--) if (CNT[r] && r !== x1 && r !== x2) k.push(r);
    return k;
  }

  // best 5-card hand out of the first n cards (n = 2..7); a higher number is a better hand, equal numbers tie
  function score(a, n) {
    CNT.fill(0); SCN.fill(0); SMK.fill(0);
    let all = 0;
    for (let i = 0; i < n; i++) { const r = a[i] >> 2, s = a[i] & 3; CNT[r]++; SCN[s]++; SMK[s] |= 1 << r; all |= 1 << r; }
    let fs = -1;
    for (let s = 0; s < 4; s++) if (SCN[s] >= 5) fs = s;
    if (fs >= 0) { const t = straightTop(SMK[fs]); if (t) return pack(8, t); }
    let quad = 0, t1 = 0, t2 = 0, p1 = 0, p2 = 0;
    for (let r = 14; r >= 2; r--) {
      const c = CNT[r];
      if (c === 4) quad = r;
      else if (c === 3) { if (!t1) t1 = r; else if (!t2) t2 = r; }
      else if (c === 2) { if (!p1) p1 = r; else if (!p2) p2 = r; }
    }
    if (quad) return pack(7, quad, kick(quad, 0, 1)[0]);
    if (t1 && (t2 || p1)) return pack(6, t1, t2 > p1 ? t2 : p1);
    if (fs >= 0) { const f = []; for (let r = 14; r >= 2 && f.length < 5; r--) if (SMK[fs] & (1 << r)) f.push(r); return pack(5, f[0], f[1], f[2], f[3], f[4]); }
    const st = straightTop(all);
    if (st) return pack(4, st);
    if (t1) { const k = kick(t1, 0, 2); return pack(3, t1, k[0], k[1]); }
    if (p2) { const k = kick(p1, p2, 1); return pack(2, p1, p2, k[0]); }
    if (p1) { const k = kick(p1, 0, 3); return pack(1, p1, k[0], k[1], k[2]); }
    const k = kick(0, 0, 5);
    return pack(0, k[0], k[1], k[2], k[3], k[4]);
  }
  const catOf = (a, n) => Math.floor(score(a, n) / CAT);

  // play the hand out `trials` times: random board for what is missing, random hands for `opp` opponents
  function equity(hand, board, opp, trials) {
    const used = new Set(hand.concat(board)), deck = [];
    for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) { const c = r * 4 + s; if (!used.has(c)) deck.push(c); }
    const miss = 5 - board.length, need = miss + 2 * opp, n = deck.length;
    if (hand.length !== 2 || miss < 0 || need > n) return null;
    const mine = new Int32Array(7), oth = new Int32Array(7);
    mine[0] = hand[0]; mine[1] = hand[1]; oth[2] = 0;
    let win = 0, tie = 0, share = 0;
    for (let t = 0; t < trials; t++) {
      for (let j = 0; j < need; j++) { const k = j + Math.floor(Math.random() * (n - j)), x = deck[j]; deck[j] = deck[k]; deck[k] = x; }
      for (let j = 0; j < 5; j++) { const c = j < board.length ? board[j] : deck[j - board.length]; mine[2 + j] = c; oth[2 + j] = c; }
      const ms = score(mine, 7);
      let best = -1, same = 0;
      for (let o = 0; o < opp; o++) {
        oth[0] = deck[miss + 2 * o]; oth[1] = deck[miss + 2 * o + 1];
        const sc = score(oth, 7);
        if (sc > best) { best = sc; same = 1; } else if (sc === best) same++;
      }
      if (ms > best) { win++; share += 1; } else if (ms === best) { tie++; share += 1 / (same + 1); }
    }
    return { win: win / trials, tie: tie / trials, eq: share / trials };
  }

  function preName(h) {
    let a = h[0] >> 2, b = h[1] >> 2;
    const su = (h[0] & 3) === (h[1] & 3);
    if (a < b) { const t = a; a = b; b = t; }
    return a === b ? 'Pocket ' + RLC[a] + RLC[a] : RLC[a] + ' ' + RLC[b] + (su ? ' suited' : ' offsuit');
  }

  // everything the panel shows for one situation
  function analyze(hand, board, opp, trials) {
    const q = equity(hand, board, opp, trials || TRIALS);
    if (!q) return null;
    const out = { opp, win: q.win, tie: q.tie, lose: Math.max(0, 1 - q.win - q.tie), eq: q.eq };
    const all = hand.concat(board);
    if (board.length >= 3) { out.cat = catOf(all, all.length); out.name = HANDS[out.cat]; } else out.name = preName(hand);
    const ratio = out.eq * (opp + 1);   // 1 = exactly a fair share
    out.rate = ratio >= 1.8 ? 'STRONG' : ratio >= 1.2 ? 'GOOD' : ratio >= 0.85 ? 'FAIR' : 'WEAK';
    if ((board.length === 3 || board.length === 4) && out.cat < 6) {
      const used = new Set(all);
      let n = 0, left = 0;
      for (let r = 2; r <= 14; r++) for (let s = 0; s < 4; s++) {
        const c = r * 4 + s;
        if (used.has(c)) continue;
        left++;
        const nb = board.concat([c]), a = hand.concat(nb);
        const cat = catOf(a, a.length);
        if (cat > out.cat && cat > catOf(nb, nb.length)) n++;   // better than before, and not just the board improving for everybody
      }
      if (n) { out.outs = n; out.hit = n / left; out.river = board.length === 3 ? 1 - ((left - n) * (left - n - 1)) / (left * (left - 1)) : n / left; }
    }
    return out;
  }

  // ---------- page reading ----------
  const SEL = '[class*="hearts" i],[class*="diamonds" i],[class*="spades" i],[class*="clubs" i],[class*="heart-" i],[class*="spade-" i],[class*="club-" i],[class*="diamond-" i],' +
    '[class*="card" i],img[alt],[aria-label],[data-card],[title]';
  const mine = el => !!el.closest('#csh, #sdial');
  const seen = el => !!(el.getClientRects && el.getClientRects().length);

  const BACKS = /^(back|facedown|face-down|cardback|card-back)$/i;   // class token of a card lying face down
  const faceDown = el => String(typeof el.className === 'string' ? el.className : '').split(/\s+/).some(t => BACKS.test(t));

  function shown(el) {   // really on screen: has a size, not hidden, not (almost) transparent
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 6; i++, n = n.parentElement) {
      let cs;
      try { cs = getComputedStyle(n); } catch (e) { break; }
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.1) return false;
    }
    return true;
  }


  function onTop(el) {   // nothing unrelated is painted over the middle of the card (an old card under a new one, a flipped-away face)
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true;   // cannot test off screen
    const hit = document.elementFromPoint(x, y);
    return !hit || el.contains(hit) || hit.contains(el) || mine(hit);
  }

  const BOARDRE = /community|board|flop|river|table-?cards|(^|[^a-z])turn([^a-z]|$)/i;
  const HERORE = /hero|(^|[^a-z])(self|you|your|my|mine)([^a-z]|$)/i;

  function roleOf(el) {   // 'b' = board, 'h' = your hand, from the names of its ancestors
    let n = el;
    for (let i = 0; n && n !== document.body && i < 7; i++, n = n.parentElement) {
      const id = (n.id || '') + ' ' + (typeof n.className === 'string' ? n.className : '');
      if (BOARDRE.test(id)) return 'b';
      if (HERORE.test(id)) return 'h';
    }
    return null;
  }

  function readCards() {
    const root = document.querySelector('.content-wrapper') || document;   // the game only: not Torn's sidebar, chat or header
    const list = [];
    root.querySelectorAll(SEL).forEach(el => {
      if (mine(el) || !seen(el) || faceDown(el)) return;
      const c = parseCard(el);
      if (c) list.push({ el, r: c.r, s: c.s });
    });
    const inner = list.filter(a => !list.some(b => b !== a && a.el.contains(b.el)));   // innermost element of each card only
    inner.forEach((c, i) => {
      const b = c.el.getBoundingClientRect();
      c.i = i; c.x = b.left + b.width / 2; c.y = b.top + b.height / 2; c.h = b.height;
      c.shown = shown(c.el); c.top = c.shown && onTop(c.el); c.role = roleOf(c.el);
    });
    return inner;
  }

  function rowsOf(arr) {   // cards that sit on the same line
    const out = [];
    arr.slice().sort((a, b) => a.y - b.y).forEach(c => {
      const r = out[out.length - 1];
      if (r && Math.abs(c.y - r.y) <= 0.5 * (c.h || 60)) r.cs.push(c); else out.push({ y: c.y, cs: [c] });
    });
    return out;
  }
  const pickBoard = arr => {   // the fullest row of 3+ cards
    const rs = rowsOf(arr).filter(r => r.cs.length >= 3);
    return rs.length ? rs.reduce((x, r) => (r.cs.length > x.cs.length ? r : x), rs[0]).cs : [];
  };
  const pickHand = arr => {    // a row of at most 2 cards, the lowest one on the screen
    const rs = rowsOf(arr).filter(r => r.cs.length <= 2);
    return rs.length ? rs.reduce((x, r) => (r.y > x.y ? r : x), rs[0]).cs : [];
  };

  function splitPoker(cards) {
    const vis = cards.filter(c => c.shown), list = vis.length ? vis : cards;
    const byX = (a, b) => a.x - b.x;
    let hand = list.filter(c => c.role === 'h').sort(byX).slice(0, 2), board = list.filter(c => c.role === 'b').sort(byX).slice(0, 5);
    const rest = list.filter(c => !c.role);
    if (!board.length) board = pickBoard(rest).sort(byX).slice(0, 5);
    if (!hand.length) hand = pickHand(rest.filter(c => board.indexOf(c) < 0)).sort(byX).slice(0, 2);
    return { hand, board };
  }


  // ---------- UI ----------
  const CSS = `
    #csh,#csh *{box-sizing:border-box;font-family:inherit}
    #csh{max-width:100%;margin:10px 0 0;width:100%;font-size:12px;line-height:1.4;color:#ccc;text-align:left;font-weight:400}
    #csh button{font-family:inherit;font-size:12px;font-weight:400;cursor:pointer;touch-action:manipulation}
    #csh .hd{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:linear-gradient(to bottom,#454545,#363636);border-top:1px solid #555;border-bottom:1px solid #1c1c1c}
    #csh .hd b{color:#fff;font-size:13px;font-weight:700}
    #csh .bd{padding:10px 12px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .big{font-size:22px;font-weight:700;letter-spacing:.02em;line-height:1.1}
    #csh .big small{font-size:12px;font-weight:400;color:#999;letter-spacing:0;margin-left:6px}
    #csh .bar{display:flex;height:8px;margin:8px 0 4px;border-radius:4px;overflow:hidden;background:#161616}
    #csh .bar i{display:block;height:100%}
    #csh .bar .w{background:#85b200}#csh .bar .p{background:#777}#csh .bar .l{background:#e0584a}
    #csh .lg{display:flex;justify-content:space-between;color:#999}
    #csh .why{margin-top:6px;color:#bbb}
    #csh .nt{margin-top:6px;color:#d9a441}
    #csh .ok{color:#85b200}#csh .warn{color:#d9a441}#csh .bad{color:#e0584a}#csh .dim{color:#999}
    #csh .ft{display:flex;gap:6px;padding:8px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .ft button,#csh .opt button{flex:1;height:30px;border:1px solid #1a1a1a;border-radius:4px;color:#ccc;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .ft button.on{color:#fff;box-shadow:inset 0 -2px 0 #85b200}
    #csh .pn{padding:2px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .pn label{display:block;margin:8px 0 4px;font-size:11px;color:#888}
    #csh .seg{display:flex}
    #csh .seg button{flex:1;height:30px;border:1px solid #1a1a1a;margin-left:-1px;color:#bbb;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .seg button:first-child{margin-left:0;border-radius:4px 0 0 4px}
    #csh .seg button:last-child{border-radius:0 4px 4px 0}
    #csh .seg button.on{color:#fff;background:linear-gradient(to bottom,#555,#444);box-shadow:inset 0 -2px 0 #85b200}
    #csh .kp{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:6px}
    #csh .kp button{height:32px;border:1px solid #1a1a1a;border-radius:4px;color:#ddd;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f);padding:0}
    #csh .mh{display:flex;align-items:center;gap:8px;padding:4px 0}
    #csh .mh button{flex:none;min-width:64px;height:28px;border:1px solid #1a1a1a;border-radius:4px;color:#bbb;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f)}
    #csh .mh button.on{color:#fff;box-shadow:inset 0 -2px 0 #85b200}
    #csh .mh span{flex:1;min-width:0;color:#fff;font-weight:700;letter-spacing:.04em}
    #csh.fx{position:fixed;left:0;right:0;bottom:0;z-index:99998;margin:0}
    #csh .po{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 12px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
    #csh .po input{flex:1;min-width:0;width:70px;height:28px;border:1px solid #1a1a1a;border-radius:4px;background:#1c1c1c;color:#ddd;padding:0 8px;font-size:12px}
    #csh .po .pv{flex:0 0 100%}
    #csh .rd{color:#e0584a}
    #csh .seg button.rd{color:#e0584a}
  `;


  const pc = x => Math.round(x * 100);
  const num = v => parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0;
  const cardsHtml = codes => codes.map(c => '<span class="' + (((c & 3) === 1 || (c & 3) === 2) ? 'rd' : '') + '">' + RLC[c >> 2] + SYMS[c & 3] + '</span>').join(' ');
  const txt = codes => codes.map(c => RLC[c >> 2] + SYMS[c & 3]).join(' ');

  function start(ctx) {
    let P = Object.assign({ opp: 3 }, SD.read(LS, null) || {});
    if (!(P.opp >= 1 && P.opp <= 8)) P.opp = 3;
    const save = () => SD.write(LS, P);
    const M = { on: false, tgt: 'h', pr: 0, ps: '', h: [], b: [] };   // manual entry (not saved)
    let rulesOpen = false, last = '', misses = 0, dumped = false, readCount = '', active = false, ckey = '', R = null;

    ctx.css(CSS);
    const box = document.createElement('div');
    box.id = 'csh';
    box.innerHTML = '<div class="hd"></div><div class="rs"></div>' +
      '<div class="po" style="display:none"><span class="dim">Pot</span><input class="ip" inputmode="decimal" placeholder="pot with bets"><span class="dim">Call</span><input class="ic" inputmode="decimal" placeholder="to call"><div class="pv"></div></div>' +
      '<div class="ft"><button data-a="man">Manual</button><button data-a="rules"></button></div><div class="mp"></div><div class="ru"></div>';
    const q = s => box.querySelector(s), hd = q('.hd'), rs = q('.rs'), po = q('.po'), ip = q('.ip'), ic = q('.ic'), pv = q('.pv'), bMan = q('[data-a="man"]'), bRules = q('[data-a="rules"]'), mp = q('.mp'), ru = q('.ru');

    // ----- what the page (or the manual keypad) says right now -----
    function readState() {
      if (M.on) return { src: 'manual', hand: M.h.slice(), board: M.b.slice() };
      const cards = readCards();
      if (!cards.length) return { src: 'none' };
      const sp = splitPoker(cards), hand = [], board = [];
      let bad = false;
      const add = (list, c) => { const x = toCode(c); if (x === null) bad = true; else if (hand.indexOf(x) < 0 && board.indexOf(x) < 0) list.push(x); };
      sp.hand.forEach(c => add(hand, c));
      sp.board.forEach(c => add(board, c));
      return { src: 'page', hand, board, bad, count: cards.length, sig: cards.slice(0, 9).map(c => RL[c.r] + c.s + '/' + (c.role || '-') + (c.shown ? '' : '!hid') + (c.shown && !c.top ? '!cov' : '') + '@' + Math.round(c.x) + ',' + Math.round(c.y)).join(' ') };
    }

    // ----- drawing -----
    const bar = (w, p, l) => '<div class="bar"><i class="w" style="width:' + w * 100 + '%"></i><i class="p" style="width:' + p * 100 + '%"></i><i class="l" style="width:' + l * 100 + '%"></i></div>';
    const wait = t => '<div class="bd"><span class="dim">' + t + '</span></div>';

    function solve(hand, board) {
      const k = hand.join(',') + '|' + board.join(',') + '|' + P.opp;
      if (k !== ckey) { ckey = k; R = analyze(hand, board, P.opp); }
      return R;
    }

    function renderBody(s) {
      if (s.src === 'none') return wait('Waiting for your cards...');
      if (s.bad) return wait('Suits are not readable on this page. Use Manual.');
      if (s.hand.length < 2) return wait(s.src === 'manual' ? 'Tap your two cards.' : 'Waiting for your two cards...');
      const a = solve(s.hand, s.board);
      if (!a) return wait('Cannot work this out (too many cards).');
      const c = a.rate === 'WEAK' ? 'bad' : a.rate === 'FAIR' ? 'warn' : 'ok';
      let h = '<div class="bd"><div class="big ' + c + '">' + a.rate + '<small>' + pc(a.eq) + '% equity \u00b7 ' + a.name + '</small></div>' + bar(a.win, a.tie, a.lose) +
        '<div class="lg"><span class="ok">Win ' + pc(a.win) + '%</span><span>Tie ' + pc(a.tie) + '%</span><span class="bad">Lose ' + pc(a.lose) + '%</span></div>' +
        '<div class="why">You ' + cardsHtml(s.hand) + (s.board.length ? ' \u00b7 Board ' + cardsHtml(s.board) : ' \u00b7 before the flop') + '</div>';
      if (a.outs) h += '<div class="why">Outs: ' + a.outs + ' \u00b7 ' + pc(a.hit) + '% next card' + (s.board.length === 3 ? ' \u00b7 ' + pc(a.river) + '% by the river' : '') + '</div>';
      return h + '<div class="why dim">vs ' + a.opp + ' random hand' + (a.opp > 1 ? 's' : '') + ' (set the number in Rules)</div></div>';
    }

    function updatePot() {
      const pot = num(ip.value), call = num(ic.value);
      if (!R || !(call > 0)) { pv.innerHTML = '<span class="dim">Type the pot and the amount to call.</span>'; return; }
      const need = call / (pot + call), ok = R.eq >= need;
      pv.innerHTML = '<span class="' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Calling pays off' : 'Calling loses money') + '</span> <span class="dim">you need ' + pc(need) + '%, you have ' + pc(R.eq) + '%</span>';
    }

    function render(s) {
      hd.innerHTML = '<b>Poker Helper</b>';
      rs.innerHTML = renderBody(s);
      const ready = s.src !== 'none' && !s.bad && s.hand.length === 2 && !!R;
      if (!ready) R = null;
      po.style.display = ready ? '' : 'none';
      if (ready) updatePot();
      bMan.classList.toggle('on', M.on);
      bRules.textContent = 'Rules ' + (rulesOpen ? '\u25b2' : '\u25bc');
      let h = '';
      if (M.on) {
        h += '<div class="pn"><div class="mh"><button data-t="h" class="' + (M.tgt === 'h' ? 'on' : '') + '">Hand</button><span>' + (M.h.length ? cardsHtml(M.h) : '-') + '</span></div>' +
          '<div class="mh"><button data-t="b" class="' + (M.tgt === 'b' ? 'on' : '') + '">Board</button><span>' + (M.b.length ? cardsHtml(M.b) : '-') + '</span></div><div class="kp">';
        for (let r = 1; r <= 13; r++) h += '<button data-r="' + r + '" class="' + (M.pr === r ? 'on' : '') + '">' + RL[r] + '</button>';
        h += '<button data-a="undo">\u232b</button></div><div class="seg" style="margin-top:6px">';
        SUITS.split('').forEach((su, i) => { h += '<button data-s="' + su + '" class="' + (M.ps === su ? 'on ' : '') + (i === 1 || i === 2 ? 'rd' : '') + '">' + SYMS[i] + '</button>'; });
        h += '</div><div class="mh" style="margin-top:6px"><button data-a="clear" style="flex:1">New hand</button></div></div>';
      }
      mp.innerHTML = h;
      let g = '';
      if (rulesOpen) {
        g = '<div class="pn"><label>Opponents still in the hand</label><div class="seg">';
        for (let n = 1; n <= 8; n++) g += '<button data-o="' + n + '" class="' + (P.opp === n ? 'on' : '') + '">' + n + '</button>';
        g += '</div></div>';
      }
      ru.innerHTML = g;
    }

    // ----- taps -----
    function tryAdd() {
      if (!M.pr || !M.ps) return;
      const code = (M.pr === 1 ? 14 : M.pr) * 4 + SUITS.indexOf(M.ps);
      M.pr = 0; M.ps = '';
      if (M.h.indexOf(code) >= 0 || M.b.indexOf(code) >= 0) { SD.toast('That card is already used'); return; }
      if (M.tgt === 'h') { if (M.h.length < 2) M.h.push(code); else { SD.toast('Hand is full'); return; } if (M.h.length === 2) M.tgt = 'b'; }
      else if (M.b.length < 5) M.b.push(code);
      else SD.toast('Board is full');
    }
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.a === 'man') { M.on = !M.on; last = ''; }
      else if (d.a === 'rules') { rulesOpen = !rulesOpen; last = ''; }
      else if (d.a === 'clear') { M.h = []; M.b = []; M.pr = 0; M.ps = ''; M.tgt = 'h'; last = ''; }
      else if (d.a === 'undo') { const l = M.tgt === 'h' && M.h.length ? M.h : M.b.length ? M.b : M.h; l.pop(); if (!M.h.length) M.tgt = 'h'; last = ''; }
      else if (d.t) { M.tgt = d.t; last = ''; }
      else if (d.r) { M.pr = M.pr === +d.r ? 0 : +d.r; tryAdd(); last = ''; }
      else if (d.s) { M.ps = M.ps === d.s ? '' : d.s; tryAdd(); last = ''; }
      else if (d.o) { P.opp = +d.o; save(); last = ''; }
      else return;
      tick(true);
    });
    ip.addEventListener('input', updatePot);
    ic.addEventListener('input', updatePot);

    // ----- mounting and loop -----
    // The title row (game name + its icons) is drawn late on some pages, so the panel is put right under it on every tick, not only once.
    let titleEl = null, anchor = '';
    const elName = e => e.tagName.toLowerCase() + '.' + String(typeof e.className === 'string' ? e.className : '').trim().replace(/\s+/g, '.').slice(0, 60);
    function findTitle() {
      if (titleEl && titleEl.isConnected) return titleEl;
      titleEl = document.querySelector('.content-title');
      if (titleEl) return titleEl;
      const root = document.querySelector('.content-wrapper') || document.body, want = 'poker';
      const hs = root.querySelectorAll('h1,h2,h3,h4,[class*="title" i]');
      for (let i = 0; i < hs.length; i++) {
        const h = hs[i], tx = (h.textContent || '').trim().toLowerCase();
        if (mine(h) || box.contains(h) || tx.indexOf(want) !== 0 || tx.length > want.length + 25) continue;
        let el = h;   // up to the whole title row: the biggest ancestor that is still a thin strip
        while (el.parentElement && el.parentElement !== root && el.parentElement !== document.body && el.parentElement.getBoundingClientRect().height <= 100) el = el.parentElement;
        titleEl = el;
        return el;
      }
      return null;
    }

    function mount() {
      const t = findTitle(), w = document.querySelector('.content-wrapper');
      if (t && t.nextElementSibling === box) return;   // already right under the title
      box.classList.remove('fx');
      if (t) {
        t.insertAdjacentElement('afterend', box);
        if (anchor !== 't') { anchor = 't'; SD.log('poker', 'panel placed under the title: ' + elName(t)); }
      } else if (!box.isConnected) {
        if (w) w.insertBefore(box, w.firstChild); else { box.classList.add('fx'); document.body.appendChild(box); }
        if (anchor !== 'f') { anchor = 'f'; SD.log('poker', 'title not found (yet): panel put at the top of the page', 'w'); }
      }
    }

    function tick(force) {
      if (document.hidden && force !== true) return;
      const sid = (new URLSearchParams(location.search).get('sid') || '').toLowerCase();
      if (sid !== 'holdem' && sid !== 'poker') { if (box.isConnected) box.remove(); active = false; return; }
      if (!active) { active = true; last = ''; misses = 0; dumped = false; SD.log('poker', 'page: ' + sid); }
      mount();
      const s = readState();
      if (s.src === 'none') {
        misses++;
        if (misses >= 6 && !dumped) {
          dumped = true;
          const sample = [];
          document.querySelectorAll('[class*="card" i]').forEach(el => { if (sample.length < 8 && !mine(el)) sample.push(el.tagName.toLowerCase() + '.' + String(typeof el.className === 'string' ? el.className : '').trim().replace(/\s+/g, '.').slice(0, 70)); });
          SD.log('poker', 'no cards read. card-like elements: ' + (sample.join(' | ') || 'none'), 'w');
        }
      } else misses = 0;
      const key = JSON.stringify([s.src, s.hand, s.board, s.bad, s.sig, M.on, M.tgt, M.pr, M.ps, rulesOpen, P]);
      if (key === last) return;
      last = key;
      if (s.src !== 'none') {
        const line = 'poker hand=' + (s.hand.length ? txt(s.hand) : '?') + ' board=' + (s.board.length ? txt(s.board) : '-') + ' opp=' + P.opp + ' (' + s.src + (s.bad ? ', suit unknown' : '') + ')' + (s.sig ? ' [' + s.sig + ']' : '');
        if (line !== readCount) { readCount = line; SD.log('poker', line); }
      }
      render(s);
    }

    tick(true);
    ctx.every(tick, 700);   // cleared by the core when the feature is switched off

    return { stop() { box.remove(); } };
  }

  SD.feature({
    id: 'poker',
    group: 'Casino',
    label: 'Poker Helper',
    where: 'Casino (Poker)',
    info: 'Win chance, outs and pot odds against random hands.',
    match: /^\/page\.php$/,
    start,
    engine: { parseCard, score, equity, analyze, splitPoker, toCode }   // exposed for tests only
  });
})();

} catch (e) { console.error('Speed Dial: features/pokerhelper.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'features/pokerhelper.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

try {
// Speed Dial feature: Christmas Town Helper v0.1.0
// Christmas Town (christmas_town.php): highlights items, chests, keys and NPCs on the map, lists what is near you, helps with the mini games,
// and adds a Chest Decoder, a bigger map and an on-screen D-pad.
// Adapted from "Christmas Town Helper +" v3.1.5 by Hardy [2131687] and zstorm [2268511] (MIT License). Credits: Settings > About > Info.
// It only READS what the page already receives and shows hints. It never opens, buys or sends anything for you:
// the D-pad only sends the arrow keys you steer with, and the Garland helper only marks tiles (you click them yourself).
// Switch it on or off in Settings > Features. Its own options: the gear in the CT Helper box on the page.
//   - Reads the page's own answers (q=initMap, move, miniGameAction, openChest) through a thin wrapper around window.fetch.
//     The wrapper is taken off again when the feature stops. The map is read from the first step you take after Speed Dial started.
//   - Saved under speedDial.ctHelper1 (options, map view switches) and speedDial.ctFound1 (what you found, for the Items Table).
//   - Item names and values for the Items Table come from SD.items() (Torn API). No other site is contacted.
//   - Not carried over from the original: the Google Sheet price list, the author's profile images, the mail-the-author buttons and the Santa "fix" step.
//   - The Garland Assemble solver is written new for Speed Dial (the original solver code was not available): it finds one way to join the two ends.
(function () {
  'use strict';
  const SD = window.SpeedDial;
  if (!SD) return;

  const PK = 'speedDial.ctHelper1';
  const FK = 'speedDial.ctFound1';
  const TAG = 'ctHelper';

  // ---------- options ----------
  const OPTS = [
    { id: 'items', name: 'Highlight items', def: 'yes', color: '#e4e461', grp: 'Highlighter' },
    { id: 'gold_chest', name: 'Highlight golden chests', def: 'yes', color: '#e4e461', grp: 'Highlighter' },
    { id: 'silver_chest', name: 'Highlight silver chests', def: 'yes', color: '#e4e461', grp: 'Highlighter' },
    { id: 'bronze_chest', name: 'Highlight bronze chests', def: 'yes', color: '#e4e461', grp: 'Highlighter' },
    { id: 'combo_chest', name: 'Highlight combination chests', def: 'yes', color: '#e4e461', grp: 'Highlighter' },
    { id: 'chest_keys', name: 'Highlight keys', def: 'yes', color: '#e4e461', grp: 'Highlighter' },
    { id: 'highlight_santa', name: 'Highlight Santa', def: 'yes', color: '#ff6200', grp: 'Highlighter' },
    { id: 'highlight_npc', name: 'Highlight other NPCs', def: 'yes', color: '#ff6200', grp: 'Highlighter' },
    { id: 'wreath', name: 'Christmas Wreath helper', def: 'yes', grp: 'Games helper' },
    { id: 'snowball_shooter', name: 'Snowball Shooter helper', def: 'yes', grp: 'Games helper' },
    { id: 'santa_clawz', name: 'Santa Claws helper', def: 'yes', grp: 'Games helper' },
    { id: 'word_fixer', name: 'Word Fixer helper', def: 'yes', grp: 'Games helper' },
    { id: 'hangman', name: 'Hangman helper', def: 'yes', grp: 'Games helper' },
    { id: 'typoGame', name: 'Typocalypse helper', def: 'yes', grp: 'Games helper' },
    { id: 'garland', name: 'Garland Assemble helper', def: 'yes', grp: 'Games helper' },
    { id: 'chirp_alert_ct', name: 'Chirp alert', def: 'no', grp: 'Miscellaneous' }
  ];

  // a mini game is open when the status title on the page contains one of these: the map tools hide until it is over
  const MINI = ['christmas wreath', 'gingerbread men', 'hangman', 'present pick', 'santa claws', 'snowball shooter', 'word fixer', 'garland assemble',
    'spin the wheel', 'typocalypse', 'coupon exchange', 'gift shop', 'status area', 'pick your present'];

  const WORDS = ['holly and ivy', 'elf', 'eve', 'fir', 'ham', 'icy', 'ivy', 'joy', 'pie', 'toy', 'gift', 'gold', 'list', 'love', 'nice', 'sled', 'star', 'wish', 'wrap', 'xmas', 'yule', 'angel', 'bells', 'cider', 'elves', 'goose', 'holly', 'jesus', 'merry', 'myrrh', 'party', 'skate', 'visit', 'candle', 'creche', 'cookie', 'eggnog', 'family', 'frosty', 'icicle', 'joyful', 'manger', 'season', 'spirit', 'tinsel', 'turkey', 'unwrap', 'wonder', 'winter', 'wreath', 'charity', 'chimney', 'festive', 'holiday', 'krampus', 'mittens', 'naughty', 'package', 'pageant', 'rejoice', 'rudolph', 'scrooge', 'snowman', 'sweater', 'tidings', 'firewood', 'nativity', 'reindeer', 'shopping', 'snowball', 'stocking', 'toboggan', 'trimming', 'vacation', 'wise men', 'workshop', 'yuletide', 'chestnuts', 'christmas', 'fruitcake', 'greetings', 'mince pie', 'mistletoe', 'ornaments', 'snowflake', 'tradition', 'candy cane', 'decoration', 'ice skates', 'jack frost', 'north pole', 'nutcracker', 'saint nick', 'yule log', 'card', 'jolly', 'hope', 'scarf', 'candy', 'sleigh', 'parade', 'snowy', 'wassail', 'blizzard', 'noel', 'partridge', 'give', 'carols', 'tree', 'fireplace', 'socks', 'lights', 'kings', 'goodwill', 'sugarplum', 'bonus', 'coal', 'snow', 'happy', 'presents', 'pinecone'];

  // Santa Claws: the images of the prizes you do not want all start with the same bytes; only the next few characters differ
  const CLAW_HEAD = 'iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAMAAABHPGVmAAA';
  const CLAW_TAIL = ['DAFBMVEUAAADuy', 'DAFBMVEUAAADu4', 'DAFBMVEUAAADms', 'DAFBMVEUAAADjr', 'DAFBMVEUAAADj4', 'DAFBMVEUAAADSx', 'DAFBMVEUAAADPy', 'DAFBMVEUAAADOx',
    'DAFBMVEUAAADLx', 'DAFBMVEUAAADKq', 'DAFBMVEUAAADCS', 'DAFBMVEUAAAD03', 'DAFBMVEUAAACun', 'DAFBMVEUAAACnk', 'DAFBMVEUAAACmg', 'DAFBMVEUAAACSe',
    'DAFBMVEUAAACGL', 'DAFBMVEUAAAC1U', 'DAFBMVEUAAAC0w', 'DAFBMVEUAAAByX', 'DAFBMVEUAAABsX', 'DAFBMVEUAAAB7g', 'CzVBMVEUAAACTM', 'C9FBMVEUAAADlw',
    'C9FBMVEUAAAD67', 'C9FBMVEUAAACnR', 'C91BMVEUAAADy2', 'C91BMVEUAAADrw', 'C91BMVEUAAADlt', 'C91BMVEUAAADl5', 'C91BMVEUAAADgp', 'C91BMVEUAAADgo',
    'C91BMVEUAAADak', 'C91BMVEUAAADKx', 'C91BMVEUAAADJn', 'C91BMVEUAAAD9+', 'C91BMVEUAAAD57', 'C91BMVEUAAAD16', 'C91BMVEUAAAClR', 'C91BMVEUAAACdN',
    'C91BMVEUAAAC0R', 'C91BMVEUAAABxW', 'C8VBMVEUAAADKe', 'C8VBMVEUAAADKc', 'C7lBMVEUAAACXN', 'C/VBMVEUAAADy1', 'C/VBMVEUAAADw7', 'C/VBMVEUAAADvz',
    'C/VBMVEUAAADu6', 'C/VBMVEUAAADsx', 'C/VBMVEUAAADrx', 'C/VBMVEUAAADr1', 'C/VBMVEUAAADpv', 'C/VBMVEUAAADnt', 'C/VBMVEUAAADe6', 'C/VBMVEUAAADc2',
    'C/VBMVEUAAADVg', 'C/VBMVEUAAADOv', 'C/VBMVEUAAADLh', 'C/VBMVEUAAADFV', 'C/VBMVEUAAADEx', 'C/VBMVEUAAAD68', 'C/VBMVEUAAAD28', 'C/VBMVEUAAACup',
    'C/VBMVEUAAACQN', 'C/VBMVEUAAAC0p', 'C/VBMVEUAAAC0l', 'C/VBMVEUAAABsX', 'C/VBMVEUAAABpe', 'C/VBMVEUAAAB2V', 'C/VBMVEUAAAB/e', 'C+lBMVEUAAADy1',
    'C+lBMVEUAAADt5', 'C+lBMVEUAAADj4', 'C+lBMVEUAAADf0', 'C+lBMVEUAAADcr', 'C+lBMVEUAAADal', 'C+lBMVEUAAADLv', 'C+lBMVEUAAADJx', 'C+lBMVEUAAAD9+',
    'C+lBMVEUAAACnl', 'C+lBMVEUAAACWM', 'C+lBMVEUAAACMh', 'C+lBMVEUAAAC+Y'];

  // ---------- small helpers ----------
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const num = x => (+x) || 0;
  const fmt = n => String(Math.round(num(n))).replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1,');
  const uniq = a => Array.from(new Set(a));
  const sortWord = w => w.toUpperCase().split('').sort().join('');
  const SIDES = ['t', 'r', 'b', 'l'];
  const OPP = { l: 'r', r: 'l', t: 'b', b: 't' };
  const cw = s => SIDES[(SIDES.indexOf(s) + 1) % 4];   // one click turns a tile 90 degrees clockwise

  // ---------- chest decoder logic ----------
  // 3 different digits 1-9. After a guess every slot is R (digit not in the code), O (in the code, wrong place) or G (right place).
  // The chest gives 3 guesses in all, so the advice depends on how many are left: with 1 left it must be a possible code,
  // with 2 left it takes the guess that tells the most codes apart (every answer can then be settled by the last guess),
  // and with more left small sets are searched through to the end.
  const TOTAL = 3;
  const CODES = [];
  for (let i = 1; i <= 9; i++) for (let j = 1; j <= 9; j++) for (let k = 1; k <= 9; k++) if (i !== j && j !== k && i !== k) CODES.push([i, j, k]);
  const NC = CODES.length;
  const FBC = { red: 0, orange: 1, green: 2 };
  let FBT = null;   // FBT[guess * NC + secret] = the answer as one number 0..26 (3 slots, base 3); built once
  const table = () => {
    if (FBT) return FBT;
    FBT = new Uint8Array(NC * NC);
    for (let g = 0; g < NC; g++) for (let t = 0; t < NC; t++) {
      let v = 0;
      for (let i = 0; i < 3; i++) v = v * 3 + (CODES[g][i] === CODES[t][i] ? 2 : CODES[t].indexOf(CODES[g][i]) >= 0 ? 1 : 0);
      FBT[g * NC + t] = v;
    }
    return FBT;
  };
  const allCodes = () => CODES.map((c, i) => i);   // a possible code is its index in CODES
  function filterCodes(list, guess, fb) {
    const g = CODES.findIndex(c => c[0] === guess[0] && c[1] === guess[1] && c[2] === guess[2]);
    if (g < 0) return [];
    const want = fb.reduce((v, f) => v * 3 + FBC[f], 0), T = table();
    return list.filter(t => T[g * NC + t] === want);
  }
  function splitBy(S, g) {   // how one guess splits the possible codes: n answers, sq = sum of squared group sizes, cand = the guess itself is possible
    const T = table(), cnt = new Uint16Array(27);
    let cand = 0;
    for (let i = 0; i < S.length; i++) { cnt[T[g * NC + S[i]]]++; if (S[i] === g) cand = 1; }
    let n = 0, sq = 0;
    for (let b = 0; b < 27; b++) if (cnt[b]) { n++; sq += cnt[b] * cnt[b]; }
    return { g, n, sq, cand };
  }
  // better = more different answers, then smaller groups, then a guess that can win right now
  const better = (a, b) => !b || (a.n !== b.n ? a.n > b.n : a.sq !== b.sq ? a.sq < b.sq : a.cand > b.cand);
  const ranked = S => { const out = []; for (let g = 0; g < NC; g++) out.push(splitBy(S, g)); return out; };
  const memo = new Map();
  function solveSmall(S, left) {   // small set, 3+ guesses left: how many codes can still be settled, and at what cost
    if (S.length === 1 || left <= 1) return { won: 1, cost: 1, g: S[0] };
    const key = left + ':' + S.join(',');
    if (memo.has(key)) return memo.get(key);
    const T = table(), pool = new Set(S);
    ranked(S).sort((a, b) => (better(a, b) ? -1 : 1)).slice(0, 24).forEach(r => pool.add(r.g));
    let best = null;
    pool.forEach(g => {
      const groups = {};
      S.forEach(t => { (groups[T[g * NC + t]] = groups[T[g * NC + t]] || []).push(t); });
      let won = 0, cost = 0;
      Object.keys(groups).forEach(k => {
        const B = groups[k];
        if (+k === 26) { won++; cost++; return; }   // green, green, green: that was the code
        const r = solveSmall(B, left - 1);
        won += r.won;
        cost += r.won + r.cost;
      });
      const cand = S.indexOf(g) >= 0 ? 1 : 0;
      if (!best || won > best.won || (won === best.won && (cost < best.cost || (cost === best.cost && cand > best.cand)))) best = { won, cost, g, cand };
    });
    memo.set(key, best);
    return best;
  }
  function pickGuess(S, left) {
    if (S.length <= 2 || left <= 1) return S[0];
    if (S.length <= 14 && left >= 3) return solveSmall(S, left).g;
    let best = null;
    ranked(S).forEach(r => { if (better(r, best)) best = r; });
    return best.g;
  }
  function suggest(poss, left) {
    if (!poss.length) return { text: 'NO MATCH - RESET', glow: false };
    if (poss.length === 1) return { text: 'MUST BE: ' + CODES[poss[0]].join(' '), glow: true };
    const g = pickGuess(poss, left), can = poss.indexOf(g) >= 0;
    let t = (can ? 'TRY: ' : 'PROBE: ') + CODES[g].join(' ');
    if (left <= 1) t += '  (' + Math.max(1, Math.round(100 / poss.length)) + '%)';   // the last guess: this is the real chance
    return { text: t, glow: false };
  }

  // ---------- hangman logic ----------
  function hangmanStart(lens) {
    const out = [];
    if (!Array.isArray(lens) || !lens.length) return out;
    const total = lens.reduce((a, b) => a + num(b), 0) + lens.length - 1;
    WORDS.forEach(w => {
      if (lens.length > 1) {
        const parts = w.split(' ');
        if (w.length === total && parts.length === lens.length && parts.every((x, i) => x.length === lens[i])) out.push(w.toUpperCase());
      } else if (w.length === lens[0] && w.indexOf(' ') < 0) out.push(w.toUpperCase());
    });
    return out;
  }
  function hangmanFilter(list, letter, positions) {
    if (!positions || !positions.length) return list.filter(w => w.indexOf(letter) < 0);
    return uniq(list.filter(w => positions.every(p => w[p] === letter) && w.split(letter).length - 1 === positions.length));
  }
  function hangmanLetters(list, tried) {
    const cnt = {};
    list.forEach(w => uniq(w.replace(/\s/g, '').split('')).forEach(l => { if (tried.indexOf(l) < 0) cnt[l] = (cnt[l] || 0) + 1; }));
    return Object.keys(cnt).map(l => [l, cnt[l]]).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(x => [x[0], Math.round((x[1] / list.length) * 10000) / 100]);
  }

  // ---------- Garland Assemble solver ----------
  // grid = { ends: [{ position: [row, col], side }, { ... }], tails: 5 x 5 of null | { imageName, rotation, connections: ['l'|'r'|'t'|'b'] } }
  // Finds one way to join the two ends and returns { clicks: [[row, col, clicks]] } (one click = 90 degrees clockwise), or null.
  function garlandEndsOk(ends, swap) {
    return ends.every(e => {
      const r = swap ? e.position[1] : e.position[0], c = swap ? e.position[0] : e.position[1];
      return (e.side === 't' && r === 0) || (e.side === 'b' && r === 4) || (e.side === 'l' && c === 0) || (e.side === 'r' && c === 4);
    });
  }
  function solveGarland(grid) {
    const T = grid.tails, N = 5;
    const swap = !garlandEndsOk(grid.ends, false) && garlandEndsOk(grid.ends, true);   // normally position = [row, col]
    const pos = e => (swap ? [e.position[1], e.position[0]] : [e.position[0], e.position[1]]);
    const kindOf = c => (c.connections.length >= 3 ? 'cross' : (c.connections.length === 2 && OPP[c.connections[0]] === c.connections[1] ? 'straight' : 'angle'));
    const turns = c => {
      const max = { cross: 1, straight: 2, angle: 4 }[kindOf(c)], out = [];
      let s = c.connections.slice();
      for (let k = 0; k < max; k++) { out.push({ k, set: s }); s = s.map(cw); }
      return out;
    };
    const start = grid.ends[0], goal = grid.ends[1], sp = pos(start), gp = pos(goal);
    const used = {}, plan = [];
    function dfs(r, c, enter) {
      const cell = T[r] && T[r][c];
      if (!cell || used[r * N + c]) return false;
      used[r * N + c] = 1;
      for (const o of turns(cell)) {
        if (o.set.indexOf(enter) < 0) continue;
        for (const out of o.set.filter(s => s !== enter)) {
          plan.push([r, c, o.k]);
          if (r === gp[0] && c === gp[1] && out === goal.side) return true;
          const nr = r + (out === 'b' ? 1 : out === 't' ? -1 : 0), nc = c + (out === 'r' ? 1 : out === 'l' ? -1 : 0);
          if (nr >= 0 && nr < N && nc >= 0 && nc < N && dfs(nr, nc, OPP[out])) return true;
          plan.pop();
        }
      }
      used[r * N + c] = 0;
      return false;
    }
    if (!dfs(sp[0], sp[1], start.side)) return null;
    return { clicks: plan.filter(p => p[2] > 0) };
  }
  function checkGarland(g) {
    if (!g || typeof g !== 'object' || !Array.isArray(g.ends) || g.ends.length !== 2 || !Array.isArray(g.tails) || g.tails.length !== 5) throw new Error('unexpected puzzle data');
    g.ends.forEach(e => { if (!Array.isArray(e.position) || e.position.length !== 2 || SIDES.indexOf(e.side) < 0) throw new Error('unexpected puzzle ends'); });
    g.tails.forEach(row => {
      if (!Array.isArray(row) || row.length !== 5) throw new Error('unexpected puzzle rows');
      row.forEach(c => { if (c !== null && (typeof c !== 'object' || !Array.isArray(c.connections) || c.connections.some(s => SIDES.indexOf(s) < 0))) throw new Error('unexpected puzzle tile'); });
    });
  }

  // ---------- map objects ----------
  function itemInfo(link) {
    link = String(link || '');
    let type = 'items', name = 'Mystery Gift', index;
    if (link.indexOf('/keys/') >= 0) {
      type = 'chest_keys';
      name = link.indexOf('bronze') >= 0 ? 'Bronze Key' : link.indexOf('gold') >= 0 ? 'Golden Key' : link.indexOf('silver') >= 0 ? 'Silver Key' : 'Key';
    } else if (link.indexOf('/chests/') >= 0) {
      type = 'chests';
      if (link.indexOf('1.gif') >= 0) { name = 'Gold Chest'; index = 0; }
      else if (link.indexOf('2.gif') >= 0) { name = 'Silver Chest'; index = 1; }
      else if (link.indexOf('3.gif') >= 0) { name = 'Bronze Chest'; index = 3; }
      else { name = 'Chest'; index = 4; }
    } else if (link.indexOf('/combinationChest/') >= 0) { type = 'combo_chest'; name = 'Combination Chest'; index = 2; }
    return { type, name, index };
  }
  const KEY_OF = { 'Mystery Gift': 'items', 'Gold Chest': 'gold_chest', 'Silver Chest': 'silver_chest', 'Bronze Chest': 'bronze_chest', 'Combination Chest': 'combo_chest', 'Golden Key': 'chest_keys', 'Silver Key': 'chest_keys', 'Bronze Key': 'chest_keys' };

  // ---------- page styles (static) ----------
  const CSS = `
.ct-user-wrap .user-map:before{display:none}
.sdct-box,.sdct-game,.sdct-modal,#sdct-chest,.sdct-dpad{box-sizing:border-box;font-family:inherit;font-size:12px;line-height:1.4;font-weight:400;color:#ccc;text-align:left}
.sdct-box *,.sdct-game *,.sdct-modal *,#sdct-chest *,.sdct-dpad *{box-sizing:border-box;font-family:inherit}
.sdct-box button,.sdct-game button,.sdct-modal button,#sdct-chest button{font-family:inherit;font-size:12px;font-weight:400;cursor:pointer}
.sdct-head,.sdct-gh,.sdct-mh,#sdct-chest .hd{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px;padding:4px 12px;background:linear-gradient(to bottom,#454545,#363636);border-top:1px solid #555;border-bottom:1px solid #1c1c1c}
.sdct-gh{color:#fff;font-size:13px;font-weight:700}
.sdct-head b,.sdct-gh b,.sdct-mh b,#sdct-chest .hd b{color:#fff;font-size:13px;font-weight:700}
.sdct-box{width:100%;margin:10px 0 0}
.sdct-bar{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%}
.sdct-btns{display:flex;align-items:center;gap:4px}
.sdct-btn,#sdct-chest .hb span{display:flex;align-items:center;justify-content:center;flex:0 0 auto;width:32px;height:28px;margin:0;padding:0;color:#999;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f);border:1px solid #1a1a1a;border-radius:4px}
.sdct-btn svg,#sdct-chest .hb svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.sdct-btn.on{color:#fff;background:linear-gradient(to bottom,#555,#444);box-shadow:inset 0 -2px 0 #85b200}
.sdct-near{display:flex;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
.sdct-col{flex:1;min-width:0;padding:8px 12px}
.sdct-col+.sdct-col{border-left:1px solid #3a3a3a}
.sdct-col .t{font-size:11px;color:#999}
.sdct-col .c{min-height:18px;max-height:84px;overflow-y:auto;padding-top:2px}
.sdct-col .c p{margin:0;padding:1px 0;color:#e0584a;animation:sdct-blink 1.5s infinite ease-in-out}
@keyframes sdct-blink{50%{color:#d9a441}}
.sdct-game{width:100%;margin:10px 0 0}
.sdct-gc{max-height:150px;overflow-y:auto;padding:8px 12px 10px;background:#2c2c2c;border-bottom:1px solid #1c1c1c}
.sdct-gc .h{margin:8px 0 2px;color:#fff;font-weight:700}
.sdct-gc .sol{font-weight:700;color:#85b200}
.sdct-gc .err{font-weight:700;color:#e0584a}
.sdct-gc .dim{color:#888}
.sdct-gc .ans{height:30px;padding:0 10px;margin:3px 3px 0 0;color:#fff;background:linear-gradient(to bottom,#555,#444);border:1px solid #1a1a1a;border-radius:4px;box-shadow:inset 0 -2px 0 #85b200}
[data-sdgl="1"],[data-sdgl="2"],[data-sdgl="3"]{background-color:yellow!important}

.sdct-modal{position:fixed;z-index:2147483000;left:0;top:0;width:100%;height:100%;background:rgba(0,0,0,.6)}
.sdct-card{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(420px,94%);max-height:86%;display:flex;flex-direction:column;background:#2c2c2c;border:1px solid #1c1c1c;box-shadow:0 6px 18px rgba(0,0,0,.6);overflow:hidden}
.sdct-mb{padding:4px 12px 14px;overflow:auto;overscroll-behavior:contain;background:#2c2c2c}
.sdct-modal .sdct-sec{display:block!important;height:auto!important;margin:16px 0 4px!important;padding:0 0 5px!important;line-height:1.3!important;font-size:12px!important;font-weight:700!important;text-transform:none!important;color:#fff!important;border-bottom:1px solid #3a3a3a}
.sdct-modal .sdct-sec.first{margin-top:6px!important}
.sdct-row{display:flex;align-items:center;gap:10px;min-height:36px;border-bottom:1px solid #333}
.sdct-row label{flex:1;min-width:0;margin:0;color:#ccc;line-height:1.3}
.sdct-row input[type=checkbox]{flex:none;width:18px;height:18px;margin:0;accent-color:#85b200}
.sdct-row input[type=color]{flex:none;width:34px;height:24px;margin:0;padding:0;background:none;border:1px solid #1a1a1a;border-radius:4px}
.sdct-row input[type=range]{flex:1.3;min-width:0;margin:0;accent-color:#85b200}
.sdct-row .v{flex:none;width:40px;text-align:right;color:#85b200}
.sdct-mb button,.sdct-mh button{height:32px;margin:12px 8px 0 0;padding:0 14px;color:#ccc;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f);border:1px solid #1a1a1a;border-radius:4px}
.sdct-mh button{height:28px;margin:0;padding:0 12px}
.sdct-mb button:active,.sdct-mh button:active{background:#444}
.sdct-mb .sdct-primary{color:#fff;background:linear-gradient(to bottom,#555,#444);box-shadow:inset 0 -2px 0 #85b200}
.sdct-mb .sdct-blue{box-shadow:inset 0 -2px 0 #5b7fa8}
.sdct-bonus{padding:8px 0 2px;color:#85b200}
.sdct-msg{margin-top:8px;color:#85b200}
.sdct-err{font-weight:700;color:#e0584a}
.sdct-mb .sdct-red{box-shadow:inset 0 -2px 0 #e0584a}
.sdct-fl{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #333}
.sdct-fl img{flex:none;width:38px;height:38px;object-fit:contain;background:#242424;border:1px solid #1a1a1a;border-radius:4px}
.sdct-fl .m{flex:1;min-width:0}
.sdct-fl .n{color:#fff;line-height:1.3;overflow-wrap:anywhere}
.sdct-fl .s{margin-top:1px;font-size:11px;color:#999}
.sdct-fl .t{flex:none;max-width:42%;text-align:right;font-weight:700;color:#85b200;white-space:nowrap}
.sdct-fl .t.no{font-weight:400;color:#777}
.sdct-stats{display:flex;margin-top:12px;background:#242424;border:1px solid #1c1c1c}
.sdct-stats div{flex:1;min-width:0;padding:8px 10px}
.sdct-stats div+div{border-left:1px solid #3a3a3a}
.sdct-stats span{display:block;font-size:11px;color:#999}
.sdct-stats b{display:block;margin-top:1px;font-size:13px;color:#fff;overflow-wrap:anywhere}
.sdct-stats .g b{color:#85b200}

#sdct-chest{position:fixed;top:50px;right:12px;width:230px;z-index:0;padding:0 0 12px;background:#2c2c2c;border:1px solid #1c1c1c;box-shadow:0 6px 18px rgba(0,0,0,.6);user-select:none;-webkit-user-select:none}
#sdct-chest>*:not(.hd){margin-left:12px;margin-right:12px}
#sdct-chest .hd{margin-bottom:10px;cursor:grab;touch-action:none}
#sdct-chest .hb{display:flex;gap:4px}
#sdct-chest .hb span{width:30px;height:26px;cursor:pointer}
#sdct-chest .hb svg{width:14px;height:14px}
#sdct-chest .sug{padding:9px 6px;text-align:center;font-size:15px;font-weight:700;color:#85b200;background:#161616;border:1px solid #1a1a1a;border-radius:4px;cursor:pointer}
#sdct-chest .sug.glow{animation:sdct-glow 2s infinite}
@keyframes sdct-glow{0%,100%{box-shadow:0 0 3px rgba(133,178,0,.25)}50%{box-shadow:0 0 11px rgba(133,178,0,.85)}}
#sdct-chest .info{margin-top:4px;margin-bottom:10px;text-align:center;font-size:11px;color:#999}
#sdct-chest .lock{position:relative;display:flex;justify-content:center;gap:6px;margin-bottom:10px;cursor:text}
#sdct-chest .inp{position:absolute;top:0;left:0;width:100%;height:100%;opacity:0}
#sdct-chest .dg{width:38px;height:42px;display:flex;align-items:center;justify-content:center;font-size:21px;color:#fff;background:#161616;border:1px solid #1a1a1a;border-radius:4px}
#sdct-chest .fbs{display:flex;gap:6px;margin-bottom:10px}
#sdct-chest .fb{flex:1;height:34px;border:1px solid #1a1a1a;border-radius:4px;font-weight:700;font-size:14px}
#sdct-chest .act{display:flex;gap:6px}
#sdct-chest .act button{height:34px;color:#ccc;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f);border:1px solid #1a1a1a;border-radius:4px}
#sdct-chest .rst{width:34%}
#sdct-chest .chk{width:66%;color:#fff!important;font-weight:700;background:linear-gradient(to bottom,#555,#444)!important;box-shadow:inset 0 -2px 0 #5b7fa8}
#sdct-chest .log{max-height:130px;overflow-y:auto;margin-top:10px;padding-top:2px;border-top:1px solid #3a3a3a}
#sdct-chest .lr{display:flex;justify-content:space-between;align-items:center;margin-top:6px}
#sdct-chest .lr b{font-size:12px;font-weight:400}
#sdct-chest .lr div{display:flex;gap:4px}
#sdct-chest .lr i{width:28px;height:24px;line-height:24px;text-align:center;border-radius:3px;font-style:normal;font-weight:700;font-size:13px}
#sdct-chest.min{width:180px}
#sdct-chest.min .log{display:none}

.sdct-dpad{position:fixed;left:50%;margin-left:-55px;top:min(calc(var(--sdct-py,52) * 1% - 110px),calc(100% - 190px));z-index:0;display:none;width:110px;height:110px;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;opacity:var(--sdct-op,.75)}
.sdct-dpad .pad{position:relative;width:110px;height:110px;touch-action:none}
.sdct-dpad .k,.sdct-dpad .g{position:absolute;display:flex;align-items:center;justify-content:center;pointer-events:none;background:linear-gradient(to bottom,#3d3d3d,#2f2f2f);border:1px solid #1a1a1a;border-radius:4px;transition:transform .12s ease,background .12s,box-shadow .12s}
.sdct-dpad .k{width:32px;height:32px}
.sdct-dpad .g{width:26px;height:26px}
.sdct-dpad .k.u{left:39px;top:4px}.sdct-dpad .k.l{left:4px;top:39px}.sdct-dpad .k.r{left:74px;top:39px}.sdct-dpad .k.d{left:39px;top:74px}
.sdct-dpad .g.nw{left:7px;top:7px}.sdct-dpad .g.ne{left:77px;top:7px}.sdct-dpad .g.sw{left:7px;top:77px}.sdct-dpad .g.se{left:77px;top:77px}
.sdct-dpad .k.c{left:39px;top:39px;background:none;border-color:transparent}
.sdct-dpad .k.c b{width:8px;height:8px;border-radius:50%;background:#444}
.sdct-dpad i{width:12px;height:12px;background:#aaa;clip-path:polygon(50% 8%,96% 92%,4% 92%);transition:background .12s}
.sdct-dpad .g i{width:10px;height:10px}
.sdct-dpad .l i{transform:rotate(-90deg)}.sdct-dpad .r i{transform:rotate(90deg)}.sdct-dpad .d i{transform:rotate(180deg)}
.sdct-dpad .nw i{transform:rotate(-45deg)}.sdct-dpad .ne i{transform:rotate(45deg)}.sdct-dpad .sw i{transform:rotate(-135deg)}.sdct-dpad .se i{transform:rotate(135deg)}
.sdct-dpad .act{transform:scale(.92);background:linear-gradient(to bottom,#555,#444);box-shadow:inset 0 -2px 0 #85b200}
.sdct-dpad .act i{background:#85b200}
.sdct-dpad .ind{position:absolute;left:0;top:0;width:32px;height:32px;border-radius:4px;box-shadow:0 0 10px 1px rgba(133,178,0,.55);opacity:0;pointer-events:none;transform:translate(39px,39px);transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .15s}
.sdct-dpad .ind.on{opacity:1}

.sdct-ex #ct-wrap{display:flex!important;flex-direction:column!important}
.sdct-ex.sdct-fog .sdct-fogp{z-index:99;position:absolute;background:url(/images/v2/christmas_town/snow.jpg) 0 0 repeat;pointer-events:none;border:1px solid rgba(167,190,201,.3)}
@media screen and (min-width:785px){
.d .sdct-ex #ct-wrap .user-map-container,.d .sdct-ex #ct-wrap .map-overview{width:784px!important;height:600px!important}
.d .sdct-ex #ct-wrap .map-overview #world{top:135px!important;left:225px!important}
.sdct-ex.sdct-fog .sdct-fogp.left,.sdct-ex.sdct-fog .sdct-fogp.leftborderfix{width:165px;height:600px}
.sdct-ex.sdct-fog .sdct-fogp.right,.sdct-ex.sdct-fog .sdct-fogp.rightborderfix{left:619px;width:165px;height:600px}
.sdct-ex.sdct-fog .sdct-fogp.top{width:784px;height:75px}
.sdct-ex.sdct-fog .sdct-fogp.bottom{top:525px;width:784px;height:75px}}
@media screen and (max-width:784px){
.d .sdct-ex #ct-wrap .user-map-container{width:100%!important}
.d .sdct-ex #ct-wrap .map-overview{width:384px!important;height:385px!important;top:-27px}
.d .sdct-ex #ct-wrap .map-overview #world{top:122px;left:122px;zoom:67%}
.sdct-ex.sdct-fog .sdct-fogp.left{width:21px;top:-27px;left:-1px;height:384px}
.sdct-ex.sdct-fog .sdct-fogp.right{width:21px;top:-6.5px;left:364px;height:344px}
.sdct-ex.sdct-fog .sdct-fogp.top{width:385px;height:21px;top:-27px}
.sdct-ex.sdct-fog .sdct-fogp.bottom{top:337px;width:385px;height:21px}}
`;

  // ---------- the feature ----------
  function start(ctx) {
    if (window.hardyScriptLoaded) throw new Error('The standalone Christmas Town Helper + script is still running. Turn it off first.');
    const orig = window.fetch;
    if (typeof orig !== 'function') throw new Error('fetch is not available on this page');

    // ----- saved data -----
    const loadPrefs = () => {
      const p = SD.read(PK, {}) || {}, chk = {}, col = {};
      OPTS.forEach(o => {
        const v = p.chk && p.chk[o.id];
        chk[o.id] = v === 'yes' || v === 'no' ? v : o.def;
        if (o.color) { const c = p.col && p.col[o.id]; col[o.id] = /^#[0-9a-f]{6}$/i.test(c) ? c : o.color; }   // goes into CSS: only a plain hex colour passes
      });
      const u = p.ui || {};
      return { chk, col, ui: { ex: u.ex === true, fog: u.fog === true, joy: u.joy === true, chest: false, op: Math.min(1, Math.max(0.2, +u.op || 0.75)), py: Math.min(90, Math.max(15, +u.py || 52)) } };
    };
    const prefs = loadPrefs();
    const savePrefs = () => SD.write(PK, { chk: prefs.chk, col: prefs.col, ui: { ex: prefs.ui.ex, fog: prefs.ui.fog, joy: prefs.ui.joy, op: prefs.ui.op, py: prefs.ui.py } });
    const found = { items: {} };
    const raw = (SD.read(FK, { items: {} }) || {}).items || {};
    Object.keys(raw).forEach(k => { if (/^\d+$/.test(k) && num(raw[k]) > 0) found.items[k] = num(raw[k]); });
    const addFound = id => {
      id = String(id);
      if (!/^\d+$/.test(id)) return;
      found.items[id] = num(found.items[id]) + 1;
      SD.write(FK, found);
    };
    const yes = id => prefs.chk[id] === 'yes';

    // ----- state -----
    let suspended = false;                       // a mini game is open: the map tools hide until it is over
    let hadNearby = false, bonusSpawn = 0, bonusSpeed = 0, lastChirp = 0, lastTitle = '', audio = null;
    let gstate = 'Inactive', gbox = null, gcont = null, hang = { list: [], tried: [] }, typoKey = '', glMap = {};
    let modalEl = null, dragCleanup = null;
    const btns = {};

    // ----- dynamic css (highlights, decoys to hide) -----
    function buildCss() {
      let s = '';
      const keys = ['items', 'gold_chest', 'combo_chest', 'silver_chest', 'bronze_chest', 'chest_keys'].filter(yes);
      keys.forEach(k => { s += '.items-layer .ct-item[data-sdct="' + k + '"]{border:5px solid ' + prefs.col[k] + '}'; });
      if (keys.length) {
        s += keys.map(k => '.items-layer .ct-item[data-sdct="' + k + '"]').join(',') + '{position:absolute;border-radius:50%;animation:2s ease-in-out infinite sdct-pulse}' +
          '@keyframes sdct-pulse{0%,100%{transform:scale(1);opacity:.5}50%{transform:scale(2);opacity:.8}}';
      }
      const npc = [];
      if (yes('highlight_santa')) npc.push('santa');
      if (yes('highlight_npc')) npc.push('other');
      if (npc.length) {
        s += npc.map(n => '.ct-user[data-sdnpc="' + n + '"]').join(',') + '{z-index:10}';
        s += npc.map(n => '.ct-user[data-sdnpc="' + n + '"]::before').join(',') + '{content:"";position:absolute;top:15px;left:15px;width:30px;height:30px;border-radius:50%;transform:translate(-50%,-50%);animation:1.5s ease-in-out infinite sdct-santa;pointer-events:none}' +
          '@keyframes sdct-santa{0%,100%{transform:translate(-50%,-50%) scale(1);opacity:.8}50%{transform:translate(-50%,-50%) scale(2);opacity:.4}}';
        if (yes('highlight_santa')) s += '.ct-user[data-sdnpc="santa"]::before{border:5px solid ' + prefs.col.highlight_santa + '}';
        if (yes('highlight_npc')) s += '.ct-user[data-sdnpc="other"]::before{border:5px solid ' + prefs.col.highlight_npc + '}';
      }
      if (yes('wreath')) s += "img[alt='christmas wreath']{display:none}";
      if (yes('snowball_shooter')) s += "div[class^='moving-block'] img[alt^='santa']{display:none}";
      if (yes('santa_clawz')) s += CLAW_TAIL.map(t => "[class^='cell'] img[src^='data:image/png;base64," + CLAW_HEAD + t + "']").join(',') + '{display:none}';
      return s;
    }
    ctx.css(CSS);
    const dyn = ctx.css(buildCss());

    // ----- map highlights -----
    function highlightItems() {
      document.querySelectorAll('.items-layer .ct-item').forEach(it => {
        const img = it.querySelector('img');
        if (!img) return;
        const key = KEY_OF[itemInfo(img.src).name];
        if (key) it.setAttribute('data-sdct', key); else it.removeAttribute('data-sdct');
      });
    }
    function highlightNPC() {
      document.querySelectorAll('.ct-user.npc').forEach(n => {
        const svg = n.querySelector('svg'), fill = svg && (svg.getAttribute('fill') || '').toUpperCase();
        if (svg) n.setAttribute('data-sdnpc', fill === '#FA5B27' ? 'santa' : 'other');
      });
    }

    // ----- nearby box -----
    // own icons (no emoji): 24x24 outlines, drawn in the button colour
    const SV = d => '<svg viewBox="0 0 24 24">' + d + '</svg>';
    const IC = {
      joy: SV('<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>'),
      chest: SV('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1" fill="currentColor"/>'),
      ex: SV('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
      fog: SV('<path d="M6.5 18a4 4 0 0 1-.4-7.98A5.5 5.5 0 0 1 16.7 8.4 4.8 4.8 0 0 1 17.5 18z"/>'),
      table: SV('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'),
      prefs: SV('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
      min: SV('<path d="M7 9l5-5 5 5M7 15l5 5 5-5"/>'),
      cl: SV('<path d="M6 6l12 12M18 6L6 18"/>')
    };
    const box = el('div', 'sdct-box');
    box.innerHTML = '<div class="sdct-head"><div class="sdct-bar"><b>CT Helper</b><div class="sdct-btns"></div></div></div>' +
      '<div class="sdct-near"><div class="sdct-col"><div class="t">Items</div><div class="c" data-n="i"></div></div><div class="sdct-col"><div class="t">Chests</div><div class="c" data-n="c"></div></div></div>';
    const barBtns = box.querySelector('.sdct-btns');
    [['joy', 'D-pad'], ['chest', 'Chest Decoder'], ['ex', 'Bigger map'], ['fog', 'Fog or box'], ['table', 'Items found'], ['prefs', 'CT Helper options']].forEach(b => {
      const x = el('button', 'sdct-btn');
      x.innerHTML = IC[b[0]];
      x.type = 'button';
      x.title = b[1];
      x.setAttribute('aria-label', b[1]);
      btns[b[0]] = x;
      barBtns.appendChild(x);
    });
    const nearI = box.querySelector('[data-n="i"]'), nearC = box.querySelector('[data-n="c"]');
    const fillNear = (host, list) => {
      host.textContent = '';
      list.forEach(e => host.appendChild(el('p', '', e[0] + ' at ' + e[1] + ', ' + e[2])));
    };

    // ----- D-pad (sends the arrow keys the game already listens to) -----
    // It lives inside Speed Dial's own root (#sdial): the touch guard in the loader hides every touch* event that starts there from Torn
    // (so its sidebar no longer follows your finger). That is also why the pad uses Pointer Events: touch* events would never reach it.
    // 8 directions: the four arrows plus four small diagonal buttons (Torn walks diagonally when two arrow keys are down).
    // Hold to walk, slide to turn. Fixed spot on the screen (not on the page): it does not move when you scroll.
    const host = () => document.getElementById('sdial') || document.body;
    const dpad = el('div', 'sdct-dpad');
    dpad.innerHTML = '<div class="pad"><div class="ind"></div><div class="k u"><i></i></div><div class="k l"><i></i></div><div class="k c"><b></b></div><div class="k r"><i></i></div><div class="k d"><i></i></div>' +
      '<div class="g nw"><i></i></div><div class="g ne"><i></i></div><div class="g sw"><i></i></div><div class="g se"><i></i></div></div>';
    (function dpadInit() {
      const pad = dpad.querySelector('.pad'), ind = dpad.querySelector('.ind');
      const CODE = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
      const ORDER = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];   // every 45 degrees, clockwise from the right (the screen's y axis points down)
      const KEYS = { N: ['ArrowUp'], NE: ['ArrowUp', 'ArrowRight'], E: ['ArrowRight'], SE: ['ArrowDown', 'ArrowRight'], S: ['ArrowDown'], SW: ['ArrowDown', 'ArrowLeft'], W: ['ArrowLeft'], NW: ['ArrowUp', 'ArrowLeft'] };
      const CELL = { N: '.u', E: '.r', S: '.d', W: '.l', NE: '.ne', NW: '.nw', SE: '.se', SW: '.sw' };
      const POS = { N: [39, 4, 1], W: [4, 39, 1], E: [74, 39, 1], S: [39, 74, 1], NW: [4, 4, 0.8], NE: [74, 4, 0.8], SW: [4, 74, 0.8], SE: [74, 74, 0.8] };
      let cur = null, pid = null;
      const fire = (k, type) => document.dispatchEvent(new KeyboardEvent(type, { key: k, code: k, keyCode: CODE[k], which: CODE[k], bubbles: true }));
      const set = d => {
        if (d === cur) return;
        const was = cur ? KEYS[cur] : [], now = d ? KEYS[d] : [];
        was.forEach(k => { if (now.indexOf(k) < 0) fire(k, 'keyup'); });       // let go of what is no longer held ...
        now.forEach(k => { if (was.indexOf(k) < 0) fire(k, 'keydown'); });     // ... then press what is new (N to NE only adds the right arrow)
        if (cur) pad.querySelector(CELL[cur]).classList.remove('act');
        cur = d;
        if (!cur) { ind.classList.remove('on'); return; }
        pad.querySelector(CELL[cur]).classList.add('act');
        const P = POS[cur];
        ind.style.transform = 'translate(' + P[0] + 'px,' + P[1] + 'px) scale(' + P[2] + ')';   // the glow glides from one button to the next
        ind.classList.add('on');
        try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) { /* no vibration here */ }
      };
      const dirAt = (x, y) => {   // the 45-degree sector the finger is in, seen from the middle of the pad
        const r = pad.getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
        if (dx * dx + dy * dy < 100) return null;
        const a = Math.atan2(dy, dx) * 180 / Math.PI;
        if (cur) {   // stay in the sector until the finger is clearly inside the next one, so it does not flicker on the edges
          const off = Math.abs((((a - ORDER.indexOf(cur) * 45) % 360) + 540) % 360 - 180);
          if (off < 30) return cur;
        }
        return ORDER[(Math.round(a / 45) + 8) % 8];
      };
      pad.addEventListener('pointerdown', e => {
        if (pid !== null) return;
        pid = e.pointerId;
        try { pad.setPointerCapture(pid); } catch (err) { /* capture not needed to work */ }
        e.preventDefault();
        set(dirAt(e.clientX, e.clientY));
      });
      pad.addEventListener('pointermove', e => {
        if (e.pointerId !== pid) return;
        e.preventDefault();
        set(dirAt(e.clientX, e.clientY));
      });
      const lift = e => { if (e.pointerId !== pid) return; pid = null; set(null); };
      pad.addEventListener('pointerup', lift);
      pad.addEventListener('pointercancel', lift);
      pad.addEventListener('lostpointercapture', lift);
      pad.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
      dragCleanup = () => { pid = null; set(null); };   // stop() lets go of the keys even in the middle of a hold
    })();

    function mapBox() { return document.querySelector('.user-map-container') || document.querySelector('.map-overview'); }
    function dock() {   // the pad only shows while a map is on the page (not for a chest or a mini game); where it sits is plain CSS, so scrolling never moves it
      if (dpad.style.display === 'none' || !dpad.isConnected) return;
      const m = mapBox();
      dpad.style.visibility = m && m.offsetHeight >= 80 ? '' : 'hidden';
    }
    const applyOp = () => { dpad.style.setProperty('--sdct-op', String(prefs.ui.op)); dpad.style.setProperty('--sdct-py', String(prefs.ui.py)); };
    function statusBox() {
      const st = document.querySelector('.status-title');
      return st ? (st.closest('[class*="status-area"]') || (st.parentElement && st.parentElement.parentElement)) : null;
    }
    function attemptsLeft() {   // "N attempt(s) remaining" under the chest, when the page shows it
      const sc = statusBox(), m = sc && /(\d+)\s*attempts?\s*remaining/i.exec(sc.textContent);
      return m ? +m[1] : null;
    }

    // ----- chest decoder -----
    const chest = el('div');
    chest.id = 'sdct-chest';
    chest.innerHTML = '<div class="hd"><b>Chest Helper</b><div class="hb"><span class="mn" title="Smaller">' + IC.min + '</span><span class="cl" title="Close">' + IC.cl + '</span></div></div>' +
      '<div class="sug">TRY: 1 2 3</div><div class="info"></div><div class="lock"><input class="inp" type="text" inputmode="numeric" maxlength="3" aria-label="Your guess"><div class="dg">-</div><div class="dg">-</div><div class="dg">-</div></div>' +
      '<div class="fbs"><button type="button" class="fb">R</button><button type="button" class="fb">R</button><button type="button" class="fb">R</button></div>' +
      '<div class="act"><button type="button" class="rst">RESET</button><button type="button" class="chk">CHECK</button></div><div class="log"></div>';
    (function chestDecoder() {
      const q = s => chest.querySelector(s), sug = q('.sug'), inp = q('.inp'), dgs = chest.querySelectorAll('.dg'), fbs = chest.querySelectorAll('.fb'), log = q('.log'), info = q('.info');
      const FB = { red: ['orange', '#e0584a', 'R', '#fff'], orange: ['green', '#d9a441', 'O', '#111'], green: ['red', '#85b200', 'G', '#111'] };
      let poss = allCodes();
      const paintFb = (b, v) => { b.dataset.v = v; b.style.background = FB[v][1]; b.style.color = FB[v][3]; b.textContent = FB[v][2]; };
      const visual = () => {
        const m = /\d \d \d/.exec(sug.textContent), sg = m ? m[0].split(' ') : [];
        dgs.forEach((d, i) => {
          const t = inp.value[i];
          d.textContent = t || sg[i] || '-';
          d.style.opacity = t || !sg[i] ? '1' : '.3';
        });
      };
      const reset = () => {
        poss = allCodes();
        memo.clear();
        fbs.forEach(b => paintFb(b, 'red'));
        dgs.forEach(d => { d.style.background = ''; });
        sug.textContent = 'TRY: 1 2 3';
        sug.classList.remove('glow');
        info.textContent = 'Fill in what the chest showed';
        inp.value = '';
        log.textContent = '';
        visual();
      };
      fbs.forEach((b, i) => b.addEventListener('click', () => {
        const nx = FB[b.dataset.v][0];
        paintFb(b, nx);
        dgs[i].style.background = FB[nx][1] + '99';
      }));
      inp.addEventListener('input', () => { inp.value = inp.value.replace(/[^1-9]/g, ''); visual(); });
      q('.lock').addEventListener('click', () => inp.focus());
      sug.addEventListener('click', () => {
        const m = /\d \d \d/.exec(sug.textContent);
        if (m) { inp.value = m[0].replace(/ /g, ''); visual(); setTimeout(() => inp.focus(), 10); }
      });
      q('.rst').addEventListener('click', reset);
      q('.mn').addEventListener('click', () => chest.classList.toggle('min'));
      q('.cl').addEventListener('click', () => { prefs.ui.chest = false; apply(); });
      q('.chk').addEventListener('click', () => {
        const val = inp.value;
        if (val.length !== 3) return;
        const guess = val.split('').map(Number), fb = Array.prototype.map.call(fbs, b => b.dataset.v);
        const turn = log.children.length + 1;
        const row = el('div', 'lr'), t = el('b', '', 'Turn ' + turn), d = el('div');
        t.style.color = turn >= 2 ? '#e0584a' : '#999';
        guess.forEach((g, i) => { const c = el('i', '', String(g)); c.style.background = FB[fb[i]][1]; c.style.color = FB[fb[i]][3]; d.appendChild(c); });
        row.appendChild(t);
        row.appendChild(d);
        log.insertBefore(row, log.firstChild);
        poss = filterCodes(poss, guess, fb);
        const pg = attemptsLeft(), left = pg !== null ? pg : Math.max(1, TOTAL - turn);   // what the page says, else 3 guesses in all
        const s = suggest(poss, left);
        info.textContent = poss.length + ' possible \u00b7 ' + left + ' left';
        sug.textContent = s.text;
        sug.classList.toggle('glow', s.glow);
        inp.value = '';
        fbs.forEach(b => paintFb(b, 'red'));
        dgs.forEach(x => { x.style.background = ''; });
        visual();
      });
      reset();
      // the panel moves by its title bar (Pointer Events: the panel lives inside #sdial, where the touch guard hides touch* events)
      const hd = q('.hd');
      let pid = null, ox = 0, oy = 0, px = 0, py = 0;
      hd.addEventListener('pointerdown', e => {
        if (pid !== null || e.target.closest('.hb')) return;
        pid = e.pointerId;
        try { hd.setPointerCapture(pid); } catch (err) { /* capture not needed to work */ }
        ox = e.clientX - px;
        oy = e.clientY - py;
        e.preventDefault();
      });
      hd.addEventListener('pointermove', e => {
        if (e.pointerId !== pid) return;
        px = e.clientX - ox;
        py = e.clientY - oy;
        chest.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0)';
      });
      const drop = e => { if (e.pointerId === pid) pid = null; };
      hd.addEventListener('pointerup', drop);
      hd.addEventListener('pointercancel', drop);
    })();

    // ----- view switches (d-pad, chest decoder, bigger map, fog) -----
    function apply() {
      const e = k => !suspended && prefs.ui[k];
      const wrap = document.querySelector('.content-wrapper');
      if (wrap) { wrap.classList.toggle('sdct-ex', e('ex')); wrap.classList.toggle('sdct-fog', e('fog')); }
      dpad.style.display = e('joy') ? 'block' : 'none';
      applyOp();
      dock();
      chest.style.display = e('chest') ? 'block' : 'none';
      ['joy', 'chest', 'ex', 'fog'].forEach(k => btns[k].classList.toggle('on', prefs.ui[k]));
    }
    ['joy', 'chest', 'ex', 'fog'].forEach(k => btns[k].addEventListener('click', () => {
      prefs.ui[k] = !prefs.ui[k];
      savePrefs();
      apply();
    }));
    host().appendChild(dpad);
    host().appendChild(chest);

    // ----- dialogs: options and items found -----
    function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } }
    function modal(title) {
      closeModal();
      modalEl = el('div', 'sdct-modal');
      const card = el('div', 'sdct-card'), head = el('div', 'sdct-mh'), body = el('div', 'sdct-mb'), x = el('button', '', 'Close');
      x.type = 'button';
      head.appendChild(el('b', '', title));
      head.appendChild(x);
      card.appendChild(head);
      card.appendChild(body);
      modalEl.appendChild(card);
      x.addEventListener('click', closeModal);
      modalEl.addEventListener('click', e => { if (e.target === modalEl) closeModal(); });
      ['touchstart', 'touchmove', 'touchend'].forEach(t => modalEl.addEventListener(t, e => e.stopPropagation(), { passive: true }));
      host().appendChild(modalEl);
      return body;
    }
    btns.prefs.addEventListener('click', openPrefs);
    btns.table.addEventListener('click', openTable);

    function openPrefs() {
      const body = modal('Christmas Town Helper options');
      body.appendChild(el('div', 'sdct-bonus', 'Spawn rate bonus: ' + bonusSpawn + '%  |  Speed bonus: ' + bonusSpeed + '%'));
      body.appendChild(el('div', 'sdct-sec first', 'D-pad'));
      const slider = (label, min, max, key, div, unit) => {
        const row = el('div', 'sdct-row'), lb = el('label', '', label), sl = el('input'), val = el('span', 'v', Math.round(prefs.ui[key] * div) + unit);
        sl.type = 'range';
        sl.min = String(min);
        sl.max = String(max);
        sl.step = '5';
        sl.value = String(Math.round(prefs.ui[key] * div));
        sl.addEventListener('input', () => { prefs.ui[key] = (+sl.value || min) / div; val.textContent = sl.value + unit; applyOp(); });
        sl.addEventListener('change', savePrefs);
        row.appendChild(lb);
        row.appendChild(sl);
        row.appendChild(val);
        body.appendChild(row);
      };
      slider('Transparency', 20, 100, 'op', 100, '%');
      slider('Height on screen', 15, 90, 'py', 1, '%');
      const inputs = {};
      let grp = '';
      OPTS.forEach(o => {
        if (o.grp !== grp) { grp = o.grp; body.appendChild(el('div', 'sdct-sec', grp)); }
        const row = el('div', 'sdct-row'), lb = el('label', '', o.name), cb = el('input');
        cb.type = 'checkbox';
        cb.checked = yes(o.id);
        cb.id = 'sdct-o-' + o.id;
        lb.htmlFor = cb.id;
        row.appendChild(lb);
        inputs[o.id] = { cb };
        if (o.color) {
          const c = el('input');
          c.type = 'color';
          c.value = prefs.col[o.id];
          inputs[o.id].c = c;
          row.appendChild(c);
        }
        row.appendChild(cb);
        body.appendChild(row);
      });
      const msg = el('div', 'sdct-msg'), save = el('button', 'sdct-primary', 'Save'), tb = el('button', 'sdct-blue', 'Items found');
      save.type = tb.type = 'button';
      save.addEventListener('click', () => {
        OPTS.forEach(o => {
          prefs.chk[o.id] = inputs[o.id].cb.checked ? 'yes' : 'no';
          if (inputs[o.id].c && /^#[0-9a-f]{6}$/i.test(inputs[o.id].c.value)) prefs.col[o.id] = inputs[o.id].c.value;
        });
        savePrefs();
        dyn.textContent = buildCss();
        highlightItems();
        highlightNPC();
        msg.textContent = 'Saved.';
      });
      tb.addEventListener('click', openTable);
      body.appendChild(save);
      body.appendChild(tb);
      body.appendChild(msg);
    }

    function openTable() {
      const body = modal('Christmas Town finds');
      const ids = Object.keys(found.items);
      if (!ids.length) { body.appendChild(el('p', '', "You haven't found any items yet.")); return; }
      body.appendChild(el('p', '', 'Loading item values...'));
      SD.items().then(list => draw(list, ''), e => draw(null, e && e.message ? e.message : 'unavailable'));
      function draw(list, why) {
        if (!modalEl || !body.isConnected) return;
        body.textContent = '';
        if (!list) body.appendChild(el('p', 'sdct-err', 'Item names and values are not available (' + why + '). Amounts are still shown.'));
        let total = 0, count = 0;
        const rows = ids.map(id => {
          const it = list && list[id] || {}, n = found.items[id], v = num(it.market_value);
          total += n * v;
          count += n;
          return { id, name: it.name || 'Item #' + id, n, v, t: n * v };
        }).sort((a, b) => b.t - a.t || b.n - a.n);
        rows.forEach(r => {
          const line = el('div', 'sdct-fl'), im = el('img'), mid = el('div', 'm');
          im.src = '/images/items/' + r.id + '/medium.png';
          im.alt = '';
          mid.appendChild(el('div', 'n', r.name));
          mid.appendChild(el('div', 's', r.v ? r.n + ' \u00d7 $' + fmt(r.v) : 'x' + r.n));
          line.appendChild(im);
          line.appendChild(mid);
          line.appendChild(el('div', r.v ? 't' : 't no', r.v ? '$' + fmt(r.t) : 'no value'));
          body.appendChild(line);
        });
        if (list) {
          const st = el('div', 'sdct-stats');
          [['g', 'Total value', '$' + fmt(total)], ['', 'Items', String(count)], ['', 'Average', '$' + fmt(count ? total / count : 0)]].forEach(c => {
            const cell = el('div', c[0]);
            cell.appendChild(el('span', '', c[1]));
            cell.appendChild(el('b', '', c[2]));
            st.appendChild(cell);
          });
          body.appendChild(st);
        }
        const del = el('button', 'sdct-red', 'Delete finds'), area = el('div');
        del.type = 'button';
        del.addEventListener('click', () => {
          area.textContent = '';
          area.appendChild(el('p', '', 'Delete everything you found so far?'));
          const y = el('button', 'sdct-red', 'Yes'), n = el('button', 'sdct-grey', 'No');
          y.type = n.type = 'button';
          y.addEventListener('click', () => {
            Object.keys(found.items).forEach(k => delete found.items[k]);
            SD.write(FK, found);
            SD.log(TAG, 'finds deleted');
            body.textContent = '';
            body.appendChild(el('p', 'sdct-msg', 'Data deleted.'));
          });
          n.addEventListener('click', () => { area.textContent = ''; });
          area.appendChild(y);
          area.appendChild(n);
        });
        body.appendChild(del);
        body.appendChild(area);
      }
    }

    // ----- mini game box -----
    function gameOpen(name) {
      gameClose();
      gstate = name;
      const ref = document.querySelector('.ct-wrap');
      if (!ref || !ref.parentNode) { SD.log(TAG, name + ': page layout not found, helper box not shown', 'w'); return false; }
      gbox = el('div', 'sdct-game');
      gbox.appendChild(el('div', 'sdct-gh', name + ' helper'));
      gcont = el('div', 'sdct-gc');
      gbox.appendChild(gcont);
      ref.parentNode.insertBefore(gbox, ref);
      return true;
    }
    function gameClose() {
      if (gbox) { gbox.remove(); gbox = null; gcont = null; }
      gstate = 'Inactive';
      hang = { list: [], tried: [] };
      typoKey = '';
      glMap = {};
      document.querySelectorAll('[data-sdgl]').forEach(n => { n.removeAttribute('data-sdgl'); n.removeAttribute('data-sdkey'); });
    }
    const say = (cls, text) => { if (!gcont) return; gcont.textContent = ''; gcont.appendChild(el('div', cls, text)); };

    function showWord(jumbled) {
      const key = sortWord(String(jumbled));
      const hit = WORDS.find(w => sortWord(w) === key);
      if (hit) say('sol', hit.toUpperCase());
      else { say('err', 'No solution found for "' + jumbled + '".'); SD.log(TAG, 'Word Fixer: no word for ' + jumbled, 'w'); }
    }
    function showHangman() {
      if (!gcont) return;
      gcont.textContent = '';
      gcont.appendChild(el('div', 'h', 'Possible solutions'));
      gcont.appendChild(el('div', 'sol', hang.list.join(', ') || 'none left'));
      gcont.appendChild(el('div', 'h', 'Suggested letters'));
      gcont.appendChild(el('div', 'sol', hangmanLetters(hang.list, hang.tried).map(l => l[0] + ' (' + l[1] + '%)').join(', ') || '-'));
    }
    function typoTick() {
      if (gstate !== 'Typocalypse' || !gcont) return;
      const phrases = Array.prototype.map.call(document.querySelectorAll("div[class^='game'] div[class^='board'] div[class^='gift']"), g => g.textContent.trim()).filter(Boolean).reverse();
      const k = phrases.join('\n');
      if (k === typoKey) return;   // nothing changed: leave the buttons alone so a tap is not lost
      typoKey = k;
      gcont.textContent = '';
      phrases.forEach(p => {
        const b = el('button', 'ans', p);
        b.type = 'button';
        b.dataset.p = p;
        gcont.appendChild(b);
      });
    }
    function garlandSolve(data) {
      try {
        checkGarland(data);
        const sol = solveGarland(data);
        if (!sol) { say('err', 'No solution found.'); SD.log(TAG, 'Garland Assemble: no solution found', 'w'); return; }
        glMap = {};
        sol.clicks.forEach(c => { glMap[c[0] + '_' + c[1]] = c[2]; });
        say('', 'Click the yellow tiles until they are no longer yellow. Click slowly so you do not click too much.');
        garlandPaint();
      } catch (e) {
        say('err', 'Could not solve the puzzle (' + e.message + ').');
        SD.log(TAG, 'Garland Assemble failed: ' + e.message, 'e');
      }
    }
    function garlandPaint() {
      if (gstate !== 'Garland Assemble') return;
      const rows = document.querySelectorAll('div[class^="ctMiniGameWrapper"] div[class^="fixedSizeBoard"] div[class^="tileRow"]');
      rows.forEach((row, r) => row.querySelectorAll('div[class^="tile"]').forEach((t, c) => {
        const k = r + '_' + c, n = glMap[k];
        if (n > 0) { t.setAttribute('data-sdgl', String(n)); t.setAttribute('data-sdkey', k); } else { t.removeAttribute('data-sdgl'); t.removeAttribute('data-sdkey'); }
      }));
    }
    ctx.on(document, 'click', e => {
      if (gstate === 'Typocalypse') {
        const b = e.target.closest && e.target.closest('.sdct-gc .ans');
        if (!b) return;
        const input = document.querySelector("div[class^='game'] div[class^='board'] input");
        if (!input) return;
        input.value = b.dataset.p;
        const tracker = input._valueTracker;
        if (tracker) tracker.setValue('');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (gstate === 'Garland Assemble') {
        const t = e.target.closest && e.target.closest('[data-sdkey]');
        if (t && glMap[t.getAttribute('data-sdkey')] > 0) { glMap[t.getAttribute('data-sdkey')] -= 1; garlandPaint(); }
      }
    }, true);

    // ----- answers of the page -----
    function alertNearby() {
      const now = Date.now() / 1000;
      if (yes('chirp_alert_ct') && now - lastChirp >= 60) {
        lastChirp = now;
        try {
          if (!audio) audio = new Audio('https://www.torn.com/js/chat/sounds/Chirp_1.mp3');
          const p = audio.play();
          if (p && p.catch) p.catch(e => SD.log(TAG, 'chirp blocked: ' + e.message, 'w'));
        } catch (e) { SD.log(TAG, 'chirp failed: ' + e.message, 'w'); }
      }
      if (navigator.vibrate) navigator.vibrate(20);
    }
    function prizes(list) {
      (list || []).forEach(p => { if (p && p.category === 'tornItems') addFound(p.type); });
    }
    function onMap(data) {
      if (gstate !== 'Inactive') gameClose();
      const md = data && data.mapData;
      if (!md) return;
      if (Array.isArray(md.items)) {
        if (md.items.length) {
          hadNearby = true;
          const gifts = [], chests = [];
          md.items.forEach(it => {
            if (!it || !it.image || !it.position) return;
            const info = itemInfo(it.image.url);
            if (info.type === 'chests' || info.type === 'combo_chest') chests.push([info.name, it.position.x, it.position.y, num(info.index)]);
            else gifts.push([info.name, it.position.x, it.position.y]);
          });
          chests.sort((a, b) => a[3] - b[3]);
          fillNear(nearI, gifts);
          fillNear(nearC, chests);
          highlightItems();
          alertNearby();
        } else if (hadNearby) {
          nearI.textContent = '';
          nearC.textContent = '';
          hadNearby = false;
        }
      }
      if (Array.isArray(md.inventory) && md.inventory.length) {
        bonusSpawn = 0;
        bonusSpeed = 0;
        md.inventory.forEach(i => {
          if (i.category !== 'ornaments') return;
          if (i.modifierType === 'itemSpawn') bonusSpawn += num(i.modifier);
          else if (i.modifierType === 'speed') bonusSpeed += num(i.modifier);
        });
      }
      const tr = md.trigger;
      if (tr && tr.item && typeof tr.message === 'string' && tr.message.indexOf('You find') >= 0) {
        const m = /\/images\/items\/(\d+)\/large\.png/.exec(String(tr.item.image && tr.item.image.url));
        if (m) addFound(m[1]);
      }
      if (md.cellEvent) prizes(md.cellEvent.prizes);
      highlightNPC();
    }
    function onMini(init, data) {
      let body = null;
      try { body = init && typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch (e) { SD.log(TAG, 'mini game request not readable: ' + e.message, 'w'); }
      prizes(data.prizes);
      if (body && body.action === 'start') {
        const g = body.gameType, pr = data.progress || {};
        if (g === 'gameWordFixer' && yes('word_fixer')) { if (gameOpen('Word Fixer')) showWord(pr.word); }
        else if (g === 'gameHangman' && yes('hangman')) {
          if (gameOpen('Hangman')) { hang = { list: hangmanStart(pr.words), tried: [] }; showHangman(); }
        } else if (g === 'gameTypocalypse' && yes('typoGame')) { if (gstate !== 'Typocalypse') gameOpen('Typocalypse'); }
        else if (g === 'gameGarlandAssemble' && yes('garland')) { if (gameOpen('Garland Assemble')) { say('', 'Solving...'); ctx.after(() => garlandSolve(data), 500); } }
        return;
      }
      if (gstate === 'Word Fixer') {
        if (data.finished) gameClose();
        else if (data.progress && data.progress.word) showWord(data.progress.word);
      } else if (gstate === 'Hangman') {
        if (data.mistakes === 6 || (typeof data.message === 'string' && data.message.indexOf('Congratulations') === 0)) { gameClose(); return; }
        const ch = body && body.result && String(body.result.character || '').toUpperCase();
        if (!ch) return;
        hang.tried.push(ch);
        hang.list = hangmanFilter(hang.list, ch, data.positions);
        showHangman();
      }
    }
    function handle(url, init, data) {
      if (!data || typeof data !== 'object') return;
      if (/q=(move|initMap)/.test(url)) onMap(data);
      else if (url.indexOf('q=miniGameAction') >= 0) onMini(init, data);
      else if (url.indexOf('q=openChest') >= 0 && data.status === 'success') prizes(data.prizes);
    }
    const wrapped = function (input, init) {
      const p = orig.apply(this, arguments);
      if (!ctx.alive) return p;
      let url = '';
      try { url = typeof input === 'string' ? input : String((input && input.url) || ''); } catch (e) { return p; }
      if (url.indexOf('christmas_town.php') < 0) return p;
      p.then(r => r.clone().json())
        .then(d => { if (ctx.alive) handle(url, init, d); })
        .catch(e => SD.log(TAG, 'could not read an answer: ' + (e && e.message), 'w'));
      return p;
    };
    window.fetch = wrapped;

    // ----- mounting and upkeep -----
    function mount() {
      const hide = /mapeditor|parametereditor|mymaps/.test(location.href);
      box.style.display = hide ? 'none' : '';
      if (!box.isConnected) {
        const host = document.querySelector("#christmastownroot div[class^='appCTContainer']");
        if (host) host.insertBefore(box, host.firstChild ? host.firstChild.nextSibling : null);
      }
      const map = document.querySelector('#map');
      if (map && !map.querySelector('.sdct-fogp')) {
        map.insertAdjacentHTML('afterbegin', '<div class="sdct-fogp left"></div><div class="sdct-fogp right"></div><div class="sdct-fogp top"></div><div class="sdct-fogp bottom"></div><div class="sdct-fogp rightborderfix"></div><div class="sdct-fogp leftborderfix"></div>');
      }
    }
    function titleTick() {
      const st = document.querySelector('.status-title');
      if (!st) return;
      const t = st.textContent.trim().toLowerCase().replace(/\s+/g, ' ');
      if (t === lastTitle) return;
      lastTitle = t;
      suspended = MINI.some(g => t.indexOf(g) >= 0);
    }
    function slow() {
      if (document.hidden) return;
      mount();
      if (!dpad.isConnected) host().appendChild(dpad);
      if (!chest.isConnected) host().appendChild(chest);
      titleTick();
      apply();
      highlightItems();
      highlightNPC();
    }
    mount();
    apply();
    highlightItems();
    highlightNPC();
    ctx.every(slow, 1500);
    ctx.every(dock, 250);
    ctx.every(() => { typoTick(); garlandPaint(); }, 500);
    SD.log(TAG, 'started');

    return {
      stop() {
        if (window.fetch === wrapped) window.fetch = orig;   // if the page wrapped it again meanwhile, ours stays as a plain pass-through (ctx.alive is false)
        if (dragCleanup) dragCleanup();
        closeModal();
        gameClose();
        box.remove();
        dpad.remove();
        chest.remove();
        if (audio) { try { audio.pause(); } catch (e) { SD.log(TAG, 'could not stop the sound: ' + e.message, 'w'); } audio = null; }
        const wrap = document.querySelector('.content-wrapper');
        if (wrap) wrap.classList.remove('sdct-ex', 'sdct-fog');
        document.querySelectorAll('.sdct-fogp').forEach(n => n.remove());
        document.querySelectorAll('[data-sdct]').forEach(n => n.removeAttribute('data-sdct'));
        document.querySelectorAll('[data-sdnpc]').forEach(n => n.removeAttribute('data-sdnpc'));
        SD.log(TAG, 'stopped');
      }
    };
  }

  SD.feature({
    id: 'christmastown',
    group: 'Events',
    label: 'Christmas Town Helper',
    where: 'Christmas Town',
    info: 'Highlights items, chests and NPCs, lists what is near you, helps with mini games, and adds a Chest Decoder, bigger map and a D-pad.',
    match: /^\/christmas_town\.php/,
    start,
    engine: { allCodes, filterCodes, suggest, pickGuess, CODES, hangmanStart, hangmanFilter, hangmanLetters, solveGarland, checkGarland, itemInfo, sortWord }   // exposed for tests only
  });
})();

} catch (e) { console.error('Speed Dial: features/christmastownhelper.js:', e); try { window.SpeedDial && window.SpeedDial.log('boot', 'features/christmastownhelper.js failed: ' + (e && e.message || e), 'e'); } catch (x) { /* log not ready yet */ } }

    window.SpeedDial.start({ apiKey: '###PDA-APIKEY###' }); // filled in by Torn PDA
  } catch (e) { console.error('Speed Dial:', e); }
})();
