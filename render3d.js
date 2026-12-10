/* Runner 3D — a small WebGL engine written for this game.
   World = the real track (X(z) sideways, E(z) height, z along). The camera sits behind the player and turns with the road.
   Everything is built per frame as flat-shaded low-poly triangles (position, normal, colour, glow), lit by a sun + hemispheric sky light,
   fogged into the sky colour, with soft blob shadows. The result is a transparent canvas the game composites between its 2D sky and 2D effects. */
(function () {
  'use strict';
  const R3D = window.R3D = { ok: false, err: '' };
  let gl, cvs, prog, U = {}, buf, H = null, FR = null; const AL = {};
  const STR = 11;                                                     // floats per vertex: pos3 nrm3 rgba4 glow1
  class Batch {
    constructor() { this.a = new Float32Array(STR * 30000); this.n = 0; }
    reset() { this.n = 0; }
    need(k) { if ((this.n + k) * STR > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } }
  }
  const OP = new Batch(), TR = new Batch();
  let B = OP;
  /* ---------- transform stack: 3x3 rotation/scale + translation, in camera space ---------- */
  let M = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]); const stack = [];
  const mpush = () => stack.push(M.slice()), mpop = () => { M = stack.pop(); };
  const mT = (x, y, z) => { M[9] += M[0] * x + M[1] * y + M[2] * z; M[10] += M[3] * x + M[4] * y + M[5] * z; M[11] += M[6] * x + M[7] * y + M[8] * z; };
  function mmul(L) { const r = M, o = [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = o[i * 3] * L[j] + o[i * 3 + 1] * L[3 + j] + o[i * 3 + 2] * L[6 + j]; }
  const mRY = a => { const c = Math.cos(a), s = Math.sin(a); mmul([c, 0, s, 0, 1, 0, -s, 0, c]); };
  const mRZ = a => { const c = Math.cos(a), s = Math.sin(a); mmul([c, -s, 0, s, c, 0, 0, 0, 1]); };
  const mRX = a => { const c = Math.cos(a), s = Math.sin(a); mmul([1, 0, 0, 0, c, -s, 0, s, c]); };
  const mS = (x, y, z) => mmul([x, 0, 0, 0, y, 0, 0, 0, z]);
  const mReset = () => { M = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]); stack.length = 0; };
  const tx = (x, y, z) => M[0] * x + M[1] * y + M[2] * z + M[9], ty = (x, y, z) => M[3] * x + M[4] * y + M[5] * z + M[10], tz = (x, y, z) => M[6] * x + M[7] * y + M[8] * z + M[11];

  /* ---------- emit triangles ---------- */
  // colour: [r,g,b] 0..255, optional alpha a and glow e (0 = lit, 1 = self-lit). ref = local point inside the solid: normals are turned away from it
  let cA = 1, cE = 0;
  function tri(p, q, r, c0, c1, c2, rf) {
    const ax = tx(p[0], p[1], p[2]), ay = ty(p[0], p[1], p[2]), az = tz(p[0], p[1], p[2]);
    const bx = tx(q[0], q[1], q[2]), by = ty(q[0], q[1], q[2]), bz = tz(q[0], q[1], q[2]);
    const cx = tx(r[0], r[1], r[2]), cy = ty(r[0], r[1], r[2]), cz = tz(r[0], r[1], r[2]);
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    if (rf && rf.d) { if (nx * rf.d[0] + ny * rf.d[1] + nz * rf.d[2] < 0) { nx = -nx; ny = -ny; nz = -nz; } }
    else if (rf) { const rx = tx(rf[0], rf[1], rf[2]), ry = ty(rf[0], rf[1], rf[2]), rz = tz(rf[0], rf[1], rf[2]); if (nx * (ax - rx) + ny * (ay - ry) + nz * (az - rz) < 0) { nx = -nx; ny = -ny; nz = -nz; } }
    const b = cA < 1 ? TR : B; b.need(3); const a = b.a; let o = b.n * STR; b.n += 3, c1 = c1 || c0, c2 = c2 || c0;
    a[o] = ax; a[o + 1] = ay; a[o + 2] = az; a[o + 3] = nx; a[o + 4] = ny; a[o + 5] = nz; a[o + 6] = c0[0] / 255; a[o + 7] = c0[1] / 255; a[o + 8] = c0[2] / 255; a[o + 9] = cA; a[o + 10] = cE; o += STR;
    a[o] = bx; a[o + 1] = by; a[o + 2] = bz; a[o + 3] = nx; a[o + 4] = ny; a[o + 5] = nz; a[o + 6] = c1[0] / 255; a[o + 7] = c1[1] / 255; a[o + 8] = c1[2] / 255; a[o + 9] = cA; a[o + 10] = cE; o += STR;
    a[o] = cx; a[o + 1] = cy; a[o + 2] = cz; a[o + 3] = nx; a[o + 4] = ny; a[o + 5] = nz; a[o + 6] = c2[0] / 255; a[o + 7] = c2[1] / 255; a[o + 8] = c2[2] / 255; a[o + 9] = cA; a[o + 10] = cE;
  }
  const quad = (p, q, r, s, c0, c1, c2, c3, rf) => { tri(p, q, r, c0, c1, c2, rf); tri(p, r, s, c0, c2, c3, rf); };
  const sh = (c, f) => [Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)];
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hf = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  function setMat(a, e) { cA = a == null ? 1 : a; cE = e || 0; }

  /* ---------- primitives (local coordinates, y up, +z away from the camera) ---------- */
  function box(x0, x1, y0, y1, z0, z1, c, cb) {                                   // cb = colour at the bottom (soft occlusion)
    cb = cb || sh(c, 0.82); const rf = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    quad(P[4], P[5], P[6], P[7], c, c, c, c, rf);
    quad(P[0], P[1], P[5], P[4], cb, cb, c, c, rf); quad(P[3], P[2], P[6], P[7], cb, cb, c, c, rf);
    quad(P[0], P[3], P[7], P[4], cb, cb, c, c, rf); quad(P[1], P[2], P[6], P[5], cb, cb, c, c, rf);
  }
  function cyl(cx, cz, y0, y1, r0, r1, n, c, cb, rot) {                         // frustum / cone / prism
    cb = cb || sh(c, 0.82); rot = rot || 0; const rf = [cx, (y0 + y1) / 2, cz];
    for (let i = 0; i < n; i++) {
      const a0 = rot + i / n * 6.2832, a1 = rot + (i + 1) / n * 6.2832, A = [cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0], Bp = [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0];
      const T0 = [cx + Math.cos(a0) * r1, y1, cz + Math.sin(a0) * r1], T1 = [cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1];
      const f = i % 2 ? 0.94 : 1.04, cc = f === 1 ? c : sh(c, f), cd = sh(cb, f);
      if (r1 > 0.001) quad(A, Bp, T1, T0, cd, cd, cc, cc, rf); else tri(A, Bp, T0, cd, cd, cc, rf);
      if (r1 > 0.001) tri([cx, y1, cz], T0, T1, c, c, c, rf);
    }
  }
  function sph(cx, cy, cz, rx, ry, rz, c, lon, lat, cb) {                          // low-poly ellipsoid
    lon = lon || 6; lat = lat || 4; cb = cb || sh(c, 0.8); const rf = [cx, cy, cz];
    const pt = (i, j) => { const th = j / lat * Math.PI, ph = i / lon * 6.2832; return [cx + Math.cos(ph) * Math.sin(th) * rx, cy + Math.cos(th) * ry, cz + Math.sin(ph) * Math.sin(th) * rz]; };
    const col = j => mixc(cb, c, clamp(1 - j / lat * 1.15 + 0.05, 0, 1)), cj = j => col(j);
    for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) {
      const a = pt(i, j), b = pt(i + 1, j), c2 = pt(i + 1, j + 1), d = pt(i, j + 1), f = (i + j) % 2 ? 0.95 : 1.04;
      const ca = sh(cj(j + 0.5), f);
      if (j === 0) tri(a, d, c2, ca, ca, ca, rf); else if (j === lat - 1) tri(a, b, d, ca, ca, ca, rf); else quad(a, b, c2, d, ca, ca, ca, ca, rf);
    }
  }
  function limb(a, b, r, c, r2) {                                               // capsule between two local points
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < 1e-5) return;
    mpush(); mT(a[0], a[1], a[2]);
    const yx = dx / L, yy = dy / L, yz = dz / L; let ux = 1, uy = 0, uz = 0; if (Math.abs(yx) > 0.9) { ux = 0; uz = 1; }
    let xx = uy * yz - uz * yy, xy = uz * yx - ux * yz, xz = ux * yy - uy * yx; const xl = Math.hypot(xx, xy, xz); xx /= xl; xy /= xl; xz /= xl;
    const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx;
    mmul([xx, yx, zx, xy, yy, zy, xz, yz, zz]);
    cyl(0, 0, 0, L, r, r2 == null ? r : r2, 6, c); sph(0, 0, 0, r, r, r, c, 6, 3); if (r2 !== 0) sph(0, L, 0, r2 == null ? r : r2, r2 == null ? r : r2, r2 == null ? r : r2, c, 6, 3);
    mpop();
  }
  function disc(cx, y, cz, rx, rz, n, c) { const rf = [cx, y - 1, cz]; for (let i = 0; i < n; i++) { const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832; tri([cx, y, cz], [cx + Math.cos(a1) * rx, y, cz + Math.sin(a1) * rz], [cx + Math.cos(a0) * rx, y, cz + Math.sin(a0) * rz], c, c, c, rf); } }
  function blob(cx, cz, rx, rz, a, y) {                                          // soft blob shadow: stacked translucent discs
    const sv = [cA, cE]; setMat(a / 3, 0); y = y == null ? 0.03 : y;
    for (let k = 0; k < 3; k++) { const f = 1 - k * 0.3; disc(cx, y + k * 0.002, cz, rx * f, rz * f, 10, [8, 14, 34]); }
    setMat(sv[0], sv[1]);
  }
  function wedge(x0, x1, hy, z0, z1, c) {                                        // ramp: high at z1
    const rf = [(x0 + x1) / 2, hy / 3, (z0 + z1) / 2], c2 = sh(c, 0.8);
    quad([x0, 0, z0], [x1, 0, z0], [x1, hy, z1], [x0, hy, z1], c2, c2, c, c, rf);
    tri([x0, 0, z0], [x0, hy, z1], [x0, 0, z1], c2, c, c2, rf); tri([x1, 0, z0], [x1, 0, z1], [x1, hy, z1], c2, c2, c, rf);
    quad([x0, 0, z1], [x0, hy, z1], [x1, hy, z1], [x1, 0, z1], c2, c, c, c2, rf);
  }

  /* ---------- shaders ---------- */
  const VS = `attribute vec3 aP;attribute vec3 aN;attribute vec4 aC;attribute float aE;uniform mat4 uProj;varying vec3 vN;varying vec4 vC;varying float vE;varying float vD;
void main(){vec4 p=uProj*vec4(aP,1.0);gl_Position=p;vN=aN;vC=aC;vE=aE;vD=length(aP);}`;
  const FS = `precision mediump float;varying vec3 vN;varying vec4 vC;varying float vE;varying float vD;
uniform vec3 uL;uniform vec3 uSky;uniform vec3 uGnd;uniform vec3 uFog;uniform vec3 uSun;uniform vec4 uF;uniform vec3 uGr;
void main(){vec3 n=normalize(vN);float dl=max(dot(n,uL),0.0);vec3 amb=mix(uGnd,uSky,n.y*0.5+0.5);
vec3 lit=vC.rgb*(amb*0.64+uSun*dl*0.46);lit=mix(lit,vC.rgb*1.15,vE);lit*=uGr;
float f=max(smoothstep(uF.x,uF.y,vD)*uF.z,smoothstep(uF.y-uF.w,uF.y,vD));
vec3 col=mix(lit,uFog,f);float a=vC.a*(1.0-f*0.0);gl_FragColor=vec4(col*a,a);}`;
  function mk(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  R3D.init = function (host) {
    try {
      H = host; cvs = document.createElement('canvas');
      gl = cvs.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance' });
      if (!gl) throw new Error('no webgl');
      prog = gl.createProgram(); gl.attachShader(prog, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      for (const k of ['uProj', 'uL', 'uSky', 'uGnd', 'uFog', 'uSun', 'uF', 'uGr']) U[k] = gl.getUniformLocation(prog, k);
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      [['aP', 3, 0], ['aN', 3, 3], ['aC', 4, 6], ['aE', 1, 10]].forEach(([n, sz, off]) => { const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, STR * 4, off * 4); });
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      cvs.addEventListener('webglcontextlost', e => { e.preventDefault(); R3D.ok = false; });
      R3D.canvas = cvs; R3D.ok = true;
    } catch (e) { R3D.ok = false; R3D.err = String(e && e.message || e); }
    return R3D.ok;
  };

  /* ---------- the camera: world <-> view ---------- */
  let CAM = null, lastT = 0, ema = 16, lastAdj = 0, sc = 1, lod = 1;
  function camSetup(f) {
    const { P, camH } = f, h = H, camX = h.S.camX, tP = Math.atan(h.sm(h.TR.th, P)), cT = Math.cos(tP), sT = Math.sin(tP), pd = h.CFG.playerD;
    const Xp = h.sm(h.TR.X, P), Ep = h.sm(h.TR.E, P);
    CAM = { tP, cT, sT, wx: Xp + camX * cT - pd * sT, wz: P - camX * sT - pd * cT, Ep, camH, P };
  }
  // road coordinates (z along, x sideways, y up) -> camera space
  function toView(z, x, y, out) {
    const h = H, th = Math.atan(h.sm(h.TR.th, z)), c = Math.cos(th), s = Math.sin(th), X = h.sm(h.TR.X, z), E = h.sm(h.TR.E, z);
    const wx = X + x * c - CAM.wx, wz = z - x * s - CAM.wz;
    out[0] = wx * CAM.cT - wz * CAM.sT; out[2] = wx * CAM.sT + wz * CAM.cT; out[1] = E - CAM.Ep + y - CAM.camH; out[3] = th - CAM.tP; return out;
  }
  const _v = [0, 0, 0, 0];
  // place the matrix at a spot on the road, turned to follow the road there
  function roadMat(z, x, y) { toView(z, x, y, _v); mT(_v[0], _v[1], _v[2]); mRY(_v[3]); }

  /* ---------- palettes for things ---------- */
  const LEAF = { frost: [74, 128, 124], ember: [132, 142, 72], neon: [255, 63, 208], cave: [90, 235, 205], swamp: [92, 120, 58], city: [86, 144, 84], waste: [150, 110, 70], forest: [58, 134, 66], beach: [70, 172, 84], moon: [180, 180, 196], cosmic: [140, 100, 250], glade: [170, 100, 226], volcano: [110, 60, 50] };
  const WOOD = [128, 90, 58], SNOW = [244, 250, 255];
  let C0 = null;
  /* ---------- scenery models: built at the origin, +y up. 1 unit = 1 metre before the size multiplier ---------- */
  function tree(h, w, leaf, layers, trunk, snow) {
    cyl(0, 0, 0, h * 0.28, w * 0.1, w * 0.13, 5, trunk || WOOD);
    for (let i = 0; i < layers; i++) { const t = i / layers, y0 = h * (0.16 + t * 0.5), hh = h * (0.5 - t * 0.12), r = w * (1 - t * 0.62); cyl(0, 0, y0, y0 + hh, r, 0, 6, sh(leaf, 1 - t * 0.0 + t * 0.14), sh(leaf, 0.72)); if (snow) cyl(0, 0, y0 + hh * 0.5, y0 + hh, r * 0.55, 0, 6, SNOW, sh(SNOW, 0.9)); }
  }
  function rock(r, c, sq) { sph(0, r * (sq || 0.6) * 0.8, 0, r, r * (sq || 0.6), r * 0.9, c, 5, 3, sh(c, 0.7)); }
  function crystal(h, w, c, e) { const sv = [cA, cE]; setMat(1, e || 0.25); cyl(0, 0, 0, h * 0.7, w, w * 0.8, 5, c, sh(c, 0.85)); cyl(0, 0, h * 0.7, h, w * 0.8, 0, 5, sh(c, 1.2)); setMat(sv[0], sv[1]); }
  const DEC = {

    tuft: (C, ri) => { const c = mixc(LEAF[ri] || LEAF.forest, C.s1, 0.35); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28 + 0.4, l = 0.38 + 0.14 * (i % 2); limb([Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], [Math.cos(a) * 0.16 + Math.sin(H.S.t * 1.7 + a) * 0.03, l, Math.sin(a) * 0.16], 0.03, sh(c, 0.9 + 0.1 * (i % 2)), 0.0); } },
    pebbles: (C) => { rock(0.22, sh(C.s1, 0.8), 0.6); mpush(); mT(0.35, 0, 0.18); rock(0.14, sh(C.s2, 0.9), 0.6); mpop(); mpush(); mT(-0.2, 0, -0.25); rock(0.1, sh(C.s1, 1.0), 0.6); mpop(); },
    snowclump: (C) => { sph(0, 0.12, 0, 0.5, 0.26, 0.4, SNOW, 6, 3, sh(SNOW, 0.86)); sph(0.35, 0.08, 0.1, 0.3, 0.16, 0.26, SNOW, 5, 3, sh(SNOW, 0.86)); },
    glowshard: (C) => { const sv = [cA, cE]; setMat(1, 0.65); cyl(0, 0, 0, 0.5, 0.07, 0, 4, sh(C.line, 1.2)); mpush(); mT(0.15, 0, 0.08); mRZ(-0.3); cyl(0, 0, 0, 0.3, 0.05, 0, 4, sh(C.line, 1.1)); mpop(); setMat(sv[0], sv[1]); },
    shell: (C) => { sph(0, 0.06, 0, 0.18, 0.08, 0.16, [255, 200, 190], 6, 3); },
    dryshrub: (C) => { const c = [150, 120, 74]; for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28; limb([0, 0, 0], [Math.cos(a) * 0.3, 0.45, Math.sin(a) * 0.3], 0.03, c, 0.01); } },
    emberbit: (C) => { const sv = [cA, cE]; rock(0.18, [60, 40, 40], 0.7); setMat(1, 0.8); sph(0, 0.2, 0, 0.06, 0.06, 0.06, [255, 140, 50], 4, 2); setMat(sv[0], sv[1]); },
    pine: (C, ri, r) => tree(5.4, 1.35, LEAF.frost, 4, WOOD, true), cypress: (C) => tree(5.6, 0.95, LEAF.swamp, 4),
    oak: (C, ri) => { cyl(0, 0, 0, 1.7, 0.2, 0.3, 5, WOOD); sph(0, 2.5, 0, 1.55, 1.2, 1.45, LEAF[ri] || LEAF.forest, 6, 4); sph(0.6, 3.1, 0.2, 0.9, 0.7, 0.9, sh(LEAF[ri] || LEAF.forest, 1.12), 5, 3); },
    ctree: (C, ri) => { cyl(0, 0, 0, 1.4, 0.16, 0.22, 5, WOOD); sph(0, 2.2, 0, 1.2, 1.2, 1.2, LEAF[ri] || LEAF.forest, 6, 4); },
    glowtree: (C, ri) => { cyl(0, 0, 0, 2.2, 0.14, 0.2, 5, [60, 70, 90]); const sv = [cA, cE]; setMat(1, 0.5); sph(0, 2.9, 0, 1.0, 0.9, 1.0, LEAF.cave, 6, 3); setMat(sv[0], sv[1]); },
    deadtree: (C) => { const c = [96, 74, 60]; cyl(0, 0, 0, 3.0, 0.1, 0.2, 5, c); limb([0, 1.6, 0], [0.9, 2.5, 0], 0.07, c); limb([0, 2.1, 0], [-0.8, 2.9, 0.1], 0.06, c); },
    palm: (C) => { limb([0, 0, 0], [0.4, 3.2, 0], 0.17, [150, 112, 70], 0.11); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; limb([0.4, 3.2, 0], [0.4 + Math.cos(a) * 1.5, 2.8, Math.sin(a) * 1.5], 0.06, LEAF.beach, 0.02); } },
    rock: (C) => rock(1.0, sh(C.s1, 0.85)), boulder: (C) => rock(1.15, sh(C.deco2, 0.85), 0.75), beachrock: (C) => rock(1.0, [196, 176, 142], 0.55), moonrock: (C) => rock(1.0, [150, 150, 164], 0.6), obsid: (C) => { const sv = [cA, cE]; rock(0.9, [30, 26, 40], 0.9); setMat(1, 0.4); crystal(1.6, 0.25, [255, 100, 40]); setMat(sv[0], sv[1]); },
    asteroid: (C) => { sph(0, 1.2, 0, 1.1, 0.8, 1.0, [96, 88, 120], 5, 3); }, rubble: (C) => { rock(0.5, [96, 90, 84]); mpush(); mT(0.7, 0, 0.3); rock(0.35, [120, 114, 106]); mpop(); },
    crater: (C) => { disc(0, 0.04, 0, 1.8, 1.4, 10, [60, 60, 74]); disc(0, 0.05, 0, 1.2, 0.9, 10, [36, 36, 48]); },
    mesa: (C) => { cyl(0, 0, 0, 5.2, 3.0, 2.4, 6, sh(C.deco, 1.0), sh(C.deco, 0.7)); cyl(0, 0, 5.2, 5.5, 2.5, 2.3, 6, sh(C.deco2, 1.1)); },
    glacier: (C) => { const c = [190, 230, 250]; cyl(0, 0, 0, 2.6, 2.1, 1.3, 5, c, sh(c, 0.7)); cyl(0.4, 0.2, 2.4, 4.6, 1.2, 0, 5, sh(c, 1.1), sh(c, 0.8)); },
    spike: (C) => { const c = [176, 226, 250]; crystal(3.2, 0.4, c, 0.15); mpush(); mT(0.7, 0, 0.4); crystal(2.0, 0.3, c, 0.15); mpop(); mpush(); mT(-0.6, 0, -0.2); crystal(1.5, 0.25, c, 0.15); mpop(); },
    drift: (C) => { sph(0, 0.1, 0, 1.8, 0.8, 1.2, SNOW, 6, 3, sh(SNOW, 0.86)); },
    penguin: (C) => { sph(0, 0.55, 0, 0.32, 0.55, 0.26, [36, 44, 62], 6, 4); sph(0, 0.5, -0.06, 0.24, 0.42, 0.2, [240, 244, 250], 6, 3); sph(0, 1.02, 0, 0.2, 0.2, 0.2, [36, 44, 62], 6, 3); cyl(0, -0.2, 0.96, 1.0, 0.07, 0, 4, [255, 160, 40], null, 0); },
    pond: (C) => { const sv = [cA, cE]; setMat(0.8, 0); disc(0, 0.03, 0, 1.8, 1.3, 12, mixc(C.skyBot, [60, 140, 200], 0.5)); setMat(sv[0], sv[1]); },
    lavapool: (C) => { const sv = [cA, cE]; setMat(1, 0.9); disc(0, 0.04, 0, 1.6, 1.2, 10, [255, 100, 30]); setMat(sv[0], sv[1]); disc(0, 0.03, 0, 2.1, 1.7, 10, [30, 22, 28]); },
    vent: (C) => { cyl(0, 0, 0, 0.6, 0.7, 0.35, 6, [70, 64, 68]); const sv = [cA, cE]; setMat(0.6, 0.6); sph(0, 1.2, 0, 0.3, 0.6, 0.3, C.line, 5, 3); setMat(sv[0], sv[1]); },
    stalagmite: (C) => { cyl(0, 0, 0, 2.4, 0.45, 0, 5, [64, 80, 98], [34, 44, 58]); mpush(); mT(0.6, 0, 0.3); cyl(0, 0, 0, 1.3, 0.28, 0, 5, [72, 90, 110]); mpop(); },
    crystalcl: (C) => { const c = sh(C.line, 1.0); crystal(2.4, 0.3, c); mpush(); mT(0.5, 0, 0.2); mRZ(-0.3); crystal(1.6, 0.22, c); mpop(); mpush(); mT(-0.5, 0, 0.1); mRZ(0.35); crystal(1.8, 0.24, c); mpop(); },
    crystal: (C) => { crystal(2.2, 0.38, sh(C.line, 1.05)); },
    pillar: (C) => { cyl(0, 0, 0, 4.6, 0.7, 0.55, 6, sh(C.deco, 1.0), sh(C.deco, 0.7)); cyl(0, 0, 4.6, 4.9, 0.85, 0.85, 6, sh(C.deco2, 1.1)); },
    tower: (C) => { box(-0.9, 0.9, 0, 5.2, -0.9, 0.9, sh(C.deco, 1.0)); box(-1.05, 1.05, 5.2, 5.6, -1.05, 1.05, sh(C.deco2, 1.1)); },
    pylon: (C) => { cyl(0, 0, 0, 4.4, 0.18, 0.1, 4, [70, 60, 110]); const sv = [cA, cE]; setMat(1, 0.8); box(-0.5, 0.5, 4.2, 4.3, -0.05, 0.05, C.line); box(-0.05, 0.05, 4.2, 4.3, -0.5, 0.5, C.line); setMat(sv[0], sv[1]); },
    pole: (C) => { cyl(0, 0, 0, 4.0, 0.1, 0.08, 5, [120, 110, 100]); box(-0.7, 0.7, 3.7, 3.8, -0.05, 0.05, [110, 100, 92]); },
    lamp: (C) => { cyl(0, 0, 0, 3.4, 0.08, 0.06, 5, [70, 70, 84]); const sv = [cA, cE]; setMat(1, 0.9); sph(0, 3.55, 0, 0.26, 0.26, 0.26, [255, 226, 150], 5, 3); setMat(sv[0], sv[1]); },
    antenna: (C) => { cyl(0, 0, 0, 5, 0.08, 0.03, 4, [150, 150, 164]); box(-0.5, 0.5, 3.5, 3.55, -0.02, 0.02, [170, 170, 180]); const sv = [cA, cE]; setMat(1, 1); sph(0, 5.1, 0, 0.1, 0.1, 0.1, [255, 80, 80], 4, 2); setMat(sv[0], sv[1]); },
    dish: (C) => { cyl(0, 0, 0, 1.2, 0.1, 0.1, 4, [170, 170, 180]); mpush(); mT(0, 1.4, 0); mRX(-0.9); cyl(0, 0, 0, 0.25, 1.0, 0.2, 8, [226, 226, 236], [150, 150, 164]); mpop(); },
    flagpole: (C) => { cyl(0, 0, 0, 4, 0.06, 0.05, 4, [220, 220, 226]); box(0, 1.2, 3.0, 3.8, -0.02, 0.02, C.bar); },
    shroom: (C) => { cyl(0, 0, 0, 0.9, 0.18, 0.22, 5, [236, 226, 206]); sph(0, 0.95, 0, 0.75, 0.55, 0.75, C.bar, 6, 3); }, bigshroom: (C) => { cyl(0, 0, 0, 2.6, 0.38, 0.5, 5, [236, 226, 206]); sph(0, 2.7, 0, 1.7, 1.0, 1.7, C.bar, 6, 3); },
    glowshroom: (C) => { cyl(0, 0, 0, 0.8, 0.12, 0.15, 5, [180, 200, 210]); const sv = [cA, cE]; setMat(1, 0.55); sph(0, 0.85, 0, 0.6, 0.4, 0.6, C.line, 6, 3); setMat(sv[0], sv[1]); },
    bush: (C, ri) => { sph(0, 0.5, 0, 0.9, 0.6, 0.8, LEAF[ri] || LEAF.forest, 5, 3); sph(0.5, 0.4, 0.2, 0.55, 0.4, 0.5, sh(LEAF[ri] || LEAF.forest, 1.12), 5, 3); },
    flower: (C) => { cyl(0, 0, 0, 0.8, 0.03, 0.03, 4, [70, 150, 70]); sph(0, 0.85, 0, 0.22, 0.12, 0.22, [255, 150, 200], 6, 3); },
    reeds: (C) => { for (let i = 0; i < 5; i++) { const a = hf(i) * 6; limb([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * 0.4, 1.6 + hf(i + 5) * 0.7, Math.sin(a) * 0.4], 0.04, [150, 170, 80], 0.02); } },
    cactus: (C) => { const g = [74, 150, 82]; cyl(0, 0, 0, 2.4, 0.3, 0.26, 6, g); limb([0.2, 1.2, 0], [0.9, 1.2, 0], 0.15, g); limb([0.9, 1.2, 0], [0.9, 2.0, 0], 0.15, g); limb([-0.2, 1.5, 0], [-0.8, 1.5, 0], 0.13, g); limb([-0.8, 1.5, 0], [-0.8, 2.1, 0], 0.13, g); },
    stump: (C) => { cyl(0, 0, 0, 0.7, 0.5, 0.42, 6, WOOD); disc(0, 0.71, 0, 0.42, 0.42, 6, [190, 150, 100]); }, log: (C) => { mpush(); mRZ(1.5708); cyl(0, 0, -1, 1, 0.38, 0.38, 6, WOOD); mpop(); },
    lizard: (C) => { sph(0, 0.2, 0, 0.55, 0.16, 0.2, [96, 140, 70], 5, 3); sph(0.6, 0.22, 0, 0.18, 0.12, 0.14, [110, 156, 80], 5, 3); limb([-0.5, 0.18, 0], [-1.2, 0.1, 0.2], 0.07, [96, 140, 70], 0.02); },
    deer: (C) => { box(-0.5, 0.5, 0.8, 1.3, -0.25, 0.25, [170, 120, 80]); for (const [x, z] of [[-0.4, -0.18], [-0.4, 0.18], [0.4, -0.18], [0.4, 0.18]]) cyl(x, z, 0, 0.85, 0.06, 0.05, 4, [150, 104, 70]); limb([0.45, 1.25, 0], [0.7, 1.7, 0], 0.1, [170, 120, 80]); sph(0.75, 1.75, 0, 0.18, 0.15, 0.13, [180, 130, 90], 5, 3); },
    crab: (C) => { sph(0, 0.25, 0, 0.45, 0.2, 0.32, [236, 100, 70], 6, 3); limb([0.4, 0.3, 0], [0.8, 0.5, 0], 0.07, [236, 100, 70]); limb([-0.4, 0.3, 0], [-0.8, 0.5, 0], 0.07, [236, 100, 70]); },
    frog: (C) => { sph(0, 0.25, 0, 0.35, 0.22, 0.3, [90, 180, 80], 6, 3); sph(0.12, 0.45, 0.1, 0.07, 0.07, 0.07, [240, 240, 220], 4, 2); sph(-0.12, 0.45, 0.1, 0.07, 0.07, 0.07, [240, 240, 220], 4, 2); },
    butterfly: (C) => { mpush(); mT(0, 1.2, 0); const f = Math.sin(H.S.t * 14); for (const sd of [-1, 1]) { mpush(); mRZ(sd * (0.4 + 0.5 * f)); quad([0, 0, 0], [sd * 0.5, 0.2, 0], [sd * 0.55, -0.2, 0], [0, -0.1, 0], [255, 170, 90], [255, 120, 160], [255, 120, 160], [255, 170, 90]); mpop(); } mpop(); },
    jelly: (C) => { const sv = [cA, cE]; setMat(0.85, 0.5); sph(0, 1.4 + 0.2 * Math.sin(H.S.t * 2), 0, 0.5, 0.4, 0.5, [200, 130, 255], 6, 3); setMat(sv[0], sv[1]); },
    car: (C) => { box(-0.9, 0.9, 0.3, 0.8, -1.8, 1.8, C.bar); box(-0.7, 0.7, 0.8, 1.3, -0.8, 0.9, sh(C.bar, 0.85)); for (const [x, z] of [[-0.9, -1.1], [0.9, -1.1], [-0.9, 1.1], [0.9, 1.1]]) { mpush(); mT(x, 0.35, z); mRZ(1.5708); cyl(0, 0, -0.1, 0.1, 0.35, 0.35, 8, [30, 30, 36]); mpop(); } },
    boat: (C) => { box(-0.8, 0.8, 0.1, 0.5, -1.6, 1.4, [196, 120, 80]); cyl(0, 0.2, 0.5, 2.8, 0.05, 0.05, 4, [150, 120, 90]); quad([0, 2.7, 0.2], [0, 1.0, 0.2], [0, 1.0, 1.1], [0, 2.7, 0.2], [240, 240, 240], [240, 240, 240], [240, 240, 240], [240, 240, 240]); },
    buoy: (C) => { sph(0, 0.6, 0, 0.5, 0.6, 0.5, [236, 70, 60], 6, 3); cyl(0, 0, 1.1, 1.5, 0.08, 0.04, 4, [230, 230, 230]); },
    barrel: (C) => { cyl(0, 0, 0, 1.0, 0.45, 0.45, 8, [190, 70, 50]); cyl(0, 0, 0.3, 0.38, 0.47, 0.47, 8, [60, 40, 30]); }, cone: (C) => { cyl(0, 0, 0, 0.9, 0.38, 0, 8, [255, 130, 40]); cyl(0, 0, 0.3, 0.45, 0.28, 0.25, 8, [240, 240, 240]); },
    shop: (C) => { box(-1.6, 1.6, 0, 2.4, -1.4, 1.4, sh(C.deco2, 1.05)); box(-1.8, 1.8, 2.4, 2.65, -1.6, 1.6, C.bar); const sv = [cA, cE]; setMat(1, 0.6); box(-1.0, 1.0, 0.8, 1.6, -1.41, -1.39, [255, 226, 150]); setMat(sv[0], sv[1]); },
    castle: (C) => { box(-2, 2, 0, 3.2, -1.2, 1.2, sh(C.deco2, 1.0)); for (const x of [-2, 2]) { cyl(x, 0, 0, 4.6, 0.8, 0.8, 8, sh(C.deco, 1.0)); cyl(x, 0, 4.6, 5.8, 1.0, 0, 8, C.bar); } },
    ruin: (C) => { box(-1.4, -0.9, 0, 3.4, -0.5, 0.5, sh(C.deco2, 0.95)); box(0.9, 1.4, 0, 2.2, -0.5, 0.5, sh(C.deco2, 1.0)); box(-1.4, 0.2, 3.3, 3.7, -0.5, 0.5, sh(C.deco2, 1.1)); },
    billboard: (C) => { cyl(-0.9, 0, 0, 3.2, 0.1, 0.1, 4, [90, 90, 100]); cyl(0.9, 0, 0, 3.2, 0.1, 0.1, 4, [90, 90, 100]); const sv = [cA, cE]; setMat(1, 0.5); box(-1.6, 1.6, 3.0, 4.6, -0.08, 0.08, mixc(C.bar, [255, 255, 255], 0.2)); setMat(sv[0], sv[1]); },
    umbrella: (C) => { cyl(0, 0, 0, 2.1, 0.04, 0.04, 4, [220, 220, 224]); cyl(0, 0, 1.9, 2.4, 1.3, 0.1, 8, C.bar); },
    wave: (C) => { sph(0, 0.2, 0, 1.6, 0.5, 0.8, [236, 248, 255], 6, 3); }, wreck: (C) => { box(-1.5, 1.2, 0.0, 0.8, -0.6, 0.6, [110, 80, 60]); box(0, 1.3, 0.2, 1.5, -0.5, 0.5, [96, 70, 54]); },
    cube: (C) => { const sv = [cA, cE]; setMat(1, 0.3); mpush(); mT(0, 1.2, 0); mRY(H.S.t * 0.6); box(-0.7, 0.7, -0.7, 0.7, -0.7, 0.7, C.line); mpop(); setMat(sv[0], sv[1]); },
    orb: (C) => { const sv = [cA, cE]; setMat(1, 0.7); sph(0, 1.6 + 0.2 * Math.sin(H.S.t * 2), 0, 0.6, 0.6, 0.6, C.line, 6, 4); setMat(sv[0], sv[1]); },
    planetoid: (C) => { sph(0, 2.4, 0, 1.6, 1.6, 1.6, C.deco, 7, 5); }, satellite: (C) => { box(-0.5, 0.5, 1.6, 2.2, -0.4, 0.4, [190, 190, 204]); box(-2, -0.6, 1.8, 2.0, -0.4, 0.4, [60, 110, 200]); box(0.6, 2, 1.8, 2.0, -0.4, 0.4, [60, 110, 200]); },
    lander: (C) => { box(-0.7, 0.7, 0.8, 1.7, -0.7, 0.7, [226, 200, 120]); for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) limb([x * 0.5, 0.9, z * 0.5], [x, 0, z], 0.05, [190, 190, 200]); }
  };
  function torch(sc) {
    const t = H.S.t, fl = 0.85 + 0.15 * Math.sin(t * 13 + sc * 7) * Math.sin(t * 5.3), sv = [cA, cE];
    box(-0.05, 0.05, 0, 1.75, -0.05, 0.05, [96, 66, 40]); box(-0.14, 0.14, 1.6, 1.74, -0.14, 0.14, [64, 62, 68]);
    setMat(1, 1); sph(0, 1.95, 0, 0.12 * fl, 0.22 * fl, 0.12 * fl, [255, 170, 50], 5, 3); sph(0, 2.0, 0, 0.06, 0.13 * fl, 0.06, [255, 240, 150], 4, 2);
    setMat(0.12 * fl, 1); sph(0, 2.0, 0, 0.5, 0.5, 0.5, [255, 160, 60], 6, 4); setMat(sv[0], sv[1]);
  }
  DEC.torch = () => torch(1);
  DEC.crates = (C) => { box(-0.45, 0.45, 0, 0.7, -0.4, 0.4, [186, 132, 66], [120, 80, 40]); box(-0.4, 0.3, 0.7, 1.3, -0.35, 0.35, [170, 120, 60], [110, 74, 38]); box(-0.46, -0.38, 0, 0.7, -0.41, 0.41, [110, 74, 40]); box(0.38, 0.46, 0, 0.7, -0.41, 0.41, [110, 74, 40]); };
  DEC.oreclump = (C) => { rock(0.42, [92, 80, 70], 0.7); const sv = [cA, cE]; setMat(1, 0.55); for (const [x, z, h] of [[0.15, 0.1, 0.55], [-0.2, 0.15, 0.42], [0.05, -0.2, 0.36]]) cyl(x, z, 0.12, 0.12 + h, 0.07, 0, 4, [255, 200, 70]); setMat(sv[0], sv[1]); };
  DEC.orecart = (C) => { box(-0.55, 0.55, 0.28, 0.82, -0.36, 0.36, [104, 78, 58], [70, 52, 40]); box(-0.6, 0.6, 0.78, 0.86, -0.4, 0.4, [60, 60, 66]); sph(0, 0.9, 0, 0.5, 0.26, 0.32, [110, 96, 86], 6, 3); const sv = [cA, cE]; setMat(1, 0.6); sph(0.18, 1.05, 0.05, 0.07, 0.07, 0.07, [255, 200, 70], 4, 2); setMat(sv[0], sv[1]); for (const x of [-0.35, 0.35]) for (const z of [-0.4, 0.4]) { mpush(); mT(x, 0.16, z); mRX(1.5708); cyl(0, 0, -0.04, 0.04, 0.16, 0.16, 8, [40, 40, 46]); mpop(); } };
  DEC.rockwall = (C) => { box(-1.4, 1.4, 0, 3, -1.1, 1.1, sh(C.s1, 0.9)); rock(1.2, sh(C.s2, 1.1), 0.9); };
  const TIMB = [118, 80, 48], TIMB2 = [88, 60, 38];
  function arch(i, z, C) {                                                          // a wooden support frame across the whole tunnel
    mpush(); roadMat(z, 0, 0);
    for (const sg of [-1, 1]) { box(sg * 3.05 - 0.14, sg * 3.05 + 0.14, 0, 4.75, 0, 0.34, TIMB2, TIMB); limb([sg * 3.05, 3.5, 0.17], [sg * 2.15, 4.6, 0.17], 0.08, TIMB2); }
    box(-3.35, 3.35, 4.6, 5.0, -0.02, 0.38, TIMB); box(-3.35, 3.35, 5.0, 5.1, 0, 0.36, sh(TIMB, 0.8)); box(-0.07, 0.07, 4.2, 4.6, 0.1, 0.24, TIMB2);
    const sg = (i / 3 & 1) ? 1 : -1; mpush(); mT(sg * 2.8, 1.6, 0.17); torch(i); mpop();
    mpop();
  }
  function tunnel(i, zw, C) {                                                       // rock walls, a ceiling, and a timber frame every ~10 m
    const wc = sh(C.s1, 0.85), tp = sh(C.s2, 0.6);
    mpush(); roadMat(zw, 0, 0);
    for (const sg of [-1, 1]) {
      const hg = 4.6 + 3 * hf(i * 3.1 + sg * 5), c = mixc(wc, [96, 72, 52], 0.35 * hf(i * 1.7 + sg));
      box(sg < 0 ? -10 : 3.75, sg < 0 ? -3.75 : 10, -2.5, hg, 0, 3.4, c, sh(c, 0.7));
      sph(sg * (3.62 + 0.3 * hf(i * 5 + sg)), 0.8 + 2.4 * hf(i * 7.7 + sg), 1.7, 0.75, 0.95, 1.1, sh(c, 1.18), 5, 3);
    }
    box(-10, 10, 5.7, 9, 0, 3.4, tp, sh(tp, 0.7));
    mpop();
    if (i % 3 === 0) arch(i, zw, C);
  }
  DEC.umbrella = DEC.umbrella; DEC.ctree = DEC.ctree;
  const WIDE = { pine: 1.4, oak: 1.9, ctree: 1.3, cypress: 1.1, glowtree: 1.2, palm: 1.7, mesa: 3.3, glacier: 2.2, castle: 2.6, shop: 2.7, tower: 1.3, planetoid: 1.8, satellite: 2.2, drift: 2.0, boulder: 1.3, car: 2.6, cube: 1.0, billboard: 1.8, ruin: 1.5, bigshroom: 1.8, wave: 1.7, boat: 1.8, wreck: 1.8, pillar: 1.0, crater: 1.9, pond: 1.9, lavapool: 2.2, deer: 1.0 };
  Object.assign(WIDE, { torch: 0.4, crates: 0.7, oreclump: 0.55, orecart: 0.9, rockwall: 2.0 });
  const SPIN = {}; 'pine oak ctree cypress glowtree deadtree palm rock boulder beachrock moonrock obsid asteroid rubble crater glacier drift spike crystal crystalcl shroom bigshroom glowshroom bush flower reeds cactus stump log pond lavapool vent stalagmite mesa wave planetoid orb cube'.split(' ').forEach(k => SPIN[k] = 1);
  const SWAY = { pine: 0.5, oak: 0.9, ctree: 0.9, cypress: 0.4, palm: 1.2, glowtree: 0.6, deadtree: 0.15, tuft: 2.2, reeds: 2.0, flower: 1.8, bush: 0.8, cactus: 0.1, flagpole: 0.5, umbrella: 0.3, shroom: 0.2, bigshroom: 0.15 };
  const TALL = { pine: 5.4, cypress: 5.6, oak: 3.6, ctree: 3, palm: 3.4, deadtree: 3, glowtree: 3.5, tower: 5.5, pillar: 4.9, mesa: 5.5, glacier: 4.6, castle: 5.8, cactus: 2.4, lamp: 3.5, pole: 4, pylon: 4.4, antenna: 5, billboard: 4.6, bigshroom: 3, flagpole: 4, spike: 3, stalagmite: 2.4, shop: 2.6, ruin: 3.5, crystalcl: 2.4, boulder: 1.6, obsid: 1.4 };
  const WIND = { neon: 0.25, cave: 0.1, mine: 0.1, city: 0.45, moon: 0, cosmic: 0.2 };
  function decorModel(kind, size, ph, C, ri, RM, z) {
    const f = DEC[kind] || DEC.rock, sw = SWAY[kind];
    const th = TALL[kind];
    if (th && size * th > 1.6) { const ln = size * th * 0.8, a = -Math.atan2(0.6, 0.8); mpush(); mT(0, 0.02, 0); mRY(a); blob(ln * 0.45, 0, ln * 0.55, size * (WIDE[kind] || 1.2) * 0.55, 0.2, 0.0); mpop(); }
    mpush(); mRY(SPIN[kind] ? ph : (ph - 3.14) * 0.08);
    if (sw) { const wd = (WIND[RM && RM.id] == null ? 1 : WIND[RM.id]), t = H.S.t, k = sw * wd * 0.05 * (Math.sin(t * 1.5 + (z || 0) * 0.35 + ph) + 0.55 * Math.sin(t * 3.1 + ph * 2) + 0.9); mmul([1, k, 0, 0, 1, 0, 0, k * 0.4, 1]); }
    mS(size, size, size);
    if (kind === 'pine' && RM && RM.id !== 'frost') { const sv = LEAF.frost; LEAF.frost = LEAF[RM.id] || LEAF.forest; f(C, ri, ph); LEAF.frost = sv; } else f(C, ri, ph);
    mpop();
  }
  /* ---------- gameplay things ---------- */
  const SKC = { frost: [172, 226, 250], cave: [74, 92, 112], volcano: [66, 52, 90], cosmic: [136, 92, 250], moon: [214, 214, 228], ember: [96, 160, 72], swamp: [112, 78, 48], forest: [112, 78, 48], city: [226, 170, 40], waste: [150, 70, 46], beach: [226, 196, 140] };
  const ROCKC = { ember: [150, 96, 66], moon: [160, 160, 176], cosmic: [112, 98, 138], beach: [228, 198, 142], glade: [186, 120, 226], volcano: [112, 58, 44], neon: [90, 60, 160] };
  const THEME = {
    frost: { low: 'iceblock', wall: 'spikesUp', bar: 'icicles' }, ember: { low: 'rockpile', wall: 'cactus', bar: 'arch' }, neon: { wall: 'spikesUp' },
    cave: { low: 'spikesLow', wall: 'spikesUp', bar: 'stalactite' }, swamp: { low: 'log', wall: 'tree', bar: 'vines' }, city: { low: 'crate', wall: 'bus', bar: 'arch' },
    waste: { low: 'barrel', wall: 'bus', bar: 'arch' }, forest: { low: 'log', wall: 'tree', bar: 'vines' }, beach: { low: 'rockpile', wall: 'palm', bar: 'arch' },
    moon: { low: 'rockpile', wall: 'boulder', bar: 'arch' }, cosmic: { low: 'rockpile', wall: 'spikesUp', bar: 'arch' },
    glade: { low: 'rockpile', wall: 'spikesUp', bar: 'vines' }, volcano: { low: 'rockpile', wall: 'spikesUp', bar: 'arch' }
  };
  THEME.mine = { low: 'crate', wall: 'minecart', bar: 'timberbar' };
  function spikes(x0, x1, y0, h, c, dir, depth) {                                   // a row of 3 pyramids up (dir 1) or down (dir -1)
    const n = 3, w = (x1 - x0) / n * 0.62, zc = depth / 2;
    for (let i = 0; i < n; i++) { const xc = x0 + (i + 0.5) * (x1 - x0) / n, hh = h * (i === 1 ? 1 : 0.7); mpush(); mT(xc, y0, zc); if (dir < 0) mS(1, -1, 1); cyl(0, 0, 0, hh, w, 0, 4, c, sh(c, 0.8), 0.785); mpop(); }
  }
  function skin(o, C, t, sk, rid) {                                                // local origin: lateral centre of the lane, z = front of the obstacle
    const w = t.w / 2, x0 = -w, x1 = w, dp = t.dep, base = SKC[rid] || (sk === 'spikesUp' ? C.wall : C.low), rim = rid === 'cave' || rid === 'volcano' || rid === 'cosmic' ? C.line : null;
    const glow = (y) => { if (rim) { const sv = [cA, cE]; setMat(1, 1); box(x0 + 0.04, x1 - 0.04, y, y + 0.05, -0.02, 0.02, rim); setMat(sv[0], sv[1]); } };
    if (sk === 'spikesUp') { box(x0, x1, 0, 0.35, 0, dp, sh(base, 0.8)); spikes(x0 + 0.05, x1 - 0.05, 0.3, 1.7, base, 1, dp); glow(0.3); }
    else if (sk === 'spikesLow') { box(x0, x1, 0, 0.14, 0, dp, sh(base, 0.8)); spikes(x0 + 0.05, x1 - 0.05, 0.1, 0.5, base, 1, dp); }
    else if (sk === 'boulder') { const c = ROCKC.moon; sph(0, 0.85, dp / 2, w * 1.05, 0.95, 0.75, c, 6, 4); sph(0.05, 1.5, dp / 2, w * 0.7, 0.65, 0.55, sh(c, 1.1), 5, 3); }
    else if (sk === 'iceblock') { box(x0, x1, 0, 0.5, 0, dp, [160, 214, 246], [110, 170, 214]); box(x0 + 0.06, x1 - 0.2, 0.5, 0.64, 0.05, dp - 0.05, [220, 244, 255]); }
    else if (sk === 'rockpile') { const c = ROCKC[rid] || C.low; sph(-0.12, 0.28, dp / 2, w * 0.7, 0.34, 0.45, c, 5, 3); sph(0.2, 0.22, dp / 2 + 0.05, w * 0.6, 0.28, 0.4, sh(c, 1.14), 5, 3); sph(0, 0.1, dp / 2, w * 0.9, 0.12, 0.45, sh(c, 0.9), 5, 2); }
    else if (sk === 'crate') { box(x0, x1, 0, 0.62, 0, dp, [196, 140, 70], [120, 80, 40]); box(x0 + 0.02, x0 + 0.1, 0, 0.62, -0.01, dp + 0.01, [120, 80, 44]); box(x1 - 0.1, x1 - 0.02, 0, 0.62, -0.01, dp + 0.01, [120, 80, 44]); }
    else if (sk === 'barrel') { cyl(0, dp / 2, 0, 0.62, 0.38, 0.38, 8, [190, 70, 50]); cyl(0, dp / 2, 0.2, 0.28, 0.4, 0.4, 8, [50, 34, 28]); }
    else if (sk === 'log') { mpush(); mT(0, 0.28, dp / 2); mRZ(1.5708); cyl(0, 0, -w, w, 0.28, 0.28, 7, WOOD); mpop(); }
    else if (sk === 'cactus') { const g = [74, 150, 82]; cyl(0, dp / 2, 0, 2.0, 0.24, 0.22, 6, g); limb([0.1, 0.9, dp / 2], [0.55, 0.9, dp / 2], 0.1, g); limb([0.55, 0.9, dp / 2], [0.55, 1.6, dp / 2], 0.1, g); limb([-0.1, 1.2, dp / 2], [-0.5, 1.2, dp / 2], 0.1, g); limb([-0.5, 1.2, dp / 2], [-0.5, 1.7, dp / 2], 0.1, g); }
    else if (sk === 'tree' || sk === 'palm') { mpush(); mT(0, 0, dp / 2); if (sk === 'palm') { limb([0, 0, 0], [0.1, 1.8, 0], 0.16, [150, 112, 70], 0.1); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; limb([0.1, 1.8, 0], [0.1 + Math.cos(a) * 0.95, 1.55, Math.sin(a) * 0.95], 0.06, LEAF.beach, 0.02); } } else { cyl(0, 0, 0, 1.2, 0.17, 0.2, 6, WOOD); sph(0, 1.55, 0, 0.62, 0.62, 0.62, LEAF.forest, 6, 4); } mpop(); }
    else if (sk === 'bus') { const body = rid === 'waste' ? [132, 84, 60] : [226, 172, 50]; box(x0, x1, 0.14, 1.55, 0, dp, body, sh(body, 0.7)); box(x0 + 0.04, x1 - 0.04, 1.55, 2.0, 0.05, dp - 0.05, sh(body, 0.85)); box(x0 + 0.1, x1 - 0.1, 1.55, 1.9, -0.015, 0.0, [34, 44, 60]); for (const x of [-0.3, 0.3]) { mpush(); mT(x, 0.2, 0.3); mRZ(1.5708); cyl(0, 0, -0.5, 0.5, 0.2, 0.2, 6, [30, 30, 36]); mpop(); } }
    else if (sk === 'minecart') { const iron = [60, 60, 68]; box(x0 + 0.02, x1 - 0.02, 0.24, 1.15, 0.05, dp - 0.05, [104, 78, 58], [66, 48, 36]); box(x0, x1, 1.1, 1.2, 0.02, dp - 0.02, iron); box(x0 + 0.06, x1 - 0.06, 0.62, 0.7, -0.012, 0.0, iron); box(x0 + 0.1, x1 - 0.1, 1.2, 1.95, 0.1, dp - 0.1, [172, 122, 62], [120, 80, 40]); sph(0, 1.3, dp / 2, w * 0.8, 0.22, 0.34, [110, 96, 86], 5, 3); const sv = [cA, cE]; setMat(1, 0.6); sph(0.18, 1.5, 0.1, 0.06, 0.06, 0.06, [255, 200, 70], 4, 2); setMat(sv[0], sv[1]); for (const x of [-w * 0.6, w * 0.6]) for (const z of [0.12, dp - 0.12]) { mpush(); mT(x, 0.16, z); mRX(1.5708); cyl(0, 0, -0.04, 0.04, 0.16, 0.16, 8, [36, 36, 42]); mpop(); } }
    else if (sk === 'timberbar') { box(x0, x0 + 0.12, 0, 1.65, 0, dp, TIMB2, TIMB); box(x1 - 0.12, x1, 0, 1.65, 0, dp, TIMB2, TIMB); box(x0, x1, 0.95, 1.65, 0, dp, TIMB); box(x0 + 0.1, x1 - 0.1, 1.0, 1.1, -0.012, 0.0, [255, 190, 90]); limb([x0 + 0.1, 0.9, dp / 2], [x0 + 0.34, 0.95, dp / 2], 0.05, TIMB2); limb([x1 - 0.1, 0.9, dp / 2], [x1 - 0.34, 0.95, dp / 2], 0.05, TIMB2); }
    else if (sk === 'icicles' || sk === 'stalactite') { const hi = sk === 'stalactite'; box(x0, x0 + 0.1, 0, 1.6, 0, dp, sh(base, 0.9)); box(x1 - 0.1, x1, 0, 1.6, 0, dp, sh(base, 0.9)); box(x0, x1, 1.38, 1.65, 0, dp, base); spikes(x0 + 0.1, x1 - 0.1, 1.4, 0.55, sh(base, 1.1), -1, dp); if (hi) glow(1.6); }
    else if (sk === 'vines') { const vc = [64, 140, 70]; box(x0, x0 + 0.1, 0, 1.6, 0, dp, [90, 64, 40]); box(x1 - 0.1, x1, 0, 1.6, 0, dp, [90, 64, 40]); box(x0, x1, 1.34, 1.6, 0, dp, vc); for (let k = 0; k < 5; k++) { const xx = x0 + 0.14 + k * (x1 - x0 - 0.28) / 4; limb([xx, 1.36, dp / 2], [xx, 1.36 - (0.3 + 0.15 * (k % 2)), dp / 2], 0.04, sh(vc, 1.15), 0.02); } }
    else { const pc = rid === 'volcano' ? [34, 28, 44] : rid === 'moon' ? [226, 226, 238] : C.wall, bc = rid === 'volcano' ? [34, 28, 44] : C.bar; box(x0, x0 + 0.12, 0, 1.6, 0, dp, pc); box(x1 - 0.12, x1, 0, 1.6, 0, dp, pc); box(x0, x1, 0.9, 1.6, 0, dp, bc); if (rid !== 'volcano') { const sv = [cA, cE]; setMat(1, 0.0); box(x0 + 0.1, x1 - 0.1, 1.1, 1.22, -0.012, 0.0, [255, 255, 255]); setMat(sv[0], sv[1]); } }
  }
  function hazardStripe(x0, x1, y0, y1, z) { const n = 6, w = (x1 - x0) / n; for (let i = 0; i < n; i += 2) box(x0 + i * w, x0 + (i + 1) * w, y0, y1, z - 0.012, z + 0.002, [30, 34, 50], [30, 34, 50]); }
  const CROSSK = { frost: 'sled', ember: 'boulder', neon: 'hover', cave: 'boulder', swamp: 'log', city: 'train', waste: 'train', forest: 'log', beach: 'ball', moon: 'train', cosmic: 'hover', glade: 'hover', volcano: 'boulder', mine: 'train' };
  function wheel(x, z, r, c) { mpush(); mT(x, r, z); mRX(1.5708); cyl(0, 0, -0.05, 0.05, r, r, 8, c); mpop(); }
  function drawCross(o, C, rid) {
    const kind = CROSSK[rid] || 'train', sv = [cA, cE], dir = o.dir;
    mpush(); roadMat(o.z, 0, 0); setMat(0.92, 0.65);                                // the warning on the road, visible long before the vehicle
    for (let i = 0; i < 12; i++) box(-1.8 + i * 0.3, -1.5 + i * 0.3, 0, 0.03, -0.9, -0.45, i & 1 ? [255, 214, 60] : [40, 30, 24], i & 1 ? [255, 214, 60] : [40, 30, 24]);
    for (let k = -1; k <= 1; k++) { const xc = k * 0.95; tri([xc - dir * 0.22, 0.05, 0.12], [xc + dir * 0.3, 0.05, 0.45], [xc - dir * 0.22, 0.05, 0.78], [255, 120, 50]); }
    if (kind === 'train') { setMat(1, 0); for (const rz of [0.18, 0.72]) box(-3.2, 3.2, 0, 0.05, rz, rz + 0.06, [176, 172, 168]); for (let k = -6; k <= 6; k++) box(k * 0.5 - 0.06, k * 0.5 + 0.06, 0, 0.03, 0.05, 0.85, [86, 60, 40]); }
    setMat(sv[0], sv[1]); mpop();
    if (Math.abs(o.x) > 20) return;
    mpush(); roadMat(o.z, o.x, 0); blob(0, 0.45, o.w * 0.65, 0.65, 0.28, 0.025);
    const n = Math.max(1, Math.round(o.w / 0.75)), roll = -o.x / 0.4;
    for (let k = 0; k < n; k++) {
      const cx = (k - (n - 1) / 2) * 0.78, c0 = C.low;
      if (kind === 'train') {
        const mine = rid === 'mine', body = mine ? [116, 84, 60] : rid === 'city' ? [92, 150, 224] : rid === 'waste' ? [150, 94, 62] : [228, 228, 240];
        if (mine) { box(cx - 0.36, cx + 0.36, 0.2, 0.7, 0.04, 0.86, body, sh(body, 0.65)); box(cx - 0.4, cx + 0.4, 0.66, 0.76, 0.02, 0.88, [60, 60, 68]); sph(cx, 0.78, 0.45, 0.34, 0.2, 0.36, [110, 96, 86], 5, 3); const sv2 = [cA, cE]; setMat(1, 0.7); sph(cx + 0.1, 0.9, 0.3, 0.06, 0.06, 0.06, [255, 200, 70], 4, 2); setMat(sv2[0], sv2[1]); }
        else { box(cx - 0.37, cx + 0.37, 0.16, 0.92, 0.04, 0.86, body, sh(body, 0.65)); box(cx - 0.3, cx + 0.3, 0.55, 0.8, -0.012, 0.0, [34, 44, 66]); box(cx - 0.37, cx + 0.37, 0.3, 0.38, -0.01, 0.0, sh(body, 0.75)); }
        for (const x of [-0.24, 0.24]) for (const z of [0.1, 0.8]) wheel(cx + x, z, 0.11, [34, 34, 40]);
        if (k < n - 1) box(cx + 0.36, cx + 0.42, 0.28, 0.34, 0.4, 0.5, [50, 50, 56]);
        if (k === (dir > 0 ? n - 1 : 0)) { const sv2 = [cA, cE]; setMat(1, 1); box(cx + dir * 0.37, cx + dir * 0.4, 0.34, 0.5, 0.2, 0.7, [255, 240, 170]); setMat(sv2[0], sv2[1]); }
      } else if (kind === 'sled') {
        box(cx - 0.36, cx + 0.36, 0.14, 0.5, 0.1, 0.8, [120, 196, 244], [80, 150, 210]); box(cx - 0.4, cx + 0.4, 0.02, 0.1, 0.06, 0.14, [50, 60, 80]); box(cx - 0.4, cx + 0.4, 0.02, 0.1, 0.76, 0.84, [50, 60, 80]); sph(cx, 0.56, 0.45, 0.3, 0.16, 0.28, [244, 250, 255], 5, 3);
      } else if (kind === 'hover') {
        const sv2 = [cA, cE]; sph(cx, 0.5, 0.45, 0.36, 0.2, 0.34, sh(C.deco2, 1.25), 6, 3); setMat(1, 1); sph(cx, 0.55, 0.45, 0.18, 0.1, 0.16, sh(C.line, 1.3), 5, 3); setMat(0.5, 1); sph(cx, 0.28, 0.45, 0.42, 0.05, 0.4, C.line, 6, 2); setMat(sv2[0], sv2[1]);
      } else if (kind === 'boulder') {
        const rc = rid === 'volcano' ? [58, 44, 48] : rid === 'ember' ? [150, 96, 66] : [138, 150, 170]; mpush(); mT(cx, 0.4, 0.45); mRZ(roll * (k & 1 ? 1 : -1)); sph(0, 0, 0, 0.4, 0.38, 0.4, rc, 6, 4); sph(0.2, 0.2, 0.12, 0.2, 0.18, 0.2, sh(rc, 1.12), 5, 3);
        if (rid === 'volcano' || rid === 'ember') { const sv2 = [cA, cE]; setMat(1, 0.9); sph(-0.1, 0.25, 0.3, 0.1, 0.07, 0.07, [255, 120, 40], 4, 2); sph(0.3, -0.1, 0.25, 0.08, 0.06, 0.06, [255, 150, 50], 4, 2); setMat(sv2[0], sv2[1]); } mpop();
      } else if (kind === 'log') {
        mpush(); mT(cx, 0.3, 0.45); mRZ(roll); mRX(1.5708); cyl(0, 0, -0.4, 0.4, 0.3, 0.3, 7, [128, 90, 58], [90, 62, 40]); box(0.26, 0.36, -0.12, 0.12, -0.06, 0.06, [96, 66, 42]); mpop();
      } else {
        mpush(); mT(cx, 0.4, 0.45); mRZ(roll); sph(0, 0, 0, 0.4, 0.4, 0.4, [240, 84, 70], 7, 5); sph(0, 0, 0, 0.41, 0.12, 0.41, [255, 255, 255], 7, 2); sph(0, 0, 0, 0.12, 0.41, 0.41, [255, 220, 70], 5, 4); mpop();
      }
    }
    mpop();
  }
  const DROPS = { frost: ['icicle', [170, 222, 250]], ember: ['rock', [150, 96, 66], [255, 110, 40]], neon: ['cube', [60, 230, 255]], cave: ['stal', [96, 128, 150]], swamp: ['log', [112, 80, 52]], city: ['crate', [196, 140, 70]], waste: ['barrel', [190, 70, 50]], forest: ['branch', [118, 84, 52]], beach: ['coco', [110, 74, 44]], glade: ['fruit', [255, 120, 190]], volcano: ['bomb', [52, 34, 32], [255, 110, 30]], moon: ['meteor', [150, 150, 164], [255, 150, 60]], cosmic: ['comet', [150, 110, 255], [120, 230, 255]], mine: ['slab', [118, 96, 80]] };
  function dropFall(rid, ang, C) {                                                  // the falling thing, around local (0, 0.45, 0.4)
    const [k, c, g] = DROPS[rid] || ['rock', C.low], sv = [cA, cE]; mpush(); mT(0, 0.5, 0.4);
    if (k === 'icicle' || k === 'stal') { cyl(0, 0, -0.75, 0.55, 0, k === 'icicle' ? 0.28 : 0.34, 5, c, sh(c, 0.8)); }
    else { mRY(ang); mRZ(ang * 0.6);
      if (k === 'rock' || k === 'bomb' || k === 'meteor') { sph(0, 0, 0, 0.42, 0.38, 0.4, c, 6, 4); sph(0.2, 0.18, 0.1, 0.2, 0.18, 0.2, sh(c, 1.15), 5, 3); if (g) { setMat(1, 0.95); sph(-0.15, 0.1, 0.34, 0.12, 0.09, 0.08, g, 4, 2); sph(0.28, -0.12, 0.25, 0.09, 0.07, 0.07, g, 4, 2); setMat(sv[0], sv[1]); } }
      else if (k === 'cube') { setMat(1, 0.8); box(-0.36, 0.36, -0.36, 0.36, -0.36, 0.36, c); setMat(sv[0], sv[1]); box(-0.2, 0.2, -0.2, 0.2, -0.37, 0.37, [20, 30, 50]); }
      else if (k === 'log') { mRX(1.5708); cyl(0, 0, -0.5, 0.5, 0.26, 0.26, 7, c, sh(c, 0.7)); }
      else if (k === 'crate') { box(-0.36, 0.36, -0.36, 0.36, -0.36, 0.36, c, sh(c, 0.6)); box(-0.38, -0.3, -0.37, 0.37, -0.37, 0.37, [120, 80, 44]); box(0.3, 0.38, -0.37, 0.37, -0.37, 0.37, [120, 80, 44]); }
      else if (k === 'barrel') { cyl(0, 0, -0.4, 0.4, 0.34, 0.34, 8, c); cyl(0, 0, -0.1, 0.1, 0.36, 0.36, 8, [50, 34, 28]); }
      else if (k === 'branch') { limb([-0.5, 0, 0], [0.5, 0.1, 0], 0.11, c, 0.07); limb([0.1, 0.05, 0], [0.3, 0.45, 0.1], 0.06, c, 0.03); sph(0.3, 0.5, 0.1, 0.22, 0.2, 0.22, [74, 140, 70], 5, 3); }
      else if (k === 'coco') { sph(0, 0, 0, 0.36, 0.36, 0.36, c, 6, 4); for (const [x, y] of [[-0.12, 0.1], [0.12, 0.1], [0, -0.1]]) sph(x, y, 0.33, 0.05, 0.05, 0.05, [30, 20, 14], 4, 2); }
      else if (k === 'fruit') { setMat(1, 0.5); sph(0, 0, 0, 0.36, 0.36, 0.36, c, 6, 4); setMat(sv[0], sv[1]); sph(0.1, 0.38, 0, 0.14, 0.05, 0.08, [90, 200, 120], 4, 2); }
      else if (k === 'slab') { box(-0.4, 0.4, -0.22, 0.22, -0.34, 0.34, c, sh(c, 0.7)); box(-0.1, 0.45, 0.2, 0.3, -0.2, 0.3, [150, 104, 64]); setMat(1, 0.6); sph(0.2, 0, 0.35, 0.06, 0.06, 0.05, [255, 200, 70], 4, 2); setMat(sv[0], sv[1]); }
      else { setMat(1, 0.9); sph(0, 0, 0, 0.38, 0.38, 0.38, c, 6, 4); setMat(sv[0], sv[1]); }
    }
    if (k === 'meteor' || k === 'comet') { setMat(0.5, 1); mpop(); mpush(); mT(0, 0.5, 0.4); cyl(0, 0, 0.2, 3.6, 0.36, 0, 6, g || c, g || c); setMat(sv[0], sv[1]); }
    mpop();
  }
  function dropPile(rid, C) {                                                       // what is left lying on the road
    const [k, c, g] = DROPS[rid] || ['rock', C.low], sv = [cA, cE];
    if (k === 'icicle') { setMat(0.95, 0.15); for (const [x, z, h] of [[-0.2, 0.3, 0.9], [0.18, 0.5, 0.7], [0, 0.4, 1.05]]) cyl(x, z, 0, h, 0.2, 0, 5, c, sh(c, 0.8)); setMat(sv[0], sv[1]); return; }
    if (k === 'crate' || k === 'slab' || k === 'cube' || k === 'barrel') { box(-0.34, 0.34, 0, 0.7, 0.1, 0.62, k === 'cube' ? sh(c, 0.5) : c, sh(c, 0.6)); box(-0.2, 0.3, 0.7, 1.05, 0.2, 0.55, sh(c, 0.85)); if (k === 'crate') box(0.2, 0.5, 0, 0.2, 0.55, 0.85, [150, 104, 60]); if (k === 'cube') { setMat(1, 0.9); box(-0.3, 0.3, 0.68, 0.74, 0.14, 0.58, c); setMat(sv[0], sv[1]); } return; }
    sph(0, 0.5, 0.4, 0.44, 0.52, 0.4, c, 6, 4); sph(-0.28, 0.25, 0.55, 0.28, 0.3, 0.28, sh(c, 1.12), 5, 3); sph(0.3, 0.22, 0.3, 0.26, 0.26, 0.26, sh(c, 0.88), 5, 3); sph(0.05, 0.95, 0.4, 0.22, 0.18, 0.2, sh(c, 1.05), 5, 3);
    if (g) { setMat(1, 0.9); sph(0.1, 0.45, 0.78, 0.1, 0.08, 0.06, g, 4, 2); sph(-0.2, 0.7, 0.7, 0.08, 0.06, 0.06, g, 4, 2); setMat(sv[0], sv[1]); }
  }
  function drawDrop(o, C, rid) {
    const sv = [cA, cE], fp = o.fp || 0, pulse = 0.5 + 0.5 * Math.sin(H.S.t * 9 + o.z);
    mpush(); roadMat(o.z, o.x, 0);
    setMat(0.2 + 0.2 * pulse + 0.25 * fp, 0.4); disc(0, 0.025, 0.4, 0.62, 0.62, 14, [255, 70, 50]);                   // red target
    setMat(0.35 + 0.45 * fp, 0); disc(0, 0.03, 0.4, 0.1 + 0.44 * fp, 0.1 + 0.44 * fp, 14, [6, 6, 10]);                      // the shadow grows as it comes down
    setMat(sv[0], sv[1]);
    if (fp < 0.02) { const hy = 2.6 + 0.1 * Math.sin(H.S.t * 5 + o.z); setMat(1, 0.85); mpush(); mT(0, hy, 0.4); mRY(H.S.t * 2); cyl(0, 0, 0, 0.26, 0.17, 0, 4, [255, 90, 50], [255, 90, 50], 0.785); mpush(); mS(1, -1, 1); cyl(0, 0, 0, 0.18, 0.17, 0, 4, [255, 160, 60], [255, 160, 60], 0.785); mpop(); mpop(); setMat(sv[0], sv[1]); }
    mpop();
    if (o.fy > 0.01) { if (o.fy < 8.5) { mpush(); roadMat(o.z, o.x, o.fy); dropFall(rid, o.fy * 1.6 + o.z, C); mpop(); } }
    else { mpush(); roadMat(o.z, o.x, 0); blob(0, 0.4, 0.75, 0.7, 0.3, 0.025); dropPile(rid, C); mpop(); }
  }
  function drawObstacle(o, C, rid) {
    const t = H.OB[o.type];
    if (o.type === 'cross') return drawCross(o, C, rid); if (o.type === 'drop') return drawDrop(o, C, rid);
    if (H.SPECIAL[o.type]) return special(o, C, t, rid);
    mpush(); roadMat(o.z, o.x, 0);
    const sk = THEME[rid] && THEME[rid][o.type];
    blob(0, t.dep / 2, t.w * 0.75, t.dep * 0.9 + 0.25, 0.3, 0.025);
    if (sk) skin(o, C, t, sk, rid);
    else {
      const w = t.w / 2, col = C[o.type];
      if (o.type === 'bar') { box(-w, -w + 0.1, 0, t.y0, 0, t.dep, C.wall); box(w - 0.1, w, 0, t.y0, 0, t.dep, C.wall); box(-w, w, t.y0, t.y1, 0, t.dep, col); hazardStripe(-w, w, t.y0 + 0.14, t.y1 - 0.14, 0); }
      else { box(-w, w, t.y0, t.y1, 0, t.dep, col); if (o.type === 'low') hazardStripe(-w, w, 0.3, 0.46, 0); else box(-w, w, 0, 0.16, -0.01, t.dep + 0.01, sh(col, 0.6)); }
    }
    marker(o, t, C);
    mpop();
  }
  function marker(o, t, C) {                                                         // so no obstacle ever hides in the scenery: a hazard strip on the road in front + a beacon above
    const w = t.w / 2, sv = [cA, cE]; setMat(1, 0.85);
    const n = 6, sw = (w * 2) / n, tp = o.type === 'low' ? 0.9 : 0.8;
    for (let i = 0; i < n; i++) box(-w + i * sw, -w + (i + 1) * sw, 0.0, 0.035, -tp, -0.15, i & 1 ? [255, 214, 60] : [255, 80, 50], i & 1 ? [255, 214, 60] : [255, 80, 50]);
    if (o.type !== 'pit') { const hy = (o.type === 'bar' ? t.y1 : Math.max(t.y1, 0.9)) + 0.45 + 0.08 * Math.sin(H.S.t * 5 + o.z); mpush(); mT(0, hy, t.dep / 2); mRY(H.S.t * 2); cyl(0, 0, 0, 0.26, 0.17, 0, 4, [255, 90, 50], [255, 90, 50], 0.785); mpush(); mS(1, -1, 1); cyl(0, 0, 0, 0.18, 0.17, 0, 4, [255, 160, 60], [255, 160, 60], 0.785); mpop(); mpop(); }
    setMat(sv[0], sv[1]);
  }
  function special(o, C, t, rid) {
    const w = t.w / 2; mpush(); roadMat(o.z, o.x, 0);
    if (o.type === 'pit') {
      const sv = [cA, cE];
      if (rid === 'cosmic' || rid === 'moon') { const bh = rid === 'cosmic'; setMat(1, 0); disc(0, 0.04, 1.2, 0.95, 1.5, 14, bh ? [190, 110, 255] : [200, 200, 216]); disc(0, 0.045, 1.2, 0.75, 1.25, 14, bh ? [255, 170, 90] : [70, 70, 84]); disc(0, 0.05, 1.2, 0.6, 1.0, 14, [4, 2, 12]); setMat(1, bh ? 0.5 : 0); }
      else { setMat(1, 0); box(-w - 0.08, w + 0.08, 0, 0.045, -0.12, t.dep + 0.12, sh(C.bar, 0.8)); box(-w, w, 0.045, 0.06, 0, t.dep, [8, 10, 18], [8, 10, 18]); for (let k = 0; k < 4; k++) box(-w + k * w / 2, -w + k * w / 2 + w / 4, 0.045, 0.062, -0.12, 0, [24, 28, 44]); }
      setMat(sv[0], sv[1]);
    } else if (o.type === 'ramp') {
      blob(0, 1.1, 0.8, 1.4, 0.25); wedge(-w, w, 0.95, 0, t.dep, [255, 205, 70]);
      const sv = [cA, cE]; setMat(1, 0.5); for (let k = 0; k < 3; k++) { const za = 0.35 + k * 0.6, ya = 0.95 * za / t.dep + 0.02; box(-w + 0.1, w - 0.1, ya, ya + 0.04, za, za + 0.2, [255, 255, 255]); } setMat(sv[0], sv[1]);
    } else if (o.type === 'boost') {
      const sv = [cA, cE]; setMat(1, 0.55); box(-w, w, 0, 0.03, 0, t.dep, [40, 190, 255], [40, 190, 255]); box(-w, -w + 0.06, 0.03, 0.06, 0, t.dep, [190, 244, 255]); box(w - 0.06, w, 0.03, 0.06, 0, t.dep, [190, 244, 255]);
      for (let k = 0; k < 3; k++) { const f = (H.S.t * 1.6 + k / 3) % 1, za = f * (t.dep - 0.8); setMat(1, 1); tri([-w + 0.1, 0.07, za], [0, 0.07, za + 0.6], [0, 0.07, za + 0.25], [255, 255, 255]); tri([w - 0.1, 0.07, za], [0, 0.07, za + 0.25], [0, 0.07, za + 0.6], [255, 255, 255]); }
      setMat(sv[0], sv[1]);
    } else if (o.type === 'gate') {
      const on = H.gateOn(o), locked = o.z - H.S.dist < H.gateLock(), scan = ((H.S.t * 5 + o.lane * 1.7) % 2) < 1, tt = H.S.t;
      blob(0, 0.15, w * 1.1, 0.5, 0.25);
      box(-w - 0.02, -w + 0.1, 0, 2.1, 0, 0.3, C.wall); box(w - 0.1, w + 0.02, 0, 2.1, 0, 0.3, C.wall); box(-w, w, 2.0, 2.15, 0, 0.3, C.wall);
      const sv = [cA, cE]; setMat(1, 1);
      const bars = (col, a) => { setMat(a, 1); for (let k = 0; k < 5; k++) { const y = 0.25 + k * 0.38; box(-w + 0.1, w - 0.1, y, y + 0.07, 0.1, 0.18, col, col); } };
      if (!locked) bars([255, 190, 60], scan ? 0.95 : 0.4);
      else if (on) { bars([255, 70, 100], 0.98); setMat(0.25, 1); box(-w + 0.1, w - 0.1, 0.05, 2.0, 0.12, 0.16, [255, 70, 100], [255, 70, 100]); }
      else { setMat(1, 1); const g = [80, 230, 140], pu = 0.55 + 0.35 * Math.sin(tt * 8); for (let k = 0; k < 3; k++) { const y = 0.5 + k * 0.45; setMat(pu, 1); tri([-0.3, y + 0.2, 0.15], [0, y, 0.15], [0, y + 0.12, 0.15], g); tri([0.3, y + 0.2, 0.15], [0, y + 0.12, 0.15], [0, y, 0.15], g); tri([-0.3, y + 0.2, 0.15], [0, y + 0.12, 0.15], [-0.3, y + 0.32, 0.15], g); tri([0.3, y + 0.2, 0.15], [0.3, y + 0.32, 0.15], [0, y + 0.12, 0.15], g); } }
      setMat(sv[0], sv[1]);
    } else {                                                                      // slider: a wall sweeping across the lanes
      blob(0, t.dep / 2, 1.2, t.dep + 0.3, 0.28);
      if (rid === 'moon') { box(-w + 0.05, -w + 0.27, 0, 0.45, 0, t.dep, [40, 42, 54]); box(w - 0.27, w - 0.05, 0, 0.45, 0, t.dep, [40, 42, 54]); box(-w, w, 0.4, 1.25, 0, t.dep, [214, 218, 232]); box(-w + 0.12, w - 0.12, 1.25, 1.75, 0.05, t.dep - 0.05, [190, 196, 214]); const sv = [cA, cE]; setMat(1, 1); box(-0.2, 0.2, 1.38, 1.62, -0.02, 0.0, [60, 120, 255]); setMat(sv[0], sv[1]); }
      else if (rid === 'cosmic') { box(-w, w, 0.5, 1.45, 0, t.dep, [130, 100, 255]); box(-w + 0.15, w - 0.15, 1.45, 1.9, 0.05, t.dep - 0.05, [122, 230, 255]); const sv = [cA, cE]; setMat(1, 1); box(-w + 0.22, -w + 0.38, 0.1, 0.5, 0.1, 0.4, [255, 160, 70]); box(w - 0.38, w - 0.22, 0.1, 0.5, 0.1, 0.4, [255, 160, 70]); setMat(sv[0], sv[1]); }
      else { box(-w, w, 0, 2.0, 0, t.dep, C.bar); box(-w, w, 0, 0.18, -0.01, t.dep + 0.01, C.wall); for (let k = 0; k < 3; k++) box(-w + 0.05, w - 0.05, 0.5 + k * 0.5, 0.64 + k * 0.5, -0.012, 0.002, [255, 255, 255]); }
    }
    if (o.type === 'pit' || o.type === 'slider') marker(o, t, C);
    mpop();
  }
  function drawCoinReal(c) {                                                       // a coin = a short cylinder whose axis is x (spins about y)
    const s = H.S, ang = s.t * 3.4 + c.z * 0.7; mpush(); roadMat(c.z, c.x, 0);
    const hh = clamp(1 - c.y * 0.28, 0.25, 1); blob(0, 0, 0.34 * hh, 0.3 * hh, 0.26 * hh, 0.025);
    mT(0, c.y, 0); mRY(ang); mRZ(1.5708); const sv = [cA, cE]; setMat(1, 0.62);
    cyl(0, 0, -0.04, 0.04, 0.34, 0.34, 10, [255, 200, 40], [255, 200, 40], 0);
    setMat(1, 0.5); cyl(0, 0, 0.04, 0.052, 0.24, 0.24, 10, [244, 168, 20], [244, 168, 20], 0); cyl(0, 0, -0.052, -0.04, 0.24, 0.24, 10, [244, 168, 20], [244, 168, 20], 0);
    setMat(sv[0], sv[1]); mpop();
  }
  const GLYPH = { magnet: 1, x2: 1, boots: 1, dash: 1, shield: 1 };
  function drawPick(p, C) {
    const s = H.S, col = ({ sled: [255, 107, 74], wings: [120, 200, 255], car: [255, 205, 60], ride: H.RIDE_COL[H.gearTier(2)] })[p.type] || (H.POW[p.type] && H.POW[p.type].col) || [255, 255, 255];
    mpush(); roadMat(p.z, p.x, 0); blob(0, 0, 0.42, 0.3, 0.25, 0.025); mT(0, 0.85 + 0.12 * Math.sin(s.t * 3 + p.z), 0);
    const sv = [cA, cE]; setMat(0.55, 0.7); sph(0, 0, 0, 0.62, 0.62, 0.62, col, 8, 5); setMat(1, 0.5); sph(0, 0, 0, 0.5, 0.5, 0.5, col, 7, 4);
    setMat(1, 1); const W = [255, 255, 255]; mT(0, 0, -0.52); mS(1.2, 1.2, 0.2);
    if (p.type === 'magnet') { box(-0.24, -0.14, -0.2, 0.12, -0.07, 0.07, W); box(0.14, 0.24, -0.2, 0.12, -0.07, 0.07, W); box(-0.24, 0.24, 0.12, 0.22, -0.07, 0.07, W); }
    else if (p.type === 'dash') { box(-0.06, 0.2, 0.0, 0.3, -0.06, 0.06, W); box(-0.2, 0.06, -0.3, 0.0, -0.06, 0.06, W); }
    else if (p.type === 'wings') { for (const sd of [-1, 1]) tri([sd * 0.05, 0, 0], [sd * 0.34, 0.22, 0], [sd * 0.3, -0.12, 0], W, W, W); }
    else if (p.type === 'sled') box(-0.3, 0.3, -0.12, 0.0, -0.12, 0.12, W);
    else if (p.type === 'car') { box(-0.3, 0.3, -0.12, 0.04, -0.08, 0.08, W); box(-0.14, 0.14, 0.04, 0.16, -0.08, 0.08, W); }
    else cyl(0, 0, -0.14, 0.14, 0.2, 0.0, 6, W);
    setMat(sv[0], sv[1]); mpop();
  }
  function drawTok(t) {
    const s = H.S, col = t.type === 'gem' ? [60, 230, 140] : H.TOKN[t.realm][2]; mpush(); roadMat(t.z, t.x, 0); blob(0, 0, 0.3, 0.22, 0.2, 0.025);
    mT(0, (t.y || 0.8) + 0.1 * Math.sin(s.t * 3 + t.z) + 0.1, 0); mRY(s.t * 2.5 + t.z); const sv = [cA, cE]; setMat(1, 0.55);
    cyl(0, 0, 0, 0.48, 0.3, 0, 4, col, sh(col, 0.8), 0.785); mpush(); mS(1, -1, 1); cyl(0, 0, 0, 0.5, 0.3, 0, 4, sh(col, 0.9), sh(col, 0.7), 0.785); mpop();
    setMat(sv[0], sv[1]); mpop();
  }
  function drawCloud(c) {
    const s = H.S, f = Math.pow(Math.max(0, Math.sin(s.t * 7 + c.ph)), 6); mpush(); roadMat(c.z, c.x, 0); blob(0, 0, 0.9, 0.5, 0.2, 0.025); mT(0, c.y, 0);
    const dk = sh([58, 62, 82], 1 + f * 0.9), lg = sh([96, 102, 130], 1 + f * 0.7);
    for (const [px, py, r] of [[-0.7, 0, 0.45], [-0.25, 0.25, 0.6], [0.3, 0.2, 0.55], [0.75, -0.02, 0.42], [0.05, -0.1, 0.55]]) { sph(px, py, 0, r, r * 0.8, r, dk, 6, 3); sph(px, py + 0.1, 0, r * 0.6, r * 0.5, r * 0.6, lg, 5, 3); }
    if (f > 0.03) { const sv = [cA, cE]; setMat(f, 1); sph(0, -0.2, 0, 0.7, 0.3, 0.6, [255, 240, 150], 6, 3); box(-0.05, 0.05, -1.3, -0.3, -0.02, 0.02, [255, 255, 220]); setMat(sv[0], sv[1]); }
    mpop();
  }
  function drawFinish(C) {
    const z = H.S.len; mpush(); roadMat(z, 0, 0);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) { const c = (i + r) & 1 ? [30, 30, 40] : [245, 245, 245], xa = -1.5 + i * 0.25; box(xa, xa + 0.25, 0, 0.02, r * 0.8, r * 0.8 + 0.8, c, c); }
    box(-1.85, -1.65, 0, 2.7, 0, 0.3, [230, 60, 60]); box(1.65, 1.85, 0, 2.7, 0, 0.3, [230, 60, 60]); box(-1.85, 1.85, 2.3, 2.8, 0, 0.3, [245, 245, 245]);
    for (let i = 0; i < 14; i++) for (let r = 0; r < 2; r++) if ((i + r) & 1) { const xa = -1.85 + i * 3.7 / 14; box(xa, xa + 3.7 / 14, 2.3 + r * 0.25, 2.55 + r * 0.25, -0.012, 0.0, [30, 30, 40], [30, 30, 40]); }
    mpop();
  }
  const WOODC = [150, 104, 64], WOOD2 = [118, 80, 48];
  function drawLauncher(type, st) {
    mpush(); roadMat(0.6, 0, 0);
    if (type === 'sling') { box(-1.05, -0.88, 0, 1.55, 0, 0.22, WOODC); box(0.88, 1.05, 0, 1.55, 0, 0.22, WOODC); box(-1.2, -0.88, 1.55, 1.78, 0, 0.22, WOOD2); box(0.88, 1.2, 1.55, 1.78, 0, 0.22, WOOD2); const y = st.t < 0.6 ? 1.15 - 0.65 * Math.min(1, st.t / 0.5) : 1.15; box(-0.9, 0.9, y, y + 0.07, 0.05, 0.12, [70, 48, 36]); }
    else { box(-1.15, 1.15, 0, 0.28, -0.6, 0.9, WOOD2); box(-1.1, -0.92, 0.28, 1.5, -0.1, 0.3, WOODC); box(0.92, 1.1, 0.28, 1.5, -0.1, 0.3, WOODC); box(-1.05, 1.05, 1.45, 1.6, -0.05, 0.25, WOODC); if (st.t < 0.6) { box(-0.12, 0.12, 0.35, 0.6, -1.1, 0.2, WOODC); box(-0.3, 0.3, 0.35, 0.65, -1.3, -0.9, WOOD2); } else { box(-0.12, 0.12, 0.4, 2.7, 0.05, 0.3, WOODC); box(-0.3, 0.3, 2.5, 2.75, 0, 0.45, WOOD2); } }
    mpop();
  }
  function drawBGate(b, C) {
    const st = H.BSTYLE[b.style], A = H.REALMS[b.a].rgb, Bc = H.REALMS[b.b].rgb; mpush(); roadMat(b.e, 0, 0);
    for (const sd of [-1, 1]) { const xa = sd < 0 ? -2.45 : 1.95, xb = sd < 0 ? -1.95 : 2.45; box(xa, xb, 0, 3.6, 0, 0.6, st.ground); }
    box(-2.5, 0, 3.4, 3.7, 0, 0.6, A.deco2); box(0, 2.5, 3.4, 3.7, 0, 0.6, Bc.deco2); const sv = [cA, cE]; setMat(1, 0.8); box(-2, 2, 3.25, 3.4, 0.15, 0.25, st.glow, st.glow); setMat(sv[0], sv[1]); mpop();
  }


  /* ---------- runner body: smoothed pose state, two-bone IK, gait, dust ---------- */
  const PL = { air: 0, sl: 0, t: 0, dt: 0, step: [0, 0], land: false };
  function plUpdate(S, airT, slT) {
    const dt = clamp(S.t - PL.t, 0, 0.05); PL.dt = dt; PL.t = S.t; const k = 1 - Math.exp(-dt * 13);
    PL.air += (airT - PL.air) * k; PL.sl += (slT - PL.sl) * k;
  }
  function ik(A, B, l1, l2, pole) {
    let dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], d = Math.hypot(dx, dy, dz) || 1e-6; d = Math.min(d, l1 + l2 - 1e-3);
    const u = [dx / Math.hypot(dx, dy, dz) || 0, dy / Math.hypot(dx, dy, dz) || 0, dz / Math.hypot(dx, dy, dz) || 0], a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const pd = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2]; let px = pole[0] - u[0] * pd, py = pole[1] - u[1] * pd, pz = pole[2] - u[2] * pd; const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    return [A[0] + u[0] * a + px * hh, A[1] + u[1] * a + py * hh, A[2] + u[2] * a + pz * hh];
  }
  const lerpA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function blendPose(a, b, t) { if (t < 0.002) return a; return { hip: a.hip + (b.hip - a.hip) * t, lean: a.lean + (b.lean - a.lean) * t, twist: a.twist * (1 - t) + b.twist * t, fL: lerpA(a.fL, b.fL, t), fR: lerpA(a.fR, b.fR, t), hL: lerpA(a.hL, b.hL, t), hR: lerpA(a.hR, b.hR, t) }; }
  function poseRun(ph) {                                                         // a proper stride: swing leg lifts and reaches, stance leg pushes back
    const o = { hip: 0.475 + 0.03 * Math.cos(2 * ph), lean: 0.16, twist: 0.16 * Math.sin(ph) };
    for (const sd of [-1, 1]) {
      const th = ph + (sd > 0 ? 0 : Math.PI), ta = th + Math.PI, lift = Math.pow(Math.max(0, Math.cos(th)), 1.3) * 0.22;
      const foot = [sd * 0.085, 0.05 + lift, 0.3 * Math.sin(th) - 0.02 * Math.cos(2 * th)], hand = [sd * 0.25, 0.04 + 0.07 * Math.max(0, Math.cos(ta)), 0.34 * Math.sin(ta) + 0.06];
      if (sd < 0) { o.fL = foot; o.hL = hand; } else { o.fR = foot; o.hR = hand; }
    }
    return o;
  }
  function poseAir(S) { const f = clamp(-S.vy / 9, 0, 1), up = clamp(S.vy / 9, 0, 1); return { hip: 0.56, lean: 0.1 - 0.04 * f, twist: 0, fL: [-0.085, 0.3 - 0.06 * f, 0.4], fR: [0.085, 0.15 + 0.05 * up, -0.24], hL: [-0.3 - 0.1 * f, 0.5 + 0.06 * up, 0.32], hR: [0.3 + 0.1 * f, 0.3 + 0.1 * up, -0.2] }; }
  function poseSlide() { return { hip: 0.2, lean: -1.05, twist: 0, fL: [-0.1, 0.12, 0.85], fR: [0.1, 0.12, 0.85], hL: [-0.17, 0.0, 0.3], hR: [0.17, 0.0, 0.3] }; }
  /* dust: puffs thrown up at every footfall, a burst on landing, a spray while sliding. They live in road coordinates, so the runner leaves them behind. */
  const DUST = R3D.dust = [];
  function puff(z, x, y, vx, vy, vz, life, r) { if (DUST.length < 90) DUST.push({ z, x, y, vx, vy, vz, life, age: 0, r }); }
  R3D.puff = puff;
  function footDust(S, ph, pz) {
    if (PL.dt <= 0) return;
    const gnd = S.py < 0.08 && !S.veh;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, n = Math.floor((ph + (sd > 0 ? 0 : Math.PI) - Math.PI / 2) / (2 * Math.PI));
      if (n !== PL.step[i]) { PL.step[i] = n; if (gnd && PL.sl < 0.5 && S.vel > 3) { const q = clamp(S.vel / 22, 0.4, 1.2); for (let k = 0; k < 4; k++) puff(S.dist + 0.12, S.px + sd * 0.09 + (Math.random() - 0.5) * 0.12, 0.05, (Math.random() - 0.5) * 0.9, 0.45 + Math.random() * 0.6, -0.4 - Math.random() * 0.8, 0.5 + Math.random() * 0.3, 0.11 * q); } }
    }
    if (gnd && PL.sl > 0.5 && S.vel > 3 && Math.random() < PL.dt * 40) puff(S.dist + 0.5, S.px + (Math.random() - 0.5) * 0.4, 0.06, (Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 0.6, -0.8 - Math.random(), 0.5, 0.17);
    if (PL.land) { PL.land = false; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; puff(S.dist + 0.1, S.px + Math.cos(a) * 0.15, 0.05, Math.cos(a) * 1.6, 0.4 + Math.random() * 0.4, Math.sin(a) * 1.4 - 0.3, 0.6, 0.18); } }
  }
  function drawDust(C, rid) {
    const dt = PL.dt, glow = { neon: 1, cave: 1, cosmic: 1, volcano: 1 }[rid] ? 0.8 : 0.6, col = glow ? sh(C.line, 1.15) : mixc(C.s1, [255, 255, 255], 0.62);
    for (let i = DUST.length - 1; i >= 0; i--) {
      const p = DUST[i]; p.age += dt; if (p.age >= p.life) { DUST.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy *= 1 - dt * 2; p.vx *= 1 - dt * 2.5;
      const t = p.age / p.life, r = p.r * (1 + t * 2.6), sv = [cA, cE]; setMat(clamp(0.8 * (1 - t) * (1 - t * 0.3), 0, 1), glow);
      mpush(); roadMat(p.z, p.x, p.y); sph(0, 0, 0, r, r * 0.8, r, col, 6, 4, col); mpop(); setMat(sv[0], sv[1]);
    }
  }


  /* ---------- the air: drifting snow, embers, spores, fireflies... they hang in the world, so you run through them ---------- */
  const AMB = [], AK = {
    frost: { n: 34, c: [255, 255, 255], e: 0.5, vy: -0.7, vx: 0.4, r: 0.05 }, ember: { n: 26, c: [255, 150, 60], e: 1, vy: 0.9, vx: 0.4, r: 0.04 }, neon: { n: 30, c: null, e: 1, vy: 0.15, vx: 0.2, r: 0.05 },
    cave: { n: 28, c: [120, 255, 210], e: 1, vy: 0.2, vx: 0.1, r: 0.045 }, swamp: { n: 26, c: [230, 255, 120], e: 1, vy: 0.1, vx: 0.15, r: 0.05, blink: 1 }, city: { n: 18, c: [255, 255, 240], e: 0.4, vy: 0.1, vx: 0.5, r: 0.03 },
    waste: { n: 26, c: [210, 170, 120], e: 0.3, vy: 0.1, vx: 1.6, r: 0.05 }, forest: { n: 26, c: [255, 240, 150], e: 1, vy: 0.1, vx: 0.2, r: 0.045, blink: 1 }, beach: { n: 18, c: [255, 255, 255], e: 0.6, vy: 0.2, vx: 0.5, r: 0.04 },
    moon: { n: 14, c: [220, 220, 240], e: 0.5, vy: 0.05, vx: 0.1, r: 0.03 }, cosmic: { n: 32, c: [190, 150, 255], e: 1, vy: 0.1, vx: 0.2, r: 0.05 }, glade: { n: 30, c: [255, 170, 230], e: 1, vy: 0.25, vx: 0.2, r: 0.05 }, volcano: { n: 30, c: [255, 120, 50], e: 1, vy: 0.8, vx: 0.4, r: 0.045 }, mine: { n: 30, c: [255, 196, 120], e: 0.8, vy: 0.04, vx: 0.15, r: 0.03 }
  };
  function ambient(C, RM, P) {
    const k = AK[RM.id]; if (!k) return; const dt = PL.dt, S = H.S;
    for (let i = AMB.length - 1; i >= 0; i--) { const p = AMB[i]; p.age += dt; p.x += (k.vx * 0.5 + Math.sin(S.t * 0.8 + p.ph) * 0.3) * dt; p.y += (k.vy + Math.sin(S.t * 1.1 + p.ph * 2) * 0.15) * dt; if (p.age > p.life || p.z < P - 4 || p.y > 8 || p.y < -0.5) AMB.splice(i, 1); }
    let tries = 0; while (AMB.length < k.n && tries++ < 12) AMB.push({ z: P + 4 + Math.random() * 62, x: (Math.random() - 0.5) * 22, y: Math.random() * 5.5, ph: Math.random() * 6.28, age: 0, life: 6 + Math.random() * 6 });
    for (const p of AMB) {
      const f = Math.min(1, p.age * 1.5, (p.life - p.age) * 1.5), bl = k.blink ? 0.45 + 0.55 * Math.max(0, Math.sin(S.t * 3 + p.ph * 3)) : 1, col = k.c || (p.ph > 3.14 ? sh(C.line, 1.2) : [255, 90, 220]), sv = [cA, cE];
      setMat(clamp(f * bl * 0.9, 0, 1), k.e); mpush(); roadMat(p.z, p.x, p.y); sph(0, 0, 0, k.r, k.r, k.r, col, 4, 2, col); mpop(); setMat(sv[0], sv[1]);
    }
  }

  /* ---------- the player ---------- */
  function drawPlayer(C) {
    const S = H.S, CFG = H.CFG; if (S.grace > 0 && Math.floor(S.t * 16) % 2) return;
    const wu = (S.start && !S.start.done && (S.start.type === 'sling' || S.start.type === 'cata') && S.start.t < 0.6) ? Math.min(1, S.start.t / 0.5) : 0;
    const y = S.py + 0.5 * wu, st = S.start && !S.start.done ? S.start : null, sliding = S.slide > 0, vt = S.veh ? S.veh.type : null;
    const oc = H.eqItem('outfit').c, jacket = oc[0], hat = oc[1], pants = oc[2], skin = [244, 199, 161], boot = [46, 46, 56], scarf = [200, 80, 70];
    mpush(); mT(S.px - H.camX, y - H.camH + 0, CFG.playerD - 0.55 * wu);
    const bk = S.bank || 0; mT(0, 0.5, 0); mRZ(-bk * 0.9); mT(0, -0.5, 0);
    const wasAir = PL.air > 0.5; plUpdate(S, (S.py > 0.12 && vt !== 'wings') ? 1 : 0, (sliding && !vt) ? 1 : 0); if (wasAir && S.py <= 0.12 && PL.dt > 0) PL.land = true;
    const sq = 1 - 0.22 * S.squash;
    blob(0, 0, 0.5 * clamp(1 - S.py * 0.2, 0.5, 1), 0.38, 0.32 * clamp(1 - S.py * 0.3, 0.3, 1), -y + 0.025);
    mpush(); mS(1, sq, 1);
    const torso = (hipY, shY, lean) => {
      box(-0.12, 0.12, shY - 0.4, shY - 0.05, -0.2 - lean + 0.06, -0.08 - lean + 0.06, sh(hat, 0.8));                         // backpack
      mpush(); mT(0, hipY, 0); mS(1, 1, 0.72); cyl(0, 0, 0, shY - hipY, 0.17, 0.24, 6, jacket, sh(jacket, 0.78)); mpop();
      limb([-0.14, hipY + 0.03, 0], [0.14, hipY + 0.03, 0], 0.05, pants);
    };
    const head = (hy, lean, z0) => {
      const zz = (z0 || 0) - (lean || 0);
      sph(0, hy, zz, 0.135, 0.135, 0.135, skin, 6, 4); sph(0, hy + 0.02, zz - 0.005, 0.15, 0.13, 0.15, hat, 7, 3); cyl(0, zz, hy - 0.0, hy + 0.05, 0.155, 0.15, 8, sh(hat, 0.78)); sph(0, hy + 0.19, zz, 0.045, 0.045, 0.045, sh(hat, 1.15), 4, 2);
      limb([-0.1, hy - 0.14, zz - 0.02], [0.1, hy - 0.14, zz - 0.02], 0.045, scarf);
    };
    const ph = S.dist * 1.15, sw = Math.sin(ph), air = S.py > 0.15 && vt !== 'wings';
    if (vt === 'wings') {
      const wi = S.wingIt || H.eqItem('wings'), wc = wi.c, fl = Math.sin(S.t * 9), sh0 = 0.8;
      const svw = [cA, cE]; setMat(1, 0.4);
      for (const sd of [-1, 1]) {
        mpush(); mT(sd * 0.1, sh0, 0.05); mRZ(-sd * (0.2 + 0.55 * fl));
        for (let i = 0; i < 7; i++) { const a = -0.2 + i * 0.17, L = 0.85 + 0.55 * Math.sin(i / 6 * 2.4 + 0.3), wd = 0.12, dx = Math.cos(a) * sd, dy = Math.sin(a), cc = wc[i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 2]; const mid = [dx * L * 0.5 - dy * wd * sd, dy * L * 0.5 + dx * sd * wd, -0.01 * i], mid2 = [dx * L * 0.5 + dy * wd * sd, dy * L * 0.5 - dx * sd * wd, -0.01 * i], tip = [dx * L, dy * L, -0.01 * i]; quad([0, 0, -0.01 * i], mid, tip, mid2, sh(cc, 0.82), sh(cc, 1), sh(cc, 0.94), sh(cc, 1)); }
        mpop();
      }
      setMat(svw[0], svw[1]);
      for (const sd of [-1, 1]) { limb([sd * 0.07, 0.5, 0.1], [sd * 0.08, 0.12 + 0.05 * fl * sd, 0.7], 0.12, pants); sph(sd * 0.08, 0.1 + 0.05 * fl * sd, 0.75, 0.075, 0.075, 0.075, boot, 5, 3); }
      torso(0.5, sh0, 0.12); head(sh0 + 0.17, 0.2);
      for (const sd of [-1, 1]) { limb([sd * 0.2, sh0 - 0.03, -0.1], [sd * 0.34, sh0 - 0.15 + 0.06 * fl, -0.1], 0.08, jacket); sph(sd * 0.35, sh0 - 0.16 + 0.06 * fl, -0.1, 0.055, 0.055, 0.055, hat, 5, 3); }
    } else if (vt === 'sled' || vt === 'car') {
      const car = vt === 'car', it = H.eqItem('sled'), st2 = car ? (S.veh.ride ? H.RIDE_STYLE[S.veh.tier] : 'buggy') : (it.style || 'classic'), sc = car && S.veh.ride ? H.RIDE_COL[S.veh.tier] : it.c[0];
      const sd0 = H.SLEDS[st2] || H.SLEDS.classic, lift = sd0.lift, stand = !!sd0.stand, base = lift;
      mpush(); if (car) {
        box(-0.5, 0.5, 0.18, 0.55, -0.9, 1.1, sc, sh(sc, 0.7)); box(-0.4, 0.4, 0.55, 0.75, 0.0, 0.6, sh(sc, 0.9)); box(-0.3, 0.3, 0.55, 0.7, 0.62, 0.64, [150, 200, 230]);
        for (const [x, z] of [[-0.52, -0.55], [0.52, -0.55], [-0.52, 0.65], [0.52, 0.65]]) { mpush(); mT(x, 0.22, z); mRZ(1.5708); cyl(0, 0, -0.09, 0.09, 0.24, 0.24, 8, [30, 30, 36]); mpop(); }
      } else {
        for (const sx of [-1, 1]) { box(sx * 0.28 - 0.035, sx * 0.28 + 0.035, 0, 0.07, -0.72, 0.9, [56, 62, 76]); box(sx * 0.28 - 0.03, sx * 0.28 + 0.03, 0.07, 0.17, -0.5, -0.4, [56, 62, 76]); box(sx * 0.28 - 0.03, sx * 0.28 + 0.03, 0.07, 0.17, 0.4, 0.5, [56, 62, 76]); }
        box(-0.4, 0.4, 0.15, 0.24, -0.62, 0.7, sc, sh(sc, 0.6)); wedge2(sc);
      }
      mpop();
      if (stand) { const sw3 = Math.sin(S.t * 3) * 0.03; for (const sd of [-1, 1]) { const k0 = [sd * 0.17, base + 0.24, 0.1], f0 = [sd * 0.15, base + 0.02, sd * 0.32 + 0.1]; limb([sd * 0.07, base + 0.42, 0], k0, 0.1, pants); limb(k0, f0, 0.085, pants); sph(f0[0], f0[1], f0[2], 0.07, 0.07, 0.07, boot, 5, 3); } torso(base + 0.4, base + 0.84, 0.16); head(base + 1.0, 0.24); for (const sd of [-1, 1]) { limb([sd * 0.2, base + 0.78, -0.12], [sd * 0.5, base + 0.6 + sw3 * sd, -0.06], 0.07, jacket); sph(sd * 0.53, base + 0.58 + sw3 * sd, -0.05, 0.05, 0.05, 0.05, hat, 5, 3); } }
      else if (sliding && !car) { torso(base + 0.04, base + 0.36, -0.15); head(base + 0.52, -0.15); }
      else {
        if (!car) for (const sd of [-1, 1]) { limb([sd * 0.09, base + 0.12, 0], [sd * 0.12, base + 0.1, 0.55], 0.09, pants); sph(sd * 0.12, base + 0.09, 0.6, 0.07, 0.07, 0.07, boot, 5, 3); }
        torso(base + 0.1, base + 0.58, 0.1); head(base + 0.76, 0.12);
        for (const sd of [-1, 1]) { limb([sd * 0.19, base + 0.5, -0.08], [sd * 0.16, base + 0.28, 0.38], 0.07, jacket); sph(sd * 0.15, base + 0.26, 0.42, 0.05, 0.05, 0.05, hat, 5, 3); }
      }
    } else {
      const pz = blendPose(blendPose(poseRun(ph), poseAir(S), PL.air), poseSlide(), PL.sl);
      for (const sd of [-1, 1]) {
        const F = sd < 0 ? pz.fL : pz.fR, Hp = [sd * 0.07, pz.hip - 0.02, 0], K = ik(Hp, F, 0.27, 0.27, [0, 0, 1]);
        limb(Hp, K, 0.1, pants, 0.09); limb(K, F, 0.085, pants, 0.075); sph(F[0], F[1] + 0.01, F[2] + 0.05, 0.075, 0.07, 0.115, boot, 5, 3);
      }
      mpush(); mT(0, pz.hip, 0); mRX(pz.lean); mRY(pz.twist);
      box(-0.12, 0.12, 0.05, 0.38, -0.2, -0.09, sh(hat, 0.8));
      mpush(); mS(1, 1, 0.72); cyl(0, 0, 0, 0.42, 0.17, 0.24, 6, jacket, sh(jacket, 0.78)); mpop();
      limb([-0.14, 0.03, 0], [0.14, 0.03, 0], 0.05, pants);
      mpush(); mT(0, 0.42, 0); mRY(-pz.twist * 0.8); mRX(-pz.lean * 0.55 + 0.05);
      sph(0, 0.19, 0, 0.135, 0.135, 0.135, skin, 6, 4); sph(0, 0.21, -0.005, 0.15, 0.13, 0.15, hat, 7, 3); cyl(0, 0, 0.17, 0.22, 0.155, 0.15, 8, sh(hat, 0.78)); sph(0, 0.38, 0, 0.045, 0.045, 0.045, sh(hat, 1.15), 4, 2);
      limb([-0.1, 0.05, -0.02], [0.1, 0.05, -0.02], 0.045, scarf);
      mpop();
      for (const sd of [-1, 1]) {
        const Sh = [sd * 0.19, 0.38, 0], Hd = sd < 0 ? pz.hL : pz.hR, E = ik(Sh, Hd, 0.2, 0.2, [sd * 0.5, -0.1, -0.9]);
        limb(Sh, E, 0.075, jacket, 0.065); limb(E, Hd, 0.065, jacket, 0.06); sph(Hd[0], Hd[1], Hd[2], 0.055, 0.055, 0.055, hat, 5, 3);
      }
      mpop();
      footDust(S, ph, pz);
    }
    mpop();
    if (st && st.type === 'rocket') { const fl = 0.55 + 0.25 * Math.sin(S.t * 45), fade = clamp(1 - st.t / 2.4, 0.2, 1), sv = [cA, cE]; setMat(1, 1); cyl(0, 0.0, -fl * fade * 1.6, 0.1, 0, 0.26, 6, [255, 120, 30]); cyl(0, 0.0, -fl * fade, 0.1, 0, 0.14, 6, [255, 235, 120]); setMat(sv[0], sv[1]); }
    if (st && st.type === 'chute') { const cols = [[232, 73, 59], [255, 255, 255]]; mpush(); mT(0, 2.8, 0); for (let i = 0; i < 8; i++) { const a0 = i / 8 * 6.2832, a1 = (i + 1) / 8 * 6.2832, c = cols[i & 1]; tri([0, 0.6, 0], [Math.cos(a1) * 1.1, 0, Math.sin(a1) * 1.1], [Math.cos(a0) * 1.1, 0, Math.sin(a0) * 1.1], c, sh(c, 0.85), sh(c, 0.85), [0, -3, 0]); limb([Math.cos(a0) * 1.1, 0, Math.sin(a0) * 1.1], [0, -1.7, 0], 0.012, [255, 255, 255]); } mpop(); }
    mpop();
  }
  function wedge2(sc) { const c = sh(sc, 1.15); quad([-0.4, 0.15, 0.7], [0.4, 0.15, 0.7], [0.3, 0.3, 1.0], [-0.3, 0.3, 1.0], sc, sc, c, c); box(-0.3, 0.3, 0.24, 0.3, 0.7, 1.0, c); }

  /* ---------- the ground ---------- */

  /* ---------- the landscape: hills beside the road that grow with distance, soft edges, patchy colour ---------- */
  const HILL = { neon: 0.5, swamp: 0.45, beach: 0.6, city: 0.3, frost: 1.1, ember: 1.2, forest: 1, glade: 1.1, volcano: 1.4, moon: 0.9, cosmic: 1, cave: 0.7, waste: 0.8, mine: 0.35 };
  function vn(a, b) { const ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib, u = fa * fa * (3 - 2 * fa), v = fb * fb * (3 - 2 * fb), q = (x, y) => hf(x * 12.9898 + y * 78.233 + 0.5); return q(ia, ib) * (1 - u) * (1 - v) + q(ia + 1, ib) * u * (1 - v) + q(ia, ib + 1) * (1 - u) * v + q(ia + 1, ib + 1) * u * v; }
  function terrainY(z, x, rid) { const ax = Math.abs(x); if (ax < 2) return 0; const t = clamp((ax - 2) / 16, 0, 1), s = x < 0 ? -1 : 1, n = vn(z * 0.03 + s * 7.3, ax * 0.07) * 0.7 + vn(z * 0.08 + s * 2.1, ax * 0.17) * 0.3; return (n - 0.38) * 7 * (HILL[rid] || 1) * t * t; }
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const XS = [1.5, 1.9, 2.7, 3.8, 5.5, 8, 12, 18, 28, 45, 70], HARD = { curbstone: 1, beam: 1, lava: 1 };
  const EDGE = {                       // edge style -> [width, height, colour fn, glow]
    snow: [0.6, 0.18, C => SNOW, 0], rock: [0.5, 0.14, C => sh(C.s1, 0.7), 0], moss: [0.45, 0.14, C => [96, 132, 60], 0], curbstone: [0.38, 0.16, C => [200, 202, 210], 0], dust: [0.4, 0.1, C => [210, 210, 226], 0],
    beam: [0.12, 0.1, C => sh(C.line, 1.25), 1], lava: [0.5, 0.1, C => sh(C.line, 1.1), 0.7], rubble: [0.4, 0.14, C => sh(C.s2, 0.7), 0], grass: [0.35, 0.12, C => [92, 158, 64], 0], foam: [0.5, 0.06, C => [236, 248, 255], 0.2], bloom: [0.35, 0.12, C => sh(C.line, 1.1), 0.2]
  };
  function ground(C, RM, f) {
    const h = H, S = h.S, CFG = h.CFG, P = f.P, pd = CFG.playerD, RDt = RM.road, E = RM.edge;
    const zs = [], st = []; let z = P - pd + 0.7; zs.push(z); z = Math.ceil((z + 0.01) / 3) * 3;
    for (; z < P + 62; z += 3) zs.push(z); for (; z < P + 110; z += 6) zs.push(z); for (; z < P + 190; z += 12) zs.push(z);
    // per-boundary frame in camera space
    for (let i = 0; i < zs.length; i++) { const v = [0, 0, 0, 0]; toView(zs[i], 0, 0, v); const d = v[3]; st.push({ z: zs[i], x: v[0], y: v[1], zz: v[2], nx: Math.cos(d), nz: -Math.sin(d) }); }
    const UPD = { d: [0, 1, 0] };
    const pt = (b, x, y) => [b.x + b.nx * x, b.y + y, b.zz + b.nz * x];
    const neon = RM.id === 'neon', ice = RDt === 'ice', GC = {};
    for (let i = 0; i < st.length - 1; i++) {
      const a = st[i], b = st[i + 1], len = i === 0 ? 3 : (b.z - a.z), idx = Math.floor(a.z / (b.z - a.z > 3.5 ? (b.z - a.z) : 3)) & 1, zm = (a.z + b.z) / 2, bd = h.bordInfo(zm);
      const Cb = h.groundPal(zm, C); let road = idx ? Cb.g1 : Cb.g2, side = idx ? Cb.s1 : Cb.s2, sideL = idx ? Cb.l1 : Cb.l2;
      const dk = (c) => (c[0] + c[1] + c[2]) / 3; if (dk(road) < 70) { const q = clamp((70 - dk(road)) / 70, 0, 1) * 0.5 + (neon ? 0.12 : 0); road = mixc(road, mixc(C.line, [255, 255, 255], 0.2), q * 0.5); road = sh(road, 1.0 + q * 0.5); }
      const up = UPD;
      // ground: road + soft verge + rolling land, vertex colours blend instead of changing at a line
      const rid = RM.id, hard = HARD[E], ed = EDGE[E], softE = ed && !hard;
      quad(pt(a, -1.5, 0), pt(a, 1.5, 0), pt(b, 1.5, 0), pt(b, -1.5, 0), road, road, road, road, up);
      const lf = (c) => { const q = dk(c) < 70 ? clamp((70 - dk(c)) / 70, 0, 1) * 0.5 + (neon ? 0.12 : 0) : 0; return q ? sh(mixc(c, C.line, q * 0.22), 1 + q * 0.5) : c; };
      const rAvg = lf(mixc(Cb.g1, Cb.g2, 0.5)), gv = (bd0, bi, j, sg) => {
        const key = bi * 64 + j + (sg > 0 ? 32 : 0); let v = GC[key]; if (v) return v;
        const ax = XS[j], z = bd0.z, water = RM.waterL && sg < 0, Cq = h.groundPal(z, C);
        let y = water ? -0.2 : terrainY(z, ax * sg, rid); if (softE) y += ed[1] * 1.7 * (j === 1 ? 1 : j === 2 ? 0.5 : 0);
        const s1 = lf(sg < 0 ? Cq.l1 : Cq.s1), s2 = lf(sg < 0 ? Cq.l2 : Cq.s2), n = vn(z * 0.05 + sg * 3.1, ax * 0.1), pn = vn(z * 0.31 + sg, ax * 0.5 + 4) - 0.5;
        let col = mixc(s1, s2, n); col = sh(col, 0.9 + clamp(y, -1, 5) * 0.03 + pn * 0.14);
        const wob = (vn(z * 0.4 + sg, 9) - 0.5) * 0.6; col = mixc(lf(mixc(Cq.g1, Cq.g2, 0.5)), col, smooth(1.55 + wob, 3.3 + wob, ax));
        if (softE) col = mixc(col, ed[2](C), (1 - smooth(1.55, 3.6, ax)) * 0.85);
        return GC[key] = { y, col };
      };
      for (const sg of [-1, 1]) for (let j = 0; j < XS.length - 1; j++) {
        const A0 = gv(a, i, j, sg), A1 = gv(a, i, j + 1, sg), B0 = gv(b, i + 1, j, sg), B1 = gv(b, i + 1, j + 1, sg), x0 = XS[j] * sg, x1 = XS[j + 1] * sg;
        quad(pt(a, x0, A0.y), pt(a, x1, A1.y), pt(b, x1, B1.y), pt(b, x0, B0.y), A0.col, A1.col, B1.col, B0.col, up);
      }
      for (const sg of [-1, 1]) {
        const x0 = sg < 0 ? -1.5 - (ed ? ed[0] : 0.22) : 1.5, x1 = sg < 0 ? -1.5 : 1.5 + (ed ? ed[0] : 0.22);
        if (softE) continue;
        if (ed) { const c = ed[2](C), hgt = ed[1], sv = [cA, cE]; setMat(1, ed[3]); const inn = sg < 0 ? x1 : x0, out = sg < 0 ? x0 : x1; quad(pt(a, x0, hgt), pt(a, x1, hgt), pt(b, x1, hgt), pt(b, x0, hgt), c, c, c, c, UPD); quad(pt(a, inn, 0), pt(a, inn, hgt), pt(b, inn, hgt), pt(b, inn, 0), sh(c, 0.7), sh(c, 0.95), sh(c, 0.95), sh(c, 0.7), { d: [-sg * a.nx, 0, -sg * a.nz] }); quad(pt(a, out, 0), pt(a, out, hgt), pt(b, out, hgt), pt(b, out, 0), sh(c, 0.7), sh(c, 0.95), sh(c, 0.95), sh(c, 0.7), { d: [sg * a.nx, 0, sg * a.nz] }); setMat(sv[0], sv[1]); }
        else { const c = idx ? sh(C.line, 1.15) : sh(C.line, 0.55), y = 0.012; quad(pt(a, x0, y), pt(a, x1, y), pt(b, x1, y), pt(b, x0, y), c, c, c, c, up); if (neon) { const sv = [cA, cE]; setMat(1, 0.9); quad(pt(a, sg * 1.5, 0.05), pt(a, sg * 1.56, 0.05), pt(b, sg * 1.56, 0.05), pt(b, sg * 1.5, 0.05), sh(C.line, 1.3), sh(C.line, 1.3), sh(C.line, 1.3), sh(C.line, 1.3), up); setMat(sv[0], sv[1]); } }
      }
      // road surface marks (decals sit a hair above the road)
      const dec = (xa, xb, c, t0, t1, al, ey) => { const sv = [cA, cE]; setMat(al == null ? 1 : al, ey || 0); const ya = 0.014, f0 = t0 == null ? 0 : t0, f1 = t1 == null ? 1 : t1; const A0 = lerpB(a, b, f0), A1 = lerpB(a, b, f1); quad(pt(A0, xa, ya), pt(A0, xb, ya), pt(A1, xb, ya), pt(A1, xa, ya), c, c, c, c, up); setMat(sv[0], sv[1]); };
      if (idx && RDt !== 'sand' && RDt !== 'tiles') { const la = { ice: 0.3, rock: 0.3, grid: 0.8, stone: 0.3, mud: 0.14, asphalt: 0.9, cracked: 0.4, dirt: 0.12, rails: 0 }[RDt]; for (const lx of [-0.5, 0.5]) dec(lx - 0.025, lx + 0.025, sh(C.line, 1.1), 0.1, 0.9, la == null ? 0.8 : la); }
      const gi = Math.floor(a.z / 3), hs = k => hf(gi * 1.37 + k * 17.3 + 0.5);
      if (RDt === 'ice') { if (idx) { dec(-1.15, -0.35, [255, 255, 255], 0, 1, 0.22); dec(0.35, 1.1, [255, 255, 255], 0, 1, 0.14); } if (hs(1) < 0.4) { const x = -1.2 + hs(2) * 2.2, t0 = hs(3) * 0.5; dec(x, x + 0.05, [96, 146, 190], t0, t0 + 0.45, 0.45); } }
      else if (RDt === 'rock' || RDt === 'obsidian') { dec(-0.78, -0.48, [0, 0, 0], 0, 1, 0.13); dec(0.48, 0.78, [0, 0, 0], 0, 1, 0.13); if (hs(40) < 0.5) { const x = (hs(41) < 0.5 ? -1 : 1) * (2.0 + hs(42) * 3), t0 = hs(43) * 0.5; dec(x, x + 0.12, [255, 140, 40], t0, t0 + 0.5, 0.6 + 0.3 * Math.sin(S.t * 2.5 + gi), 1); } }
      else if (RDt === 'asphalt') { if (gi % 14 === 0) for (let k = 0; k < 7; k++) dec(-1.42 + k * 0.43, -1.42 + k * 0.43 + 0.24, [246, 246, 240], 0.1, 0.9, 0.9); }
      else if (RDt === 'grid' || RDt === 'starlane') dec(-1.5, 1.5, sh(C.line, 1.2), 0, 0.05, 0.5, 1);
      else if (RDt === 'tiles') for (const x of [-0.95, 0, 0.95]) dec(x - 0.4, x + 0.4, sh(C.line, 1.1), 0.05, 0.95, 0.28 + 0.12 * Math.sin(S.t * 2 + gi + x));
      else if (RDt === 'rails') { dec(-1.4, 1.4, [70, 50, 34], 0.38, 0.52, 0.8); for (const rx of [-0.52, 0.48]) dec(rx, rx + 0.05, [176, 172, 168], 0, 1, 1); if (hs(1) < 0.4) dec(-1.3 + hs(2) * 2.4, -1.0 + hs(2) * 2.4, [30, 22, 16], hs(3) * 0.5, hs(3) * 0.5 + 0.4, 0.4); }
      else if (RDt === 'dirt') { dec(-0.7, -0.45, [0, 0, 0], 0, 1, 0.14); dec(0.45, 0.7, [0, 0, 0], 0, 1, 0.14); }
      else if (RDt === 'mud') { if (hs(1) < 0.55) dec(-0.9 + hs(2) * 1.8, -0.5 + hs(2) * 1.8, [36, 40, 28], hs(3) * 0.5, hs(3) * 0.5 + 0.4, 0.45); }
    }
  }
  function lerpB(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, zz: a.zz + (b.zz - a.zz) * t, nx: a.nx + (b.nx - a.nx) * t, nz: a.nz + (b.nz - a.nz) * t }; }

  /* ---------- one frame ---------- */
  const rgb = c => [c[0] / 255, c[1] / 255, c[2] / 255];
  R3D.draw = function (f) {
    if (!R3D.ok) return false;
    { const now = performance.now(); if (lastT) { const dt = now - lastT; ema = ema * 0.93 + Math.min(dt, 120) * 0.07; if (ema > 37 && now - lastAdj > 2500 && sc > 0.56) { sc -= 0.15; lod = Math.max(0.35, lod - 0.22); lastAdj = now; ema = 22; } } lastT = now; }       // slow phone: render the 3D layer at lower resolution
    const tStart = performance.now();
    const h = H, S = h.S, CFG = h.CFG, dpr = f.dpr * sc, w = Math.round(f.W * dpr), hh = Math.round(f.H * dpr);
    if (cvs.width !== w || cvs.height !== hh) { cvs.width = w; cvs.height = hh; }
    FR = f; h.camX = S.camX; h.camH = f.camH; camSetup(f); mReset(); OP.reset(); TR.reset(); B = OP; setMat(1, 0); C0 = f.C;
    const C = f.C, RM = f.RM, far = CFG.playerD + CFG.viewFar;
    /* road, ground */
    ground(C, RM, f);
    /* scenery, obstacles, pickups, far -> near is not needed (depth buffer), but transparent things are batched separately */
    const P = f.P;
    const LOW = { frost: ['snowclump', 'pebbles', 'tuft'], ember: ['pebbles', 'dryshrub', 'emberbit'], neon: ['glowshard', 'pebbles'], cave: ['pebbles', 'glowshroom', 'glowshard'], swamp: ['reeds', 'tuft', 'pebbles'], city: ['pebbles', 'tuft', 'cone'], waste: ['pebbles', 'rubble', 'dryshrub'], forest: ['tuft', 'flower', 'bush', 'tuft'], beach: ['shell', 'tuft', 'pebbles'], moon: ['pebbles', 'moonrock'], cosmic: ['glowshard', 'pebbles'], glade: ['flower', 'tuft', 'flower'], volcano: ['emberbit', 'pebbles', 'pebbles'], mine: ['pebbles', 'oreclump', 'glowshard', 'pebbles'] };
    const place = (kind, z, x, size, ph, RR) => { mpush(); roadMat(z, x, terrainY(z, x, RR.id) - 0.04 + (RR.waterL && x < 0 ? -0.2 : 0)); decorModel(kind, size, ph, C, RR.id, RR, z); mpop(); };
    for (let i = Math.floor((P - 2) / 3.4); i * 3.4 < P + CFG.viewFar; i++) {
      const zw = i * 3.4; if (zw - P + CFG.playerD < 1.0) continue;
      const ri = h.realmAt(zw + (hf(i * 0.77) - 0.5) * 2 * h.BZ), RR = h.REALMS[ri];                 // realms overlap a little, so a biome fades into the next one
      if (RR.mine) tunnel(i, zw, C);
      for (let sd = 0; sd < 2; sd++) {
        const sg = sd ? 1 : -1, DL = (RR.waterL && !sd) ? RR.decorL : RR.decor, LW = LOW[RR.id] || ['pebbles', 'tuft'];
        // 1) ground cover right up to the road edge
        for (let k = 0; k < (zw - P < 46 ? 3 : 0); k++) { const q = hf(i * 5.3 + sd * 11 + k * 3.7); if (q > 0.72 * lod) continue; place(LW[Math.floor(hf(i * 2.1 + k + sd) * LW.length)], zw + hf(i * 1.3 + k * 7 + sd) * 3.4, sg * (1.72 + hf(i * 9.1 + k + sd * 3) * (k + 1.4) * 1.1), 0.5 + hf(i * 4.1 + k) * 0.7, hf(i + k) * 6.28, RR); }
        // 2) the main scenery: small things come close, big ones stand further out; nothing tall inside the lane sight-lines
        for (let k = 0; k < 2; k++) {
          if (hf(i * 2 + sd + 0.5 + k * 13) > (k ? 0.45 * lod : 0.8) || (k && zw - P > 55) || (k && RR.mine)) continue;
          let tot = 0; for (const e of DL) tot += e[1]; let r = hf(i * 7.3 + sd * 3.1 + k * 5) * tot, pk = DL[0]; for (const e of DL) { r -= e[1]; if (r <= 0) { pk = e; break; } }
          const z = zw + hf(i * 1.9 + sd * 5 + k) * 3.4, size = pk[2] * (0.8 + hf(i * 5.1 + sd + k) * 0.6), W = WIDE[pk[0]] || 1.5, xr = k ? 3.2 + hf(i * 3.3 + sd) * 4 : pk[3] + hf(i * 3.7 + sd) * (pk[4] - pk[3]);
          place(pk[0], z, sg * Math.max(xr, 1.95 + W * size * 0.9), size, hf(i + sd * 9 + k) * 6.28, RR);
        }
      }
    }
    ambient(C, RM, P);
    for (const o of S.obs) { const d = o.z - P + CFG.playerD; if (d > far || d < -3) continue; drawObstacle(o, C, h.REALMS[h.realmAt(o.z)].id); }
    for (const c of S.gold) if (!c.got) { const d = c.z - P + CFG.playerD; if (d > far || d < 0.8) continue; drawCoinReal(c); }
    for (const p of S.picks) if (!p.got) { const d = p.z - P + CFG.playerD; if (d > far || d < 0.8) continue; drawPick(p, C); }
    for (const t of S.toks) if (!t.got) { const d = t.z - P + CFG.playerD; if (d > far || d < 0.8) continue; drawTok(t); }
    for (const c of S.clouds) { const d = c.z - P + CFG.playerD; if (d > far || d < 0.8) continue; drawCloud(c); }
    if (S.kind === 'level' && S.len - P < CFG.viewFar + 6) drawFinish(C);
    if (S.start && (S.start.type === 'sling' || S.start.type === 'cata') && CFG.playerD - P + 0.6 > 0.5) drawLauncher(S.start.type, S.start);
    drawPlayer(C); drawDust(C, RM.id);
    const tGen = performance.now() - tStart;
    /* --- GL pass --- */
    gl.viewport(0, 0, w, hh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const nr = 0.4, fr = 400, a = 2 * f.K / f.W, b = 2 * f.K / f.H, sy = 1 - 2 * f.horizon / f.H;
    const proj = new Float32Array([a, 0, 0, 0, 0, b, 0, 0, 0, sy, (fr + nr) / (fr - nr), 1, 0, 0, -2 * fr * nr / (fr - nr), 0]);
    gl.uniformMatrix4fv(U.uProj, false, proj);
    const night = f.nn || 0, warm = f.ww || 0, lift = RM.id === "neon" ? 1.35 : RM.id === "mine" ? 1.25 : 1, g = [(1 - 0.42 * night + 0.1 * warm) * lift, (1 - 0.42 * night - 0.02 * warm) * lift, (1 - 0.3 * night - 0.12 * warm) * lift];
    gl.uniform3f(U.uL, -0.42, 0.78, -0.46); const L = Math.hypot(-0.42, 0.78, -0.46); gl.uniform3f(U.uL, -0.42 / L, 0.78 / L, -0.46 / L);
    const sky = mixc(C.skyTop, [255, 255, 255], 0.35), gnd = mixc(C.s2, C.g2, 0.5);
    gl.uniform3f(U.uSky, ...rgb(sky)); gl.uniform3f(U.uGnd, ...rgb(sh(gnd, 0.9))); gl.uniform3f(U.uFog, ...rgb(C.skyBot)); gl.uniform3f(U.uSun, 1.1 + warm * 0.2, 1.05, 0.98 - warm * 0.1);
    const fl = h.S.fogLen || 14; gl.uniform4f(U.uF, 16, far + 2, 0.5, fl); gl.uniform3f(U.uGr, g[0], g[1], g[2]);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const draw = (bt, blend) => {
      if (!bt.n) return; gl.depthMask(!blend); gl.bufferData(gl.ARRAY_BUFFER, bt.a.subarray(0, bt.n * STR), gl.DYNAMIC_DRAW);
      [['aP', 3, 0], ['aN', 3, 3], ['aC', 4, 6], ['aE', 1, 10]].forEach(([n, sz, off]) => { const l = AL[n] != null ? AL[n] : (AL[n] = gl.getAttribLocation(prog, n)); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, STR * 4, off * 4); });
      gl.drawArrays(gl.TRIANGLES, 0, bt.n);
    };
    draw(OP, false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); draw(TR, true); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    R3D.stats = { v: OP.n + TR.n, gen: tGen };
    return true;
  };
})();
