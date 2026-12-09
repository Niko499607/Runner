'use strict';
/* RUNNER v0.2 — pseudo-3D three-lane runner with hills and bends.
   Modes: Endless (random, realms change every 600 m) and Levels (fixed seeded levels with a finish line and stars).
   Everything a realm changes (colours, scenery shape, pattern weights) lives in REALMS — adding a realm = adding one object. */
(() => {
  const $ = id => document.getElementById(id);
  const cv = $('c'), ctx = cv.getContext('2d');

  /* ---------------- settings ---------------- */
  const LANES = [-1, 0, 1];
  const CFG = {
    jumpV: 9, gravity: 28, fastFall: -16,
    standH: 1.2, slideH: 0.6, slideTime: 0.65,
    viewFar: 64, playerD: 6, halfZ: 0.35, halfX: 0.38,
    realmLen: 600, levels: 12, hillSpeedK: 2.2, coinValue: 1
  };
  const OB = {
    low:  { y0: 0,   y1: 0.6, dep: 0.5, w: 0.86 },   // jump over
    wall: { y0: 0,   y1: 2.0, dep: 1.0, w: 0.86 },   // dodge sideways
    bar:  { y0: 0.9, y1: 1.6, dep: 0.4, w: 0.98 }    // slide under
  };

  /* ---------------- realms (placeholder themes) ---------------- */
  const REALMS = [
    { id: 'frost', name: 'Frost Plains', shape: 'pine', sky: 'birds', clutter: 'rock', dieTitle: 'Frozen solid!',
      decor: [['pine', 5, 1, 3.2, 8], ['rock', 2, 0.9, 2.8, 7], ['glacier', 2, 1.3, 5, 10], ['spike', 2, 1, 3, 7], ['drift', 2, 1, 2.8, 8], ['penguin', 0.7, 0.9, 2.5, 4.5]],
      ui: { pbg: 'rgba(236,247,255,.97)', pbd: '#9fc4dd', ptx: '#17324d', acc: '#ff7a3d', accd: '#b9511f', acc2: '#3b82f6', acc2d: '#2455a8', alt: '#cfe6f3', altd: '#a9cde4', altx: '#17324d', obg: 'rgba(120,170,210,.5)', art: 'linear-gradient(#7fbdf0,#eaf6ff)', icon: '❄', star: '#e69a00' },
      skyTop: '#9fd0f5', skyBot: '#eaf6ff', g1: '#f6fbff', g2: '#e1eff9', s1: '#cfe6f3', s2: '#bdd9ea',
      line: '#9fc4dd', deco: '#5f98b8', deco2: '#86b9d3', low: '#4f86c6', wall: '#2e4f7a', bar: '#e0643a',
      w: { mixed: 5, wallPair: 2, lowRow: 1.5, barRow: 1.2, coinLine: 2.5, coinArc: 2 } },
    { id: 'ember', name: 'Ember Canyon', shape: 'pillar', sky: 'vultures', clutter: 'rock', dieTitle: 'Burned up!',
      decor: [['pillar', 3, 1.2, 4, 9], ['boulder', 3, 1, 2.8, 7], ['cactus', 2.5, 1, 2.6, 6.5], ['deadtree', 1.5, 1, 3, 7], ['mesa', 1.6, 1.8, 7, 12], ['lizard', 0.7, 1, 2.4, 4]],
      ui: { pbg: 'rgba(62,30,24,.97)', pbd: '#ff9b5e', ptx: '#ffe3b5', acc: '#ff7a3d', accd: '#a8401a', acc2: '#ffb04a', acc2d: '#a8701a', alt: '#7a4130', altd: '#4a261c', altx: '#ffe3b5', obg: 'rgba(80,30,10,.55)', art: 'linear-gradient(#ff8a4a,#ffd9a0)', icon: '🔥', star: '#ffd84d' },
      skyTop: '#ff9b5e', skyBot: '#ffe3b5', g1: '#7a4130', g2: '#683528', s1: '#93503a', s2: '#7f4331',
      line: '#ffb04a', deco: '#b2542c', deco2: '#d06a38', low: '#ffd25a', wall: '#3a1d1a', bar: '#ff5a3c',
      w: { mixed: 5, wallPair: 3, lowRow: 1, barRow: 1.5, coinLine: 2, coinArc: 2 } },
    { id: 'neon', name: 'Neon Void', shape: 'crystal', sky: 'drones', clutter: 'crystal', dieTitle: 'Glitched out!',
      decor: [['crystal', 4, 1.1, 3.4, 8], ['cube', 2, 1, 2.6, 7], ['pylon', 2, 1, 2.6, 6], ['antenna', 1.5, 1, 3, 8], ['jelly', 1.4, 1, 2.6, 6]],
      ui: { pbg: 'rgba(22,10,52,.97)', pbd: '#4de2ff', ptx: '#efe4ff', acc: '#ff4dd2', accd: '#9c1f84', acc2: '#4de2ff', acc2d: '#1f8da3', alt: '#35196e', altd: '#1d0e44', altx: '#efe4ff', obg: 'rgba(10,4,30,.68)', art: 'linear-gradient(#120830,#4a2090)', icon: '✦', star: '#ffd84d' },
      skyTop: '#120830', skyBot: '#35196e', g1: '#241552', g2: '#1b0f40', s1: '#2c1a63', s2: '#231552',
      line: '#4de2ff', deco: '#8a4dff', deco2: '#ff4dd2', low: '#4dffb0', wall: '#ff4dd2', bar: '#4de2ff',
      w: { mixed: 5, wallPair: 2.5, lowRow: 2, barRow: 1.5, coinLine: 2, coinArc: 2.5 } }
  ];
  // weather per biome: [type, weight]. clear / snow / rain / storm / fog / sand / embers / aurora / datarain
  const WXT = [[['snow', 5], ['clear', 3], ['fog', 2], ['aurora', 1.5], ['storm', 1.2]], [['embers', 4], ['clear', 3], ['sand', 3], ['storm', 1.3], ['rain', 1]], [['datarain', 5], ['clear', 2], ['storm', 2], ['fog', 1]]];
  function pickWeather(ri) { const t = WXT[ri]; let tot = 0; t.forEach(e => { tot += e[1]; }); let r = Math.random() * tot; for (const e of t) { r -= e[1]; if (r <= 0) return e[0]; } return t[0][0]; }
  const TOKN = [['Ice crystal', 'Ice crystals', [127, 220, 255]], ['Ember core', 'Ember cores', [255, 122, 46]], ['Neon chip', 'Neon chips', [255, 63, 208]]];
  const ITEMS = [
    { id: 'w_classic', slot: 'wings', name: 'Classic wings', cur: 'coins', cost: 0, c: [[240, 248, 255], [186, 212, 240], [255, 255, 255]] },
    { id: 'w_feather', slot: 'wings', name: 'Golden feathers', cur: 'coins', cost: 250, c: [[255, 214, 90], [240, 160, 40], [255, 248, 200]] },
    { id: 'w_crimson', slot: 'wings', name: 'Crimson wings', cur: 'coins', cost: 600, c: [[232, 62, 72], [160, 30, 52], [255, 190, 190]] },
    { id: 'w_storm', slot: 'wings', name: 'Storm wings', cur: 'gems', cost: 8, c: [[70, 110, 235], [30, 50, 150], [255, 240, 90]] },
    { id: 'w_frost', slot: 'wings', page: 0, name: 'Ice wings', cur: 0, cost: 15, c: [[170, 230, 255], [110, 190, 240], [255, 255, 255]] },
    { id: 'w_ember', slot: 'wings', page: 1, name: 'Flame wings', cur: 1, cost: 15, c: [[255, 150, 50], [210, 70, 20], [255, 230, 120]] },
    { id: 'w_neon', slot: 'wings', page: 2, name: 'Neon wings', cur: 2, cost: 15, c: [[255, 63, 208], [110, 40, 200], [77, 226, 255]] },
    { id: 's_default', slot: 'sled', name: 'Classic sled', cur: 'coins', cost: 0, c: [[255, 107, 74]] },
    { id: 's_frost', slot: 'sled', page: 0, name: 'Ice sled', cur: 0, cost: 10, c: [[120, 200, 255]] },
    { id: 's_ember', slot: 'sled', page: 1, name: 'Magma sled', cur: 1, cost: 10, c: [[255, 130, 40]] },
    { id: 's_neon', slot: 'sled', page: 2, name: 'Neon sled', cur: 2, cost: 10, c: [[255, 63, 208]] },
    { id: 'o_default', slot: 'outfit', name: 'Classic outfit', cur: 'coins', cost: 0, c: [[47, 111, 237], [255, 216, 77], [40, 60, 110]] },
    { id: 'o_frost', slot: 'outfit', page: 0, name: 'Frost parka', cur: 0, cost: 20, c: [[120, 200, 255], [255, 255, 255], [60, 90, 140]] },
    { id: 'o_ember', slot: 'outfit', page: 1, name: 'Ember gear', cur: 1, cost: 20, c: [[200, 60, 30], [255, 194, 74], [70, 30, 24]] },
    { id: 'o_neon', slot: 'outfit', page: 2, name: 'Neon suit', cur: 2, cost: 20, c: [[100, 50, 210], [54, 230, 255], [30, 20, 80]] }
  ];
  const itemOf = id => ITEMS.find(i => i.id === id);
  const eqItem = slot => itemOf(save.eq[slot]) || itemOf({ wings: 'w_classic', sled: 's_default', outfit: 'o_default' }[slot]);
  const owned = it => it.cost === 0 || !!save.own[it.id];
  const KEYS = ['skyTop', 'skyBot', 'g1', 'g2', 's1', 's2', 'line', 'deco', 'deco2', 'low', 'wall', 'bar'];
  const hex2rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  REALMS.forEach(r => { r.rgb = {}; KEYS.forEach(k => { r.rgb[k] = hex2rgb(r[k]); }); });
  const css = (c, f = 1, a = 1) => `rgba(${Math.min(255, c[0] * f) | 0},${Math.min(255, c[1] * f) | 0},${Math.min(255, c[2] * f) | 0},${a})`;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------- levels ---------------- */
  const TOD = { day: [0, 0], dawn: [0.25, 0.9], dusk: [0.4, 1], night: [0.85, 0] };
  const TODL = { day: 'Day', dawn: 'Dawn', dusk: 'Dusk', night: 'Night' };
  // name, time of day, weather strength, fog length (smaller = thicker fog)
  const LV = [['First Snow', 'day', 0.5, 14, 'snow'], ['Dust Trail', 'day', 0.7, 14, 'sand'], ['Grid Entry', 'night', 0.6, 14, 'datarain'], ['Glacier Run', 'dawn', 0.8, 14, 'clear'], ['Magma Pass', 'dusk', 1, 13, 'embers'], ['Pulse Lane', 'night', 1, 12, 'storm'],
    ['Whiteout', 'day', 1.9, 8, 'snow'], ['Scorched Mesa', 'dusk', 1.2, 13, 'sand'], ['Data Storm', 'night', 1.2, 10, 'storm'], ['Polar Night', 'night', 1, 12, 'aurora'], ['Inferno Rim', 'dusk', 1.5, 11, 'embers'], ['Core Meltdown', 'night', 1.3, 10, 'storm']];
  function levelInfo(n) {
    const L = LV[(n - 1) % LV.length];
    return { n, name: L[0], tod: L[1], wx: L[2], fog: L[3], weather: L[4], len: 2000 + 500 * (n - 1), realm: (n - 1) % REALMS.length,
      v0: 11, v1: Math.min(25, 14 + n * 0.9), diff: Math.min(1, (n - 1) / 10), terr: Math.min(1, 0.25 + (n - 1) * 0.075) };
  }

  /* ---------------- save data & achievements ---------------- */
  let save = { best: 0, coins: 0, runs: 0, ach: [], lv: {}, unlocked: 1, mute: false, st: {}, mx: {}, day: { date: '', st: {}, done: [], tasks: [] }, week: { key: '', st: {}, done: [], tasks: [] } };
  try { const j = JSON.parse(localStorage.getItem('runner-save') || 'null'); if (j) save = Object.assign(save, j); } catch (e) {}
  save.st = save.st || {}; save.mx = save.mx || {}; save.day = save.day || { date: '', st: {}, done: [], tasks: [] }; save.week = save.week || { key: '', st: {}, done: [], tasks: [] };
  save.up = save.up || {}; save.gems = save.gems || 0; save.tok = save.tok || [0, 0, 0]; save.own = save.own || {}; save.eq = Object.assign({ wings: 'w_classic', sled: 's_default', outfit: 'o_default' }, save.eq || {}); save.lvTok = save.lvTok || {};
  const persist = () => { try { localStorage.setItem('runner-save', JSON.stringify(save)); } catch (e) {} };
  const upLv = id => save.up[id] || 0;

  /* ================= stats & achievements =================
     Every achievement is one row: { id, name, desc, stat, goal, bonus }.
       stat 'xyz'       = lifetime counter (sum)       stat 'max:xyz' = best single-run value
       stat 'levels'    = levels finished (distinct)   stat 'stars'   = total stars
     Counters kept: dist, coins, runs, jumps, slides, lanes, crashes, passed, pass_low / pass_bar / pass_wall,
                    levelsDone, dist_frost / dist_ember / dist_neon (distance per biome).   Best-run values: bestDist, bestCoins.
     THEMATIC achievements go into THEMATIC below — same row format, so you only need to decide name, task, goal and reward. */
  const REGULAR = [
    { id: 'r_100', name: 'First steps', desc: 'Run 100 m in an endless run', stat: 'max:bestDist', goal: 100, bonus: 10 },
    { id: 'r_coin30', name: 'Pocket change', desc: 'Collect 30 coins in one run', stat: 'max:bestCoins', goal: 30, bonus: 10 },
    { id: 'r_jump', name: 'Bunny', desc: 'Jump 50 times', stat: 'jumps', goal: 50, bonus: 10 },
    { id: 'r_slide', name: 'Limbo', desc: 'Slide 30 times', stat: 'slides', goal: 30, bonus: 10 },
    { id: 'r_runs', name: 'Getting hooked', desc: 'Play 5 runs', stat: 'runs', goal: 5, bonus: 15 },
    { id: 'r_lvl1', name: 'Level up', desc: 'Finish a level', stat: 'levels', goal: 1, bonus: 15 },
    { id: 'r_walls', name: 'Wall dodger', desc: 'Dodge 50 walls', stat: 'pass_wall', goal: 50, bonus: 15 },
    { id: 'r_coins200', name: 'Saver', desc: 'Collect 200 coins in total', stat: 'coins', goal: 200, bonus: 20 },
    { id: 'r_500', name: 'Half a kilometre', desc: 'Run 500 m in an endless run', stat: 'max:bestDist', goal: 500, bonus: 25 }
  ];
  const HARD = [
    { id: 'h_1500', name: 'Long runner', desc: 'Run 1500 m in an endless run', stat: 'max:bestDist', goal: 1500, bonus: 100 },
    { id: 'h_3000', name: 'Unstoppable', desc: 'Run 3000 m in an endless run', stat: 'max:bestDist', goal: 3000, bonus: 250 },
    { id: 'h_coin100', name: 'Gold rush', desc: 'Collect 100 coins in one run', stat: 'max:bestCoins', goal: 100, bonus: 100 },
    { id: 'h_lvl6', name: 'Halfway there', desc: 'Finish 6 levels', stat: 'levels', goal: 6, bonus: 120 },
    { id: 'h_lvl12', name: 'Level master', desc: 'Finish all 12 levels', stat: 'levels', goal: 12, bonus: 400 },
    { id: 'h_stars', name: 'Star collector', desc: 'Earn 20 stars in levels', stat: 'stars', goal: 20, bonus: 200 },
    { id: 'h_pass', name: 'Obstacle course', desc: 'Pass 1000 obstacles', stat: 'passed', goal: 1000, bonus: 200 },
    { id: 'h_km', name: 'Ultra distance', desc: 'Travel 150 km in total', stat: 'dist', goal: 150000, bonus: 300 },
    { id: 'h_zap1', name: 'Shocking!', desc: 'Get struck by lightning', stat: 'zaps', goal: 1, bonus: 100 },
    { id: 'h_zap5', name: 'Lightning rod', desc: 'Get struck by lightning 5 times', stat: 'zaps', goal: 5, bonus: 300 }
  ];
  const THEMATIC = [];          // <- reserved for achievements Nik designs (see the format above)
  const DAILY_POOL = [
    { k: 'dist', stat: 'dist', tiers: [3000, 6000, 10000], bonus: [20, 30, 45], text: n => `Run ${n} m` },
    { k: 'coins', stat: 'coins', tiers: [100, 200, 350], bonus: [20, 30, 45], text: n => `Collect ${n} coins` },
    { k: 'jump', stat: 'jumps', tiers: [60, 120, 200], bonus: [15, 25, 40], text: n => `Jump ${n} times` },
    { k: 'slide', stat: 'slides', tiers: [40, 70, 120], bonus: [15, 25, 40], text: n => `Slide ${n} times` },
    { k: 'wall', stat: 'pass_wall', tiers: [60, 110, 180], bonus: [20, 30, 45], text: n => `Dodge ${n} walls` },
    { k: 'lane', stat: 'lanes', tiers: [150, 300, 500], bonus: [15, 25, 40], text: n => `Change lanes ${n} times` },
    { k: 'runs', stat: 'runs', tiers: [3, 5, 8], bonus: [15, 25, 40], text: n => `Play ${n} runs` },
    { k: 'lvl', stat: 'levelsDone', tiers: [1, 2, 3], bonus: [25, 40, 60], text: n => `Finish ${n} level${n > 1 ? 's' : ''}` }
  ];
  const WEEKLY_POOL = [
    { k: 'dist', stat: 'dist', tiers: [20000, 40000, 70000], bonus: [120, 180, 260], text: n => `Run ${n} m` },
    { k: 'coins', stat: 'coins', tiers: [600, 1000, 1600], bonus: [120, 180, 260], text: n => `Collect ${n} coins` },
    { k: 'jump', stat: 'jumps', tiers: [400, 700, 1100], bonus: [100, 160, 240], text: n => `Jump ${n} times` },
    { k: 'wall', stat: 'pass_wall', tiers: [400, 700, 1000], bonus: [120, 180, 260], text: n => `Dodge ${n} walls` },
    { k: 'runs', stat: 'runs', tiers: [15, 25, 40], bonus: [100, 160, 240], text: n => `Play ${n} runs` },
    { k: 'lvl', stat: 'levelsDone', tiers: [5, 8, 12], bonus: [130, 190, 270], text: n => `Finish ${n} levels` }
  ];
  const pad2 = n => String(n).padStart(2, '0');
  const dateKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const weekKey = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return `W${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const hashStr = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function makeTasks(pool, key, count, tag) {
    const rng = mulberry(hashStr(key)), idx = pool.map((_, i) => i), out = [];
    for (let n = 0; n < count; n++) {
      const p = pool[idx.splice(Math.floor(rng() * idx.length), 1)[0]], t = Math.floor(rng() * 3);
      out.push({ id: `${tag}:${key}:${p.k}`, name: p.text(p.tiers[t]), desc: tag === 'd' ? 'Today' : 'This week', stat: p.stat, goal: p.tiers[t], bonus: p.bonus[t] });
    }
    return out;
  }
  function ensurePeriods() {
    const dk = dateKey(), wk = weekKey();
    if (save.day.date !== dk) save.day = { date: dk, st: {}, done: [], tasks: makeTasks(DAILY_POOL, dk, 3, 'd') };
    if (save.week.key !== wk) save.week = { key: wk, st: {}, done: [], tasks: makeTasks(WEEKLY_POOL, wk, 2, 'w') };
  }
  function bump(k, n = 1) { ensurePeriodsLite(); save.st[k] = (save.st[k] || 0) + n; save.day.st[k] = (save.day.st[k] || 0) + n; save.week.st[k] = (save.week.st[k] || 0) + n; }
  function bumpMax(k, v) { if (v > (save.mx[k] || 0)) save.mx[k] = v; }
  let periodChecked = 0;
  function ensurePeriodsLite() { const n = Date.now(); if (n - periodChecked > 30000) { periodChecked = n; ensurePeriods(); } }
  function statVal(stat, scope) {
    if (stat === 'levels') return Object.keys(save.lv).length;
    if (stat === 'stars') return Object.values(save.lv).reduce((a, b) => a + b, 0);
    if (stat.startsWith('max:')) return save.mx[stat.slice(4)] || 0;
    return (scope === 'day' ? save.day.st : scope === 'week' ? save.week.st : save.st)[stat] || 0;
  }
  const ALL_LIFETIME = () => REGULAR.concat(HARD, THEMATIC);

  /* ---------------- random helpers (seedable so levels are always the same) ---------------- */
  function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  let RG = Math.random;                              // generator for obstacles / coins
  const rnd = (a = 0, b = 1) => a + RG() * (b - a);
  const rint = n => Math.floor(RG() * n);
  function pick(weights) {
    let tot = 0; for (const k in weights) tot += weights[k];
    let r = RG() * tot;
    for (const k in weights) { r -= weights[k]; if (r <= 0) return k; }
    return Object.keys(weights)[0];
  }

  /* ---------------- state ---------------- */
  const S = {
    mode: 'menu', kind: 'endless', lvl: 0, info: null, len: 0, coinTotal: 0, paused: false, t: 0,
    dist: 0, speed: 0, vel: 0, coins: 0, order: [0, 1, 2], start: null, intro: false, tacc: 0,
    laneIdx: 1, px: 0, camX: 0, py: 0, vy: 0, slide: 0, squash: 0,
    obs: [], gold: [], nextSpawn: 0, gen: { lastFree: [0, 1, 2] },
    from: 0, to: 0, tr: 1, shake: 0, flash: 0, deadT: 0, finT: 0, lastHit: null, achT: 0, stars: 0,
    weather: 'clear', wxI: 1, wxNext: null, ltT: 3, ltFlash: 0, bolt: null, thunderT: 0, clouds: [], mul: 1, mag: 0, shield: 0, coinMul: 1, prev: 0, zapT: 0, earned: 0, fogBase: 14
  };
  const baseSpeed = z => (S.kind === 'level'
    ? lerp(S.info.v0, S.info.v1, Math.min(1, z / (S.info.len * 0.8)))
    : lerp(10, 26, Math.min(1, z / 1600))) * (S.mul || 1);
  const diffAt = z => S.kind === 'level' ? S.info.diff : Math.min(1, z / 2000);
  const realmAt = z => S.mode === 'menu' ? S.from : S.kind === 'level' ? S.info.realm : S.order[Math.floor(Math.max(0, z) / CFG.realmLen) % S.order.length];

  /* ---------------- the track: bends (curvature) and hills (slope), one value per metre ---------------- */
  const TR = { kappa: [], sigma: [], th: [0], X: [0], E: [0], latN: 0, verN: 0, lastSign: 0, rng: Math.random, inten: () => 0.4 };
  function trackInit(rng, inten) { Object.assign(TR, { kappa: [], sigma: [], th: [0], X: [0], E: [0], latN: 0, verN: 0, lastSign: 0, lastV: 0, rng, inten }); }
  const tr = (a = 0, b = 1) => a + TR.rng() * (b - a);
  function pushLat() {
    const z = TR.latN, I = TR.inten(z); let len, k = 0;
    if (z === 0) len = 90;
    else if (TR.rng() < 0.32) { len = Math.round(tr(30, 110) - 25 * I); TR.lastSign = 0; }
    else {
      const sign = TR.lastSign && TR.rng() < 0.4 ? -TR.lastSign : (TR.rng() < 0.5 ? -1 : 1);
      len = Math.round(tr(90, 190)); k = sign * (0.0016 + 0.0022 * I) * tr(0.75, 1.25); TR.lastSign = sign;
    }
    for (let i = 0; i < len; i++) TR.kappa[z + i] = k * Math.sin(Math.PI * (i + 0.5) / len);
    TR.latN += len;
  }
  function pushVer() {
    const z = TR.verN, I = TR.inten(z); let len, A = 0, kind = 'flat';
    if (z === 0) len = 90;
    else if (TR.rng() < 0.28) len = Math.round(tr(40, 120));
    else {
      kind = ['up', 'down', 'bump', 'dip'][Math.floor(TR.rng() * 4)];
      len = Math.round(tr(100, 210)); A = (0.05 + 0.04 * I) * tr(0.75, 1.25);
    }
    for (let i = 0; i < len; i++) {
      const t = (i + 0.5) / len; let v = 0;
      if (kind === 'up') v = A * Math.sin(Math.PI * t); else if (kind === 'down') v = -A * Math.sin(Math.PI * t);
      else if (kind === 'bump') v = A * Math.sin(2 * Math.PI * t); else if (kind === 'dip') v = -A * Math.sin(2 * Math.PI * t);
      TR.sigma[z + i] = v;
    }
    TR.verN += len;
  }
  function ensureTrack(zMax) {
    while (TR.latN < zMax) pushLat();
    while (TR.verN < zMax) pushVer();
    while (TR.th.length - 1 < zMax) { const i = TR.th.length - 1; TR.th.push(TR.th[i] + TR.kappa[i]); TR.X.push(TR.X[i] + TR.th[i]); TR.E.push(TR.E[i] + TR.sigma[i]); }
  }
  function sm(a, z) { if (z <= 0) return a[0]; const i = Math.floor(z); if (i >= a.length - 1) return a[a.length - 1]; return a[i] + (a[i + 1] - a[i]) * (z - i); }

  /* ---------------- pattern generator ---------------- */
  // Fairness: every row keeps at least one lane that is not a wall, within one lane-change of a free lane in the previous row.
  function freeLanes(lanes) { const f = []; for (let i = 0; i < 3; i++) if (lanes[i] !== 'wall') f.push(i); return f; }
  function fixRow(lanes, gen) {
    if (freeLanes(lanes).length === 0) lanes[rint(3)] = 0;
    let f = freeLanes(lanes);
    if (!f.some(b => gen.lastFree.some(a => Math.abs(a - b) <= 1))) { const a = gen.lastFree[rint(gen.lastFree.length)]; lanes[a] = 0; f = freeLanes(lanes); }
    gen.lastFree = f; return lanes;
  }
  function makePattern(kind, diff, speed, gen) {
    const rows = [], coins = [];
    const gap = () => rnd(0.8, 1.1) * Math.max(8, speed * 0.95);
    switch (kind) {
      case 'mixed': {
        const n = 1 + (RG() < diff * 0.7 ? 1 : 0) + (RG() < diff * 0.4 ? 1 : 0);
        const pObs = 0.22 + 0.3 * diff, wWall = 0.2 + 0.2 * diff;
        for (let r = 0; r < n; r++) {
          const lanes = [0, 0, 0];
          for (let l = 0; l < 3; l++) if (RG() < pObs) { const x = RG(); lanes[l] = x < wWall ? 'wall' : x < wWall + 0.4 ? 'low' : 'bar'; }
          fixRow(lanes, gen); rows.push({ dz: r === 0 ? 0 : gap(), lanes });
        }
        break;
      }
      case 'wallPair': { const lanes = ['wall', 'wall', 'wall']; lanes[rint(3)] = 0; fixRow(lanes, gen); rows.push({ dz: 0, lanes }); break; }
      case 'lowRow': {
        rows.push({ dz: 0, lanes: fixRow(['low', 'low', 'low'], gen) });
        const l = rint(3); for (let i = -3; i <= 3; i++) coins.push({ dz: i * 1.1 + 0.3, lane: l, y: 0.6 + 0.9 * (1 - Math.abs(i) / 3) });
        break;
      }
      case 'barRow': rows.push({ dz: 0, lanes: fixRow(['bar', 'bar', 'bar'], gen) }); break;
      case 'coinLine': { const l = rint(3), n = 5 + rint(6); for (let i = 0; i < n; i++) coins.push({ dz: i * 1.2, lane: l, y: 0.6 }); break; }
      case 'coinArc': {
        const l = rint(3), lanes = [0, 0, 0]; lanes[l] = 'low'; fixRow(lanes, gen); rows.push({ dz: 0, lanes });
        for (let i = -3; i <= 3; i++) coins.push({ dz: i * 1.1 + 0.25, lane: l, y: 0.55 + 0.95 * (1 - Math.abs(i) / 3) });
        break;
      }
    }
    return { rows, coins };
  }
  function spawnAhead() {
    const lim = S.kind === 'level' ? S.len - 14 : 1e12;
    while (S.nextSpawn < S.dist + CFG.viewFar + 10) {
      if (S.nextSpawn > S.len - 30 && S.kind === 'level') { S.nextSpawn = 1e12; break; }
      const sp = baseSpeed(S.nextSpawn) * 1.2;
      const kind = S.nextSpawn < 60 ? 'coinLine' : pick(REALMS[realmAt(S.nextSpawn)].w);
      const p = makePattern(kind, diffAt(S.nextSpawn), sp, S.gen);
      let z = S.nextSpawn, last = z;
      for (const row of p.rows) {
        z += row.dz; last = Math.max(last, z);
        if (z > lim) continue;
        for (let l = 0; l < 3; l++) { const t = row.lanes[l]; if (t) S.obs.push({ z, lane: l, x: LANES[l], type: t }); }
      }
      const base = S.nextSpawn; let maxCoin = base;
      for (const c of p.coins) { const cz = base + 4 + c.dz; maxCoin = Math.max(maxCoin, cz); if (cz > lim) continue; S.gold.push({ z: cz, x: LANES[c.lane], y: c.y, got: false }); S.coinTotal++; }
      S.nextSpawn = Math.max(last, maxCoin) + OB.wall.dep + Math.max(9, sp * 0.95) + rnd(0, 7);
    }
    spawnExtras();
  }
  // vehicle pickups, biome tokens and gems come from their own random streams, so a level looks the same on every phone
  let RXp = Math.random, RXt = Math.random, RXg = Math.random;
  const rr = (g, a, b) => a + g() * (b - a);
  const safeZ = (z, x) => { for (let k = 0; k < 8; k++) { if (!S.obs.some(o => Math.abs(o.x - x) < 0.5 && o.z + 1.2 > z - 1.5 && o.z < z + 1.5)) return z; z += 6; } return z; };
  const pickGap = () => rr(RXp, 450, 800) * (1 - 0.08 * upLv('pfreq'));
  function spawnExtras() {
    const hi = Math.min(S.nextSpawn - 25, S.dist + CFG.viewFar + 30), lim = S.kind === 'level' ? S.len - 40 : 1e12;
    while (S.nextPick < hi) {
      const l = Math.floor(RXp() * 3), z = safeZ(S.nextPick, LANES[l]), r = RXp() * 8; S.nextPick += pickGap(); if (z > lim) continue;
      S.picks.push({ z, x: LANES[l], type: r < 3 ? 'sled' : r < 6 ? 'wings' : 'car', got: false });
    }
    while (S.nextTok < hi) {
      const l = Math.floor(RXt() * 3), z = safeZ(S.nextTok, LANES[l]); S.nextTok += rr(RXt, 160, 300);
      if (S.kind === 'level' || z > lim) continue; S.toks.push({ z, x: LANES[l], realm: realmAt(z), type: 'tok', got: false });
    }
    while (S.kind === 'endless' && S.nextGem < hi) { const l = Math.floor(RXg() * 3), z = safeZ(S.nextGem, LANES[l]); S.nextGem += rr(RXg, 1500, 3000); S.toks.push({ z, x: LANES[l], type: 'gem', got: false }); }
    while (S.lvQ.length && S.lvQ[0].z < hi) { const q = S.lvQ.shift(), x = LANES[q.lane]; S.toks.push({ z: safeZ(q.z, x), x, realm: S.info.realm, type: 'tok', idx: q.idx, got: false }); }
  }
  function simulateGen(n) {            // used by tests: counts unfair rows
    const gen = { lastFree: [0, 1, 2] }; let bad = 0, rows = 0, prev = [0, 1, 2];
    const kinds = ['mixed', 'wallPair', 'lowRow', 'barRow', 'coinLine', 'coinArc'];
    for (let i = 0; i < n; i++) {
      const p = makePattern(kinds[rint(kinds.length)], RG(), rnd(10, 26), gen);
      for (const r of p.rows) { rows++; const f = freeLanes(r.lanes); if (!f.length || !f.some(b => prev.some(a => Math.abs(a - b) <= 1))) bad++; prev = f; }
    }
    return { rows, bad };
  }

  /* ---------------- sound (tiny synth, no files) ---------------- */
  let AC = null;
  function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
  function tone(f0, f1, dur, type = 'square', vol = 0.07, delay = 0) {
    if (save.mute) return; const a = ac(); if (!a) return;
    const t0 = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  const sfx = {
    coin: () => tone(880, 1400, 0.09), jump: () => tone(280, 620, 0.16, 'triangle', 0.09), slide: () => tone(220, 90, 0.2, 'sawtooth', 0.05),
    crash: () => { tone(200, 35, 0.45, 'sawtooth', 0.14); tone(90, 30, 0.5, 'square', 0.1); },
    thunder: () => { tone(110, 38, 1.0, 'sawtooth', 0.12); tone(70, 28, 1.2, 'square', 0.08, 0.05); },
    zap: () => { tone(1800, 160, 0.28, 'sawtooth', 0.12); tone(90, 40, 0.5, 'square', 0.1, 0.03); },
    win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f * 1.01, 0.18, 'square', 0.07, i * 0.12)); },
    ach: () => { tone(660, 990, 0.12, 'triangle', 0.08); tone(990, 1320, 0.18, 'triangle', 0.08, 0.1); }
  };

  /* ---------------- random starts (endless mode) ---------------- */
  const STARTS = {
    plain:  { label: 'Standing start',   w: 4,   dur: 0.3 },
    sling:  { label: 'Slingshot launch', w: 2,   dur: 0 },
    cata:   { label: 'Catapult launch',  w: 1.5, dur: 0 },
    chute:  { label: 'Parachute drop',   w: 2,   dur: 0 },
    rocket: { label: 'Rocket boost',     w: 2,   dur: 2.2 }
  };
  function beginStart(type) {
    S.start = { type, t: 0, done: false }; S.intro = true;
    if (type === 'chute') { S.py = 4.6; S.vy = -2.6; }
  }
  function startMul() {
    const st = S.start; if (!st || st.done) return 1; const t = st.t;
    switch (st.type) {
      case 'sled': return lerp(0.55, 1, Math.min(1, t / 1.2));
      case 'foot': return t < 2.2 ? 0.85 : lerp(0.85, 1, Math.min(1, (t - 2.2) / 0.7));
      case 'sling': return t < 0.6 ? 0 : lerp(1.5, 1, Math.min(1, (t - 0.6) / 1.0));
      case 'cata': return t < 0.6 ? 0 : lerp(1.8, 1, Math.min(1, (t - 0.6) / 1.3));
      case 'rocket': return lerp(1.6, 1, Math.min(1, t / 2.2));
      default: return 1;
    }
  }
  function stepStart(dt) {
    const st = S.start; if (!st || st.done) return; st.t += dt;
    if (st.type === 'chute' && S.py > 0) S.vy = -2.6;
    if ((st.type === 'sling' || st.type === 'cata') && !st.fired && st.t >= 0.6) { st.fired = true; S.py = 0.3; S.vy = st.type === 'sling' ? 12 : 15; sfx.jump(); S.shake = 0.35; }
    if (st.type === 'foot' && st.t >= 2.2 && st.t < 2.9) { S.py = 0.9 * Math.sin(Math.PI * (st.t - 2.2) / 0.7); S.vy = 0; }
    const air = st.type === 'sling' || st.type === 'cata' || st.type === 'chute';
    if ((air && st.t > 0.9 && S.py <= 0.001) || (!air && st.t >= STARTS[st.type].dur)) { st.done = true; S.intro = false; S.py = 0; S.vy = 0; }
  }
  const pickStart = () => { let tot = 0; for (const k in STARTS) tot += STARTS[k].w; let r = Math.random() * tot; for (const k in STARTS) { r -= STARTS[k].w; if (r <= 0) return k; } return 'sled'; };

  /* ---------------- run control ---------------- */
  function hideAll() { ['menu', 'over', 'pause', 'levels', 'ach', 'stats', 'upg'].forEach(id => $(id).classList.add('hidden')); }
  function startRun(kind, lvl) {
    kind = kind || S.kind; lvl = lvl || S.lvl;
    const info = kind === 'level' ? levelInfo(lvl) : null;
    RG = kind === 'level' ? mulberry(1000 + lvl) : Math.random;
    trackInit(kind === 'level' ? mulberry(5000 + lvl) : Math.random, kind === 'level' ? () => info.terr : z => Math.min(1, 0.3 + z / 2500));
    const order = [0, 1, 2]; if (!info) for (let i = 2; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const r0 = info ? info.realm : order[0], stype = info ? null : pickStart(), mul0 = 1 + 0.1 * upLv('engine');
    CFG.viewFar = Math.round(64 * Math.min(1.8, 1 + (mul0 - 1) * 0.7));       // see further when you go faster
    RXp = kind === 'level' ? mulberry(9100 + lvl) : Math.random; RXt = kind === 'level' ? mulberry(9200 + lvl) : Math.random; RXg = Math.random;
    const mask = kind === 'level' ? (save.lvTok[lvl] || 0) : 0;
    Object.assign(S, { order, start: null, intro: false, tacc: 0, mode: 'play', kind, lvl, info, fogBase: info ? info.fog : 14, fogLen: info ? info.fog : 14, wx: info ? info.wx : 0.8, weather: info ? info.weather : pickWeather(r0), wxI: 1, wxNext: null, ltT: 2, ltFlash: 0, bolt: null, thunderT: 0, clouds: [], mul: mul0, mag: upLv('magnet'), shield: upLv('shield'), coinMul: 1 + 0.2 * upLv('coins'), prev: 0, zapT: 0, earned: 0, picks: [], toks: [], veh: null, grace: 0, vm: 0.9, runTok: 0, runGems: 0, airCoins: 0, nextPick: kind === 'level' ? rr(RXp, 300, 450) : rr(RXp, 120, 300), nextTok: rr(RXt, 100, 200), nextGem: rr(RXg, 800, 1500),
      lvQ: info ? [0, 1, 2].filter(i => !((mask >> i) & 1)).map(i => ({ z: info.len * (0.2 + 0.25 * i) + 10, idx: i, lane: (lvl * 2 + i) % 3 })) : [], len: info ? info.len : 1e12, coinTotal: 0, paused: false, dist: 0, vel: 0, coins: 0, laneIdx: 1, px: 0, camX: 0, py: 0, vy: 0, slide: 0, squash: 0,
      obs: [], gold: [], nextSpawn: 20, gen: { lastFree: [0, 1, 2] }, from: r0, to: r0, tr: 1, shake: 0, flash: 0, deadT: 0, finT: 0, lastHit: null, achT: 0, stars: 0, acc: 0 });
    S.speed = baseSpeed(0);
    if (stype) { beginStart(stype); bump('start_' + stype); if (S.weather === 'storm') spawnStormClouds(stype); }
    setTheme(r0); showBanner(kind === 'level' ? `Level ${lvl}` : REALMS[r0].name, kind === 'level' ? info.name : (stype ? STARTS[stype].label : ''));
    hideAll(); $('prog').classList.toggle('hidden', kind !== 'level'); $('bar').style.width = '0%';
    ensureTrack(320); spawnAhead(); ac();
  }
  function die(hit) {
    S.mode = 'dead'; S.deadT = 0; S.shake = 1; S.flash = 1; S.lastHit = hit; sfx.crash();
    try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
    bump('runs'); bump('crashes'); save.runs++; S.earned = Math.round(S.coins * S.coinMul); save.coins += S.earned; bumpMax('bestCoins', S.coins);
    if (S.kind === 'endless') { save.best = Math.max(save.best, Math.floor(S.dist)); bumpMax('bestDist', Math.floor(S.dist)); }
    checkAch(); persist();
  }
  function finishLevel() {
    S.mode = 'finish'; S.finT = 0; sfx.win();
    const ratio = S.coinTotal ? (S.coins - S.airCoins) / S.coinTotal : 1, prevStars = save.lv[S.lvl] || 0;
    S.stars = 1 + (ratio >= 0.5 ? 1 : 0) + (ratio >= 0.85 ? 1 : 0);
    bump('runs'); bump('levelsDone'); save.runs++; S.earned = Math.round(S.coins * S.coinMul); save.coins += S.earned + S.stars * 5; bumpMax('bestCoins', S.coins);
    S.runGems += (prevStars ? 0 : 1) + (S.stars === 3 && prevStars < 3 ? 2 : 0); save.gems += (prevStars ? 0 : 1) + (S.stars === 3 && prevStars < 3 ? 2 : 0);
    save.lv[S.lvl] = Math.max(save.lv[S.lvl] || 0, S.stars);
    save.unlocked = Math.max(save.unlocked, Math.min(CFG.levels, S.lvl + 1));
    checkAch(); persist();
  }
  const IC = (n, c) => `<svg class="i${c ? ' ' + c : ''}"><use href="#i-${n}"/></svg>`;
  const starsHtml = (n, cls) => [0, 1, 2].map(k => `<svg class="st${k < n ? ' on' : ''}" style="--i:${k}"><use href="#i-star"/></svg>`).join('');
  const realmNow = () => S.kind === 'level' ? S.info.realm : (S.tr > 0.5 ? S.to : S.from);
  const setTheme = r => { document.body.className = 't' + r; };
  const CAUSE = { wall: 'Ran into a wall', low: 'Tripped over a barrier', bar: 'Hit the overhead bar' };
  const tile = (v, l) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`;
  function showOver() {
    const win = S.mode === 'finish', lv = S.kind === 'level', ri = realmNow(), R = REALMS[ri];
    setTheme(ri);
    $('oicU').setAttribute('href', '#i-' + R.id); $('orealm').textContent = R.name;
    $('otitle').textContent = win ? `Level ${S.lvl} complete` : R.dieTitle;
    const cause = `<div class="cause">${CAUSE[S.lastHit && S.lastHit.type] || ''}</div>`;
    if (win) $('res').innerHTML = `<div class="stars">${starsHtml(S.stars)}</div><div class="tiles">${tile(S.coins + ' / ' + S.coinTotal, 'Coins')}${tile('+' + (S.stars * 5 + S.earned - S.coins), 'Bonus')}${S.runTok ? tile('+' + S.runTok, TOKN[realmNow()][1]) : ''}${S.runGems ? tile('+' + S.runGems, 'Gems') : ''}</div>`;
    else if (lv) $('res').innerHTML = `${cause}<div class="tiles">${tile(Math.floor(S.dist / S.len * 100) + '%', 'Progress')}${tile(S.earned, 'Coins')}${S.runTok ? tile('+' + S.runTok, 'Tokens') : ''}</div>`;
    else $('res').innerHTML = `${cause}${S.dist > 20 && Math.floor(S.dist) >= save.best ? '<div class="tag">New best</div>' : ''}<div class="tiles">${tile(Math.floor(S.dist) + ' m', 'Distance')}${tile(save.best + ' m', 'Best')}${tile(S.earned, 'Coins')}${S.runTok ? tile('+' + S.runTok, 'Tokens') : ''}${S.runGems ? tile('+' + S.runGems, 'Gems') : ''}${tile(save.coins, 'In your wallet')}</div>`;
    $('next').classList.toggle('hidden', !(win && S.lvl < CFG.levels));
    $('toLevels').classList.toggle('hidden', !lv);
    $('retry').querySelector('span').textContent = lv ? 'Retry level' : 'Run again';
    $('over').classList.remove('hidden');
  }
  function snd() { $('sndU').setAttribute('href', save.mute ? '#i-mute' : '#i-snd'); $('sndL').textContent = save.mute ? 'Sound off' : 'Sound'; }
  function showMenu() {
    persist(); S.mode = 'menu'; S.kind = 'endless'; S.paused = false; RG = Math.random; trackInit(Math.random, () => 0.45); S.dist = 0; S.obs = []; S.gold = []; S.picks = []; S.toks = []; S.veh = null; S.grace = 0; S.vm = 0.9; S.len = 1e12; S.tr = 1; S.fogLen = 14; S.wx = 0.8;
    const r = Math.floor(Math.random() * REALMS.length); S.from = S.to = r; S.weather = pickWeather(r); S.wxI = 1; S.wxNext = null; S.clouds = []; S.bolt = null; S.fogBase = 14; S.menuTod = TOD[['day', 'day', 'dusk', 'night', 'dawn'][Math.floor(Math.random() * 5)]]; setTheme(r);
    const done = Object.keys(save.lv).length;
    $('best').innerHTML = (save.best || done) ? `Best <b>${save.best} m</b> &nbsp;·&nbsp; Levels <b>${done}/${CFG.levels}</b>` : 'Ready when you are';
    $('mCoins').textContent = save.coins; $('mGems').textContent = save.gems; snd();
    hideAll(); $('menu').classList.remove('hidden'); $('prog').classList.add('hidden');
    ['dist', 'coins', 'pbtn', 'speed', 'shd', 'tokc', 'vehc'].forEach(id => $(id).classList.add('hidden'));
    const tot = ALL_LIFETIME().length + 0, got = save.ach.length; $('achCount').textContent = `${got}/${tot}`;
  }
  function showLevels() {
    const grid = $('grid'); grid.textContent = ''; let tot = 0;
    for (let i = 1; i <= CFG.levels; i++) {
      const info = levelInfo(i), locked = i > save.unlocked, s = save.lv[i] || 0; tot += s;
      const c = document.createElement('div'); c.className = `lc r${info.realm}` + (locked ? ' locked' : '') + (i === save.unlocked && !s ? ' cur' : '');
      c.innerHTML = `<div class="n">${i}</div><div class="nm">${info.name}</div><div class="ln">${(info.len / 1000).toFixed(1)} km · ${TODL[info.tod]}</div><div class="stz">${locked ? IC('lock') : starsHtml(s)}</div>${locked ? '' : `<div class="tkz">${[0, 1, 2].map(k => `<i class="${((save.lvTok[i] || 0) >> k) & 1 ? 'on' : ''}"></i>`).join('')}</div>`}`;
      c.onclick = () => startRun('level', i); grid.appendChild(c);
    }
    $('lvStars').textContent = `${tot}/${CFG.levels * 3}`;
    hideAll(); $('levels').classList.remove('hidden');
  }
  const UPG = [
    { id: 'engine', name: 'Engine', icon: 'bolt', max: 10, cost: l => Math.round(60 * Math.pow(1.5, l) / 5) * 5, eff: l => `x${(1 + 0.1 * l).toFixed(1)} speed`, desc: 'A faster start and a much higher top speed.' },
    { id: 'magnet', name: 'Magnet', icon: 'magnet', max: 5, cost: l => Math.round(100 * Math.pow(1.7, l) / 5) * 5, eff: l => l ? `Reach level ${l}` : 'Off', desc: 'Pulls in coins from a wider area.' },
    { id: 'coins', name: 'Coin bonus', icon: 'coin', max: 5, cost: l => Math.round(120 * Math.pow(1.8, l) / 5) * 5, eff: l => `+${l * 20}%`, desc: 'Every run pays out more.' },
    { id: 'vtime', name: 'Vehicle time', icon: 'wings', max: 5, cost: l => Math.round(90 * Math.pow(1.6, l) / 5) * 5, eff: l => `${12 + 2 * l} seconds`, desc: 'Sleds, wings and buggies last longer.' },
    { id: 'pfreq', name: 'Pickup finder', icon: 'sled', max: 5, cost: l => Math.round(110 * Math.pow(1.7, l) / 5) * 5, eff: l => `-${l * 8}% gap`, desc: 'Vehicles show up more often.' },
    { id: 'shield', name: 'Shield', icon: 'shield', max: 3, cost: l => [250, 600, 1400][l], eff: l => l ? `${l} hit${l > 1 ? 's' : ''} per run` : 'None', desc: 'Absorbs crashes. It cannot stop lightning.' }
  ];
  const CURIC = c => c === 'coins' ? ['coin', 'gold'] : c === 'gems' ? ['gem', 'gem'] : [REALMS[c].id, 'tk' + c];
  const curBal = c => c === 'coins' ? save.coins : c === 'gems' ? save.gems : save.tok[c];
  let stTab = 0;
  function buyUpg(id) {
    const u = UPG.find(x => x.id === id), lv = upLv(id); if (lv >= u.max) return;
    const cost = u.cost(lv); if (save.coins < cost) { toast('Not enough coins'); return; }
    save.coins -= cost; save.up[id] = lv + 1; bump('upgrades'); persist(); sfx.ach(); showUpg();
  }
  function buyItem(it) {
    if (owned(it)) { save.eq[it.slot] = it.id; persist(); sfx.coin(); showUpg(); return; }
    if (curBal(it.cur) < it.cost) { toast('Not enough ' + (it.cur === 'coins' ? 'coins' : it.cur === 'gems' ? 'gems' : TOKN[it.cur][1].toLowerCase())); return; }
    if (it.cur === 'coins') save.coins -= it.cost; else if (it.cur === 'gems') save.gems -= it.cost; else save.tok[it.cur] -= it.cost;
    save.own[it.id] = 1; save.eq[it.slot] = it.id; bump('items'); persist(); sfx.ach(); showUpg();
  }
  const STABS = [['up', 'Upgrades', 'bolt'], ['wings', 'Wings', 'wings'], [0, 'Frost', 'frost'], [1, 'Ember', 'ember'], [2, 'Neon', 'neon']];
  function showUpg(tab) {
    if (typeof tab === 'number') stTab = tab;
    const box = $('upgList'); box.textContent = '';
    $('wallet').innerHTML = `<span>${IC('coin', 'gold')}${save.coins}</span><span>${IC('gem', 'gem')}${save.gems}</span>` + [0, 1, 2].map(k => `<span>${IC(REALMS[k].id, 'tk' + k)}${save.tok[k]}</span>`).join('');
    $('stTabs').innerHTML = ''; STABS.forEach((t, i) => { const b = document.createElement('button'); b.className = i === stTab ? 'on' : ''; b.innerHTML = IC(t[2]) + t[1]; b.onclick = () => showUpg(i); $('stTabs').appendChild(b); });
    const key = STABS[stTab][0];
    if (key === 'up') {
      const mul = 1 + 0.1 * upLv('engine'), hero = document.createElement('div'); hero.className = 'hero one';
      hero.innerHTML = tile(`${Math.round(10 * mul * 4)} – ${Math.round(26 * mul * 4)} km/h`, 'Your speed range'); box.appendChild(hero);
      for (const u of UPG) {
        const lv = upLv(u.id), maxed = lv >= u.max, cost = maxed ? 0 : u.cost(lv), can = save.coins >= cost, el = document.createElement('div'); el.className = 'uc';
        el.innerHTML = `<div class="ui">${IC(u.icon)}</div><div class="ub"><div class="un">${u.name}<small>${lv} / ${u.max}</small></div><div class="ud">${u.desc}</div><div class="pips">${Array.from({ length: u.max }, (_, k) => `<i${k < lv ? ' class="on"' : ''}></i>`).join('')}</div><div class="ue">${u.eff(lv)}${maxed ? '' : ' → ' + u.eff(lv + 1)}</div></div>` +
          `<button class="btn buy ${maxed ? 'max' : can ? '' : 'no'}">${maxed ? 'Max' : `<span>${cost}</span>${IC('coin', 'gold')}`}</button>`;
        el.querySelector('.buy').onclick = () => buyUpg(u.id); box.appendChild(el);
      }
    } else {
      const list = key === 'wings' ? ITEMS.filter(i => i.slot === 'wings') : ITEMS.filter(i => i.page === key);
      if (typeof key === 'number') { const n = document.createElement('div'); n.className = 'snote'; n.textContent = `${TOKN[key][1]} drop only in the ${REALMS[key].name} (endless runs and its levels). Levels give 3 one-time pickups each.`; box.appendChild(n); }
      for (const it of list) {
        const own = owned(it), on = save.eq[it.slot] === it.id, ci = CURIC(it.cur), can = curBal(it.cur) >= it.cost, el = document.createElement('div'); el.className = 'uc';
        const col = it.c[0], g2 = it.c[1] || it.c[0];
        el.innerHTML = `<div class="ui sw" style="background:linear-gradient(135deg,${css(col)},${css(g2)})">${IC(it.slot === 'wings' ? 'wings' : it.slot === 'sled' ? 'sled' : 'star')}</div><div class="ub"><div class="un">${it.name}</div><div class="ud">${{ wings: 'Wing design', sled: 'Sled skin', outfit: 'Runner outfit' }[it.slot]}</div></div>` +
          `<button class="btn buy ${on ? 'max' : own ? 'eq' : can ? '' : 'no'}">${on ? 'Equipped' : own ? 'Equip' : `<span>${it.cost}</span>${IC(ci[0], ci[1])}`}</button>`;
        el.querySelector('.buy').onclick = () => buyItem(it); box.appendChild(el);
      }
    }
    hideAll(); $('upg').classList.remove('hidden');
  }
  function grant(a, list) {
    list.push(a.id); save.coins += a.bonus; const gm = list === save.day.done ? 1 : list === save.week.done ? 3 : a.id[0] === 'h' ? 3 : 0; save.gems += gm; sfx.ach(); toast(a.name, '+' + a.bonus + ' coins' + (gm ? ' +' + gm + ' gem' + (gm > 1 ? 's' : '') : ''));
  }
  function checkAch() {
    ensurePeriods(); let changed = false;
    for (const a of ALL_LIFETIME()) if (!save.ach.includes(a.id) && statVal(a.stat) >= a.goal) { grant(a, save.ach); changed = true; }
    for (const a of save.day.tasks) if (!save.day.done.includes(a.id) && statVal(a.stat, 'day') >= a.goal) { grant(a, save.day.done); changed = true; }
    for (const a of save.week.tasks) if (!save.week.done.includes(a.id) && statVal(a.stat, 'week') >= a.goal) { grant(a, save.week.done); changed = true; }
    if (changed) persist();
  }
  let toastT = 0, bannerTO = 0;
  function toast(t, bonus) { const el = $('toast'); el.innerHTML = IC('star') + '<span></span>'; el.lastChild.textContent = bonus == null ? t : typeof bonus === 'string' ? t + '  ' + bonus : t + '  +' + bonus + ' coins'; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); }
  function showBanner(t, sub) { const b = $('banner'); b.textContent = t; if (sub) { const sm2 = document.createElement('small'); sm2.textContent = sub; b.appendChild(document.createElement('br')); b.appendChild(sm2); } b.classList.add('show'); clearTimeout(bannerTO); bannerTO = setTimeout(() => b.classList.remove('show'), 2400); }
  function setPause(on) {
    if (on && (S.mode === 'play')) { setTheme(realmNow()); S.paused = true; $('pause').classList.remove('hidden'); }
    else if (!on) { S.paused = false; $('pause').classList.add('hidden'); }
  }

  /* ---------------- input ---------------- */
  const act = {
    left() { if (S.mode === 'play' && !S.paused && S.laneIdx > 0) { S.laneIdx--; bump('lanes'); } },
    right() { if (S.mode === 'play' && !S.paused && S.laneIdx < 2) { S.laneIdx++; bump('lanes'); } },
    jump() { if (S.mode !== 'play' || S.paused || S.intro || (S.veh && S.veh.type === 'wings')) return; if (S.py <= 0.001) { S.vy = CFG.jumpV; S.slide = 0; sfx.jump(); bump('jumps'); } },
    slide() { if (S.mode !== 'play' || S.paused || S.intro || (S.veh && S.veh.type === 'wings')) return; if (S.py > 0.001) S.vy = CFG.fastFall; else { S.slide = CFG.slideTime; sfx.slide(); bump('slides'); } }
  };
  addEventListener('keydown', e => {
    const k = e.key; ac();
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') act.left();
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') act.right();
    else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') act.jump();
    else if (k === 'ArrowDown' || k === 's' || k === 'S') act.slide();
    else if (k === 'Escape' || k === 'p' || k === 'P') setPause(!S.paused);
    else if (k === 'Enter') { if (S.mode === 'menu') startRun('endless', 0); else if ((S.mode === 'dead' || S.mode === 'finish') && S.deadT + S.finT > 0.7) startRun(); }
    else return;
    e.preventDefault();
  });
  let g = null;
  cv.addEventListener('pointerdown', e => { ac(); if (S.paused) return; g = { x: e.clientX, y: e.clientY, done: false }; });
  cv.addEventListener('pointermove', e => {
    if (!g || g.done) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, T = 26;
    if (Math.abs(dx) < T && Math.abs(dy) < T) return;
    g.done = true;
    if (Math.abs(dx) > Math.abs(dy)) (dx > 0 ? act.right : act.left)(); else (dy < 0 ? act.jump : act.slide)();
  });
  ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { g = null; }));
  let achTab = 'daily';
  const TABS = [['daily', 'Daily'], ['weekly', 'Weekly'], ['regular', 'Regular'], ['hard', 'Hard'], ['thematic', 'Thematic']];
  function showAch(tab) {
    ensurePeriods(); achTab = tab || achTab;
    const tabs = $('achTabs'); tabs.textContent = '';
    for (const [k, label] of TABS) { const b = document.createElement('button'); b.textContent = label; if (k === achTab) b.className = 'on'; b.onclick = () => showAch(k); tabs.appendChild(b); }
    const lists = { daily: [save.day.tasks, save.day.done, 'day'], weekly: [save.week.tasks, save.week.done, 'week'], regular: [REGULAR, save.ach, ''], hard: [HARD, save.ach, ''], thematic: [THEMATIC, save.ach, ''] };
    const [items, done, scope] = lists[achTab];
    $('achNote').textContent = { daily: 'New tasks every day (at midnight).', weekly: 'New tasks every Monday.', regular: 'Easy goals to get you going.', hard: 'Long-term challenges.', thematic: 'Special themed goals.' }[achTab];
    const box = $('achList'); box.textContent = '';
    if (!items.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Nothing here yet. This category is reserved for achievements you design yourself.'; box.appendChild(e); }
    for (const a of items) {
      const v = Math.min(a.goal, statVal(a.stat, scope)), ok = done.includes(a.id), el = document.createElement('div'); el.className = 'ai' + (ok ? ' done' : '');
      el.innerHTML = `<div class="at"><b>${ok ? IC('check') : ''}${a.name}</b><span>+${a.bonus}${IC('coin')}</span></div><div class="ad">${a.desc || ''}${a.desc ? ' · ' : ''}${ok ? 'Done' : v + ' / ' + a.goal}</div><div class="ab"><i style="width:${(ok ? 100 : v / a.goal * 100).toFixed(0)}%"></i></div>`;
      box.appendChild(el);
    }
    hideAll(); $('ach').classList.remove('hidden');
  }
  const fmtTime = n => { const h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60); return h ? `${h} h ${m} min` : `${m} min ${Math.floor(n % 60)} s`; };
  const nf = n => Math.round(n || 0).toLocaleString('en-US');
  function showStats() {
    const st = save.st, mx = save.mx, lv = Object.keys(save.lv).length, stars = Object.values(save.lv).reduce((a, b) => a + b, 0), total = ALL_LIFETIME().length;
    // Add a row here whenever a new stat exists (e.g. distance flown) — it will show up automatically.
    const groups = [
      ['Runs', [['Runs played', nf(st.runs)], ['Crashes', nf(st.crashes)], ['Time played', fmtTime(st.time || 0)], ['Best endless run', nf(save.best) + ' m'], ['Most coins in one run', nf(mx.bestCoins)]]],
      ['Distance', [['Total distance', ((st.dist || 0) / 1000).toFixed(1) + ' km']].concat(REALMS.map(r => [r.name, ((st['dist_' + r.id] || 0) / 1000).toFixed(1) + ' km']))],
      ['Moves', [['Jumps', nf(st.jumps)], ['Slides', nf(st.slides)], ['Lane changes', nf(st.lanes)], ['Lightning strikes', nf(st.zaps)]]],
      ['Coins', [['Collected in total', nf(st.coins)], ['In your wallet', nf(save.coins)]]],
      ['Obstacles passed', [['All obstacles', nf(st.passed)], ['Barriers jumped', nf(st.pass_low)], ['Bars slid under', nf(st.pass_bar)], ['Walls dodged', nf(st.pass_wall)]]],
      ['Progress', [['Levels finished', `${lv} / ${CFG.levels}`], ['Level stars', `${stars} / ${CFG.levels * 3}`], ['Level finishes (all)', nf(st.levelsDone)], ['Achievements', `${save.ach.length} / ${total}`]]],
      ['Pickups', [['Sleds picked up', nf(st.pk_sled)], ['Wings picked up', nf(st.pk_wings)], ['Buggies picked up', nf(st.pk_car)], ['Obstacles smashed', nf(st.smash)], ['Gems found', nf(st.gems)], ['Ice crystals', nf(st.tok_frost)], ['Ember cores', nf(st.tok_ember)], ['Neon chips', nf(st.tok_neon)], ['Items bought', nf(st.items)]]],
      ['Endless starts', Object.keys(STARTS).map(k => [STARTS[k].label, nf(st['start_' + k])])]
    ];
    const box = $('statsList'); box.textContent = '';
    const hero = document.createElement('div'); hero.className = 'hero';
    hero.innerHTML = tile(((st.dist || 0) / 1000).toFixed(1) + ' km', 'Distance') + tile(nf(st.runs), 'Runs') + tile(fmtTime(st.time || 0).replace(' min', 'm').replace(' h ', 'h '), 'Time played');
    box.appendChild(hero);
    for (const [title, rows] of groups) {
      const sg = document.createElement('div'); sg.className = 'sg';
      const h = document.createElement('div'); h.className = 'sh'; h.textContent = title; sg.appendChild(h);
      for (const [l, v] of rows) { const r = document.createElement('div'); r.className = 'srow'; const a = document.createElement('span'), b = document.createElement('b'); a.textContent = l; b.textContent = v; r.appendChild(a); r.appendChild(b); sg.appendChild(r); }
      box.appendChild(sg);
    }
    hideAll(); $('stats').classList.remove('hidden');
  }
  $('bStats').onclick = showStats; $('statsBack').onclick = showMenu;
  $('bAch').onclick = () => showAch(); $('achBack').onclick = showMenu;
  $('bEndless').onclick = () => startRun('endless', 0);
  $('bLevels').onclick = showLevels; $('lvBack').onclick = showMenu; $('bUpg').onclick = showUpg; $('upBack').onclick = showMenu;
  $('bSound').onclick = () => { save.mute = !save.mute; persist(); snd(); if (!save.mute) sfx.coin(); };
  $('retry').onclick = () => startRun(); $('next').onclick = () => startRun('level', S.lvl + 1);
  $('toLevels').onclick = showLevels; $('tomenu').onclick = showMenu;
  $('pbtn').onclick = () => setPause(true); $('resume').onclick = () => setPause(false); $('quit').onclick = () => { setPause(false); showMenu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { setPause(true); persist(); } });

  /* ---------------- vehicles (pickups on the road) ---------------- */
  const VEH = { sled: { name: 'Sled', mul: 1.3 }, wings: { name: 'Wings', mul: 1.15 }, car: { name: 'Buggy', mul: 1.2 } };
  function startVeh(type) {
    const dur = 12 + 2 * upLv('vtime'); S.veh = { type, t: dur, max: dur }; S.grace = 0; S.slide = 0; bump('pk_' + type); sfx.ach();
    showBanner(VEH[type].name + '!', Math.round(dur) + ' seconds');
    if (type === 'wings') spawnAirTrail(dur);
  }
  function endVeh(broken) {
    S.veh = null; S.grace = 1.6;
    if (broken) { S.flash = 0.5; S.shake = 0.5; sfx.crash(); showBanner('Vehicle lost', 'Keep running!'); try { navigator.vibrate && navigator.vibrate(40); } catch (e) {} }
  }
  function spawnAirTrail(dur) {                       // a trail of coins (and, in a storm, clouds) high above the road
    const n = Math.floor(S.speed * 1.15 * dur * 0.85 / 3.2), z0 = S.dist + 12;
    for (let k = 0; k < n; k++) { const lane = 1 + Math.round(Math.sin(k * 0.3 + Math.random() * 0.01)); S.gold.push({ z: z0 + k * 3.2, x: LANES[clamp(lane, 0, 2)], y: 2.1, got: false, air: true }); }
    if (S.weather === 'storm') for (let k = 3; k < n; k += 9 + Math.floor(Math.random() * 5)) S.clouds.push({ x: LANES[Math.floor(Math.random() * 3)], y: 2.4, z: z0 + k * 3.2, hit: false, ph: Math.random() * 6 });
  }

  /* ---------------- weather, lightning, storm clouds ---------------- */
  function spawnStormClouds(type) {                  // storm clouds waiting in the flight path of an airborne start
    const lane = () => Math.random() < 0.6 ? 0 : (Math.random() < 0.5 ? -1 : 1);
    ({ sling: [[9, 2.0]], cata: [[14, 3.3]], chute: [[9, 3.4], [18, 1.4]] }[type] || []).forEach(([dz, y]) => S.clouds.push({ x: lane(), y, z: S.dist + dz, hit: false, ph: Math.random() * 6 }));
  }
  function strikeFar() {                             // harmless lightning in the distance
    const x0 = W * (0.1 + Math.random() * 0.8), endY = horizon * (0.7 + Math.random() * 0.3), pts = [x0, -10]; let x = x0, y = -10;
    while (y < endY) { y += 22 + Math.random() * 26; x += (Math.random() - 0.5) * 46; pts.push(x, Math.min(y, endY)); }
    S.bolt = { pts, life: 0.32, max: 0.32 }; S.ltFlash = 1; S.thunderT = 0.25 + Math.random() * 0.9;
  }
  function zap(c) {                                  // a real strike: you flew into a storm cloud
    const d = Math.max(dOf(c.z), 1.5), x0 = PX(c.x, d, ox(c.z)), y0 = PY(c.y, d, oe(c.z)), x1 = PX(S.px, CFG.playerD, 0), y1 = PY(S.py + 0.6, CFG.playerD, 0), pts = [x0, y0];
    for (let i = 1; i < 6; i++) pts.push(lerp(x0, x1, i / 6) + (Math.random() - 0.5) * 36, lerp(y0, y1, i / 6) + (Math.random() - 0.5) * 18);
    pts.push(x1, y1);
    S.bolt = { pts, life: 0.45, max: 0.45 }; S.ltFlash = 1; S.zapT = 0.9; S.shake = 0.7; S.flash = 0.7; sfx.zap();
    try { navigator.vibrate && navigator.vibrate(80); } catch (e) {}
    bump('zaps'); showBanner('Struck by lightning!', 'Zzzap!'); checkAch();
  }
  function stepWeather(dt) {
    if (S.wxNext) { S.wxI -= dt * 0.9; if (S.wxI <= 0) { S.wxI = 0; S.weather = S.wxNext; S.wxNext = null; } } else S.wxI = Math.min(1, S.wxI + dt * 0.5);
    S.ltFlash = Math.max(0, S.ltFlash - dt * 3.5); S.zapT = Math.max(0, S.zapT - dt);
    if (S.bolt) { S.bolt.life -= dt; if (S.bolt.life <= 0) S.bolt = null; }
    if (S.weather === 'storm' && S.wxI > 0.5) { S.ltT -= dt; if (S.ltT <= 0) { S.ltT = 2.2 + Math.random() * 4.5; strikeFar(); } }
    if (S.thunderT > 0) { S.thunderT -= dt; if (S.thunderT <= 0 && S.mode !== 'menu') sfx.thunder(); }
  }

  /* ---------------- update ---------------- */
  function update(dt) {
    S.t += dt; stepWeather(dt);
    S.shake = Math.max(0, S.shake - dt * 2.5); S.flash = Math.max(0, S.flash - dt * 3);
    if (S.mode === 'menu') { S.dist += 7 * dt; S.camX = Math.sin(S.t * 0.5) * 0.6; ensureTrack(S.dist + 300); return; }
    if (S.mode === 'dead') { S.deadT += dt; S.speed = Math.max(0, S.speed - 40 * dt); S.dist += S.speed * dt; if (S.deadT > 0.7 && $('over').classList.contains('hidden')) showOver(); return; }
    if (S.mode === 'finish') { S.finT += dt; S.speed = Math.max(0, S.speed - 9 * dt); S.dist += S.speed * dt; S.camX += (S.px * 0.55 - S.camX) * Math.min(1, dt * 6); S.px += (0 - S.px) * Math.min(1, dt * 3); if (S.finT > 1.5 && $('over').classList.contains('hidden')) showOver(); return; }

    S.speed = baseSpeed(S.dist);
    S.vm += ((S.veh ? VEH[S.veh.type].mul : 0.9) - S.vm) * Math.min(1, dt * 3);
    ensureTrack(S.dist + 300);
    const slope = sm(TR.sigma, S.dist);
    S.vel = S.speed * clamp(1 - CFG.hillSpeedK * slope, 0.75, 1.3) * startMul() * (S.zapT > 0 ? 0.55 : 1) * S.vm;
    S.prev = S.dist; S.dist += S.vel * dt;
    S.acc += S.vel * dt; if (S.acc >= 1) { const n = Math.floor(S.acc); S.acc -= n; bump('dist', n); bump('dist_' + REALMS[realmAt(S.dist)].id, n); }

    const tx = LANES[S.laneIdx]; S.px += (tx - S.px) * Math.min(1, dt * 14);
    S.camX += (S.px * 0.55 - S.camX) * Math.min(1, dt * 6);
    if (S.py > 0 || S.vy > 0) { S.vy -= CFG.gravity * dt; S.py += S.vy * dt; if (S.py <= 0) { S.py = 0; S.vy = 0; S.squash = 1; } }
    S.squash = Math.max(0, S.squash - dt * 5);
    if (S.veh) {
      S.veh.t -= dt; if (S.veh.type === 'wings') { S.py += (1.9 + 0.1 * Math.sin(S.t * 3) - S.py) * Math.min(1, dt * 4); S.vy = 0; S.slide = 0; }
      if (S.veh.t <= 0) endVeh(false);
    }
    S.grace = Math.max(0, S.grace - dt);
    if (S.slide > 0) S.slide = Math.max(0, S.slide - dt);
    stepStart(dt);
    S.tacc += dt; if (S.tacc >= 1) { const n = Math.floor(S.tacc); S.tacc -= n; bump('time', n); }

    if (S.kind === 'endless') {
      const ri = realmAt(S.dist);
      if (ri !== S.to) { S.from = S.to; S.to = ri; S.tr = 0; S.wxNext = pickWeather(ri); showBanner(REALMS[ri].name); }
      S.tr = Math.min(1, S.tr + dt / 2.2);
    }

    spawnAhead();
    for (let i = S.obs.length - 1; i >= 0; i--) if (S.obs[i].z + OB[S.obs[i].type].dep < S.dist - 8) S.obs.splice(i, 1);
    for (let i = S.gold.length - 1; i >= 0; i--) if (S.gold[i].z < S.dist - 8) S.gold.splice(i, 1);

    const bot = S.py, h = S.slide > 0 ? CFG.slideH : CFG.standH, top = bot + h;
    for (const o of S.obs) {
      const d = OB[o.type];
      if (!o.passed && o.z + d.dep < S.dist - CFG.halfZ) { o.passed = true; bump('passed'); bump('pass_' + o.type); }
      if (o.z > S.dist + CFG.halfZ || o.z + d.dep < Math.min(S.dist, S.prev) - CFG.halfZ) continue;
      if (Math.abs(o.x - S.px) > d.w / 2 + CFG.halfX * 0.55) continue;
      if (bot < d.y1 - 0.02 && top > d.y0 + 0.02) {
        if (S.grace > 0 || (S.veh && S.veh.type === 'wings')) continue;
        if (S.veh && S.veh.type === 'car') { o.z = -1e6; o.passed = true; S.shake = 0.3; sfx.crash(); bump('smash'); continue; }
        if (S.veh) { endVeh(true); o.z = -1e6; o.passed = true; continue; }
        if (S.shield > 0) { S.shield--; o.z = -1e6; o.passed = true; S.flash = 0.5; S.shake = 0.4; sfx.crash(); showBanner('Shield used', S.shield + ' left'); continue; }
        die({ type: o.type, lane: o.lane }); return;
      }
    }
    for (const c of S.gold) {
      const mg = S.mag || 0, rz = 0.6 + 0.5 * mg;
      if (c.got || c.z > S.dist + rz || c.z < S.prev - rz || Math.abs(c.x - S.px) > 0.55 + 0.2 * mg) continue;
      if (c.y >= bot - 0.35 - 0.25 * mg && c.y <= top + 0.35 + 0.25 * mg) { c.got = true; S.coins += CFG.coinValue; if (c.air) S.airCoins++; sfx.coin(); bump('coins'); }
    }
    for (const p of S.picks) if (!p.got && p.z <= S.dist + 0.9 && p.z >= S.prev - 0.9 && Math.abs(p.x - S.px) < 0.7 && S.py < 1.8) { p.got = true; startVeh(p.type); }
    for (const t of S.toks) {
      if (t.got || t.z > S.dist + 0.9 || t.z < S.prev - 0.9 || Math.abs(t.x - S.px) > 0.7 || S.py > 1.6) continue;
      t.got = true;
      if (t.type === 'gem') { save.gems++; S.runGems++; bump('gems'); sfx.ach(); toast('Gem found!'); }
      else { save.tok[t.realm]++; S.runTok++; bump('tok_' + REALMS[t.realm].id); if (t.idx != null) save.lvTok[S.lvl] = (save.lvTok[S.lvl] || 0) | (1 << t.idx); sfx.coin(); }
      persist();
    }
    S.picks = S.picks.filter(p => p.z > S.dist - 10); S.toks = S.toks.filter(t => t.z > S.dist - 10);
    for (const c of S.clouds) if (!c.hit && c.z <= S.dist + 1.4 && c.z >= S.prev - 1.4 && Math.abs(c.x - S.px) < 1.0 && Math.abs(c.y - (S.py + 0.6)) < 1.0) { c.hit = true; zap(c); }
    if (S.clouds.length) S.clouds = S.clouds.filter(c => c.z > S.dist - 10);
    S.achT += dt; if (S.achT > 1) { S.achT = 0; checkAch(); }
    if (S.kind === 'level') { $('bar').style.width = Math.min(100, S.dist / S.len * 100).toFixed(1) + '%'; if (S.dist >= S.len) finishLevel(); }
    const dEl = $('distv'), cEl = $('coinv'), dTxt = S.kind === 'level' ? 'Level ' + S.lvl : Math.floor(S.dist) + ' m', cTxt = String(S.coins);
    if (dEl.textContent !== dTxt) dEl.textContent = dTxt;
    if (cEl.textContent !== cTxt) cEl.textContent = cTxt;
    ['dist', 'coins', 'pbtn', 'speed'].forEach(id => $(id).classList.remove('hidden'));
    $('shd').classList.toggle('hidden', !(S.shield > 0)); $('shdv').textContent = S.shield;
    const rt = realmAt(S.dist); $('tokc').classList.toggle('hidden', !(S.runTok > 0)); if (S.runTok) { $('tokv').textContent = S.runTok; $('tokU').setAttribute('href', '#i-' + REALMS[rt].id); }
    $('vehc').classList.toggle('hidden', !S.veh); if (S.veh) { $('vehU').setAttribute('href', '#i-' + (S.veh.type === 'car' ? 'car' : S.veh.type)); $('vfill').style.width = (S.veh.t / S.veh.max * 100).toFixed(0) + '%'; $('vehc').classList.toggle('low', S.veh.t < 3); }
    const kmh = Math.round(S.vel * 4), sp = $('spv');
    if (sp.textContent !== String(kmh)) { sp.textContent = kmh; const f = clamp((S.vel / (S.mul || 1) - 8) / 26, 0, 1), bar = $('spbar'); bar.style.width = (f * 100).toFixed(0) + '%'; bar.style.background = f < 0.5 ? '#7ee081' : f < 0.8 ? '#ffd84d' : '#ff7a3d'; }
  }

  /* ---------------- rendering ---------------- */
  let W = 0, H = 0, dpr = 1, horizon = 0, K = 1, camH = 4, cx = 0;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    horizon = H * 0.30; cx = W / 2;
    const Weff = Math.min(W, H * 0.62);
    K = 0.25 * Weff * CFG.playerD;
    camH = (H * 0.80 - horizon) * CFG.playerD / K;
  }
  addEventListener('resize', resize); resize();

  // per-frame frame-of-reference (set in render)
  let P = 0, Xp = 0, thp = 0, Ep = 0;
  const ox = z => sm(TR.X, z) - Xp - thp * (z - P);       // sideways offset of the road centre at distance z
  const oe = z => sm(TR.E, z) - Ep;                       // height of the road at distance z
  const PX = (x, d, o) => cx + (x + o - S.camX) * K / d;
  const PY = (y, d, e) => horizon + (camH - (y + e)) * K / d;
  const dOf = z => z - P + CFG.playerD;
  // lw > 0 strokes the shape in its own colour with round joins = softly rounded corners
  function poly(p, fill, lw) { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fill(); if (lw >= 1) { ctx.strokeStyle = fill; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); } }
  // prism standing on the road between road-distances zn..zf
  function box(x0, x1, y0, y1, zn, zf, col, rr = 0.06) {
    let dn = dOf(zn), df = dOf(zf); dn = Math.max(dn, 0.8); if (df <= dn) return;
    const on = ox(zn), of = ox(zf), en = oe(zn), ef = oe(zf), lw = rr * 2 * K / ((dn + df) / 2);
    const nx = x => PX(x, dn, on), fx = x => PX(x, df, of), ny = y => PY(y, dn, en), fy = y => PY(y, df, ef);
    if (x0 + on > S.camX) poly([nx(x0), ny(y0), fx(x0), fy(y0), fx(x0), fy(y1), nx(x0), ny(y1)], css(col, 0.68), lw);
    if (x1 + on < S.camX) poly([nx(x1), ny(y0), fx(x1), fy(y0), fx(x1), fy(y1), nx(x1), ny(y1)], css(col, 0.68), lw);
    if (y1 + en < camH) poly([nx(x0), ny(y1), nx(x1), ny(y1), fx(x1), fy(y1), fx(x0), fy(y1)], css(col, 1.2), lw);
    poly([nx(x0), ny(y0), nx(x1), ny(y0), nx(x1), ny(y1), nx(x0), ny(y1)], css(col, 1), lw);
  }
  const fogA = d => clamp((CFG.playerD + CFG.viewFar - d) / (S.fogLen || 14), 0, 1);

  const hf = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };   // stable pseudo-random 0..1
  const ICE = [176, 224, 246];
  function drawDecor(kind, z, x, size, ph, C, ri) {
    const d = dOf(z), s = K / d * size, gx = PX(x, d, ox(z)), gy = PY(0, d, oe(z)), t = S.t;
    const T = (pts, col, f = 1, a = 1) => { ctx.fillStyle = css(col, f, a); ctx.beginPath(); for (let i = 0; i < pts.length; i += 2) { const px = gx + pts[i] * s, py = gy - pts[i + 1] * s; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.fill(); if (a === 1 && s > 8) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(1, 0.07 * s); ctx.lineJoin = 'round'; ctx.stroke(); } };
    switch (kind) {
      case 'pine':
        T([-0.12, 0, 0.12, 0, 0.12, 0.5, -0.12, 0.5], C.wall);
        for (let i = 0; i < 3; i++) { const b = 0.4 + i * 0.75, w = 0.95 - i * 0.2, tp = b + 1.05; T([-w, b, 0, b, 0, tp], C.deco2, 1.05); T([0, b, w, b, 0, tp], C.deco, 0.9); T([-w * 0.45, b + 0.62, 0, b + 0.62, 0, tp], [255, 255, 255], 1, 0.7); }
        break;
      case 'rock': case 'boulder': {
        const big = kind === 'boulder', col = big ? C.wall : C.deco, f = big ? 1.5 : 1;
        T([-0.7, 0, -0.45, 0.5, 0.05, 0.8, 0, 0], col, 1.15 * f); T([0, 0, 0.05, 0.8, 0.6, 0.4, 0.75, 0], col, 0.8 * f);
        if (kind === 'rock' && ri === 0) T([-0.45, 0.5, 0.05, 0.8, 0.3, 0.6, -0.1, 0.46], [255, 255, 255], 1, 0.9);
        if (big) T([-0.05, 0.12, 0.04, 0.5, 0.1, 0.5, 0.02, 0.1], [255, 150, 50], 1, 0.55 + 0.4 * Math.sin(t * 3 + ph));
        break;
      }
      case 'glacier':
        T([-0.5, 0, 0.5, 0, 0.4, 1.7, -0.3, 1.9], ICE, 1, 0.95); T([0.5, 0, 0.82, 0.2, 0.66, 1.45, 0.4, 1.7], ICE, 0.78); T([-0.3, 1.9, 0.4, 1.7, 0.66, 1.45, -0.05, 1.62], ICE, 1.12);
        T([-0.28, 0.15, -0.16, 0.15, -0.1, 1.65, -0.2, 1.78], [255, 255, 255], 1, 0.5);
        break;
      case 'spike':
        T([-0.45, 0, -0.2, 0, -0.35, 0.9], ICE, 0.95); T([-0.15, 0, 0.2, 0, 0, 1.5], ICE, 1.1); T([0, 0, 0.2, 0, 0, 1.5], ICE, 0.8); T([0.25, 0, 0.5, 0, 0.4, 0.8], ICE, 0.9);
        break;
      case 'drift':
        T([-1, 0, -0.5, 0.3, 0, 0.4, 0, 0], C.g1, 0.97); T([0, 0, 0, 0.4, 0.6, 0.28, 1.1, 0], C.g1, 0.84);
        break;
      case 'penguin': {
        const sw = Math.sin(t * 5 + ph) * 0.07, by = Math.max(0, Math.sin(t * 5 + ph)) * 0.05, y = v => v + by, X2 = (xx, v) => xx + sw * v;
        T([-0.2, 0, -0.02, 0, -0.1, 0.08, -0.22, 0.05], [255, 150, 40]); T([0.02, 0, 0.2, 0, 0.22, 0.05, 0.1, 0.08], [255, 150, 40]);
        T([-0.22, y(0.05), 0.22, y(0.05), X2(0.17, 0.7), y(0.7), X2(-0.17, 0.7), y(0.7)], [32, 40, 58]);
        T([-0.12, y(0.08), 0.12, y(0.08), X2(0.09, 0.55), y(0.55), X2(-0.09, 0.55), y(0.55)], [248, 248, 250]);
        T([X2(-0.15, 0.7), y(0.7), X2(0.15, 0.7), y(0.7), X2(0.12, 0.95), y(0.95), X2(-0.12, 0.95), y(0.95)], [32, 40, 58]);
        T([X2(0.12, 0.82), y(0.82), X2(0.3, 0.77), y(0.77), X2(0.12, 0.74), y(0.74)], [255, 150, 40]);
        break;
      }
      case 'pillar': {
        const w = 0.45, hgt = 3.2;
        T([-w, 0, 0, 0, 0, hgt, -w, hgt], C.deco2); T([0, 0, w, 0, w, hgt, 0, hgt], C.deco, 0.8); T([-w, hgt, 0, hgt + 0.25, w, hgt, 0, hgt - 0.2], C.deco2, 1.25);
        break;
      }
      case 'cactus': {
        const g = [70, 130, 72];
        T([-0.12, 0, 0.12, 0, 0.12, 1.3, -0.12, 1.3], g); T([0, 0, 0.12, 0, 0.12, 1.3, 0, 1.3], g, 0.78); T([-0.12, 1.3, 0.12, 1.3, 0, 1.46], g, 1.15);
        T([-0.12, 0.5, -0.42, 0.5, -0.42, 0.98, -0.3, 0.98, -0.3, 0.62, -0.12, 0.62], g, 0.95); T([0.12, 0.7, 0.42, 0.7, 0.42, 1.12, 0.3, 1.12, 0.3, 0.82, 0.12, 0.82], g, 0.85);
        break;
      }
      case 'deadtree': {
        const w = [60, 40, 32];
        T([-0.1, 0, 0.1, 0, 0.06, 1.4, -0.06, 1.4], w); T([0.03, 0.8, 0.5, 1.2, 0.45, 1.28, 0, 0.95], w, 1.1); T([-0.03, 1.0, -0.45, 1.5, -0.4, 1.58, 0, 1.2], w, 1.1); T([0, 1.3, 0.2, 1.8, 0.12, 1.8], w, 0.9);
        break;
      }
      case 'mesa':
        T([-1, 0, 1, 0, 0.8, 1.6, -0.8, 1.6], C.deco, 0.95); T([-0.96, 0.4, 0.96, 0.4, 0.93, 0.56, -0.93, 0.56], C.deco2, 1.1); T([-0.88, 0.98, 0.88, 0.98, 0.85, 1.12, -0.85, 1.12], C.deco2, 1.1);
        T([-0.8, 1.6, 0.8, 1.6, 0.62, 1.76, -0.62, 1.76], C.deco2, 1.25);
        break;
      case 'lizard': {
        const w = Math.sin(t * 7 + ph) * 0.07, g = [136, 160, 78];
        T([-0.3, 0.02, -0.65, 0.02 + w, -0.3, 0.12], g, 0.85); T([-0.3, 0, 0.25, 0, 0.28, 0.12, -0.28, 0.14], g); T([0.25, 0, 0.44, 0.02, 0.42, 0.12, 0.25, 0.12], g, 1.1);
        T([-0.15, 0, -0.1, 0, -0.14, -0.03], g, 0.7); T([0.1, 0, 0.16, 0, 0.12, -0.03], g, 0.7);
        break;
      }
      case 'crystal': {
        const w = 0.55, hg = 2.6;
        T([0, hg, -w, hg * 0.45, 0, 0], C.deco, 1.1); T([0, hg, w, hg * 0.45, 0, 0], C.deco2, 0.85); T([0, hg, -w, hg * 0.45, 0, hg * 0.4], C.deco2, 1.2);
        break;
      }
      case 'cube': {
        const bob = 1.3 + Math.sin(t * 1.6 + ph) * 0.25, h = 0.34, o = 0.13;
        ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(gx, gy, 0.35 * s, 0.07 * s, 0, 0, 7); ctx.fill();
        T([-h, bob - h, h, bob - h, h, bob + h, -h, bob + h], C.deco2, 1); T([-h, bob + h, h, bob + h, h + o, bob + h + o, -h + o, bob + h + o], C.deco, 1.3); T([h, bob - h, h + o, bob - h + o, h + o, bob + h + o, h, bob + h], C.deco, 0.7);
        break;
      }
      case 'pylon': {
        const p = 0.6 + 0.4 * Math.sin(t * 3 + ph);
        T([-0.2, 0, 0.2, 0, 0.12, 0.25, -0.12, 0.25], C.wall, 0.9); T([-0.05, 0.25, 0.05, 0.25, 0.05, 2.6, -0.05, 2.6], C.deco);
        T([0, 2.6, 0.2, 2.82, 0, 3.04, -0.2, 2.82], C.deco2, 1.2, p); T([0, 2.6, 0.36, 2.82, 0, 3.2, -0.36, 2.82], C.deco2, 1, 0.18 * p);
        break;
      }
      case 'antenna': {
        T([-0.03, 0, 0.03, 0, 0.02, 3.4, -0.02, 3.4], C.deco); T([-0.28, 2.3, 0.28, 2.3, 0.28, 2.4, -0.28, 2.4], C.deco, 1.1); T([-0.18, 2.8, 0.18, 2.8, 0.18, 2.88, -0.18, 2.88], C.deco, 1.1);
        if (Math.sin(t * 4 + ph) > 0) T([-0.08, 3.4, 0.08, 3.4, 0.08, 3.56, -0.08, 3.56], C.deco2, 1.3);
        break;
      }
      case 'jelly': {
        const bob = 1.05 + Math.sin(t * 1.4 + ph) * 0.2, pts = [];
        for (let i = 0; i <= 8; i++) { const a = Math.PI - i * Math.PI / 8; pts.push(Math.cos(a) * 0.36, bob + Math.sin(a) * 0.3); }
        T(pts, C.deco2, 1.1, 0.88); T([-0.3, bob + 0.02, 0.3, bob + 0.02, 0.2, bob + 0.2, -0.2, bob + 0.2], C.deco, 1.3, 0.35);
        for (let i = -1; i <= 1; i++) { const w = Math.sin(t * 3 + ph + i * 1.7) * 0.06, xx = i * 0.15; T([xx - 0.02, bob, xx + 0.02, bob, xx + w + 0.02, bob - 0.5, xx + w - 0.02, bob - 0.5], C.deco2, 1, 0.8); }
        break;
      }
    }
  }
  // creatures flying across the sky (they drift sideways and shift with the bends of the road)
  function drawSky(kind, C) {
    const per = W + 240, N = kind === 'drones' ? 6 : 7;
    for (let k = 0; k < N; k++) {
      const a = hf(k * 3.3 + 1), b = hf(k * 5.1 + 2), c = hf(k * 7.7 + 3), dir = k % 2 ? 1 : -1;
      const sp = (kind === 'vultures' ? 7 : kind === 'drones' ? 16 : 24) * (0.7 + c * 0.6) * dir;
      const x = (((a * per + S.t * sp - Xp * 16) % per) + per) % per - 120;
      const y = horizon * (0.16 + b * 0.5) + Math.sin(S.t * 0.8 + k * 1.3) * 7, sz = (kind === 'vultures' ? 15 : 10) * (0.8 + c * 0.5);
      if (kind === 'drones') {
        const p = 0.55 + 0.45 * Math.sin(S.t * 4 + k * 2);
        ctx.fillStyle = css(C.deco2, 1.2, 0.35 * p); ctx.beginPath(); ctx.arc(x, y, sz * 1.1, 0, 7); ctx.fill();
        poly([x, y - sz * 0.6, x + sz * 0.6, y, x, y + sz * 0.6, x - sz * 0.6, y], css(C.deco2, 1.3, 0.95)); poly([x, y - sz * 0.6, x + sz * 0.6, y, x, y], css(C.deco, 1.4, 0.95));
      } else {
        const fl = Math.sin(S.t * (kind === 'vultures' ? 3 : 9) + k * 1.7) * sz * 0.5, col = kind === 'vultures' ? 'rgb(58,29,26)' : 'rgb(255,255,255)', col2 = kind === 'vultures' ? 'rgb(86,46,38)' : 'rgb(222,236,248)';
        poly([x, y, x - sz, y + fl * 0.9 - sz * 0.05, x - sz * 0.55, y + sz * 0.22], col); poly([x, y, x + sz, y + fl * 0.9 - sz * 0.05, x + sz * 0.55, y + sz * 0.22], col2);
        poly([x - sz * 0.14, y - sz * 0.06, x + sz * 0.14, y - sz * 0.06, x, y + sz * 0.3], col);
      }
    }
  }
  const css0 = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
  function drawCoin(c) {
    const d = dOf(c.z); if (d < 1.2 || d > CFG.playerD + CFG.viewFar) return;
    const s = K / d, gx = PX(c.x, d, ox(c.z)), gy = PY(c.y, d, oe(c.z)), r = 0.27 * s, sq = Math.abs(Math.cos(S.t * 4 + c.z)) * 0.8 + 0.2;
    ctx.globalAlpha = fogA(d);
    ctx.fillStyle = '#e29d00'; ctx.beginPath(); ctx.ellipse(gx, gy, r * sq, r, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffcf33'; ctx.beginPath(); ctx.ellipse(gx, gy, r * sq * 0.78, r * 0.78, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff1a0'; ctx.beginPath(); ctx.ellipse(gx - r * sq * 0.22, gy - r * 0.25, r * sq * 0.2, r * 0.3, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function drawPick(p) {
    const d = dOf(p.z); if (d < 1.2 || d > CFG.playerD + CFG.viewFar) return;
    const s = K / d, gx = PX(p.x, d, ox(p.z)), by = PY(0, d, oe(p.z)), bob = 0.85 + 0.12 * Math.sin(S.t * 3 + p.z), gy = PY(bob, d, oe(p.z));
    const col = { sled: [255, 107, 74], wings: [120, 200, 255], car: [255, 205, 60] }[p.type], r = 0.5 * s;
    ctx.globalAlpha = fogA(d);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(gx, by, 0.38 * s, 0.09 * s, 0, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(gx, gy, r * 0.4, gx, gy, r * 1.7); g.addColorStop(0, css(col, 1, 0.45)); g.addColorStop(1, css(col, 1, 0)); ctx.fillStyle = g; ctx.fillRect(gx - r * 1.8, gy - r * 1.8, r * 3.6, r * 3.6);
    ctx.fillStyle = css(col, 0.7); ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fill(); ctx.fillStyle = css(col); ctx.beginPath(); ctx.arc(gx, gy - r * 0.05, r * 0.86, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(gx - r * 0.3, gy - r * 0.4, r * 0.3, r * 0.17, -0.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, r * 0.12); ctx.lineJoin = 'round';
    if (p.type === 'wings') { for (const sd of [-1, 1]) poly([gx + sd * r * 0.12, gy + r * 0.2, gx + sd * r * 0.7, gy - r * 0.45, gx + sd * r * 0.62, gy + r * 0.05, gx + sd * r * 0.3, gy + r * 0.36], '#fff'); }
    else if (p.type === 'sled') { poly([gx - r * 0.55, gy + r * 0.2, gx + r * 0.55, gy + r * 0.2, gx + r * 0.42, gy - r * 0.1, gx - r * 0.42, gy - r * 0.1], '#fff'); ctx.beginPath(); ctx.moveTo(gx - r * 0.6, gy + r * 0.38); ctx.lineTo(gx + r * 0.6, gy + r * 0.38); ctx.stroke(); }
    else { poly([gx - r * 0.58, gy + r * 0.2, gx + r * 0.58, gy + r * 0.2, gx + r * 0.46, gy - r * 0.15, gx + r * 0.2, gy - r * 0.15, gx + r * 0.1, gy - r * 0.4, gx - r * 0.25, gy - r * 0.4, gx - r * 0.34, gy - r * 0.15, gx - r * 0.5, gy - r * 0.15], '#fff'); ctx.fillStyle = css(col, 0.7); for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(gx + sx * r * 0.32, gy + r * 0.26, r * 0.14, 0, 7); ctx.fill(); } }
    ctx.globalAlpha = 1;
  }
  function drawTok(t) {                                                         // biome token or gem: a faceted spinning gem
    const d = dOf(t.z); if (d < 1.2 || d > CFG.playerD + CFG.viewFar) return;
    const s = K / d, gx = PX(t.x, d, ox(t.z)), gy = PY(0.8 + 0.1 * Math.sin(S.t * 3 + t.z), d, oe(t.z)), r = 0.32 * s, sq = Math.abs(Math.cos(S.t * 2.5 + t.z)) * 0.7 + 0.3;
    const col = t.type === 'gem' ? [60, 230, 140] : TOKN[t.realm][2];
    ctx.globalAlpha = fogA(d);
    const g = ctx.createRadialGradient(gx, gy, r * 0.3, gx, gy, r * 2.2); g.addColorStop(0, css(col, 1, 0.4)); g.addColorStop(1, css(col, 1, 0)); ctx.fillStyle = g; ctx.fillRect(gx - r * 2.3, gy - r * 2.3, r * 4.6, r * 4.6);
    const w = r * sq;
    poly([gx, gy - r * 1.1, gx + w, gy - r * 0.2, gx, gy + r * 1.1, gx - w, gy - r * 0.2], css(col, 0.75));
    poly([gx, gy - r * 1.1, gx + w, gy - r * 0.2, gx, gy - r * 0.05], css(col, 1.15)); poly([gx, gy - r * 1.1, gx - w, gy - r * 0.2, gx, gy - r * 0.05], css(col, 1.35));
    if (t.type === 'gem') { ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(gx - w, gy - r * 0.2); ctx.lineTo(gx + w, gy - r * 0.2); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  function drawStormCloud(c) {
    const d = dOf(c.z); if (d < 1.2 || d > CFG.playerD + CFG.viewFar) return;
    const s = K / d, gx = PX(c.x, d, ox(c.z)), gy = PY(c.y, d, oe(c.z)), f = Math.pow(Math.max(0, Math.sin(S.t * 7 + c.ph)), 6);
    ctx.globalAlpha = fogA(d);
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.beginPath(); ctx.ellipse(PX(c.x, d, ox(c.z)), PY(0, d, oe(c.z)), 0.9 * s, 0.16 * s, 0, 0, 7); ctx.fill();
    const puffs = [[-0.7, 0, 0.5], [-0.25, 0.28, 0.65], [0.3, 0.22, 0.6], [0.75, -0.02, 0.48], [0.05, -0.1, 0.6]];
    ctx.fillStyle = css([58, 62, 82], 1 + f * 0.9); ctx.beginPath(); for (const p of puffs) { ctx.moveTo(gx + (p[0] + p[2]) * s, gy - p[1] * s); ctx.arc(gx + p[0] * s, gy - p[1] * s, p[2] * s, 0, 7); } ctx.fill();
    ctx.fillStyle = css([96, 102, 130], 1 + f * 0.7); ctx.beginPath(); for (const p of puffs) { ctx.moveTo(gx + (p[0] + p[2] * 0.55) * s, gy - (p[1] + 0.16) * s); ctx.arc(gx + p[0] * s, gy - (p[1] + 0.16) * s, p[2] * 0.55 * s, 0, 7); } ctx.fill();
    if (f > 0.03) { ctx.fillStyle = `rgba(255,240,150,${(0.55 * f).toFixed(2)})`; ctx.beginPath(); ctx.ellipse(gx, gy + 0.15 * s, 0.7 * s, 0.28 * s, 0, 0, 7); ctx.fill();
      poly([gx - 0.08 * s, gy + 0.2 * s, gx + 0.12 * s, gy + 0.2 * s, gx - 0.02 * s, gy + 0.55 * s, gx + 0.1 * s, gy + 0.55 * s, gx - 0.15 * s, gy + 1.0 * s, gx - 0.06 * s, gy + 0.62 * s, gx - 0.16 * s, gy + 0.62 * s], `rgba(255,255,220,${f.toFixed(2)})`); }
    ctx.globalAlpha = 1;
  }
  function drawAurora(RM, nn) {
    if (S.weather !== 'aurora') return; const k = S.wxI * clamp((nn - 0.3) * 2.2, 0, 1); if (k < 0.03) return;
    for (let b = 0; b < 3; b++) {
      const y0 = horizon * (0.12 + b * 0.09), h = horizon * (0.36 - b * 0.04), g = ctx.createLinearGradient(0, y0, 0, y0 + h), col = [[90, 255, 180], [120, 190, 255], [200, 120, 255]][b];
      g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.28, `rgba(${col},${(0.5 * k).toFixed(2)})`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-10, y0 + h);
      for (let x = -10; x <= W + 10; x += 16) ctx.lineTo(x, y0 + Math.sin(x * 0.013 + S.t * 0.45 + b * 1.7) * 16 + Math.sin(x * 0.031 - S.t * 0.3) * 6);
      ctx.lineTo(W + 10, y0 + h); ctx.closePath(); ctx.fill();
    }
  }
  function drawBolt() {
    const b = S.bolt; if (!b) return; const a = clamp(b.life / b.max, 0, 1);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(b.pts[0], b.pts[1]); for (let i = 2; i < b.pts.length; i += 2) ctx.lineTo(b.pts[i], b.pts[i + 1]);
    ctx.strokeStyle = `rgba(150,200,255,${(0.4 * a).toFixed(2)})`; ctx.lineWidth = 11; ctx.stroke(); ctx.strokeStyle = `rgba(255,255,255,${a.toFixed(2)})`; ctx.lineWidth = 3; ctx.stroke();
  }
  function drawObstacle(o, C) {
    const t = OB[o.type], zn = o.z, zf = o.z + t.dep, dn = dOf(zn);
    if (dOf(zf) < 1 || dn > CFG.playerD + CFG.viewFar) return;
    ctx.globalAlpha = fogA(dn);
    const x0 = o.x - t.w / 2, x1 = o.x + t.w / 2, col = C[o.type], nd = Math.max(dn, 0.8), on = ox(zn), en = oe(zn), zs = zf + 0.4, ds = dOf(zs), os = ox(zs), es = oe(zs);
    const fp = (x, y) => [PX(x, nd, on), PY(y, nd, en)];
    const front = (xa, xb, ya, yb, fill) => poly([...fp(xa, ya), ...fp(xb, ya), ...fp(xb, yb), ...fp(xa, yb)], fill);
    // contact shadow on the road
    poly([PX(x0 - 0.1, nd, on), PY(0, nd, en), PX(x1 + 0.1, nd, on), PY(0, nd, en), PX(x1 + 0.45, ds, os), PY(0, ds, es), PX(x0 + 0.2, ds, os), PY(0, ds, es)], 'rgba(0,0,0,.2)');
    if ((S.tr > 0.5 ? S.to : S.from) === 2) front(x0 - 0.08, x1 + 0.08, Math.max(0, t.y0 - 0.06), t.y1 + 0.08, css(col, 1.2, 0.22));   // neon glow
    const hazard = (ya, yb) => {
      front(x0, x1, ya, yb, 'rgba(255,255,255,.55)');
      const n = 7, w = (x1 - x0) / n, sk = (yb - ya) * 0.7;
      for (let i = 0; i < n; i += 2) { const xa = x0 + i * w, xb = Math.min(x1, xa + w), xc = Math.min(x1, xa + sk), xd = Math.min(x1, xb + sk); poly([...fp(xa, ya), ...fp(xb, ya), ...fp(xd, yb), ...fp(xc, yb)], 'rgba(20,24,38,.6)'); }
    };
    if (o.type === 'bar') {
      box(x0, x0 + 0.1, 0, t.y0, zn, zf, C.wall); box(x1 - 0.1, x1, 0, t.y0, zn, zf, C.wall); box(x0, x1, t.y0, t.y1, zn, zf, col);
      hazard(t.y0 + 0.14, t.y1 - 0.14);
    } else {
      box(x0, x1, t.y0, t.y1, zn, zf, col);
      if (o.type === 'low') hazard(0.3, 0.46);
      else { poly([...fp(x0, t.y0), ...fp(x1, t.y1), ...fp(x0, t.y1)], 'rgba(255,255,255,.13)'); front(x0, x1, 0, 0.16, 'rgba(0,0,0,.28)'); }
    }
    front(x0, x1, t.y1 - 0.06, t.y1, 'rgba(255,255,255,.4)');                      // bright top edge
    ctx.globalAlpha = 1;
  }
  function drawFinish(C) {
    const z = S.len, d = dOf(z); if (d > CFG.playerD + CFG.viewFar + 10 || dOf(z + 2) < 1.2) return;
    const white = [245, 245, 245], dark = [30, 30, 40];
    // chequered strip on the road
    const cells = 12, cw = 3 / cells, nd = Math.max(d, 1.2), fd = dOf(z + 1.6), on = ox(z), of = ox(z + 1.6), en = oe(z), ef = oe(z + 1.6);
    for (let r = 0; r < 2; r++) for (let i = 0; i < cells; i++) {
      const xa = -1.5 + i * cw, xb = xa + cw, za = z + r * 0.8, zb = za + 0.8, d1 = Math.max(dOf(za), 1.2), d2 = dOf(zb);
      if (d2 <= 1.2) continue;
      poly([PX(xa, d1, ox(za)), PY(0, d1, oe(za)), PX(xb, d1, ox(za)), PY(0, d1, oe(za)), PX(xb, d2, ox(zb)), PY(0, d2, oe(zb)), PX(xa, d2, ox(zb)), PY(0, d2, oe(zb))], (i + r) & 1 ? css(dark) : css(white));
    }
    // arch
    box(-1.85, -1.65, 0, 2.7, z, z + 0.3, [230, 60, 60]); box(1.65, 1.85, 0, 2.7, z, z + 0.3, [230, 60, 60]);
    box(-1.85, 1.85, 2.3, 2.8, z, z + 0.3, white);
    const dd = Math.max(dOf(z), 0.8), o2 = ox(z), e2 = oe(z), n = 14, bw = 3.7 / n;
    for (let i = 0; i < n; i++) for (let r = 0; r < 2; r++) if ((i + r) & 1) {
      const xa = -1.85 + i * bw, ya = 2.3 + r * 0.25;
      poly([PX(xa, dd, o2), PY(ya, dd, e2), PX(xa + bw, dd, o2), PY(ya, dd, e2), PX(xa + bw, dd, o2), PY(ya + 0.25, dd, e2), PX(xa, dd, o2), PY(ya + 0.25, dd, e2)], css(dark));
    }
  }
  const WOOD = [150, 104, 64], WOOD2 = [118, 80, 48];
  function drawLauncher(type, st) {
    const z0 = 0.6;
    if (type === 'sling') {
      box(-1.05, -0.88, 0, 1.55, z0, z0 + 0.22, WOOD); box(0.88, 1.05, 0, 1.55, z0, z0 + 0.22, WOOD);
      box(-1.2, -0.88, 1.55, 1.78, z0, z0 + 0.22, WOOD2); box(0.88, 1.2, 1.55, 1.78, z0, z0 + 0.22, WOOD2);
      const y = st.t < 0.6 ? 1.15 - 0.65 * Math.min(1, st.t / 0.5) : 1.15; box(-0.9, 0.9, y, y + 0.07, z0 + 0.05, z0 + 0.12, [70, 48, 36]);
    } else {
      box(-1.15, 1.15, 0, 0.28, z0 - 0.6, z0 + 0.9, WOOD2);
      box(-1.1, -0.92, 0.28, 1.5, z0 - 0.1, z0 + 0.3, WOOD); box(0.92, 1.1, 0.28, 1.5, z0 - 0.1, z0 + 0.3, WOOD);
      box(-1.05, 1.05, 1.45, 1.6, z0 - 0.05, z0 + 0.25, WOOD);
      if (st.t < 0.6) { box(-0.12, 0.12, 0.35, 0.6, z0 - 1.1, z0 + 0.2, WOOD); box(-0.3, 0.3, 0.35, 0.65, z0 - 1.3, z0 - 0.9, WOOD2); }
      else { box(-0.12, 0.12, 0.4, 2.7, z0 + 0.05, z0 + 0.3, WOOD); box(-0.3, 0.3, 2.5, 2.75, z0 + 0.0, z0 + 0.45, WOOD2); }
    }
  }
  function drawPlayer() {
    if (S.grace > 0 && Math.floor(S.t * 16) % 2) return;                         // blink while protected
    const wu = (S.start && !S.start.done && (S.start.type === 'sling' || S.start.type === 'cata') && S.start.t < 0.6) ? Math.min(1, S.start.t / 0.5) : 0;
    const x = S.px, y = S.py + 0.5 * wu, z = P - 0.55 * wu, s = K / CFG.playerD, sh = clamp(1 - y * 0.35, 0.4, 1), st = S.start && !S.start.done ? S.start : null;
    ctx.fillStyle = `rgba(0,0,0,${0.25 * sh})`; ctx.beginPath(); ctx.ellipse(PX(x, CFG.playerD, 0), PY(0, CFG.playerD, 0), 0.42 * s * sh, 0.1 * s * sh, 0, 0, 7); ctx.fill();
    const sq = 1 - 0.22 * S.squash, sliding = S.slide > 0, vt = S.veh ? S.veh.type : null;
    const oc = eqItem('outfit').c, jacket = oc[0], hat = oc[1], pants = oc[2], skin = [244, 199, 161];
    const d0 = CFG.playerD, P2 = (px, py, zo) => [PX(px, d0 + (zo || 0), 0), PY(py, d0 + (zo || 0), 0)];
    const dk = (c, f) => css(c, f);
    const cap = (A, B, w, col) => {                                              // rounded limb between two points, with a darker rim
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]);
      ctx.strokeStyle = dk(col, 0.62); ctx.lineWidth = w * s + 2.4; ctx.stroke(); ctx.strokeStyle = dk(col, 1); ctx.lineWidth = w * s; ctx.stroke();
    };
    const ball = (A, r, col) => { ctx.fillStyle = dk(col, 0.62); ctx.beginPath(); ctx.arc(A[0], A[1], r * s + 1.2, 0, 7); ctx.fill(); ctx.fillStyle = dk(col, 1); ctx.beginPath(); ctx.arc(A[0], A[1], r * s, 0, 7); ctx.fill(); };
    const boot = [46, 46, 56];
    const torso = (hipY, shY, lean) => {                                         // tapered jacket: narrow waist, wider shoulders, backpack
      const hw = 0.13, sw2 = 0.2, H0 = P2(x, hipY, 0), S0 = P2(x, shY, -lean);
      const pk = [hat[0] * 0.8, hat[1] * 0.8, hat[2] * 0.8];
      const bp = [P2(x - 0.12, shY - 0.05, -lean + 0.1), P2(x + 0.12, shY - 0.05, -lean + 0.1), P2(x + 0.11, hipY + 0.02, 0.1), P2(x - 0.11, hipY + 0.02, 0.1)];
      poly([bp[0][0], bp[0][1], bp[1][0], bp[1][1], bp[2][0], bp[2][1], bp[3][0], bp[3][1]], css(pk), 0.05 * s);
      const q = [P2(x - hw, hipY, 0), P2(x + hw, hipY, 0), P2(x + sw2, shY, -lean), P2(x - sw2, shY, -lean)];
      poly([q[0][0], q[0][1], q[1][0], q[1][1], q[2][0], q[2][1], q[3][0], q[3][1]], css(jacket), 0.07 * s);
      const t = [P2(x - sw2 * 0.9, shY - 0.04, -lean), P2(x + sw2 * 0.9, shY - 0.04, -lean), P2(x + sw2 * 0.8, shY - 0.13, -lean), P2(x - sw2 * 0.8, shY - 0.13, -lean)];
      poly([t[0][0], t[0][1], t[1][0], t[1][1], t[2][0], t[2][1], t[3][0], t[3][1]], css(jacket, 1.25), 0.02 * s);
      cap(P2(x - hw, hipY + 0.03, 0), P2(x + hw, hipY + 0.03, 0), 0.07, pants);       // belt / hips
    };
    const head = (hy, lean) => {                                                 // round head + beanie with a pom-pom
      const g = P2(x, hy, -(lean || 0)), r = 0.135 * s;
      ctx.fillStyle = css(skin, 0.7); ctx.beginPath(); ctx.arc(g[0], g[1] + r * 0.12, r * 1.04, 0, 7); ctx.fill();
      ctx.fillStyle = css(skin); ctx.beginPath(); ctx.arc(g[0], g[1], r, 0, 7); ctx.fill();
      ctx.fillStyle = css(hat); ctx.beginPath(); ctx.arc(g[0], g[1] - r * 0.1, r * 1.12, Math.PI * 0.96, Math.PI * 2.04); ctx.closePath(); ctx.fill();
      ctx.fillStyle = css(hat, 0.78); ctx.beginPath(); ctx.ellipse(g[0], g[1] - r * 0.2, r * 1.14, r * 0.24, 0, 0, 7); ctx.fill();
      ctx.fillStyle = css(hat, 1.15); ctx.beginPath(); ctx.arc(g[0], g[1] - r * 1.22, r * 0.3, 0, 7); ctx.fill();
      cap(P2(x - 0.1, hy - 0.12, -(lean || 0)), P2(x + 0.1, hy - 0.12, -(lean || 0)), 0.05, [180, 70, 60]);      // scarf
    };
    const ph = S.dist * 1.15, sw = Math.sin(ph), air = S.py > 0.15 && vt !== 'wings';
    if (vt === 'wings') {                                                        // flying: leaning forward, wings flapping behind the shoulders
      const wc = eqItem('wings').c, fl = Math.sin(S.t * 9), sh0 = y + 0.8, g = P2(x, sh0 - 0.02, 0);
      for (const sd of [-1, 1]) {
        const lift = (0.55 + fl * 0.45) * s, w = 1.2 * s, gx = g[0], gy = g[1];
        poly([gx + sd * 0.1 * s, gy, gx + sd * w, gy - lift, gx + sd * w * 1.02, gy - lift + 0.3 * s, gx + sd * w * 0.6, gy - lift * 0.55 + 0.32 * s, gx + sd * 0.1 * s, gy + 0.3 * s], css(wc[0]), 2);
        poly([gx + sd * 0.1 * s, gy + 0.05 * s, gx + sd * w * 0.82, gy - lift * 0.8 + 0.14 * s, gx + sd * w * 0.5, gy - lift * 0.4 + 0.3 * s, gx + sd * 0.1 * s, gy + 0.3 * s], css(wc[1]), 2);
        poly([gx + sd * w, gy - lift, gx + sd * w * 1.02, gy - lift + 0.3 * s, gx + sd * w * 0.88, gy - lift + 0.17 * s], css(wc[2]), 1);
      }
      for (const sd of [-1, 1]) cap(P2(x + sd * 0.07, y + 0.5, 0.1), P2(x + sd * 0.08, y + 0.12 + 0.05 * fl * sd, 0.7), 0.12, pants);
      for (const sd of [-1, 1]) ball(P2(x + sd * 0.08, y + 0.1 + 0.05 * fl * sd, 0.75), 0.075, boot);
      torso(y + 0.5, sh0, 0.12); head(sh0 + 0.17, 0.2);
      for (const sd of [-1, 1]) { cap(P2(x + sd * 0.2, sh0 - 0.03, -0.1), P2(x + sd * 0.34, sh0 - 0.15 + 0.06 * fl, -0.1), 0.09, jacket); ball(P2(x + sd * 0.35, sh0 - 0.16 + 0.06 * fl, -0.1), 0.055, hat); }
    } else if (vt === 'sled' || vt === 'car') {
      const car = vt === 'car';
      if (!car) {
        const sc = eqItem('sled').c[0]; box(x - 0.3, x + 0.3, y, y + 0.14 * sq, z - 0.6, z + 0.6, sc, 0.07);
        box(x - 0.3, x - 0.22, y + 0.14, y + 0.24, z - 0.65, z + 0.4, css0(sc, 0.8), 0.04); box(x + 0.22, x + 0.3, y + 0.14, y + 0.24, z - 0.65, z + 0.4, css0(sc, 0.8), 0.04);
      } else {
        const cc = [236, 78, 60]; box(x - 0.4, x + 0.4, y + 0.14, y + 0.46, z - 0.75, z + 0.75, cc, 0.08); box(x - 0.28, x + 0.28, y + 0.46, y + 0.66, z - 0.35, z + 0.35, [255, 224, 150], 0.06);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(x + sx * 0.4 - 0.08, x + sx * 0.4 + 0.08, y, y + 0.3, z + sz * 0.5 - 0.15, z + sz * 0.5 + 0.15, [34, 34, 40], 0.06);
      }
      const base = y + (car ? 0.52 : 0.2), sl = !car && sliding;
      if (sl) { torso(base + 0.04, base + 0.36, -0.15); head(base + 0.52, -0.15); }
      else {
        if (!car) for (const sd of [-1, 1]) { cap(P2(x + sd * 0.09, base + 0.12, 0), P2(x + sd * 0.12, base + 0.1, 0.55), 0.11, pants); ball(P2(x + sd * 0.12, base + 0.09, 0.6), 0.07, boot); }
        torso(base + 0.1, base + 0.58, 0.1); head(base + 0.76, 0.12);
        for (const sd of [-1, 1]) { cap(P2(x + sd * 0.19, base + 0.5, -0.08), P2(x + sd * 0.16, base + 0.28, 0.38), 0.085, jacket); ball(P2(x + sd * 0.15, base + 0.26, 0.42), 0.05, hat); }
      }
    } else if (sliding) {                                                        // running slide: low, legs stretched forward
      for (const sd of [-1, 1]) { cap(P2(x + sd * 0.09, y + 0.2, 0), P2(x + sd * 0.1, y + 0.12, 0.8), 0.12, pants); ball(P2(x + sd * 0.1, y + 0.12, 0.86), 0.075, boot); }
      torso(y + 0.2, y + 0.5, -0.22); head(y + 0.66, -0.25);
      for (const sd of [-1, 1]) { cap(P2(x + sd * 0.2, y + 0.45, -0.2), P2(x + sd * 0.17, y + 0.22, 0.2), 0.085, jacket); ball(P2(x + sd * 0.17, y + 0.2, 0.24), 0.05, hat); }
    } else {                                                                     // running (seen from behind)
      const a = air ? 0.5 : sw, bob = air ? 0 : Math.abs(Math.cos(ph)) * 0.05, hipY = y + 0.5 + bob;
      for (const sd of [-1, 1]) {
        const f = air ? sd * 0.5 : sd * sw, lift = Math.max(0, -f) * 0.22, fz = f * 0.55;             // the swinging leg lifts and reaches
        const knee = P2(x + sd * 0.08, y + 0.28 + lift * 0.5 + bob * 0.5, fz * 0.5), foot = P2(x + sd * 0.085, y + 0.03 + lift, fz);
        cap(P2(x + sd * 0.07, hipY - 0.02, 0), knee, 0.125, pants); cap(knee, foot, 0.1, pants); ball(P2(x + sd * 0.085, y + 0.03 + lift, fz - 0.03), 0.07, boot);
      }
      for (const sd of [-1, 1]) {                                                // arms swing opposite to the legs
        const f = air ? -sd * 0.5 : -sd * sw, sh1 = P2(x + sd * 0.19, hipY + 0.4, -0.04), el = P2(x + sd * 0.25, hipY + 0.22 + Math.max(0, f) * 0.06, f * 0.3), hd = P2(x + sd * 0.22, hipY + 0.1 + Math.max(0, f) * 0.1, f * 0.55);
        if (sd < 0) { cap(sh1, el, 0.085, jacket); cap(el, hd, 0.075, jacket); ball(hd, 0.05, hat); }
      }
      torso(hipY, hipY + 0.42, 0.04); head(hipY + 0.6, 0.06);
      for (const sd of [-1, 1]) {
        const f = air ? -sd * 0.5 : -sd * sw, sh1 = P2(x + sd * 0.19, hipY + 0.4, -0.04), el = P2(x + sd * 0.25, hipY + 0.22 + Math.max(0, f) * 0.06, f * 0.3), hd = P2(x + sd * 0.22, hipY + 0.1 + Math.max(0, f) * 0.1, f * 0.55);
        if (sd > 0) { cap(sh1, el, 0.085, jacket); cap(el, hd, 0.075, jacket); ball(hd, 0.05, hat); }
      }
    }
    if (st && st.type === 'rocket') {                                           // exhaust flame
      const gx = PX(x, CFG.playerD, 0), gy = PY(y, CFG.playerD, 0), f = 0.55 + 0.25 * Math.sin(S.t * 45), fade = clamp(1 - st.t / 2.4, 0.2, 1);
      poly([gx - 0.26 * s, gy, gx + 0.26 * s, gy, gx, gy + f * s * fade * 1.6], 'rgba(255,120,30,.9)'); poly([gx - 0.14 * s, gy, gx + 0.14 * s, gy, gx, gy + f * s * fade], 'rgba(255,235,120,.95)');
    }
    if (st && st.type === 'chute') {                                            // canopy + lines
      const gx = PX(x, CFG.playerD, 0), top = PY(y + 2.5, CFG.playerD, 0), base = PY(y + 1.15, CFG.playerD, 0), w = 1.1 * s;
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(gx, base); ctx.lineTo(gx - w, top + 0.35 * s); ctx.moveTo(gx, base); ctx.lineTo(gx + w, top + 0.35 * s); ctx.moveTo(gx, base); ctx.lineTo(gx, top + 0.1 * s); ctx.stroke();
      const cols = ['#e8493b', '#ffffff', '#e8493b', '#ffffff'];
      for (let i = 0; i < 4; i++) { const a0 = Math.PI - i * Math.PI / 4, a1 = Math.PI - (i + 1) * Math.PI / 4; poly([gx + Math.cos(a0) * w, top + 0.35 * s - Math.sin(a0) * 0.6 * s, gx + Math.cos(a1) * w, top + 0.35 * s - Math.sin(a1) * 0.6 * s, gx, top + 0.35 * s], cols[i]); }
    }
  }

  /* ----- world dressing: time of day, sun/moon, clouds, faceted mountains, weather, particles ----- */
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function todNow() {
    if (S.mode === 'menu') return S.menuTod || TOD.day;
    if (S.kind === 'level' && S.info) return TOD[S.info.tod];
    const n = (0.5 - 0.5 * Math.cos(S.dist / 750)) * 0.85;                         // slow day/night cycle in endless
    return [n, clamp(1 - Math.abs(n - 0.35) / 0.3, 0, 1)];
  }
  function gradeAll(C, n, w, g) {
    const soft = { low: 1, wall: 1, bar: 1 };
    for (const k in C) {
      const nn = soft[k] ? n * 0.3 : n, ww = soft[k] ? w * 0.4 : w, c = C[k];
      if (k === 'skyTop') C[k] = mix(mix(c, [10, 16, 46], nn * 0.92), [100, 56, 132], ww * 0.45);
      else if (k === 'skyBot') C[k] = mix(mix(c, [34, 48, 106], nn * 0.82), [255, 150, 86], ww * 0.62);
      else { const m = 1 - 0.6 * nn; C[k] = [clamp(c[0] * m + 40 * ww, 0, 255), clamp(c[1] * m + 12 * ww, 0, 255), clamp(c[2] * m * (1 + 0.18 * nn) + 20 * nn - 16 * ww, 0, 255)]; }
      if (g > 0) { if (k === 'skyTop' || k === 'skyBot') C[k] = mix(C[k], [84, 90, 108], g * 0.75); else if (!soft[k]) C[k] = C[k].map(v => v * (1 - 0.3 * g)); }
    }
  }
  function facetDisc(x, y, r, col, n) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832, f = i % 2 ? 0.9 : 1.08;
      poly([x, y, x + Math.cos(a0) * r, y + Math.sin(a0) * r, x + Math.cos(a1) * r, y + Math.sin(a1) * r], css(col, f));
    }
  }
  function drawCelestial(RM, C, n, w) {
    const x = W * 0.7 - (Xp * 1.5 % 40), r = Math.min(W, H) * 0.075;
    if (RM.id === 'neon') {                                                         // striped synth-sun
      const y = horizon * 0.62, g = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.6); g.addColorStop(0, 'rgba(255,77,210,.45)'); g.addColorStop(1, 'rgba(255,77,210,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r * 1.2, 0, 7); ctx.clip();
      const sg = ctx.createLinearGradient(0, y - r * 1.2, 0, y + r * 1.2); sg.addColorStop(0, css([255, 214, 90])); sg.addColorStop(1, css([255, 40, 190]));
      ctx.fillStyle = sg; ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
      ctx.fillStyle = css(C.skyBot); for (let i = 0; i < 5; i++) ctx.fillRect(x - r * 2, y + r * (0.05 + i * 0.22), r * 4, r * (0.03 + i * 0.03));
      ctx.restore(); return;
    }
    const moon = n >= 0.6;
    if (moon) {
      const y = horizon * 0.34, g = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 3); g.addColorStop(0, 'rgba(200,215,255,.32)'); g.addColorStop(1, 'rgba(200,215,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6); facetDisc(x, y, r * 0.8, [232, 238, 255], 10);
      ctx.fillStyle = css(C.skyTop); ctx.beginPath(); ctx.arc(x + r * 0.35, y - r * 0.12, r * 0.62, 0, 7); ctx.globalAlpha = 0.0; ctx.fill(); ctx.globalAlpha = 1;
    } else {
      const y = horizon * (0.4 + 0.42 * w), col = RM.id === 'ember' ? [255, 196, 110] : (w > 0.3 ? [255, 190, 120] : [255, 247, 220]), rr = RM.id === 'ember' ? r * 1.35 : r;
      const g = ctx.createRadialGradient(x, y, rr * 0.5, x, y, rr * 3.2); g.addColorStop(0, css(col, 1, 0.5)); g.addColorStop(1, css(col, 1, 0));
      ctx.fillStyle = g; ctx.fillRect(x - rr * 3.3, y - rr * 3.3, rr * 6.6, rr * 6.6); facetDisc(x, y, rr, col, 12);
    }
  }
  function drawStars(RM, n) {
    const base = RM.id === 'neon' ? 0.65 : clamp((n - 0.2) / 0.5, 0, 1); if (base <= 0.02) return;
    for (let i = 0; i < 70; i++) {
      const x = hf(i * 3.1 + 7) * W, y = hf(i * 5.3 + 2) * horizon * 0.92, sz = 1 + hf(i * 9.1) * 1.8, a = base * (0.45 + 0.55 * Math.sin(S.t * (1 + hf(i) * 2) + i));
      if (a <= 0.05) continue; ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`; poly([x, y - sz, x + sz, y, x, y + sz, x - sz, y], ctx.fillStyle);
    }
  }
  function drawClouds(RM, C, n, w) {
    const wg = (S.weather === 'rain' || S.weather === 'storm') ? S.wxI : 0, aw = 1 - wg * 0.85;
    const blob = parts => { ctx.beginPath(); for (const [cx2, cy2, rx, ry] of parts) { ctx.moveTo(cx2 + rx, cy2); ctx.ellipse(cx2, cy2, rx, ry, 0, 0, 7); } ctx.fill(); };
    if (RM.id === 'neon') {                                                         // slow light streaks instead of clouds
      for (let i = 0; i < 5; i++) { const y = horizon * (0.16 + i * 0.15), x = (((hf(i) * W + S.t * (8 + i * 3) - Xp * 4) % (W + 200)) + W + 200) % (W + 200) - 100, l = 70 + hf(i + 4) * 110;
        poly([x, y, x + l, y, x + l - 8, y + 2.5, x - 8, y + 2.5], css(C.line, 1, 0.3 * aw)); }
    } else {
      const tint = RM.id === 'ember' ? [255, 222, 186] : [255, 255, 255], per = W + 260, cc = mix(tint, C.skyBot, 0.18 + 0.5 * n);
      const col = [cc[0] * (1 - 0.55 * n) + 40 * w, cc[1] * (1 - 0.55 * n) + 6 * w, cc[2] * (1 - 0.45 * n)], a = (RM.id === 'ember' ? 0.38 : 0.62) * aw;
      for (let i = 0; i < 6; i++) {
        const wd = 70 + hf(i * 2.3) * 100, x = (((hf(i * 1.7 + 4) * per + S.t * (3 + hf(i) * 5) - Xp * 5) % per) + per) % per - 130, y = horizon * (0.12 + 0.46 * hf(i * 4.1)), h = 8 + wd * 0.07;
        ctx.fillStyle = css(col, 1, a); blob([[x + wd * 0.5, y + h * 0.2, wd * 0.5, h * 0.55], [x + wd * 0.32, y - h * 0.2, wd * 0.22, h * 0.8], [x + wd * 0.62, y - h * 0.45, wd * 0.26, h * 1.0]]);
      }
    }
    if (wg > 0.03) {                                                                // dark rain / storm cloud banks
      const bc = mix([74, 80, 98], C.skyTop, 0.3), lit = S.ltFlash || 0;
      for (let i = 0; i < 7; i++) {
        const wd = 170 + hf(i * 2.1 + 9) * 150, x = (((hf(i * 1.3 + 5) * (W + 300) + S.t * (4 + hf(i) * 4) - Xp * 4) % (W + 300)) + W + 300) % (W + 300) - 150, y = horizon * (0.04 + 0.3 * hf(i * 3.7)), h = 28 + wd * 0.12;
        ctx.fillStyle = css([bc[0] * (1 - 0.5 * n) + lit * 120, bc[1] * (1 - 0.5 * n) + lit * 120, bc[2] * (1 - 0.4 * n) + lit * 130], 1, 0.9 * wg * (S.weather === 'storm' ? 1 : 0.75));
        blob([[x + wd * 0.2, y + h * 0.5, wd * 0.28, h * 0.5], [x + wd * 0.45, y + h * 0.35, wd * 0.32, h * 0.62], [x + wd * 0.72, y + h * 0.5, wd * 0.3, h * 0.52], [x + wd * 0.5, y + h * 0.7, wd * 0.5, h * 0.4]]);
      }
    }
  }
  // faceted ridge line: two triangles per segment, shaded by slope direction
  function ridge(step, hMax, par, base, seed, RM, C, snow) {
    const shift = Xp * par + seed * 91, m0 = Math.floor((-step + shift) / step), m1 = Math.ceil((W + step + shift) / step), pts = [];
    for (let m = m0; m <= m1; m++) { const hh = hMax * (0.3 + 0.7 * hf(m * 1.73 + seed)) * ((m & 1) ? 0.5 : 1); pts.push([m * step - shift, horizon - hh, hh]); }
    ctx.fillStyle = css(base, 0.9); ctx.beginPath(); ctx.moveTo(pts[0][0], horizon + 1); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.lineTo(pts[pts.length - 1][0], horizon + 1); ctx.closePath(); ctx.fill();
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1], up = q[1] < p[1];
      poly([p[0], p[1], q[0], q[1], p[0], horizon + 1], css(base, up ? 1.16 : 0.8)); poly([q[0], q[1], q[0] + 0.6, horizon + 1, p[0], horizon + 1], css(base, up ? 1.02 : 0.9));
    }
    if (snow) for (let i = 1; i < pts.length - 1; i++) { const p = pts[i]; if (p[2] > hMax * 0.62) { const a = pts[i - 1], b = pts[i + 1], t = 0.28;
      poly([p[0], p[1], p[0] + (a[0] - p[0]) * t, p[1] + (a[1] - p[1]) * t, p[0] + (b[0] - p[0]) * t, p[1] + (b[1] - p[1]) * t], 'rgba(255,255,255,.9)'); } }
    if (RM.id === 'neon') { ctx.strokeStyle = css(C.line, 1, 0.55); ctx.lineWidth = 1.5; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); }
  }
  let fx = [], fxT = 0, vg = null, vgKey = '';
  function drawWeather(RM, C) {
    const wt = S.weather, I = (S.wx || 0.8) * S.wxI, sp = clamp(S.vel / 16, 0.5, 1.6), t = S.t;
    if (I <= 0.02 || wt === 'clear' || wt === 'fog' || wt === 'aurora') return;
    const N = Math.round({ snow: 55, embers: 55, datarain: 55, rain: 95, storm: 150, sand: 70 }[wt] * I);
    if (wt === 'rain' || wt === 'storm' || wt === 'sand') {
      const sand = wt === 'sand'; ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const a = hf(i * 1.7 + 1), b = hf(i * 2.9 + 2), c = hf(i * 4.1 + 3);
        if (sand) { const x = W - (((a * W + t * (360 + 300 * c)) % (W + 80)) - 40), y = b * H, l = 18 + c * 36; ctx.moveTo(x, y); ctx.lineTo(x + l, y + l * 0.05); }
        else { const x = (((a * W + t * (wt === 'storm' ? 200 : 90)) % W) + W) % W, y = (b * H + t * (800 + 450 * c) * sp) % H, l = 16 + c * 14; ctx.moveTo(x, y); ctx.lineTo(x - l * (wt === 'storm' ? 0.28 : 0.12), y - l); }
      }
      ctx.lineWidth = sand ? 1.6 : 1.3; ctx.lineCap = 'round'; ctx.strokeStyle = sand ? 'rgba(236,200,140,.4)' : wt === 'storm' ? 'rgba(190,205,235,.5)' : 'rgba(200,220,245,.42)'; ctx.stroke();
      if (sand) { ctx.fillStyle = css([226, 176, 108], 1, 0.16 * S.wxI); ctx.fillRect(-20, -20, W + 40, H + 40); }
      return;
    }
    for (let i = 0; i < N; i++) {
      const a = hf(i * 1.7 + 1), b = hf(i * 2.9 + 2), c = hf(i * 4.1 + 3);
      if (wt === 'snow') {
        const x = (((a * W + t * (14 + 26 * c) + Math.sin(t * 0.8 + i) * 16) % W) + W) % W, y = ((b * H + t * (70 + 90 * c) * sp) % H), r = 1 + c * 2.4;
        ctx.fillStyle = `rgba(255,255,255,${(0.35 + 0.5 * c).toFixed(2)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      } else if (wt === 'embers') {
        const x = (((a * W + Math.sin(t * 1.3 + i) * 22) % W) + W) % W, y = H - ((b * H + t * (40 + 70 * c)) % H), r = 1.2 + c * 2;
        ctx.fillStyle = `rgba(255,${(150 + c * 90) | 0},70,${(0.35 + 0.5 * (1 - y / H)).toFixed(2)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      } else {
        const x = a * W, y = ((b * H + t * (160 + 160 * c) * sp) % (H + 40)) - 20, l = 8 + c * 16;
        ctx.fillStyle = i % 2 ? `rgba(77,226,255,${(0.2 + 0.3 * c).toFixed(2)})` : `rgba(255,77,210,${(0.2 + 0.3 * c).toFixed(2)})`; ctx.fillRect(x, y, 2, l);
      }
    }
  }
  function drawFx(RM) {
    const dt = clamp(S.t - fxT, 0, 0.05); fxT = S.t;
    if (S.mode === 'play' && !S.paused && dt > 0 && S.py < 0.06 && S.vel > 4) {
      const gx = PX(S.px, CFG.playerD, 0), gy = PY(0, CFG.playerD, 0);
      for (let k = 0; k < 2; k++) fx.push({ x: gx + (Math.random() - 0.5) * 26, y: gy + 2, vx: (Math.random() - 0.5) * 90, vy: 30 + Math.random() * 70, life: 0.5, max: 0.5, s: 1.5 + Math.random() * 3 });
    }
    const col = RM.id === 'frost' ? '255,255,255' : RM.id === 'ember' ? '255,200,130' : '77,226,255';
    for (let i = fx.length - 1; i >= 0; i--) {
      const p = fx[i]; p.life -= dt; if (p.life <= 0) { fx.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; const a = p.life / p.max;
      poly([p.x, p.y - p.s, p.x + p.s, p.y, p.x, p.y + p.s, p.x - p.s, p.y], `rgba(${col},${(a * 0.8).toFixed(2)})`);
    }
    if (fx.length > 90) fx.splice(0, fx.length - 90);
    const sv = clamp((S.vel - 16) / (12 + 8 * ((S.mul || 1) - 1)), 0, 1);                                      // speed lines
    if (sv > 0 && S.mode === 'play') {
      const ox0 = cx, oy0 = horizon + H * 0.12, R = Math.hypot(W, H);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 16; i++) {
        const ang = Math.PI * (i + 0.5) / 16, ph = (S.t * 1.7 + hf(i * 3.3)) % 1, r0 = R * (0.3 + 0.45 * ph), r1 = r0 + R * 0.1 * sv;
        ctx.strokeStyle = `rgba(255,255,255,${(0.2 * sv * (1 - ph)).toFixed(2)})`; ctx.beginPath(); ctx.moveTo(ox0 + Math.cos(ang) * r0, oy0 + Math.sin(ang) * r0 * 0.9); ctx.lineTo(ox0 + Math.cos(ang) * r1, oy0 + Math.sin(ang) * r1 * 0.9); ctx.stroke();
      }
    }
  }

  function render() {
    P = S.dist; ensureTrack(P + 300);
    Xp = sm(TR.X, P); thp = sm(TR.th, P); Ep = sm(TR.E, P);
    const tr = S.tr, A = REALMS[S.from].rgb, B = REALMS[S.to].rgb, C = {};
    for (const k of KEYS) C[k] = [lerp(A[k][0], B[k][0], tr), lerp(A[k][1], B[k][1], tr), lerp(A[k][2], B[k][2], tr)];
    const RM = tr > 0.5 ? REALMS[S.to] : REALMS[S.from], [nn, ww] = todNow();
    S.fogLen = (S.fogBase || 14) * (1 - 0.45 * (S.weather === 'fog' ? S.wxI : 0));
    gradeAll(C, nn, ww, ({ rain: 0.4, storm: 0.65, fog: 0.15 }[S.weather] || 0) * S.wxI);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.save();
    if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 2 * S.shake * 9, (Math.random() - 0.5) * 2 * S.shake * 9);

    const sg = ctx.createLinearGradient(0, 0, 0, horizon); sg.addColorStop(0, css(C.skyTop)); sg.addColorStop(1, css(C.skyBot));
    ctx.fillStyle = sg; ctx.fillRect(-20, -20, W + 40, horizon + 20);
    drawStars(RM, nn); drawAurora(RM, nn); drawCelestial(RM, C, nn, ww); drawClouds(RM, C, nn, ww);
    const far = mix(C.deco2, C.skyBot, 0.6), near = mix(C.deco, C.skyBot, 0.3), snow = RM.id === 'frost';
    ridge(34, H * 0.1, 6, far, 3.3, RM, C, snow); ridge(44, H * 0.075, 13, near, 8.1, RM, C, snow);
    drawSky(RM.sky, C);
    ctx.fillStyle = css(C.s2); ctx.fillRect(-20, horizon, W + 40, H - horizon + 20);

    // road strips, built near -> far (so we know what each hill hides), drawn far -> near
    const SL = 3, firstZ = Math.floor((P + 1.2 - CFG.playerD) / SL) * SL, strips = []; let minY = 1e9;
    for (let zw = firstZ; ; zw += SL) {
      const d1 = zw - P + CFG.playerD; if (d1 > 220) break;
      const d2 = d1 + SL; if (d2 < 1.2) continue;
      const z1 = d1 < 1.2 ? zw + (1.2 - d1) : zw, dd1 = Math.max(d1, 1.2), z2 = zw + SL;
      const s = { zw, d1: dd1, d2, o1: ox(z1), o2: ox(z2), e1: oe(z1), e2: oe(z2), idx: Math.floor(zw / SL) & 1 };
      minY = Math.min(minY, PY(0, d2, s.e2)); s.clip = minY; strips.push(s);
    }
    const j0 = strips.length ? strips[0].zw / SL : 0, neon = RM.id === 'neon';
    for (let i = strips.length - 1; i >= 0; i--) {
      const s = strips[i], road = s.idx ? C.g1 : C.g2, side = s.idx ? C.s1 : C.s2;
      const q = (xa, xb, fill) => poly([PX(xa, s.d1, s.o1), PY(0, s.d1, s.e1), PX(xb, s.d1, s.o1), PY(0, s.d1, s.e1), PX(xb, s.d2, s.o2), PY(0, s.d2, s.e2), PX(xa, s.d2, s.o2), PY(0, s.d2, s.e2)], fill);
      q(-60, -1.5, css(side)); q(1.5, 60, css(side)); q(-1.5, 1.5, css(road));
      q(-1.5, -1.25, 'rgba(0,0,0,.07)'); q(1.25, 1.5, 'rgba(0,0,0,.07)');
      const cb = s.idx ? css(C.line, 1.15) : css(C.line, 0.55);                       // striped curbs
      q(-1.72, -1.5, cb); q(1.5, 1.72, cb);
      if (neon) { q(-2.1, -1.72, css(C.line, 1, 0.16)); q(1.72, 2.1, css(C.line, 1, 0.16)); q(-1.52, -1.48, css(C.line, 1.2, 0.9)); q(1.48, 1.52, css(C.line, 1.2, 0.9)); }
      if (s.idx) { q(-0.525, -0.475, css(C.line, 1, 0.8)); q(0.475, 0.525, css(C.line, 1, 0.8)); }
    }
    const hg = ctx.createLinearGradient(0, horizon - 8, 0, horizon + H * 0.16); hg.addColorStop(0, css(C.skyBot, 1, 1)); hg.addColorStop(1, css(C.skyBot, 1, 0));
    ctx.fillStyle = hg; ctx.fillRect(-20, horizon - 8, W + 40, H * 0.16 + 8);

    // everything standing on the road, far -> near
    const list = [], SPD = 3.4;
    for (let i = Math.floor((P - 2) / SPD); i * SPD < P + CFG.viewFar; i++) {
      const zw = i * SPD; if (dOf(zw) < 1.4) continue;
      const ri = realmAt(zw), RR = REALMS[ri];
      for (let sd = 0; sd < 2; sd++) {
        if (hf(i * 2 + sd + 0.5) > 0.8) continue;
        let tot = 0; for (const e of RR.decor) tot += e[1];
        let r = hf(i * 7.3 + sd * 3.1) * tot, pk = RR.decor[0]; for (const e of RR.decor) { r -= e[1]; if (r <= 0) { pk = e; break; } }
        const z = zw + hf(i * 1.9 + sd * 5) * SPD * 0.8;
        list.push({ d: dOf(z), k: 'deco', z, x: (sd ? 1 : -1) * (pk[3] + hf(i * 3.7 + sd) * (pk[4] - pk[3])), kind: pk[0], size: pk[2] * (0.8 + hf(i * 5.1 + sd) * 0.6), ph: hf(i + sd * 9) * 6.28, ri, h: 3.8 });
      }
      if (hf(i * 4.4) < 0.5) { const sd = hf(i * 8.8) < 0.5 ? -1 : 1, z = zw + hf(i * 2.2) * SPD; list.push({ d: dOf(z), k: 'deco', z, x: sd * (2.2 + hf(i * 6.6) * 0.8), kind: RR.clutter, size: 0.3 + hf(i * 9.9) * 0.25, ph: 0, ri, h: 1 }); }
    }
    for (const o of S.obs) list.push({ d: dOf(o.z), k: 'obs', z: o.z, o, h: OB[o.type].y1 });
    for (const c of S.gold) if (!c.got) list.push({ d: dOf(c.z), k: 'coin', z: c.z, c, h: c.y + 0.3 });
    for (const p of S.picks) if (!p.got) list.push({ d: dOf(p.z), k: 'pick', z: p.z, p, h: 1.6 });
    for (const t of S.toks) if (!t.got) list.push({ d: dOf(t.z), k: 'tok', z: t.z, t, h: 1.4 });
    for (const c of S.clouds) list.push({ d: dOf(c.z), k: 'scloud', z: c.z, c, h: c.y + 1 });
    if (S.kind === 'level' && S.len - P < CFG.viewFar + 6) list.push({ d: dOf(S.len), k: 'fin', z: S.len, h: 2.8 });
    if (S.start && (S.start.type === 'sling' || S.start.type === 'cata') && dOf(0.6) > 1.3) list.push({ d: dOf(0.6), k: 'launch', z: 0.6, h: 3 });
    list.push({ d: CFG.playerD, k: 'me', z: P, h: 0 });
    list.sort((a, b) => b.d - a.d);
    for (const it of list) {
      let clipped = false;
      if (it.k !== 'me') {                      // hide what is behind the crest of a hill
        const j = Math.floor(it.z / SL) - j0, clip = j > 0 && strips[j - 1] ? strips[j - 1].clip : H, d = Math.max(it.d, 1.2);
        if (PY(it.h, d, oe(it.z)) > clip + 1) continue;
        if (PY(0, d, oe(it.z)) > clip + 1) { ctx.save(); ctx.beginPath(); ctx.rect(-50, -50, W + 100, clip + 51); ctx.clip(); clipped = true; }
      }
      if (it.k === 'deco') { ctx.globalAlpha = fogA(it.d); drawDecor(it.kind, it.z, it.x, it.size, it.ph, C, it.ri); ctx.globalAlpha = 1; }
      else if (it.k === 'obs') drawObstacle(it.o, C);
      else if (it.k === 'coin') drawCoin(it.c);
      else if (it.k === 'pick') drawPick(it.p);
      else if (it.k === 'tok') drawTok(it.t);
      else if (it.k === 'scloud') drawStormCloud(it.c);
      else if (it.k === 'fin') drawFinish(C);
      else if (it.k === 'launch') drawLauncher(S.start.type, S.start);
      else drawPlayer();
      if (clipped) ctx.restore();
    }
    const veil = clamp((14 - (S.fogLen || 14)) / 14 * 0.55, 0, 0.4);                  // thick-fog levels get a veil over everything
    if (veil > 0.01) { ctx.fillStyle = css(C.skyBot, 1, veil); ctx.fillRect(-20, -20, W + 40, H + 40); }
    drawWeather(RM, C); drawFx(RM); drawBolt();
    if (!vg || vgKey !== W + 'x' + H) { vgKey = W + 'x' + H; vg = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.hypot(W, H) * 0.62); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.42)'); }
    if (S.ltFlash > 0.02) { ctx.fillStyle = `rgba(235,240,255,${(S.ltFlash * 0.42).toFixed(2)})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
    ctx.fillStyle = vg; ctx.fillRect(-20, -20, W + 40, H + 40);
    ctx.restore();
    if (S.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${S.flash * 0.6})`; ctx.fillRect(0, 0, W, H); }
  }

  /* ---------------- main loop ---------------- */
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!S.paused) update(dt);
    render();
    requestAnimationFrame(frame);
  }
  ensurePeriods(); showMenu();
  requestAnimationFrame(frame);
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  window.__runner = { STARTS, beginStart, showStats, S, OB, CFG, TR, act, simulateGen, startRun, showMenu, levelInfo, update, render, save, LANES, bump, checkAch, showAch, REGULAR, HARD, THEMATIC, ensurePeriods, REALMS, TOD, setTheme, zap, UPG, buyUpg, showUpg, pickWeather, upLv };
})();
