// Everything solid or drawn by hand: noise, the bird's head, feathers, ruins, the warrior, cracks in the floor.
import * as THREE from 'three';
import { rng, lerp, clamp } from '../lib/util.js';

/** Four kinds of repeating cloudy noise in one 256 px texture. */
export function noiseTexture(S = 256) {
  const out = new Uint8Array(S * S * 4), r = rng(9);
  const layer = (base, oct, ridge) => { const f = new Float32Array(S * S); let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++, amp *= .52) { const n = base << o, g = Float32Array.from({ length: n * n }, () => r()); tot += amp;
      for (let y = 0; y < S; y++) { const fy = y / S * n, iy = fy | 0; let v = fy - iy; v = v * v * v * (v * (v * 6 - 15) + 10); const y0 = iy * n, y1 = (iy + 1) % n * n;
        for (let x = 0; x < S; x++) { const fx = x / S * n, ix = fx | 0; let u = fx - ix; u = u * u * u * (u * (u * 6 - 15) + 10); const x1 = (ix + 1) % n; let k = lerp(lerp(g[y0 + ix], g[y0 + x1], u), lerp(g[y1 + ix], g[y1 + x1], u), v); if (ridge) k = 1 - Math.abs(k * 2 - 1); f[y * S + x] += k * amp; } } }
    let a = 1e9, b = -1e9; for (const v of f) { a = Math.min(a, v); b = Math.max(b, v); } return f.map((v) => (v - a) / (b - a)); };
  [layer(4, 6), layer(5, 6), layer(4, 5, true), layer(16, 4)].forEach((f, c) => { for (let i = 0; i < f.length; i++) out[i * 4 + c] = f[i] * 255; });
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/** The head in profile, looking left, painted once: red = shape, green = light lines, blue = beak, alpha = eye. Right half: the lower jaw. */
export function headTexture() {
  const W = 1024, H = 512, out = new Uint8Array(W * H * 4);
  const paint = (ch, draw) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round'; draw(g); const d = g.getImageData(0, 0, W, H).data; for (let i = 0; i < W * H; i++) { const y = H - 1 - (i / W | 0); out[(y * W + i % W) * 4 + ch] = d[i * 4]; } };
  const skull = (g) => { g.beginPath(); g.moveTo(470, 440); g.bezierCurveTo(476, 330, 448, 214, 346, 176); g.bezierCurveTo(286, 156, 226, 170, 188, 206); g.bezierCurveTo(148, 204, 96, 222, 80, 284); g.bezierCurveTo(74, 310, 76, 330, 86, 348); g.bezierCurveTo(96, 318, 116, 304, 148, 302); g.bezierCurveTo(184, 302, 208, 316, 230, 338); g.bezierCurveTo(262, 372, 282, 420, 300, 470); g.lineTo(470, 470); g.closePath(); };
  const jaw = (g) => { g.beginPath(); g.moveTo(780, 312); g.bezierCurveTo(740, 312, 700, 308, 660, 318); g.bezierCurveTo(634, 326, 624, 336, 618, 348); g.bezierCurveTo(650, 352, 696, 358, 734, 382); g.bezierCurveTo(780, 412, 800, 440, 820, 470); g.lineTo(880, 440); g.lineTo(840, 330); g.closePath(); };
  paint(0, (g) => { g.fillStyle = '#fff'; skull(g); g.fill(); jaw(g); g.fill(); });
  paint(1, (g) => { g.save(); skull(g); g.clip(); const r = rng(5); // feather strokes that sweep back from the brow
    for (let i = 0; i < 90; i++) { const a = r(), y0 = 190 + a * 230, x0 = 215 + r() * 150 + a * 40, l = 50 + r() * 90; g.strokeStyle = `rgba(255,255,255,${.25 + r() * .6})`; g.lineWidth = 1.5 + r() * 4; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + l * .6, y0 - 12 + a * 30, x0 + l, y0 + 10 + a * 70); g.stroke(); }
    g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.moveTo(186, 216); g.bezierCurveTo(218, 206, 262, 210, 330, 236); g.stroke(); // brow
    g.lineWidth = 5; g.beginPath(); g.moveTo(86, 340); g.bezierCurveTo(94, 312, 116, 298, 148, 296); g.bezierCurveTo(186, 296, 214, 310, 244, 336); g.stroke(); // mouth
    g.lineWidth = 7; g.beginPath(); g.moveTo(188, 208); g.bezierCurveTo(150, 208, 100, 226, 84, 286); g.stroke(); g.restore();
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(622, 346); g.bezierCurveTo(646, 328, 700, 314, 790, 320); g.stroke(); });
  paint(2, (g) => { g.filter = 'blur(5px)'; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(178, 200); g.bezierCurveTo(196, 240, 190, 280, 208, 330); g.lineTo(20, 380); g.lineTo(20, 200); g.closePath(); g.fill(); g.beginPath(); g.rect(560, 290, 150, 110); g.fill(); });
  paint(3, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(212, 236); g.bezierCurveTo(232, 226, 262, 230, 284, 246); g.bezierCurveTo(264, 266, 232, 266, 212, 236); g.closePath(); g.fill(); });
  const t = new THREE.DataTexture(out, W, H); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

