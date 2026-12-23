// The hovercraft, built from lofted sections: a long split nose, a glass canopy, two engine pods, canted fins, a light bar.
// x right, y up, z toward the camera (the nose points at -z), in metres. Every vertex carries a material number and a
// (round the section, along the part) position, which the shader turns into panel seams.
import * as THREE from 'three';
import { mergeVertices, toCreasedNormals, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const MAT = { paint: 0, dark: 1, metal: 2, glass: 3, accent: 4, line: 5, exhaust: 6, core: 7, hover: 8, tail: 9 };

/** A rounded section: superellipse of half sizes w, h around (x, y) at z. n = 2 is an ellipse, 5 a soft box. */
function section({ x = 0, y = 0, z, w, h, n = 2.6, tilt = 0, top = 1, bottom = 1 }, count) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2 + Math.PI / count, c = Math.cos(a), s = Math.sin(a), p = 2 / n;
    let px = Math.sign(c) * Math.abs(c) ** p * w, py = Math.sign(s) * Math.abs(s) ** p * h * (s > 0 ? top : bottom);
    pts.push(new THREE.Vector3(x + px * Math.cos(tilt) - py * Math.sin(tilt), y + px * Math.sin(tilt) + py * Math.cos(tilt), z));
  }
  return pts;
}
/** Skins a run of point rings; caps the ends. */
function skin(rings, { mat, crease = .6, caps = true, flip = false }) {
  const n = rings[0].length, pos = [], uv = [], idx = []; let along = 0;
  rings.forEach((r, k) => { if (k) along += r[0].distanceTo(rings[k - 1][0]); for (let i = 0; i <= n; i++) { const p = r[i % n]; pos.push(p.x, p.y, p.z); uv.push(i / n, along); } });
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  if (caps) for (const k of caps === 'end' ? [rings.length - 1] : [0, rings.length - 1]) { const c = rings[k].reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(n), base = pos.length / 3; pos.push(c.x, c.y, c.z); uv.push(.5, -9); for (let i = 0; i < n; i++) { const p = rings[k][i]; pos.push(p.x, p.y, p.z); uv.push(i / n, -9); } for (let i = 0; i < n; i++) { const a = base + 1 + i, b = base + 1 + (i + 1) % n; k ? idx.push(base, a, b) : idx.push(base, b, a); } }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  // outward whatever way the rings were wound
  const c = new THREE.Vector3(); rings.forEach((r) => r.forEach((p) => c.add(p))); c.divideScalar(n * rings.length);
  const P = g.attributes.position, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(); let vol = 0;
  for (let i = 0; i < idx.length; i += 3) { A.fromBufferAttribute(P, idx[i]).sub(c); B.fromBufferAttribute(P, idx[i + 1]).sub(c); C.fromBufferAttribute(P, idx[i + 2]).sub(c); vol += A.dot(B.cross(C)); }
  if ((vol < 0) !== flip) for (let i = 0; i < idx.length; i += 3) { const q = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = q; }
  g.setIndex(idx); g = toCreasedNormals(g, crease);
  const m = new Float32Array(g.attributes.position.count).fill(mat); g.setAttribute('mat', new THREE.BufferAttribute(m, 1));
  return g;
}
const loft = (list, o) => { // sections given sparsely, filled in with a smooth curve between them
  const keys = ['x', 'y', 'z', 'w', 'h', 'n', 'tilt', 'top', 'bottom'], def = { x: 0, y: 0, n: 2.6, tilt: 0, top: 1, bottom: 1 }, L = list.map((s) => ({ ...def, ...s })), out = [], sub = o.sub || 5;
  const cr = (a, b, c, d, t) => .5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
  for (let i = 0; i < L.length - 1; i++) for (let k = 0; k < sub; k++) { const t = k / sub, s = {}; for (const q of keys) s[q] = o.sharp ? L[i][q] + (L[i + 1][q] - L[i][q]) * t : cr(L[Math.max(0, i - 1)][q], L[i][q], L[i + 1][q], L[Math.min(L.length - 1, i + 2)][q], t); s.w = Math.max(.004, s.w); s.h = Math.max(.004, s.h); out.push(s); }
  out.push(L[L.length - 1]);
  return skin(out.map((s) => section(s, o.count || 24)), o);
};
/** A blade (wing, fin): airfoil sections from root to tip, each { p: [x,y,z] of its leading edge, chord, thick }, thick along `up`. */
function blade(list, up, o) {
  const prof = [[0, 0], [.04, .55], [.16, .95], [.42, 1], [.75, .6], [.985, .14], [1, 0], [.985, -.14], [.75, -.6], [.42, -1], [.16, -.95], [.04, -.55]], U = new THREE.Vector3(...up).normalize();
  return skin(list.map((s) => prof.map(([c, t]) => new THREE.Vector3(s.p[0], s.p[1], s.p[2] + c * s.chord).addScaledVector(U, t * s.thick))), { crease: .5, ...o });
}
/** A thin bar along a line of points: light strips and seams that stand proud. */
function bar(pts, w, h, mat) {
  const P = pts.map((p) => new THREE.Vector3(...p)), rings = P.map((p, i) => {
    const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize(), ref = Math.abs(t.y) > .9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), r = new THREE.Vector3().crossVectors(t, ref).normalize(), u = new THREE.Vector3().crossVectors(r, t);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => p.clone().addScaledVector(r, a * w).addScaledVector(u, b * h));
  });
  return skin(rings, { mat, crease: .3 });
}
const mirror = (g) => { const m = g.clone(), p = m.attributes.position, n = m.attributes.normal, uv = m.attributes.uv, a = m.attributes.mat; for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); n.setX(i, -n.getX(i)); } for (let i = 0; i < p.count; i += 3) for (const q of [p, n, uv, a]) for (let k = 0; k < q.itemSize; k++) { const j = i * q.itemSize + k, l = (i + 1) * q.itemSize + k, v = q.array[j]; q.array[j] = q.array[l]; q.array[l] = v; } return m; };

