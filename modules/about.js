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