const deg = Math.PI / 180;
/** Every feather as (kind, side, place, layer), (length, width, angle, seed), rank: what stays when there are fewer. */
export function plumage() {
  const r = rng(21), F = [], T = [], rank = (i, n) => { let q = 0, b = 1; for (let k = i + 1; k; k >>= 1) { b /= 2; q += (k & 1) * b; } return q; };
  const add = (list, A, B, k) => list.push([...A, ...B, k]);
  // tail: long plumes with an eye at the end, shorter ones between them
  const n = 13; for (let i = 0; i < n; i++) { const k = i / (n - 1) * 2 - 1, o = Math.abs(k); add(T, [3, k < 0 ? -1 : 1, k, 0], [15.5 - o * 3 + r() * 1.2, .62, k * .74, r()], i % 2 ? .3 + rank(i, n) * .6 : 0); }
  for (let i = 0; i < 12; i++) { const k = i / 11 * 2 - 1; add(T, [3, k < 0 ? -1 : 1, k, 1], [6.5 - Math.abs(k) * 1.6 + r(), .62, k * .8, r()], rank(i) * .8); }
  add(T, [6, 1, 0, 0], [1, 1.45, 0, 0], 0); add(T, [5, 1, 0, 0], [1, .95, 0, 0], 0);
  // wings, back rows first
  for (const s of [-1, 1]) {
    for (let i = 0; i < 11; i++) { const k = i / 10; add(F, [0, s, 3 - k * .95, 0], [12.2 - k * k * 3.6 - (i === 0 ? 1.6 : 0), .60 + k * .12, (9 - k * 72) * deg, r()], i % 2 ? rank(i) * .5 : 0); }
    for (let i = 0; i < 17; i++) { const k = i / 16; add(F, [0, s, 2 - k * 1.85, 0], [8.7 - k * 2.6 + (r() - .5) * .4, .70, (-64 - k * 46) * deg, r()], i % 2 ? .2 + rank(i) * .6 : 0); }
    const row = (cnt, layer, len, wid, a0, a1, rk) => { for (let i = 0; i < cnt; i++) { const k = i / (cnt - 1); add(F, [0, s, 2.96 - k * 2.86, layer], [len * (1 - k * .25) * (.9 + r() * .2), wid, (a0 + (a1 - a0) * Math.pow(k, .6)) * deg, r()], i % 2 ? rk + rank(i) * (1 - rk) : rank(i) * .4); } };
    row(30, 1, 4.7, .5, -6, -104, .4); row(32, 2, 3.1, .44, -2, -98, .5); row(34, 3, 2, .38, 4, -88, .5); row(34, 4, 1.25, .32, 14, -70, .55);
  }
  for (let j = 0; j < 11; j++) for (let i = 0; i < 9; i++) { const v = -.95 + j / 10 * 1.75, x = (i + (j % 2 ? .5 : 0)) / 8.5 * 2 - 1; if (Math.abs(x) <= 1) add(F, [1, 1, v, x], [1.5 + r() * .5 + (v < -.6 ? 1 : 0), .36, 0, r()], (i + j) % 2 ? r() * .9 : 0); }
  for (let j = 0; j < 22; j++) for (let i = 0; i < 6; i++) { const v = .02 + j / 21 * .96, x = (i + (j % 2 ? .5 : 0)) / 5.5 * 2 - 1; if (Math.abs(x) <= 1) add(F, [2, 1, v, x], [1.25 - v * .45 + r() * .3, .3 - v * .1, 0, r()], (i + j) % 2 ? r() * .9 : 0); }
  for (let i = 0; i < 9; i++) { const k = i / 8; add(F, [4, 1, 1 - k, i], [2.2 + Math.sin(k * 2.7 + .3) * 2.2, .27, (14 + k * 62) * deg, r()], i % 2 ? .3 : 0); }
  const L = [[-1.9, 6.4, 6.2, 1.15], [2.6, 7.4, 4.2, 1.3], [-4.6, 8.4, -1, 1.7], [5.2, 6.8, -3, 1.7]]; for (let i = 0; i < 22; i++) L.push([(r() * 2 - 1) * 14, 3 + r() * 10, -4 - r() * 14, 1.5 + r() * 1.2]);
  return { feathers: F, tail: T, loose: L.map(([x, y, z, l], i) => [7, z, x, y, l, l * .15, r() * 6.28, r(), i < 5 ? 0 : (i - 4) / 22]) };
}
export function featherMesh(list, segs, material) {
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
  for (let i = 0; i <= segs; i++) for (const s of [-1, 0, 1]) pos.push(i / segs, s, 0);
  for (let i = 0; i < segs; i++) for (const c of [0, 1]) { const a = i * 3 + c; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const at = (o, n) => new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((f) => f.slice(o, o + n))), n);
  g.setAttribute('A', at(0, 4)); g.setAttribute('B', at(4, 4)); g.setAttribute('rank', at(8, 1)); g.instanceCount = list.length;
  const m = new THREE.Mesh(g, material); m.frustumCulled = false; return m;
}

