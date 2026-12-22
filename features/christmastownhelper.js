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
