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