// Solid things share one layout: position, normal, and (kind, u, v) for surface detail.
class Solid {
  constructor() { this.p = []; this.n = []; this.k = []; this.i = []; }
  grid(nu, nv, f, kind) { const o = this.p.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; this.p.push(...f(u, v)); this.k.push(typeof kind === 'function' ? kind(u, v) : kind, u, v); this.n.push(0, 0, 0); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i; this.i.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } }
  /** A closed limb along points, each [x, y, z, radius, depth radius]. */
  limb(pts, kind = 0, nu = 10, twist = 0) { const V = pts.map((q) => new THREE.Vector3(q[0], q[1], q[2]));
    const all = [[...pts[0].slice(0, 3), .001, .001], ...pts, [...pts.at(-1).slice(0, 3), .001, .001]], W = [V[0], ...V, V.at(-1)];
    this.grid(nu, all.length - 1, (u, v) => { const j = Math.round(v * (all.length - 1)), q = all[j]; const T = W[Math.min(W.length - 1, j + 1)].clone().sub(W[Math.max(0, j - 1)]).normalize(); const R = new THREE.Vector3(Math.abs(T.y) > .92 ? 1 : 0, Math.abs(T.y) > .92 ? 0 : 1, 0).cross(T).normalize().negate(), S = T.clone().cross(R); const a = u * 6.28318 + twist; return [q[0] + (R.x * Math.cos(a)) * q[3] + S.x * Math.sin(a) * (q[4] || q[3]), q[1] + R.y * Math.cos(a) * q[3] + S.y * Math.sin(a) * (q[4] || q[3]), q[2] + R.z * Math.cos(a) * q[3] + S.z * Math.sin(a) * (q[4] || q[3])]; }, kind); }
  box(c, s, ry = 0, tilt = 0, kind = 0, r = null) { const g = new THREE.BoxGeometry(...s, 2, 2, 2), q = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, ry, tilt * .7)).setPosition(...c), v = new THREE.Vector3(), o = this.p.length / 3, P = g.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (r) { const h = (k) => { const x = Math.sin(v.x * 12.9 + v.y * 78.2 + v.z * 37.7 + k + c[0]) * 43758.5; return x - Math.floor(x) - .5; }; v.x += h(1) * r; v.y += h(2) * r; v.z += h(3) * r; } v.applyMatrix4(q); this.p.push(v.x, v.y, v.z); this.n.push(0, 0, 0); this.k.push(kind, g.attributes.uv.getX(i), g.attributes.uv.getY(i)); } for (const i of g.index.array) this.i.push(o + i); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('kuv', new THREE.Float32BufferAttribute(this.k, 3)); g.setIndex(this.i); g.computeVertexNormals(); return g; }
}