export const NOZZLE = { x: 1.92, y: .1, z: 3.05, r: .4 }; // where each flame starts

export function buildCraft() {
  const one = [], two = [], M = MAT; // `two` is built on the right and mirrored
  // body: low and wide at the shoulders, pinched at the tail
  one.push(loft([{ z: -2.3, w: .3, h: .1, y: .02, n: 3 }, { z: -1.6, w: .58, h: .2, y: .06, n: 3 }, { z: -.4, w: .74, h: .34, y: .12, n: 3.2 }, { z: .9, w: .7, h: .4, y: .18, n: 3.4 }, { z: 2, w: .46, h: .34, y: .22, n: 3 }, { z: 2.8, w: .22, h: .2, y: .26, n: 2.6 }, { z: 3.4, w: .06, h: .05, y: .3, n: 2.2 }], { mat: M.paint, count: 32, crease: .7 }));
  // dark spine that runs from the canopy to the tail, and a keel
  one.push(loft([{ z: .7, w: .2, h: .06, y: .56, n: 4 }, { z: 1.5, w: .15, h: .07, y: .56, n: 4 }, { z: 2.5, w: .08, h: .06, y: .5, n: 4 }, { z: 3.2, w: .03, h: .03, y: .4 }], { mat: M.dark, count: 16 }));
  one.push(loft([{ z: -1.9, w: .3, h: .05, y: -.12, n: 4 }, { z: 0, w: .52, h: .1, y: -.24, n: 4 }, { z: 2.2, w: .3, h: .08, y: -.12, n: 4 }], { mat: M.dark, count: 16 }));
  // canopy
  one.push(loft([{ z: -1.75, w: .05, h: .02, y: .22 }, { z: -1.2, w: .27, h: .15, y: .3, n: 2.2 }, { z: -.45, w: .35, h: .27, y: .4, n: 2.2 }, { z: .35, w: .31, h: .25, y: .46, n: 2.2 }, { z: .95, w: .17, h: .13, y: .54, n: 2.2 }], { mat: M.glass, count: 28 }));
  one.push(bar([[0, .68, -.5], [0, .725, 0], [0, .715, .45]], .018, .012, M.metal));
  // accent stripe over the body behind the canopy
  one.push(loft([{ z: 1.05, w: .2, h: .03, y: .545, n: 5 }, { z: 1.2, w: .5, h: .1, y: .46, n: 5 }, { z: 1.32, w: .5, h: .1, y: .46, n: 5 }], { mat: M.dark, count: 16, sharp: true }));
  // split nose: two long prongs with a dark throat between them
  two.push(loft([{ z: -.4, x: .5, y: .12, w: .3, h: .22, n: 3 }, { z: -1.8, x: .72, y: .14, w: .29, h: .19, n: 3.4 }, { z: -3.4, x: .80, y: .10, w: .22, h: .12, n: 3.4 }, { z: -5.2, x: .62, y: .0, w: .10, h: .05, n: 3 }, { z: -6.2, x: .44, y: -.06, w: .015, h: .012, n: 2 }], { mat: M.paint, count: 20 }));
  two.push(bar([[.70, .335, -1.6], [.78, .285, -2.7], [.79, .19, -3.8], [.64, .062, -5.1]], .05, .012, M.accent));
  two.push(bar([[.45, .16, -2.0], [.53, .13, -2.9], [.58, .08, -3.8], [.54, .01, -5.0]], .012, .02, M.line));
  one.push(loft([{ z: -1.9, w: .44, h: .06, y: .06, n: 4 }, { z: -2.9, w: .5, h: .04, y: .05, n: 4 }], { mat: M.metal, count: 14 }));
  // engine pods
  const X = 1.92, Y = .1;
  two.push(loft([{ z: -1.75, x: X, y: Y, w: .37, h: .37, n: 2.4 }, { z: -1.55, x: X, y: Y, w: .47, h: .46, n: 2.5 }, { z: -.6, x: X, y: Y, w: .56, h: .55, n: 2.7 }, { z: .6, x: X, y: Y, w: .57, h: .56, n: 2.8 }, { z: 1.7, x: X, y: Y, w: .53, h: .52, n: 2.5 }, { z: 2.3, x: X, y: Y, w: .49, h: .49, n: 2.1 }], { mat: M.paint, count: 36, caps: false, crease: .7 }));
  two.push(loft([{ z: -1.75, x: X, y: Y, w: .37, h: .37, n: 2.4 }, { z: -1.6, x: X, y: Y, w: .33, h: .33, n: 2.2 }, { z: -.9, x: X, y: Y, w: .3, h: .3, n: 2 }], { mat: M.dark, count: 28, caps: false, flip: true }));
  two.push(loft([{ z: -2.35, x: X, y: Y, w: .015, h: .015, n: 2 }, { z: -2.0, x: X, y: Y, w: .13, h: .13, n: 2 }, { z: -1.2, x: X, y: Y, w: .2, h: .2, n: 2 }], { mat: M.metal, count: 18 }));
  // nozzle: a collar, a gap, petals, the hot inside
  two.push(loft([{ z: 2.24, x: X, y: Y, w: .52, h: .52, n: 2 }, { z: 2.3, x: X, y: Y, w: .545, h: .545, n: 2 }, { z: 2.42, x: X, y: Y, w: .545, h: .545, n: 2 }, { z: 2.48, x: X, y: Y, w: .5, h: .5, n: 2 }], { mat: M.dark, count: 36, sharp: true, sub: 1, caps: false }));
  two.push(loft([{ z: 2.46, x: X, y: Y, w: .47, h: .47, n: 2 }, { z: 2.75, x: X, y: Y, w: .46, h: .46, n: 2 }, { z: 3.06, x: X, y: Y, w: .405, h: .405, n: 2 }], { mat: M.exhaust, count: 40, caps: false }));
  two.push(loft([{ z: 3.06, x: X, y: Y, w: .405, h: .405, n: 2 }, { z: 3.05, x: X, y: Y, w: .37, h: .37, n: 2 }, { z: 2.8, x: X, y: Y, w: .35, h: .35, n: 2 }, { z: 2.3, x: X, y: Y, w: .24, h: .24, n: 2 }], { mat: M.core, count: 32, caps: 'end', flip: true, sharp: true, sub: 2 }));
  // a raised spine and side intake on each pod, light ring at its waist
  two.push(loft([{ z: -1.2, x: X, y: Y + .47, w: .03, h: .03, n: 3 }, { z: -.5, x: X, y: Y + .56, w: .13, h: .1, n: 4 }, { z: 1.2, x: X, y: Y + .56, w: .13, h: .1, n: 4 }, { z: 2.1, x: X, y: Y + .5, w: .05, h: .05, n: 3 }], { mat: M.dark, count: 14 }));
  two.push(loft([{ z: -.7, x: X + .5, y: Y + .02, w: .1, h: .16, n: 4 }, { z: .3, x: X + .56, y: Y + .02, w: .1, h: .2, n: 4 }, { z: 1.5, x: X + .5, y: Y + .02, w: .06, h: .12, n: 4 }], { mat: M.accent, count: 14 }));
  two.push(loft([{ z: 1.93, x: X, y: Y, w: .53, h: .525, n: 2.3 }, { z: 1.945, x: X, y: Y, w: .545, h: .54, n: 2.3 }, { z: 1.985, x: X, y: Y, w: .54, h: .535, n: 2.3 }, { z: 2.0, x: X, y: Y, w: .52, h: .515, n: 2.3 }], { mat: M.line, count: 36, sharp: true, sub: 1, caps: false }));
  // wing between body and pod, with a lit leading edge
  two.push(blade([{ p: [.45, .08, -1.9], chord: 3.6, thick: .11 }, { p: [1.0, .1, -1.0], chord: 2.7, thick: .075 }, { p: [1.6, .12, -.3], chord: 1.9, thick: .06 }], [0, 1, 0], { mat: M.paint }));
  two.push(bar([[.98, .1, -1.03], [1.2, .11, -.77], [1.46, .12, -.47]], .012, .014, M.line));
  // fins: canted out over the pods, swept back hard
  const C = Math.cos(.62), S = Math.sin(.62), fx = X + .14, fy = Y + .5;
  const F = (s, z) => [fx + S * s, fy + C * s, z];
  two.push(blade([{ p: F(-.06, .55), chord: 1.95, thick: .06 }, { p: F(.5, 1.12), chord: 1.55, thick: .045 }, { p: F(1.05, 1.75), chord: 1.12, thick: .03 }, { p: F(1.42, 2.3), chord: .72, thick: .016 }], [C, -S, 0], { mat: M.paint }));
  two.push(blade([{ p: F(.62, 1.262), chord: 1.44, thick: .047 }, { p: F(.84, 1.512), chord: 1.27, thick: .041 }], [C, -S, 0], { mat: M.accent }));
  two.push(bar([F(1.43, 2.28), F(1.44, 2.6), F(1.43, 3.04)], .02, .014, M.tail));
  two.push(bar([F(.02, .6), F(.5, 1.105), F(1.05, 1.735), F(1.4, 2.26)], .008, .012, M.line));
  // small winglets low on the outside
  two.push(blade([{ p: [X + .46, -.08, .5], chord: 1.4, thick: .045 }, { p: [X + .86, -.3, 1.15], chord: .95, thick: .025 }, { p: [X + .98, -.4, 1.45], chord: .66, thick: .012 }], [.45, 1, 0], { mat: M.dark }));
  two.push(bar([[X + .98, -.4, 1.45], [X + .985, -.4, 2.1]], .014, .014, M.line));
  // hover plates under the pods and the nose
  two.push(loft([{ z: -1.0, x: X, y: -.47, w: .16, h: .03, n: 5 }, { z: 1.4, x: X, y: -.49, w: .22, h: .03, n: 5 }], { mat: M.hover, count: 12, sharp: true, sub: 1 }));
  // the rear: a wing between the pods carrying the light bar
  one.push(skin([-1.5, -.8, 0, .8, 1.5].map((x) => { const y = .5 - Math.abs(x) * .1, z = 2.05 + Math.abs(x) * .12; return [[0, 0], [.1, .035], [.5, .045], [.6, 0], [.5, -.03], [.1, -.03]].map(([c, t]) => new THREE.Vector3(x, y + t, z + c)); }), { mat: M.dark, crease: .5 }));
  one.push(bar([[-1.42, .372, 2.79], [-.8, .435, 2.72], [0, .515, 2.66], [.8, .435, 2.72], [1.42, .372, 2.79]], .02, .02, M.tail));
  const g = mergeGeometries([...one, ...two, ...two.map(mirror)].map((q) => { const p = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'uv', 'mat'].includes(k)) p.deleteAttribute(k); return p; }));
  return mergeVertices(g, 1e-4);
}
