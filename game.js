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
    realmLen: 600, levels: 10, hillSpeedK: 2.2, coinValue: 1
  };
  const OB = {
    low:  { y0: 0,   y1: 0.6, dep: 0.5, w: 0.86 },   // jump over
    wall: { y0: 0,   y1: 2.0, dep: 1.0, w: 0.86 },   // dodge sideways
    bar:  { y0: 0.9, y1: 1.6, dep: 0.4, w: 0.98 },   // slide under
    pit:  { y0: 0,   y1: 0.32, dep: 2.4, w: 0.9 },   // hole in the road: jump over it
    slider: { y0: 0, y1: 2.0, dep: 0.7, w: 0.8 },    // a wall sweeping across all three lanes
    gate: { y0: 0,   y1: 2.0, dep: 0.5, w: 0.9 },    // laser gate that blinks on and off
    cross: { y0: 0,  y1: 0.95, dep: 0.9, w: 1.4 },   // traffic crossing the road sideways: sidestep or jump
    drop: { y0: 0,   y1: 1.1,  dep: 0.8, w: 0.86 },  // something falls from above onto one lane (a shadow warns you), then lies there
    ramp: { y0: 0,   y1: -1,  dep: 2.2, w: 0.9 },    // launches you into the air (helps)
    boost: { y0: 0,  y1: -1,  dep: 2.5, w: 0.9 }     // speed strip (helps, but you get faster)
  };
  const SPECIAL = { pit: 1, slider: 1, gate: 1, ramp: 1, boost: 1, cross: 1, drop: 1 };
  const CROSS_P = 0.2, DROP_P = 0.2;                                       // chance, per biome you run through, that it holds crossing traffic / falling objects
  const DROP_H = 9, DROP_T = 0.85, DROP_LEAD = 0.25;                      // fall height, fall time, how long before you arrive it has landed
  function kin(o) {                                                         // position of a moving obstacle: a pure function of how far you are from it
    const tu = (o.z - S.dist) / Math.max(S.vel, 7);
    if (o.type === 'cross') o.x = o.xa - o.dir * o.vx * (tu > 0 ? Math.max(0, tu - 0.14) : Math.min(0, tu + 0.14));   // holds still while it crosses your row, so it only blocks the lanes it was warning about
    else { const u = clamp((tu - DROP_LEAD) / DROP_T, 0, 1); o.fy = tu > DROP_LEAD + DROP_T ? DROP_H : DROP_H * u * u; o.fp = tu > DROP_LEAD + DROP_T ? 0 : 1 - u; }
    if (o.type === 'drop' && o.fy === 0 && !o.landed) { o.landed = true; if (o.z - S.dist < 30) S.shake = Math.max(S.shake, 0.12); if (window.R3D && R3D.puff) for (let k = 0; k < 6; k++) R3D.puff(o.z + 0.4, o.x + (Math.random() - 0.5) * 0.7, 0.15, (Math.random() - 0.5) * 1.6, 0.8 + Math.random(), (Math.random() - 0.5), 0.9, 0.34); }
  }
  const gateOn = o => !o.open;                                  // deterministic: exactly one lane per gate row is open
  const gateLock = () => Math.max(15, (S.vel || 20) * 1.6);          // the gate shows which lane is open this far ahead

  /* ---------------- realms (placeholder themes) ---------------- */
  const REALMS = [
    { id: 'frost', name: 'Frost Plains', ridge: 'peaks', road: 'ice', edge: 'snow', shape: 'pine', sky: 'birds', clutter: 'rock', dieTitle: 'Frozen solid!',
      decor: [['pine', 5, 1, 3.2, 8], ['rock', 2, 0.9, 2.8, 7], ['glacier', 2, 1.3, 5, 10], ['spike', 2, 1, 3, 7], ['drift', 2, 1, 2.8, 8], ['penguin', 0.7, 0.9, 2.5, 4.5]],
      ui: { pbg: 'rgba(236,247,255,.97)', pbd: '#9fc4dd', ptx: '#17324d', acc: '#ff7a3d', accd: '#b9511f', acc2: '#3b82f6', acc2d: '#2455a8', alt: '#cfe6f3', altd: '#a9cde4', altx: '#17324d', obg: 'rgba(120,170,210,.5)', art: 'linear-gradient(#7fbdf0,#eaf6ff)', icon: '❄', star: '#e69a00' },
      skyTop: '#9fd0f5', skyBot: '#eaf6ff', g1: '#f6fbff', g2: '#e1eff9', s1: '#cfe6f3', s2: '#bdd9ea',
      line: '#9fc4dd', deco: '#5f98b8', deco2: '#86b9d3', low: '#4f86c6', wall: '#2e4f7a', bar: '#e0643a',
      w: { mixed: 5, wallPair: 2, lowRow: 1.5, barRow: 1.2, coinLine: 2.5, coinArc: 2 } },
    { id: 'ember', name: 'Ember Canyon', ridge: 'peaks', road: 'rock', edge: 'curb', shape: 'pillar', sky: 'vultures', clutter: 'rock', dieTitle: 'Burned up!',
      decor: [['pillar', 3, 1.2, 4, 9], ['boulder', 3, 1, 2.8, 7], ['cactus', 2.5, 1, 2.6, 6.5], ['deadtree', 1.5, 1, 3, 7], ['mesa', 1.6, 1.8, 7, 12], ['lizard', 0.7, 1, 2.4, 4]],
      ui: { pbg: 'rgba(62,30,24,.97)', pbd: '#ff9b5e', ptx: '#ffe3b5', acc: '#ff7a3d', accd: '#a8401a', acc2: '#ffb04a', acc2d: '#a8701a', alt: '#7a4130', altd: '#4a261c', altx: '#ffe3b5', obg: 'rgba(80,30,10,.55)', art: 'linear-gradient(#ff8a4a,#ffd9a0)', icon: '🔥', star: '#ffd84d' },
      skyTop: '#ff9b5e', skyBot: '#ffe3b5', g1: '#7a4130', g2: '#683528', s1: '#93503a', s2: '#7f4331',
      line: '#ffb04a', deco: '#b2542c', deco2: '#d06a38', low: '#ffd25a', wall: '#3a1d1a', bar: '#ff5a3c',
      w: { mixed: 5, wallPair: 3, lowRow: 1, barRow: 1.5, coinLine: 2, coinArc: 2 } },
    { id: 'neon', name: 'Neon Void', ridge: 'peaks', road: 'grid', edge: 'curb', shape: 'crystal', sky: 'drones', clutter: 'crystal', dieTitle: 'Glitched out!',
      decor: [['crystal', 4, 1.1, 3.4, 8], ['cube', 2, 1, 2.6, 7], ['pylon', 2, 1, 2.6, 6], ['antenna', 1.5, 1, 3, 8], ['jelly', 1.4, 1, 2.6, 6]],
      ui: { pbg: 'rgba(22,10,52,.97)', pbd: '#4de2ff', ptx: '#efe4ff', acc: '#ff4dd2', accd: '#9c1f84', acc2: '#4de2ff', acc2d: '#1f8da3', alt: '#35196e', altd: '#1d0e44', altx: '#efe4ff', obg: 'rgba(10,4,30,.68)', art: 'linear-gradient(#120830,#4a2090)', icon: '✦', star: '#ffd84d' },
      skyTop: '#120830', skyBot: '#35196e', g1: '#241552', g2: '#1b0f40', s1: '#2c1a63', s2: '#231552',
      line: '#4de2ff', deco: '#8a4dff', deco2: '#ff4dd2', low: '#4dffb0', wall: '#ff4dd2', bar: '#4de2ff',
      w: { mixed: 5, wallPair: 2.5, lowRow: 2, barRow: 1.5, coinLine: 2, coinArc: 2.5 } },
    { id: 'cave', name: 'Glow Caverns', cave: true, ridge: 'cave', road: 'stone', edge: 'rock', sky: 'bats', clutter: 'glowshroom', dieTitle: 'Lost in the dark!',
      decor: [['stalagmite', 4, 1.1, 3, 8], ['glowshroom', 3, 1, 2.6, 7], ['crystalcl', 3, 1.1, 3, 8], ['boulder', 2, 1, 2.8, 7], ['stalagmite', 2, 1.6, 6, 11]],
      skyTop: '#070d1a', skyBot: '#17304a', g1: '#4d566b', g2: '#424a5e', s1: '#2c3446', s2: '#252c3c',
      line: '#5ee6c8', deco: '#3b6f88', deco2: '#58b9cc', low: '#5ee6c8', wall: '#1c2230', bar: '#c98a45',
      w: { mixed: 5, wallPair: 2.5, lowRow: 1.5, barRow: 1.5, coinLine: 2, coinArc: 2 } },
    { id: 'swamp', name: 'Mire Marsh', ridge: 'hills', road: 'mud', edge: 'moss', sky: 'dragonflies', clutter: 'reeds', dieTitle: 'Sunk in the bog!',
      decor: [['cypress', 4, 1.2, 3, 8], ['reeds', 3, 1, 2.4, 6], ['pond', 2.5, 1.2, 3, 9], ['log', 1.5, 1, 2.6, 6], ['frog', 0.8, 1, 2.4, 4.5], ['shroom', 1.4, 1, 2.6, 6]],
      skyTop: '#76906c', skyBot: '#cbd9a2', g1: '#6a6444', g2: '#5b563a', s1: '#3e5c38', s2: '#34502f',
      line: '#c1cf68', deco: '#2f5a3b', deco2: '#4d8c50', low: '#6e4b2a', wall: '#2c2a20', bar: '#8a6a3a',
      w: { mixed: 5, wallPair: 2, lowRow: 2, barRow: 1.2, coinLine: 2.2, coinArc: 2 } },
    { id: 'city', name: 'Sunrise City', ridge: 'skyline', road: 'asphalt', edge: 'curbstone', sky: 'birds', clutter: 'hydrant', dieTitle: 'Hit the pavement!',
      decor: [['tower', 4, 1.3, 3.6, 9], ['shop', 2.5, 1.1, 3.4, 7], ['lamp', 3, 1, 2.4, 3.4], ['ctree', 2, 1, 2.6, 4], ['billboard', 1.3, 1.1, 3.2, 6], ['car', 1.6, 1, 2.5, 3.4]],
      skyTop: '#6db4ee', skyBot: '#e2f1ff', g1: '#50545e', g2: '#464a53', s1: '#a2a5ae', s2: '#92959f',
      line: '#f4f4ee', deco: '#7a89a6', deco2: '#aab9d2', low: '#f0a526', wall: '#a23d3d', bar: '#3c70d6',
      w: { mixed: 5, wallPair: 2.5, lowRow: 1.5, barRow: 2, coinLine: 2, coinArc: 2 } },
    { id: 'waste', name: 'Rust Wastes', ridge: 'skyline', ruin: true, road: 'cracked', edge: 'rubble', sky: 'crows', clutter: 'rubble', dieTitle: 'Wasted!',
      decor: [['ruin', 3.5, 1.3, 3.6, 9], ['wreck', 2.5, 1, 2.5, 5.5], ['barrel', 2, 1, 2.4, 4], ['pole', 2.5, 1, 2.6, 4], ['rubble', 2.2, 1, 2.4, 6], ['deadtree', 1.4, 1, 3, 7]],
      skyTop: '#8a7a62', skyBot: '#dcbf92', g1: '#5f5b52', g2: '#524e46', s1: '#7e6c50', s2: '#6d5d44',
      line: '#cbaa4c', deco: '#6f5f4a', deco2: '#927d5f', low: '#a5502c', wall: '#3a3733', bar: '#c9a64a',
      w: { mixed: 5, wallPair: 3, lowRow: 1.5, barRow: 1.5, coinLine: 1.8, coinArc: 2 } },
    { id: 'forest', name: 'Whisper Woods', ridge: 'hills', road: 'dirt', edge: 'grass', sky: 'birds', clutter: 'flowers', dieTitle: 'Lost in the woods!',
      decor: [['oak', 4, 1.2, 3, 8], ['pine', 3, 1.1, 3.2, 8], ['bush', 3, 1, 2.4, 5], ['stump', 1.5, 1, 2.6, 5], ['shroom', 1.4, 1, 2.6, 5], ['deer', 0.6, 1, 3, 6]],
      skyTop: '#8fcbea', skyBot: '#ecf7e4', g1: '#8b6b43', g2: '#7a5c39', s1: '#4f913e', s2: '#448235',
      line: '#d2b784', deco: '#2f6e3a', deco2: '#5ba44c', low: '#7a5230', wall: '#62666e', bar: '#92602a',
      w: { mixed: 5, wallPair: 2, lowRow: 2, barRow: 1.2, coinLine: 2.5, coinArc: 2.2 } },
    { id: 'beach', name: 'Sunny Shore', ridge: 'hills', road: 'sand', edge: 'foam', waterL: true, sky: 'gulls', clutter: 'shell', dieTitle: 'Washed up!',
      decor: [['palm', 4, 1.2, 3, 7], ['umbrella', 2.5, 1, 3, 6], ['castle', 1.2, 1, 2.6, 5], ['crab', 1.2, 1, 2.4, 4.5], ['beachrock', 2, 1, 3, 7]],
      decorL: [['buoy', 2, 1, 3.2, 8], ['wave', 3, 1, 3, 10], ['boat', 0.7, 1.3, 6, 11]],
      skyTop: '#4fb6f0', skyBot: '#d9f4ff', g1: '#f1db9f', g2: '#e7cc8a', s1: '#f7e7b9', s2: '#edda a3'.replace(' ', ''), l1: '#2db0de', l2: '#27a1d0',
      line: '#fff7dc', deco: '#2e9c6a', deco2: '#5dd08e', low: '#ea5b4a', wall: '#7c5b3b', bar: '#ffcc33',
      w: { mixed: 5, wallPair: 2, lowRow: 2, barRow: 1.2, coinLine: 2.5, coinArc: 2.5 } },
    { id: 'glade', name: 'Dream Glade', ridge: 'hills', road: 'tiles', edge: 'bloom', sky: 'wisps', clutter: 'flower', dieTitle: 'Woke up!',
      decor: [['bigshroom', 3.5, 1.3, 3.4, 8], ['glowtree', 3, 1.2, 3, 8], ['orb', 2.2, 1, 2.6, 7], ['flower', 3, 1, 2.4, 5.5], ['butterfly', 1.2, 1, 2.4, 5.5], ['crystal', 1.5, 0.9, 3.4, 8]],
      skyTop: '#a68be8', skyBot: '#ffd9f1', g1: '#dccdf6', g2: '#cdb9ef', s1: '#7fd8aa', s2: '#6fca9a',
      line: '#ff9fe1', deco: '#a45ad8', deco2: '#ff8bd2', low: '#ff8bd2', wall: '#7a4cb8', bar: '#5ed8c6',
      w: { mixed: 5, wallPair: 2.5, lowRow: 1.8, barRow: 1.5, coinLine: 2.2, coinArc: 2.4 } },
    { id: 'volcano', name: 'Magma Fields', ridge: 'peaks', road: 'obsidian', edge: 'lava', sky: 'vultures', clutter: 'rock', dieTitle: 'Melted!',
      decor: [['cone', 2.2, 1.7, 6, 12], ['vent', 3, 1, 2.6, 6.5], ['obsid', 3.5, 1.1, 2.8, 8], ['boulder', 2, 1, 2.8, 7], ['lavapool', 2, 1.2, 3, 9], ['deadtree', 0.8, 1, 3, 7]],
      skyTop: '#2a1424', skyBot: '#e0602c', g1: '#2e2833', g2: '#26212b', s1: '#3d2c31', s2: '#33262b',
      line: '#ff7a2a', deco: '#4a2e36', deco2: '#9a4228', low: '#ff6a1f', wall: '#17121c', bar: '#ffb02a',
      w: { mixed: 5, wallPair: 2.5, lowRow: 1.5, barRow: 1.5, coinLine: 2, coinArc: 2 } },
    { id: 'moon', name: 'Moon Basin', space: true, moon: true, ridge: 'peaks', road: 'regolith', edge: 'dust', sky: 'none', clutter: 'moonrock', dieTitle: 'Lost in space!',
      decor: [['crater', 3, 1.2, 2.8, 8], ['moonrock', 3, 1, 2.6, 7], ['lander', 0.5, 1, 4, 8], ['flagpole', 0.6, 1, 2.6, 5], ['dish', 1, 1, 3, 7], ['boulder', 1.5, 1, 3, 7]],
      skyTop: '#020307', skyBot: '#161a2c', g1: '#a3a3ae', g2: '#92929e', s1: '#7a7a86', s2: '#6c6c78',
      line: '#eef0ff', deco: '#43434f', deco2: '#62627a', low: '#b6b6c4', wall: '#d6d6e4', bar: '#ffd24a',
      w: { mixed: 5, wallPair: 2.5, lowRow: 1.8, barRow: 1.5, coinLine: 2.2, coinArc: 2.4 } },
    { id: 'cosmic', name: 'Cosmic Drift', space: true, ridge: 'none', road: 'starlane', edge: 'beam', sky: 'none', clutter: 'crystal', dieTitle: 'Swallowed by the void!',
      decor: [['asteroid', 3.5, 1, 2.8, 9], ['planetoid', 1.5, 1.4, 5, 10], ['crystal', 3, 1.1, 2.6, 7], ['orb', 2, 1, 2.6, 7], ['satellite', 1.2, 1, 3, 8]],
      skyTop: '#05031a', skyBot: '#2a1458', g1: '#1d1646', g2: '#171038', s1: '#120c2e', s2: '#0e0824',
      line: '#7ae6ff', deco: '#3a2a8a', deco2: '#a05cff', low: '#6ff0ff', wall: '#8a5cff', bar: '#ff6ad5',
      w: { mixed: 5, wallPair: 2.5, lowRow: 1.5, barRow: 1.5, coinLine: 2, coinArc: 2.2 } },
    { id: 'mine', name: 'Old Mineshaft', cave: true, mine: true, ridge: 'cave', road: 'rails', edge: 'rock', sky: 'bats', clutter: 'oreclump', dieTitle: 'Buried alive!',
      decor: [['torch', 3.2, 1, 2.3, 3.6], ['orecart', 1.2, 1, 3.4, 6], ['oreclump', 2.4, 1, 2.6, 6], ['rockwall', 3.2, 1.3, 4.2, 8], ['crates', 1.4, 1, 2.6, 5], ['barrel', 1, 1, 2.6, 5]],
      skyTop: '#0b0705', skyBot: '#35200f', g1: '#6e553a', g2: '#604a33', s1: '#3f3023', s2: '#35281d',
      line: '#ffb347', deco: '#7a5230', deco2: '#9a6c3c', low: '#9a6428', wall: '#4a382b', bar: '#c98f40',
      w: { mixed: 5, wallPair: 2.5, lowRow: 2, barRow: 2, coinLine: 2.2, coinArc: 2 } }
  ];
  // weather per biome: [type, weight]. clear / snow / rain / storm / fog / sand / embers / aurora / datarain
  const WXT = [[['snow', 5], ['clear', 3], ['fog', 2], ['aurora', 1.5], ['storm', 1.2]], [['embers', 4], ['clear', 3], ['sand', 3], ['storm', 1.3], ['rain', 1]], [['datarain', 5], ['clear', 2], ['storm', 2], ['fog', 1]],
    [['fireflies', 4], ['clear', 4], ['fog', 2]], [['fog', 4], ['rain', 3], ['fireflies', 3], ['storm', 1.3], ['clear', 1]], [['clear', 5], ['rain', 3], ['fog', 2], ['storm', 1.5]],
    [['ash', 4], ['sand', 3], ['clear', 2], ['storm', 1.5], ['fog', 1.5]], [['clear', 4], ['leaves', 3], ['rain', 3], ['fog', 2], ['storm', 1]], [['clear', 6], ['storm', 1.5], ['rain', 1], ['fog', 0.5]], [['petals', 4], ['clear', 3], ['fireflies', 3], ['aurora', 2]], [['ash', 4], ['embers', 4], ['clear', 2], ['storm', 1.5], ['fog', 1]], [['clear', 1]], [['clear', 1]], [['fog', 1], ['clear', 3]]];
  function pickWeather(ri) { if (REALMS[ri].space) return 'clear'; const t = WXT[ri]; let tot = 0; t.forEach(e => { tot += e[1]; }); let r = Math.random() * tot; for (const e of t) { r -= e[1]; if (r <= 0) return e[0]; } return t[0][0]; }
  const TOKN = [['Ice crystal', 'Ice crystals', [127, 220, 255]], ['Ember core', 'Ember cores', [255, 122, 46]], ['Neon chip', 'Neon chips', [255, 63, 208]], ['Glow pearl', 'Glow pearls', [90, 235, 205]], ['Marsh orb', 'Marsh orbs', [190, 215, 70]],
    ['City token', 'City tokens', [255, 190, 50]], ['Scrap bolt', 'Scrap bolts', [196, 150, 96]], ['Golden acorn', 'Golden acorns', [232, 168, 56]], ['Sea shell', 'Sea shells', [255, 150, 160]], ['Fairy dust', 'Fairy dust', [214, 150, 255]], ['Magma shard', 'Magma shards', [255, 96, 40]], ['Moon pebble', 'Moon pebbles', [206, 210, 232]], ['Star shard', 'Star shards', [150, 120, 255]], ['Gold nugget', 'Gold nuggets', [255, 196, 64]]];
  const NR = REALMS.length;
  // wings styles: feather, wax, mech, bat, insect, leaf, gull, butterfly, flame.  sled styles: classic, shell, board, cart, log, lily, hover, crystal, taxi, magma.
  const W3 = (id, name, cur, cost, style, c, page, x) => ({ id, slot: 'wings', name, cur, cost, style, c, page, x: x || {} });
  const S1 = (id, name, cur, cost, style, c, page) => ({ id, slot: 'sled', name, cur, cost, style, c: [c], page });
  const O3 = (id, name, cur, cost, c, page) => ({ id, slot: 'outfit', name, cur, cost, c, page });
  const ITEMS = [
    W3('w_classic', 'Classic wings', 'coins', 0, 'feather', [[240, 248, 255], [186, 212, 240], [255, 255, 255]], undefined, { ed: [140, 172, 214], arm: [150, 170, 200], arm2: [255, 255, 255] }),
    W3('w_feather', 'Golden feathers', 'coins', 250, 'feather', [[255, 214, 90], [240, 160, 40], [255, 248, 200]], undefined, { ed: [190, 120, 20], glow: [255, 210, 90] }),
    W3('w_crimson', 'Crimson wings', 'coins', 600, 'feather', [[232, 62, 72], [160, 30, 52], [255, 190, 190]], undefined, { ed: [110, 14, 34], arm: [90, 16, 30], arm2: [255, 190, 190] }),
    W3('w_daedalus', 'Daedalus wings', 'coins', 1200, 'wax', [[236, 220, 186], [196, 170, 120], [255, 196, 70]], undefined, {}),
    W3('w_storm', 'Storm wings', 'gems', 8, 'feather', [[70, 110, 235], [30, 50, 150], [255, 240, 90]], undefined, { ed: [255, 240, 90], bolt: true, glow: [90, 130, 255], arm: [30, 40, 120], arm2: [255, 240, 90] }),
    W3('w_steel', 'Steel falcon wings', 'gems', 15, 'blade', [[156, 168, 190], [66, 78, 100], [255, 90, 70]], undefined, { mode: 'steel' }),
    W3('w_frost', 'Ice wings', 0, 15, 'feather', [[170, 230, 255], [110, 190, 240], [255, 255, 255]], 0, { ed: [230, 250, 255], frost: true, glow: [170, 230, 255], arm: [120, 190, 240], arm2: [255, 255, 255] }),
    W3('w_ember', 'Flame wings', 1, 15, 'flame', [[255, 150, 50], [210, 70, 20], [255, 230, 120]], 1, { glow: [255, 140, 40] }),
    W3('w_neon', 'Neon wings', 2, 15, 'blade', [[60, 40, 140], [30, 20, 80], [255, 63, 208]], 2, { mode: 'neon', glow: [255, 63, 208] }),
    W3('w_bat', 'Bat wings', 3, 15, 'bat', [[60, 52, 92], [34, 30, 60], [90, 235, 205]], 3),
    W3('w_dragonfly', 'Dragonfly wings', 4, 15, 'insect', [[196, 226, 150], [140, 190, 90], [255, 255, 220]], 4),
    W3('w_pigeon', 'Pigeon wings', 5, 15, 'feather', [[170, 176, 190], [110, 116, 134], [255, 190, 50]], 5, { ed: [70, 74, 90], bars: [50, 54, 70], arm: [80, 84, 100], arm2: [255, 190, 50] }),
    W3('w_scrap', 'Scrap wings', 6, 15, 'blade', [[160, 116, 78], [96, 70, 50], [230, 190, 90]], 6, { mode: 'scrap' }),
    W3('w_leaf', 'Leaf wings', 7, 15, 'leaf', [[96, 180, 80], [52, 120, 56], [232, 168, 56]], 7),
    W3('w_gull', 'Gull wings', 8, 15, 'feather', [[250, 250, 252], [170, 186, 204], [255, 150, 160]], 8, { slim: true, tip: [40, 46, 60], spot: true, ed: [120, 134, 156], arm: [150, 160, 176], arm2: [255, 150, 160] }),
    W3('w_butterfly', 'Butterfly wings', 9, 15, 'butterfly', [[255, 150, 220], [150, 90, 230], [255, 240, 130]], 9),
    W3('w_moon', 'Moon moth wings', 11, 15, 'butterfly', [[226, 228, 242], [150, 156, 182], [255, 240, 170]], 11),
    W3('w_cosmic', 'Nebula wings', 12, 15, 'feather', [[150, 100, 255], [44, 22, 124], [122, 230, 255]], 12, { ed: [122, 230, 255], glow: [140, 90, 255], arm: [60, 30, 140], arm2: [122, 230, 255] }),
    W3('w_mine', 'Bat wings', 13, 15, 'feather', [[88, 66, 52], [46, 34, 28], [255, 190, 90]], 13, { slim: false, ed: [255, 190, 90], arm: [70, 52, 40], arm2: [255, 190, 90] }),
    W3('w_volcano', 'Magma wings', 10, 15, 'flame', [[255, 92, 30], [120, 22, 12], [255, 214, 96]], 10, { glow: [255, 92, 30] }),
    S1('s_default', 'Classic sled', 'coins', 0, 'classic', [255, 107, 74]),
    S1('s_shell', 'Turtle shell', 'coins', 400, 'shell', [88, 170, 84]),
    S1('s_frost', 'Ice sled', 0, 10, 'ice', [120, 200, 255], 0),
    S1('s_ember', 'Magma sled', 1, 10, 'magma', [255, 130, 40], 1),
    S1('s_neon', 'Hover sled', 2, 10, 'hover', [255, 63, 208], 2),
    S1('s_cave', 'Crystal sled', 3, 10, 'crystal', [90, 220, 200], 3),
    S1('s_swamp', 'Lily pad', 4, 10, 'lily', [96, 170, 70], 4),
    S1('s_city', 'Taxi sled', 5, 10, 'taxi', [255, 200, 40], 5),
    S1('s_waste', 'Shopping cart', 6, 10, 'cart', [150, 156, 166], 6),
    S1('s_forest', 'Log sled', 7, 10, 'log', [140, 92, 52], 7),
    S1('s_beach', 'Surfboard', 8, 10, 'board', [255, 120, 130], 8),
    S1('s_glade', 'Petal boat', 9, 10, 'petal', [255, 140, 210], 9),
    S1('s_volcano', 'Obsidian sled', 10, 10, 'magma', [74, 62, 96], 10),
    S1('s_moon', 'Lunar rover', 11, 10, 'hover', [214, 218, 234], 11),
    S1('s_cosmic', 'Comet board', 12, 10, 'board', [130, 96, 255], 12),
    S1('s_mine', 'Ore cart', 13, 10, 'cart', [150, 104, 60], 13),
    O3('o_default', 'Classic outfit', 'coins', 0, [[47, 111, 237], [255, 216, 77], [40, 60, 110]]),
    O3('o_hoodie', 'Red hoodie', 'coins', 300, [[214, 60, 58], [250, 250, 250], [48, 48, 64]]),
    O3('o_gold', 'Golden suit', 'gems', 20, [[250, 200, 60], [40, 40, 48], [90, 60, 30]]),
    O3('o_frost', 'Frost parka', 0, 20, [[120, 200, 255], [255, 255, 255], [60, 90, 140]], 0),
    O3('o_ember', 'Ember gear', 1, 20, [[200, 60, 30], [255, 194, 74], [70, 30, 24]], 1),
    O3('o_neon', 'Neon suit', 2, 20, [[100, 50, 210], [54, 230, 255], [30, 20, 80]], 2),
    O3('o_moon', 'Astronaut', 11, 20, [[236, 238, 246], [255, 210, 70], [90, 96, 120]], 11),
    O3('o_cosmic', 'Star traveller', 12, 20, [[76, 44, 168], [122, 230, 255], [24, 14, 60]], 12),
    O3('o_volcano', 'Lava smith', 10, 20, [[64, 52, 74], [255, 122, 40], [30, 24, 36]], 10),
    O3('o_cave', 'Explorer', 3, 20, [[70, 130, 140], [250, 210, 70], [50, 56, 70]], 3),
    O3('o_swamp', 'Swamp waders', 4, 20, [[150, 160, 60], [90, 70, 40], [60, 80, 50]], 4),
    O3('o_city', 'City courier', 5, 20, [[240, 120, 40], [250, 250, 250], [50, 60, 90]], 5),
    O3('o_waste', 'Scavenger', 6, 20, [[150, 130, 96], [200, 80, 50], [70, 62, 54]], 6),
    O3('o_forest', 'Ranger', 7, 20, [[70, 140, 70], [200, 150, 60], [90, 70, 50]], 7),
    O3('o_beach', 'Beach shirt', 8, 20, [[250, 130, 90], [255, 240, 200], [50, 140, 190]], 8),
    O3('o_glade', 'Dream cloak', 9, 20, [[170, 120, 240], [255, 190, 240], [90, 60, 150]], 9),
    O3('o_mine', 'Miner', 13, 20, [[214, 150, 50], [250, 240, 200], [70, 52, 40]], 13)
  ];
  ITEMS.forEach(i => { if (i.cost) i.cost = Math.round(i.cost * (i.cur === 'coins' ? 3 : i.cur === 'gems' ? 1.6 : 2)); });      // v0.8: the store lasts much longer
  const bon = a => Math.max(5, Math.round(a.bonus * 0.5 / 5) * 5);
  const itemOf = id => ITEMS.find(i => i.id === id);
  const eqItem = slot => itemOf(save.eq[slot]) || itemOf({ wings: 'w_classic', sled: 's_default', outfit: 'o_default' }[slot]);
  const owned = it => it.cost === 0 || !!save.own[it.id];
  const KEYS = ['skyTop', 'skyBot', 'g1', 'g2', 's1', 's2', 'l1', 'l2', 'line', 'deco', 'deco2', 'low', 'wall', 'bar'];
  const hex2rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  REALMS.forEach(r => { r.l1 = r.l1 || r.s1; r.l2 = r.l2 || r.s2; r.rgb = {}; KEYS.forEach(k => { r.rgb[k] = hex2rgb(r[k]); }); });
  const css = (c, f = 1, a = 1) => `rgba(${Math.min(255, c[0] * f) | 0},${Math.min(255, c[1] * f) | 0},${Math.min(255, c[2] * f) | 0},${a})`;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------- levels ---------------- */
  const TOD = { day: [0, 0], dawn: [0.25, 0.9], dusk: [0.4, 1], night: [0.85, 0] };
  const TODL = { day: 'Day', dawn: 'Dawn', dusk: 'Dusk', night: 'Night' };
  // name, time of day, weather strength, fog length (smaller = thicker fog)
  const LV = [['First Snow', 'day', 0.5, 14, 'snow'], ['Dust Trail', 'day', 0.7, 14, 'sand'], ['Grid Entry', 'night', 0.6, 14, 'datarain'], ['Crystal Depths', 'dusk', 0.8, 13, 'fireflies'], ['Mire Walk', 'dusk', 0.9, 11, 'fog'], ['Downtown Dash', 'day', 0.6, 14, 'clear'],
    ['Rust Road', 'dusk', 1, 12, 'ash'], ['Greenwood', 'day', 0.9, 14, 'leaves'], ['Palm Coast', 'day', 0.6, 14, 'clear'], ['Dream Glade', 'dawn', 1, 14, 'petals'],
    ['Whiteout', 'day', 1.9, 8, 'snow'], ['Magma Pass', 'dusk', 1, 13, 'embers'], ['Pulse Lane', 'night', 1, 12, 'storm'], ['Deep Dark', 'night', 1, 10, 'fireflies'], ['Bog Storm', 'night', 1.2, 10, 'storm'], ['Rainy Streets', 'night', 1.2, 11, 'rain'],
    ['Dead Highway', 'dusk', 1.3, 11, 'sand'], ['Moonlit Woods', 'night', 1, 11, 'fireflies']];
  function levelInfo(n) {
    const L = LV[(n - 1) % LV.length];
    return { n, name: L[0], tod: L[1], wx: L[2], fog: L[3], weather: L[4], len: 3000 + 1500 * (n - 1), realm: (n - 1) % REALMS.length,
      v0: 11, v1: Math.min(25, 14 + n * 0.9), diff: Math.min(1, (n - 1) / 10), terr: Math.min(1, 0.25 + (n - 1) * 0.075) };
  }

  /* ---------------- save data & achievements ---------------- */
  let save = { best: 0, coins: 0, runs: 0, ach: [], lv: {}, unlocked: 1, mute: false, st: {}, mx: {}, day: { date: '', st: {}, done: [], tasks: [] }, week: { key: '', st: {}, done: [], tasks: [] } };
  // two accounts (e.g. personal + testing). Registry holds name/avatar, each account has its own save slot.
  const AVA = [['bolt', '#ff8a3d', '#c0451a'], ['star', '#ffd23f', '#c78a00'], ['frost', '#4fb6ff', '#1c68b8'], ['ember', '#ff6a3a', '#a81e0a'], ['neon', '#ff3fd0', '#6a1fc0'], ['wings', '#7ee0ff', '#3a7fd0'], ['sled', '#ff7a5a', '#b02e22'], ['car', '#ffb830', '#b86a00'], ['gem', '#3ee08c', '#0f8a58']];
  let PR = { active: 'p1', list: [{ id: 'p1', name: 'Player', ava: 0 }, { id: 'p2', name: 'Tester', ava: 6 }] };
  try { const j = JSON.parse(localStorage.getItem('runner-profiles') || 'null'); if (j && j.list && j.list.length === 2) PR = j; } catch (e) {}
  const prof = () => PR.list.find(p => p.id === PR.active) || PR.list[0];
  const saveKey = id => id === 'p1' ? 'runner-save' : 'runner-save-' + id;
  const persistPR = () => { try { localStorage.setItem('runner-profiles', JSON.stringify(PR)); } catch (e) {} };
  try { const j = JSON.parse(localStorage.getItem(saveKey(PR.active)) || 'null'); if (j) save = Object.assign(save, j); } catch (e) {}
  save.st = save.st || {}; save.mx = save.mx || {}; save.day = save.day || { date: '', st: {}, done: [], tasks: [] }; save.week = save.week || { key: '', st: {}, done: [], tasks: [] };
  save.lu = (save.lu && save.lu.length === 3) ? save.lu : [0, 0, 0]; save.unlocked = Math.min(save.unlocked || 1, 10); save.up = save.up || {}; save.gliders = save.gliders || 0; save.wingRand = !!save.wingRand; save.gems = save.gems || 0; save.tok = save.tok || []; while (save.tok.length < REALMS.length) save.tok.push(0); save.own = save.own || {}; save.eq = Object.assign({ wings: 'w_classic', sled: 's_default', outfit: 'o_default' }, save.eq || {}); save.lvTok = save.lvTok || {}; save.xp = save.xp || 0; save.ms = (save.ms && save.ms.list) ? save.ms : null;
  let frozen = false;
  const persist = () => { if (frozen) return; try { localStorage.setItem(saveKey(PR.active), JSON.stringify(save)); } catch (e) {} };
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
    { id: 'h_lvl6', name: 'Halfway there', desc: 'Finish 5 levels', stat: 'levels', goal: 5, bonus: 120 },
    { id: 'h_lvl12', name: 'Level master', desc: 'Finish all 10 levels', stat: 'levels', goal: 10, bonus: 400 },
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
    pw: { magnet: 0, x2: 0, boots: 0, dash: 0 }, boostT: 0, nextPow: 1e12,
    mode: 'menu', kind: 'endless', lvl: 0, info: null, len: 0, coinTotal: 0, paused: false, t: 0,
    segs: [], bag: [], curR: 0, mg: 0,
    dist: 0, speed: 0, vel: 0, coins: 0, order: [...Array(NR).keys()], start: null, intro: false, tacc: 0,
    laneIdx: 1, px: 0, camX: 0, py: 0, vy: 0, slide: 0, squash: 0,
    obs: [], gold: [], nextSpawn: 0, gen: { lastFree: [0, 1, 2] },
    from: 0, to: 0, tr: 1, shake: 0, flash: 0, deadT: 0, finT: 0, lastHit: null, achT: 0, stars: 0,
    weather: 'clear', wxI: 1, wxNext: null, ltT: 3, ltFlash: 0, bolt: null, thunderT: 0, clouds: [], mul: 1, mag: 0, shield: 0, coinMul: 1, prev: 0, zapT: 0, earned: 0, fogBase: 14
  };
  /* Endless pace: starts at 34 km/h on the dial, eases up to 84 km/h over 3 km and stays there (Engine upgrades add 3 % per level, up to 109 km/h). */
  const V0 = 8.5, V1 = 21, VRAMP = 3000, ENG = 0.03;
  const baseSpeed = z => (S.kind === 'level'
    ? lerp(S.info.v0, S.info.v1, Math.min(1, z / (S.info.len * 0.8)))
    : lerp(V0, V1, 1 - Math.pow(1 - Math.min(1, z / VRAMP), 1.7))) * (S.mul || 1);
  const diffAt = z => S.kind === 'level' ? S.info.diff : Math.min(1, z / 2600);
  // endless: fixed biomes, 750-1000 m each, random order, never the same biome twice in a row. Between two biomes there is a 60 m border zone.
  function ensureSegs(z) {
    const sg = S.segs;
    while (!sg.length || sg[sg.length - 1].end < z) {
      const prev = sg.length ? sg[sg.length - 1] : null;
      if (!S.bag.length) { S.bag = [...Array(NR).keys()]; for (let i = NR - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [S.bag[i], S.bag[j]] = [S.bag[j], S.bag[i]]; } if (prev && S.bag[S.bag.length - 1] === prev.r) { [S.bag[0], S.bag[S.bag.length - 1]] = [S.bag[S.bag.length - 1], S.bag[0]]; } }
      const r = S.bag.pop(), start = prev ? prev.end : 0, end = start + 750 + Math.floor(Math.random() * 251), ev = [];
      const roll = (kind, p) => { if (Math.random() >= p) return; const n = 1 + (Math.random() < 0.5 ? 1 : 0), lo = Math.max(start + 140, 350), hi = end - 90; if (hi - lo < 150) return; let z = lo + Math.random() * (hi - lo) * (n > 1 ? 0.45 : 1); for (let k = 0; k < n; k++) { ev.push({ kind, z: Math.round(z) }); z += 160 + Math.random() * 160; if (z > hi) break; } };
      roll('cross', CROSS_P); roll('drop', DROP_P); ev.sort((a, b) => a.z - b.z); for (let k = 1; k < ev.length; k++) if (ev[k].z - ev[k - 1].z < 90) ev[k].z = ev[k - 1].z + 90;
      sg.push({ r, start, end, ev });
    }
  }
  const segIdx = z => { const sg = S.segs; for (let i = 0; i < sg.length; i++) if (z < sg[i].end) return i; return sg.length - 1; };
  const BZ = 22;                                           // a biome melts into the next one over 2 x 22 m, no gate, no third colour
  const ss = t => t * t * (3 - 2 * t);
  // Border styles. To add your own: add a style here, then list the pair of biome ids in BORDER_PAIRS.
  const BSTYLE = {
    obsidian: { name: 'Obsidian shore', ground: [26, 22, 34], glow: [255, 110, 40], decor: [['obsid', 4, 1.2, 2.3, 5], ['vent', 2, 1, 2.4, 5], ['lavapool', 1.5, 1.2, 2.6, 6]] },
    steam: { name: 'Steaming meltwater', ground: [150, 205, 225], glow: [255, 255, 255], decor: [['vent', 4, 1, 2.3, 5], ['pond', 2.5, 1.1, 2.8, 6], ['rock', 2, 1, 2.6, 6]] },
    floe: { name: 'Ice floes', ground: [196, 232, 248], glow: [255, 255, 255], decor: [['drift', 3, 1, 2.4, 6], ['glacier', 2, 1.2, 3, 7], ['buoy', 1.5, 1, 2.8, 6]] },
    scorch: { name: 'Scorched earth', ground: [44, 32, 28], glow: [255, 150, 60], decor: [['deadtree', 3, 1, 2.4, 6], ['boulder', 2, 1, 2.6, 6], ['vent', 1, 1, 2.6, 5]] },
    reeds: { name: 'Reed shallows', ground: [96, 120, 70], glow: [220, 240, 130], decor: [['reeds', 4, 1, 2.2, 5], ['cypress', 1.5, 1, 3, 6], ['palm', 1.2, 1, 3, 6]] },
    tunnel: { name: 'Cave mouth', ground: [30, 34, 44], glow: [90, 235, 205], decor: [['stalagmite', 4, 1.1, 2.4, 6], ['boulder', 2, 1, 2.6, 6], ['glowshroom', 2, 1, 2.6, 6]] },
    glitch: { name: 'Glitch seam', ground: [30, 16, 64], glow: [77, 226, 255], decor: [['crystal', 3, 1, 2.6, 6], ['cube', 3, 1, 2.4, 5], ['pylon', 1.5, 1, 2.6, 5]] },
    rubble: { name: 'Ruined edge', ground: [84, 78, 70], glow: [255, 210, 120], decor: [['rubble', 3, 1, 2.4, 5], ['ruin', 1.5, 1.3, 3, 7], ['lamp', 1, 1, 2.4, 4]] },
    dust: { name: 'Moon dust', ground: [150, 150, 162], glow: [230, 232, 255], decor: [['crater', 3, 1.2, 2.4, 6], ['moonrock', 3, 1, 2.4, 6]] },
    rift: { name: 'Star rift', ground: [14, 8, 40], glow: [122, 230, 255], decor: [['asteroid', 3, 1, 2.4, 6], ['crystal', 2.5, 1, 2.4, 6], ['orb', 2, 1, 2.4, 6]] },
    gate: { name: 'Border', ground: [92, 96, 108], glow: [255, 240, 200], decor: [['boulder', 3, 1, 2.6, 6]] }
  };
  const BORDER_PAIRS = { 'beach|volcano': 'obsidian', 'frost|volcano': 'steam', 'ember|frost': 'steam', 'beach|frost': 'floe', 'beach|swamp': 'reeds', 'forest|swamp': 'reeds', 'forest|volcano': 'scorch', 'ember|forest': 'scorch', 'glade|volcano': 'scorch', 'city|waste': 'rubble', 'city|volcano': 'scorch', 'ember|volcano': 'obsidian', 'swamp|volcano': 'steam', 'ember|waste': 'rubble', 'beach|ember': 'scorch' };
  function borderKind(a, b) {
    const ia = REALMS[a].id, ib = REALMS[b].id, key = [ia, ib].sort().join('|'); if (BORDER_PAIRS[key]) return BORDER_PAIRS[key];
    if (ia === 'cosmic' || ib === 'cosmic') return 'rift'; if (ia === 'moon' || ib === 'moon') return 'dust';
    if (ia === 'cave' || ib === 'cave') return 'tunnel'; if (ia === 'neon' || ib === 'neon') return 'glitch';
    const hot = id => id === 'ember' || id === 'volcano' || id === 'waste', wet = id => id === 'beach' || id === 'swamp' || id === 'frost';
    if ((hot(ia) && wet(ib)) || (hot(ib) && wet(ia))) return 'steam'; return 'gate';
  }
  const borderName = (a, b) => BSTYLE[borderKind(a, b)].name;
  function bordInfo(z) {
    if (S.kind !== 'endless' || S.mode === 'menu') return null;
    for (let i = 0; i < S.segs.length - 1; i++) { const e = S.segs[i].end; if (z > e - BZ && z < e + BZ) return { a: S.segs[i].r, b: S.segs[i + 1].r, e, t: (z - (e - BZ)) / (2 * BZ), style: borderKind(S.segs[i].r, S.segs[i + 1].r) }; }
    return null;
  }
  const realmAt = z => S.mode === 'menu' ? S.from : S.kind === 'level' ? S.info.realm : (S.segs.length ? S.segs[segIdx(Math.max(0, z))].r : S.from);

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
  const heat = () => S.kind === 'endless' ? clamp((S.dist - 2000) / 8000, 0, 1) : 0;      // endless gets denser after 2 km
  // what one jump looks like at distance z: airtime, length (so coins can sit exactly on the arc the player flies)
  function jumpModel(z) {
    const moon = REALMS[realmAt(z)].moon ? 1 : 0, slope = sm(TR.sigma, z);
    const v = baseSpeed(z) * 0.9 * clamp(1 - CFG.hillSpeedK * slope, 0.75, 1.3) * (1 - 0.22 * moon);
    const vy0 = CFG.jumpV * (1 - 0.2 * moon), g = CFG.gravity * (1 - 0.5 * moon), T = 2 * vy0 / g;
    return { v, vy0, g, T, D: v * T };
  }
  // coins following the jump curve, centred on dz
  function arcCoins(coins, lane, centre, m, span = 0.8) {
    const n = clamp(Math.round(m.D * span / 1.5), 5, 9);
    for (let i = 0; i < n; i++) { const f = 0.5 + (i / (n - 1) - 0.5) * span, t = f * m.T; coins.push({ dz: centre - m.D / 2 + m.D * f, lane, y: 0.55 + m.vy0 * t - m.g * t * t / 2 }); }
  }
  function makePattern(kind, diff, speed, gen) {
    const rows = [], coins = [];
    const gap = () => rnd(0.9, 1.2) * Math.max(8, speed * 1.0) * (1 + 0.4 * (1 - diff));        // more room to react early on
    switch (kind) {
      case 'mixed': {
        const n = 1 + (RG() < diff * 0.7 ? 1 : 0) + (RG() < diff * 0.4 + 0.25 * heat() ? 1 : 0);
        const pObs = 0.22 + 0.3 * diff + 0.12 * heat(), wWall = 0.2 + 0.2 * diff;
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
        const l = rint(3); arcCoins(coins, l, OB.low.dep / 2, jumpModel(gen.z));
        break;
      }
      case 'barRow': rows.push({ dz: 0, lanes: fixRow(['bar', 'bar', 'bar'], gen) }); break;
      case 'pitRow': {
        const free = rint(3), lanes = ['pit', 'pit', 'pit']; if (RG() < 0.6) lanes[free] = 0; rows.push({ dz: 0, lanes: fixRow(lanes, gen) });
        const jm = jumpModel(gen.z); for (let l = 0; l < 3; l++) if (lanes[l] === 'pit' && RG() < 0.8) arcCoins(coins, l, OB.pit.dep / 2, jm);
        break;
      }
      case 'rampRun': {
        const l = rint(3), lanes = [0, 0, 0]; lanes[l] = 'ramp'; rows.push({ dz: 0, lanes });
        const jm = jumpModel(gen.z), vy = 14 * (1 - 0.3 * (jm.g < CFG.gravity ? 1 : 0)), T = 2 * vy / jm.g;
        for (let i = 0; i < 8; i++) { const f = 0.08 + 0.84 * i / 7, t = f * T; coins.push({ dz: -0.35 + jm.v * t, lane: l, y: 0.5 + vy * t - jm.g * t * t / 2 }); }
        break;
      }
      case 'boostRow': {
        const l = rint(3), lanes = [0, 0, 0]; lanes[l] = 'boost'; rows.push({ dz: 0, lanes });
        for (let i = 0; i < 8; i++) coins.push({ dz: 7 + i * 2.4, lane: l, y: 0.6 });
        break;
      }
      case 'gateRow': {
        const cand = []; for (let l = 0; l < 3; l++) if (gen.lastFree.some(a => Math.abs(a - l) <= 1)) cand.push(l);
        const open = cand[rint(cand.length)]; gen.lastFree = [open];
        rows.push({ dz: 0, lanes: ['gate', 'gate', 'gate'], open }); break;
      }
      case 'slider': rows.push({ dz: 0, lanes: [0, 'slider', 0] }); break;
      case 'cross': {
        const xa = [-1, 0, 1, -0.5, 0.5][rint(5)], dir = RG() < 0.5 ? -1 : 1, w = 1.4;
        rows.push({ dz: 0, lanes: [0, 'cross', 0], xa, dir, w, vx: 6 + 2.5 * diff }); gen.lastFree = [0, 1, 2]; break;
      }
      case 'drop': {
        const lanes = [0, 0, 0], l = rint(3); lanes[l] = 'drop'; if (diff > 0.5 && RG() < 0.5) lanes[(l + 1 + rint(2)) % 3] = 'drop';
        rows.push({ dz: 0, lanes }); gen.lastFree = [0, 1, 2].filter(k => !lanes[k]); break;
      }
      case 'coinLine': { const l = rint(3), n = 5 + rint(6); for (let i = 0; i < n; i++) coins.push({ dz: 4 + i * 2.2, lane: l, y: 0.6 }); break; }
      case 'coinArc': {
        const l = rint(3), lanes = [0, 0, 0]; lanes[l] = 'low'; fixRow(lanes, gen); rows.push({ dz: 0, lanes });
        arcCoins(coins, l, OB.low.dep / 2, jumpModel(gen.z));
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
      const wts = Object.assign({}, REALMS[realmAt(S.nextSpawn)].w);
      if (S.kind === 'endless') { const zz = S.nextSpawn; if (zz > 150) wts.rampRun = 1.3; if (zz > 250) wts.pitRow = 1.6; if (zz > 400) wts.boostRow = 0.9; if (zz > 700) wts.gateRow = 1.2; if (zz > 1000) wts.slider = 1.1; }
      let kind = S.nextSpawn < (S.kind === 'level' ? 60 : 130) ? 'coinLine' : pick(wts);
      if (S.kind === 'endless') { const sgi = S.segs[segIdx(S.nextSpawn)], ev = sgi && sgi.ev && sgi.ev.find(e => !e.done && S.nextSpawn >= e.z); if (ev) { ev.done = true; kind = ev.kind; } }
      S.gen.z = S.nextSpawn; const p = makePattern(kind, diffAt(S.nextSpawn), sp, S.gen);
      let z = S.nextSpawn, last = z;
      for (const row of p.rows) {
        z += row.dz; last = Math.max(last, z);
        if (z > lim) continue;
        for (let l = 0; l < 3; l++) { const t = row.lanes[l]; if (!t) continue; const ob = { z, lane: l, x: LANES[l], type: t };
          if (t === 'cross') { ob.xa = row.xa; ob.dir = row.dir; ob.w = row.w; ob.vx = row.vx; ob.x = row.xa - row.dir * row.vx * 3; } else if (t === 'drop') { ob.fy = DROP_H; ob.fp = 0; } else if (t === 'slider') { ob.cx = 0; ob.amp = 1.0; ob.sp = 1.5; ob.ph = Math.random() * 6.28; ob.x = ob.cx + ob.amp * Math.sin(ob.ph); } else if (t === 'gate') { ob.ph = l / 3; ob.open = row.open === l; }
          S.obs.push(ob); }
      }
      const base = S.nextSpawn; let maxCoin = base;
      for (const c of p.coins) { const cz = base + c.dz; maxCoin = Math.max(maxCoin, cz); if (cz > lim) continue; S.gold.push({ z: cz, x: LANES[c.lane], y: c.y, got: false }); S.coinTotal++; }
      S.nextSpawn = Math.max(last, maxCoin) + OB.wall.dep + Math.max(9, sp * 1.05) * (1 + 0.3 * (1 - diffAt(S.nextSpawn))) + rnd(0, 7);
    }
    spawnExtras();
  }
  // vehicle pickups, biome tokens and gems come from their own random streams, so a level looks the same on every phone
  let RXp = Math.random, RXt = Math.random, RXg = Math.random;
  const rr = (g, a, b) => a + g() * (b - a);
  const safeZ = (z, x) => { for (let k = 0; k < 8; k++) { if (!S.obs.some(o => Math.abs(o.x - x) < 0.5 && o.z + 1.2 > z - 1.5 && o.z < z + 1.5)) return z; z += 6; } return z; };
  const POW = {
    magnet: { name: 'Magnet', dur: 10, icon: 'magnet', col: [236, 72, 90], w: 3 },
    x2: { name: 'Double coins', dur: 10, icon: 'coin', col: [255, 196, 40], w: 3 },
    boots: { name: 'Jump boots', dur: 10, icon: 'boots', col: [70, 200, 110], w: 2.2 },
    dash: { name: 'Dash', dur: 4.5, icon: 'next', col: [60, 190, 255], w: 1.6 },
    shield: { name: 'Shield', dur: 0, icon: 'shield', col: [120, 150, 255], w: 1.3 }
  };
  const pickGap = () => rr(RXp, 800, 1400) * (1 - 0.08 * upLv('pfreq'));
  // a spot above a low barrier (jump for it) or under a bar (slide for it)
  function barSpot(z) {
    let best = null;
    for (const o of S.obs) if ((o.type === 'low' || o.type === 'bar') && o.z >= z && o.z < z + 40 && o.z < S.nextSpawn - 12 && (!best || o.z < best.z)) best = o;
    return best ? { z: best.z + 0.2, x: best.x, y: best.type === 'low' ? 1.55 : 0.4 } : null;
  }
  function spawnExtras() {
    const hi = Math.min(S.nextSpawn - 25, S.dist + CFG.viewFar + 30), lim = S.kind === 'level' ? S.len - 40 : 1e12;
    while (S.rideQ && S.rideQ.length && S.rideQ[0] < hi) { const zq = S.rideQ.shift(), l = Math.floor(RXp() * 3); S.picks.push({ z: safeZ(zq, LANES[l]), x: LANES[l], type: 'ride', got: false }); }
    while (S.nextPick < hi) {
      const l = Math.floor(RXp() * 3), z = safeZ(S.nextPick, LANES[l]), r = RXp() * 8; S.nextPick += pickGap(); if (z > lim) continue;
      let ty = r < 3 ? 'sled' : r < 6 ? 'wings' : 'car';
      if (ty === 'wings') { if (z - (S.lastWingZ == null ? -4500 : S.lastWingZ) >= 7000) S.lastWingZ = z; else ty = r < 4.5 ? 'sled' : 'car'; }      // wings are rare: one per 7000 m at most
      S.picks.push({ z, x: LANES[l], type: ty, got: false });
    }
    while (S.nextTok < hi) {
      const l = Math.floor(RXt() * 3); let z = S.nextTok, x = LANES[l], y = 0.8; S.nextTok += rr(RXt, 240, 420);
      const sp = RXt() < 0.55 ? barSpot(z) : null; if (sp) { z = sp.z; x = sp.x; y = sp.y; } else z = safeZ(z, x);
      if (S.kind === 'level' || z > lim) continue; S.toks.push({ z, x, y, realm: realmAt(z), type: 'tok', got: false });
    }
    while (S.kind === 'endless' && S.nextPow < hi) {
      const l = Math.floor(Math.random() * 3), z = safeZ(S.nextPow, LANES[l]); S.nextPow += rr(Math.random, 380, 720);
      const ks = Object.keys(POW), ws = ks.map(k => POW[k].w); let r = Math.random() * ws.reduce((a, b) => a + b, 0), ty = ks[0]; for (let i = 0; i < ks.length; i++) { r -= ws[i]; if (r <= 0) { ty = ks[i]; break; } }
      S.picks.push({ z, x: LANES[l], type: ty, got: false });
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
      case 'tool': return st.aim || t < 0.45 ? 0 : lerp(1.7, 1, Math.min(1, (t - 0.45) / 1.4));
      case 'sled': return lerp(0.55, 1, Math.min(1, t / 1.2));
      case 'foot': return t < 2.2 ? 0.85 : lerp(0.85, 1, Math.min(1, (t - 2.2) / 0.7));
      case 'sling': return t < 0.6 ? 0 : lerp(1.5, 1, Math.min(1, (t - 0.6) / 1.0));
      case 'cata': return t < 0.6 ? 0 : lerp(1.8, 1, Math.min(1, (t - 0.6) / 1.3));
      case 'rocket': return lerp(1.6, 1, Math.min(1, t / 2.2));
      default: return 1;
    }
  }
  function stepStart(dt) {
    const st = S.start; if (!st || st.done) return; if (st.type === 'tool') { if (st.aim) { st.p = 0.5 - 0.5 * Math.cos(S.t * 3.4); return; } st.t += dt; if (!st.fired && st.t >= 0.45) { st.fired = true; S.py = 0.3; S.vy = 8 + 6 * st.f; sfx.jump(); S.shake = 0.35; } if (st.fired && st.t > 0.9 && S.py <= 0.001) { st.done = true; S.intro = false; S.py = 0; S.vy = 0; } return; } st.t += dt;
    if (st.type === 'chute' && S.py > 0) S.vy = -2.6;
    if ((st.type === 'sling' || st.type === 'cata') && !st.fired && st.t >= 0.6) { st.fired = true; S.py = 0.3; S.vy = st.type === 'sling' ? 12 : 15; sfx.jump(); S.shake = 0.35; }
    if (st.type === 'foot' && st.t >= 2.2 && st.t < 2.9) { S.py = 0.9 * Math.sin(Math.PI * (st.t - 2.2) / 0.7); S.vy = 0; }
    const air = st.type === 'sling' || st.type === 'cata' || st.type === 'chute';
    if ((air && st.t > 0.9 && S.py <= 0.001) || (!air && st.t >= STARTS[st.type].dur)) { st.done = true; S.intro = false; S.py = 0; S.vy = 0; }
  }
  const pickStart = () => { let tot = 0; for (const k in STARTS) tot += STARTS[k].w; let r = Math.random() * tot; for (const k in STARTS) { r -= STARTS[k].w; if (r <= 0) return k; } return 'sled'; };

  /* ---------------- Levels: gear progression (launch / endurance / ride), v0.9 ---------------- */
  // Reach is counted in metres. A level of length L needs the top of tier k in all three lines (k = level number); a lazy launch or a missed tier is
  // paid back by coins (each coin refuels a little) and by how well you play.
  const GEAR = [
    { id: 'launch', name: 'Launch', icon: 'bolt', share: 0.40, tools: ['Football kick', 'Slingshot', 'Crossbow', 'Catapult', 'Trebuchet', 'Springboard', 'Cannon', 'Rail launcher', 'Rocket', 'Portal'], what: 'How far the first push carries you.' },
    { id: 'endur', name: 'Endurance', icon: 'shield', share: 0.35, tools: ['Trainers', 'Running shoes', 'Spiked boots', 'Spring soles', 'Carbon shoes', 'Hydration pack', 'Power gel', 'Exo legs', 'Jet boots', 'Anti-gravity boots'], what: 'How long you can keep running before your energy is gone.' },
    { id: 'ride', name: 'Ride', icon: 'sled', share: 0.25, tools: ['Bicycle', 'Scooter', 'Moped', 'Motorbike', 'Quad bike', 'Buggy', 'Sports car', 'Rally car', 'Hoverbike', 'Formula bolide'], what: 'A vehicle waits on the track (never more than once per 1500 m) and carries you for a stretch.' }
  ];
  const RIDE_STYLE = ['bicycle', 'scooter', 'moped', 'motorbike', 'quad', 'buggy', 'sports', 'rally', 'hover', 'formula'];
  const RIDE_COL = [[60, 130, 230], [60, 200, 170], [250, 200, 70], [70, 72, 86], [90, 160, 70], [236, 88, 52], [220, 40, 50], [40, 90, 200], [60, 230, 240], [230, 30, 30]];
  const RIDE_MUL = [1.15, 1.22, 1.3, 1.42, 1.48, 1.58, 1.7, 1.78, 1.92, 2.1];
  const lvLen = k => 3000 + 1500 * (k - 1);
  const gearTarget = (g, k) => GEAR[g].share * lvLen(k);
  const gearVal = (g, n) => { const k = Math.floor(n / 5) + 1, l = n % 5, T = gearTarget(g, k), a = k === 1 ? 0.5 * T : gearTarget(g, k - 1) * 1.03; return a + (T - a) * l / 4; };
  const gearCost = (g, n) => { const k = Math.floor(n / 5), l = n % 5; return Math.max(10, Math.round(25 * Math.pow(1.3, k) * (l === 0 ? 2.2 : 1 + 0.35 * (l - 1)) * [1.1, 1, 1.2][g] / 5) * 5); };
  const gearN = g => (save.lu && save.lu[g]) || 0;
  const gearTier = g => Math.floor(gearN(g) / 5);
  const gearCanBuy = g => { const n = gearN(g); return n < 49 && Math.floor((n + 1) / 5) + 1 <= save.unlocked; };
  function buyGear(g) {
    const n = gearN(g); if (n >= 49) return;
    if (!gearCanBuy(g)) { toast('Locked', 'Finish the level to unlock the next tool'); return; }
    const c = gearCost(g, n + 1); if (save.coins < c) { toast('Not enough coins'); return; }
    save.coins -= c; save.lu[g] = n + 1; bump('gear'); persist(); sfx.ach(); showLgear();
  }
  const rideCount = len => Math.max(1, Math.floor((len - 900) / 1500) + 1);
  const levelReady = k => { const len = lvLen(k); return (gearVal(0, gearN(0)) * 0.94 + gearVal(1, gearN(1)) + gearVal(2, gearN(2))) / len; };
  function beginTool() { S.start = { type: 'tool', tool: gearTier(0), t: 0, aim: true, p: 0, f: 1, done: false }; S.intro = true; }
  function fireLaunch() {
    const st = S.start; if (!st || !st.aim) return;
    st.aim = false; st.t = 0; st.f = 0.88 + 0.12 * st.p; S.energy += gearVal(0, gearN(0)) * st.f; S.eMax = S.energy; sfx.slide();
    showBanner(st.p > 0.92 ? 'Perfect launch!' : st.p > 0.6 ? 'Good launch' : 'Weak launch', GEAR[0].tools[st.tool]);
  }
  function startRide() {
    const tier = gearTier(2), len = S.rideLen || 300;
    S.veh = { type: 'car', ride: true, tier, d0: S.dist, len, t: 1, max: 1, mul: RIDE_MUL[tier] }; S.wingIt = null; S.grace = 0; S.slide = 0; bump('pk_ride'); sfx.ach();
    showBanner(GEAR[2].tools[tier] + '!', 'Ride!');
  }

  /* ---------------- run control ---------------- */
  function hideAll() { ['menu', 'over', 'pause', 'levels', 'ach', 'stats', 'upg', 'prof', 'lgear', 'more'].forEach(id => $(id).classList.add('hidden')); $('upg').classList.remove('open'); }
  function startRun(kind, lvl) {
    kind = kind || S.kind; lvl = lvl || S.lvl; ensureMissions(); S.msDone = 0; S.msCoins = 0;
    const info = kind === 'level' ? levelInfo(lvl) : null;
    RG = kind === 'level' ? mulberry(1000 + lvl) : Math.random;
    trackInit(kind === 'level' ? mulberry(5000 + lvl) : Math.random, kind === 'level' ? () => info.terr : z => Math.min(1, 0.3 + z / 2500));
    const order = [...Array(NR).keys()]; if (!info) for (let i = NR - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    S.segs = []; S.bag = []; if (!info) ensureSegs(1500);
    const r0 = info ? info.realm : S.segs[0].r, stype = info ? null : pickStart(), mul0 = 1 + ENG * upLv('engine');
    CFG.viewFar = Math.round(64 * Math.min(1.5, 1 + (mul0 - 1) * 1.2));       // see further when you go faster
    RXp = kind === 'level' ? mulberry(9100 + lvl) : Math.random; RXt = kind === 'level' ? mulberry(9200 + lvl) : Math.random; RXg = Math.random;
    const mask = kind === 'level' ? (save.lvTok[lvl] || 0) : 0;
    Object.assign(S, { mg: 0, curR: r0, order, start: null, intro: false, tacc: 0, mode: 'play', kind, lvl, info, fogBase: info ? info.fog : 14, fogLen: info ? info.fog : 14, wx: info ? info.wx : 0.8, weather: info ? info.weather : pickWeather(r0), wxI: 1, wxNext: null, ltT: 2, ltFlash: 0, bolt: null, thunderT: 0, clouds: [], mul: mul0, mag: upLv('magnet'), shield: upLv('shield'), coinMul: 1 + 0.2 * upLv('coins') + missionBonus(), prev: 0, zapT: 0, earned: 0, picks: [], toks: [], veh: null, grace: 0, vm: 0.9, lastWingZ: null, runTok: 0, runGems: 0, airCoins: 0, pw: { magnet: 0, x2: 0, boots: 0, dash: 0 }, boostT: 0, nextPow: kind === 'level' ? 1e12 : rr(Math.random, 260, 520), nextPick: kind === 'level' ? rr(RXp, 500, 800) : rr(RXp, 350, 700), nextTok: rr(RXt, 120, 260), nextGem: rr(RXg, 800, 1500),
      lvQ: info ? [0, 1, 2].filter(i => !((mask >> i) & 1)).map(i => ({ z: info.len * (0.2 + 0.25 * i) + 10, idx: i, lane: (lvl * 2 + i) % 3 })) : [], len: info ? info.len : 1e12, coinTotal: 0, paused: false, dist: 0, vel: 0, coins: 0, laneIdx: 1, px: 0, camX: 0, py: 0, vy: 0, slide: 0, squash: 0,
      obs: [], gold: [], nextSpawn: 20, gen: { lastFree: [0, 1, 2] }, from: r0, to: r0, tr: 1, shake: 0, flash: 0, deadT: 0, finT: 0, lastHit: null, achT: 0, stars: 0, acc: 0 });
    S.speed = baseSpeed(0);
    if (info) {
      const nR = rideCount(info.len); S.rideQ = []; for (let i = 0; i < nR; i++) S.rideQ.push(900 + 1500 * i + RXp() * 200);
      S.rideLen = gearVal(2, gearN(2)) / nR; S.energy = gearVal(1, gearN(1)); S.eMax = S.energy; S.starveT = 0; S.nextPick = 1e12; S.coinMul *= 1 + 0.35 * (lvl - 1); beginTool();
    } else { S.rideQ = []; S.energy = 1e9; }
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
    if (S.kind === 'endless') { S.msDone = 0; S.msCoins = 0; S.rankCoins = 0; S.rankGems = 0; checkMissions(); giveXp(Math.floor(S.dist / 10) + S.coins + 12 * (S.msDone || 0)); }
    checkAch(); persist();
  }
  function finishLevel() {
    S.mode = 'finish'; S.finT = 0; sfx.win();
    const ratio = S.coinTotal ? (S.coins - S.airCoins) / S.coinTotal : 1, prevStars = save.lv[S.lvl] || 0;
    const rsv = Math.max(0, S.energy); S.stars = 1 + (rsv >= 0.03 * S.len ? 1 : 0) + (rsv >= 0.09 * S.len ? 1 : 0);
    bump('runs'); bump('levelsDone'); save.runs++; S.earned = Math.round(S.coins * S.coinMul); save.coins += S.earned + S.stars * 5; bumpMax('bestCoins', S.coins);
    S.runGems += (prevStars ? 0 : 1) + (S.stars === 3 && prevStars < 3 ? 2 : 0); save.gems += (prevStars ? 0 : 1) + (S.stars === 3 && prevStars < 3 ? 2 : 0);
    save.lv[S.lvl] = Math.max(save.lv[S.lvl] || 0, S.stars);
    save.unlocked = Math.max(save.unlocked, Math.min(CFG.levels, S.lvl + 1));
    checkAch(); persist();
  }
  const IC = (n, c, st) => `<svg class="i${c ? ' ' + c : ''}"${st ? ` style="color:${st}"` : ''}><use href="#i-${n}"/></svg>`;
  const starsHtml = (n, cls) => [0, 1, 2].map(k => `<svg class="st${k < n ? ' on' : ''}" style="--i:${k}"><use href="#i-star"/></svg>`).join('');
  const realmNow = () => S.kind === 'level' ? S.info.realm : (S.tr > 0.5 ? S.to : S.from);
  const setTheme = r => { document.body.className = 't' + r; };
  const CAUSE = { pit: 'Fell into a pit', slider: 'Hit a sweeping wall', gate: 'Zapped by a laser gate', energy: 'Ran out of energy', wall: 'Ran into a wall', low: 'Tripped over a barrier', bar: 'Hit the overhead bar', cross: 'Hit by crossing traffic', drop: 'Hit by falling debris' };
  const CAUSEX = { cross: { frost: 'Hit by a sled', ember: 'Hit by a rolling boulder', neon: 'Hit by a drone pod', cave: 'Hit by a rolling boulder', swamp: 'Hit by a rolling log', city: 'Hit by a train', waste: 'Hit by a rusty train', forest: 'Hit by a rolling log', beach: 'Hit by a beach ball', glade: 'Hit by a floating orb', volcano: 'Hit by a rolling boulder', moon: 'Hit by a rover', cosmic: 'Hit by a drone pod', mine: 'Hit by a minecart train' },
    drop: { frost: 'Hit by a falling icicle', ember: 'Hit by a falling boulder', neon: 'Hit by a falling panel', cave: 'Hit by a stalactite', swamp: 'Hit by a falling log', city: 'Hit by a falling crate', waste: 'Hit by falling debris', forest: 'Hit by a falling branch', beach: 'Hit by a coconut', glade: 'Hit by falling fruit', volcano: 'Hit by a lava bomb', moon: 'Hit by a meteor', cosmic: 'Hit by a comet', mine: 'Crushed by the ceiling' } };
  const tile = (v, l) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`;
  function rankHtml() { const rk = rankOf(save.xp); return `<div class="rk"><b>Rank ${rk.r}</b><span>+${S.xpGain || 0} XP${S.rankUp ? ' · Rank up! +' + S.rankCoins + ' coins' + (S.rankGems ? ' +' + S.rankGems + ' gems' : '') : ''}</span><div class="ab"><i style="width:${(rk.cur / rk.need * 100).toFixed(0)}%"></i></div></div>`; }
  function showOver() {
    const win = S.mode === 'finish', lv = S.kind === 'level', ri = realmNow(), R = REALMS[ri];
    setTheme(ri);
    $('oicU').setAttribute('href', '#i-' + R.id); $('orealm').textContent = R.name;
    $('otitle').textContent = win ? `Level ${S.lvl} complete` : R.dieTitle;
    const cause = `<div class="cause">${(S.lastHit && CAUSEX[S.lastHit.type] && CAUSEX[S.lastHit.type][REALMS[realmAt(S.dist)].id]) || CAUSE[S.lastHit && S.lastHit.type] || ''}</div>`;
    if (win) $('res').innerHTML = `<div class="stars">${starsHtml(S.stars)}</div><div class="tiles">${tile(S.coins + ' / ' + S.coinTotal, 'Coins')}${tile('+' + (S.stars * 5 + S.earned - S.coins), 'Bonus')}${S.runTok ? tile('+' + S.runTok, TOKN[realmNow()][1]) : ''}${S.runGems ? tile('+' + S.runGems, 'Gems') : ''}</div>`;
    else if (lv) $('res').innerHTML = `${cause}<div class="tiles">${tile(Math.floor(S.dist / S.len * 100) + '%', 'Progress')}${tile(S.earned, 'Coins')}${S.runTok ? tile('+' + S.runTok, 'Tokens') : ''}</div>`;
    else $('res').innerHTML = `${cause}${S.dist > 20 && Math.floor(S.dist) >= save.best ? '<div class="tag">New best</div>' : ''}<div class="tiles">${tile(Math.floor(S.dist) + ' m', 'Distance')}${tile(save.best + ' m', 'Best')}${tile(S.earned, 'Coins')}${S.runTok ? tile('+' + S.runTok, 'Tokens') : ''}${S.runGems ? tile('+' + S.runGems, 'Gems') : ''}${tile(save.coins, 'In your wallet')}</div>${rankHtml()}${msCompact()}`;
    $('next').classList.toggle('hidden', !(win && S.lvl < CFG.levels));
    $('toLevels').classList.add('hidden');
    $('retry').querySelector('span').textContent = lv ? 'Retry level' : 'Run again';
    $('over').classList.remove('hidden');
  }
  function snd() { $('sndU').setAttribute('href', save.mute ? '#i-mute' : '#i-snd'); $('sndL').textContent = save.mute ? 'Sound off' : 'Sound'; }
  function showMenu() {
    persist(); S.mode = 'menu'; S.kind = 'endless'; S.paused = false; RG = Math.random; trackInit(Math.random, () => 0.45); S.dist = 0; S.obs = []; S.gold = []; S.picks = []; S.toks = []; S.veh = null; S.grace = 0; S.vm = 0.9; S.len = 1e12; S.tr = 1; S.fogLen = 14; S.wx = 0.8;
    const r = Math.floor(Math.random() * REALMS.length); S.from = S.to = r; S.weather = pickWeather(r); S.wxI = 1; S.wxNext = null; S.clouds = []; S.bolt = null; S.fogBase = 14; S.menuTod = TOD[['day', 'day', 'dusk', 'night', 'dawn'][Math.floor(Math.random() * 5)]]; setTheme(r);
    ensureMissions(); const rk = rankOf(save.xp);
    $('best').innerHTML = save.best ? `Rank <b>${rk.r}</b> &nbsp;·&nbsp; Best <b>${save.best} m</b>` : `Rank <b>${rk.r}</b> &nbsp;·&nbsp; Ready when you are`;
    $('mCoins').textContent = save.coins; $('mGems').textContent = save.gems; snd(); updProfChip();
    hideAll(); $('menu').classList.remove('hidden'); $('prog').classList.add('hidden');
    $('pwr').innerHTML = ''; S._pk = ''; ['dist', 'coins', 'pbtn', 'speed', 'shd', 'tokc', 'vehc', 'glc', 'enc', 'lm'].forEach(id => $(id).classList.add('hidden'));
    const tot = ALL_LIFETIME().length + 0, got = save.ach.length; $('achCount').textContent = `${got}/${tot}`;
    $('stDot').classList.toggle('hidden', !UPG.some(u => upLv(u.id) < u.max && save.coins >= u.cost(upLv(u.id))));
  }
  /* ---------------- account & settings ---------------- */
  const avaHtml = (i, cls) => { const a = AVA[i] || AVA[0]; return `<span class="ava ${cls || ''}" style="background:linear-gradient(135deg,${a[1]},${a[2]})">${IC(a[0])}</span>`; };
  let confirmKey = '', confirmTO = 0;
  function showProf() {
    const me = prof(), box = $('profBody'); box.textContent = '';
    const sec = (t) => { const d = document.createElement('div'); d.className = 'sh'; d.textContent = t; return d; };
    box.appendChild(sec('Account'));
    const accs = document.createElement('div'); accs.className = 'accs';
    PR.list.forEach(p => {
      const el = document.createElement('button'); el.className = 'acc' + (p.id === PR.active ? ' on' : '');
      let st = {}; try { st = JSON.parse(localStorage.getItem(saveKey(p.id)) || '{}') || {}; } catch (e) {}
      el.innerHTML = avaHtml(p.ava) + `<span class="an"></span><small>${p.id === PR.active ? 'Playing now' : 'Tap to switch'} · ${(st.lv ? Object.keys(st.lv).length : 0)} levels · best ${st.best || 0} m</small>`;
      el.querySelector('.an').textContent = p.name;
      el.onclick = () => { if (p.id === PR.active) return; persist(); frozen = true; PR.active = p.id; persistPR(); location.reload(); };
      accs.appendChild(el);
    });
    box.appendChild(accs);
    box.appendChild(sec('Your profile'));
    const nm = document.createElement('input'); nm.className = 'nameIn'; nm.maxLength = 14; nm.value = me.name; nm.placeholder = 'Name'; nm.setAttribute('autocomplete', 'off');
    nm.oninput = () => { me.name = nm.value.trim().slice(0, 14) || 'Player'; persistPR(); updProfChip(); };
    nm.onfocus = () => nm.select(); box.appendChild(nm);
    const av = document.createElement('div'); av.className = 'avas';
    AVA.forEach((a, i) => { const b = document.createElement('button'); b.className = 'avab' + (i === me.ava ? ' on' : ''); b.innerHTML = avaHtml(i); b.onclick = () => { me.ava = i; persistPR(); updProfChip(); showProf(); }; av.appendChild(b); });
    box.appendChild(av);
    box.appendChild(sec('Settings'));
    const snd2 = document.createElement('button'); snd2.className = 'btn alt'; snd2.innerHTML = IC(save.mute ? 'mute' : 'snd') + `<span>Sound: ${save.mute ? 'off' : 'on'}</span>`;
    snd2.onclick = () => { save.mute = !save.mute; persist(); snd(); showProf(); }; box.appendChild(snd2);
    box.appendChild(sec('Start over (this account only)'));
    const rst = (key, label, sub, fn) => {
      const b = document.createElement('button'); b.className = 'btn danger' + (confirmKey === key ? ' sure' : '');
      b.innerHTML = `${IC('retry')}<span class="t">${confirmKey === key ? 'Tap again to confirm' : label}<small>${confirmKey === key ? 'This cannot be undone' : sub}</small></span>`;
      b.onclick = () => { if (confirmKey === key) { fn(); confirmKey = ''; persist(); toast('Progress reset'); showProf(); } else { confirmKey = key; clearTimeout(confirmTO); confirmTO = setTimeout(() => { confirmKey = ''; if (!$('prof').classList.contains('hidden')) showProf(); }, 4000); showProf(); } };
      box.appendChild(b);
    };
    rst('endless', 'Reset endless progress', 'Clears your best distance', () => { save.best = 0; save.mx.bestDist = 0; });
    rst('levels', 'Reset levels progress', 'Clears stars, unlocked levels, gear and collected tokens', () => { save.lv = {}; save.unlocked = 1; save.lvTok = {}; save.lu = [0, 0, 0]; });
    const nt = document.createElement('div'); nt.className = 'snote'; nt.textContent = 'Coins, gems, tokens, upgrades, items and awards are kept.'; box.appendChild(nt);
    hideAll(); $('prof').classList.remove('hidden');
  }
  function updProfChip() { const me = prof(); $('pcAva').innerHTML = avaHtml(me.ava); $('pcName').textContent = me.name; }
  const LEVELS_OPEN = false;
  function showLevels() {
    const grid = $('grid'); grid.textContent = ''; let tot = 0;
    for (let i = 1; i <= CFG.levels; i++) {
      const info = levelInfo(i), locked = i > save.unlocked, s = save.lv[i] || 0; tot += s;
      const c = document.createElement('div'); c.className = `lc r${info.realm}` + (locked ? ' locked' : '') + (i === save.unlocked && !s && LEVELS_OPEN ? ' cur' : '') + (LEVELS_OPEN ? '' : ' soonlv');
      c.innerHTML = `<div class="n">${i}</div><div class="nm">${info.name}</div><div class="ln">${(info.len / 1000).toFixed(1)} km · ${TODL[info.tod]}</div><div class="ln">${locked ? '' : 'Gear ' + Math.min(100, Math.round(levelReady(i) / 0.95 * 100)) + '%'}</div><div class="stz">${locked ? IC('lock') : starsHtml(s)}</div>${locked ? '' : `<div class="tkz">${[0, 1, 2].map(k => `<i class="${((save.lvTok[i] || 0) >> k) & 1 ? 'on' : ''}"></i>`).join('')}</div>`}`;
      c.onclick = LEVELS_OPEN ? () => startRun('level', i) : () => toast('Levels are coming soon', 'Upgrade your level gear meanwhile'); grid.appendChild(c);
    }
    $('lvStars').textContent = `${tot}/${CFG.levels * 3}`;
    const gk = Math.min(10, save.unlocked); $('lvShop').innerHTML = IC('flag') + `<span class="t">Level gear<small>Ready for level ${gk}: ${Math.min(100, Math.round(levelReady(gk) / 0.95 * 100))}%</small></span>`;
    $('lvSoon').style.display = LEVELS_OPEN ? 'none' : '';
    hideAll(); $('levels').classList.remove('hidden');
  }
  const UPG = [
    { id: 'engine', name: 'Engine', icon: 'bolt', max: 10, cost: l => Math.round(90 * Math.pow(1.55, l) / 5) * 5, eff: l => `Top ${Math.round(V1 * (1 + ENG * l) * 4)} km/h`, desc: 'A faster start and a higher top speed.' },
    { id: 'magnet', name: 'Magnet', icon: 'magnet', max: 5, cost: l => Math.round(150 * Math.pow(1.8, l) / 5) * 5, eff: l => l ? `Reach level ${l}` : 'Off', desc: 'Pulls in coins from a wider area.' },
    { id: 'coins', name: 'Coin bonus', icon: 'coin', max: 5, cost: l => Math.round(180 * Math.pow(1.9, l) / 5) * 5, eff: l => `+${l * 20}%`, desc: 'Every run pays out more.' },
    { id: 'vtime', name: 'Vehicle time', icon: 'wings', max: 5, cost: l => Math.round(135 * Math.pow(1.7, l) / 5) * 5, eff: l => `${12 + 2 * l} seconds`, desc: 'Sleds, wings and buggies last longer.' },
    { id: 'pfreq', name: 'Pickup finder', icon: 'sled', max: 5, cost: l => Math.round(165 * Math.pow(1.8, l) / 5) * 5, eff: l => `-${l * 8}% gap`, desc: 'Vehicles show up more often.' },
    { id: 'shield', name: 'Shield', icon: 'shield', max: 3, cost: l => [400, 1000, 2400][l], eff: l => l ? `${l} hit${l > 1 ? 's' : ''} per run` : 'None', desc: 'Absorbs crashes. It cannot stop lightning.' }
  ];
  const CURIC = c => c === 'coins' ? ['coin', 'gold'] : c === 'gems' ? ['gem', 'gem'] : [REALMS[c].id, '', css(TOKN[c][2])];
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
  const STABS = [['up', 'Upgrades', 'bolt'], ['wings', 'Wings', 'wings'], ['sled', 'Sleds', 'sled'], ['outfit', 'Outfits', 'star']].concat(REALMS.map((R, k) => [k, R.name.split(' ')[0], R.id]));
  function renderGear(box) {
    const k = Math.min(10, save.unlocked), rd = Math.min(100, Math.round(levelReady(k) / 0.95 * 100)), top = document.createElement('div'); top.className = 'hero one';
    top.innerHTML = tile(rd + '%', `Ready for level ${k}`); box.appendChild(top);
    const nt = document.createElement('div'); nt.className = 'snote'; nt.textContent = 'Levels need strong gear: a launch, endurance and a ride. Upgrade all three. Clearing a level unlocks the next tool.'; box.appendChild(nt);
    GEAR.forEach((G, g) => {
      const n = gearN(g), tier = Math.floor(n / 5), l = n % 5, maxed = n >= 49, canBuy = gearCanBuy(g), el = document.createElement('div'); el.className = 'uc';
      const cost = maxed ? 0 : gearCost(g, n + 1), can = canBuy && save.coins >= cost, swap = !maxed && (n + 1) % 5 === 0, nxt = maxed ? '' : G.tools[Math.floor((n + 1) / 5)];
      const need = Math.floor((n + 1) / 5);
      el.innerHTML = `<div class="ui sw pv" style="background:linear-gradient(135deg,#25405f,#17263a)">${g === 1 ? IC('shield') : '<canvas width="132" height="132"></canvas>'}</div><div class="ub"><div class="un">${G.tools[tier]}<small>${G.name} · tool ${tier + 1} / 10</small></div><div class="pips">${Array.from({ length: 5 }, (_, i) => `<i${i <= l ? ' class="on"' : ''}></i>`).join('')}</div><div class="ue">${swap ? 'Next: new tool, ' + nxt : maxed ? 'Fully upgraded' : ''}</div></div>` +
        `<button class="btn buy ${maxed ? 'max' : !canBuy ? 'no' : can ? '' : 'no'}">${maxed ? 'Max' : !canBuy ? IC('lock') + `<span>Level ${need}</span>` : `<span>${cost}</span>${IC('coin', 'gold')}`}</button>`;
      el.querySelector('.buy').onclick = () => buyGear(g); box.appendChild(el);
      const pc = el.querySelector('canvas'); if (pc) { try { g === 0 ? previewLaunch(pc, tier) : previewRide(pc, tier); } catch (e) {} }
    });
  }
  function buildDrawer() {
    const d = $('stDrawer'); d.innerHTML = '<div class="dh">Your runner</div>';
    STABS.forEach((t, i) => {
      if (i === 4) d.insertAdjacentHTML('beforeend', '<div class="dh">Biome shops</div>');
      const k = t[0], isR = typeof k === 'number', b = document.createElement('button'); b.className = 'dr' + (i === stTab ? ' on' : '');
      b.innerHTML = IC(t[2], '', isR ? css(TOKN[k][2]) : '') + `<span>${t[1]}</span>` + (isR ? `<em>${save.tok[k]}</em>` : '');
      b.onclick = () => showUpg(i); d.appendChild(b);
    });
  }
  function showUpg(tab) {
    const picked = typeof tab === 'number'; if (picked) stTab = tab;
    const box = $('upgList'), keep = picked ? 0 : box.scrollTop; box.textContent = '';
    const key = STABS[stTab][0], isR = typeof key === 'number';
    $('stTitle').textContent = isR ? REALMS[key].name.split(' ')[0] + ' shop' : STABS[stTab][1];
    $('wallet').innerHTML = `<span>${IC('coin', 'gold')}${save.coins}</span><span>${IC('gem', 'gem')}${save.gems}</span>` + (isR ? `<span>${IC(REALMS[key].id, '', css(TOKN[key][2]))}${save.tok[key]} ${TOKN[key][1]}</span>` : '');
    buildDrawer();
    if (key === 'up') {
      const mul = 1 + ENG * upLv('engine'), hero = document.createElement('div'); hero.className = 'hero one';
      hero.innerHTML = tile(`${Math.round(V0 * mul * 4)} – ${Math.round(V1 * mul * 4)} km/h`, 'Your speed range'); box.appendChild(hero);
      for (const u of UPG) {
        const lv = upLv(u.id), maxed = lv >= u.max, cost = maxed ? 0 : u.cost(lv), can = save.coins >= cost, el = document.createElement('div'); el.className = 'uc';
        el.innerHTML = `<div class="ui">${IC(u.icon)}</div><div class="ub"><div class="un">${u.name}<small>${lv} / ${u.max}</small></div><div class="ud">${u.desc}</div><div class="pips">${Array.from({ length: u.max }, (_, k) => `<i${k < lv ? ' class="on"' : ''}></i>`).join('')}</div><div class="ue">${u.eff(lv)}${maxed ? '' : ' → ' + u.eff(lv + 1)}</div></div>` +
          `<button class="btn buy ${maxed ? 'max' : can ? '' : 'no'}">${maxed ? 'Max' : `<span>${cost}</span>${IC('coin', 'gold')}`}</button>`;
        el.querySelector('.buy').onclick = () => buyUpg(u.id); box.appendChild(el);
      }
    } else {
      const list = typeof key === 'string' ? ITEMS.filter(i => i.slot === key) : ITEMS.filter(i => i.page === key);
      if (typeof key === 'number') { const n = document.createElement('div'); n.className = 'snote'; n.textContent = `${TOKN[key][1]} drop only in the ${REALMS[key].name} (endless runs and its levels). Levels in this biome hold 3 one-time pickups each.`; box.appendChild(n); }
      if (key === 'wings') {
        const gl = document.createElement('div'); gl.className = 'uc';
        gl.innerHTML = `<div class="ui">${IC('wings')}</div><div class="ub"><div class="un">Glider <small>${save.gliders} left</small></div><div class="ud">Double-tap while running to fly for about 12 seconds.</div></div><button class="btn buy ${save.coins >= 120 ? '' : 'no'}"><span>120</span>${IC('coin', 'gold')}</button>`;
        gl.querySelector('.buy').onclick = () => { if (save.coins < 120) { toast('Not enough coins'); return; } save.coins -= 120; save.gliders++; persist(); sfx.ach(); showUpg(); };
        box.appendChild(gl);
        const rn = document.createElement('div'); rn.className = 'uc';
        rn.innerHTML = `<div class="ui">${IC('star')}</div><div class="ub"><div class="un">Random design</div><div class="ud">Each flight uses a different wing design you own.</div></div><button class="btn buy ${save.wingRand ? 'max' : 'eq'}">${save.wingRand ? 'On' : 'Off'}</button>`;
        rn.querySelector('.buy').onclick = () => { save.wingRand = !save.wingRand; persist(); sfx.coin(); showUpg(); };
        box.appendChild(rn);
      }
      for (const it of list) {
        const own = owned(it), on = save.eq[it.slot] === it.id, ci = CURIC(it.cur), can = curBal(it.cur) >= it.cost, el = document.createElement('div'); el.className = 'uc';
        const col = it.c[0], g2 = it.c[1] || it.c[0];
        el.innerHTML = `<div class="ui sw ${it.slot === 'outfit' ? '' : 'pv'}" style="background:linear-gradient(135deg,${css(col, 0.55)},${css(g2, 0.35)})">${it.slot === 'outfit' ? IC('star') : '<canvas width="132" height="132"></canvas>'}</div><div class="ub"><div class="un">${it.name}</div><div class="ud">${{ wings: 'Wing design', sled: 'Sled skin', outfit: 'Runner outfit' }[it.slot]}</div></div>` +
          `<button class="btn buy ${on ? 'max' : own ? 'eq' : can ? '' : 'no'}">${on ? 'Equipped' : own ? 'Equip' : `<span>${it.cost}</span>${IC(ci[0], ci[1], ci[2])}`}</button>`;
        el.querySelector('.buy').onclick = () => buyItem(it); box.appendChild(el); const pc = el.querySelector('canvas'); if (pc) { try { it.slot === 'sled' ? previewSled(pc, it) : previewWings(pc, it); } catch (e) {} }
      }
    }
    hideAll(); $('upg').classList.remove('hidden'); box.scrollTop = keep;
  }
  function showLgear() {
    const box = $('lgList'), keep = box.scrollTop; box.textContent = '';
    $('lgWallet').innerHTML = `<span>${IC('coin', 'gold')}${save.coins}</span>`;
    renderGear(box); hideAll(); $('lgear').classList.remove('hidden'); box.scrollTop = keep;
  }
  function grant(a, list) {
    list.push(a.id); save.coins += bon(a); const gm = list === save.day.done ? 1 : list === save.week.done ? 3 : a.id[0] === 'h' ? 3 : 0; save.gems += gm; sfx.ach(); toast(a.name, '+' + bon(a) + ' coins' + (gm ? ' +' + gm + ' gem' + (gm > 1 ? 's' : '') : ''));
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
    if (on && (S.mode === 'play')) { setTheme(realmNow()); if (S.kind === 'endless') { ensureMissions(); $('pms').innerHTML = '<h3>Missions</h3>' + msCompact(); } else $('pms').innerHTML = ''; S.paused = true; $('pause').classList.remove('hidden'); }
    else if (!on) { S.paused = false; $('pause').classList.add('hidden'); }
  }

  /* ---------------- input ---------------- */
  const act = {
    left() { if (S.mode === 'play' && !S.paused && S.laneIdx > 0) { S.laneIdx--; bump('lanes'); } },
    right() { if (S.mode === 'play' && !S.paused && S.laneIdx < 2) { S.laneIdx++; bump('lanes'); } },
    jump() { if (S.mode !== 'play' || S.paused || S.intro || (S.veh && S.veh.type === 'wings')) return; if (S.py <= 0.001) { S.vy = CFG.jumpV * (1 - 0.2 * S.mg) * (S.pw.boots > 0 ? 1.28 : 1); S.slide = 0; sfx.jump(); bump('jumps'); } },
    slide() { if (S.mode !== 'play' || S.paused || S.intro || (S.veh && S.veh.type === 'wings')) return; if (S.py > 0.001) S.vy = CFG.fastFall * (1 - 0.4 * S.mg); else { S.slide = CFG.slideTime; sfx.slide(); bump('slides'); } }
  };
  addEventListener('keydown', e => {
    const k = e.key; ac();
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') act.left();
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') act.right();
    else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') act.jump();
    else if (k === 'ArrowDown' || k === 's' || k === 'S') act.slide();
    else if (k === 'Escape' || k === 'p' || k === 'P') setPause(!S.paused);
    else if (k === 'g' || k === 'G') useGlider();
    if (S.start && S.start.aim && S.mode === 'play' && (k === ' ' || k === 'Enter' || k === 'ArrowUp')) { fireLaunch(); e.preventDefault(); return; }
    else if (k === 'Enter') { if (S.mode === 'menu') startRun('endless', 0); else if ((S.mode === 'dead' || S.mode === 'finish') && S.deadT + S.finT > 0.7) startRun(); }
    else return;
    e.preventDefault();
  });
  let g = null;
  cv.addEventListener('pointerdown', e => { ac(); if (S.paused) return; if (S.start && S.start.aim && S.mode === 'play') { fireLaunch(); return; } g = { x: e.clientX, y: e.clientY, done: false }; });
  cv.addEventListener('pointermove', e => {
    if (!g || g.done) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, T = 26;
    if (Math.abs(dx) < T && Math.abs(dy) < T) return;
    g.done = true;
    if (Math.abs(dx) > Math.abs(dy)) (dx > 0 ? act.right : act.left)(); else (dy < 0 ? act.jump : act.slide)();
  });
  let lastTap = 0, lastTX = 0;
  cv.addEventListener('pointerup', e => { if (g && !g.done && S.mode === 'play' && !S.paused) { const n = performance.now(); if (n - lastTap < 330 && Math.abs(e.clientX - lastTX) < 60) { lastTap = 0; useGlider(); } else { lastTap = n; lastTX = e.clientX; } } });
  ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { g = null; }));
  /* ---------------- missions & rank (endless) ---------------- */
  const MS_POOL = [
    { k: 'coins', stat: 'coins', n: 40, text: n => `Collect ${n} coins` },
    { k: 'jumps', stat: 'jumps', n: 25, text: n => `Jump ${n} times` },
    { k: 'slides', stat: 'slides', n: 15, text: n => `Slide ${n} times` },
    { k: 'lanes', stat: 'lanes', n: 50, text: n => `Change lanes ${n} times` },
    { k: 'passed', stat: 'passed', n: 60, text: n => `Dodge ${n} obstacles` },
    { k: 'pow', stat: 'pk_pow', n: 3, text: n => `Grab ${n} power-ups` },
    { k: 'veh', stat: 'pk_veh', n: 2, text: n => `Ride ${n} vehicles` },
    { k: 'ramps', stat: 'ramps', n: 3, text: n => `Launch off ${n} ramps` },
    { k: 'pits', stat: 'pass_pit', n: 6, text: n => `Leap over ${n} pits` },
    { k: 'boost', stat: 'boosts', n: 2, text: n => `Hit ${n} boost strips` },
    { k: 'distT', stat: 'dist', n: 1500, text: n => `Run ${n} m in total` },
    { k: 'distR', run: 'dist', n: 600, text: n => `Run ${n} m in one run` },
    { k: 'coinR', run: 'coins', n: 30, text: n => `Collect ${n} coins in one run` }
  ];
  const msGoal = (d, set) => { const v = d.n * (1 + 0.4 * (set - 1)); return d.n >= 100 ? Math.round(v / 50) * 50 : d.n >= 20 ? Math.round(v / 5) * 5 : Math.max(d.n, Math.round(v)); };
  const msDef = k => MS_POOL.find(d => d.k === k);
  function ensureMissions() {
    if (save.ms && save.ms.list && save.ms.list.length === 3) return;
    const set = save.ms ? save.ms.set : 1, pool = [...MS_POOL], list = [];
    while (list.length < 3) { const d = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; list.push({ k: d.k, goal: msGoal(d, set), base: d.stat ? (save.st[d.stat] || 0) : 0, done: false }); }
    save.ms = { set, list };
  }
  const missionBonus = () => 0.05 * Math.min(10, ((save.ms && save.ms.set) || 1) - 1);
  const msProg = m => { const d = msDef(m.k); if (d.run) return d.run === 'dist' ? Math.floor(S.dist || 0) : (S.coins || 0); return Math.max(0, (save.st[d.stat] || 0) - m.base); };
  function checkMissions() {
    if (S.kind !== 'endless' && S.mode !== 'dead') return; ensureMissions(); let all = true, changed = false;
    for (const m of save.ms.list) {
      if (!m.done && msProg(m) >= m.goal) { m.done = true; changed = true; const r = 15 + 5 * save.ms.set; save.coins += r; S.msCoins = (S.msCoins || 0) + r; S.msDone = (S.msDone || 0) + 1; toast('Mission complete: ' + msDef(m.k).text(m.goal), r); sfx.ach(); }
      if (!m.done) all = false;
    }
    if (all) { const ns = save.ms.set + 1; save.gems += ns % 3 === 0 ? 1 : 0; save.ms = { set: ns, list: [] }; ensureMissions(); S.coinMul = (S.coinMul || 1) + 0.05; setTimeout(() => showBanner('Mission set ' + (ns - 1) + ' complete!', 'Coin bonus +' + Math.round(missionBonus() * 100) + '%'), 500); changed = true; }
    if (changed) persist();
  }
  const rankNeed = r => Math.round(100 * Math.pow(1.22, r - 1));
  function rankOf(xp) { let r = 1, need = rankNeed(1); while (xp >= need) { xp -= need; r++; need = rankNeed(r); } return { r, cur: xp, need }; }
  function giveXp(n) {
    const a = rankOf(save.xp).r; save.xp += n; const b = rankOf(save.xp).r; S.xpGain = n; S.rankUp = 0;
    for (let r = a + 1; r <= b; r++) { const c = 40 + 10 * r, g = r % 5 === 0 ? 2 : 0; save.coins += c; save.gems += g; S.rankUp = r; S.rankCoins = (S.rankCoins || 0) + c; S.rankGems = (S.rankGems || 0) + g; }
  }
  function msCompact() {
    ensureMissions(); return `<div class="msl">${save.ms.list.map(m => { const d = msDef(m.k), v = Math.min(m.goal, msProg(m)); return `<div class="${m.done ? 'ok' : ''}"><span>${m.done ? IC('check') : ''}${d.text(m.goal)}</span><em>${m.done ? 'Done' : v + ' / ' + m.goal}</em></div>`; }).join('')}</div>`;
  }
  let achTab = 'daily';
  const TABS = [['missions', 'Missions'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['regular', 'Regular'], ['hard', 'Hard'], ['thematic', 'Thematic']];
  function showAch(tab) {
    ensurePeriods(); achTab = tab || achTab;
    const tabs = $('achTabs'); tabs.textContent = '';
    for (const [k, label] of TABS) { const b = document.createElement('button'); b.textContent = label; if (k === achTab) b.className = 'on'; b.onclick = () => showAch(k); tabs.appendChild(b); }
    if (achTab === 'missions') {
      ensureMissions(); $('achNote').textContent = `Set ${save.ms.set}. Finish all three for a permanent coin bonus. Now +${Math.round(missionBonus() * 100)}%.`;
      const box = $('achList'); box.textContent = '';
      for (const m of save.ms.list) { const d = msDef(m.k), v = Math.min(m.goal, msProg(m)), r = 15 + 5 * save.ms.set, el = document.createElement('div'); el.className = 'ai' + (m.done ? ' done' : '');
        el.innerHTML = `<div class="at"><b>${m.done ? IC('check') : ''}${d.text(m.goal)}</b><span>+${r}${IC('coin')}</span></div><div class="ad">${m.done ? 'Done' : v + ' / ' + m.goal}</div><div class="ab"><i style="width:${(m.done ? 100 : v / m.goal * 100).toFixed(0)}%"></i></div>`; box.appendChild(el); }
      const rk = rankOf(save.xp), el = document.createElement('div'); el.className = 'ai';
      el.innerHTML = `<div class="at"><b>Rank ${rk.r}</b><span>${rk.cur} / ${rk.need} XP</span></div><div class="ad">XP comes from distance, coins and missions. Each rank pays coins (and gems every 5th).</div><div class="ab"><i style="width:${(rk.cur / rk.need * 100).toFixed(0)}%"></i></div>`; box.appendChild(el);
      hideAll(); $('ach').classList.remove('hidden'); return;
    }
    const lists = { daily: [save.day.tasks, save.day.done, 'day'], weekly: [save.week.tasks, save.week.done, 'week'], regular: [REGULAR, save.ach, ''], hard: [HARD, save.ach, ''], thematic: [THEMATIC, save.ach, ''] };
    const [items, done, scope] = lists[achTab];
    $('achNote').textContent = { daily: 'New tasks every day (at midnight).', weekly: 'New tasks every Monday.', regular: 'Easy goals to get you going.', hard: 'Long-term challenges.', thematic: 'Special themed goals.' }[achTab];
    const box = $('achList'); box.textContent = '';
    if (!items.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Nothing here yet. This category is reserved for achievements you design yourself.'; box.appendChild(e); }
    for (const a of items) {
      const v = Math.min(a.goal, statVal(a.stat, scope)), ok = done.includes(a.id), el = document.createElement('div'); el.className = 'ai' + (ok ? ' done' : '');
      el.innerHTML = `<div class="at"><b>${ok ? IC('check') : ''}${a.name}</b><span>+${bon(a)}${IC('coin')}</span></div><div class="ad">${a.desc || ''}${a.desc ? ' · ' : ''}${ok ? 'Done' : v + ' / ' + a.goal}</div><div class="ab"><i style="width:${(ok ? 100 : v / a.goal * 100).toFixed(0)}%"></i></div>`;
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
      ['Obstacles passed', [['All obstacles', nf(st.passed)], ['Barriers jumped', nf(st.pass_low)], ['Bars slid under', nf(st.pass_bar)], ['Walls dodged', nf(st.pass_wall)], ['Pits leapt', nf(st.pass_pit)], ['Laser gates passed', nf(st.pass_gate)], ['Sweepers passed', nf(st.pass_slider)], ['Crossing traffic dodged', nf(st.pass_cross)], ['Falling objects dodged', nf(st.pass_drop)], ['Ramps launched', nf(st.ramps)], ['Boost strips', nf(st.boosts)], ['Power-ups grabbed', nf(st.pk_pow)]]],
      ['Progress', [['Levels finished', `${lv} / ${CFG.levels}`], ['Level stars', `${stars} / ${CFG.levels * 3}`], ['Level finishes (all)', nf(st.levelsDone)], ['Achievements', `${save.ach.length} / ${total}`]]],
      ['Pickups', [['Sleds picked up', nf(st.pk_sled)], ['Wings picked up', nf(st.pk_wings)], ['Buggies picked up', nf(st.pk_car)], ['Obstacles smashed', nf(st.smash)], ['Gems found', nf(st.gems)], ['Items bought', nf(st.items)]].concat(REALMS.map((R, k) => [TOKN[k][1], nf(st['tok_' + R.id])]))],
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
  $('bProf').onclick = showProf; $('profBack').onclick = showMenu;
  $('bStats').onclick = showStats; $('statsBack').onclick = showMenu;
  $('bAch').onclick = () => showAch(); $('achBack').onclick = showMenu;
  $('bEndless').onclick = () => startRun('endless', 0);
  $('bLevels').onclick = () => toast('Levels are coming soon', 'Level gear opens with them'); $('lvBack').onclick = showMenu; $('bUpg').onclick = () => showUpg(); $('upBack').onclick = showMenu;
  $('lvShop').onclick = showLgear; $('lgBack').onclick = showLevels;
  $('stMenu').onclick = () => $('upg').classList.toggle('open'); $('stScrim').onclick = () => $('upg').classList.remove('open');
  $('bMore').onclick = () => $('more').classList.remove('hidden'); $('more').onclick = e => { if (e.target === $('more')) $('more').classList.add('hidden'); };
  $('bSound').onclick = () => { save.mute = !save.mute; persist(); snd(); if (!save.mute) sfx.coin(); };
  $('retry').onclick = () => startRun(); $('next').onclick = () => startRun('level', S.lvl + 1);
  $('toLevels').onclick = showLevels; $('tomenu').onclick = showMenu;
  $('pbtn').onclick = () => setPause(true); $('resume').onclick = () => setPause(false); $('quit').onclick = () => { setPause(false); showMenu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { setPause(true); persist(); } });

  /* ---------------- vehicles (pickups on the road) ---------------- */
  const VEH = { sled: { name: 'Sled', mul: 1.3 }, wings: { name: 'Wings', mul: 1.15 }, car: { name: 'Buggy', mul: 1.2 } };
  function pickWing() { const own = ITEMS.filter(i => i.slot === 'wings' && owned(i)); return save.wingRand && own.length > 1 ? own[Math.floor(Math.random() * own.length)] : eqItem('wings'); }
  function useGlider() {
    if (S.mode !== 'play' || S.paused || S.intro || S.veh || (S.start && !S.start.done)) return;
    if (save.gliders <= 0) { toast('No gliders left', 'Buy more in the store'); return; }
    save.gliders--; persist(); bump('gliders'); startVeh('wings');
  }
  function startPow(t) {
    const P = POW[t]; bump('pk_pow'); bump('pk_' + t); sfx.ach();
    if (t === 'shield') { S.shield++; showBanner('Shield +1', S.shield + ' in reserve'); return; }
    S.pw[t] = P.dur + (t === 'dash' ? 0 : 1.5 * upLv('vtime')); showBanner(P.name + '!', Math.round(S.pw[t]) + ' seconds');
  }
  function startVeh(type) {
    if (type === 'ride') return startRide();
    bump('pk_veh');
    const dur = 12 + 2 * upLv('vtime'); S.veh = { type, t: dur, max: dur }; S.wingIt = type === 'wings' ? pickWing() : null; S.grace = 0; S.slide = 0; bump('pk_' + type); sfx.ach();
    showBanner(VEH[type].name + '!', Math.round(dur) + ' seconds');
    if (type === 'wings') spawnAirTrail(dur);
  }
  function endVeh(broken) {
    S.veh = null; S.grace = 1.6;
    if (broken) { S.flash = 0.5; S.shake = 0.5; sfx.crash(); showBanner('Vehicle lost', 'Keep running!'); try { navigator.vibrate && navigator.vibrate(40); } catch (e) {} }
  }
  function spawnAirTrail(dur) {                       // a trail of coins (and, in a storm, clouds) high above the road
    const n = Math.floor(S.speed * 1.15 * dur * 0.85 / 4), z0 = S.dist + 12;
    for (let k = 0; k < n; k++) { const lane = 1 + Math.round(Math.sin(k * 0.3 + Math.random() * 0.01)); S.gold.push({ z: z0 + k * 4, x: LANES[clamp(lane, 0, 2)], y: 3.75, got: false, air: true }); }
    if (S.weather === 'storm') for (let k = 3; k < n; k += 9 + Math.floor(Math.random() * 5)) S.clouds.push({ x: LANES[Math.floor(Math.random() * 3)], y: 4.1, z: z0 + k * 4, hit: false, ph: Math.random() * 6 });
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

    S.mg += ((S.kind === 'endless' && REALMS[S.curR].moon ? 1 : 0) - S.mg) * Math.min(1, dt * 2);
    S.speed = baseSpeed(S.dist);
    S.vm += ((S.veh ? (S.veh.mul || VEH[S.veh.type].mul) : 0.9) - S.vm) * Math.min(1, dt * 3);
    ensureTrack(S.dist + 300);
    const slope = sm(TR.sigma, S.dist);
    S.vel = S.speed * clamp(1 - CFG.hillSpeedK * slope, 0.75, 1.3) * startMul() * (S.zapT > 0 ? 0.55 : 1) * S.vm * (S.pw.dash > 0 ? 1.45 : 1) * (S.boostT > 0 ? 1.28 : 1) * (1 - 0.22 * S.mg);
    if (S.kind === 'level' && S.energy <= 0 && !S.veh && !(S.start && !S.start.done && S.start.aim)) {                 // out of energy: you slow down and stop
      if (S.starveT <= 0) showBanner('Out of energy!', 'Grab coins to refuel');
      S.starveT += dt; S.vel *= Math.max(0, 1 - S.starveT * 0.7); if (S.starveT > 1.0 && S.vel < 2) { die({ type: 'energy' }); return; }
    } else S.starveT = 0;
    S.prev = S.dist; S.dist += S.vel * dt;
    if (S.kind === 'level' && !(S.start && !S.start.done && S.start.aim)) { const adv = S.dist - S.prev; if (!S.veh) S.energy -= adv; else if (S.veh.type === 'wings') S.energy -= adv * 0.5; }
    S.acc += S.vel * dt; if (S.acc >= 1) { const n = Math.floor(S.acc); S.acc -= n; bump('dist', n); bump('dist_' + REALMS[realmAt(S.dist)].id, n); }

    const tx = LANES[S.laneIdx];
    { let rem = dt, pv = S.pvx || 0; while (rem > 0) { const h = Math.min(rem, 0.012); pv += (340 * (tx - S.px) - 35 * pv) * h; S.px += pv * h; rem -= h; } S.pvx = pv; S.bank = (S.bank || 0) + (clamp(-pv * 0.075, -0.32, 0.32) - (S.bank || 0)) * Math.min(1, dt * 12); }   // springy, never snaps
    S.camX += (S.px * 0.55 - S.camX) * Math.min(1, dt * 4.2);
    if (S.py > 0 || S.vy > 0) { S.vy -= CFG.gravity * (1 - 0.5 * S.mg) * dt; S.py += S.vy * dt; if (S.py <= 0) { S.py = 0; S.vy = 0; S.squash = 1; } }
    S.squash = Math.max(0, S.squash - dt * 5);
    if (S.veh) {
      if (S.veh.ride) S.veh.t = (S.veh.len - (S.dist - S.veh.d0)) / S.veh.len; else S.veh.t -= dt; if (S.veh.type === 'wings') { S.py += (3.5 + 0.12 * Math.sin(S.t * 3) - S.py) * Math.min(1, dt * 4); S.vy = 0; S.slide = 0; }
      if (S.veh.t <= 0) endVeh(false);
    }
    for (const k in S.pw) if (S.pw[k] > 0) { S.pw[k] = Math.max(0, S.pw[k] - dt); if (S.pw[k] === 0 && k === 'dash') S.grace = Math.max(S.grace, 0.9); }
    S.boostT = Math.max(0, S.boostT - dt);
    S.grace = Math.max(0, S.grace - dt); S.camUp = (S.camUp || 0) + (((S.veh && S.veh.type === 'wings') ? 1.7 : 0) - (S.camUp || 0)) * Math.min(1, dt * 2.5);
    if (S.slide > 0) S.slide = Math.max(0, S.slide - dt);
    stepStart(dt);
    S.tacc += dt; if (S.tacc >= 1) { const n = Math.floor(S.tacc); S.tacc -= n; bump('time', n); }

    if (S.kind === 'endless') {
      ensureSegs(S.dist + 1500);
      const i = segIdx(S.dist), sg = S.segs[i], ri = sg.r;
      if (ri !== S.curR) { S.curR = ri; S.wxNext = pickWeather(ri); showBanner(REALMS[ri].name, REALMS[ri].moon ? 'Low gravity' : ''); bump('biomes'); }
      if (i > 0 && S.dist < sg.start + BZ) { S.from = S.segs[i - 1].r; S.to = ri; S.tr = ss(clamp((S.dist - (sg.start - BZ)) / (2 * BZ), 0, 1)); }
      else if (S.dist > sg.end - BZ) { S.from = ri; S.to = S.segs[i + 1].r; S.tr = ss(clamp((S.dist - (sg.end - BZ)) / (2 * BZ), 0, 1)); }
      else { S.from = S.to = ri; S.tr = 1; }
    }

    spawnAhead();
    for (let i = S.obs.length - 1; i >= 0; i--) if (S.obs[i].z + OB[S.obs[i].type].dep < S.dist - 8) S.obs.splice(i, 1);
    for (let i = S.gold.length - 1; i >= 0; i--) if (S.gold[i].z < S.dist - 8) S.gold.splice(i, 1);

    const bot = S.py, h = S.slide > 0 ? CFG.slideH : CFG.standH, top = bot + h;
    for (const o of S.obs) {
      const d = OB[o.type]; if (o.type === 'cross' || o.type === 'drop') kin(o);
      if (!o.passed && o.z + d.dep < S.dist - CFG.halfZ) { o.passed = true; bump('passed'); bump('pass_' + o.type); }
      if (o.z > S.dist + CFG.halfZ || o.z + d.dep < Math.min(S.dist, S.prev) - CFG.halfZ) continue;
      if (Math.abs(o.x - S.px) > (o.w || d.w) / 2 + CFG.halfX * 0.55) continue;
      if (o.type === 'slider') o.x = o.cx + o.amp * Math.sin(S.t * o.sp + o.ph);
      if (o.type === 'ramp' || o.type === 'boost') {
        if (!o.used && Math.abs(o.x - S.px) < 0.5 && !(S.veh && S.veh.type === 'wings')) {
          o.used = true;
          if (o.type === 'ramp') { if (S.py < 0.5) { S.vy = 14 * (1 - 0.3 * S.mg); S.py = 0.03; S.slide = 0; sfx.jump(); bump('ramps'); } }
          else { S.boostT = 3.2; sfx.ach(); bump('boosts'); showBanner('Boost!', 'Hold on'); }
        }
        continue;
      }
      if (o.type === 'gate' && !gateOn(o)) continue;
      if (o.type === 'pit' && (S.veh || S.pw.dash > 0)) continue;
      const oy0 = o.type === 'drop' ? o.fy : d.y0, oy1 = o.type === 'drop' ? o.fy + d.y1 : d.y1;
      if (bot < oy1 - 0.02 && top > oy0 + 0.02) {
        if (S.grace > 0 || (S.veh && S.veh.type === 'wings')) continue;
        if (S.pw.dash > 0) { o.z = -1e6; o.passed = true; S.shake = 0.3; sfx.crash(); bump('smash'); continue; }
        if (S.veh && S.veh.type === 'car') { o.z = -1e6; o.passed = true; S.shake = 0.3; sfx.crash(); bump('smash'); continue; }
        if (S.veh) { endVeh(true); o.z = -1e6; o.passed = true; continue; }
        if (S.shield > 0) { S.shield--; o.z = -1e6; o.passed = true; S.flash = 0.5; S.shake = 0.4; sfx.crash(); showBanner('Shield used', S.shield + ' left'); continue; }
        die({ type: o.type, lane: o.lane }); return;
      }
    }
    for (const c of S.gold) {
      const fly = S.veh && S.veh.type === 'wings', mg = fly ? 0 : Math.max(S.mag || 0, S.pw.magnet > 0 ? 4 : 0), rz = 0.6 + 0.5 * mg;      // wings: no magnet, you steer to the trail; magnet reach never covers a whole lane over
      if (c.got || c.z > S.dist + rz || c.z < S.prev - rz || Math.abs(c.x - S.px) > Math.min(0.55 + 0.12 * mg, 0.85) - (fly ? 0.05 : 0)) continue;
      if (fly ? !c.air : false) continue;
      if (c.y >= bot - 0.35 - 0.25 * mg && c.y <= top + 0.35 + 0.25 * mg) { c.got = true; S.coins += CFG.coinValue * (S.pw.x2 > 0 ? 2 : 1); if (S.kind === 'level') S.energy += 1.5; if (c.air) S.airCoins++; sfx.coin(); bump('coins'); }
    }
    for (const p of S.picks) if (!p.got && p.z <= S.dist + 0.9 && p.z >= S.prev - 0.9 && Math.abs(p.x - S.px) < 0.7 && S.py < 1.8) { p.got = true; POW[p.type] ? startPow(p.type) : startVeh(p.type); }
    for (const t of S.toks) {
      if (t.got || t.z > S.dist + 0.9 || t.z < S.prev - 0.9 || Math.abs(t.x - S.px) > 0.7 || Math.abs((t.y || 0.8) - (S.py + 0.55 - (S.slide > 0 ? 0.25 : 0))) > 0.8) continue;
      t.got = true;
      if (t.type === 'gem') { save.gems++; S.runGems++; bump('gems'); sfx.ach(); toast('Gem found!'); }
      else { save.tok[t.realm]++; S.runTok++; bump('tok_' + REALMS[t.realm].id); if (t.idx != null) save.lvTok[S.lvl] = (save.lvTok[S.lvl] || 0) | (1 << t.idx); sfx.coin(); }
      persist();
    }
    S.picks = S.picks.filter(p => p.z > S.dist - 10); S.toks = S.toks.filter(t => t.z > S.dist - 10);
    for (const c of S.clouds) if (!c.hit && c.z <= S.dist + 1.4 && c.z >= S.prev - 1.4 && Math.abs(c.x - S.px) < 1.0 && Math.abs(c.y - (S.py + 0.6)) < 1.0) { c.hit = true; zap(c); }
    if (S.clouds.length) S.clouds = S.clouds.filter(c => c.z > S.dist - 10);
    S.achT += dt; if (S.achT > 1) { S.achT = 0; checkAch(); checkMissions(); }
    if (S.kind === 'level') { $('bar').style.width = Math.min(100, S.dist / S.len * 100).toFixed(1) + '%'; if (S.dist >= S.len) finishLevel(); }
    const dEl = $('distv'), cEl = $('coinv'), dTxt = S.kind === 'level' ? 'Level ' + S.lvl : Math.floor(S.dist) + ' m', cTxt = String(S.coins);
    if (dEl.textContent !== dTxt) dEl.textContent = dTxt;
    if (cEl.textContent !== cTxt) cEl.textContent = cTxt;
    ['dist', 'coins', 'pbtn', 'speed'].forEach(id => $(id).classList.remove('hidden'));
    $('shd').classList.toggle('hidden', !(S.shield > 0)); $('shdv').textContent = S.shield;
    const rt = realmAt(S.dist); $('tokc').classList.toggle('hidden', !(S.runTok > 0)); if (S.runTok) { $('tokv').textContent = S.runTok; $('tokU').setAttribute('href', '#i-' + REALMS[rt].id); $('tokU').parentNode.style.color = css(TOKN[rt][2]); }
    const lvm = S.kind === 'level'; $('hud').classList.toggle('lv', lvm); $('enc').classList.toggle('hidden', !lvm);
    if (lvm) { const f = clamp(S.energy / (S.eMax || 1), 0, 1); $('enf').style.width = (f * 100).toFixed(0) + '%'; $('enc').classList.toggle('low', f < 0.15); }
    const aim = !!(S.start && S.start.aim); $('lm').classList.toggle('hidden', !aim); if (aim) { $('lmf').style.width = (S.start.p * 100).toFixed(0) + '%'; $('lmn').textContent = GEAR[0].tools[S.start.tool]; }
    { const act2 = Object.keys(S.pw).filter(k => S.pw[k] > 0), key = act2.map(k => k + Math.ceil(S.pw[k])).join(','); if (key !== S._pk) { S._pk = key; $('pwr').innerHTML = act2.map(k => `<div class="chip${S.pw[k] < 3 ? ' low' : ''}" style="--pc:${css(POW[k].col)}">${IC(POW[k].icon, k === 'x2' ? 'gold' : '')}<b>${Math.ceil(S.pw[k])}s</b></div>`).join(''); } }
    $('glc').classList.toggle('hidden', !(save.gliders > 0 && !S.veh)); if (save.gliders > 0) $('glv').textContent = save.gliders;
    $('vehc').classList.toggle('hidden', !S.veh); if (S.veh) { $('vehU').setAttribute('href', '#i-' + (S.veh.type === 'car' ? 'car' : S.veh.type)); $('vfill').style.width = (S.veh.t / S.veh.max * 100).toFixed(0) + '%'; $('vehc').classList.toggle('low', S.veh.t < 3); }
    const kmh = Math.round(S.vel * 4), sp = $('spv');
    if (sp.textContent !== String(kmh)) { sp.textContent = kmh; const f = clamp((S.vel / (S.mul || 1) - 8) / 13, 0, 1), bar = $('spbar'); bar.style.width = (f * 100).toFixed(0) + '%'; bar.style.background = f < 0.5 ? '#7ee081' : f < 0.8 ? '#ffd84d' : '#ff7a3d'; }
  }

  /* ---------------- rendering ---------------- */
  let W = 0, H = 0, dpr = 1, horizon = 0, K = 1, camH = 4, camH0 = 4, cx = 0;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    horizon = H * 0.30; cx = W / 2;
    const Weff = Math.min(W, H * 0.62);
    K = 0.25 * Weff * CFG.playerD;
    camH = camH0 = (H * 0.80 - horizon) * CFG.playerD / K;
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
  function box(x0, x1, y0, y1, zn, zf, col, rr = 0.09) {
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
    const circ = (x, y, r, col, f, a) => { ctx.fillStyle = css(col, f || 1, a == null ? 1 : a); ctx.beginPath(); ctx.arc(gx + x * s, gy - y * s, r * s, 0, 7); ctx.fill(); };
    const ell = (x, y, rx, ry, col, f, a) => { ctx.fillStyle = css(col, f || 1, a == null ? 1 : a); ctx.beginPath(); ctx.ellipse(gx + x * s, gy - y * s, rx * s, ry * s, 0, 0, 7); ctx.fill(); };
    const glow = (x, y, r, col, a) => { const g = ctx.createRadialGradient(gx + x * s, gy - y * s, r * s * 0.1, gx + x * s, gy - y * s, r * s); g.addColorStop(0, css(col, 1, a)); g.addColorStop(1, css(col, 1, 0)); ctx.fillStyle = g; ctx.fillRect(gx + (x - r) * s, gy - (y + r) * s, 2 * r * s, 2 * r * s); };
    const pulse = 0.6 + 0.4 * Math.sin(t * 2.2 + ph), sway = Math.sin(t * 1.3 + ph) * 0.05;
    switch (kind) {
      /* ---- Glow Caverns ---- */
      case 'stalagmite':
        T([-0.4, 0, -0.06, 1.7, 0.08, 0, ], C.deco, 1.05); T([-0.06, 1.7, 0.34, 0, 0.08, 0], C.deco, 0.7); T([0.28, 0, 0.52, 0.85, 0.74, 0], C.deco, 0.9); T([0.52, 0.85, 0.74, 0, 0.5, 0], C.deco, 0.65);
        T([-0.06, 1.7, -0.02, 1.35, 0.03, 1.4], C.deco2, 1.4, 0.8);
        break;
      case 'glowshroom': {
        glow(0, 0.62, 1.1, C.deco2, 0.22 * pulse + 0.08);
        T([-0.07, 0, 0.07, 0, 0.05, 0.5, -0.05, 0.5], [190, 215, 225]);
        const pts = []; for (let i = 0; i <= 10; i++) { const a = Math.PI - i * Math.PI / 10; pts.push(Math.cos(a) * 0.42, 0.5 + Math.sin(a) * 0.3); }
        T(pts, C.deco2, 1.15); T([-0.3, 0.6, -0.1, 0.72, -0.2, 0.62], [255, 255, 255], 1, 0.55); circ(0.15, 0.68, 0.05, [255, 255, 255], 1, 0.7);
        break;
      }
      case 'crystalcl': {
        glow(0, 0.8, 1.3, [90, 235, 205], 0.18 * pulse + 0.06);
        const cc = [[90, 235, 205], [150, 130, 255], [90, 235, 205]], hh = [1.7, 1.15, 0.9], xx = [0, -0.4, 0.38];
        for (let i = 0; i < 3; i++) { const x = xx[i], h = hh[i], w = 0.16 + 0.04 * i; T([x - w, 0, x - w * 0.6, h * 0.8, x, h, x, 0], cc[i], 1.15); T([x, 0, x, h, x + w * 0.6, h * 0.8, x + w, 0], cc[i], 0.8); }
        break;
      }
      /* ---- Moon Basin & Cosmic Drift ---- */
      case 'crater': ell(0, 0, 1.6, 0.3, [58, 58, 70], 1, 0.75); ell(0, 0.02, 1.35, 0.22, [34, 34, 44], 1, 0.8); ell(0, 0.03, 1.7, 0.33, [190, 190, 206], 1, 0.12); break;
      case 'moonrock':
        T([-0.6, 0, -0.35, 0.6, 0.1, 0.8, 0.5, 0.35, 0.65, 0], [128, 128, 142], 1); T([-0.35, 0.6, 0.1, 0.8, 0.0, 0.3], [170, 170, 186], 1, 0.7); T([0.1, 0.8, 0.5, 0.35, 0.65, 0, 0.1, 0], [92, 92, 106], 0.9);
        T([0.55, 0, 0.7, 0.3, 1.0, 0.15, 1.1, 0], [118, 118, 132], 1); break;
      case 'lander':
        for (const sd of [-1, 1]) { T([sd * 0.35, 0.55, sd * 0.45, 0.55, sd * 0.95, 0.02, sd * 0.85, 0.0], [190, 190, 200], 1); circ(sd * 0.9, 0.03, 0.12, [160, 160, 172], 1); }
        T([-0.55, 0.55, 0.55, 0.55, 0.5, 1.2, -0.5, 1.2], [232, 196, 92], 1); T([0, 0.55, 0.55, 0.55, 0.5, 1.2, 0, 1.2], [200, 164, 70], 0.9); T([-0.4, 1.2, 0.4, 1.2, 0.25, 1.6, -0.25, 1.6], [226, 226, 236], 1); T([-0.18, 0.78, 0.18, 0.78, 0.18, 1.0, -0.18, 1.0], [40, 50, 74], 1); break;
      case 'flagpole':
        T([-0.03, 0, 0.03, 0, 0.03, 2.1, -0.03, 2.1], [226, 226, 236], 1); T([0.03, 2.05, 0.75 + sway, 2.0, 0.75 + sway, 1.5, 0.03, 1.55], [240, 240, 250], 1); T([0.03, 2.05, 0.3, 2.04, 0.3, 1.78, 0.03, 1.8], [60, 80, 200], 1); T([0.3, 1.9, 0.75 + sway, 1.86, 0.75 + sway, 1.78, 0.3, 1.82], [220, 60, 60], 1); break;
      case 'dish':
        T([-0.08, 0, 0.08, 0, 0.05, 0.9, -0.05, 0.9], [190, 190, 204], 1); T([-0.7, 1.5, -0.3, 0.95, 0.3, 0.95, 0.7, 1.5, 0.3, 1.15, -0.3, 1.15], [226, 226, 238], 1); T([-0.3, 1.15, 0.3, 1.15, 0.7, 1.5, 0.3, 1.3, -0.3, 1.3], [150, 150, 168], 0.9);
        circ(0, 1.75, 0.07, [255, 80, 80], 1, 0.6 + 0.4 * pulse); break;
      case 'asteroid': {
        const by = 1.7 + 0.18 * Math.sin(t * 0.8 + ph);
        T([-0.7, by - 0.2, -0.35, by + 0.55, 0.3, by + 0.6, 0.75, by + 0.05, 0.35, by - 0.5, -0.3, by - 0.55], [112, 100, 124], 1); T([0.3, by + 0.6, 0.75, by + 0.05, 0.35, by - 0.5, 0.0, by], [78, 68, 92], 0.9); T([-0.35, by + 0.55, 0.3, by + 0.6, 0.0, by], [150, 138, 164], 1, 0.7);
        circ(-0.2, by - 0.1, 0.1, [70, 60, 84], 1); ell(0, 0, 0.5, 0.1, [0, 0, 0], 1, 0.22); break;
      }
      case 'planetoid': {
        const by = 2.4 + 0.2 * Math.sin(t * 0.5 + ph); glow(0, by, 1.8, [150, 100, 255], 0.14);
        ell(0, by, 1.45, 0.3, [255, 200, 130], 1, 0.35); circ(0, by, 0.85, [110, 80, 220], 1); circ(-0.25, by + 0.25, 0.4, [150, 120, 255], 1, 0.55); ell(0, by, 1.45, 0.3, [255, 200, 130], 1, 0.0);
        ctx.strokeStyle = css([255, 210, 140], 1, 0.8); ctx.lineWidth = Math.max(1, s * 0.06); ctx.beginPath(); ctx.ellipse(gx, gy - by * s, 1.45 * s, 0.3 * s, 0, 0, Math.PI); ctx.stroke(); break;
      }
      case 'satellite': {
        const by = 1.8 + 0.12 * Math.sin(t * 0.9 + ph), rot = Math.sin(t * 0.4 + ph) * 0.1;
        T([-0.25, by - 0.25, 0.25, by - 0.25, 0.25, by + 0.25, -0.25, by + 0.25], [220, 220, 232], 1); for (const sd of [-1, 1]) { T([sd * 0.3, by - 0.2 + rot, sd * 1.2, by - 0.25 + rot, sd * 1.2, by + 0.25 + rot, sd * 0.3, by + 0.2 + rot], [50, 90, 220], 1); T([sd * 0.3, by - 0.02, sd * 1.2, by - 0.02 + rot, sd * 1.2, by + 0.02 + rot, sd * 0.3, by + 0.02], [140, 180, 255], 1); }
        T([-0.02, by + 0.25, 0.02, by + 0.25, 0.02, by + 0.6, -0.02, by + 0.6], [230, 230, 240], 1); circ(0, by + 0.65, 0.09, [255, 90, 90], 1, 0.5 + 0.5 * pulse); break;
      }
      /* ---- Magma Fields ---- */
      case 'cone': {
        glow(0, 2.6, 2.2, [255, 110, 40], 0.12 + 0.05 * pulse);
        T([-1.6, 0, -0.3, 3.3, 0.3, 3.3, 1.6, 0], [58, 40, 46], 0.95); T([0, 0, 0.3, 3.3, 1.6, 0], [58, 40, 46], 0.75); T([-0.3, 3.3, 0.3, 3.3, 0.12, 3.7, -0.12, 3.7], [255, 120, 40], 1.1);
        T([-0.12, 3.7, 0.12, 3.7, 0.02 + sway * 0.4, 4.6, -0.05, 4.4], [90, 80, 90], 0.8, 0.5);
        T([-0.05, 3.3, 0.05, 3.3, 0.16, 1.6, 0.02, 1.4], [255, 110, 40], 1, 0.7);
        break;
      }
      case 'vent': {
        T([-0.45, 0, -0.18, 0.7, 0.18, 0.7, 0.45, 0], [64, 46, 54], 1); T([0, 0, 0.18, 0.7, 0.45, 0], [64, 46, 54], 0.8); glow(0, 0.75, 0.8, [255, 120, 40], 0.22 + 0.08 * pulse);
        for (let i = 0; i < 3; i++) { const f = (t * 0.5 + i / 3 + ph) % 1; circ(sway * f * 2, 0.8 + f * 2.2, 0.2 + f * 0.4, [160, 150, 156], 1, 0.35 * (1 - f)); }
        break;
      }
      case 'obsid': {
        const hh = [1.9, 1.2, 1.45], xx = [0, -0.5, 0.48];
        for (let i = 0; i < 3; i++) { const x = xx[i], h = hh[i], w = 0.2 + 0.03 * i; T([x - w, 0, x - w * 0.5, h * 0.85, x, h, x, 0], [44, 36, 58], 1.05); T([x, 0, x, h, x + w * 0.5, h * 0.85, x + w, 0], [26, 20, 36], 0.9); T([x - w, 0, x - w * 0.5, h * 0.85, x - w * 0.35, h * 0.85, x - w * 0.8, 0], [255, 120, 40], 1, 0.35); }
        break;
      }
      case 'lavapool': {
        ell(0, 0, 1.4, 0.22, [30, 20, 24], 1, 0.7); ell(0, 0.01, 1.25, 0.18, [255, 100, 30], 1, 0.85 + 0.1 * Math.sin(t * 2 + ph)); ell(0.15, 0.02, 0.6, 0.09, [255, 200, 90], 1, 0.7);
        glow(0, 0.2, 1.6, [255, 110, 40], 0.14);
        break;
      }
      /* ---- Mire Marsh ---- */
      case 'cypress': {
        const bark = [74, 62, 46];
        T([-0.4, 0, -0.12, 0.9, 0.12, 0.9, 0.4, 0], bark, 1); T([-0.12, 0.9, -0.08, 2.2, 0.08, 2.2, 0.12, 0.9], bark, 0.85); T([-0.55, 0, -0.35, 0.3, -0.25, 0], bark, 0.9);
        for (const [x, y, r] of [[0, 2.4, 0.78], [-0.6, 1.95, 0.52], [0.58, 2.05, 0.56], [0.05, 2.95, 0.5]]) circ(x, y, r, C.deco, 0.95);
        for (const [x, y, r] of [[-0.1, 2.55, 0.5], [0.4, 2.2, 0.32], [-0.5, 2.05, 0.3]]) circ(x, y, r, C.deco2, 1.05, 0.9);
        for (let i = -1; i <= 1; i++) T([i * 0.4 - 0.025 + sway, 1.9, i * 0.4 + 0.025 + sway, 1.9, i * 0.4 + sway * 2, 1.15 - i * 0.05], [150, 168, 120], 1, 0.75);
        break;
      }
      case 'reeds':
        for (let i = -2; i <= 2; i++) { const x = i * 0.13, h = 1.1 + (i & 1) * 0.35 + (i === 0 ? 0.2 : 0), sx = Math.sin(t * 1.5 + ph + i) * 0.05; T([x - 0.015, 0, x + 0.015, 0, x + 0.012 + sx, h, x - 0.012 + sx, h], [110, 140, 70], 0.9 + 0.1 * (i & 1)); if (i % 2 === 0) T([x - 0.05 + sx, h - 0.28, x + 0.05 + sx, h - 0.28, x + 0.04 + sx, h, x - 0.04 + sx, h], [100, 62, 36]); }
        break;
      case 'pond': {
        ell(0, 0, 1.3, 0.2, [30, 40, 30], 1, 0.35); ell(0, 0.01, 1.2, 0.17, C.skyBot, 1, 0.55);
        for (let i = 0; i < 3; i++) { const x = -0.6 + i * 0.55, rp = 0.12 + 0.05 * Math.sin(ph + i); ell(x, 0.02, 0.2, 0.05, [80, 150, 70], 1, 0.95); }
        const rr2 = ((t * 0.5 + ph) % 1); ctx.strokeStyle = css([255, 255, 255], 1, 0.3 * (1 - rr2)); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(gx + 0.2 * s, gy - 0.02 * s, (0.2 + rr2 * 0.6) * s, (0.04 + rr2 * 0.1) * s, 0, 0, 7); ctx.stroke();
        break;
      }
      case 'log':
        T([-0.85, 0, 0.8, 0, 0.8, 0.34, -0.85, 0.34], [102, 74, 46], 0.95); T([-0.85, 0.34, 0.8, 0.34, 0.7, 0.4, -0.75, 0.4], [124, 92, 58], 1.1); ell(0.8, 0.17, 0.08, 0.17, [180, 140, 90]); ell(-0.4, 0.38, 0.35, 0.05, [90, 140, 70], 1, 0.9);
        break;
      case 'frog': {
        const hop = Math.max(0, Math.sin(t * 2.6 + ph)) * 0.3, g = [96, 170, 70];
        ell(0, 0.02, 0.2, 0.04, [0, 0, 0], 1, 0.18); ell(0, 0.14 + hop, 0.18, 0.13, g); ell(0, 0.1 + hop, 0.12, 0.08, [200, 230, 150], 1, 0.9);
        circ(-0.09, 0.28 + hop, 0.05, [250, 250, 200]); circ(0.09, 0.28 + hop, 0.05, [250, 250, 200]); circ(-0.09, 0.28 + hop, 0.022, [20, 20, 20]); circ(0.09, 0.28 + hop, 0.022, [20, 20, 20]);
        T([-0.18, 0.05 + hop, -0.34, 0.0, -0.18, 0.0], g, 0.85); T([0.18, 0.05 + hop, 0.34, 0.0, 0.18, 0.0], g, 0.85);
        break;
      }
      case 'shroom':
        T([-0.05, 0, 0.05, 0, 0.04, 0.3, -0.04, 0.3], [236, 226, 204]);
        ell(0, 0.32, 0.22, 0.14, [218, 64, 58]); circ(-0.08, 0.36, 0.035, [255, 255, 255]); circ(0.07, 0.33, 0.03, [255, 255, 255]); circ(0.0, 0.42, 0.028, [255, 255, 255]);
        break;
      /* ---- Sunrise City ---- */
      case 'tower': {
        const cols = [C.deco, C.deco2, [148, 158, 176], [186, 170, 150]], col = cols[Math.floor(ph) % 4], w = 0.55 + (ph % 1) * 0.35, h = 3.2 + (ph / 6.28) * 3.6, o = 0.3;
        T([w, 0, w + o, 0.12, w + o, h + 0.12, w, h], col, 0.62); T([-w, 0, w, 0, w, h, -w, h], col, 1); T([-w, h, w, h, w + o, h + 0.12, -w + o, h + 0.12], col, 1.3);
        const cl = Math.floor(w * 2 / 0.3), rows = Math.floor(h / 0.5);
        for (let r = 1; r < rows; r++) for (let q = 0; q < cl; q++) { if (hf(r * 7.1 + q * 3.3 + ph) < 0.3) continue; const x0 = -w + 0.1 + q * 0.3, y0 = r * 0.5; T([x0, y0, x0 + 0.16, y0, x0 + 0.16, y0 + 0.26, x0, y0 + 0.26], hf(r * 1.9 + q + ph) < 0.35 ? [255, 226, 140] : [150, 190, 230], 1, 0.8); }
        break;
      }
      case 'shop': {
        const col = [[226, 120, 86], [96, 156, 214], [150, 190, 110], [230, 196, 90]][Math.floor(ph) % 4];
        T([-0.8, 0, 0.8, 0, 0.8, 1.5, -0.8, 1.5], col); T([0.8, 0, 1.05, 0.1, 1.05, 1.6, 0.8, 1.5], col, 0.65); T([-0.8, 1.5, 0.8, 1.5, 1.05, 1.6, -0.55, 1.6], col, 1.25);
        for (let i = 0; i < 6; i++) T([-0.85 + i * 0.3, 1.0, -0.85 + (i + 1) * 0.3, 1.0, -0.8 + (i + 1) * 0.3, 0.72, -0.8 + i * 0.3, 0.72], i % 2 ? [255, 255, 255] : [214, 60, 56]);
        T([-0.6, 0, -0.2, 0, -0.2, 0.62, -0.6, 0.62], [60, 56, 70]); T([0.0, 0.2, 0.6, 0.2, 0.6, 0.62, 0.0, 0.62], [170, 215, 240]);
        break;
      }
      case 'lamp':
        T([-0.04, 0, 0.04, 0, 0.03, 2.5, -0.03, 2.5], [70, 74, 86]); T([-0.03, 2.5, 0.5, 2.55, 0.5, 2.62, -0.03, 2.6], [70, 74, 86]); glow(0.5, 2.45, 0.8, [255, 228, 150], 0.35); T([0.38, 2.5, 0.62, 2.5, 0.56, 2.38, 0.44, 2.38], [255, 236, 170]);
        break;
      case 'ctree':
        T([-0.07, 0, 0.07, 0, 0.05, 1.1, -0.05, 1.1], [96, 70, 48]); circ(0, 1.55, 0.6, [64, 150, 70], 0.95); circ(-0.28, 1.4, 0.38, [64, 150, 70], 0.85); circ(0.15, 1.8, 0.4, [90, 180, 90], 1.05);
        break;
      case 'billboard': {
        const col = [[255, 150, 60], [70, 150, 240], [240, 90, 140]][Math.floor(ph) % 3];
        T([-0.6, 0, -0.5, 0, -0.5, 2.0, -0.6, 2.0], [86, 90, 100]); T([0.5, 0, 0.6, 0, 0.6, 2.0, 0.5, 2.0], [86, 90, 100]); T([-1.0, 1.9, 1.0, 1.9, 1.0, 3.1, -1.0, 3.1], [40, 44, 56]); T([-0.92, 1.98, 0.92, 1.98, 0.92, 3.02, -0.92, 3.02], col);
        T([-0.6, 2.2, 0.0, 2.2, 0.0, 2.8, -0.6, 2.8], [255, 255, 255], 1, 0.5); T([0.15, 2.3, 0.7, 2.3, 0.7, 2.45, 0.15, 2.45], [255, 255, 255], 1, 0.7);
        break;
      }
      case 'car': {
        const col = [[220, 70, 66], [70, 130, 220], [236, 200, 70], [210, 214, 222], [90, 170, 110]][Math.floor(ph) % 5];
        T([-0.85, 0.14, 0.85, 0.14, 0.9, 0.5, 0.45, 0.58, 0.28, 0.92, -0.38, 0.92, -0.58, 0.58, -0.9, 0.5], col); T([-0.32, 0.6, 0.22, 0.6, 0.12, 0.84, -0.3, 0.84], [170, 215, 240]); T([0.28, 0.6, 0.5, 0.6, 0.4, 0.84, 0.28, 0.84], [150, 195, 224], 0.9);
        circ(-0.5, 0.17, 0.17, [30, 30, 36]); circ(0.5, 0.17, 0.17, [30, 30, 36]); circ(-0.5, 0.17, 0.07, [180, 184, 194]); circ(0.5, 0.17, 0.07, [180, 184, 194]);
        break;
      }
      case 'hydrant':
        T([-0.12, 0, 0.12, 0, 0.1, 0.4, -0.1, 0.4], [214, 56, 52]); ell(0, 0.42, 0.12, 0.08, [230, 80, 70]); T([-0.2, 0.22, -0.1, 0.22, -0.1, 0.3, -0.2, 0.3], [190, 190, 200]);
        break;
      /* ---- Rust Wastes ---- */
      case 'ruin': {
        const w = 0.8 + (ph % 1) * 0.3, h = 2.6 + (ph / 6.28) * 2.2;
        T([w, 0, w + 0.28, 0.1, w + 0.28, h * 0.8, w, h * 0.92], C.deco, 0.62); T([-w, 0, w, 0, w, h * 0.92, w * 0.5, h, w * 0.3, h * 0.7, 0, h * 1.05, -w * 0.35, h * 0.78, -w, h * 0.9], C.deco, 0.95);
        for (let r = 1; r < Math.floor(h / 0.55); r++) for (let q = 0; q < 3; q++) { if (hf(r * 5.3 + q * 2.1 + ph) < 0.45) continue; const x0 = -w + 0.18 + q * (w * 2 - 0.2) / 3, y0 = r * 0.55; T([x0, y0, x0 + 0.24, y0, x0 + 0.24, y0 + 0.3, x0, y0 + 0.3], [32, 30, 30], 1, 0.85); }
        T([0.1, h * 0.9, 0.14, h * 1.25, 0.18, h * 0.95], [120, 90, 70], 1, 0.9);
        break;
      }
      case 'wreck': {
        const rust = [128, 84, 56];
        T([-0.8, 0.16, 0.8, 0.16, 0.86, 0.46, 0.4, 0.54, 0.22, 0.86, -0.4, 0.86, -0.58, 0.54, -0.86, 0.46], rust, 0.95); T([-0.3, 0.58, 0.18, 0.58, 0.1, 0.78, -0.28, 0.78], [26, 26, 30]); T([0.25, 0.58, 0.44, 0.58, 0.36, 0.78, 0.25, 0.78], [30, 30, 36]);
        T([-0.6, 0.3, -0.3, 0.34, -0.5, 0.22], [156, 108, 70], 1, 0.9); circ(0.5, 0.16, 0.16, [28, 28, 32]); circ(0.5, 0.16, 0.06, [120, 120, 126]); T([-0.66, 0.16, -0.36, 0.16, -0.5, 0.0], [28, 28, 32]);
        break;
      }
      case 'barrel': {
        const col = hf(ph * 3) < 0.5 ? [158, 78, 44] : [92, 120, 70];
        T([-0.2, 0, 0.2, 0, 0.21, 0.55, -0.21, 0.55], col); T([0.05, 0, 0.2, 0, 0.21, 0.55, 0.05, 0.55], col, 0.75); ell(0, 0.55, 0.21, 0.06, col, 1.25); T([-0.205, 0.18, 0.205, 0.18, 0.21, 0.24, -0.21, 0.24], col, 0.6); T([-0.21, 0.38, 0.21, 0.38, 0.21, 0.44, -0.21, 0.44], col, 0.6);
        break;
      }
      case 'pole': {
        T([-0.05, 0, 0.05, 0, 0.2, 3.0, 0.11, 3.0], [92, 70, 52]); T([-0.34, 2.6, 0.62, 2.7, 0.62, 2.78, -0.34, 2.68], [92, 70, 52], 1.1);
        ctx.strokeStyle = 'rgba(30,26,24,.8)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(gx - 0.3 * s, gy - 2.66 * s); ctx.quadraticCurveTo(gx - 1.2 * s, gy - 1.8 * s, gx - 2.1 * s, gy - 2.5 * s); ctx.moveTo(gx + 0.6 * s, gy - 2.76 * s); ctx.quadraticCurveTo(gx + 1.2 * s, gy - 2.1 * s, gx + 2.2 * s, gy - 2.7 * s); ctx.stroke();
        break;
      }
      case 'rubble':
        T([-0.6, 0, -0.35, 0.4, -0.05, 0.22, 0.1, 0.55, 0.4, 0.25, 0.65, 0], C.deco, 0.9); T([-0.2, 0, 0.0, 0.3, 0.3, 0.0], C.deco2, 0.9); T([0.1, 0.55, 0.2, 0.9, 0.24, 0.5], [130, 100, 80]);
        break;
      /* ---- Whisper Woods ---- */
      case 'oak': {
        T([-0.18, 0, 0.18, 0, 0.1, 1.5, -0.1, 1.5], [96, 68, 44]); T([0.0, 0, 0.18, 0, 0.1, 1.5, 0, 1.5], [96, 68, 44], 0.75); T([0.04, 1.0, 0.5, 1.5, 0.45, 1.6, 0, 1.2], [96, 68, 44]);
        for (const [x, y, r] of [[0, 2.3, 0.95], [-0.7, 1.95, 0.62], [0.72, 2.0, 0.66], [0.1, 2.95, 0.6]]) circ(x, y, r, C.deco, 0.9);
        for (const [x, y, r] of [[-0.1, 2.5, 0.6], [0.5, 2.25, 0.4], [-0.5, 2.1, 0.35]]) circ(x, y, r, C.deco2, 1.05, 0.9);
        break;
      }
      case 'bush':
        circ(-0.3, 0.3, 0.32, C.deco, 0.9); circ(0.3, 0.28, 0.3, C.deco, 0.85); circ(0, 0.42, 0.38, C.deco2, 1); circ(-0.1, 0.52, 0.16, C.deco2, 1.25, 0.8);
        break;
      case 'stump':
        T([-0.28, 0, 0.28, 0, 0.24, 0.46, -0.24, 0.46], [106, 76, 48]); T([0.08, 0, 0.28, 0, 0.24, 0.46, 0.08, 0.46], [106, 76, 48], 0.75); ell(0, 0.46, 0.24, 0.07, [190, 150, 100]); ell(0, 0.46, 0.14, 0.04, [160, 120, 76]); ell(0, 0.46, 0.05, 0.015, [190, 150, 100]);
        break;
      case 'deer': {
        const hd = Math.max(0, Math.sin(t * 0.9 + ph)) * 0.25, col = [168, 118, 72];
        T([-0.34, 0.5, 0.34, 0.5, 0.36, 0.9, -0.34, 0.86], col); for (const x of [-0.28, -0.14, 0.18, 0.3]) T([x - 0.025, 0, x + 0.025, 0, x + 0.02, 0.52, x - 0.02, 0.52], col, 0.85);
        T([0.3, 0.8, 0.44, 0.78, 0.5 + hd * 0.4, 1.28 - hd, 0.38 + hd * 0.4, 1.3 - hd], col, 1.05); ell(0.56 + hd * 0.45, 1.28 - hd, 0.1, 0.07, col, 1.1); T([0.5 + hd * 0.4, 1.34 - hd, 0.4, 1.7 - hd, 0.58 + hd * 0.4, 1.42 - hd], [220, 200, 160]); T([0.46 + hd * 0.4, 1.34 - hd, 0.62, 1.62 - hd, 0.52 + hd * 0.4, 1.36 - hd], [220, 200, 160]);
        T([-0.34, 0.8, -0.46, 0.86, -0.34, 0.72], [250, 250, 250]);
        break;
      }
      case 'flowers': case 'flower': {
        const pc = [[255, 120, 170], [255, 214, 80], [150, 130, 255], [255, 255, 255]][Math.floor(ph) % 4], big = kind === 'flower' ? 1 : 0.55;
        for (let i = -1; i <= 1; i++) { const x = i * 0.22 * big, hh = (0.5 + (i & 1) * 0.2 + (i === 0 ? 0.25 : 0)) * (kind === 'flower' ? 1.6 : 1); T([x - 0.015, 0, x + 0.015, 0, x + 0.012 + sway, hh, x - 0.012 + sway, hh], [70, 140, 70]); for (let a = 0; a < 5; a++) { const an = a * 1.2566 + 0.3; ell(x + sway + Math.cos(an) * 0.07 * (kind === 'flower' ? 1.5 : 1), hh + Math.sin(an) * 0.07 * (kind === 'flower' ? 1.5 : 1), 0.055 * (kind === 'flower' ? 1.5 : 1), 0.05 * (kind === 'flower' ? 1.5 : 1), pc); } circ(x + sway, hh, 0.04 * (kind === 'flower' ? 1.5 : 1), [255, 210, 60]); }
        break;
      }
      /* ---- Sunny Shore ---- */
      case 'palm': {
        const bend = 0.35 + (ph % 1) * 0.2;
        T([-0.1, 0, 0.1, 0, 0.1 + bend, 2.3, -0.02 + bend, 2.3], [150, 112, 70]); T([0.0, 0, 0.1, 0, 0.1 + bend, 2.3, 0.04 + bend, 2.3], [120, 88, 54]);
        for (let i = 1; i < 6; i++) T([-0.1, i * 0.4, 0.1, i * 0.4, 0.1, i * 0.4 + 0.05, -0.1, i * 0.4 + 0.05], [110, 80, 48], 0.8, 0.6);
        const tx = 0.05 + bend, ty = 2.32;
        for (let i = 0; i < 7; i++) { const a = -0.3 + i * (Math.PI + 0.6) / 6, L = 1.25, dx = Math.cos(a) * L, dy = Math.sin(a) * L * 0.45 - 0.32 + Math.sin(t * 1.4 + i + ph) * 0.05;
          T([tx, ty, tx + dx * 0.5 - 0.05, ty + dy * 0.6 + 0.2, tx + dx, ty + dy, tx + dx * 0.5 + 0.05, ty + dy * 0.6 + 0.1], i % 2 ? C.deco : C.deco2, 1.0); }
        circ(tx - 0.08, ty - 0.1, 0.09, [110, 76, 40]); circ(tx + 0.1, ty - 0.12, 0.09, [96, 66, 36]);
        break;
      }
      case 'umbrella': {
        const c1 = [[232, 70, 64], [60, 140, 230], [250, 190, 40]][Math.floor(ph) % 3];
        ell(0.2, 0, 0.9, 0.12, [0, 0, 0], 1, 0.14); T([-0.025, 0, 0.025, 0, 0.02, 1.9, -0.02, 1.9], [230, 230, 236]);
        for (let i = 0; i < 6; i++) { const a0 = Math.PI - i * Math.PI / 6, a1 = Math.PI - (i + 1) * Math.PI / 6; T([0, 1.95, Math.cos(a0) * 0.95, 1.95 + Math.sin(a0) * 0.45 - 0.45 * (1 - Math.abs(Math.cos(a0))) * 0, Math.cos(a1) * 0.95, 1.95 + Math.sin(a1) * 0.45], i % 2 ? [255, 255, 255] : c1); }
        T([-0.95, 1.95, 0.95, 1.95, 0.8, 1.82, -0.8, 1.82], c1, 0.8);
        break;
      }
      case 'castle': {
        const sd = [228, 200, 140];
        T([-0.6, 0, 0.6, 0, 0.6, 0.45, -0.6, 0.45], sd, 0.95); T([0.2, 0, 0.6, 0, 0.6, 0.45, 0.2, 0.45], sd, 0.8);
        for (const x of [-0.5, 0.5]) { T([x - 0.18, 0, x + 0.18, 0, x + 0.18, 0.85, x - 0.18, 0.85], sd, 1); T([x - 0.22, 0.85, x + 0.22, 0.85, x + 0.15, 1.05, x - 0.15, 1.05], [214, 90, 70]); }
        T([0.0, 0.45, 0.01, 0.45, 0.01, 1.0, 0.0, 1.0], [90, 70, 50]); T([0.01, 0.98, 0.3, 0.9, 0.01, 0.82], [236, 70, 70]);
        break;
      }
      case 'crab': {
        const dx = Math.sin(t * 1.6 + ph) * 0.45, cr = [236, 90, 70];
        ell(dx, 0.14, 0.22, 0.12, cr); circ(dx - 0.08, 0.28, 0.03, [255, 255, 255]); circ(dx + 0.08, 0.28, 0.03, [255, 255, 255]);
        for (const sdx of [-1, 1]) { T([dx + sdx * 0.2, 0.18, dx + sdx * 0.38, 0.34, dx + sdx * 0.32, 0.38, dx + sdx * 0.18, 0.24], cr, 0.9); circ(dx + sdx * 0.38, 0.36, 0.06, cr, 1.1); for (let l = 0; l < 3; l++) T([dx + sdx * 0.15, 0.1, dx + sdx * (0.34 + l * 0.04), 0.0 + l * 0.03, dx + sdx * 0.17, 0.12], cr, 0.7); }
        break;
      }
      case 'beachrock':
        T([-0.7, 0, -0.5, 0.45, -0.05, 0.62, 0.05, 0], [160, 150, 136], 1.1); T([0.05, 0, -0.05, 0.62, 0.5, 0.38, 0.72, 0], [160, 150, 136], 0.78); ell(0.1, 0.01, 0.8, 0.06, [200, 170, 110], 1, 0.4);
        break;
      case 'shell':
        ell(0, 0.08, 0.14, 0.09, [255, 170, 176]); ell(0, 0.1, 0.08, 0.05, [255, 220, 220]);
        break;
      case 'buoy': {
        const b = Math.sin(t * 1.6 + ph) * 0.06;
        ell(0, 0.0, 0.45, 0.08, [255, 255, 255], 1, 0.35); T([-0.14, b + 0.05, 0.14, b + 0.05, 0.1, b + 0.5, -0.1, b + 0.5], [236, 70, 64]); T([-0.12, b + 0.25, 0.12, b + 0.25, 0.11, b + 0.34, -0.11, b + 0.34], [255, 255, 255]); T([-0.025, b + 0.5, 0.025, b + 0.5, 0.02, b + 0.8, -0.02, b + 0.8], [90, 90, 100]);
        break;
      }
      case 'wave': {
        const ph2 = (t * 0.6 + ph) % 1;
        ctx.strokeStyle = css([255, 255, 255], 1, 0.75 * Math.sin(ph2 * Math.PI)); ctx.lineWidth = Math.max(1.2, 0.05 * s); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(gx - 0.8 * s, gy - 0.05 * s); ctx.quadraticCurveTo(gx - 0.3 * s, gy - 0.3 * s, gx + 0.1 * s, gy - 0.12 * s); ctx.quadraticCurveTo(gx + 0.5 * s, gy - 0.28 * s, gx + 0.9 * s, gy - 0.04 * s); ctx.stroke();
        break;
      }
      case 'boat': {
        const b = Math.sin(t * 1.1 + ph) * 0.05;
        T([-0.6, b + 0.06, 0.6, b + 0.06, 0.4, b - 0.04, -0.4, b - 0.04], [150, 100, 60]); T([0.0, b + 0.06, 0.02, b + 1.6, 0.52, b + 0.18], [255, 255, 255]); T([-0.04, b + 0.06, -0.02, b + 1.4, -0.5, b + 0.14], [240, 90, 80]); T([-0.02, b + 1.6, 0.0, b + 1.75, 0.2, b + 1.62], [60, 140, 230]);
        break;
      }
      /* ---- Dream Glade ---- */
      case 'bigshroom': {
        const cap = [[236, 110, 190], [150, 110, 240], [90, 210, 200]][Math.floor(ph) % 3];
        glow(0, 1.6, 1.8, cap, 0.2 * pulse + 0.07);
        T([-0.22, 0, 0.22, 0, 0.16, 1.5, -0.16, 1.5], [248, 236, 220]); T([0.02, 0, 0.22, 0, 0.16, 1.5, 0.02, 1.5], [214, 198, 184]);
        const pts = []; for (let i = 0; i <= 14; i++) { const a = Math.PI - i * Math.PI / 14; pts.push(Math.cos(a) * 1.05, 1.45 + Math.sin(a) * 0.62); }
        T(pts, cap, 1.05); T([-1.05, 1.45, 1.05, 1.45, 0.92, 1.33, -0.92, 1.33], cap, 0.7);
        circ(-0.4, 1.85, 0.12, [255, 255, 255], 1, 0.85); circ(0.35, 1.95, 0.09, [255, 255, 255], 1, 0.85); circ(0.0, 2.0, 0.07, [255, 255, 255], 1, 0.85); circ(0.7, 1.7, 0.08, [255, 255, 255], 1, 0.85);
        break;
      }
      case 'glowtree': {
        glow(0, 2.3, 2.2, [255, 150, 225], 0.2 * pulse + 0.07);
        T([-0.2, 0, 0.18, 0, 0.1 + sway, 1.2, 0.4 + sway, 1.8, 0.2 + sway, 1.85, -0.1 + sway, 1.2], [112, 70, 140]); T([0.0, 0, 0.18, 0, 0.1 + sway, 1.2, 0.0, 1.2], [112, 70, 140], 0.75);
        for (const [x, y, r] of [[0.2, 2.5, 0.85], [-0.45, 2.1, 0.55], [0.8, 2.15, 0.55], [0.25, 3.0, 0.52]]) circ(x + sway, y, r, [214, 120, 220], 1, 0.95);
        for (const [x, y, r] of [[0.1, 2.7, 0.5], [0.7, 2.3, 0.3]]) circ(x + sway, y, r, [255, 190, 240], 1, 0.9);
        for (let i = 0; i < 4; i++) { const a = t * 0.8 + i * 1.6 + ph; circ(0.2 + Math.cos(a) * 0.9, 2.5 + Math.sin(a * 1.3) * 0.6, 0.03, [255, 255, 230], 1, 0.5 + 0.5 * Math.sin(a * 3)); }
        break;
      }
      case 'orb': {
        const bob = 1.2 + Math.sin(t * 1.3 + ph) * 0.25, col = [[120, 230, 255], [255, 160, 230], [200, 255, 160]][Math.floor(ph) % 3];
        ell(0, 0, 0.3, 0.06, [0, 0, 0], 1, 0.15); glow(0, bob, 1.1, col, 0.5 * pulse + 0.15); circ(0, bob, 0.24, col, 1.05); circ(-0.07, bob + 0.08, 0.08, [255, 255, 255], 1, 0.85);
        break;
      }
      case 'butterfly': {
        const a = t * 0.9 + ph, bx = Math.cos(a) * 0.6, by = 1.1 + Math.sin(a * 2) * 0.3, fl = Math.abs(Math.sin(t * 9 + ph)), col = [[255, 150, 220], [120, 200, 255], [255, 220, 100]][Math.floor(ph) % 3];
        for (const sd of [-1, 1]) { T([bx, by, bx + sd * 0.26 * fl, by + 0.2, bx + sd * 0.28 * fl, by - 0.02], col); T([bx, by, bx + sd * 0.2 * fl, by - 0.04, bx + sd * 0.12 * fl, by - 0.2], col, 0.8); }
        T([bx - 0.015, by - 0.1, bx + 0.015, by - 0.1, bx + 0.01, by + 0.1, bx - 0.01, by + 0.1], [60, 50, 70]);
        break;
      }
      case 'pine':
        T([-0.12, 0, 0.12, 0, 0.12, 0.5, -0.12, 0.5], REALMS[ri].id === 'forest' ? [100, 70, 44] : C.wall);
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
      const sp = (kind === 'vultures' ? 7 : kind === 'drones' ? 16 : kind === 'wisps' ? 5 : kind === 'bats' ? 20 : 24) * (0.7 + c * 0.6) * dir;
      const x = (((a * per + S.t * sp - Xp * 16) % per) + per) % per - 120;
      const y = horizon * (0.16 + b * 0.5) + Math.sin(S.t * 0.8 + k * 1.3) * 7, sz = (kind === 'vultures' ? 15 : kind === 'gulls' ? 12 : kind === 'bats' ? 13 : 10) * (0.8 + c * 0.5);
      if (kind === 'drones') {
        const p = 0.55 + 0.45 * Math.sin(S.t * 4 + k * 2);
        ctx.fillStyle = css(C.deco2, 1.2, 0.35 * p); ctx.beginPath(); ctx.arc(x, y, sz * 1.1, 0, 7); ctx.fill();
        poly([x, y - sz * 0.6, x + sz * 0.6, y, x, y + sz * 0.6, x - sz * 0.6, y], css(C.deco2, 1.3, 0.95)); poly([x, y - sz * 0.6, x + sz * 0.6, y, x, y], css(C.deco, 1.4, 0.95));
      } else if (kind === 'wisps') {
        const p = 0.55 + 0.45 * Math.sin(S.t * 1.6 + k * 2.3), yy = y + Math.sin(S.t * 0.7 + k) * 14;
        ctx.fillStyle = css([255, 200, 245], 1, 0.16 * p + 0.05); ctx.beginPath(); ctx.arc(x, yy, sz * 2.2, 0, 7); ctx.fill(); ctx.fillStyle = css([255, 236, 250], 1, 0.9 * p + 0.1); ctx.beginPath(); ctx.arc(x, yy, sz * 0.3, 0, 7); ctx.fill();
      } else if (kind === 'dragonflies') {
        const fl = 0.5 + 0.5 * Math.sin(S.t * 34 + k * 3), yy = y + Math.sin(S.t * 1.4 + k) * 9;
        ctx.strokeStyle = css([60, 120, 90], 1, 0.9); ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x - sz * 0.6, yy); ctx.lineTo(x + sz * 0.5, yy); ctx.stroke();
        ctx.fillStyle = css([230, 250, 255], 1, 0.55); for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + sd * 0.1 * sz, yy - sz * 0.35 * fl, sz * 0.5, sz * 0.14, sd * 0.4, 0, 7); ctx.fill(); }
      } else if (kind === 'bats') {
        const fl = Math.sin(S.t * 9 + k * 2.1) * sz * 0.7, col = 'rgb(46,38,78)', col2 = 'rgb(70,58,110)';
        poly([x, y, x - sz * 1.1, y + fl - sz * 0.1, x - sz * 0.8, y + sz * 0.25, x - sz * 0.45, y + sz * 0.05, x - sz * 0.3, y + sz * 0.3], col); poly([x, y, x + sz * 1.1, y + fl - sz * 0.1, x + sz * 0.8, y + sz * 0.25, x + sz * 0.45, y + sz * 0.05, x + sz * 0.3, y + sz * 0.3], col2);
        poly([x - sz * 0.16, y - sz * 0.3, x + sz * 0.16, y - sz * 0.3, x + sz * 0.12, y + sz * 0.3, x - sz * 0.12, y + sz * 0.3], col);
      } else {
        const dark = kind === 'vultures' || kind === 'crows', fl = Math.sin(S.t * (kind === 'vultures' ? 3 : kind === 'gulls' ? 5 : 9) + k * 1.7) * sz * 0.5, col = kind === 'crows' ? 'rgb(28,28,36)' : kind === 'vultures' ? 'rgb(58,29,26)' : 'rgb(255,255,255)', col2 = kind === 'crows' ? 'rgb(52,52,64)' : kind === 'vultures' ? 'rgb(86,46,38)' : 'rgb(222,236,248)';
        poly([x, y, x - sz, y + fl * 0.9 - sz * 0.05, x - sz * 0.55, y + sz * 0.22], col); poly([x, y, x + sz, y + fl * 0.9 - sz * 0.05, x + sz * 0.55, y + sz * 0.22], col2);
        poly([x - sz * 0.14, y - sz * 0.06, x + sz * 0.14, y - sz * 0.06, x, y + sz * 0.3], col);
      }
    }
  }
  const css0 = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
  function drawCoin(c) {
    const d = dOf(c.z); if (d < 1.2 || d > CFG.playerD + CFG.viewFar) return;
    const s = K / d, gx = PX(c.x, d, ox(c.z)), gy = PY(c.y, d, oe(c.z)), r = 0.34 * s, ang = S.t * 3.4 + c.z * 0.7, cs = Math.cos(ang), sq = Math.max(0.16, Math.abs(cs)), th = 0.075 * s * (1 - sq * 0.55);
    ctx.globalAlpha = fogA(d);
    { const gyy = PY(0, d, oe(c.z)), hh = clamp(1 - c.y * 0.28, 0.25, 1); ctx.fillStyle = `rgba(20,30,60,${(0.16 * hh).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(gx, gyy, r * 0.95 * hh, r * 0.26 * hh, 0, 0, 7); ctx.fill(); }          // soft ground shadow
    const g = ctx.createRadialGradient(gx, gy, r * 0.5, gx, gy, r * 1.9); g.addColorStop(0, 'rgba(255,220,90,.28)'); g.addColorStop(1, 'rgba(255,220,90,0)'); ctx.fillStyle = g; ctx.fillRect(gx - r * 2, gy - r * 2, r * 4, r * 4);
    ctx.fillStyle = '#b87400'; ctx.beginPath(); ctx.ellipse(gx + (cs > 0 ? th : -th) * 0.5, gy + th * 0.4, r * sq, r, 0, 0, 7); ctx.fill();          // coin edge (thickness)
    const fg = ctx.createLinearGradient(gx - r * sq, gy - r, gx + r * sq, gy + r); fg.addColorStop(0, '#ffe27a'); fg.addColorStop(0.55, '#ffc21a'); fg.addColorStop(1, '#e89a00');
    ctx.fillStyle = fg; ctx.beginPath(); ctx.ellipse(gx - (cs > 0 ? th : -th) * 0.5, gy, r * sq, r, 0, 0, 7); ctx.fill();
    const fx = gx - (cs > 0 ? th : -th) * 0.5;
    ctx.strokeStyle = '#d98a00'; ctx.lineWidth = Math.max(1, r * 0.1); ctx.beginPath(); ctx.ellipse(fx, gy, r * sq * 0.76, r * 0.76, 0, 0, 7); ctx.stroke();       // rim ring
    if (sq > 0.35) { ctx.fillStyle = '#e29200'; const w = r * sq * 0.3, h = r * 0.44; ctx.beginPath(); ctx.moveTo(fx, gy - h); ctx.lineTo(fx + w, gy); ctx.lineTo(fx, gy + h); ctx.lineTo(fx - w, gy); ctx.closePath(); ctx.fill(); }       // emblem
    const sh = (S.t * 0.9 + c.z * 0.13) % 1.8;                                                                                            // passing glint
    if (sh < 0.35 && sq > 0.3) { ctx.fillStyle = `rgba(255,255,255,${(0.85 * Math.sin(sh / 0.35 * Math.PI)).toFixed(2)})`; ctx.beginPath(); ctx.ellipse(fx - r * sq * 0.35, gy - r * 0.42, r * sq * 0.16, r * 0.26, -0.5, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  function powGlyph(t, gx, gy, r) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (t === 'magnet') { ctx.lineWidth = r * 0.3; ctx.beginPath(); ctx.moveTo(gx - r * 0.42, gy + r * 0.42); ctx.lineTo(gx - r * 0.42, gy - r * 0.02); ctx.arc(gx, gy - r * 0.02, r * 0.42, Math.PI, 0); ctx.lineTo(gx + r * 0.42, gy + r * 0.42); ctx.stroke(); }
    else if (t === 'x2') { ctx.font = `900 ${(r * 1.0).toFixed(1)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('x2', gx, gy + r * 0.04); }
    else if (t === 'boots') { ctx.lineWidth = r * 0.22; for (const o of [-0.22, 0.2]) { ctx.beginPath(); ctx.moveTo(gx - r * 0.42, gy + r * (o + 0.28)); ctx.lineTo(gx, gy + r * (o - 0.1)); ctx.lineTo(gx + r * 0.42, gy + r * (o + 0.28)); ctx.stroke(); } }
    else if (t === 'dash') poly([gx + r * 0.12, gy - r * 0.62, gx - r * 0.4, gy + r * 0.1, gx - r * 0.04, gy + r * 0.1, gx - r * 0.16, gy + r * 0.62, gx + r * 0.42, gy - r * 0.14, gx + r * 0.04, gy - r * 0.14], '#fff');
    else poly([gx, gy - r * 0.55, gx + r * 0.48, gy - r * 0.32, gx + r * 0.42, gy + r * 0.12, gx, gy + r * 0.6, gx - r * 0.42, gy + r * 0.12, gx - r * 0.48, gy - r * 0.32], '#fff');
  }
  function drawPick(p) {
    const d = dOf(p.z); if (d < 1.2 || d > CFG.playerD + CFG.viewFar) return;
    const s = K / d, gx = PX(p.x, d, ox(p.z)), by = PY(0, d, oe(p.z)), bob = 0.85 + 0.12 * Math.sin(S.t * 3 + p.z), gy = PY(bob, d, oe(p.z));
    const col = { sled: [255, 107, 74], wings: [120, 200, 255], car: [255, 205, 60], ride: RIDE_COL[gearTier(2)] }[p.type] || (POW[p.type] && POW[p.type].col), r = 0.5 * s;
    ctx.globalAlpha = fogA(d);
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(gx, by, 0.38 * s, 0.09 * s, 0, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(gx, gy, r * 0.4, gx, gy, r * 1.7); g.addColorStop(0, css(col, 1, 0.45)); g.addColorStop(1, css(col, 1, 0)); ctx.fillStyle = g; ctx.fillRect(gx - r * 1.8, gy - r * 1.8, r * 3.6, r * 3.6);
    ctx.fillStyle = css(col, 0.7); ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fill(); ctx.fillStyle = css(col); ctx.beginPath(); ctx.arc(gx, gy - r * 0.05, r * 0.86, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(gx - r * 0.3, gy - r * 0.4, r * 0.3, r * 0.17, -0.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, r * 0.12); ctx.lineJoin = 'round';
    if (POW[p.type]) powGlyph(p.type, gx, gy, r);
    else if (p.type === 'wings') { for (const sd of [-1, 1]) poly([gx + sd * r * 0.12, gy + r * 0.2, gx + sd * r * 0.7, gy - r * 0.45, gx + sd * r * 0.62, gy + r * 0.05, gx + sd * r * 0.3, gy + r * 0.36], '#fff'); }
    else if (p.type === 'sled') { poly([gx - r * 0.55, gy + r * 0.2, gx + r * 0.55, gy + r * 0.2, gx + r * 0.42, gy - r * 0.1, gx - r * 0.42, gy - r * 0.1], '#fff'); ctx.beginPath(); ctx.moveTo(gx - r * 0.6, gy + r * 0.38); ctx.lineTo(gx + r * 0.6, gy + r * 0.38); ctx.stroke(); }
    else { poly([gx - r * 0.58, gy + r * 0.2, gx + r * 0.58, gy + r * 0.2, gx + r * 0.46, gy - r * 0.15, gx + r * 0.2, gy - r * 0.15, gx + r * 0.1, gy - r * 0.4, gx - r * 0.25, gy - r * 0.4, gx - r * 0.34, gy - r * 0.15, gx - r * 0.5, gy - r * 0.15], '#fff'); ctx.fillStyle = css(col, 0.7); for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(gx + sx * r * 0.32, gy + r * 0.26, r * 0.14, 0, 7); ctx.fill(); } }
    ctx.globalAlpha = 1;
  }
  function drawTok(t) {                                                         // biome token or gem: a faceted spinning gem
    const d = dOf(t.z); if (d < 1.2 || d > CFG.playerD + CFG.viewFar) return;
    const s = K / d, gx = PX(t.x, d, ox(t.z)), gy = PY((t.y || 0.8) + 0.1 * Math.sin(S.t * 3 + t.z), d, oe(t.z)), r = 0.32 * s, sq = Math.abs(Math.cos(S.t * 2.5 + t.z)) * 0.7 + 0.3;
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
  function g3(x, y, z) { const d = Math.max(dOf(z), 0.8); return [PX(x, d, ox(z)), PY(y, d, oe(z))]; }
  function quadY(xa, xb, y, za, zb, fill) { poly([...g3(xa, y, za), ...g3(xb, y, za), ...g3(xb, y, zb), ...g3(xa, y, zb)], fill); }
  function drawSpecial(o, C) {
    const t = OB[o.type], zn = o.z, zf = o.z + t.dep, dn = dOf(zn); if (dOf(zf) < 1 || dn > CFG.playerD + CFG.viewFar) return;
    ctx.globalAlpha = fogA(dn); const ow = o.w || t.w, x0 = o.x - ow / 2, x1 = o.x + ow / 2;
    const rid = REALMS[realmAt(o.z)].id;
    if (o.type === 'pit' && rid === 'cosmic') {                                       // black hole
      const zc = zn + 1.2, rx = 0.62, rz = 1.25, ring = (k, a, f) => { const pts = []; for (let i = 0; i < 22; i++) { const q = i / 22 * 6.2832; pts.push(...g3(o.x + Math.cos(q) * rx * k, 0, zc + Math.sin(q) * rz * k)); } return pts; };
      poly(ring(1.25), 'rgba(190,110,255,.28)'); poly(ring(1.0), 'rgba(255,170,90,.45)'); poly(ring(0.82), 'rgb(3,1,10)'); poly(ring(0.5), 'rgb(0,0,0)');
      ctx.strokeStyle = 'rgba(210,150,255,.8)'; ctx.lineWidth = Math.max(1, K / Math.max(dn, 1) * 0.04); for (let k = 0; k < 5; k++) { const a0 = S.t * 2.2 + k * 1.2566, pts = []; for (let i = 0; i < 7; i++) { const q = a0 + i * 0.28, rr2 = 1.15 - i * 0.1; pts.push(g3(o.x + Math.cos(q) * rx * rr2, 0, zc + Math.sin(q) * rz * rr2)); } ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke(); }
    } else if (o.type === 'pit' && rid === 'moon') {                                    // crater
      const zc = zn + 1.2, rx = 0.62, rz = 1.25, ring = k => { const pts = []; for (let i = 0; i < 20; i++) { const q = i / 20 * 6.2832; pts.push(...g3(o.x + Math.cos(q) * rx * k, 0, zc + Math.sin(q) * rz * k)); } return pts; };
      poly(ring(1.3), 'rgba(200,200,216,.65)'); poly(ring(1.05), 'rgb(70,70,84)'); poly(ring(0.85), 'rgb(32,32,42)'); poly(ring(0.55), 'rgb(16,16,24)');
    } else if (o.type === 'slider' && (rid === 'moon' || rid === 'cosmic')) {
      quadY(-1.5, 1.5, 0, zn - 0.1, zf + 0.1, 'rgba(0,0,0,.2)'); const fp = (x, y) => g3(x, y, zn), cxo = o.x;
      if (rid === 'moon') {                                                             // lunar robot
        box(x0 + 0.05, x0 + 0.27, 0, 0.45, zn, zf, [40, 42, 54]); box(x1 - 0.27, x1 - 0.05, 0, 0.45, zn, zf, [40, 42, 54]); box(x0, x1, 0.4, 1.25, zn, zf, [214, 218, 232]); box(x0 + 0.12, x1 - 0.12, 1.25, 1.75, zn, zf, [190, 196, 214]);
        poly([...fp(x0 + 0.2, 1.38), ...fp(x1 - 0.2, 1.38), ...fp(x1 - 0.2, 1.62), ...fp(x0 + 0.2, 1.62)], 'rgb(30,40,70)'); poly([...fp(cxo - 0.1, 0.7), ...fp(cxo + 0.1, 0.7), ...fp(cxo + 0.1, 0.9), ...fp(cxo - 0.1, 0.9)], css([255, 90, 80], 1, 0.6 + 0.4 * Math.sin(S.t * 6)));
        box(cxo - 0.03, cxo + 0.03, 1.75, 2.0, zn, zf, [230, 230, 240]);
      } else {                                                                          // spaceship
        const b = [130, 100, 255]; box(x0, x1, 0.5, 1.45, zn, zf, b); box(x0 + 0.15, x1 - 0.15, 1.45, 1.9, zn, zf, [122, 230, 255]); box(x0 + 0.22, x0 + 0.38, 0.1, 0.5, zn, zf, [255, 160, 70]); box(x1 - 0.38, x1 - 0.22, 0.1, 0.5, zn, zf, [255, 160, 70]);
        poly([...fp(x0 + 0.05, 0.9), ...fp(x1 - 0.05, 0.9), ...fp(x1 - 0.05, 0.98), ...fp(x0 + 0.05, 0.98)], 'rgba(255,255,255,.6)'); const gg = fp(cxo, 0.12), dd = Math.max(dn, 0.8), s3 = K / dd; const gr = ctx.createRadialGradient(gg[0], gg[1], 1, gg[0], gg[1], s3 * 0.5); gr.addColorStop(0, 'rgba(255,170,80,.7)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); ctx.fillStyle = gr; ctx.fillRect(gg[0] - s3 * 0.5, gg[1] - s3 * 0.5, s3, s3);
      }
    } else if (o.type === 'cross') {
      if (Math.abs(o.x) < 16) { quadY(-1.5, 1.5, 0.01, zn - 0.2, zf + 0.2, 'rgba(255,200,60,.35)'); box(x0, x1, 0.1, 0.95, zn, zf, C.bar); box(x0, x1, 0.1, 0.3, zn, zf, C.wall); }
    } else if (o.type === 'drop') {
      const r = 0.25 + 0.6 * (o.fp || 0); quadY(o.x - r, o.x + r, 0.01, zn + 0.4 - r, zn + 0.4 + r, 'rgba(0,0,0,.45)'); box(o.x - 0.4, o.x + 0.4, o.fy, o.fy + 1.0, zn, zf, C.wall);
    } else if (o.type === 'pit') {
      quadY(x0 - 0.07, x1 + 0.07, 0, zn - 0.15, zf + 0.15, css(C.bar, 0.8)); quadY(x0, x1, 0, zn, zf, '#090b12'); quadY(x0 + 0.05, x1 - 0.05, 0, zf - 0.7, zf, 'rgba(60,70,100,.55)');
      for (let k = 0; k < 4; k++) quadY(x0 + k * (x1 - x0) / 4, x0 + (k + 0.5) * (x1 - x0) / 4, 0, zn - 0.15, zn, 'rgba(20,24,38,.7)');
    } else if (o.type === 'ramp') {
      const hR = 0.95, A = g3(x0, 0, zn), B = g3(x1, 0, zn), Cc = g3(x1, hR, zf), D = g3(x0, hR, zf), colr = [255, 205, 70];
      if (x0 + ox(zn) > S.camX) poly([...A, ...g3(x0, hR, zf), ...g3(x0, 0, zf)], css(colr, 0.62)); if (x1 + ox(zn) < S.camX) poly([...B, ...Cc, ...g3(x1, 0, zf)], css(colr, 0.62));
      poly([...A, ...B, ...Cc, ...D], css(colr, 1));
      for (let k = 0; k < 3; k++) { const za = zn + 0.3 + k * 0.6, zb = za + 0.26, ya = hR * (za - zn) / t.dep, yb = hR * (zb - zn) / t.dep, xc = o.x; poly([...g3(x0 + 0.1, ya, za), ...g3(xc, ya + 0.1, za + 0.2), ...g3(x1 - 0.1, ya, za), ...g3(x1 - 0.1, yb, zb), ...g3(xc, yb + 0.1, zb + 0.2), ...g3(x0 + 0.1, yb, zb)], 'rgba(120,70,10,.55)'); }
      poly([...D, ...Cc, ...g3(x1, hR + 0.06, zf), ...g3(x0, hR + 0.06, zf)], 'rgba(255,255,255,.55)');
    } else if (o.type === 'boost') {
      quadY(x0, x1, 0.01, zn, zf, 'rgba(40,200,255,.4)'); quadY(x0, x0 + 0.06, 0.01, zn, zf, 'rgba(180,240,255,.9)'); quadY(x1 - 0.06, x1, 0.01, zn, zf, 'rgba(180,240,255,.9)');
      for (let k = 0; k < 3; k++) { const f = (S.t * 1.6 + k / 3) % 1, za = zn + f * (t.dep - 0.8), xc = o.x; poly([...g3(x0 + 0.12, 0.02, za), ...g3(xc, 0.02, za + 0.55), ...g3(x1 - 0.12, 0.02, za), ...g3(x1 - 0.12, 0.02, za + 0.22), ...g3(xc, 0.02, za + 0.77), ...g3(x0 + 0.12, 0.02, za + 0.22)], `rgba(255,255,255,${(0.9 * Math.sin(f * Math.PI)).toFixed(2)})`); }
    } else if (o.type === 'gate') {
      const on = gateOn(o), nd = Math.max(dn, 0.8), on0 = ox(zn), en = oe(zn), fp = (x, y) => g3(x, y, zn), pole = [255, 80, 100];
      const locked = o.z - S.dist < gateLock(), scan = ((S.t * 5 + o.lane * 1.7) % 2) < 1;
      const pane = (col, a) => poly([...fp(x0 + 0.1, 0.05), ...fp(x1 - 0.1, 0.05), ...fp(x1 - 0.1, 2.0), ...fp(x0 + 0.1, 2.0)], css(col, 1, a));
      box(x0 - 0.02, x0 + 0.1, 0, 2.1, zn, zn + 0.3, C.wall); box(x1 - 0.1, x1 + 0.02, 0, 2.1, zn, zn + 0.3, C.wall); box(x0, x1, 2.0, 2.15, zn, zn + 0.3, C.wall);
      const bars = (col, a) => { for (let k = 0; k < 5; k++) { const y = 0.25 + k * 0.38; poly([...fp(x0 + 0.1, y), ...fp(x1 - 0.1, y), ...fp(x1 - 0.1, y + 0.07), ...fp(x0 + 0.1, y + 0.07)], css(col, 1.2, a)); } };
      if (!locked) { pane([255, 190, 60], scan ? 0.32 : 0.12); bars([255, 190, 60], scan ? 0.9 : 0.4); }       // scanning: not decided yet
      else if (on) { pane(pole, 0.5); bars(pole, 0.95); }
      else {                                                                                                   // open lane: green chevrons
        const g = [80, 230, 140], pu = 0.55 + 0.35 * Math.sin(S.t * 8);
        pane(g, 0.1 + 0.08 * pu); for (let k = 0; k < 3; k++) { const y = 0.5 + k * 0.45, m = (x0 + x1) / 2; poly([...fp(m - 0.3, y + 0.2), ...fp(m, y), ...fp(m + 0.3, y + 0.2), ...fp(m + 0.3, y + 0.32), ...fp(m, y + 0.12), ...fp(m - 0.3, y + 0.32)], css(g, 1.1, pu)); }
      }
      void nd; void on0; void en;
    } else {
      quadY(-1.5, 1.5, 0, zn - 0.1, zf + 0.1, 'rgba(0,0,0,.22)');
      box(x0, x1, 0, 2.0, zn, zf, C.bar); box(x0, x1, 0, 0.18, zn, zf, C.wall);
      const fp = (x, y) => g3(x, y, zn); for (let k = 0; k < 3; k++) { const y = 0.5 + k * 0.5; poly([...fp(x0 + 0.05, y), ...fp(x1 - 0.05, y), ...fp(x1 - 0.05, y + 0.14), ...fp(x0 + 0.05, y + 0.14)], 'rgba(255,255,255,.55)'); }
    }
    ctx.globalAlpha = 1;
  }
  const THEME = {
    frost: { low: 'iceblock', wall: 'spikesUp', bar: 'icicles' }, ember: { low: 'rockpile', wall: 'cactus', bar: 'arch' }, neon: { wall: 'spikesUp' },
    cave: { low: 'spikesLow', wall: 'spikesUp', bar: 'stalactite' }, swamp: { low: 'log', wall: 'tree', bar: 'vines' }, city: { low: 'crate', wall: 'bus', bar: 'arch' },
    waste: { low: 'barrel', wall: 'bus', bar: 'arch' }, forest: { low: 'log', wall: 'tree', bar: 'vines' }, beach: { low: 'rockpile', wall: 'palm', bar: 'arch' },
    moon: { low: 'rockpile', wall: 'boulder', bar: 'arch' }, cosmic: { low: 'rockpile', wall: 'spikesUp', bar: 'arch' },
    glade: { low: 'rockpile', wall: 'spikesUp', bar: 'vines' }, volcano: { low: 'rockpile', wall: 'spikesUp', bar: 'arch' }
  };
  const lt = (c, f) => [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)];
  const ROCKC = { ember: [150, 96, 66], moon: [160, 160, 176], cosmic: [112, 98, 138], beach: [228, 198, 142], glade: [186, 120, 226], volcano: [112, 58, 44], neon: [90, 60, 160] };
  const SKC = { frost: [172, 226, 250], cave: [74, 92, 112], volcano: [66, 52, 90], cosmic: [136, 92, 250], moon: [214, 214, 228], neon: null, glade: null, ember: [96, 160, 72], swamp: [112, 78, 48], forest: [112, 78, 48], city: [226, 170, 40], waste: [150, 70, 46], beach: [226, 196, 140] };
  function skinSpikes(o, C, x0, x1, zn, dir, col, hMax, y0) {            // faceted spikes: up from the ground (dir 1) or hanging down (dir -1)
    const n = 3, w = (x1 - x0) / n * 1.5;
    for (let i = 0; i < n; i++) {
      const xc = x0 + (i + 0.5) * (x1 - x0) / n, h = hMax * (i === 1 ? 1 : 0.62 + 0.18 * (i % 2)), yb = dir > 0 ? y0 : y0, yt = dir > 0 ? y0 + h : y0 - h;
      poly([...g3(xc - w / 2, yb, zn), ...g3(xc, yb, zn), ...g3(xc, yt, zn)], css(col, 1.22)); poly([...g3(xc, yb, zn), ...g3(xc + w / 2, yb, zn), ...g3(xc, yt, zn)], css(col, 0.78));
    }
  }
  function drawSkin(o, C, t, x0, x1, zn, zf, sk, rid) {
    const base = SKC[rid] || (sk === 'spikesUp' ? C.wall : C.low), rim = rid === 'cave' || rid === 'volcano' || rid === 'cosmic' ? C.line : null, cx1 = (x0 + x1) / 2, fp = (x, y) => g3(x, y, zn);
    const glowLine = (y) => { if (rim) poly([...fp(x0 + 0.04, y), ...fp(x1 - 0.04, y), ...fp(x1 - 0.04, y + 0.05), ...fp(x0 + 0.04, y + 0.05)], css(rim, 1.3, 0.7)); };
    if (sk === 'spikesUp') { box(x0, x1, 0, 0.35, zn, zf, base); skinSpikes(o, C, x0, x1, zn, 1, base, 1.65, 0.3); glowLine(0.3); }
    else if (sk === 'spikesLow') { box(x0, x1, 0, 0.14, zn, zf, base); skinSpikes(o, C, x0, x1, zn, 1, base, 0.5, 0.1); }
    else if (sk === 'boulder') { const c = ROCKC.moon; box(x0, x1, 0, 1.0, zn, zf, c); box(x0 + 0.06, x1 - 0.12, 1.0, 1.65, zn, zf, lt(c, 1.12)); box(x0 + 0.2, x1 - 0.25, 1.65, 2.0, zn, zf, lt(c, 0.9)); poly([...fp(x0 + 0.1, 0.4), ...fp(x0 + 0.34, 0.4), ...fp(x0 + 0.22, 0.62)], 'rgba(40,40,52,.5)'); }
    else if (sk === 'iceblock') { box(x0, x1, 0, 0.45, zn, zf, base); box(x0 + 0.08, x1 - 0.2, 0.45, 0.6, zn, zf, lt(base, 1.1)); poly([...fp(x0 + 0.1, 0.4), ...fp(x0 + 0.3, 0.4), ...fp(x0 + 0.2, 0.58)], 'rgba(255,255,255,.7)'); }
    else if (sk === 'rockpile') { const c = ROCKC[rid] || C.low; box(x0, x1, 0, 0.32, zn, zf, c); box(x0 + 0.04, x0 + 0.5, 0.3, 0.6, zn, zf, lt(c, 1.15)); box(x0 + 0.38, x1 - 0.05, 0.3, 0.52, zn, zf, lt(c, 0.88)); }
    else if (sk === 'crate') { box(x0, x1, 0, 0.6, zn, zf, base); for (const k of [0, 1]) poly([...fp(x0 + 0.04, k ? 0.56 : 0.04), ...fp(x0 + 0.12, k ? 0.56 : 0.04), ...fp(x1 - 0.04, k ? 0.04 : 0.56), ...fp(x1 - 0.12, k ? 0.04 : 0.56)], 'rgba(60,36,10,.55)'); }
    else if (sk === 'barrel') { box(x0 + 0.1, x1 - 0.1, 0, 0.6, zn, zf, base); for (const y of [0.14, 0.42]) poly([...fp(x0 + 0.1, y), ...fp(x1 - 0.1, y), ...fp(x1 - 0.1, y + 0.07), ...fp(x0 + 0.1, y + 0.07)], 'rgba(30,20,14,.6)'); }
    else if (sk === 'log') { box(x0, x1, 0, 0.55, zn, zf, base); const c = fp(cx1, 0.28), d = Math.max(dOf(zn), 0.8); ctx.fillStyle = css([200, 150, 96]); ctx.beginPath(); ctx.ellipse(x0 > -9 ? PX(x1 - 0.02, d, ox(zn)) : c[0], c[1], 0.2 * K / d, 0.28 * K / d, 0, 0, 7); ctx.fill(); ctx.strokeStyle = css([120, 80, 44]); ctx.lineWidth = Math.max(1, 0.03 * K / d); ctx.beginPath(); ctx.ellipse(PX(x1 - 0.02, d, ox(zn)), c[1], 0.11 * K / d, 0.15 * K / d, 0, 0, 7); ctx.stroke(); }
    else if (sk === 'cactus') { const g2 = [70, 150, 72]; box(cx1 - 0.17, cx1 + 0.17, 0, 2.0, zn, zf, g2); box(x0, cx1 - 0.17, 0.85, 1.07, zn, zf, g2); box(x0, x0 + 0.2, 1.07, 1.65, zn, zf, g2); box(cx1 + 0.17, x1, 1.1, 1.32, zn, zf, g2); box(x1 - 0.2, x1, 1.32, 1.8, zn, zf, g2); poly([...fp(cx1 - 0.04, 0.2), ...fp(cx1 + 0.04, 0.2), ...fp(cx1 + 0.04, 1.9), ...fp(cx1 - 0.04, 1.9)], 'rgba(200,255,190,.25)'); }
    else if (sk === 'tree' || sk === 'palm') { const trunk = [112, 78, 48], leaf = sk === 'palm' ? [70, 170, 80] : [58, 132, 66]; box(cx1 - 0.18, cx1 + 0.18, 0, 1.4, zn, zf, trunk); box(x0, x1, 1.0, 2.0, zn, zf, leaf); box(x0 + 0.1, x1 - 0.1, 1.9, 2.0, zn, zf, lt(leaf, 1.25)); }
    else if (sk === 'bus') { const body = rid === 'waste' ? [132, 84, 60] : [220, 168, 50]; box(x0, x1, 0.12, 1.5, zn, zf, body); box(x0 + 0.05, x1 - 0.05, 1.5, 2.0, zn, zf, lt(body, 0.85)); poly([...fp(x0 + 0.1, 1.55), ...fp(x1 - 0.1, 1.55), ...fp(x1 - 0.1, 1.9), ...fp(x0 + 0.1, 1.9)], 'rgba(34,44,64,.85)'); poly([...fp(x0 + 0.06, 0.55), ...fp(x1 - 0.06, 0.55), ...fp(x1 - 0.06, 0.62), ...fp(x0 + 0.06, 0.62)], 'rgba(0,0,0,.35)'); box(x0, x0 + 0.2, 0, 0.3, zn, zf, [24, 24, 30]); box(x1 - 0.2, x1, 0, 0.3, zn, zf, [24, 24, 30]); }
    else if (sk === 'icicles') { box(x0, x0 + 0.1, 0, 1.6, zn, zf, base, 0.03); box(x1 - 0.1, x1, 0, 1.6, zn, zf, base, 0.03); box(x0, x1, 1.35, 1.6, zn, zf, base); skinSpikes(o, C, x0 + 0.1, x1 - 0.1, zn, -1, base, 0.48, 1.36); }
    else if (sk === 'stalactite') { box(x0, x1, 1.55, 2.6, zn, zf, base); skinSpikes(o, C, x0, x1, zn, -1, base, 0.72, 1.6); if (rim) poly([...fp(x0 + 0.1, 1.6), ...fp(x1 - 0.1, 1.6), ...fp(x1 - 0.1, 1.64), ...fp(x0 + 0.1, 1.64)], css(rim, 1.3, 0.6)); }
    else if (sk === 'vines') { const vc = [64, 140, 70]; box(x0, x0 + 0.1, 0, 1.6, zn, zf, [90, 64, 40], 0.03); box(x1 - 0.1, x1, 0, 1.6, zn, zf, [90, 64, 40], 0.03); box(x0, x1, 1.32, 1.6, zn, zf, vc); for (let k = 0; k < 6; k++) { const xx = x0 + 0.14 + k * (x1 - x0 - 0.28) / 5, l = 0.3 + 0.15 * (k % 3); poly([...fp(xx - 0.04, 1.34), ...fp(xx + 0.04, 1.34), ...fp(xx + 0.03, 1.34 - l), ...fp(xx - 0.03, 1.34 - l)], css(vc, 0.9)); poly([...fp(xx - 0.09, 1.34 - l), ...fp(xx + 0.09, 1.34 - l), ...fp(xx, 1.34 - l - 0.12)], css([232, 120, 180])); } }
    else if (sk === 'arch') { const pc = rid === 'volcano' ? [26, 20, 34] : rid === 'moon' ? [226, 226, 238] : C.wall, bc = rid === 'volcano' ? [26, 20, 34] : C.bar; box(x0, x0 + 0.12, 0, 1.6, zn, zf, pc); box(x1 - 0.12, x1, 0, 1.6, zn, zf, pc); box(x0, x1, 0.9, 1.6, zn, zf, bc); if (rid === 'volcano') { for (let k = 0; k < 4; k++) { const xx = x0 + 0.15 + k * (x1 - x0 - 0.3) / 3; poly([...fp(xx - 0.05, 0.92), ...fp(xx + 0.05, 0.92), ...fp(xx, 0.74)], css(C.line, 1.2)); } } else { poly([...fp(x0 + 0.1, 1.05), ...fp(x1 - 0.1, 1.05), ...fp(x1 - 0.1, 1.15), ...fp(x0 + 0.1, 1.15)], 'rgba(255,255,255,.55)'); } }
  }
  function drawObstacle(o, C) {
    if (SPECIAL[o.type]) return drawSpecial(o, C);
    { const rid = REALMS[realmAt(o.z)].id, sk = THEME[rid] && THEME[rid][o.type];
      if (sk) { const t0 = OB[o.type], dn0 = dOf(o.z); if (dOf(o.z + t0.dep) < 1 || dn0 > CFG.playerD + CFG.viewFar) return; ctx.globalAlpha = fogA(dn0);
        quadY(o.x - t0.w / 2 - 0.1, o.x + t0.w / 2 + 0.1, 0, o.z, o.z + t0.dep + 0.4, 'rgba(0,0,0,.2)'); drawSkin(o, C, t0, o.x - t0.w / 2, o.x + t0.w / 2, o.z, o.z + t0.dep, sk, rid); ctx.globalAlpha = 1; return; } }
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
  // one wing (sd = -1 left / +1 right) in screen space. style comes from the equipped wing item.
  /* ----- wings: each design is painted ONCE as a detailed sprite (a curved arm + rows of single feathers, like the Archangel wings), in 12 flap poses ----- */
  const WNF = 10, WSC = 1.5, WX0 = -34, WY0 = -26, WVW = 250, WVH = 292, WSH = [8, 168];
  const wingCache = {};
  const WB = t => { const u = 1 - t, P = [[8, 168], [0, 96], [22, 24], [84, 10]]; return [u * u * u * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t * t * t * P[3][0], u * u * u * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t * t * t * P[3][1]]; };
  const wmix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const wrnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  function wingFrame(it, k) {
    const cache = wingCache[it.id] || (wingCache[it.id] = []); if (cache[k]) return cache[k];
    const cv2 = document.createElement('canvas'); cv2.width = Math.ceil(WVW * WSC); cv2.height = Math.ceil(WVH * WSC);
    const g = cv2.getContext('2d'); g.scale(WSC, WSC); g.translate(-WX0, -WY0);
    const ph = k / WNF * Math.PI * 2; paintWing(g, it, Math.sin(ph), Math.cos(ph));
    return cache[k] = cv2;
  }
  function paintWing(g, it, fl, bend) {
    g.save(); g.translate(WSH[0], WSH[1]); g.rotate(0.1 + 0.45 * fl); g.translate(-WSH[0], -WSH[1]); g.lineCap = g.lineJoin = 'round';
    const x = it.x || {}, c = it.c;
    if (x.glow) { const gl = g.createRadialGradient(70, 90, 4, 70, 90, 120); gl.addColorStop(0, css(x.glow, 1, 0.42)); gl.addColorStop(1, css(x.glow, 1, 0)); g.fillStyle = gl; g.fillRect(-60, -40, 260, 300); }
    ({ wax: wxWax, blade: wxBlade, flame: wxFlame, bat: wxBat, insect: wxInsect, butterfly: wxButterfly, leaf: wxLeaf }[it.style] || wxBird)(g, c, bend, fl, x, it);
    g.restore();
  }
  /* one feather: a bezier blade with a gradient, a darker half, a rachis and fine barbs */
  function wxFeather(g, X, Y, ang, L, w, o) {
    g.save(); g.translate(X, Y); g.rotate(ang * Math.PI / 180);
    const p = new Path2D(`M0 0C${w * .9} ${L * .1} ${w * 1.25} ${L * .55} ${w * .35} ${L * .93}Q0 ${L * 1.04} ${-w * .35} ${L * .93}C${-w * 1.25} ${L * .55} ${-w * .9} ${L * .1} 0 0Z`);
    const gr = g.createLinearGradient(0, 0, 0, L); gr.addColorStop(0, css(o.a)); gr.addColorStop(0.55, css(o.b)); gr.addColorStop(1, css(o.c)); g.fillStyle = gr; g.fill(p);
    g.save(); g.clip(p);
    g.fillStyle = 'rgba(20,30,80,.11)'; g.fillRect(0, 0, w * 2, L);                       // the far half of the vane is a little darker
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(-w * 1.4, 0, w * 0.5, L * 0.8);      // soft sheen on the near side
    if (o.bars) { g.fillStyle = css(o.bars, 1, 0.5); g.fillRect(-w * 2, L * 0.5, w * 4, L * 0.09); g.fillRect(-w * 2, L * 0.72, w * 4, L * 0.07); }
    if (o.band) { g.fillStyle = css(o.band[0]); g.fillRect(-w * 2, L * 0.38, w * 4, L * 0.1); g.fillStyle = css(o.band[1], 1, 0.9); g.fillRect(-w * 2, L * 0.39, w * 4, L * 0.025); }
    g.restore();
    g.strokeStyle = css(o.edge, 1, 0.95); g.lineWidth = 0.75; g.stroke(p);
    g.strokeStyle = css(o.barb, 1, 0.42); g.lineWidth = 0.4; g.beginPath();
    for (let i = 0; i < 7; i++) { const yy = L * (0.12 + i * 0.1), dx = w * (0.55 + 0.35 * Math.sin(i * 0.5 + 0.7)); g.moveTo(0, yy); g.lineTo(dx, yy + L * 0.17); g.moveTo(0, yy); g.lineTo(-dx, yy + L * 0.17); }
    g.stroke();
    g.strokeStyle = css(o.rach); g.lineWidth = 0.75; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, L * 0.97); g.stroke();
    if (o.spot) { g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.ellipse(0, L * 0.84, w * 0.3, L * 0.035, 0, 0, 7); g.fill(); }
    g.restore();
  }
  function wxArm(g, w1, c1, c2) {
    g.beginPath(); for (let t = 0; t <= 1.001; t += 0.05) { const b = WB(t); t ? g.lineTo(b[0], b[1]) : g.moveTo(b[0], b[1]); }
    g.strokeStyle = css(c1); g.lineWidth = w1; g.stroke(); g.strokeStyle = css(c2, 1, 0.9); g.lineWidth = w1 * 0.33; g.stroke();
  }
  /* the feathered layout (primaries, secondaries, three layers of coverts) shared by bird-like designs */
  function wxLayers(g, bend, rows) {
    const bd = (t) => -bend * (2 + 7 * t);
    const row = (n, t0, t1, ang0, ang1, Lf, w, ox, oy, o, key) => {
      for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0, t = t0 + (t1 - t0) * k, b = WB(t);
        const o2 = o.fn ? o.fn(k, i) : o; wxFeather(g, b[0] + ox, b[1] + oy, ang0 + (ang1 - ang0) * k + bd(t), Lf(k), w, o2); }
    };
    rows(row);
  }
  function wxBird(g, c, bend, fl, x) {
    const edge = x.ed || wmix(c[1], [0, 0, 0], 0.35), rach = x.rc || wmix(c[0], edge, 0.6), barb = wmix(c[0], edge, 0.6), sl = x.slim ? 0.8 : 1, ln = x.slim ? 1.1 : 1;
    const A = { a: wmix(c[0], [255, 255, 255], 0.55), b: c[0], c: x.tip || c[1], edge, rach, barb, bars: x.bars, spot: false };
    const Bc = { a: wmix(c[0], [255, 255, 255], 0.7), b: wmix(c[0], c[1], 0.25), c: wmix(c[0], c[1], 0.65), edge, rach, barb, bars: x.bars };
    wxLayers(g, bend, row => {
      row(11, 0.28, 1, -4, -82, k => ln * (118 - 28.8 * Math.abs(k - 0.35) - (k > 0.8 ? (k - 0.8) * 70 : 0)), 9.4 * sl, 2, 0, { fn: (k, i) => Object.assign({}, A, { spot: !!x.spot && i > 5 && i < 9 }) });
      row(9, 0.06, 0.4, 6, -28, k => 86 + 10 * Math.sin(k * 3) - k * 6, 9, 2, 0, A);
      row(14, 0.07, 0.97, -2, -74, k => 54 + 14 * Math.sin(k * 3.1), 8, 1, 1, Bc);
      row(14, 0.05, 0.97, -4, -76, k => 36 + 9 * Math.sin(k * 3.1), 6.8, 0.5, 1.5, Bc);
      row(16, 0.03, 0.98, -6, -76, k => 21 + 6 * Math.sin(k * 3.1), 5.6, 0, 2, Bc);
    });
    wxArm(g, 3.4, x.arm || [184, 144, 47], x.arm2 || [255, 241, 184]);
    if (x.frost) { for (let i = 0; i < 9; i++) { const b = WB(0.12 + i * 0.1); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.moveTo(b[0] - 3, b[1]); g.lineTo(b[0] + 1, b[1] - 9 - (i % 3) * 3); g.lineTo(b[0] + 4, b[1]); g.closePath(); g.fill(); } }
    if (x.bolt) { g.strokeStyle = css([255, 240, 90], 1, 0.95); g.lineWidth = 1.5; g.shadowColor = '#ffe84a'; g.shadowBlur = 6; for (const [sx, sy] of [[44, 40], [30, 92]]) { g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + 14, sy + 10); g.lineTo(sx + 8, sy + 12); g.lineTo(sx + 26, sy + 28); g.lineTo(sx + 18, sy + 28); g.lineTo(sx + 36, sy + 48); g.stroke(); } g.shadowBlur = 0; }
  }
  /* Daedalus: raw feathers of uneven length, pressed together with beeswax that has dripped over the arm */
  function wxWax(g, c, bend) {
    const edge = [140, 104, 60], rach = [176, 140, 86], barb = [160, 124, 72];
    const A = { a: [252, 244, 224], b: c[0], c: c[1], edge, rach, barb, band: [[226, 168, 52], [255, 226, 130]] };
    const Bc = { a: [255, 250, 236], b: wmix(c[0], [255, 255, 255], 0.3), c: wmix(c[0], c[1], 0.5), edge, rach, barb };
    wxLayers(g, bend, row => {
      row(11, 0.28, 1, -4, -80, k => 112 - 22 * Math.abs(k - 0.4) * 1.6 - 10 * Math.sin(k * 13) - (k > 0.8 ? (k - 0.8) * 60 : 0), 9.2, 2, 0, A);
      row(9, 0.06, 0.4, 6, -30, k => 82 + 9 * Math.sin(k * 3) - 7 * Math.sin(k * 9), 9, 2, 0, A);
      row(13, 0.07, 0.97, -2, -74, k => 52 + 12 * Math.sin(k * 3.1), 8, 1, 1, Bc);
      row(14, 0.05, 0.97, -4, -76, k => 34 + 8 * Math.sin(k * 3.1), 6.6, 0.5, 1.5, Bc);
    });
    g.beginPath(); for (let t = 0; t <= 1.001; t += 0.05) { const b = WB(t); t ? g.lineTo(b[0], b[1]) : g.moveTo(b[0], b[1]); }
    g.strokeStyle = css([120, 80, 36]); g.lineWidth = 5; g.stroke();
    const wg = g.createLinearGradient(0, 0, 90, 170); wg.addColorStop(0, '#ffe9a0'); wg.addColorStop(0.5, '#e6a935'); wg.addColorStop(1, '#a8661c'); g.strokeStyle = wg; g.lineWidth = 3.6; g.stroke();
    g.strokeStyle = 'rgba(255,255,230,.8)'; g.lineWidth = 0.9; g.stroke();
    for (let i = 0; i < 12; i++) { const b = WB(0.05 + i * 0.085), r = 3.4 + (i % 3) * 0.9; g.fillStyle = css([222, 156, 40]); g.beginPath(); g.arc(b[0] - 1, b[1] + 1, r, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,170,.9)'; g.beginPath(); g.arc(b[0] - 1.6, b[1] + 0.2, r * 0.38, 0, 7); g.fill();
      if (i % 2 === 0) { g.fillStyle = css([214, 140, 32]); g.beginPath(); g.moveTo(b[0] - 2.2, b[1] + 3); g.quadraticCurveTo(b[0] - 1, b[1] + 9 + (i % 4) * 2, b[0] + 1.2, b[1] + 3); g.fill(); } }
    for (let i = 0; i < 5; i++) { const b = WB(0.2 + i * 0.16); g.strokeStyle = 'rgba(120,70,20,.55)'; g.lineWidth = 0.6; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(b[0] - 3 + k * 1.4, b[1] - 4); g.lineTo(b[0] + 3 + k * 1.4, b[1] + 5); g.stroke(); } }
  }
  /* metal feathers: chamfered plates on a jointed frame; the accent colour is a glowing strip */
  function wxBlade(g, c, bend, fl, x, it) {
    const mode = x.mode || 'steel', neon = mode === 'neon', scrap = mode === 'scrap', acc = c[2];
    const plate = (X, Y, ang, L, w, idx, big) => {
      g.save(); g.translate(X, Y); g.rotate(ang * Math.PI / 180);
      const j = scrap ? (a) => (wrnd(idx * 7.3 + a) - 0.5) * w * 0.28 : () => 0;
      const pts = [[-w * 0.46 + j(1), 0], [w * 0.46 + j(2), 0], [w * 0.64 + j(3), L * 0.5], [w * 0.56 + j(4), L * 0.88], [j(5), L], [-w * 0.56 + j(6), L * 0.88], [-w * 0.64 + j(7), L * 0.5]];
      const p = new Path2D(); pts.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath();
      const base = scrap ? wmix(c[0], c[1], wrnd(idx * 3.1)) : neon ? c[1] : c[0], gr = g.createLinearGradient(-w, 0, w, 0);
      gr.addColorStop(0, css(wmix(base, [255, 255, 255], neon ? 0.12 : 0.4))); gr.addColorStop(0.45, css(base)); gr.addColorStop(1, css(wmix(base, [0, 0, 0], 0.35))); g.fillStyle = gr; g.fill(p);
      g.save(); g.clip(p);
      const vg = g.createLinearGradient(0, 0, 0, L); vg.addColorStop(0, 'rgba(0,0,0,.28)'); vg.addColorStop(0.3, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(255,255,255,.1)'); g.fillStyle = vg; g.fillRect(-w, 0, w * 2, L);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-w, L * 0.34); g.lineTo(w, L * 0.34); g.moveTo(-w, L * 0.66); g.lineTo(w, L * 0.66); g.stroke();
      if (scrap) { g.fillStyle = 'rgba(120,60,20,.35)'; g.fillRect(-w * 0.6, L * 0.5, w * 0.5, L * 0.18); g.strokeStyle = 'rgba(70,40,20,.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-w * 0.2, 2); g.lineTo(-w * 0.1, L * 0.45); g.stroke(); }
      g.restore();
      g.strokeStyle = neon ? css(acc, 1, 0.95) : 'rgba(20,24,34,.8)'; g.lineWidth = neon ? 0.9 : 0.8; if (neon) { g.shadowColor = css(acc); g.shadowBlur = 5; } g.stroke(p); g.shadowBlur = 0;
      if (!scrap) { g.strokeStyle = css(acc, 1, big ? 1 : 0.8); g.lineWidth = big ? 1.1 : 0.8; g.shadowColor = css(acc); g.shadowBlur = neon ? 6 : 1.5; g.beginPath(); g.moveTo(0, L * 0.14); g.lineTo(0, L * 0.92); g.stroke(); g.shadowBlur = 0; }
      else { g.fillStyle = css([210, 200, 180]); for (const q of [[-w * 0.3, L * 0.12], [w * 0.3, L * 0.12], [0, L * 0.6]]) { g.beginPath(); g.arc(q[0], q[1], 1, 0, 7); g.fill(); } }
      g.restore();
    };
    const bd = t => -bend * (1.5 + 5 * t);
    let n = 0;
    const row = (cnt, t0, t1, a0, a1, Lf, w, ox, oy, big) => { for (let i = 0; i < cnt; i++) { const k = i / (cnt - 1), t = t0 + (t1 - t0) * k, b = WB(t); plate(b[0] + ox, b[1] + oy, a0 + (a1 - a0) * k + bd(t), Lf(k), w, n++, big); } };
    row(9, 0.3, 1, -4, -80, k => 118 - 20 * Math.abs(k - 0.35) - (k > 0.8 ? (k - 0.8) * 60 : 0), 11.5, 2, 0, true);
    row(7, 0.06, 0.4, 6, -28, k => 84 + 8 * Math.sin(k * 3), 11, 2, 0, true);
    row(12, 0.08, 0.97, -2, -74, k => 50 + 12 * Math.sin(k * 3.1), 9.5, 1, 1, false);
    row(13, 0.04, 0.98, -5, -76, k => 28 + 8 * Math.sin(k * 3.1), 8, 0.5, 2, false);
    // jointed arm
    const seg = []; for (let i = 0; i <= 6; i++) seg.push(WB(i / 6));
    g.lineCap = 'round'; g.strokeStyle = css([26, 30, 40]); g.lineWidth = 6; g.beginPath(); seg.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke();
    g.strokeStyle = css(wmix(c[0], [255, 255, 255], 0.25)); g.lineWidth = 4; g.stroke(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1; g.stroke();
    seg.forEach((q, i) => { g.fillStyle = css([30, 34, 46]); g.beginPath(); g.arc(q[0], q[1], i === 0 || i === 6 ? 5.6 : 4.4, 0, 7); g.fill(); g.fillStyle = css(acc); g.shadowColor = css(acc); g.shadowBlur = 5; g.beginPath(); g.arc(q[0], q[1], 2, 0, 7); g.fill(); g.shadowBlur = 0; });
  }
  /* fire: layered flame tongues, hot core, sparks */
  function wxFlame(g, c, bend, fl, x, it) {
    const ph = (bend + 2) * 3.1;
    for (let layer = 0; layer < 3; layer++) {
      const col = layer === 0 ? c[1] : layer === 1 ? c[0] : c[2], k = [1, 0.8, 0.52][layer], wd = [13, 10, 6][layer], n = [10, 9, 8][layer];
      for (let i = 0; i < n; i++) {
        const kk = i / (n - 1), t = 0.06 + 0.94 * kk, b = WB(t), ang = -4 - kk * 80 - bend * 6 * t, L = k * (112 - 28 * Math.abs(kk - 0.35) - (kk > 0.8 ? (kk - 0.8) * 70 : 0)) * (0.9 + 0.12 * Math.sin(i * 2.3 + ph + layer));
        g.save(); g.translate(b[0] + 1, b[1]); g.rotate(ang * Math.PI / 180);
        const fk = Math.sin(i * 1.9 + ph + layer) * wd * 0.9, gr = g.createLinearGradient(0, 0, 0, L); gr.addColorStop(0, css(col, 0.7)); gr.addColorStop(0.5, css(col)); gr.addColorStop(1, css(col, 1.1, 0));
        g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(wd * 1.2, L * 0.2, wd * 0.9 + fk * 0.4, L * 0.65, fk, L); g.bezierCurveTo(-wd * 0.7, L * 0.7, -wd * 1.2, L * 0.25, 0, 0); g.fill(); g.restore();
      }
    }
    g.fillStyle = css(c[2], 1, 0.9); for (let i = 0; i < 14; i++) { const r = wrnd(i * 5.3 + Math.floor(ph * 2)), b = WB(0.1 + r * 0.9); g.beginPath(); g.arc(b[0] + 12 + wrnd(i * 3) * 80, b[1] + wrnd(i * 9) * 120 - 20, 0.8 + wrnd(i) * 1.4, 0, 7); g.fill(); }
    wxArm(g, 3.2, [120, 30, 10], c[2]);
  }
  /* bat: leathery membrane between long finger bones, scalloped trailing edge, thumb claw */
  function wxBat(g, c, bend, fl, x) {
    const S0 = [8, 170], E = [10, 92], Wr = [70, 28], sp = bend * 0.06;
    const rot = (p, a) => { const dx = p[0] - Wr[0], dy = p[1] - Wr[1], ca = Math.cos(a), sa = Math.sin(a); return [Wr[0] + dx * ca - dy * sa, Wr[1] + dx * sa + dy * ca]; };
    const F = [[122, 8], [128, 66], [112, 122], [80, 168]].map((p, i) => rot(p, sp * (i - 1.5)));
    const pull = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return [m[0] + (Wr[0] - m[0]) * 0.3, m[1] + (Wr[1] - m[1]) * 0.3 + 4]; };
    const mp = new Path2D(); mp.moveTo(S0[0], S0[1]); mp.lineTo(E[0], E[1]); mp.lineTo(Wr[0], Wr[1]); mp.lineTo(F[0][0], F[0][1]);
    for (let i = 1; i < 4; i++) { const q = pull(F[i - 1], F[i]); mp.quadraticCurveTo(q[0], q[1], F[i][0], F[i][1]); }
    const q4 = pull(F[3], [10, 182]); mp.quadraticCurveTo(q4[0], q4[1], 10, 182); mp.closePath();
    const gr = g.createLinearGradient(8, 120, 128, 70); gr.addColorStop(0, css(c[0], 1.35)); gr.addColorStop(0.5, css(c[0])); gr.addColorStop(1, css(c[1])); g.fillStyle = gr; g.fill(mp);
    g.save(); g.clip(mp); g.strokeStyle = css(c[1], 0.6, 0.5); g.lineWidth = 0.8; g.beginPath();
    for (let i = 0; i < 4; i++) { const q = i < 3 ? pull(F[i], F[i + 1]) : q4; for (let k = 1; k <= 2; k++) { const m = [Wr[0] + (q[0] - Wr[0]) * (0.5 + k * 0.22), Wr[1] + (q[1] - Wr[1]) * (0.5 + k * 0.22)]; g.moveTo(Wr[0] + (m[0] - Wr[0]) * 0.2, Wr[1] + (m[1] - Wr[1]) * 0.2); g.lineTo(m[0], m[1]); } }
    g.stroke(); const hl = g.createRadialGradient(Wr[0], Wr[1], 2, Wr[0], Wr[1], 80); hl.addColorStop(0, css(c[2], 1, 0.28)); hl.addColorStop(1, css(c[2], 1, 0)); g.fillStyle = hl; g.fillRect(-20, -20, 200, 220); g.restore();
    g.strokeStyle = css(c[2], 1, 0.55); g.lineWidth = 1; g.shadowColor = css(c[2]); g.shadowBlur = 5; g.stroke(mp); g.shadowBlur = 0;
    const bone = css(wmix(c[0], [0, 0, 0], 0.45)), bone2 = css(wmix(c[0], [255, 255, 255], 0.35));
    const bl = (pts, w1) => { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.strokeStyle = bone; g.lineWidth = w1; g.stroke(); g.strokeStyle = bone2; g.lineWidth = w1 * 0.3; g.stroke(); };
    bl([S0, E, Wr], 4.6); F.forEach(f => bl([Wr, f], 2.6)); bl([Wr, [Wr[0] + 10, Wr[1] - 20]], 3);
    g.fillStyle = css([236, 232, 224]); g.beginPath(); g.moveTo(Wr[0] + 7, Wr[1] - 16); g.quadraticCurveTo(Wr[0] + 12, Wr[1] - 34, Wr[0] + 3, Wr[1] - 40); g.quadraticCurveTo(Wr[0] + 8, Wr[1] - 28, Wr[0] + 12, Wr[1] - 16); g.fill();
    g.fillStyle = css(c[2], 1, 0.95); F.forEach(f => { g.beginPath(); g.arc(f[0], f[1], 2, 0, 7); g.fill(); });
    g.fillStyle = bone; g.beginPath(); g.arc(Wr[0], Wr[1], 4.6, 0, 7); g.fill(); g.fillStyle = bone2; g.beginPath(); g.arc(Wr[0] - 1, Wr[1] - 1, 1.6, 0, 7); g.fill();
  }
  /* dragonfly: two long glassy wings with a vein net and a dark spot at the tip */
  function wxInsect(g, c, bend, fl) {
    const wing = (b, t, wd, k) => {
      const dx = t[0] - b[0], dy = t[1] - b[1], len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len, at = u => [b[0] + dx * u, b[1] + dy * u];
      const edge = (u, s2) => { const q = at(u); return [q[0] + nx * wd * s2, q[1] + ny * wd * s2]; };
      const p = new Path2D(); p.moveTo(b[0], b[1]); const a1 = edge(0.28, 1.3), a2 = edge(0.72, 1.05), z1 = edge(0.75, -1.0), z2 = edge(0.3, -1.25);
      p.bezierCurveTo(a1[0], a1[1], a2[0], a2[1], t[0], t[1]); p.bezierCurveTo(z1[0], z1[1], z2[0], z2[1], b[0], b[1]); p.closePath();
      const gr = g.createLinearGradient(b[0], b[1], t[0], t[1]); gr.addColorStop(0, css(c[0], 1, 0.85)); gr.addColorStop(0.55, css(c[2], 1, 0.5)); gr.addColorStop(1, css(c[0], 1, 0.75)); g.fillStyle = gr; g.fill(p);
      g.save(); g.clip(p);
      g.strokeStyle = css(c[1], 1, 0.55); g.lineWidth = 0.45; g.beginPath();
      for (let i = 1; i < 18; i++) { const u = i / 18, m = at(u); g.moveTo(m[0] + nx * wd * 1.7, m[1] + ny * wd * 1.7); g.lineTo(m[0] - nx * wd * 1.7, m[1] - ny * wd * 1.7); }
      g.stroke(); g.lineWidth = 0.7; g.strokeStyle = css(c[1], 1, 0.9); g.beginPath();
      for (const s2 of [-0.7, -0.3, 0.05, 0.4, 0.75]) { const q0 = at(0.02), q1 = at(1); g.moveTo(q0[0] + nx * wd * s2 * 0.2, q0[1] + ny * wd * s2 * 0.2); g.quadraticCurveTo(at(0.5)[0] + nx * wd * s2 * 1.0, at(0.5)[1] + ny * wd * s2 * 1.0, q1[0], q1[1]); }
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.ellipse((at(0.45))[0] + nx * wd * 0.3, (at(0.45))[1] + ny * wd * 0.3, len * 0.28, wd * 0.16, Math.atan2(dy, dx), 0, 7); g.fill(); g.restore();
      g.strokeStyle = css(c[1], 1, 0.95); g.lineWidth = 0.9; g.stroke(p);
      const sp = edge(0.86, 0.62); g.fillStyle = css([40, 50, 40], 1, 0.9); g.beginPath(); g.ellipse(sp[0], sp[1], 4.4, 1.7, Math.atan2(dy, dx), 0, 7); g.fill();
    };
    const sw = bend * 4;
    wing([10, 164], [128 + sw, 84 - sw * 2], 30, 0); wing([10, 152], [120 + sw, 4 + sw], 25, 1);
    g.fillStyle = css(wmix(c[1], [0, 0, 0], 0.5)); g.beginPath(); g.arc(10, 158, 5.5, 0, 7); g.fill();
  }
  /* butterfly: big painted forewing, small hindwing with a tail, veins, dotted dark border, eye-spots */
  function wxButterfly(g, c, bend, fl) {
    const dark = wmix(c[1], [0, 0, 0], 0.55), sp = bend * 3;
    const lobe = (d, fill, eye) => {
      const p = new Path2D(d); const gr = g.createRadialGradient(16, 160, 4, 60, 90, 120); gr.addColorStop(0, css(c[2])); gr.addColorStop(0.3, css(fill[0])); gr.addColorStop(1, css(fill[1])); g.fillStyle = gr; g.fill(p);
      g.save(); g.clip(p); g.strokeStyle = css(dark, 1, 0.55); g.lineWidth = 0.9; g.beginPath(); for (let i = 0; i < 9; i++) { const a = -1.5 + i * 0.28; g.moveTo(10, 164); g.lineTo(10 + Math.cos(a) * 170, 164 + Math.sin(a) * 170); } g.stroke();
      g.lineWidth = 9; g.strokeStyle = css(dark); g.stroke(p); g.restore();
      g.strokeStyle = css(dark); g.lineWidth = 1.3; g.stroke(p);
      if (eye) { g.fillStyle = css(eye[0]); g.beginPath(); g.arc(eye[1], eye[2], eye[3], 0, 7); g.fill(); g.fillStyle = css(dark); g.beginPath(); g.arc(eye[1], eye[2], eye[3] * 0.62, 0, 7); g.fill(); g.fillStyle = css([255, 255, 255], 1, 0.95); g.beginPath(); g.arc(eye[1] - eye[3] * 0.2, eye[2] - eye[3] * 0.2, eye[3] * 0.24, 0, 7); g.fill(); }
    };
    g.save(); g.translate(10, 164); g.rotate(sp * 0.03); g.translate(-10, -164);
    lobe('M10 164C-4 110 10 40 54 18C86 2 118 4 128 26C134 60 116 98 88 128C66 150 38 164 10 164Z', [c[0], c[1]], [c[2], 92, 54, 12]);
    lobe('M10 168C48 156 94 166 112 196C122 222 98 248 70 242C44 238 24 216 10 184Z', [c[1], c[0]], [c[2], 62, 204, 8]);
    g.fillStyle = css([255, 255, 255], 1, 0.9); for (let i = 0; i < 9; i++) { const a = -1.15 + i * 0.2, rx = 10 + Math.cos(a) * 116 + 2, ry = 164 + Math.sin(a) * 134 + 4; if (rx > 40 && rx < 132 && ry > 6 && ry < 130) { g.beginPath(); g.arc(rx, ry, 1.8, 0, 7); g.fill(); } }
    g.restore();
    g.strokeStyle = css([40, 30, 40]); g.lineWidth = 3.4; g.beginPath(); g.moveTo(10, 176); g.lineTo(8, 160); g.stroke();
  }
  /* leaves on a vine: each leaf has a midrib and side veins, green at the root, autumn gold at the tips */
  function wxLeaf(g, c, bend, fl) {
    const leaf = (X, Y, ang, L, w, tone) => {
      g.save(); g.translate(X, Y); g.rotate(ang * Math.PI / 180);
      const p = new Path2D(`M0 0C${w * 1.5} ${L * .22} ${w * 1.3} ${L * .72} 0 ${L}C${-w * 1.3} ${L * .72} ${-w * 1.5} ${L * .22} 0 0Z`), gr = g.createLinearGradient(0, 0, 0, L);
      gr.addColorStop(0, css(wmix(c[1], [0, 0, 0], 0.2))); gr.addColorStop(0.45, css(tone)); gr.addColorStop(1, css(wmix(tone, c[2], 0.55))); g.fillStyle = gr; g.fill(p);
      g.save(); g.clip(p); g.fillStyle = 'rgba(255,255,200,.16)'; g.fillRect(-w * 2, 0, w * 2, L); g.fillStyle = 'rgba(0,30,0,.12)'; g.fillRect(0, 0, w * 2, L); g.restore();
      g.strokeStyle = css(wmix(c[1], [0, 0, 0], 0.35), 1, 0.9); g.lineWidth = 0.7; g.stroke(p);
      g.strokeStyle = css(wmix(c[0], [255, 255, 200], 0.4), 1, 0.7); g.lineWidth = 0.9; g.beginPath(); g.moveTo(0, 2); g.lineTo(0, L * 0.94); g.stroke();
      g.lineWidth = 0.5; g.strokeStyle = css(wmix(c[0], [255, 255, 200], 0.4), 1, 0.45); g.beginPath(); for (let i = 1; i <= 6; i++) { const yy = L * i * 0.13; g.moveTo(0, yy); g.quadraticCurveTo(w * 0.5, yy + L * 0.04, w * (0.95 - i * 0.07), yy + L * 0.13); g.moveTo(0, yy); g.quadraticCurveTo(-w * 0.5, yy + L * 0.04, -w * (0.95 - i * 0.07), yy + L * 0.13); } g.stroke();
      g.restore();
    };
    const bd = t => -bend * (2 + 6 * t);
    const row = (n, t0, t1, a0, a1, Lf, w, tone) => { for (let i = 0; i < n; i++) { const k = i / (n - 1), t = t0 + (t1 - t0) * k, b = WB(t); leaf(b[0] + 1, b[1], a0 + (a1 - a0) * k + bd(t), Lf(k), w, tone(k)); } };
    row(9, 0.3, 1, -4, -82, k => 114 - 22 * Math.abs(k - 0.4) * 1.3 - (k > 0.8 ? (k - 0.8) * 50 : 0), 15, k => wmix(c[0], c[2], Math.max(0, k - 0.6) * 1.2));
    row(7, 0.06, 0.4, 6, -28, k => 84 + 8 * Math.sin(k * 3), 14, k => wmix(c[0], c[1], 0.3));
    row(11, 0.08, 0.97, -2, -74, k => 50 + 10 * Math.sin(k * 3.1), 10, k => wmix(c[0], [200, 230, 120], 0.25 + k * 0.3));
    row(12, 0.04, 0.98, -5, -76, k => 28 + 7 * Math.sin(k * 3.1), 7.5, k => wmix(c[0], c[2], 0.2 + k * 0.5));
    g.beginPath(); for (let t = 0; t <= 1.001; t += 0.05) { const b = WB(t); t ? g.lineTo(b[0], b[1]) : g.moveTo(b[0], b[1]); } g.strokeStyle = css([86, 58, 32]); g.lineWidth = 3.6; g.stroke(); g.strokeStyle = css([140, 100, 56]); g.lineWidth = 1.2; g.stroke();
    g.fillStyle = css([86, 58, 32]); for (let i = 0; i < 6; i++) { const b = WB(0.12 + i * 0.16); g.beginPath(); g.arc(b[0] - 2, b[1], 2.2, 0, 7); g.fill(); }
  }
  function previewWings(cv2, it) {
    const g = cv2.getContext('2d'), fr = wingFrame(it, 2), u = cv2.width / 235; g.clearRect(0, 0, cv2.width, cv2.height);
    for (const sd of [-1, 1]) { g.save(); g.translate(cv2.width / 2, cv2.height * 0.66); g.scale(sd, 1); g.drawImage(fr, -(WSH[0] - WX0) * u * 0.8, -(WSH[1] - WY0) * u * 0.8, WVW * u * 0.8, WVH * u * 0.8); g.restore(); }
  }
  function drawWingPair(it, gx, gy, s, t) {
    const ph = ((t * 9) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), k = Math.round(ph / (Math.PI * 2) * WNF) % WNF, img = wingFrame(it, k), u = s * 0.0062;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    for (const sd of [-1, 1]) { ctx.save(); ctx.translate(gx, gy); ctx.scale(sd * 1.12, 1); ctx.drawImage(img, -(WSH[0] - WX0) * u, -(WSH[1] - WY0) * u, WVW * u, WVH * u); ctx.restore(); }
  }
  /* ----- sleds: curved, shaded designs drawn through the same perspective as the runner (x sideways, y up, z forward) ----- */
  function sledKit(g, Pj, s, t) {
    const L3 = a => a.map(p => Pj(p[0], p[1], p[2]));
    const bbox = pp => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pp) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return [x0, y0, x1, y1]; };
    const mk = (f, B) => {
      if (typeof f === 'string') return f;
      const m = f[0], st = f[1]; let gr;
      if (m === 'v') gr = g.createLinearGradient(0, B[1], 0, B[3] + 0.01); else if (m === 'h') gr = g.createLinearGradient(B[0], 0, B[2] + 0.01, 0); else if (m === 'd') gr = g.createLinearGradient(B[0], B[1], B[2], B[3]);
      else { const cx2 = (B[0] + B[2]) / 2, cy2 = (B[1] + B[3]) / 2; gr = g.createRadialGradient(cx2 - (B[2] - B[0]) * 0.12, cy2 - (B[3] - B[1]) * 0.2, 0, cx2, cy2, Math.max(B[2] - B[0], B[3] - B[1]) * 0.6 + 0.01); }
      st.forEach((c, i) => gr.addColorStop(i / (st.length - 1), c)); return gr;
    };
    const trace = (pp, sm, close) => {
      g.beginPath(); const n = pp.length;
      if (!sm) { pp.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (close) g.closePath(); return; }
      if (close) { const m0 = [(pp[n - 1][0] + pp[0][0]) / 2, (pp[n - 1][1] + pp[0][1]) / 2]; g.moveTo(m0[0], m0[1]); for (let i = 0; i < n; i++) { const a = pp[i], b = pp[(i + 1) % n]; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } g.closePath(); }
      else { g.moveTo(pp[0][0], pp[0][1]); for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(pp[i][0], pp[i][1], (pp[i][0] + pp[i + 1][0]) / 2, (pp[i][1] + pp[i + 1][1]) / 2); g.lineTo(pp[n - 1][0], pp[n - 1][1]); }
    };
    const K = {
      g, s, t, Pj,
      shape(P3, f, o = {}) { const pp = L3(P3); trace(pp, o.sm, true); g.fillStyle = mk(f, bbox(pp)); g.fill(); if (o.st) { g.strokeStyle = o.st; g.lineWidth = (o.sw || 0.025) * s; g.lineJoin = 'round'; g.stroke(); } return pp; },
      line(P3, col, w, sm) { const pp = L3(P3); trace(pp, sm, false); g.strokeStyle = col; g.lineWidth = Math.max(1, w * s); g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); },
      ell(cx, y, cz, rx, rz, f, o = {}) { const P3 = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832; P3.push([cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz]); } return K.shape(P3, f, Object.assign({ sm: true }, o)); },
      disk(cx, cy, z, rx, ry, f, o = {}) { const P3 = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832; P3.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, z]); } return K.shape(P3, f, Object.assign({ sm: true }, o)); },
      glow(P3, r, col, a) { const p = Pj(P3[0], P3[1], P3[2]), gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * s); gr.addColorStop(0, css(col, 1, a)); gr.addColorStop(1, css(col, 1, 0)); g.fillStyle = gr; g.fillRect(p[0] - r * s, p[1] - r * s, r * 2 * s, r * 2 * s); },
      dot(P3, r, col) { const p = Pj(P3[0], P3[1], P3[2]); g.fillStyle = col; g.beginPath(); g.arc(p[0], p[1], Math.max(0.8, r * s), 0, 7); g.fill(); },
      box(x0, x1, y0, y1, z0, z1, c, o = {}) {       // a shaded box: rear face, side faces, top face
        const rr = (f, a) => css(c, f, a), L = o.l || 1.18, D = o.d || 0.66;
        if (x0 + 0 < 0) K.shape([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], ['h', [rr(D * 0.9), rr(D)]], o.st && { st: o.st, sw: 0.015 });
        if (x1 > 0) K.shape([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], ['h', [rr(D), rr(D * 0.85)]], o.st && { st: o.st, sw: 0.015 });
        K.shape([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], ['v', [rr(1.0), rr(0.78)]], o.st && { st: o.st, sw: 0.015 });
        K.shape([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], ['v', [rr(L), rr(1.05)]], o.st && { st: o.st, sw: 0.015 });
      }
    };
    return K;
  }
  const hexpts = (cx, y, cz, r) => { const o = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; o.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r * 1.05]); } return o; };
  const SLEDS = {
    classic: { lift: 0.2, draw(K, c, o = {}) {
      const ice = o.ice, dk = ice ? [70, 120, 170] : [56, 62, 76], steel = ice ? [200, 236, 255] : [168, 176, 190];
      for (const sx of [-1, 1]) { const x = sx * 0.28; K.line([[x, 0.0, -0.72], [x, 0, -0.4], [x, 0, 0.45], [x, 0.03, 0.8], [x, 0.14, 1.0], [x, 0.32, 1.04]], css(dk), 0.065, true); K.line([[x, 0.012, -0.7], [x, 0.012, 0.45], [x, 0.04, 0.8], [x, 0.15, 1.0], [x, 0.31, 1.03]], css(steel, 1, 0.85), 0.018, true); for (const z of [-0.45, 0.1, 0.55]) K.line([[x, 0.02, z], [x, 0.14, z]], css(dk), 0.04); }
      for (const sx of [-1, 1]) K.shape([[sx * 0.4, 0.05, -0.62], [sx * 0.4, 0.17, -0.62], [sx * 0.38, 0.17, 0.55], [sx * 0.34, 0.07, 0.55]], ['h', [css(c, 0.6), css(c, 0.8)]]);
      K.shape([[-0.4, 0.05, -0.62], [0.4, 0.05, -0.62], [0.4, 0.17, -0.62], [-0.4, 0.17, -0.62]], ['v', [css(c, 0.95), css(c, 0.6)]]);
      const deck = [[-0.4, 0.17, -0.62], [0.4, 0.17, -0.62], [0.39, 0.17, 0.4], [0.34, 0.18, 0.72], [0.24, 0.24, 0.92], [0.18, 0.34, 1.02], [-0.18, 0.34, 1.02], [-0.24, 0.24, 0.92], [-0.34, 0.18, 0.72], [-0.39, 0.17, 0.4]];
      K.shape(deck, ice ? ['v', [css([238, 251, 255]), css([160, 214, 248]), css([120, 190, 240])]] : ['v', [css(c, 1.28), css(c, 1.0), css(c, 0.82)]], { st: css(c, 0.55), sw: 0.02 });
      for (let k = 0; k < 5; k++) { const z = -0.45 + k * 0.28; K.line([[-0.385, 0.171, z], [0.385, 0.171, z]], ice ? 'rgba(120,180,230,.45)' : css(c, 0.62, 0.7), 0.018); }
      if (ice) { K.line([[-0.2, 0.172, -0.3], [-0.05, 0.172, 0.05], [-0.15, 0.172, 0.3]], 'rgba(255,255,255,.9)', 0.012); K.line([[0.2, 0.172, -0.45], [0.12, 0.172, -0.1], [0.28, 0.172, 0.2]], 'rgba(255,255,255,.9)', 0.012); for (const [x, z, h] of [[-0.3, -0.3, 0.14], [-0.1, -0.5, 0.1], [0.2, -0.45, 0.16], [0.36, 0.1, 0.1]]) K.shape([[x - 0.03, 0.05, -0.62 + (z + 0.62) * 0], [x + 0.03, 0.05, -0.62], [x, 0.05 - h, -0.62]], css([210, 240, 255], 1, 0.95)); }
      else { K.shape([[-0.05, 0.172, -0.6], [0.05, 0.172, -0.6], [0.05, 0.172, 0.72], [-0.05, 0.172, 0.72]], css([255, 240, 200], 1, 0.9)); }
      K.line([[-0.385, 0.18, -0.6], [-0.385, 0.18, 0.4]], 'rgba(255,255,255,.4)', 0.015); K.line([[0.385, 0.18, -0.6], [0.385, 0.18, 0.4]], 'rgba(255,255,255,.25)', 0.015);
      K.line([[-0.18, 0.34, 1.02], [-0.1, 0.26, 1.08], [0.1, 0.26, 1.08], [0.18, 0.34, 1.02]], ice ? css([120, 190, 240]) : css([190, 60, 50]), 0.04, true);
    } },
    shell: { lift: 0.42, draw(K, c) {
      const cr = [232, 214, 160], dark = css(c, 0.5);
      K.ell(-0.62, 0.07, 0.55, 0.22, 0.14, css(c, 0.8)); K.ell(0.62, 0.07, 0.55, 0.22, 0.14, css(c, 0.8)); K.ell(-0.55, 0.07, -0.5, 0.2, 0.12, css(c, 0.8)); K.ell(0.55, 0.07, -0.5, 0.2, 0.12, css(c, 0.8));
      K.shape([[-0.06, 0.1, -0.8], [0.06, 0.1, -0.8], [0.0, 0.08, -0.95]], css(c, 0.9));
      K.ell(0, 0.03, 0.02, 0.66, 0.84, css(cr, 0.8)); K.ell(0, 0.08, 0.02, 0.64, 0.82, ['r', [css(cr, 1.1), css(cr, 0.85)]]);
      K.ell(0, 0.14, 0.04, 0.6, 0.76, ['r', [css(c, 0.95), css(c, 0.5)]], { st: dark, sw: 0.02 }); K.ell(0, 0.24, 0.04, 0.5, 0.64, ['r', [css(c, 1.1), css(c, 0.62)]]); K.ell(0, 0.33, 0.04, 0.36, 0.46, ['r', [css(c, 1.22), css(c, 0.8)]]); K.ell(0, 0.4, 0.04, 0.2, 0.26, ['r', [css(c, 1.35), css(c, 0.95)]]);
      for (const [x, y, z, r] of [[0, 0.42, 0.04, 0.14], [0, 0.35, 0.4, 0.15], [0, 0.35, -0.34, 0.15], [-0.34, 0.32, 0.12, 0.15], [0.34, 0.32, 0.12, 0.15], [-0.32, 0.3, -0.26, 0.14], [0.32, 0.3, -0.26, 0.14]]) K.shape(hexpts(x, y, z, r), ['d', [css(c, 1.25, 0.9), css(c, 0.82, 0.9)]], { st: css(c, 0.45), sw: 0.02 });
      K.ell(-0.2, 0.46, -0.1, 0.12, 0.05, 'rgba(255,255,255,.3)');
      K.ell(0, 0.14, 1.02, 0.15, 0.18, css([150, 190, 80])); K.ell(0, 0.17, 1.0, 0.12, 0.14, ['r', [css([186, 220, 100]), css([130, 170, 70])]]); K.dot([-0.07, 0.21, 1.05], 0.025, '#fff'); K.dot([0.07, 0.21, 1.05], 0.025, '#fff'); K.dot([-0.07, 0.21, 1.07], 0.013, '#222'); K.dot([0.07, 0.21, 1.07], 0.013, '#222');
    } },
    board: { lift: 0.1, stand: true, draw(K, c) {
      const wd = u => 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.55), N = 20, side = [], other = [], mid = [], rl = [], rr2 = [];
      for (let i = 0; i <= N; i++) { const u = i / N, z = -0.95 + u * 1.95, w = wd(u), y = 0.07 + 0.09 * Math.pow(u, 7); side.push([-w, y, z]); other.push([w, y, z]); mid.push([0, y + 0.012, z]); }
      for (const sx of [-1, 1]) K.line([[sx * 0.04, -0.14, -0.62], [sx * 0.03, -0.01, -0.5]], css([40, 44, 54]), 0.05);
      K.shape([[-0.02, -0.12, -0.6], [0.02, -0.12, -0.6], [0.015, 0, -0.45], [-0.015, 0, -0.45]], css([40, 44, 54]));
      K.shape(side.concat(other.slice().reverse()).map(p => [p[0], p[1] - 0.06, p[2]]), css(c, 0.55), { sm: false });
      K.shape(side.concat(other.slice().reverse()), ['h', [css(c, 1.3), css(c, 1.0), css(c, 0.78)]], { st: css(c, 0.5), sw: 0.02 });
      K.line(mid, 'rgba(255,255,255,.9)', 0.022); K.line(side.map(p => [p[0] * 0.62, p[1] + 0.001, p[2]]).slice(2, -2), 'rgba(255,255,255,.55)', 0.014); K.line(other.map(p => [p[0] * 0.62, p[1] + 0.001, p[2]]).slice(2, -2), 'rgba(255,255,255,.55)', 0.014);
      K.shape([[-0.14, 0.075, -0.8], [0.14, 0.075, -0.8], [0.15, 0.078, -0.45], [-0.15, 0.078, -0.45]], css([36, 40, 52], 1, 0.75));
      K.ell(-0.08, 0.1, 0.5, 0.05, 0.05, css([255, 255, 255], 1, 0.0)); K.line([[-0.1, 0.082, 0.2], [0.0, 0.082, 0.3], [0.1, 0.082, 0.2]], 'rgba(255,255,255,.7)', 0.014);
    } },
    log: { lift: 0.34, draw(K, c) {
      const R = 0.34, yc = 0.34, z0 = -0.64, z1 = 0.64, N = 14, bark = a => css(c, a), ang = i => Math.PI * i / N;
      K.disk(0, yc, z1, R * 0.98, R * 0.98, css([196, 150, 98]), { st: css([110, 74, 40]), sw: 0.025 });
      for (let i = 0; i < N; i++) { const a0 = ang(i), a1 = ang(i + 1), sh = 0.62 + 0.55 * Math.cos((a0 + a1) / 2 - 1.2) * 0.5 + 0.2 * (i % 2); K.shape([[R * Math.cos(a0), yc + R * Math.sin(a0), z0], [R * Math.cos(a1), yc + R * Math.sin(a1), z0], [R * Math.cos(a1), yc + R * Math.sin(a1), z1], [R * Math.cos(a0), yc + R * Math.sin(a0), z1]], bark(Math.max(0.5, Math.min(1.25, sh))), { st: css(c, 0.42), sw: 0.012 }); }
      K.shape([[-0.12, yc + R * 0.9, 0.0], [0.12, yc + R * 0.95, 0.0], [0.1, yc + R * 1.03, 0.14], [-0.1, yc + R * 1.0, 0.14]], css([96, 160, 70], 1, 0.9));
      K.ell(0.3, 0.46, 0.18, 0.07, 0.07, css(c, 0.5)); K.ell(0.3, 0.47, 0.18, 0.045, 0.045, css([200, 160, 108]));
      for (const sx of [-1, 1]) K.line([[sx * 0.34, 0.1, -0.5], [sx * 0.37, 0.1, 0.5]], css(c, 0.4), 0.03);
      K.disk(0, yc, z0, R, R, ['r', [css([214, 170, 114]), css([186, 140, 90])]], { st: css(c, 0.5), sw: 0.04 });
      for (const k of [0.82, 0.62, 0.42, 0.22]) K.disk(0, yc, z0 - 0.001, R * k, R * k, 'rgba(0,0,0,0)', { st: 'rgba(120,80,40,.55)', sw: 0.012 }); K.line([[0, yc, z0], [R * 0.7, yc + R * 0.15, z0]], 'rgba(100,66,34,.7)', 0.014);
      K.line([[-0.2, yc + R * 0.95, z0 - 0.01], [0.2, yc + R * 0.95, z0 - 0.01]], 'rgba(255,255,255,.18)', 0.02);
    } },
    lily: { lift: 0.1, draw(K, c, o = {}) {
      const pink = o.petal; const pts = []; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832; let r = 1; const d = Math.abs(Math.atan2(Math.sin(a - 1.0), Math.cos(a - 1.0))); if (d < 0.14) r = 0.12 + d * 3; pts.push([Math.cos(a) * 0.66 * r, 0.05, Math.sin(a) * 0.82 * r]); }
      K.ell(0, 0.0, 0.0, 0.9, 1.05, 'rgba(255,255,255,.16)'); K.ell(0, 0.0, 0.0, 0.76, 0.92, 'rgba(255,255,255,.2)');
      K.shape(pts.map(p => [p[0], p[1] - 0.05, p[2]]), css(c, 0.5)); K.shape(pts, ['r', [css(c, 1.25), css(c, 0.95), css(c, 0.72)]], { st: css(c, 0.5), sw: 0.02 });
      for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 + 0.3; K.line([[0, 0.06, 0], [Math.cos(a) * 0.62, 0.06, Math.sin(a) * 0.78]], 'rgba(255,255,220,.35)', 0.012); }
      K.ell(-0.25, 0.062, -0.2, 0.2, 0.08, 'rgba(255,255,255,.2)');
      const fl = o.flower || [[255, 140, 190], [255, 230, 240]]; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; K.ell(0.4 + Math.cos(a) * 0.09, 0.1, 0.48 + Math.sin(a) * 0.09, 0.06, 0.1, ['v', [css(fl[1]), css(fl[0])]], { st: css(fl[0], 0.8), sw: 0.01 }); }
      K.dot([0.4, 0.13, 0.48], 0.04, css([255, 220, 90]));
    } },
    petal: { lift: 0.12, draw(K, c) {
      const N = 18, L = [], R = [], mid = [];
      for (let i = 0; i <= N; i++) { const u = i / N, z = -0.95 + u * 1.9, w = 0.42 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.7), y = 0.06 + 0.3 * Math.pow(Math.abs(u * 2 - 1), 4); L.push([-w, y + 0.06 * (w / 0.42), z]); R.push([w, y + 0.06 * (w / 0.42), z]); mid.push([0, y - 0.02, z]); }
      K.glow([0, 0.05, 0], 0.9, [255, 150, 230], 0.5);
      K.shape(L.concat(R.slice().reverse()).map(p => [p[0] * 0.92, p[1] - 0.08, p[2]]), css(c, 0.55));
      K.shape(L.concat(mid.slice().reverse()), ['h', [css(c, 1.3), css(c, 0.95)]], { st: css(c, 0.6), sw: 0.015 }); K.shape(R.concat(mid.slice().reverse()), ['h', [css(c, 0.95), css(c, 0.7)]], { st: css(c, 0.6), sw: 0.015 });
      for (const k of [0.4, 0.7]) K.line(mid.map((p, i) => [p[0] + k * (L[i][0] - p[0]), p[1] + 0.03, p[2]]), 'rgba(255,255,255,.4)', 0.012, true), K.line(mid.map((p, i) => [p[0] + k * (R[i][0] - p[0]), p[1] + 0.03, p[2]]), 'rgba(255,255,255,.3)', 0.012, true);
      K.glow([0, 0.4, 0.95], 0.2, [255, 255, 240], 0.9); for (let i = 0; i < 6; i++) { const a = K.t * 1.4 + i * 1.1; K.dot([Math.cos(a) * 0.7, 0.3 + 0.2 * Math.sin(a * 1.7), Math.sin(a) * 0.9], 0.016, css([255, 255, 230], 1, 0.5 + 0.5 * Math.sin(a * 3))); }
    } },
    hover: { lift: 0.3, draw(K, c) {
      K.glow([0, 0.0, 0.0], 1.0, c, 0.55); K.ell(0, 0.0, 0.0, 0.7, 0.95, css(c, 1, 0.22));
      const hull = [[-0.36, 0.14, -0.64], [0.36, 0.14, -0.64], [0.44, 0.14, -0.4], [0.44, 0.14, 0.4], [0.3, 0.14, 0.78], [-0.3, 0.14, 0.78], [-0.44, 0.14, 0.4], [-0.44, 0.14, -0.4]];
      for (const sx of [-1, 1]) K.shape([[sx * 0.44, 0.14, -0.4], [sx * 0.44, 0.3, -0.4], [sx * 0.44, 0.3, 0.4], [sx * 0.44, 0.14, 0.4]], css([34, 32, 56]));
      K.shape([[-0.36, 0.14, -0.64], [0.36, 0.14, -0.64], [0.36, 0.3, -0.64], [-0.36, 0.3, -0.64]], ['v', [css([60, 56, 92]), css([30, 28, 52])]]);
      K.shape(hull.map(p => [p[0], 0.3, p[2]]), ['v', [css([88, 84, 128]), css([44, 40, 74])]], { st: css(c), sw: 0.02 });
      for (const sx of [-1, 1]) K.line([[sx * 0.43, 0.285, -0.38], [sx * 0.43, 0.285, 0.38]], css(c), 0.028); K.line([[-0.35, 0.285, -0.63], [0.35, 0.285, -0.63]], css(c), 0.028);
      K.line([[0, 0.305, -0.5], [0, 0.305, 0.7]], css(c, 1, 0.9), 0.02); for (const z of [0.1, 0.3, 0.5]) K.line([[-0.12, 0.305, z], [0, 0.305, z + 0.1], [0.12, 0.305, z]], css(c, 1, 0.85), 0.016);
      for (const sx of [-1, 1]) { K.disk(sx * 0.2, 0.2, -0.645, 0.1, 0.085, css([20, 18, 34]), { st: css(c), sw: 0.02 }); K.glow([sx * 0.2, 0.2, -0.66], 0.18, [255, 255, 255], 0.9); K.glow([sx * 0.2, 0.2, -0.66], 0.28, c, 0.6); }
    } },
    crystal: { lift: 0.22, draw(K, c) {
      K.glow([0, 0.1, 0], 0.95, c, 0.4);
      K.box(-0.36, 0.36, 0.0, 0.16, -0.62, 0.62, css(c, 0.5) && [c[0] * 0.5, c[1] * 0.55, c[2] * 0.6], { l: 1.2 });
      const shard = (x, z, h, w, lean) => { const b = 0.15, tip = [x + lean, b + h, z]; K.shape([[x - w, b, z], [x, b, z + w], tip], css(c, 1.35)); K.shape([[x, b, z + w], [x + w, b, z], tip], css(c, 0.7)); K.shape([[x - w, b, z], [x + w, b, z], tip], css(c, 1.0, 0.95)); K.line([[x - w * 0.2, b + 0.02, z + w * 0.4], tip], 'rgba(255,255,255,.55)', 0.012); };
      const list = []; for (const sx of [-1, 1]) for (const [z, h, w, l] of [[-0.5, 0.3, 0.07, 0.03], [-0.2, 0.52, 0.09, 0.05], [0.1, 0.4, 0.08, 0.04], [0.4, 0.58, 0.1, 0.06], [0.62, 0.3, 0.07, 0.02]]) list.push([sx * (0.34 + 0.03 * (z > 0 ? 1 : 0)), z, h, w, sx * l]);
      list.push([-0.1, 0.8, 0.34, 0.1, -0.02], [0.12, 0.78, 0.26, 0.08, 0.03]); list.sort((a, b) => b[1] - a[1]).forEach(a => shard(...a));
      for (let i = 0; i < 5; i++) { const a = K.t * 1.1 + i * 1.3; K.dot([Math.cos(a) * 0.5, 0.3 + 0.35 * ((a * 0.4) % 1), Math.sin(a) * 0.6], 0.014, css([220, 255, 250], 1, 0.7)); }
    } },
    taxi: { lift: 0.22, draw(K, c) {
      for (const sx of [-1, 1]) K.line([[sx * 0.26, 0.0, -0.7], [sx * 0.26, 0, 0.6], [sx * 0.26, 0.1, 0.8]], css([26, 26, 30]), 0.06, true);
      K.box(-0.42, 0.42, 0.05, 0.28, -0.64, 0.66, c, { l: 1.25, st: css(c, 0.5) });
      for (let k = 0; k < 8; k++) for (const sx of [-1, 1]) { const z = -0.6 + k * 0.16; K.shape([[sx * 0.421, 0.13, z], [sx * 0.421, 0.2, z], [sx * 0.421, 0.2, z + 0.08], [sx * 0.421, 0.13, z + 0.08]], k % 2 ? css([20, 20, 24]) : css([250, 250, 250])); }
      for (const sx of [-1, 1]) { K.shape([[sx * 0.4, 0.17, -0.645], [sx * 0.24, 0.17, -0.645], [sx * 0.24, 0.25, -0.645], [sx * 0.4, 0.25, -0.645]], css([232, 40, 44]), { st: css([140, 20, 24]), sw: 0.012 }); K.glow([sx * 0.32, 0.21, -0.66], 0.17, [255, 60, 60], 0.65); }
      K.shape([[-0.12, 0.1, -0.646], [0.12, 0.1, -0.646], [0.12, 0.17, -0.646], [-0.12, 0.17, -0.646]], css([250, 250, 244]), { st: css([40, 40, 40]), sw: 0.012 }); K.shape([[-0.46, 0.06, -0.66], [0.46, 0.06, -0.66], [0.46, 0.1, -0.66], [-0.46, 0.1, -0.66]], css([30, 30, 34]));
      K.shape([[-0.42, 0.28, -0.64], [0.42, 0.28, -0.64], [0.42, 0.28, 0.66], [-0.42, 0.28, 0.66]], ['v', [css(c, 1.3), css(c, 1.05)]]);
      K.line([[0, 0.28, -0.64], [0, 0.28, 0.66]], 'rgba(255,255,255,.25)', 0.02);
      K.line([[0, 0.28, -0.52], [0, 0.4, -0.52]], css([40, 40, 44]), 0.025); K.shape([[-0.15, 0.4, -0.5], [0.15, 0.4, -0.5], [0.15, 0.5, -0.5], [-0.15, 0.5, -0.5]], ['v', [css([255, 250, 200]), css([255, 214, 90])]], { st: css([60, 50, 20]), sw: 0.015 });
      K.glow([0, 0.45, -0.52], 0.26, [255, 230, 120], 0.5); for (let k = 0; k < 4; k++) K.shape([[-0.12 + k * 0.06, 0.41, -0.505], [-0.06 + k * 0.06, 0.41, -0.505], [-0.06 + k * 0.06, 0.45, -0.505], [-0.12 + k * 0.06, 0.45, -0.505]], k % 2 ? css([40, 40, 40]) : css([255, 255, 255]));
    } },
    cart: { lift: 0.2, draw(K, c) {
      const ch = [196, 202, 212], d = [90, 96, 110];
      K.shape([[-0.38, 0.17, -0.54], [0.38, 0.17, -0.54], [0.36, 0.17, 0.55], [-0.36, 0.17, 0.55]], css([120, 126, 140]));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = sx * 0.32, z = sz * 0.5; K.line([[x, 0.17, z], [x, 0.1, z]], css(d), 0.03); K.disk(x, 0.07, z, 0.075, 0.075, css([26, 26, 32]), { st: css([70, 70, 80]), sw: 0.012 }); K.disk(x, 0.07, z - 0.001, 0.03, 0.03, css([170, 176, 188])); }
      for (const sx of [-1, 1]) { const x = sx * 0.4; for (let k = 1; k < 5; k++) K.line([[x * (1 + 0.02 * k), 0.18 + k * 0.1, -0.55], [x * (1 + 0.02 * k), 0.18 + k * 0.1, 0.57]], css(ch, 1, 0.9), 0.016); for (let k = 0; k < 7; k++) { const z = -0.55 + k * 0.19; K.line([[x, 0.18, z], [x * 1.08, 0.64, z + 0.02]], css(ch, 1, 0.85), 0.014); } K.line([[x, 0.18, -0.55], [x * 1.08, 0.64, -0.55], [x * 1.08, 0.64, 0.58]], css(ch), 0.03); }
      
      for (let k = 1; k < 4; k++) K.line([[-0.4 - 0.01 * k, 0.18 + k * 0.115, -0.55], [0.4 + 0.01 * k, 0.18 + k * 0.115, -0.55]], css(ch), 0.018); for (let k = 0; k < 9; k++) { const x = -0.4 + k * 0.1; K.line([[x, 0.18, -0.55], [x * 1.07, 0.64, -0.55]], css(ch, 1, 0.9), 0.014); }
      K.line([[-0.43, 0.64, -0.55], [0.43, 0.64, -0.55]], css(ch, 1.1), 0.035); K.line([[-0.43, 0.66, -0.58], [0.43, 0.66, -0.58]], css([226, 60, 56]), 0.05);
      for (const [x, y, r] of [[-0.2, 0.4, 0.08], [0.25, 0.3, 0.06]]) K.ell(x, y, -0.556, r, r, 'rgba(150,80,30,.35)');
      K.shape([[0.12, 0.4, -0.552], [0.3, 0.4, -0.552], [0.3, 0.56, -0.552], [0.12, 0.56, -0.552]], css([150, 110, 70], 1, 0.8), { st: css([80, 60, 40]), sw: 0.01 });
      for (const [x, y] of [[0.14, 0.42], [0.28, 0.42], [0.14, 0.54], [0.28, 0.54]]) K.dot([x, y, -0.56], 0.012, css([210, 200, 180]));
    } },
    magma: { lift: 0.22, draw(K, c) {
      K.glow([0, 0.0, 0.0], 1.1, c, 0.5); K.ell(0, 0.0, 0.0, 0.7, 0.95, css(c, 1, 0.3));
      const rock = [52, 38, 36]; K.box(-0.4, 0.4, 0.02, 0.22, -0.64, 0.7, rock, { l: 1.5, d: 0.7 });
      for (const sx of [-1, 1]) K.line([[sx * 0.4, 0.04, -0.6], [sx * 0.41, 0.1, -0.2], [sx * 0.4, 0.15, 0.2], [sx * 0.41, 0.08, 0.6]], css(c, 1, 0.95), 0.03);
      K.line([[-0.3, 0.08, -0.641], [-0.1, 0.15, -0.641], [0.1, 0.07, -0.641], [0.32, 0.14, -0.641]], css(c, 1.1), 0.03);
      const cr = [[[-0.3, 0.225, -0.5], [-0.1, 0.225, -0.2], [-0.25, 0.225, 0.1], [-0.05, 0.225, 0.4]], [[0.3, 0.225, -0.55], [0.1, 0.225, -0.1], [0.28, 0.225, 0.3], [0.1, 0.225, 0.6]], [[-0.1, 0.225, -0.2], [0.1, 0.225, -0.1]]];
      for (const l of cr) { K.line(l, css(c, 1, 0.45), 0.07, false); K.line(l, css([255, 210, 80], 1, 0.95), 0.03); }
      K.glow([0, 0.2, -0.3], 0.5, c, 0.35 + 0.15 * Math.sin(K.t * 5));
      K.box(-0.12, 0.12, 0.22, 0.4, -0.58, -0.4, [40, 30, 30], { l: 1.3 }); K.ell(0, 0.4, -0.49, 0.1, 0.08, css(c, 1.1)); K.glow([0, 0.4, -0.49], 0.16, [255, 200, 80], 0.8);
      for (let i = 0; i < 5; i++) { const ph = (K.t * 0.8 + i * 0.2) % 1; K.dot([0.03 * Math.sin(i * 3 + K.t * 2), 0.45 + ph * 0.5, -0.49 - ph * 0.1], 0.03 + 0.06 * ph, css([120, 110, 110], 1, 0.35 * (1 - ph))); }
      for (let i = 0; i < 4; i++) { const ph = (K.t * 1.3 + i * 0.27) % 1; K.dot([0.12 * Math.sin(i * 5 + K.t), 0.42 + ph * 0.6, -0.49], 0.012, css([255, 190, 70], 1, 1 - ph)); }
    } },
    buggy: { lift: 0.5, draw(K, c) {
      const body = [236, 88, 52], cage = [56, 60, 72];
      const wheel = (sx, z, r) => { K.disk(sx * 0.5, r, z, r * 0.62, r, css([24, 24, 28]), { st: css([60, 60, 66]), sw: 0.02 }); K.disk(sx * 0.5 + sx * 0.0, r, z - 0.002, r * 0.3, r * 0.5, css([176, 180, 192])); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; K.line([[sx * 0.5 + Math.cos(a) * r * 0.5, r + Math.sin(a) * r * 0.86, z - 0.003], [sx * 0.5 + Math.cos(a) * r * 0.6, r + Math.sin(a) * r * 1.0, z - 0.003]], css([60, 60, 66]), 0.03); } };
      wheel(-1, 0.55, 0.26); wheel(1, 0.55, 0.26);
      K.box(-0.34, 0.34, 0.2, 0.5, -0.7, 0.75, body, { l: 1.2, st: css(body, 0.5) });
      for (const sx of [-1, 1]) { K.shape([[sx * 0.34, 0.5, -0.7], [sx * 0.5, 0.5, -0.7], [sx * 0.5, 0.56, -0.5], [sx * 0.34, 0.56, -0.4]], css(body, 1.1)); K.shape([[sx * 0.4, 0.3, -0.705], [sx * 0.3, 0.3, -0.705], [sx * 0.3, 0.38, -0.705], [sx * 0.4, 0.38, -0.705]], css([255, 60, 50]), { st: css([130, 20, 20]), sw: 0.012 }); K.glow([sx * 0.35, 0.34, -0.72], 0.18, [255, 60, 50], 0.6); }
      K.shape([[-0.24, 0.24, -0.705], [0.24, 0.24, -0.705], [0.24, 0.32, -0.705], [-0.24, 0.32, -0.705]], css([40, 40, 48])); K.line([[-0.34, 0.5, 0.0], [0.34, 0.5, 0.0]], 'rgba(255,255,255,.2)', 0.02);
      for (const sx of [-1, 1]) { K.line([[sx * 0.14, 0.26, -0.72], [sx * 0.14, 0.26, -0.85]], css([150, 154, 164]), 0.06); K.line([[sx * 0.28, 0.5, -0.4], [sx * 0.28, 1.2, -0.4]], css(cage), 0.045); K.line([[sx * 0.28, 1.2, -0.4], [sx * 0.28, 1.2, 0.35], [sx * 0.3, 0.55, 0.62]], css(cage), 0.04, true); K.line([[sx * 0.28, 0.5, -0.4], [sx * 0.28, 1.19, -0.4]], 'rgba(255,255,255,.25)', 0.012); }
      K.line([[-0.28, 1.2, -0.4], [0.28, 1.2, -0.4]], css(cage), 0.045); K.line([[-0.28, 1.2, 0.0], [0.28, 1.2, 0.0]], css(cage), 0.035);
      for (const sx of [-1, 1]) K.shape([[sx * 0.04, 0.7, -0.72], [sx * 0.46, 0.7, -0.72], [sx * 0.46, 0.76, -0.72], [sx * 0.04, 0.76, -0.72]], css([36, 40, 50]));
      for (const sx of [-1, 1]) K.line([[sx * 0.4, 0.5, -0.7], [sx * 0.4, 0.7, -0.72]], css(cage), 0.03);
      wheel(-1, -0.55, 0.3); wheel(1, -0.55, 0.3);
      const ph = (K.t * 3) % 1; K.dot([-0.14, 0.3 + ph * 0.1, -0.9 - ph * 0.2], 0.04 + ph * 0.07, css([210, 210, 210], 1, 0.4 * (1 - ph))); K.dot([0.14, 0.3 + ph * 0.1, -0.9 - ph * 0.2], 0.04 + ph * 0.07, css([210, 210, 210], 1, 0.4 * (1 - ph)));
    } }
  };
  SLEDS.ice = { lift: 0.2, draw: (K, c) => SLEDS.classic.draw(K, c, { ice: true }) };
  SLEDS.petalboat = { lift: 0.12, draw: (K, c) => SLEDS.petal.draw(K, c) };
  const previewProj = (g, cx0, gy0, s) => (x, y, z) => { const d = 6 + z, k = 6 / d; return [cx0 + x * s * k, gy0 + (4 - y) * s * k - 4 * s]; };
  function previewSled(cv2, it, wingsToo) {
    const g = cv2.getContext('2d'), W2 = cv2.width, H2 = cv2.height; g.clearRect(0, 0, W2, H2);
    const s = W2 / 2.0, K = sledKit(g, previewProj(g, W2 / 2, H2 * 0.6, s), s, 1.2), def = SLEDS[it.style] || SLEDS.classic;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(W2 / 2, H2 * 0.6, s * 0.6, s * 0.12, 0, 0, 7); g.fill(); def.draw(K, it.c[0]);
  }
  /* ----- rides (levels): ten vehicles seen from behind ----- */
  const tireV = (K, x, z, r, w, spin) => {                                       // a wheel from behind: tread face + top of the tread
    const sw = w / 2; K.shape([[x - sw, 2 * r - 0.01, z], [x + sw, 2 * r - 0.01, z], [x + sw * 0.9, 2 * r * 0.9, z + r * 0.9], [x - sw * 0.9, 2 * r * 0.9, z + r * 0.9]], css([46, 46, 54]));
    K.shape([[x - sw, 0, z], [x + sw, 0, z], [x + sw, 2 * r, z], [x - sw, 2 * r, z]], ['h', [css([20, 20, 24]), css([52, 52, 60]), css([20, 20, 24])]], { st: css([8, 8, 10]), sw: 0.012 });
    const ph = (spin || 0) % 0.12; K.g.save(); for (let y = 0.05 - ph; y < 2 * r; y += 0.12) if (y > 0) K.line([[x - sw * 0.9, y, z - 0.001], [x + sw * 0.9, y, z - 0.001]], 'rgba(255,255,255,.12)', 0.012); K.g.restore();
  };
  const tailL = (K, x, y, z, w, col) => { K.shape([[x - w, y, z], [x + w, y, z], [x + w, y + w * 0.7, z], [x - w, y + w * 0.7, z]], css(col || [255, 50, 44]), { st: css([110, 16, 16]), sw: 0.01 }); K.glow([x, y + w * 0.35, z - 0.02], w * 3.2, col || [255, 50, 44], 0.6); };
  SLEDS.bicycle = { lift: 0.52, draw(K, c) {
    const fr = css(c), dk = css([36, 40, 52]); const sp = K.t * 6;
    tireV(K, 0, -0.55, 0.3, 0.08, sp); tireV(K, 0, 0.62, 0.28, 0.07, sp);
    K.line([[0.06, 0.3, -0.55], [0.0, 0.62, -0.18]], fr, 0.04); K.line([[-0.06, 0.3, -0.55], [0.0, 0.62, -0.18]], fr, 0.04);
    K.line([[0, 0.62, -0.18], [0, 0.52, 0.35]], fr, 0.055); K.line([[0, 0.52, 0.35], [0, 0.3, 0.62]], fr, 0.04); K.line([[0, 0.3, -0.55], [0, 0.18, 0.0], [0, 0.52, 0.35]], css(c, 0.7), 0.03);
    K.line([[0, 0.6, -0.55], [0, 0.66, -0.46], [0, 0.62, -0.3]], css(c, 0.85), 0.07);
    K.box(-0.09, 0.09, 0.64, 0.7, -0.34, -0.06, [30, 30, 36], { l: 1.5 }); K.line([[0, 0.62, -0.2], [0, 0.66, -0.2]], dk, 0.03);
    K.line([[-0.3, 0.98, 0.38], [0.3, 0.98, 0.38]], dk, 0.03); K.line([[0, 0.52, 0.35], [0, 0.98, 0.38]], dk, 0.03); for (const sx of [-1, 1]) K.line([[sx * 0.3, 0.98, 0.32], [sx * 0.3, 0.98, 0.45]], css([210, 60, 60]), 0.045);
    const a = K.t * 6; for (const sx of [-1, 1]) K.line([[sx * 0.1, 0.2, -0.02], [sx * 0.16, 0.2 + Math.sin(a + sx * 3) * 0.09, -0.02 + Math.cos(a + sx * 3) * 0.09]], dk, 0.03);
    tailL(K, 0, 0.5, -0.74, 0.03);
  } };
  SLEDS.scooter = { lift: 0.14, stand: true, draw(K, c) {
    const sp = K.t * 7; K.box(-0.11, 0.11, 0.1, 0.15, -0.5, 0.5, c, { l: 1.35 });
    tireV(K, 0, -0.62, 0.1, 0.06, sp); tireV(K, 0, 0.66, 0.1, 0.06, sp); K.line([[0, 0.1, -0.52], [0, 0.18, -0.64]], css([200, 204, 214]), 0.03);
    K.line([[0, 0.15, 0.55], [0, 0.95, 0.5]], css([190, 196, 208]), 0.04); K.line([[-0.28, 0.96, 0.5], [0.28, 0.96, 0.5]], css([40, 44, 54]), 0.035); for (const sx of [-1, 1]) K.line([[sx * 0.28, 0.96, 0.46], [sx * 0.28, 0.96, 0.56]], css([240, 90, 70]), 0.05);
    K.line([[-0.11, 0.151, -0.4], [0.11, 0.151, -0.4]], 'rgba(255,255,255,.4)', 0.02); K.line([[-0.11, 0.151, -0.2], [0.11, 0.151, -0.2]], 'rgba(255,255,255,.4)', 0.02); tailL(K, 0, 0.12, -0.52, 0.03);
  } };
  SLEDS.moped = { lift: 0.46, draw(K, c) {
    const sp = K.t * 7; tireV(K, 0, -0.5, 0.22, 0.12, sp); tireV(K, 0, 0.62, 0.2, 0.1, sp);
    K.box(-0.2, 0.2, 0.18, 0.46, -0.66, 0.3, c, { l: 1.25, st: css(c, 0.5) }); K.shape([[-0.22, 0.46, -0.68], [0.22, 0.46, -0.68], [0.18, 0.5, -0.3], [-0.18, 0.5, -0.3]], css(c, 1.1));
    K.box(-0.14, 0.14, 0.46, 0.54, -0.5, -0.02, [50, 40, 36], { l: 1.4 }); tailL(K, 0, 0.36, -0.69, 0.06); K.shape([[-0.12, 0.2, -0.7], [0.12, 0.2, -0.7], [0.12, 0.3, -0.7], [-0.12, 0.3, -0.7]], css([240, 240, 236]), { st: css([40, 40, 40]), sw: 0.01 });
    K.line([[-0.3, 0.9, 0.45], [0.3, 0.9, 0.45]], css([60, 64, 74]), 0.04); K.line([[0, 0.3, 0.56], [0, 0.9, 0.45]], css([160, 166, 178]), 0.04); K.line([[0.2, 0.2, -0.5], [0.22, 0.14, -0.78]], css([170, 176, 188]), 0.05);
  } };
  SLEDS.motorbike = { lift: 0.5, draw(K, c) {
    const sp = K.t * 9; tireV(K, 0, -0.55, 0.3, 0.17, sp); tireV(K, 0, 0.64, 0.28, 0.12, sp);
    K.shape([[-0.15, 0.62, -0.78], [0.15, 0.62, -0.78], [0.18, 0.7, -0.35], [-0.18, 0.7, -0.35]], ['v', [css([230, 60, 56]), css([150, 30, 30])]]); K.box(-0.12, 0.12, 0.32, 0.62, -0.5, -0.1, [28, 28, 34], { l: 1.4 });
    K.box(-0.2, 0.2, 0.42, 0.72, -0.05, 0.4, c, { l: 1.5, st: css(c, 0.4) }); K.box(-0.11, 0.11, 0.7, 0.78, -0.35, 0.0, [24, 24, 28], { l: 1.6 });
    for (const sx of [-1, 1]) { K.line([[sx * 0.26, 0.2, -0.3], [sx * 0.28, 0.2, -0.92]], css([176, 182, 194]), 0.06); K.line([[sx * 0.27, 0.215, -0.3], [sx * 0.29, 0.215, -0.9]], 'rgba(255,255,255,.5)', 0.012); K.line([[sx * 0.3, 0.2, -0.9], [sx * 0.3, 0.2, -0.99]], css([60, 60, 66]), 0.07); }
    tailL(K, 0, 0.66, -0.79, 0.07); K.line([[-0.36, 1.0, 0.42], [0.36, 1.0, 0.42]], css([30, 32, 40]), 0.035); K.line([[0, 0.5, 0.5], [0, 1.0, 0.42]], css([150, 154, 166]), 0.04);
  } };
  SLEDS.quad = { lift: 0.46, draw(K, c) {
    const sp = K.t * 8; for (const sx of [-1, 1]) { tireV(K, sx * 0.46, -0.5, 0.24, 0.24, sp); tireV(K, sx * 0.46, 0.55, 0.22, 0.22, sp); }
    K.box(-0.3, 0.3, 0.22, 0.46, -0.64, 0.5, c, { l: 1.2, st: css(c, 0.5) }); for (const sx of [-1, 1]) K.shape([[sx * 0.3, 0.46, -0.66], [sx * 0.52, 0.46, -0.66], [sx * 0.52, 0.5, -0.4], [sx * 0.3, 0.5, -0.4]], css(c, 1.1));
    K.box(-0.26, 0.26, 0.5, 0.56, -0.7, -0.4, [40, 44, 50], { l: 1.3 }); for (let k = 0; k < 5; k++) K.line([[-0.24 + k * 0.12, 0.56, -0.7], [-0.24 + k * 0.12, 0.56, -0.4]], 'rgba(255,255,255,.2)', 0.012);
    tailL(K, -0.18, 0.34, -0.65, 0.05); tailL(K, 0.18, 0.34, -0.65, 0.05); K.box(-0.15, 0.15, 0.46, 0.54, -0.3, 0.1, [34, 34, 40], { l: 1.5 }); K.line([[-0.34, 0.9, 0.3], [0.34, 0.9, 0.3]], css([36, 40, 50]), 0.04); K.line([[0, 0.5, 0.45], [0, 0.9, 0.3]], css([160, 166, 178]), 0.04);
  } };
  SLEDS.buggy = { lift: 0.5, draw(K, c) {
    const body = [236, 88, 52], cage = [56, 60, 72], sp = K.t * 8;
    for (const sx of [-1, 1]) { tireV(K, sx * 0.5, 0.55, 0.26, 0.24, sp); }
    K.box(-0.34, 0.34, 0.2, 0.5, -0.7, 0.75, body, { l: 1.2, st: css(body, 0.5) });
    for (const sx of [-1, 1]) { K.shape([[sx * 0.34, 0.5, -0.7], [sx * 0.52, 0.5, -0.7], [sx * 0.52, 0.56, -0.5], [sx * 0.34, 0.56, -0.4]], css(body, 1.1)); tailL(K, sx * 0.3, 0.3, -0.705, 0.06); }
    K.shape([[-0.24, 0.24, -0.705], [0.24, 0.24, -0.705], [0.24, 0.3, -0.705], [-0.24, 0.3, -0.705]], css([40, 40, 48])); for (const sx of [-1, 1]) K.line([[sx * 0.14, 0.26, -0.72], [sx * 0.14, 0.26, -0.86]], css([150, 154, 164]), 0.06);
    for (const sx of [-1, 1]) { K.line([[sx * 0.28, 0.5, -0.4], [sx * 0.28, 1.2, -0.4]], css(cage), 0.045); K.line([[sx * 0.28, 1.2, -0.4], [sx * 0.28, 1.2, 0.35], [sx * 0.3, 0.55, 0.62]], css(cage), 0.04, true); K.line([[sx * 0.28, 0.5, -0.4], [sx * 0.28, 1.19, -0.4]], 'rgba(255,255,255,.25)', 0.012); }
    K.line([[-0.28, 1.2, -0.4], [0.28, 1.2, -0.4]], css(cage), 0.045); K.line([[-0.28, 1.2, 0.0], [0.28, 1.2, 0.0]], css(cage), 0.035);
    for (const sx of [-1, 1]) K.shape([[sx * 0.04, 0.7, -0.74], [sx * 0.46, 0.7, -0.74], [sx * 0.46, 0.76, -0.74], [sx * 0.04, 0.76, -0.74]], css([36, 40, 50]));
    for (const sx of [-1, 1]) tireV(K, sx * 0.5, -0.55, 0.3, 0.26, sp);
    const ph = (K.t * 3) % 1; for (const sx of [-1, 1]) K.dot([sx * 0.14, 0.3 + ph * 0.1, -0.95 - ph * 0.2], 0.04 + ph * 0.07, css([210, 210, 210], 1, 0.4 * (1 - ph)));
  } };
  SLEDS.sports = { lift: 0.4, draw(K, c) {
    const sp = K.t * 10; for (const sx of [-1, 1]) tireV(K, sx * 0.5, -0.5, 0.22, 0.2, sp), tireV(K, sx * 0.5, 0.55, 0.2, 0.18, sp);
    K.box(-0.46, 0.46, 0.12, 0.4, -0.74, 0.8, c, { l: 1.3, st: css(c, 0.45) });
    K.shape([[-0.46, 0.4, -0.74], [0.46, 0.4, -0.74], [0.38, 0.46, -0.3], [-0.38, 0.46, -0.3]], ['v', [css(c, 1.3), css(c, 1.0)]]); K.shape([[-0.3, 0.46, -0.3], [0.3, 0.46, -0.3], [0.26, 0.5, 0.05], [-0.26, 0.5, 0.05]], css([30, 36, 48], 1, 0.9));
    K.shape([[-0.42, 0.26, -0.745], [0.42, 0.26, -0.745], [0.42, 0.33, -0.745], [-0.42, 0.33, -0.745]], css([255, 40, 40]), { st: css([110, 14, 14]), sw: 0.01 }); K.glow([0, 0.3, -0.76], 0.5, [255, 40, 40], 0.55);
    K.shape([[-0.12, 0.14, -0.745], [0.12, 0.14, -0.745], [0.12, 0.22, -0.745], [-0.12, 0.22, -0.745]], css([250, 250, 244]), { st: css([40, 40, 40]), sw: 0.01 }); for (const sx of [-1, 1]) K.disk(sx * 0.3, 0.17, -0.75, 0.06, 0.05, css([170, 176, 190]), { st: css([40, 44, 52]), sw: 0.012 });
    for (const sx of [-1, 1]) K.line([[sx * 0.36, 0.46, -0.6], [sx * 0.36, 0.62, -0.7]], css([30, 32, 40]), 0.035); K.shape([[-0.5, 0.62, -0.78], [0.5, 0.62, -0.78], [0.5, 0.66, -0.66], [-0.5, 0.66, -0.66]], ['v', [css([30, 32, 40]), css([60, 64, 76])]]);
  } };
  SLEDS.rally = { lift: 0.5, draw(K, c) {
    const sp = K.t * 10; for (const sx of [-1, 1]) tireV(K, sx * 0.5, -0.5, 0.26, 0.24, sp), tireV(K, sx * 0.5, 0.55, 0.24, 0.22, sp);
    K.box(-0.44, 0.44, 0.14, 0.56, -0.74, 0.8, c, { l: 1.2, st: css(c, 0.45) }); K.shape([[-0.4, 0.56, -0.74], [0.4, 0.56, -0.74], [0.34, 0.62, -0.3], [-0.34, 0.62, -0.3]], ['v', [css([250, 250, 252]), css([200, 210, 226])]]);
    K.shape([[-0.3, 0.62, -0.3], [0.3, 0.62, -0.3], [0.26, 0.66, 0.1], [-0.26, 0.66, 0.1]], css([30, 36, 48])); K.disk(0, 0.4, -0.745, 0.11, 0.11, css([250, 250, 252]), { st: css([30, 30, 36]), sw: 0.015 }); K.line([[-0.04, 0.34, -0.75], [0.0, 0.46, -0.75], [0.04, 0.34, -0.75]], css([30, 30, 36]), 0.03);
    for (const sx of [-1, 1]) { tailL(K, sx * 0.34, 0.3, -0.745, 0.06); K.shape([[sx * 0.4, 0.14, -0.746], [sx * 0.5, 0.14, -0.746], [sx * 0.5, 0.34, -0.746], [sx * 0.4, 0.34, -0.746]], css([30, 30, 36])); K.line([[sx * 0.36, 0.62, -0.6], [sx * 0.36, 0.86, -0.7]], css([30, 32, 40]), 0.04); }
    K.shape([[-0.5, 0.86, -0.8], [0.5, 0.86, -0.8], [0.5, 0.92, -0.62], [-0.5, 0.92, -0.62]], ['v', [css([250, 250, 252]), css(c, 1.1)]]); K.shape([[-0.5, 0.86, -0.8], [0.5, 0.86, -0.8], [0.5, 0.9, -0.8], [-0.5, 0.9, -0.8]], css([250, 80, 40]));
    for (const [x, y] of [[-0.3, 0.2], [0.1, 0.3], [0.36, 0.22], [-0.1, 0.18]]) K.ell(x, y, -0.746, 0.05, 0.03, 'rgba(90,60,30,.5)');
  } };
  SLEDS.hover = { lift: 0.42, draw(K, c) {
    K.glow([0, 0.0, 0.0], 1.05, c, 0.5); K.ell(0, 0.0, 0, 0.62, 0.9, css(c, 1, 0.25));
    K.shape([[-0.3, 0.2, -0.78], [0.3, 0.2, -0.78], [0.42, 0.28, -0.3], [0.36, 0.34, 0.5], [0.0, 0.4, 0.9], [-0.36, 0.34, 0.5], [-0.42, 0.28, -0.3]], ['v', [css([230, 240, 250]), css([120, 140, 170])]], { st: css([40, 50, 70]), sw: 0.02 });
    K.shape([[-0.3, 0.2, -0.78], [0.3, 0.2, -0.78], [0.34, 0.34, -0.76], [-0.34, 0.34, -0.76]], css([60, 70, 96]));
    for (const sx of [-1, 1]) { K.disk(sx * 0.2, 0.28, -0.8, 0.11, 0.1, css([16, 20, 34]), { st: css(c), sw: 0.025 }); K.glow([sx * 0.2, 0.28, -0.82], 0.3, c, 0.85); K.shape([[sx * 0.34, 0.34, -0.5], [sx * 0.62, 0.46, -0.68], [sx * 0.34, 0.4, -0.3]], css(c, 0.9)); K.line([[sx * 0.3, 0.37, -0.5], [sx * 0.3, 0.37, 0.6]], css(c), 0.025); }
    K.line([[0, 0.41, -0.6], [0, 0.41, 0.8]], css(c, 1, 0.9), 0.02);
  } };
  SLEDS.formula = { lift: 0.34, draw(K, c) {
    const sp = K.t * 12; for (const sx of [-1, 1]) { tireV(K, sx * 0.46, -0.5, 0.34, 0.3, sp); tireV(K, sx * 0.46, 0.7, 0.28, 0.22, sp); }
    K.box(-0.2, 0.2, 0.16, 0.42, -0.74, 0.9, c, { l: 1.3, st: css(c, 0.45) }); K.shape([[-0.14, 0.42, -0.74], [0.14, 0.42, -0.74], [0.1, 0.62, -0.56], [-0.1, 0.62, -0.56]], ['v', [css(c, 1.25), css(c, 0.85)]]); K.shape([[-0.2, 0.42, -0.5], [0.2, 0.42, -0.5], [0.2, 0.45, 0.2], [-0.2, 0.45, 0.2]], ['v', [css(c, 1.2), css(c, 1.0)]]);
    for (const sx of [-1, 1]) K.line([[sx * 0.2, 0.3, -0.5], [sx * 0.44, 0.34, -0.5]], css([40, 40, 46]), 0.045);
    K.shape([[-0.5, 0.82, -0.84], [0.5, 0.82, -0.84], [0.5, 0.9, -0.7], [-0.5, 0.9, -0.7]], ['v', [css([40, 44, 54]), css([90, 96, 110])]]); K.shape([[-0.5, 0.74, -0.84], [0.5, 0.74, -0.84], [0.5, 0.84, -0.84], [-0.5, 0.84, -0.84]], css(c));
    for (const sx of [-1, 1]) { K.line([[sx * 0.1, 0.42, -0.62], [sx * 0.1, 0.82, -0.78]], css([40, 40, 46]), 0.04); K.shape([[sx * 0.46, 0.74, -0.86], [sx * 0.54, 0.74, -0.86], [sx * 0.54, 0.92, -0.86], [sx * 0.46, 0.92, -0.86]], css([40, 44, 54])); }
    tailL(K, 0, 0.5, -0.745, 0.05, [255, 70, 50]); K.shape([[-0.1, 0.5, -0.5], [0.1, 0.5, -0.5], [0.08, 0.62, -0.3], [-0.08, 0.62, -0.3]], css([24, 24, 30]));
  } };
  const rideNames = RIDE_STYLE;

  /* ----- launch devices (levels): drawn at the start line while you aim, u = how far it is pulled (0..1) ----- */
  const LDEV = [
    (K, u) => { const a = 0.6 - 1.7 * (1 - u); K.line([[0, 0.9, -1.5], [0, 0.55 + 0.3 * Math.sin(a), -1.5 + 0.7 * Math.cos(a) - 0.1]], css([240, 210, 180]), 0.18); K.shape([[-0.16, 0.5 + 0.3 * Math.sin(a), -0.9 + 0.7 * Math.cos(a) - 0.5], [0.16, 0.5 + 0.3 * Math.sin(a), -0.9 + 0.7 * Math.cos(a) - 0.5], [0.2, 0.2 + 0.1 * Math.sin(a), -0.45 + 0.2 * Math.cos(a)], [-0.2, 0.2 + 0.1 * Math.sin(a), -0.45 + 0.2 * Math.cos(a)]], ['v', [css([250, 250, 250]), css([40, 40, 48])]], { st: css([30, 30, 36]), sw: 0.02 }); },
    (K, u) => { for (const sx of [-1, 1]) { K.line([[sx * 0.7, 0, 0.6], [sx * 0.7, 1.1, 0.6]], css([130, 88, 52]), 0.14); K.line([[sx * 0.7, 1.1, 0.6], [sx * 0.9, 1.5, 0.6]], css([130, 88, 52]), 0.1); K.line([[sx * 0.9, 1.5, 0.6], [0, 0.5, 0.6 - u * 1.5]], css([200, 60, 50]), 0.05); } K.ell(0, 0.5, 0.6 - u * 1.5, 0.22, 0.1, css([110, 70, 40])); },
    (K, u) => { K.line([[-1.0, 0.55, 0.3 + u * 0.1], [-0.4, 0.55, 0.7], [0, 0.55, 0.78], [0.4, 0.55, 0.7], [1.0, 0.55, 0.3 + u * 0.1]], css([90, 60, 36]), 0.1, true); K.line([[-1.0, 0.55, 0.3 + u * 0.1], [0, 0.55, -0.5 * u + 0.5], [1.0, 0.55, 0.3 + u * 0.1]], css([240, 240, 230]), 0.025); K.line([[0, 0.5, -1.0], [0, 0.5, 0.8]], css([110, 76, 44]), 0.12); K.shape([[-0.05, 0.56, -0.5 * u + 0.5], [0.05, 0.56, -0.5 * u + 0.5], [0, 0.56, 0.9]], css([190, 196, 206])); },
    (K, u) => { const a = 2.1 - 1.9 * (1 - u); for (const sx of [-1, 1]) K.line([[sx * 0.6, 0, -0.9], [sx * 0.5, 0.8, 0.1]], css([130, 88, 52]), 0.14); K.line([[-0.6, 0.8, 0.1], [0.6, 0.8, 0.1]], css([100, 66, 40]), 0.12); K.line([[0, 0.8, 0.1], [0, 0.8 + 1.3 * Math.sin(a), 0.1 + 1.3 * Math.cos(a)]], css([160, 110, 64]), 0.16); K.ell(0, 0.8 + 1.3 * Math.sin(a), 0.1 + 1.3 * Math.cos(a), 0.3, 0.25, css([90, 60, 36])); },
    (K, u) => { const a = 2.2 - 2.0 * (1 - u); for (const sx of [-1, 1]) { K.line([[sx * 0.7, 0, -0.3], [sx * 0.2, 1.8, 0.1]], css([120, 84, 52]), 0.14); K.line([[sx * 0.7, 0, 0.7], [sx * 0.2, 1.8, 0.1]], css([120, 84, 52]), 0.14); } K.line([[0, 1.8, 0.1], [0, 1.8 + 1.4 * Math.sin(a), 0.1 + 1.4 * Math.cos(a)]], css([170, 120, 70]), 0.15); K.shape([[-0.25, 2.0 - 1.1 * Math.sin(a), 0.1 - 0.8 * Math.cos(a)], [0.25, 2.0 - 1.1 * Math.sin(a), 0.1 - 0.8 * Math.cos(a)], [0.25, 1.5 - 1.1 * Math.sin(a), 0.1 - 0.8 * Math.cos(a)], [-0.25, 1.5 - 1.1 * Math.sin(a), 0.1 - 0.8 * Math.cos(a)]], css([80, 84, 96])); },
    (K, u) => { const h = 0.34 - 0.2 * u; K.shape([[-0.6, h, -0.7], [0.6, h, -0.7], [0.6, h + 0.08, 0.7], [-0.6, h + 0.08, 0.7]], ['v', [css([230, 200, 120]), css([170, 130, 70])]]); for (let i = 0; i < 6; i++) { const y = 0.02 + i * (h - 0.02) / 5; K.line([[-0.5, y, -0.5 + (i % 2) * 0.1], [0.5, y + 0.02, -0.4 + (i % 2) * 0.1]], css([200, 204, 214]), 0.05); } K.ell(0, 0.0, 0, 0.7, 0.9, 'rgba(0,0,0,.18)'); },
    (K, u) => { K.shape([[-0.5, 0.1, -1.3], [0.5, 0.1, -1.3], [0.4, 0.9, 0.4], [-0.4, 0.9, 0.4]], ['v', [css([70, 74, 86]), css([30, 32, 40])]], { st: css([20, 20, 26]), sw: 0.02 }); K.disk(0, 0.55, 0.55, 0.36, 0.36, css([14, 14, 18]), { st: css([90, 94, 108]), sw: 0.05 }); if (u < 0.1) K.glow([0, 0.55, 0.6], 0.8, [255, 200, 90], 0.7 * (1 - u * 10)); for (const sx of [-1, 1]) K.disk(sx * 0.5, 0.25, -0.5, 0.06, 0.25, css([60, 40, 30])); },
    (K, u) => { for (const sx of [-1, 1]) { K.line([[sx * 0.5, 0.06, -1.2], [sx * 0.5, 0.06, 2.0]], css([170, 180, 200]), 0.08); for (let i = 0; i < 6; i++) { const z = -0.8 + i * 0.5; K.line([[sx * 0.5, 0.0, z], [sx * 0.5, 0.35, z]], css([60, 200, 255], 1, 0.6 + 0.4 * Math.sin(K.t * 8 - i)), 0.05); } } for (let i = 0; i < 5; i++) K.line([[-0.5, 0.07, -0.5 + i * 0.5], [0.5, 0.07, -0.5 + i * 0.5]], css([60, 200, 255], 1, 0.35 + 0.4 * Math.sin(K.t * 6 - i)), 0.03); },
    (K, u) => { K.shape([[-0.35, 0.1, -1.6], [0.35, 0.1, -1.6], [0.3, 1.0, -0.7], [-0.3, 1.0, -0.7]], ['h', [css([220, 224, 232]), css([240, 244, 250]), css([170, 176, 190])]], { st: css([60, 64, 76]), sw: 0.02 }); K.shape([[-0.3, 1.0, -0.7], [0.3, 1.0, -0.7], [0, 1.5, -0.55]], css([226, 60, 50])); for (const sx of [-1, 1]) K.shape([[sx * 0.35, 0.1, -1.6], [sx * 0.7, 0.05, -1.7], [sx * 0.32, 0.6, -1.4]], css([226, 60, 50])); const f = 0.4 + 0.6 * (1 - u); K.shape([[-0.2, 0.1, -1.6], [0.2, 0.1, -1.6], [0, -0.3 * f, -1.8]], css([255, 160, 40], 1, 0.9)); K.glow([0, 0.1, -1.7], 0.6 * f, [255, 190, 80], 0.6); },
    (K, u) => { const r = 0.9 + 0.05 * Math.sin(K.t * 8); K.glow([0, 0.95, 1.4], 1.4, [150, 90, 255], 0.5); K.disk(0, 0.95, 1.4, 0.7 * r, 0.95 * r, ['r', [css([240, 220, 255]), css([140, 80, 255]), css([30, 10, 80])]], { st: css([210, 170, 255]), sw: 0.06 }); for (let i = 0; i < 5; i++) { const a = K.t * 3 + i * 1.256; K.line([[Math.cos(a) * 0.1, 0.95 + Math.sin(a) * 0.1, 1.39], [Math.cos(a + 1.2) * 0.6, 0.95 + Math.sin(a + 1.2) * 0.8, 1.39]], css([255, 255, 255], 1, 0.6), 0.03, true); } },
  ];
  function previewRide(cv2, tier) {
    const g = cv2.getContext('2d'), W2 = cv2.width, H2 = cv2.height; g.clearRect(0, 0, W2, H2);
    const s = W2 / 2.5, K = sledKit(g, previewProj(g, W2 / 2, H2 * 0.8, s), s, 1.2); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(W2 / 2, H2 * 0.8, s * 0.6, s * 0.12, 0, 0, 7); g.fill(); SLEDS[RIDE_STYLE[tier]].draw(K, RIDE_COL[tier]);
  }
  function previewLaunch(cv2, tier) {
    const g = cv2.getContext('2d'), W2 = cv2.width, H2 = cv2.height; g.clearRect(0, 0, W2, H2);
    const s = W2 / 4.2, K = sledKit(g, previewProj(g, W2 / 2, H2 * 0.86, s), s, 1.2); LDEV[tier](K, 0.6);
  }
  function drawLaunchDevice() {
    const st = S.start; if (S.kind !== 'level' || !st || st.tool == null || S.dist > 5) return;
    const u = st.aim ? st.p : Math.max(0, 1 - st.t * 3.5), z0 = 0;
    const Pj = (x, y, zz) => { const d = Math.max(0.9, dOf(z0 + zz)); return [PX(x, d, ox(z0 + zz)), PY(y, d, oe(z0 + zz))]; };
    ctx.save(); ctx.globalAlpha = clamp(1 - S.dist / 5, 0, 1); LDEV[st.tool](sledKit(ctx, Pj, K / CFG.playerD, S.t), u); ctx.restore();
  }

  function drawAura() {
    const pw = S.pw; if (!(pw.magnet > 0 || pw.x2 > 0 || pw.boots > 0 || pw.dash > 0 || S.boostT > 0)) return;
    const d0 = CFG.playerD, s = K / d0, gx = PX(S.px, d0, 0), gy = PY(S.py + 0.65, d0, 0), pulse = 0.85 + 0.15 * Math.sin(S.t * 9);
    const col = pw.dash > 0 ? [60, 190, 255] : S.boostT > 0 ? [90, 230, 255] : pw.magnet > 0 ? [236, 72, 90] : pw.x2 > 0 ? [255, 196, 40] : [70, 200, 110];
    const g = ctx.createRadialGradient(gx, gy, s * 0.2, gx, gy, s * 1.5 * pulse); g.addColorStop(0, css(col, 1, 0.0)); g.addColorStop(0.7, css(col, 1, 0.22)); g.addColorStop(1, css(col, 1, 0)); ctx.fillStyle = g; ctx.fillRect(gx - s * 1.6, gy - s * 1.6, s * 3.2, s * 3.2);
    if (pw.dash > 0 || S.boostT > 0) { ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1.5, s * 0.03); for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283 + 0.3, r0 = s * (1.1 + 0.4 * ((S.t * 3 + k * 0.37) % 1)), r1 = r0 + s * 0.45; ctx.beginPath(); ctx.moveTo(gx + Math.cos(a) * r0, gy + Math.sin(a) * r0 * 0.8); ctx.lineTo(gx + Math.cos(a) * r1, gy + Math.sin(a) * r1 * 0.8); ctx.stroke(); } }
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
      drawWingPair(S.wingIt || eqItem('wings'), g[0], g[1], s, S.t);
      for (const sd of [-1, 1]) cap(P2(x + sd * 0.07, y + 0.5, 0.1), P2(x + sd * 0.08, y + 0.12 + 0.05 * fl * sd, 0.7), 0.12, pants);
      for (const sd of [-1, 1]) ball(P2(x + sd * 0.08, y + 0.1 + 0.05 * fl * sd, 0.75), 0.075, boot);
      torso(y + 0.5, sh0, 0.12); head(sh0 + 0.17, 0.2);
      for (const sd of [-1, 1]) { cap(P2(x + sd * 0.2, sh0 - 0.03, -0.1), P2(x + sd * 0.34, sh0 - 0.15 + 0.06 * fl, -0.1), 0.09, jacket); ball(P2(x + sd * 0.35, sh0 - 0.16 + 0.06 * fl, -0.1), 0.055, hat); }
    } else if (vt === 'sled' || vt === 'car') {
      const car = vt === 'car', it = eqItem('sled'), st2 = car ? (S.veh.ride ? RIDE_STYLE[S.veh.tier] : 'buggy') : (it.style || 'classic'), sc = car && S.veh.ride ? RIDE_COL[S.veh.tier] : it.c[0], tilt = 0;
      const sd0 = SLEDS[st2] || SLEDS.classic; let lift = sd0.lift; const stand = !!sd0.stand;
      sd0.draw(sledKit(ctx, (dx, yy, zz) => P2(x + dx, y + yy, zz), s, S.t), sc);
      const base = y + lift, sl = !car && sliding;
      if (stand) {                                                             // standing on a board: knees bent, arms out
        const sw3 = Math.sin(S.t * 3) * 0.03;
        for (const sd of [-1, 1]) { const k0 = P2(x + sd * 0.17, base + 0.24, 0.1), f0 = P2(x + sd * 0.15, base + 0.02, sd * 0.32 + 0.1); cap(P2(x + sd * 0.07, base + 0.42, 0), k0, 0.12, pants); cap(k0, f0, 0.1, pants); ball(f0, 0.07, boot); }
        torso(base + 0.4, base + 0.84, 0.16); head(base + 1.0, 0.24);
        for (const sd of [-1, 1]) { cap(P2(x + sd * 0.2, base + 0.78, -0.12), P2(x + sd * 0.5, base + 0.6 + sw3 * sd, -0.06), 0.085, jacket); ball(P2(x + sd * 0.53, base + 0.58 + sw3 * sd, -0.05), 0.05, hat); }
      } else if (sl) { torso(base + 0.04, base + 0.36, -0.15); head(base + 0.52, -0.15); }
      else {
        if (!car) for (const sd of [-1, 1]) { cap(P2(x + sd * 0.09, base + 0.12, 0), P2(x + sd * 0.12, base + 0.1, 0.55), 0.11, pants); ball(P2(x + sd * 0.12, base + 0.09, 0.6), 0.07, boot); }
        torso(base + 0.1, base + 0.58, 0.1); head(base + 0.76, 0.12);
        for (const sd of [-1, 1]) { cap(P2(x + sd * 0.19, base + 0.5, -0.08), P2(x + sd * 0.16, base + 0.28, 0.38), 0.085, jacket); ball(P2(x + sd * 0.15, base + 0.26, 0.42), 0.05, hat); }
      }
      if (car) { const ex = P2(x + 0.16, y + 0.28, -0.9), pf = (S.t * 5) % 1; ctx.fillStyle = `rgba(210,210,210,${(0.4 * (1 - pf)).toFixed(2)})`; ctx.beginPath(); ctx.arc(ex[0], ex[1] + pf * 6, (0.05 + pf * 0.1) * s, 0, 7); ctx.fill(); }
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
    const rk = RM.ridge;
    if (rk === 'skyline' || rk === 'hills') {
      const shift = Xp * par + seed * 91; ctx.fillStyle = css(base, 0.92);
      if (rk === 'skyline') {
        const bs = step * 0.9, m0 = Math.floor((-bs + shift) / bs), m1 = Math.ceil((W + bs + shift) / bs);
        for (let m = m0; m <= m1; m++) {
          const x0 = m * bs - shift, w2 = bs * (0.62 + 0.3 * hf(m * 3.1 + seed)), h2 = hMax * (0.35 + 0.9 * hf(m * 1.73 + seed)) * 0.9, hz = horizon + 1;
          if (RM.ruin) poly([x0, hz, x0, hz - h2, x0 + w2 * 0.3, hz - h2 * 0.82, x0 + w2 * 0.52, hz - h2 * 0.97, x0 + w2 * 0.78, hz - h2 * 0.66, x0 + w2, hz - h2 * 0.78, x0 + w2, hz], css(base, 0.9));
          else { ctx.fillStyle = css(base, 0.92); ctx.fillRect(x0, hz - h2, w2, h2); ctx.fillStyle = css(base, 1.12); ctx.fillRect(x0, hz - h2, w2, 3); ctx.fillStyle = css([255, 232, 150], 1, 0.35); for (let r = 8; r < h2 - 4; r += 11) for (let q = 5; q < w2 - 5; q += 9) if (hf(m * 5.1 + r + q * 0.7) > 0.55) ctx.fillRect(x0 + q, hz - h2 + r, 3.5, 4.5); }
        }
      } else {
        const hz = horizon + 1, ph1 = seed * 3.7, forest = RM.id === 'forest' || RM.id === 'swamp';
        ctx.beginPath(); ctx.moveTo(-10, hz); for (let x = -10; x <= W + 10; x += 8) { const u = x + shift; ctx.lineTo(x, hz - hMax * (0.42 + 0.3 * Math.sin(u * 0.012 + ph1) + 0.2 * Math.sin(u * 0.031 + ph1 * 2))); } ctx.lineTo(W + 10, hz); ctx.closePath(); ctx.fill();
        if (forest) { ctx.fillStyle = css(base, 0.8); for (let x = -20; x <= W + 20; x += 15) { const u = x + shift, r = 6 + 5 * hf(Math.floor(u / 15) * 1.3 + seed), by = hz - hMax * (0.42 + 0.3 * Math.sin(u * 0.012 + ph1) + 0.2 * Math.sin(u * 0.031 + ph1 * 2)); ctx.beginPath(); ctx.arc(x, by + 2, r, Math.PI, 0); ctx.fill(); } }
      }
      return;
    }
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
    const N = Math.round({ snow: 55, embers: 55, datarain: 55, rain: 95, storm: 150, sand: 70, ash: 60, leaves: 30, petals: 32, fireflies: 30 }[wt] * I);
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
      } else if (wt === 'ash') {
        const x = (((a * W + Math.sin(t * 0.7 + i) * 26 + t * 12) % W) + W) % W, y = (b * H + t * (28 + 40 * c) * sp) % H, r = 1 + c * 2.2;
        ctx.fillStyle = `rgba(${(120 + c * 60) | 0},${(112 + c * 50) | 0},${(104 + c * 44) | 0},${(0.35 + 0.4 * c).toFixed(2)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      } else if (wt === 'leaves' || wt === 'petals') {
        const x = (((a * W + Math.sin(t * 0.9 + i * 1.3) * 34 + t * 18) % W) + W) % W, y = (b * H + t * (40 + 50 * c) * sp) % H, rot = t * 1.5 + i, lf = wt === 'leaves';
        const col = lf ? [[226, 128, 40], [236, 190, 56], [120, 170, 60]][i % 3] : [[255, 170, 220], [255, 214, 240], [214, 170, 255]][i % 3];
        ctx.fillStyle = css(col, 1, 0.85); ctx.beginPath(); ctx.ellipse(x, y, lf ? 5 : 4, lf ? 2.6 : 2.2, rot, 0, 7); ctx.fill();
      } else if (wt === 'fireflies') {
        const rid = RM.id, col = rid === 'cave' ? [90, 235, 205] : rid === 'swamp' ? [225, 240, 90] : [255, 200, 250];
        const x = ((a * W + Math.sin(t * 0.5 + i * 2.1) * 34) % W + W) % W, y = H * 0.3 + b * H * 0.5 + Math.cos(t * 0.45 + i) * 22, p = 0.4 + 0.6 * Math.max(0, Math.sin(t * 1.7 + i * 1.9));
        ctx.fillStyle = css(col, 1, 0.16 * p); ctx.beginPath(); ctx.arc(x, y, 7 + c * 3, 0, 7); ctx.fill(); ctx.fillStyle = css(col, 1.1, 0.9 * p); ctx.beginPath(); ctx.arc(x, y, 1.8 + c, 0, 7); ctx.fill();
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
    if (S.mode === 'play' && !S.paused && dt > 0 && S.py < 0.06 && S.vel > 4 && !(window.R3D && R3D.ok && !S.no3d)) {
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
    const sv = clamp((S.vel - 12) / (9 + 8 * ((S.mul || 1) - 1)), 0, 1);                                      // speed lines
    if (sv > 0 && S.mode === 'play') {
      const ox0 = cx, oy0 = horizon + H * 0.12, R = Math.hypot(W, H);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 16; i++) {
        const ang = Math.PI * (i + 0.5) / 16, ph = (S.t * 1.7 + hf(i * 3.3)) % 1, r0 = R * (0.3 + 0.45 * ph), r1 = r0 + R * 0.1 * sv;
        ctx.strokeStyle = `rgba(255,255,255,${(0.2 * sv * (1 - ph)).toFixed(2)})`; ctx.beginPath(); ctx.moveTo(ox0 + Math.cos(ang) * r0, oy0 + Math.sin(ang) * r0 * 0.9); ctx.lineTo(ox0 + Math.cos(ang) * r1, oy0 + Math.sin(ang) * r1 * 0.9); ctx.stroke();
      }
    }
  }

  function drawSpaceSky(RM, C) {
    drawStars(RM, 1); drawStars(RM, 1.0);
    for (let i = 0; i < 40; i++) { const x = hf(i * 7.7 + 3) * W, y = hf(i * 4.1 + 9) * horizon * 0.95, a = 0.25 + 0.5 * Math.abs(Math.sin(S.t * (0.6 + hf(i)) + i)); ctx.fillStyle = `rgba(210,225,255,${a.toFixed(2)})`; ctx.fillRect(x, y, 1.6, 1.6); }
    const R0 = Math.min(W, H) * 0.085;
    if (RM.moon) {                                                                    // the Earth, hanging above the horizon
      const x = W * 0.72 - (Xp * 0.8 % 30), y = horizon * 0.4;
      let g = ctx.createRadialGradient(x, y, R0 * 0.8, x, y, R0 * 2); g.addColorStop(0, 'rgba(120,180,255,.35)'); g.addColorStop(1, 'rgba(120,180,255,0)'); ctx.fillStyle = g; ctx.fillRect(x - R0 * 2, y - R0 * 2, R0 * 4, R0 * 4);
      facetDisc(x, y, R0, [58, 118, 214], 14);
      for (const [dx, dy, r, a] of [[-0.3, -0.2, 0.34, 0], [0.25, 0.25, 0.28, 1], [0.1, -0.5, 0.18, 2]]) { ctx.fillStyle = css([70, 168, 98], 1 - a * 0.05); ctx.beginPath(); ctx.ellipse(x + dx * R0, y + dy * R0, r * R0, r * R0 * 0.75, a, 0, 7); ctx.fill(); }
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(2, R0 * 0.08); for (const k of [-0.1, 0.45]) { ctx.beginPath(); ctx.arc(x, y + k * R0, R0 * 0.7, 3.7, 5.3); ctx.stroke(); }
      ctx.fillStyle = 'rgba(2,4,12,.42)'; ctx.beginPath(); ctx.arc(x, y, R0, 0.5, 3.64); ctx.arc(x - R0 * 0.35, y + R0 * 0.1, R0 * 1.02, 3.64, 0.5, true); ctx.fill();
    } else {                                                                          // nebula clouds, a ringed planet and a shooting star
      for (const [fx, fy, rr, col] of [[0.25, 0.45, 0.5, [160, 80, 255]], [0.75, 0.3, 0.45, [60, 200, 255]], [0.5, 0.7, 0.4, [255, 90, 200]]]) { const x = W * fx - (Xp * 0.6 % 40), y = horizon * fy, g = ctx.createRadialGradient(x, y, 4, x, y, W * rr); g.addColorStop(0, css(col, 1, 0.38)); g.addColorStop(1, css(col, 1, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, horizon + 6); }
      const x = W * 0.74 - (Xp * 1.2 % 40), y = horizon * 0.42;
      ctx.fillStyle = 'rgba(255,200,130,.5)'; ctx.beginPath(); ctx.ellipse(x, y, R0 * 1.9, R0 * 0.38, -0.35, Math.PI, 7); ctx.fill(); facetDisc(x, y, R0, [120, 86, 230], 12);
      ctx.fillStyle = 'rgba(255,200,130,.75)'; ctx.beginPath(); ctx.ellipse(x, y, R0 * 1.9, R0 * 0.38, -0.35, 0, Math.PI); ctx.fill();
      const f = (S.t * 0.2) % 1; if (f < 0.25) { const q = f / 0.25, sx = W * (0.9 - q * 0.7), sy = horizon * (0.08 + q * 0.4); ctx.strokeStyle = `rgba(255,255,255,${(1 - q).toFixed(2)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 50, sy - 20); ctx.stroke(); }
    }
  }
  function drawCaveRoof(C) {
    const hz = horizon, sc = hz / 234, cx0 = cx - Xp * 2.5;
    // the far end of the tunnel glows
    let g = ctx.createRadialGradient(cx0, hz * 0.8, 4, cx0, hz * 0.8, W * 0.55); g.addColorStop(0, css(C.line, 1, 0.5)); g.addColorStop(0.35, css(C.line, 0.8, 0.16)); g.addColorStop(1, css(C.line, 0.8, 0)); ctx.fillStyle = g; ctx.fillRect(-20, 0, W + 40, hz + 4);
    // rock mass around a jagged tunnel mouth
    const n = 26, rx = W * 0.46, ry = hz * 0.7, pts = [];
    for (let k = 0; k < n; k++) { const a = k / n * 6.2832, j = 0.82 + 0.3 * hf(k * 3.7 + 1); pts.push([cx0 + Math.cos(a) * rx * j, hz * 0.8 + Math.sin(a) * ry * j * 0.95]); }
    ctx.beginPath(); ctx.rect(-20, -20, W + 40, hz + 24); ctx.moveTo(pts[0][0], pts[0][1]); for (let k = n - 1; k >= 0; k--) ctx.lineTo(pts[k][0], pts[k][1]); ctx.closePath();
    const mine = (S.tr > 0.5 ? REALMS[S.to] : REALMS[S.from]).mine, rg = ctx.createLinearGradient(0, 0, 0, hz); rg.addColorStop(0, mine ? 'rgb(12,7,4)' : 'rgb(5,8,14)'); rg.addColorStop(1, mine ? 'rgb(52,34,20)' : 'rgb(22,36,48)'); ctx.fillStyle = rg; ctx.fill('evenodd');
    ctx.fillStyle = css(C.line, 1, 0.1); ctx.beginPath(); for (let k = 0; k < n; k++) { const q = pts[k]; k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } ctx.closePath(); ctx.lineWidth = 2; ctx.strokeStyle = css(C.line, 1, 0.35); ctx.stroke();
    // three rows of stalactites; the nearer, the bigger, the darker and the faster they slide past
    const layers = mine ? [{ stp: 24, len: 20, sh: 1.2, col: [66, 44, 28] }, { stp: 40, len: 42, sh: 3, col: [40, 26, 16] }, { stp: 66, len: 78, sh: 6.5, col: [20, 12, 8] }] : [{ stp: 24, len: 20, sh: 1.2, col: [28, 46, 60] }, { stp: 40, len: 42, sh: 3, col: [16, 28, 40] }, { stp: 66, len: 78, sh: 6.5, col: [7, 12, 20] }];
    layers.forEach((L, li) => {
      const sh0 = Xp * L.sh + 900 * (li + 1), stp = L.stp * (0.8 + 0.2 * sc);
      for (let m = Math.floor((sh0 - stp) / stp); m * stp - sh0 < W + stp; m++) {
        const lx = m * stp - sh0, len = (L.len * (0.45 + 1.1 * hf(m * 2.31 + li * 7.7))) * sc, w2 = stp * (0.3 + 0.28 * hf(m * 1.1 + li));
        poly([lx - w2, -4, lx, len, lx, -4], css(L.col, 1.25)); poly([lx, -4, lx, len, lx + w2, -4], css(L.col, 0.85));
        if (li === 2 && hf(m * 5.1) < 0.35) { ctx.fillStyle = css(C.line, 1.2, 0.5 + 0.3 * Math.sin(S.t * 3 + m)); ctx.beginPath(); ctx.arc(lx, len + 3, 1.6 * sc + 0.6, 0, 7); ctx.fill(); }      // a drip of glowing water
      }
    });
    // stalagmite stumps on the far floor
    for (let m = -2; m < 14; m++) { const x = cx0 + (m - 6) * W * 0.09 + (hf(m * 4.1) - 0.5) * 30, h = (6 + 24 * hf(m * 6.3)) * sc, w2 = (4 + 6 * hf(m * 2.2)) * sc; poly([x - w2, hz + 1, x, hz - h, x + w2, hz + 1], 'rgb(12,24,34)'); }
  }
  /* ground colours at world distance z: the biome colours blend A -> B over the transition; C (graded for time of day) is kept as the base */
  function groundPal(z, C) {
    const bd = bordInfo(z), o = {}, A0 = REALMS[S.from].rgb, B0 = REALMS[S.to].rgb; let A, B, t = 0;
    if (bd) { A = REALMS[bd.a].rgb; B = REALMS[bd.b].rgb; t = ss(bd.t); } else A = B = REALMS[realmAt(z)].rgb;
    for (const k of ['g1', 'g2', 's1', 's2', 'l1', 'l2']) o[k] = [0, 1, 2].map(i => C[k][i] + lerp(A[k][i], B[k][i], t) - lerp(A0[k][i], B0[k][i], S.tr));
    return o;
  }
  const borderPal = (bd, C) => groundPal(bd.e, C);
  function drawBGate(b) {
    const z = b.e, d = dOf(z); if (d < 1.4 || d > CFG.playerD + CFG.viewFar) return;
    const st = BSTYLE[b.style], A = REALMS[b.a].rgb, B = REALMS[b.b].rgb, gl = st.glow; ctx.globalAlpha = fogA(d);
    for (const sd of [-1, 1]) { const xa = sd < 0 ? -2.45 : 1.95, xb = sd < 0 ? -1.95 : 2.45; box(xa, xb, 0, 3.6, z, z + 0.6, st.ground, 0.05); box(xa - 0.08, xb + 0.08, 3.4, 3.7, z, z + 0.6, A.deco2 && (sd < 0 ? A.deco2 : B.deco2), 0.05); const s2 = K / d, gx = PX(sd * 2.2, d, ox(z)), gy = PY(3.7, d, oe(z)); const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, s2 * 0.9); g.addColorStop(0, css(gl, 1, 0.7)); g.addColorStop(1, css(gl, 1, 0)); ctx.fillStyle = g; ctx.fillRect(gx - s2, gy - s2, s2 * 2, s2 * 2); }
    box(-2.45, 0, 3.4, 3.7, z, z + 0.6, A.deco2, 0.05); box(0, 2.45, 3.4, 3.7, z, z + 0.6, B.deco2, 0.05);
    ctx.globalAlpha = 1;
  }
  let r3dInit = false, camRoll = 0;
  const R3Don = () => !!(window.R3D && R3D.ok && !S.no3d);
  function render() {
    P = S.dist; camH = camH0 + (S.camUp || 0); ensureTrack(P + 300);
    Xp = sm(TR.X, P); thp = sm(TR.th, P); Ep = sm(TR.E, P);
    const tr = S.tr, A = REALMS[S.from].rgb, B = REALMS[S.to].rgb, C = {};
    for (const k of KEYS) C[k] = [lerp(A[k][0], B[k][0], tr), lerp(A[k][1], B[k][1], tr), lerp(A[k][2], B[k][2], tr)];
    const RM = tr > 0.5 ? REALMS[S.to] : REALMS[S.from], [nn, ww] = RM.space ? [0, 0] : todNow();
    S.fogLen = (S.fogBase || 14) * (1 - 0.45 * (S.weather === 'fog' ? S.wxI : 0));
    gradeAll(C, nn, ww, ({ rain: 0.4, storm: 0.65, fog: 0.15 }[S.weather] || 0) * S.wxI);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.save();
    if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 2 * S.shake * 9, (Math.random() - 0.5) * 2 * S.shake * 9);
    { const want = (S.mode === 'play' && R3Don()) ? clamp(-sm(TR.kappa, P) * 8, -0.03, 0.03) : 0; camRoll += (want - camRoll) * 0.05; if (Math.abs(camRoll) > 0.0005) { ctx.translate(W / 2, H * 0.72); ctx.rotate(camRoll); ctx.scale(1.05, 1.05); ctx.translate(-W / 2, -H * 0.72); } }

    const sg = ctx.createLinearGradient(0, 0, 0, horizon); sg.addColorStop(0, css(C.skyTop)); sg.addColorStop(1, css(C.skyBot));
    ctx.fillStyle = sg; ctx.fillRect(-20, -20, W + 40, horizon + 20);
    if (RM.space) drawSpaceSky(RM, C);
    else if (!RM.cave) { drawStars(RM, nn); drawAurora(RM, nn); drawCelestial(RM, C, nn, ww); drawClouds(RM, C, nn, ww); } else drawAurora(RM, 0);
    if (RM.waterL) { ctx.fillStyle = css(C.l1, 1.05); ctx.fillRect(-20, horizon - 5, W + 40, 8); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(-20, horizon - 5, W + 40, 1.5); }
    const far = mix(C.deco2, C.skyBot, 0.6), near = mix(C.deco, C.skyBot, 0.3), snow = RM.id === 'frost';
    if (!RM.cave && RM.ridge !== 'none') { ridge(34, H * 0.1, 6, far, 3.3, RM, C, snow); ridge(44, H * 0.075, 13, near, 8.1, RM, C, snow); }
    if (!RM.space) drawSky(RM.sky, C);
    if (RM.cave) drawCaveRoof(C);
    ctx.fillStyle = css(C.s2); ctx.fillRect(-20, horizon, W + 40, H - horizon + 20);

    let use3d = false;
    if (window.R3D && !S.no3d && !/[?&]2d\b/.test(location.search)) {
      if (!r3dInit) { r3dInit = true; R3D.init({ S, CFG, OB, SPECIAL, REALMS, BSTYLE, TR, sm, realmAt, bordInfo, borderPal, groundPal, BZ, borderKind, gateOn, gateLock, eqItem, POW, TOKN, RIDE_COL, RIDE_STYLE, SLEDS, gearTier }); }
      if (R3D.ok) { try { use3d = R3D.draw({ C, RM, nn, ww, P, camH, K, horizon, W, H, dpr }); if (use3d) ctx.drawImage(R3D.canvas, 0, 0, W, H); } catch (e) { S.no3d = true; use3d = false; window.__r3dErr = String(e && e.stack || e); console.warn('3D renderer off:', e); } }
    }
    if (!use3d) {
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
      const s = strips[i], bd = bordInfo(s.zw + 1.5), Cb = groundPal(s.zw + 1.5, C), road = s.idx ? Cb.g1 : Cb.g2, side = s.idx ? Cb.s1 : Cb.s2;
      const q = (xa, xb, fill) => poly([PX(xa, s.d1, s.o1), PY(0, s.d1, s.e1), PX(xb, s.d1, s.o1), PY(0, s.d1, s.e1), PX(xb, s.d2, s.o2), PY(0, s.d2, s.e2), PX(xa, s.d2, s.o2), PY(0, s.d2, s.e2)], fill);
      const sideL = s.idx ? Cb.l1 : Cb.l2, RD = RM.road, E = RM.edge, gi = Math.floor(s.zw / SL), hs = k => hf(gi * 1.37 + k * 17.3 + 0.5);
      const qz = (xa, xb, t0, t1, fill) => {
        const da = s.d1 + (s.d2 - s.d1) * t0, db = s.d1 + (s.d2 - s.d1) * t1, oa = s.o1 + (s.o2 - s.o1) * t0, ob = s.o1 + (s.o2 - s.o1) * t1, ea = s.e1 + (s.e2 - s.e1) * t0, eb = s.e1 + (s.e2 - s.e1) * t1;
        poly([PX(xa, da, oa), PY(0, da, ea), PX(xb, da, oa), PY(0, da, ea), PX(xb, db, ob), PY(0, db, eb), PX(xa, db, ob), PY(0, db, eb)], fill);
      };
      const blob = (x, t, rx, rz, fill) => {
        const dd = s.d1 + (s.d2 - s.d1) * t, oo = s.o1 + (s.o2 - s.o1) * t, ee = s.e1 + (s.e2 - s.e1) * t, k = K / dd;
        ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(PX(x, dd, oo), PY(0, dd, ee), Math.max(0.6, rx * k), Math.max(0.5, rz * K * camH / (dd * dd)), 0, 0, 7); ctx.fill();
      };
      q(-60, -1.5, css(sideL)); q(1.5, 60, css(side)); q(-1.5, 1.5, css(road));
      q(-1.5, -1.25, 'rgba(0,0,0,.07)'); q(1.25, 1.5, 'rgba(0,0,0,.07)');
      /* edges of the road */
      if (E === 'snow') { for (const sg of [-1, 1]) { q(sg < 0 ? -2.05 : 1.5, sg < 0 ? -1.5 : 2.05, 'rgba(255,255,255,.95)'); q(sg < 0 ? -1.78 : 1.56, sg < 0 ? -1.56 : 1.78, 'rgba(206,226,244,.9)'); } }
      else if (E === 'rock') { for (const sg of [-1, 1]) { q(sg < 0 ? -2.0 : 1.5, sg < 0 ? -1.5 : 2.0, css(C.s1, 0.65)); q(sg < 0 ? -1.56 : 1.5, sg < 0 ? -1.5 : 1.56, css(C.line, 1, 0.5 + 0.2 * Math.sin(S.t * 2 + gi))); } }
      else if (E === 'moss') { for (const sg of [-1, 1]) { q(sg < 0 ? -1.95 : 1.5, sg < 0 ? -1.5 : 1.95, 'rgba(72,104,50,.9)'); q(sg < 0 ? -1.62 : 1.5, sg < 0 ? -1.5 : 1.62, 'rgba(120,156,76,.7)'); } }
      else if (E === 'curbstone') { for (const sg of [-1, 1]) { q(sg < 0 ? -1.85 : 1.5, sg < 0 ? -1.5 : 1.85, s.idx ? 'rgb(204,206,214)' : 'rgb(190,192,200)'); q(sg < 0 ? -1.55 : 1.5, sg < 0 ? -1.5 : 1.55, 'rgb(140,142,152)'); if (s.idx) q(sg < 0 ? -1.46 : 1.42, sg < 0 ? -1.42 : 1.46, 'rgba(244,208,60,.85)'); } }
      else if (E === 'dust') { for (const sg of [-1, 1]) { q(sg < 0 ? -1.9 : 1.5, sg < 0 ? -1.5 : 1.9, 'rgba(220,220,236,.35)'); if (hs(1) < 0.5) blob(sg * (1.6 + hs(2) * 0.2), hs(3), 0.16, 0.3, 'rgba(255,255,255,.35)'); } }
      else if (E === 'beam') { for (const sg of [-1, 1]) { q(sg < 0 ? -2.0 : 1.5, sg < 0 ? -1.5 : 2.0, css(C.line, 1, 0.12)); q(sg < 0 ? -1.54 : 1.5, sg < 0 ? -1.5 : 1.54, css(C.line, 1.3, 0.95)); } }
      else if (E === 'lava') { for (const sg of [-1, 1]) { q(sg < 0 ? -2.1 : 1.5, sg < 0 ? -1.5 : 2.1, 'rgba(18,14,22,.95)'); q(sg < 0 ? -1.62 : 1.5, sg < 0 ? -1.5 : 1.62, css(C.line, 1.15, 0.65 + 0.3 * Math.sin(S.t * 3 + gi * 0.6))); q(sg < 0 ? -2.6 : 2.1, sg < 0 ? -2.1 : 2.6, css(C.line, 0.9, 0.35)); } }
      else if (E === 'rubble') { for (const sg of [-1, 1]) { q(sg < 0 ? -1.9 : 1.5, sg < 0 ? -1.5 : 1.9, css(C.s2, 0.7)); if (hs(1) < 0.5) blob(sg * (1.55 + hs(2) * 0.3), hs(3), 0.18, 0.35, 'rgba(60,56,52,.8)'); } }
      else if (E === 'grass') { for (const sg of [-1, 1]) { q(sg < 0 ? -1.82 : 1.5, sg < 0 ? -1.5 : 1.82, 'rgba(92,158,64,.95)'); if (hs(4) < 0.6) blob(sg * (1.6 + hs(5) * 0.2), hs(6), 0.1, 0.25, 'rgba(60,120,44,.9)'); } }
      else if (E === 'foam') { q(-2.1, -1.5, css(C.g1, 0.82)); q(-2.3, -2.1, `rgba(255,255,255,${(0.55 + 0.3 * Math.sin(S.t * 2.4 + gi * 0.9)).toFixed(2)})`); q(-2.7, -2.3, 'rgba(255,255,255,.22)'); if (hs(7) < 0.35) qz(-5 - hs(8) * 6, -3.2 - hs(8) * 6, hs(9) * 0.6, hs(9) * 0.6 + 0.25, 'rgba(255,255,255,.3)'); q(1.5, 1.85, css(C.g2, 0.9)); }
      else if (E === 'bloom') { for (const sg of [-1, 1]) { q(sg < 0 ? -1.9 : 1.5, sg < 0 ? -1.5 : 1.9, css(C.line, 1, 0.28)); if (hs(1) < 0.5) blob(sg * 1.66, hs(2), 0.11, 0.3, css([255, 160, 225], 1, 0.9)); } }
      else {
        const cb = s.idx ? css(C.line, 1.15) : css(C.line, 0.55);                       // striped curbs
        q(-1.72, -1.5, cb); q(1.5, 1.72, cb);
        if (neon) { q(-2.1, -1.72, css(C.line, 1, 0.16)); q(1.72, 2.1, css(C.line, 1, 0.16)); q(-1.52, -1.48, css(C.line, 1.2, 0.9)); q(1.48, 1.52, css(C.line, 1.2, 0.9)); }
      }
      /* the surface itself */
      if (RD === 'ice') {
        if (s.idx) { qz(-1.15, -0.35, 0, 1, 'rgba(255,255,255,.3)'); qz(0.35, 1.1, 0, 1, 'rgba(255,255,255,.18)'); }
        if (hs(1) < 0.4) { const x = -1.2 + hs(2) * 2.2, t0 = hs(3) * 0.5; qz(x, x + 0.05, t0, t0 + 0.45, 'rgba(96,146,190,.45)'); qz(x + 0.03, x + 0.34, t0 + 0.4, t0 + 0.46, 'rgba(96,146,190,.35)'); }
        if (hs(4) < 0.5) blob(-1.7 + hs(5) * 3.4, hs(6), 0.06, 0.12, `rgba(255,255,255,${(0.5 + 0.5 * Math.sin(S.t * 3 + gi)).toFixed(2)})`);
      } else if (RD === 'rock') {
        qz(-0.78, -0.48, 0, 1, 'rgba(0,0,0,.13)'); qz(0.48, 0.78, 0, 1, 'rgba(0,0,0,.13)');
        for (let k = 0; k < 3; k++) if (hs(k) < 0.7) blob(-1.3 + hs(k + 10) * 2.6, hs(k + 20), 0.07 + hs(k + 30) * 0.06, 0.1, 'rgba(40,16,10,.5)');
        if (hs(40) < 0.5) { const x = (hs(41) < 0.5 ? -1 : 1) * (2.0 + hs(42) * 3), t0 = hs(43) * 0.5, p = 0.5 + 0.4 * Math.sin(S.t * 2.5 + gi); qz(x, x + 0.1, t0, t0 + 0.5, `rgba(255,140,40,${(0.55 * p).toFixed(2)})`); qz(x - 0.2, x - 0.1, t0 + 0.3, t0 + 0.8, `rgba(255,110,30,${(0.4 * p).toFixed(2)})`); }
      } else if (RD === 'grid') {
        qz(-1.5, 1.5, 0, 0.04, css(C.line, 1, 0.38)); q(-60, -2.2, 'rgba(0,0,0,0)');
        if (hs(1) < 0.3) qz(-1.5, 1.5, 0.3, 0.34, css(C.deco2, 1.2, 0.3));
      } else if (RD === 'stone') {
        qz(-1.5, 1.5, 0, 0.03, 'rgba(0,0,0,.4)'); if (s.idx) qz(-1.5, 1.5, 0, 1, 'rgba(255,255,255,.04)'); qz(-0.02, 0.02, 0, 1, 'rgba(0,0,0,.14)');
        if (hs(1) < 0.3) blob(-1 + hs(2) * 2, hs(3), 0.3, 0.45, css(C.line, 1, 0.14));
        if (hs(4) < 0.7) blob((hs(5) < 0.5 ? -1 : 1) * (1.9 + hs(6) * 4), hs(7), 0.05, 0.08, css(C.line, 1.2, 0.5 + 0.4 * Math.sin(S.t * 3 + gi)));
      } else if (RD === 'mud') {
        if (hs(1) < 0.55) blob(-0.9 + hs(2) * 1.8, hs(3), 0.24 + hs(4) * 0.22, 0.3 + hs(5) * 0.3, 'rgba(36,40,28,.45)');
        if (hs(1) < 0.55) blob(-0.9 + hs(2) * 1.8, hs(3), 0.2 + hs(4) * 0.2, 0.25 + hs(5) * 0.26, css(C.skyBot, 1, 0.55));
        if (hs(6) < 0.22) { const t0 = hs(7) * 0.3; qz(-1.35, 1.35, t0, t0 + 0.65, 'rgba(112,82,50,.92)'); for (let k = 1; k < 4; k++) qz(-1.35, 1.35, t0 + k * 0.16, t0 + k * 0.16 + 0.012, 'rgba(40,26,14,.6)'); }
        if (hs(8) < 0.5) blob(-(2.2 + hs(9) * 5), hs(10), 0.25, 0.4, 'rgba(96,160,70,.8)');
      } else if (RD === 'asphalt') {
        if (gi % 14 === 0) for (let k = 0; k < 7; k++) qz(-1.42 + k * 0.43, -1.42 + k * 0.43 + 0.24, 0.1, 0.9, 'rgba(246,246,240,.92)');
        else { if (hs(1) < 0.07) blob(0.55 + hs(2) * 0.6, hs(3), 0.18, 0.28, 'rgba(24,24,28,.8)'); if (hs(4) < 0.2) blob(-1 + hs(5) * 2, hs(6), 0.2 + hs(7) * 0.2, 0.4, 'rgba(0,0,0,.12)'); }
        qz(-6, -1.9, 0, 0.03, 'rgba(0,0,0,.2)'); qz(1.9, 6, 0, 0.03, 'rgba(0,0,0,.2)'); if (s.idx) { qz(-6, -1.9, 0, 1, 'rgba(255,255,255,.05)'); qz(1.9, 6, 0, 1, 'rgba(255,255,255,.05)'); }
      } else if (RD === 'cracked') {
        for (let k = 0; k < 2; k++) if (hs(k) < 0.5) { const x = -1.3 + hs(k + 5) * 2.4, t0 = hs(k + 8) * 0.4; qz(x, x + 0.045, t0, t0 + 0.5, 'rgba(14,12,10,.6)'); qz(x + 0.02, x + 0.4, t0 + 0.45, t0 + 0.5, 'rgba(14,12,10,.5)'); }
        if (hs(12) < 0.25) qz(-1.5 + hs(13) * 1.2, -0.3 + hs(13) * 1.2, hs(14) * 0.5, hs(14) * 0.5 + 0.35, 'rgba(0,0,0,.18)');
        if (hs(15) < 0.4) blob((hs(16) < 0.5 ? -1 : 1) * (1.0 + hs(17) * 0.5), hs(18), 0.4 + hs(19) * 0.4, 0.5, 'rgba(206,172,110,.5)');
        if (hs(20) < 0.4) blob(-1.2 + hs(21) * 2.4, hs(22), 0.07, 0.1, 'rgba(60,56,52,.8)');
      } else if (RD === 'regolith') {
        qz(-1.5, 1.5, 0.1, 0.16, 'rgba(255,255,255,.05)'); qz(-0.7, -0.45, 0, 1, 'rgba(0,0,0,.1)'); qz(0.45, 0.7, 0, 1, 'rgba(0,0,0,.1)');
        if (hs(1) < 0.4) { const x = -1.1 + hs(2) * 2.2; blob(x, hs(3), 0.34, 0.5, 'rgba(60,60,72,.45)'); blob(x + 0.04, hs(3) - 0.04, 0.28, 0.4, 'rgba(190,190,204,.35)'); }
        if (hs(4) < 0.5) blob(-1.3 + hs(5) * 2.6, hs(6), 0.06, 0.1, 'rgba(70,70,84,.6)'); if (hs(7) < 0.3) blob((hs(8) < 0.5 ? -1 : 1) * (1.9 + hs(9) * 3), hs(10), 0.2, 0.3, 'rgba(60,60,72,.4)');
      } else if (RD === 'starlane') {
        qz(-1.5, 1.5, 0, 0.04, css(C.line, 1, 0.3)); qz(-0.02, 0.02, 0, 1, css(C.line, 1, 0.14));
        for (let k = 0; k < 3; k++) if (hs(k) < 0.6) blob(-1.35 + hs(k + 5) * 2.7, hs(k + 9), 0.035, 0.07, `rgba(255,255,255,${(0.5 + 0.5 * Math.sin(S.t * 3 + gi + k)).toFixed(2)})`);
        if (hs(12) < 0.3) qz(-1.5, 1.5, 0.4, 0.43, css(C.deco2, 1.2, 0.3));
      } else if (RD === 'obsidian') {
        qz(-0.78, -0.48, 0, 1, 'rgba(0,0,0,.2)'); qz(0.48, 0.78, 0, 1, 'rgba(0,0,0,.2)'); qz(-1.5, 1.5, 0.12, 0.2, 'rgba(255,255,255,.05)');
        for (let k = 0; k < 2; k++) if (hs(k) < 0.55) { const x = -1.3 + hs(k + 5) * 2.4, t0 = hs(k + 8) * 0.4, pl = 0.6 + 0.4 * Math.sin(S.t * 2 + gi + k); qz(x, x + 0.05, t0, t0 + 0.55, `rgba(255,120,40,${(0.75 * pl).toFixed(2)})`); qz(x + 0.03, x + 0.42, t0 + 0.5, t0 + 0.56, `rgba(255,150,50,${(0.6 * pl).toFixed(2)})`); }
        if (hs(20) < 0.25) blob((hs(21) < 0.5 ? -1 : 1) * (1.7 + hs(22) * 2), hs(23), 0.3, 0.5, 'rgba(255,100,30,.35)');
      } else if (RD === 'dirt') {
        qz(-0.7, -0.45, 0, 1, 'rgba(0,0,0,.14)'); qz(0.45, 0.7, 0, 1, 'rgba(0,0,0,.14)');
        if (hs(1) < 0.45) for (let k = 0; k < 3; k++) blob(-1.2 + hs(k + 2) * 2.4, hs(k + 6), 0.13, 0.22, [`rgba(214,122,44,.85)`, `rgba(228,176,56,.85)`, `rgba(176,84,36,.85)`][k]);
        if (hs(10) < 0.3) blob(-1.2 + hs(11) * 2.4, hs(12), 0.09, 0.12, 'rgba(90,86,80,.8)');
      } else if (RD === 'sand') {
        if (hs(1) < 0.7) { const x = -1.3 + hs(2) * 2.4, t0 = hs(3) * 0.6; qz(x, x + 0.55, t0, t0 + 0.04, hs(4) < 0.5 ? 'rgba(255,255,255,.28)' : 'rgba(150,110,50,.2)'); }
        if (hs(5) < 0.3) { blob(-0.3, hs(6), 0.06, 0.14, 'rgba(120,88,48,.3)'); blob(0.3, hs(6) + 0.15, 0.06, 0.14, 'rgba(120,88,48,.3)'); }
        if (hs(7) < 0.12) blob(-1.2 + hs(8) * 2.4, hs(9), 0.09, 0.07, 'rgba(255,170,176,.95)');
      } else if (RD === 'tiles') {
        for (const x of [-0.95, 0, 0.95]) { blob(x, 0.5, 0.4, 0.95, css(C.line, 1, 0.3 + 0.15 * Math.sin(S.t * 2 + gi + x))); blob(x, 0.5, 0.34, 0.8, s.idx ? 'rgba(255,255,255,.4)' : 'rgba(255,255,255,.24)'); }
        if (hs(1) < 0.3) blob(-1.4 + hs(2) * 2.8, hs(3), 0.07, 0.12, 'rgba(255,170,225,.9)');
      }
      if (s.idx && RM.road !== 'sand' && RM.road !== 'tiles') { const la = { ice: 0.35, rock: 0.3, grid: 0.8, stone: 0.3, mud: 0.14, asphalt: 0.9, cracked: 0.4, dirt: 0.12 }[RD]; q(-0.525, -0.475, css(C.line, 1, la == null ? 0.8 : la)); q(0.475, 0.525, css(C.line, 1, la == null ? 0.8 : la)); }
    }
    const hg = ctx.createLinearGradient(0, horizon - 8, 0, horizon + H * 0.16); hg.addColorStop(0, css(C.skyBot, 1, 1)); hg.addColorStop(1, css(C.skyBot, 1, 0));
    ctx.fillStyle = hg; ctx.fillRect(-20, horizon - 8, W + 40, H * 0.16 + 8);

    // everything standing on the road, far -> near
    const list = [], SPD = 3.4;
    for (let i = Math.floor((P - 2) / SPD); i * SPD < P + CFG.viewFar; i++) {
      const zw = i * SPD; if (dOf(zw) < 1.4) continue;
      const ri = realmAt(zw + (hf(i * 0.77) - 0.5) * 2 * BZ), RR = REALMS[ri];
      for (let sd = 0; sd < 2; sd++) {
        if (hf(i * 2 + sd + 0.5) > 0.8) continue;
        let tot = 0;
        const DL = (RR.waterL && !sd) ? RR.decorL : RR.decor; tot = 0; for (const e of DL) tot += e[1]; let r = hf(i * 7.3 + sd * 3.1) * tot, pk = DL[0]; for (const e of DL) { r -= e[1]; if (r <= 0) { pk = e; break; } }
        const z = zw + hf(i * 1.9 + sd * 5) * SPD * 0.8;
        list.push({ d: dOf(z), k: 'deco', z, x: (sd ? 1 : -1) * (pk[3] + hf(i * 3.7 + sd) * (pk[4] - pk[3])), kind: pk[0], size: pk[2] * (0.8 + hf(i * 5.1 + sd) * 0.6), ph: hf(i + sd * 9) * 6.28, ri, h: 3.8 });
      }
      if (hf(i * 4.4) < 0.5) { const sd = hf(i * 8.8) < 0.5 ? -1 : 1, z = zw + hf(i * 2.2) * SPD; list.push({ d: dOf(z), k: 'deco', z, x: sd * (2.2 + hf(i * 6.6) * 0.8), kind: RR.clutter, size: 0.3 + hf(i * 9.9) * 0.25, ph: 0, ri, h: 1 }); }
    }
    if (false) for (let i = 0; i < S.segs.length - 1; i++) { const e = S.segs[i].end; if (e > P - 2 && e < P + CFG.viewFar) list.push({ d: dOf(e), k: 'bgate', z: e, h: 3.8, b: { a: S.segs[i].r, b: S.segs[i + 1].r, e, style: borderKind(S.segs[i].r, S.segs[i + 1].r) } }); }
    for (const o of S.obs) list.push({ d: dOf(o.z), k: 'obs', z: o.z, o, h: Math.max(0.5, OB[o.type].y1) });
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
      else if (it.k === 'obs') { ctx.globalAlpha = Math.min(1, fogA(it.d) * 1.6); drawObstacle(it.o, C); ctx.globalAlpha = 1; }
      else if (it.k === 'bgate') drawBGate(it.b);
      else if (it.k === 'coin') drawCoin(it.c);
      else if (it.k === 'pick') drawPick(it.p);
      else if (it.k === 'tok') drawTok(it.t);
      else if (it.k === 'scloud') drawStormCloud(it.c);
      else if (it.k === 'fin') drawFinish(C);
      else if (it.k === 'launch') drawLauncher(S.start.type, S.start);
      else { drawLaunchDevice(); const bk = S.bank || 0, bx = PX(S.px, CFG.playerD, 0), by = PY(S.py, CFG.playerD, 0); ctx.save(); ctx.translate(bx, by); ctx.rotate(bk); ctx.translate(-bx, -by); drawPlayer(); ctx.restore(); drawAura(); }
      if (clipped) ctx.restore();
    }
    }
    const veil = clamp((14 - (S.fogLen || 14)) / 14 * 0.55, 0, 0.4);                  // thick-fog levels get a veil over everything
    if (veil > 0.01) { ctx.fillStyle = css(C.skyBot, 1, veil); ctx.fillRect(-20, -20, W + 40, H + 40); }
    drawWeather(RM, C); drawFx(RM); drawBolt();
    { const lg = ctx.createLinearGradient(0, 0, 0, H * 0.5); lg.addColorStop(0, 'rgba(255,248,235,.12)'); lg.addColorStop(1, 'rgba(255,248,235,0)'); ctx.fillStyle = lg; ctx.fillRect(-20, -20, W + 40, H * 0.5 + 20);        // soft sky light
      if (S.mode === 'play' && !RM.space) { const sp = clamp((S.vel / (S.mul || 1) - 11) / 10, 0, 1) * (S.boostT > 0 || S.pw.dash > 0 ? 1.5 : 1); if (sp > 0.02) {      // speed streaks
        ctx.lineCap = 'round'; for (let i = 0; i < 12; i++) { const a = hf(i * 3.3) * 6.283, ph = (S.t * (1.4 + hf(i) * 0.8) + hf(i * 7.7)) % 1, r0 = (0.25 + 0.75 * ph) * Math.hypot(W, H) * 0.55, r1 = r0 + (30 + 90 * ph) * sp, vx = cx, vy = horizon + (H - horizon) * 0.35;
          ctx.strokeStyle = `rgba(255,255,255,${(0.16 * sp * Math.sin(ph * Math.PI)).toFixed(3)})`; ctx.lineWidth = 1 + 2 * ph; ctx.beginPath(); ctx.moveTo(vx + Math.cos(a) * r0, vy + Math.sin(a) * r0 * 0.8); ctx.lineTo(vx + Math.cos(a) * r1, vy + Math.sin(a) * r1 * 0.8); ctx.stroke(); } } } }
    if (!vg || vgKey !== W + 'x' + H) { vgKey = W + 'x' + H; vg = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.hypot(W, H) * 0.62); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,14,30,.3)'); }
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
  window.__runner = { GEAR, gearVal, gearN, gearCost, gearTier, buyGear, rideCount, levelReady, fireLaunch, previewRide, previewLaunch, LDEV, RIDE_STYLE, previewWings, previewSled, sledKit, SLEDS, wingFrame, drawWingPair, startVeh, getItems: () => ITEMS, ITEMS, showProf, STARTS, beginStart, showStats, S, OB, CFG, TR, act, simulateGen, startRun, showMenu, levelInfo, update, render, save, LANES, bump, checkAch, showAch, REGULAR, HARD, THEMATIC, ensurePeriods, REALMS, TOD, setTheme, zap, UPG, buyUpg, showUpg, showLgear, showLevels, pickWeather, upLv };
})();