/** The ruined ring of columns: near ones frame the picture, far ones carry broken arches. */
export function ruins() {
  const S = new Solid(), r = rng(33);
  const column = (x, z, R, H, broken, lean = 0) => {
    S.box([x, .35, z], [R * 3, .7, R * 3], r() * .1, 0, 1, .1); S.box([x, .95, z], [R * 2.5, .5, R * 2.5], r() * .1, 0, 1, .06);
    const ph = r() * 6, N = 24, M = 9; const top = (a) => broken ? H - Math.max(0, Math.sin(a + ph) * .5 + Math.sin(a * 2.3 + ph * 2) * .25 + Math.sin(a * 5 + ph) * .12 + .45) * R * 2.4 : H;
    S.grid(N, M, (u, v) => { const a = u * 6.28318, y = 1.1 + v * (top(a) - 1.1), k = y / H, rr = R * (1 - .16 * k) + (v < .03 ? .18 * R : 0) + (!broken && v > .95 ? .16 * R : 0); return [x + Math.cos(a) * rr + lean * y, y, z - Math.sin(a) * rr]; }, 2);
    if (broken) S.grid(N, 2, (u, v) => { const a = u * 6.28318, rr = R * .86 * (1 - v), y = top(a) - v * R * .5; return [x + Math.cos(a) * rr + lean * y, y, z - Math.sin(a) * rr]; }, 1);
    else { S.box([x + lean * H, H + .35 * R, z], [R * 2.9, R * .7, R * 2.9], 0, 0, 1, .05); }
  };
  const arch = (x0, z0, x1, z1, y, R, a0, a1) => { const n = 18, dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ux = dx / 2 / L, uz = dz / 2 / L;
    for (let i = 0; i < n; i++) { const a = Math.PI * (i + .5) / n; if (a < a0 || a > a1) continue; const rr = L * .96, X = cx - Math.cos(a) * rr * ux, Z = cz - Math.cos(a) * rr * uz, Y = y + Math.sin(a) * rr; const w = Math.PI * rr / n * .96; const c = [X, Y, Z]; const g = [w, R * 1.25, R * 1.7];
      const o = S.p.length / 3; S.box([0, 0, 0], g, 0, 0, 1, .12); const m = new THREE.Matrix4().makeRotationY(-Math.atan2(uz, ux)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2 - a)); const v = new THREE.Vector3(); for (let q = o; q < S.p.length / 3; q++) { v.set(S.p[q * 3], S.p[q * 3 + 1], S.p[q * 3 + 2]).applyMatrix4(m); S.p[q * 3] = v.x + c[0]; S.p[q * 3 + 1] = v.y + c[1]; S.p[q * 3 + 2] = v.z + c[2]; } } };
  // the ring, seen from inside: angle 0 is straight behind the bird
  const C = [0, -20], RR = 31, at = (d, q = RR) => [C[0] + Math.sin(d * deg) * q, C[1] - Math.cos(d * deg) * q];
  const ring = [[-104, 13, 1], [-84, 20, 1], [-64, 17, 0], [-46, 17, 0], [-28, 11, 1], [-9, 15, 1], [11, 8, 1], [29, 17, 0], [47, 17, 0], [65, 21, 1], [85, 12, 1], [105, 17, 1]];
  for (const [d, h, b] of ring) column(...at(d), 1.55, h, b);
  arch(...at(-64), ...at(-46), 18, 1.5, 0, 3.2); arch(...at(-46), ...at(-28), 18, 1.5, 0, 1.15); arch(...at(29), ...at(47), 18, 1.5, 0, 3.2); arch(...at(47), ...at(65), 18, 1.5, 0, .9); arch(...at(-84), ...at(-64), 18, 1.5, 2.2, 3.2);
  // giants far off in the haze
  for (const [x, z, R, H] of [[-34, -86, 3.6, 40], [-12, -104, 4, 27], [21, -98, 4, 46], [46, -84, 3.6, 34], [62, -70, 3.6, 24], [-60, -72, 3.6, 30]]) column(x, z, R, H, 1);
  // two broken columns close to the camera hold the frame, and fallen drums lie between
  column(-9.4, -1.5, 1.35, 15, 1, -.02); column(10.4, -3.5, 1.35, 9.5, 1, .015);
  const drum = (x, z, R, L, ry) => { const c = Math.cos(ry), s = Math.sin(ry); S.grid(22, 3, (u, v) => { const a = u * 6.28318, l = (v - .5) * L * (1 + .06 * Math.sin(a * 3)); return [x + c * l - s * Math.cos(a) * R, R * .86 + Math.sin(a) * R, z + s * l + c * Math.cos(a) * R]; }, 2); for (const e of [-.5, .5]) S.grid(22, 1, (u, v) => { const a = u * 6.28318, l = e * L * (1 + .06 * Math.sin(a * 3)); return [x + c * l - s * Math.cos(a) * R * (1 - v), R * .86 + Math.sin(a) * R * (1 - v), z + s * l + c * Math.cos(a) * R * (1 - v)]; }, 1); };
  drum(-11.5, -10, 1.15, 3.1, .5); drum(13.2, -13, 1.25, 4, -.4); drum(19, -19, 1.4, 3, 1.1); drum(-18, -21, 1.4, 4.4, -.9);
  for (let i = 0; i < 80; i++) { const d = (i < 50 ? r() * 360 : (r() * 2 - 1) * 60), q = i < 50 ? 19 + r() * 11 : 8 + r() * 9, s = .18 + r() * r() * 1.3; const x = Math.sin(d * deg) * q, z = i < 50 ? C[1] - Math.cos(d * deg) * q : -4 - r() * 12; if (Math.abs(x) < 4.5 && z > -14) continue; if (z > 3 && Math.abs(x) < 8) continue; S.box([x, s * .3, z], [s * (1 + r()), s * .8, s * (.8 + r() * .6)], r() * 3, (r() - .5) * .7, 1, s * .3); }
  return S.geometry();
}

