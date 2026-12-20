// Speed Dial feature: Christmas Town Helper v0.1.0
// Christmas Town (christmas_town.php): highlights items, chests, keys and NPCs on the map, lists what is near you, helps with the mini games,
// and adds a Chest Decoder, a bigger map and an on-screen joystick.
// Adapted from "Christmas Town Helper +" v3.1.5 by Hardy [2131687] and zstorm [2268511] (MIT License). Credits: Settings > About > Info.
// It only READS what the page already receives and shows hints. It never opens, buys or sends anything for you:
// the joystick only sends the arrow keys you steer with, and the Garland helper only marks tiles (you click them yourself).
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

  // ---------- chest decoder logic (3 different digits 1-9; R = digit not in the code, O = in the code, wrong place, G = right place) ----------
  function allCodes() {
    const out = [];
    for (let i = 1; i <= 9; i++) for (let j = 1; j <= 9; j++) for (let k = 1; k <= 9; k++) if (i !== j && j !== k && i !== k) out.push([i, j, k]);
    return out;
  }
  function filterCodes(list, guess, fb) {
    return list.filter(p => {
      for (let i = 0; i < 3; i++) {
        if (fb[i] === 'green' && p[i] !== guess[i]) return false;
        if (fb[i] === 'orange' && (p[i] === guess[i] || p.indexOf(guess[i]) < 0)) return false;
        if (fb[i] === 'red' && p.indexOf(guess[i]) >= 0) return false;
      }
      return true;
    });
  }
  function suggest(poss, guessed, turn) {
    if (!poss.length) return { text: 'NO MATCH - RESET', glow: false };
    if (poss.length === 1) return { text: 'MUST BE: ' + poss[0].join(' '), glow: true };
    const locked = [null, null, null], known = new Set();
    for (let i = 0; i < 3; i++) {
      const f = poss[0][i];
      if (poss.every(p => p[i] === f)) { locked[i] = f; known.add(f); }
    }
    if (turn === 3) {   // hunt the digits that were not tried yet
      const c = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(n => !known.has(n));
      c.sort((a, b) => (guessed.has(a) ? 1 : 0) - (guessed.has(b) ? 1 : 0));
      if (c.length >= 3) return { text: 'SCAN: ' + c.slice(0, 3).join(' '), glow: false };
    }
    let best = poss[0], max = -1;
    poss.forEach(p => {
      let s = 0;
      p.forEach((d, i) => { if (locked[i] === d) s += 100; if (!guessed.has(d)) s += 50; });
      if (s > max) { max = s; best = p; }
    });
    return { text: 'TRY: ' + best.join(' '), glow: false };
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
.sdct-box{background:#f2f2f2;border:1px solid #ccc;border-radius:10px;max-height:250px}
.sdct-head{border:1px solid var(--ct-hud-title-border-color);padding:5px;color:var(--ct-title-font-color);text-shadow:0 1px 0 hsla(0,0%,100%,.45);font-size:15px;letter-spacing:1px;font-weight:400;line-height:1.6;background:var(--ct-title-bg);border-radius:10px 10px 0 0}
.sdct-bar{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 10px}
.sdct-btns{display:flex;align-items:center;justify-content:flex-end;gap:8px;overflow-x:auto;scrollbar-width:none}
.sdct-btns::-webkit-scrollbar{display:none}
.sdct-btn{display:flex;align-items:center;justify-content:center;flex:0 0 auto;background:none;border:0;padding:0;margin:0;font-size:1.2em;line-height:1;cursor:pointer;opacity:.55}
.sdct-btn.on{opacity:1}
.sdct-btn:hover{transform:scale(1.1)}
.sdct-near{display:flex;gap:10px;padding:10px;font-size:1.2em}
.sdct-col{flex:1;min-width:0;background:#f9f9f9;border:1px solid #ddd;border-radius:8px;padding:5px}
.sdct-col .t{text-align:center;font-weight:700;font-size:.8em;color:#555}
.sdct-col .c{padding:6px 8px;text-align:left;font-size:.9em;line-height:1.3;overflow-y:auto;max-height:80px}
.sdct-col .c p{margin:0;padding:1px 0;color:#fe2f2f;animation:sdct-blink 1.5s infinite ease-in-out}
@keyframes sdct-blink{50%{color:#ffea00;text-shadow:0 0 8px #f1ffb0,0 0 12px #fbff7f}}
.sdct-game{margin-bottom:5px}
.sdct-gh{padding:6px;font-size:1.2em;font-weight:700;text-align:center;color:#121212;border-radius:10px 10px 0 0;background:#e4e4e4}
.sdct-gc{background:#f2f2f2;border:1px solid #ccc;border-radius:0 0 10px 10px;max-height:150px;overflow-y:auto;padding:10px;color:#121212}
.sdct-gc h4{margin:6px 0;font-size:15px;text-align:center}
.sdct-gc .sol{font-weight:700;color:green}
.sdct-gc .err{font-weight:700;color:red}
.sdct-gc .dim{color:#555}
.sdct-gc .ans{padding:5px 8px;margin:4px;border:0;border-radius:5px;background:#4a9f33;color:#fff;font-size:14px}
body.dark-mode .sdct-box{background:#333;border-color:#444;color:#ddd}
body.dark-mode .sdct-col{background:#2c2c2c;border-color:#555;color:#ddd}
body.dark-mode .sdct-col .t{color:#bbb}
body.dark-mode .sdct-gh{background:#2a2a2a;color:#f0f0f0}
body.dark-mode .sdct-gc{background:#333;border-color:#444;color:#ddd}
body.dark-mode .sdct-gc .sol{color:#6fff6f}
body.dark-mode .sdct-gc .err{color:#f79696}
body.dark-mode .sdct-gc .dim{color:#bbb}
[data-sdgl="1"],[data-sdgl="2"],[data-sdgl="3"]{background-color:yellow!important}
@media (max-width:600px){.sdct-col .c{font-size:.7em;line-height:1.1}}

.sdct-modal{position:fixed;z-index:10211;left:0;top:0;width:100%;height:100%;background:rgba(0,0,0,.4)}
.sdct-card{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:40%;max-width:96%;max-height:86%;display:flex;flex-direction:column;background:#f2f2f2;color:#222;border-radius:.5rem;overflow:hidden;box-shadow:0 4px 10px rgba(0,0,0,.2)}
.sdct-mh{display:flex;justify-content:space-between;align-items:center;gap:8px;background:#000;color:#fff;padding:8px 10px}
.sdct-mb{padding:10px;overflow:auto}
.sdct-mb p{margin:6px 0}
.sdct-mb h4{margin:12px 0 6px;font-size:1.1em;text-align:center;color:#1a5fb4}
.sdct-row{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.sdct-row label{flex:1;font-weight:700}
.sdct-row input[type=checkbox]{transform:scale(1.2)}
.sdct-mb button,.sdct-mh button{padding:8px 14px;margin:4px 4px 0 0;border:0;border-radius:5px;font-size:14px;cursor:pointer}
.sdct-mh button{background:#d76767;color:#fff;padding:5px 10px;margin:0;font-weight:700}
.sdct-primary{background:#40d546;color:#000;font-weight:700}
.sdct-blue{background:#3a8fe2;color:#fff}
.sdct-red{background:#dc3545;color:#fff}
.sdct-grey{background:#6c757d;color:#fff}
.sdct-bonus{text-align:center;font-weight:700;color:#1e8449;margin-bottom:6px}
.sdct-msg{color:#1e8449;font-weight:700;text-align:center}
.sdct-err{color:#c0392b;font-weight:700}
.sdct-table{width:100%;border-collapse:collapse;text-align:left;font-size:13px}
.sdct-table th,.sdct-table td{padding:6px 8px;border:1px solid #ddd}
.sdct-table th{background:#007bff;color:#fff;text-transform:uppercase;font-size:11px}
.sdct-table tr:nth-child(even){background:#f2f2f2}
.sdct-table img{height:34px;display:block;margin:0 auto}
.sdct-sum{margin-top:8px;font-size:14px}
body.dark-mode .sdct-card{background:#333;color:#eee}
body.dark-mode .sdct-mh{background:#191919}
body.dark-mode .sdct-mb h4{color:#4ba3ff}
body.dark-mode .sdct-bonus,body.dark-mode .sdct-msg{color:#4ade80}
body.dark-mode .sdct-table th,body.dark-mode .sdct-table td{border-color:#555}
body.dark-mode .sdct-table th{background:#0056b3}
body.dark-mode .sdct-table tr:nth-child(even){background:#2a2a2a}
@media (max-width:600px){.sdct-card{width:92%}}

#sdct-chest{position:fixed;top:50px;right:20px;width:var(--sdct-cw,260px);z-index:999999;background:rgba(23,32,42,.9);color:#d5d8dc;padding:0 12px 12px;border-radius:6px;border:2px solid #2e4053;box-shadow:0 10px 30px rgba(0,0,0,.8);font-family:'Segoe UI',sans-serif;user-select:none;-webkit-user-select:none}
#sdct-chest .hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding:5px 0;cursor:move;touch-action:none}
#sdct-chest .cnt{font-weight:700;color:#5dade2;font-size:12px}
#sdct-chest .hb{display:flex;gap:5px}
#sdct-chest .hb span{display:flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;cursor:pointer;font-size:12px;color:#fff}
#sdct-chest .sug{padding:6px;margin:6px 0 10px;text-align:center;font-weight:700;color:#53d187;font-size:14px;border-radius:5px;background:rgba(0,0,0,.3);border-top:1px solid #2e4053;box-shadow:0 0 15px rgba(46,204,113,.6);cursor:pointer}
#sdct-chest .sug.glow{animation:sdct-glow 2s infinite}
@keyframes sdct-glow{0%,100%{box-shadow:0 0 5px rgba(46,204,113,.2)}50%{box-shadow:0 0 15px rgba(46,204,113,.9)}}
#sdct-chest .lock{position:relative;display:flex;justify-content:center;gap:6px;padding:15px 5px;margin-bottom:10px;border-radius:5px;background:rgba(0,0,0,.25);cursor:text}
#sdct-chest .inp{position:absolute;top:0;left:0;opacity:0;width:100%;height:100%}
#sdct-chest .dg{width:35px;height:40px;display:flex;align-items:center;justify-content:center;font-size:22px;color:#fff;border:1px solid #34495e;border-radius:5px;background:rgba(20,30,40,.5);text-shadow:1px 1px 2px rgba(0,0,0,.8)}
#sdct-chest .fbs{display:flex;gap:8px;margin-bottom:10px}
#sdct-chest .fb{flex:1;height:35px;border:0;border-radius:5px;color:#fff;font-weight:700;text-shadow:1px 1px 2px rgba(0,0,0,.8)}
#sdct-chest .act{display:flex;gap:8px}
#sdct-chest .act button{height:35px;border-radius:5px;font-weight:700}
#sdct-chest .rst{width:30%;background:transparent;border:1px solid #c0392b;color:#c0392b;font-size:11px}
#sdct-chest .chk{width:70%;background:#2980b9;color:#fff;border:0;font-size:12px}
#sdct-chest .log{max-height:160px;overflow-y:auto;margin-top:10px;padding-top:5px;border-top:1px solid #2e4053;color:#85929e}
#sdct-chest .lr{display:flex;justify-content:space-between;align-items:center;margin-top:6px;padding:0 4px}
#sdct-chest .lr b{width:48px;font-size:13px}
#sdct-chest .lr div{display:flex;gap:4px}
#sdct-chest .lr i{width:26px;height:26px;line-height:26px;text-align:center;border-radius:3px;color:#fff;font-style:normal;font-weight:700;font-size:15px;text-shadow:1px 1px 1px rgba(0,0,0,.7)}
#sdct-chest.min{width:200px}
#sdct-chest.min .log{display:none}
@media (max-width:784px){#sdct-chest{--sdct-cw:200px;right:10px;top:10px}#sdct-chest.min{width:170px}}

.sdct-joy{position:fixed;bottom:40px;left:30px;width:120px;height:120px;z-index:9999999;display:none;justify-content:center;align-items:center;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.sdct-joy .base{width:110px;height:110px;background:rgba(0,0,0,.4);border:2px solid rgba(255,255,255,.3);border-radius:50%;position:relative;backdrop-filter:blur(4px)}
.sdct-joy .ind{position:absolute;width:15px;height:15px;background:#fff;border-radius:50%;opacity:.1;transition:all .2s ease;filter:blur(4px)}
.sdct-joy .up{top:10px;left:47px}.sdct-joy .down{bottom:10px;left:47px}.sdct-joy .left{left:10px;top:47px}.sdct-joy .right{right:10px;top:47px}
.sdct-joy .ind.act{opacity:.9;box-shadow:0 0 10px #0f0;background:#0f0}
.sdct-joy .stick{width:45px;height:45px;background:radial-gradient(circle,#fff 0%,#ccc 100%);border-radius:50%;position:absolute;top:32px;left:32px;box-shadow:0 4px 15px rgba(0,0,0,.6);pointer-events:none;z-index:10}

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
      return { chk, col, ui: { ex: u.ex === true, fog: u.fog === true, joy: u.joy === true, chest: false } };
    };
    const prefs = loadPrefs();
    const savePrefs = () => SD.write(PK, { chk: prefs.chk, col: prefs.col, ui: { ex: prefs.ui.ex, fog: prefs.ui.fog, joy: prefs.ui.joy } });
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
    const box = el('div', 'sdct-box');
    box.innerHTML = '<div class="sdct-head"><div class="sdct-bar"><span>CT Helper</span><div class="sdct-btns"></div></div></div>' +
      '<div class="sdct-near"><div class="sdct-col"><div class="t">Items</div><div class="c" data-n="i"></div></div><div class="sdct-col"><div class="t">Chests</div><div class="c" data-n="c"></div></div></div>';
    const barBtns = box.querySelector('.sdct-btns');
    [['joy', '🎮', 'Joystick'], ['chest', '🗃️', 'Chest Decoder'], ['ex', '🏞️', 'Bigger map'], ['fog', '📦', 'Fog or box'], ['table', '📋', 'Items found'], ['prefs', '⚙️', 'CT Helper options']].forEach(b => {
      const x = el('button', 'sdct-btn', b[1]);
      x.type = 'button';
      x.title = b[2];
      x.setAttribute('aria-label', b[2]);
      btns[b[0]] = x;
      barBtns.appendChild(x);
    });
    const nearI = box.querySelector('[data-n="i"]'), nearC = box.querySelector('[data-n="c"]');
    const fillNear = (host, list) => {
      host.textContent = '';
      list.forEach(e => host.appendChild(el('p', '', e[0] + ' at ' + e[1] + ', ' + e[2])));
    };

    // ----- joystick (sends the arrow keys the game already listens to) -----
    const joy = el('div', 'sdct-joy');
    joy.innerHTML = '<div class="base"><div class="ind up"></div><div class="ind down"></div><div class="ind left"></div><div class="ind right"></div><div class="stick"></div></div>';
    (function joystick() {
      const base = joy.querySelector('.base'), stick = joy.querySelector('.stick');
      const ind = { ArrowUp: joy.querySelector('.up'), ArrowDown: joy.querySelector('.down'), ArrowLeft: joy.querySelector('.left'), ArrowRight: joy.querySelector('.right') };
      const CODE = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
      let active = new Set();
      const key = (k, type) => {
        document.dispatchEvent(new KeyboardEvent(type, { key: k, code: k, keyCode: CODE[k], which: CODE[k], bubbles: true }));
        ind[k].classList.toggle('act', type === 'keydown');
      };
      const move = e => {
        if (e.cancelable) e.preventDefault();
        const r = base.getBoundingClientRect(), t = e.touches ? e.touches[0] : e;
        const dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
        const dist = Math.min(Math.sqrt(dx * dx + dy * dy), 40), ang = Math.atan2(dy, dx);
        stick.style.transform = 'translate(' + (dist * Math.cos(ang)) + 'px,' + (dist * Math.sin(ang)) + 'px)';
        const now = new Set();
        if (dist > 15) {
          const deg = ang * (180 / Math.PI);
          if (deg > -157.5 && deg < -22.5) now.add('ArrowUp');
          if (deg > 22.5 && deg < 157.5) now.add('ArrowDown');
          if (Math.abs(deg) > 112.5) now.add('ArrowLeft');
          if (Math.abs(deg) < 67.5) now.add('ArrowRight');
        }
        active.forEach(k => { if (!now.has(k)) key(k, 'keyup'); });
        now.forEach(k => { if (!active.has(k)) key(k, 'keydown'); });
        active = now;
      };
      const end = () => {
        active.forEach(k => key(k, 'keyup'));
        active.clear();
        stick.style.transform = 'translate(0,0)';
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', end);
        window.removeEventListener('touchmove', move);
        window.removeEventListener('touchend', end);
      };
      dragCleanup = end;   // stop() lets go of the keys even in the middle of a drag
      base.addEventListener('mousedown', () => { window.addEventListener('mousemove', move); window.addEventListener('mouseup', end); });
      base.addEventListener('touchstart', e => {
        if (e.cancelable) e.preventDefault();
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('touchend', end);
      }, { passive: false });
      base.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
    })();

    // ----- chest decoder -----
    const chest = el('div');
    chest.id = 'sdct-chest';
    chest.innerHTML = '<div class="hd"><span class="cnt">CHEST HELPER</span><div class="hb"><span class="mn" style="background:#2980b9" title="Smaller">&#8597;</span><span class="cl" style="background:#c0392b" title="Close">&#10005;</span></div></div>' +
      '<div class="sug">TRY: 1 5 9</div><div class="lock"><input class="inp" type="text" inputmode="numeric" maxlength="3" aria-label="Your guess"><div class="dg">-</div><div class="dg">-</div><div class="dg">-</div></div>' +
      '<div class="fbs"><button type="button" class="fb">R</button><button type="button" class="fb">R</button><button type="button" class="fb">R</button></div>' +
      '<div class="act"><button type="button" class="rst">RESET</button><button type="button" class="chk">CHECK</button></div><div class="log"></div>';
    (function chestDecoder() {
      const q = s => chest.querySelector(s), sug = q('.sug'), inp = q('.inp'), dgs = chest.querySelectorAll('.dg'), fbs = chest.querySelectorAll('.fb'), log = q('.log'), cnt = q('.cnt');
      const FB = { red: ['orange', '#c0392b', 'R'], orange: ['green', '#d68910', 'O'], green: ['red', '#1e8449', 'G'] };
      let poss = allCodes(), guessed = new Set();
      const paintFb = (b, v) => { b.dataset.v = v; b.style.background = FB[v][1]; b.textContent = FB[v][2]; };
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
        guessed = new Set();
        fbs.forEach(b => paintFb(b, 'red'));
        dgs.forEach(d => { d.style.background = ''; });
        sug.textContent = 'TRY: 1 5 9';
        sug.classList.remove('glow');
        cnt.textContent = 'CHEST HELPER';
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
        t.style.color = turn >= 2 ? '#ff4757' : '#85929e';
        guess.forEach((g, i) => { const c = el('i', '', String(g)); c.style.background = FB[fb[i]][1] + '99'; d.appendChild(c); });
        row.appendChild(t);
        row.appendChild(d);
        log.insertBefore(row, log.firstChild);
        guess.forEach(g => guessed.add(g));
        poss = filterCodes(poss, guess, fb);
        const s = suggest(poss, guessed, turn + 1);
        cnt.textContent = 'Possibilities: ' + poss.length;
        sug.textContent = s.text;
        sug.classList.toggle('glow', s.glow);
        inp.value = '';
        fbs.forEach(b => paintFb(b, 'red'));
        dgs.forEach(x => { x.style.background = ''; });
        visual();
      });
      reset();
      // the panel moves by its title bar
      let on = false, ox = 0, oy = 0, px = 0, py = 0;
      const pt = e => (e.touches ? e.touches[0] : e);
      ctx.on(document, 'mousedown', ds);
      ctx.on(document, 'touchstart', ds, { passive: false });
      ctx.on(document, 'mousemove', dm);
      ctx.on(document, 'touchmove', dm, { passive: false });
      ctx.on(document, 'mouseup', () => { on = false; });
      ctx.on(document, 'touchend', () => { on = false; });
      function ds(e) {
        const h = e.target.closest && e.target.closest('#sdct-chest .hd');
        if (!h || e.target.closest('.hb')) return;
        on = true;
        ox = pt(e).clientX - px;
        oy = pt(e).clientY - py;
      }
      function dm(e) {
        if (!on) return;
        if (e.cancelable) e.preventDefault();
        px = pt(e).clientX - ox;
        py = pt(e).clientY - oy;
        chest.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0)';
      }
    })();

    // ----- view switches (joystick, chest decoder, bigger map, fog) -----
    function apply() {
      const e = k => !suspended && prefs.ui[k];
      const wrap = document.querySelector('.content-wrapper');
      if (wrap) { wrap.classList.toggle('sdct-ex', e('ex')); wrap.classList.toggle('sdct-fog', e('fog')); }
      joy.style.display = e('joy') ? 'flex' : 'none';
      chest.style.display = e('chest') ? 'block' : 'none';
      ['joy', 'chest', 'ex', 'fog'].forEach(k => btns[k].classList.toggle('on', prefs.ui[k]));
    }
    ['joy', 'chest', 'ex', 'fog'].forEach(k => btns[k].addEventListener('click', () => {
      prefs.ui[k] = !prefs.ui[k];
      savePrefs();
      apply();
    }));
    document.body.appendChild(joy);
    document.body.appendChild(chest);

    // ----- dialogs: options and items found -----
    function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } }
    function modal(title) {
      closeModal();
      modalEl = el('div', 'sdct-modal');
      const card = el('div', 'sdct-card'), head = el('div', 'sdct-mh'), body = el('div', 'sdct-mb'), x = el('button', '', 'Close');
      x.type = 'button';
      head.appendChild(el('span', '', title));
      head.appendChild(x);
      card.appendChild(head);
      card.appendChild(body);
      modalEl.appendChild(card);
      x.addEventListener('click', closeModal);
      modalEl.addEventListener('click', e => { if (e.target === modalEl) closeModal(); });
      document.body.appendChild(modalEl);
      return body;
    }
    btns.prefs.addEventListener('click', openPrefs);
    btns.table.addEventListener('click', openTable);

    function openPrefs() {
      const body = modal('Christmas Town Helper options');
      body.appendChild(el('div', 'sdct-bonus', 'Spawn rate bonus: ' + bonusSpawn + '%  |  Speed bonus: ' + bonusSpeed + '%'));
      const inputs = {};
      let grp = '';
      OPTS.forEach(o => {
        if (o.grp !== grp) { grp = o.grp; body.appendChild(el('h4', '', grp)); }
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
        const wrap = el('div'), tbl = el('table', 'sdct-table'), th = el('tr');
        wrap.style.overflowX = 'auto';
        ['Image', 'Item', 'Amount', 'Value', 'Total'].forEach(h => th.appendChild(el('th', '', h)));
        tbl.appendChild(th);
        rows.forEach(r => {
          const tr = el('tr'), td = el('td'), im = el('img');
          im.src = '/images/items/' + r.id + '/medium.png';
          im.alt = r.name;
          td.appendChild(im);
          tr.appendChild(td);
          [r.name, String(r.n), r.v ? '$' + fmt(r.v) : '-', r.v ? '$' + fmt(r.t) : '-'].forEach(t => tr.appendChild(el('td', '', t)));
          tbl.appendChild(tr);
        });
        wrap.appendChild(tbl);
        body.appendChild(wrap);
        if (list) {
          body.appendChild(el('p', 'sdct-sum', 'Total value: $' + fmt(total) + '  |  Items: ' + count + '  |  Average: $' + fmt(count ? total / count : 0)));
        }
        const del = el('button', 'sdct-blue', 'Delete finds'), area = el('div');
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
      gcont.appendChild(el('h4', '', 'Possible solutions'));
      gcont.appendChild(el('div', 'sol', hang.list.join(', ') || 'none left'));
      gcont.appendChild(el('h4', '', 'Suggested letters'));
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
    ctx.every(() => { typoTick(); garlandPaint(); }, 500);
    SD.log(TAG, 'started');

    return {
      stop() {
        if (window.fetch === wrapped) window.fetch = orig;   // if the page wrapped it again meanwhile, ours stays as a plain pass-through (ctx.alive is false)
        if (dragCleanup) dragCleanup();
        closeModal();
        gameClose();
        box.remove();
        joy.remove();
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
    info: 'Highlights items, chests and NPCs, lists what is near you, helps with mini games, and adds a Chest Decoder, bigger map and joystick.',
    match: /^\/christmas_town\.php/,
    start,
    engine: { allCodes, filterCodes, suggest, hangmanStart, hangmanFilter, hangmanLetters, solveGarland, checkGarland, itemInfo, sortWord }   // exposed for tests only
  });
})();