/** A lone warrior seen from behind, leaning into a blade driven into the floor. Kinds: 0 cloth and leather, 3 cloak, 4 blade, 5 metal. */
export function warrior() {
  const S = new Solid();
  S.limb([[-.12, .93, 0, .15], [-.32, .56, -.1, .11], [-.38, .5, -.08, .125], [-.44, .14, .1, .07], [-.45, .1, .08, .09], [-.5, .04, -.1, .08]], 0, 10); // back leg and front leg
  S.limb([[.12, .93, 0, .15], [.4, .62, -.34, .12], [.45, .55, -.35, .14], [.47, .16, -.24, .078], [.48, .11, -.26, .10], [.54, .04, -.44, .09]], 0, 10);
  S.limb([[0, .88, 0, .2, .15], [.03, 1.1, -.05, .18, .14], [.07, 1.32, -.1, .25, .16], [.09, 1.45, -.12, .22, .13], [.1, 1.52, -.13, .09, .08]], 0, 14); // trunk
  S.limb([[-.16, 1.44, -.1, .1], [.18, 1.27, -.36, .075], [.72, 1.2, -.4, .05], [.95, 1.22, -.38, .05]], 0, 8); // arms on the hilt
  S.limb([[.33, 1.44, -.12, .1], [.6, 1.2, -.12, .075], [.93, 1.3, -.32, .05]], 0, 8);
  S.limb([[-.38, 1.33, -.08, .025, .05], [-.345, 1.41, -.08, .085, .12], [-.27, 1.49, -.08, .12, .15], [-.17, 1.54, -.09, .095, .13], [-.06, 1.56, -.1, .05, .08]], 5, 10); S.limb([[.56, 1.31, -.12, .025, .05], [.525, 1.39, -.12, .085, .12], [.45, 1.47, -.12, .12, .15], [.35, 1.53, -.12, .095, .13], [.25, 1.56, -.12, .05, .08]], 5, 10); // shoulder plates
  S.limb([[.1, 1.44, -.1, .24, .2], [.11, 1.56, -.12, .175, .17], [.125, 1.68, -.15, .17, .185], [.13, 1.79, -.13, .14, .16], [.12, 1.88, -.06, .075, .09], [.1, 1.94, .02, .02, .03]], 0, 14); // hood
  const bx = 1.05, bz = -.35; // the blade, wider at the guard
  S.grid(4, 6, (u, v) => { const y = -.05 + v * 1.12, w = lerp(.055, .085, v), e = [[-1, 0], [0, .5], [1, 0], [0, -.5], [-1, 0]][Math.round(u * 4)]; return [bx + e[0] * w, y, bz + e[1] * .045]; }, 4);
  S.limb([[bx - .3, 1.13, bz, .025], [bx - .12, 1.08, bz, .035], [bx, 1.07, bz, .055], [bx + .12, 1.08, bz, .035], [bx + .3, 1.13, bz, .025]], 5, 8); S.limb([[bx, 1.08, bz, .028], [bx, 1.42, bz, .026]], 5, 8); S.limb([[bx, 1.42, bz, .045], [bx, 1.5, bz, .045]], 5, 8);
  S.grid(36, 18, (u, v) => [u * 2 - 1, v, 0], 3); // cloak: shaped in the shader
  return S.geometry();
}

/** Light-filled cracks: branching lines on the floor with the distance from the blade, so they can race outward. */
export function cracks() {
  const r = rng(77), p = [], a = [], idx = [];
  const walk = (x, z, th, len, w, from, depth, aim) => { let d = from; const pts = [[x, z, d, w]]; const n = Math.max(3, Math.round(len / .55)); let o = th;
    for (let i = 0; i < n; i++) { o += (r() - .5) * 1.25; o = lerp(o, aim ?? th, .35); const s = len / n * (.6 + r() * .8); x += Math.cos(o) * s; z += Math.sin(o) * s; d += s; pts.push([x, z, d, w * (1 - (i + 1) / n) * (.7 + r() * .6) + .01]); if (depth < 2 && r() < .3) walk(x, z, o + (r() < .5 ? -1 : 1) * (.5 + r() * .6), len * (.18 + r() * .22), w * .55, d, depth + 1); }
    const base = p.length / 3; pts.forEach(([X, Z, D, W], i) => { const q = pts[Math.min(pts.length - 1, i + 1)], b = pts[Math.max(0, i - 1)], l = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1, nx = -(q[1] - b[1]) / l, nz = (q[0] - b[0]) / l, R = W * 7 + .1; for (const s of [-1, 1]) { p.push(X + nx * R * s, .012 + depth * .002, Z + nz * R * s); a.push(s * R, D, W); } if (i) { const c = base + i * 2; idx.push(c - 2, c - 1, c, c - 1, c + 1, c); } }); };
  const n = 13; for (let i = 0; i < n; i++) { const th = i / n * 6.283 + (r() - .5) * .3, back = Math.sin(th) < -.3; walk(1.05, -.35, th, back ? 9 + r() * 9 : 4 + r() * 4, .05 + r() * .03, 0, 0); }
  walk(1.05, -.35, -1.63, 21, .13, 0, 0, -1.63); walk(1.05, -.35, -1.45, 18, .08, 0, 0, -1.5);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(a, 3)); g.setIndex(idx); return g;
}
