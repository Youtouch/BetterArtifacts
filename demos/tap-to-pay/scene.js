// Pocketfern: the second after a payment goes through, filmed like a product. A phone built from one outline, a studio of
// softboxes, and four things that can happen: a check, a card that takes off, a receipt that prints, a fern that opens.
import * as THREE from 'three';
import { Pass, Pipeline } from '../lib/pipeline.js';
import { clamp, lerp, smooth, rng } from '../lib/util.js';
import * as UI from './ui.js';
import * as SH from './shaders.js';
import { OPTIONS, LOOP } from './options.js';
import { story, spring, BEATS } from './story.js';
export { THREE, Pipeline, OPTIONS, LOOP, story, BEATS };

const W = 1, H = 2.08, CARD = { w: .8279, h: .5181, d: .0075, y: .4915 }, WALLZ = -1.15, RING = -.1986, ROW1 = -.218;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;
const lin = (hex) => { const h = String(hex || '#888888'); return [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2 || 0); };
const mixc = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const py = (y) => (.5 - y / UI.UH) * 2.024; // screen points to phone space

/** A slab with rounded corners: `profile` is a list of [inset, z, normal out, normal z] from front to back. */
function slab(w, h, r, profile, { seg = 14, front = false, back = false } = {}) {
  const pos = [], nor = [], idx = [], ring = [];
  for (let c = 0; c < 4; c++) for (let i = 0; i <= seg; i++) { const a = (c + i / seg) * PI / 2; ring.push([Math.cos(a), Math.sin(a), [1, -1, -1, 1][c], [1, 1, -1, -1][c]]); }
  const N = ring.length;
  for (const [ins, z, no, nz] of profile) for (const [cx, cy, sx, sy] of ring) { const rr = Math.max(.0005, r - ins); pos.push(sx * (w / 2 - ins - rr) + cx * rr, sy * (h / 2 - ins - rr) + cy * rr, z); nor.push(cx * no, cy * no, nz); }
  for (let k = 0; k + 1 < profile.length; k++) for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + (i + 1) % N; idx.push(a, a + N, b, b, a + N, b + N); }
  const cap = (k, z, s) => { const at = pos.length / 3; pos.push(0, 0, z); nor.push(0, 0, s); for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + (i + 1) % N; s > 0 ? idx.push(at, a, b) : idx.push(at, b, a); } };
  if (front) cap(0, profile[0][1], 1); if (back) cap(profile.length - 1, profile.at(-1)[1], -1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
const bevel = (z0, ins, n = 5, dir = 1) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * PI / 2, s = Math.sin(a), c = Math.cos(a); return dir > 0 ? [ins * (1 - s), z0 - ins + ins * c, s, c] : [ins * (1 - c), -(z0 - ins) - ins * s, c, -s]; });

export function make({ renderer, pipe }) {
  const val = (value) => ({ value });
  const U = { uL: val(V3(-.44, .62, 1).normalize()), uWall: val(V3()), uAccent: val(V3()), uT: val(0), uSweep: val(0), uTau: val(-1), uRings: val(0), uFerns: val(0), uBloom: val(0), uCenter: val(V3()), uGlowCol: val(V3()), uOcc: val([0, 1, 2].map(() => new THREE.Matrix4())), uOccS: val([0, 1, 2].map(() => new THREE.Vector4())), uC1: val(V3()), uC2: val(V3()), uC3: val(V3()), uInv: val(new THREE.Matrix4()), uRound: val(20), uGobo: val(null), uPx: val(.003) };
  const mat = (vertexShader, fragmentShader, extra = {}, opts = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...U, ...extra }, ...opts });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, .5, 30);
  const add = (g, m, order = 0) => { const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.frustumCulled = false; o.renderOrder = order; scene.add(o); return o; };
  const ani = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (cv) => { const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = ani; return t; };

  // the flat drawings, kept by what they depend on; the oldest go when a color is being dragged
  const kept = new Map(); let fontKey = 0;
  const flat = (key, draw) => { key = fontKey + key; let t = kept.get(key); if (t) { kept.delete(key); kept.set(key, t); return t; } t = tex(draw()); kept.set(key, t); if (kept.size > 26) { const [k, old] = kept.entries().next().value; old.dispose(); kept.delete(k); } return t; };

  // ---- the phone
  const depth = .054, bodyM = mat(SH.METALVS, SH.METAL, { uMetal: val(V3()), uBand: val(1), uPx: U.uPx }), body = add(slab(W, H, .172, [...bevel(depth, .019, 7), ...bevel(depth, .019, 7, -1)], { back: true, seg: 18 }), bodyM);
  const btnM = mat(SH.METALVS, SH.METAL, { uPx: U.uPx, uMetal: bodyM.uniforms.uMetal, uBand: val(0) });
  const buttons = [[.503, .42, .26], [-.503, .5, .15], [-.503, .30, .15], [-.503, .70, .07]].map(([x, y, l]) => { const g = slab(.034, l, .016, [...bevel(.011, .006, 4), ...bevel(.011, .006, 4, -1)], { seg: 5, front: true, back: true }); g.rotateY(PI / 2 * Math.sign(x)); const o = add(g, btnM); o.local = new THREE.Matrix4().makeTranslation(x, y, 0); return o; });
  const glassM = mat(SH.VS, SH.GLASS, { uPay: val(null), uDoneT: val(null), uSheetT: val(null), uTop: val(null), uDone: val(0), uFill: val(0), uSheet: val(0), uSpin: val(0), uCheck: val(-1), uOut: val(0), uSheen: val(0), uSheenK: val(0), uPulse: val(0), uLean: val(0), uLeanT: val(0), uCanvas: val(V3(...lin(UI.PAPER))) });
  const glass = add(slab(W, H, .172, [[.027, depth + .0026, 0, 1], [.0225, depth + .0018, .12, .99], [.0175, depth - .0006, .3, .95]], { front: true, seg: 18 }), glassM);

  // ---- the card, the receipt
  const cardM = mat(SH.VS, SH.CARD, { uFront: val(tex(UI.cardPrint(false))), uBack: val(tex(UI.cardPrint(true))), uLift: val(0), uStamp: val(0), uClip: val(-9), uShape: val(V3(CARD.w, CARD.h, CARD.d)) });
  let cardR = -1; const card = add(new THREE.BufferGeometry(), cardM);
  const shapeCard = (round) => { if (round === cardR) return; cardR = round; card.geometry.dispose(); card.geometry = slab(CARD.w, CARD.h, Math.max(.006, round / 390 * .944), [...bevel(CARD.d, .003, 3), ...bevel(CARD.d, .003, 3, -1)], { front: true, back: true, seg: 12 }); };
  const ROWS = 72, PW = .9, PL = PW * UI.RECEIPT[1] / UI.RECEIPT[0], pg = new THREE.BufferGeometry(), pp = new Float32Array((ROWS + 1) * 6), pn = new Float32Array((ROWS + 1) * 6), pu = [], pi = [];
  for (let i = 0; i <= ROWS; i++) { pu.push(0, i / ROWS, 1, i / ROWS); if (i < ROWS) pi.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3).setUsage(THREE.DynamicDrawUsage)); pg.setAttribute('normal', new THREE.BufferAttribute(pn, 3).setUsage(THREE.DynamicDrawUsage)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2)); pg.setIndex(pi);
  const paperM = mat(SH.PAPERVS, SH.RECEIPT, { uPaper: val(tex(UI.receipt())), uTorn: val(0), uCreaseV: val(.5), uCreaseK: val(0), uFade: val(1), uTint: val(V3(1, 1, 1)) }, { side: THREE.DoubleSide }), paper = add(pg, paperM);

  // ---- ferns and petals
  const blade = new THREE.InstancedBufferGeometry(); { const p = [], ix = [], n = 7; for (let j = 0; j <= n; j++) for (const u of [-1, -.5, 0, .5, 1]) p.push(u, 1 - (1 - j / n) ** 1.6, 0); for (let j = 0; j < n; j++) for (const k of [0, 1, 2, 3]) { const a = j * 5 + k; ix.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); } blade.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); blade.setIndex(ix); }
  const petals = []; { const r = rng(5), A = [], B = [], FR = 17;
    for (let f = 0; f < FR; f++) { const a = f / FR * PI * 2 + (r() - .5) * .22 + .2, len = (f % 2 ? .62 : .92) * (.85 + r() * .3) * (1 + .15 * Math.abs(Math.sin(a))), del = r(), lean = (f % 2 ? .28 : 0) + (r() - .5) * .2, hue = r() * .75;
      for (let i = 0; i < 30; i++) for (const s of [-1, 1]) { A.push(a, .10 + i / 30 * .90 + (s > 0 ? .012 : 0), s, 0); B.push(len, del, lean, clamp(hue + (r() - .5) * .3)); }
      for (let i = 0; i < 12; i++) { A.push(a, (i + .5) / 12, 0, 1); B.push(len, del, lean, hue); } }
    for (const [n, lay, len] of [[11, 1, .54], [9, .55, .43], [8, .0, .29]]) for (let i = 0; i < n; i++) { A.push((i + lay * .7) / n * PI * 2 + (r() - .5) * .12, lay, r(), 3); B.push(len * (.92 + r() * .16), r(), r(), r()); } for (let i = 0; i < 150; i++) { A.push(r() * PI * 2, r(), r(), 2); B.push(.55 + r() * .7, r(), r(), r()); }
    blade.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); blade.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); blade.instanceCount = A.length / 4; }
  const leafU = { uGrow: val(0), uGather: val(0), uPetals: val(1), uSpread: val(1), uTravel: val(1), uKeep: val(0), uBase: val(V3(0, RING, depth + .004)), uHome: val(V3(-.2, py(330), depth + .01)), uLeafA: val(V3()), uLeafB: val(V3()), uPet1: val(V3()), uPet2: val(V3()) };
  const leaves = add(blade, mat(SH.LEAFVS, SH.LEAF, leafU, { side: THREE.DoubleSide }));
  // their shadow on the wall is soft, so a much plainer blade will do
  const plain = new THREE.InstancedBufferGeometry(); plain.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1, .35, 0, 1, .35, 0, -.9, .7, 0, .9, .7, 0, 0, 1, 0], 3)); plain.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5]); for (const n of ['aA', 'aB']) plain.setAttribute(n, blade.attributes[n]); plain.instanceCount = blade.instanceCount;
  const shadowScene = new THREE.Scene(), leafShadow = new THREE.Mesh(plain, mat(`#define SHADOW\n${SH.LEAFVS}`, SH.SHADOWFS, leafU, { side: THREE.DoubleSide, depthTest: false })); leafShadow.frustumCulled = false; leafShadow.matrixAutoUpdate = false; shadowScene.add(leafShadow);
  const shadowRT = new THREE.WebGLRenderTarget(320, 320, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });

  // ---- the room
  U.uGobo.value = tex(UI.gobo()); U.uGobo.value.anisotropy = 1;
  const wallM = mat(SH.VS, SH.WALL, { uLeafShadow: val(shadowRT.texture), uPhoneAt: val(new THREE.Vector2()), uLeafOn: val(0) }), wall = add(new THREE.PlaneGeometry(16, 16), wallM); wall.matrix.makeTranslation(0, 0, WALLZ);
  const halo = add(new THREE.PlaneGeometry(2, 2), mat(SH.HALOVS, SH.HALO, {}, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }), 5);
  const nearU = { uNear: val(V3()), uLod: val(3) }, near = [0, 1].map(() => add(new THREE.PlaneGeometry(2, 2), mat(SH.HALOVS, SH.NEAR, nearU, { transparent: true, depthWrite: false, depthTest: false }), 9));
  const final = new Pass(SH.FINAL, { src: null, glow: null, res: new THREE.Vector2(), bloom: 0, seed: 0, fade: new THREE.Vector3(), fadeAt: 0 });

  const M = new THREE.Matrix4(), P = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = V3(1, 1, 1), tmp = V3();
  const pose = (out, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => out.compose(tmp.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), one.set(s, s, s));
  const occlude = (i, m, x, y, r, k, off) => { const inv = U.uOcc.value[i]; inv.copy(m); if (off) inv.multiply(off); inv.invert(); U.uOccS.value[i].set(x, y, r, k); };

  /** The receipt as a row of strips: how far along, then where each strip goes in phone space (y up, z to the reader). */
  const ang = new Float32Array(ROWS + 1), mid = { y: 0, z: 0 };
  function bendPaper(st) {
    const { k, tau } = st, out = smooth(0, BEATS.tear - .06, k), free = smooth(BEATS.tear, BEATS.tear + .16, k), fold = smooth(BEATS.fold, .93, k), into = smooth(BEATS.fold + .06, 1, k);
    const step = Math.floor(out * 13), jerk = clamp((step + smooth(0, .55, out * 13 - step)) / 13, 0, 1), e = lerp(jerk, 1, free) * PL, ds = PL / ROWS;
    // from the slot up: leaning back a little, then the end of the roll curls toward the reader
    let y = H / 2 - (PL - e), z = 0; const slotY = H / 2; const flutter = Math.sin(tau * 21) * .012 * (1 - free) + Math.sin(tau * 5) * .03;
    for (let i = ROWS; i >= 0; i--) { const s = (ROWS - i) * ds - (PL - e), d = i * ds; // d: from the tip
      const print = s < 0 ? 0 : -.30 * smooth(0, .5, s) * smooth(.1, .6, e) + (3.0 * Math.exp(-d / .035) + .34 * Math.exp(-d / .4)) * smooth(.02, .24, s) + flutter * s * 2;
      const lie = (.24 * Math.sin((i / ROWS) * PI * 2 + tau * 3) + 1.5 * Math.exp(-d / .06) - .9 * Math.exp(-(PL - d) / .10)) * (1 - fold) - .05;
      const crease = i < ROWS * .5 ? fold * PI * .985 : 0, crease2 = 0; ang[i] = lerp(print, lie, free) + crease + crease2; }
    const rows = []; let py0 = lerp(y, -.36 + .20 * 0, free), pz0 = lerp(0, .46, free) + Math.sin(free * PI) * .16; // the bottom edge
    const up = Math.sin(clamp((k - BEATS.tear) / .3) * PI) * .05;
    y = py0 + up; z = pz0; let cy = 0, cz = 0;
    for (let i = ROWS; i >= 0; i--) { rows[i] = [y, z]; cy += y; cz += z; y += Math.cos(ang[Math.max(0, i - 1)]) * ds; z += Math.sin(ang[Math.max(0, i - 1)]) * ds; }
    cy /= ROWS + 1; cz /= ROWS + 1; const sx = lerp(1, .866 / PW, into), sy = lerp(1, .30, into), ty = lerp(cy, ROW1, into), tz = lerp(cz, depth + .012, into);
    for (let i = 0; i <= ROWS; i++) { const a = ang[i], [ry, rz] = rows[i], yy = ty + (ry - cy) * sy, zz = tz + (rz - cz) * lerp(1, .05, into), ny = -Math.sin(a), nz = Math.cos(a);
      for (let c = 0; c < 2; c++) { const o = (i * 2 + c) * 3; pp[o] = (c ? .5 : -.5) * PW * sx; pp[o + 1] = yy; pp[o + 2] = zz; pn[o] = 0; pn[o + 1] = ny; pn[o + 2] = nz; } }
    pg.attributes.position.needsUpdate = pg.attributes.normal.needsUpdate = true; mid.y = ty; mid.z = tz;
    paperM.uniforms.uTorn.value = free > 0 ? 1 : 0; paperM.uniforms.uCreaseK.value = fold; paperM.uniforms.uFade.value = 1 - smooth(.95, 1, k);
    return { e, free, len: PL * sy * lerp(1, .5, fold), slotY };
  }

  return { redrawText() { fontKey++; cardM.uniforms.uFront.value = tex(UI.cardPrint(false)); cardM.uniforms.uBack.value = tex(UI.cardPrint(true)); paperM.uniforms.uPaper.value = tex(UI.receipt()); },
    frame({ tokens: tk, t, w, h }) {
      const st = story(tk, t), { k, tau, payoff } = st, tall = w / h < 1.15, live = k > 0 && t < st.ready, turn = t / LOOP * PI * 2, num = (n, d = 0) => (Number.isFinite(+tk[n]) ? +tk[n] : d);
      const isCard = payoff === 'card', isPaper = payoff === 'receipt', isBloom = payoff === 'bloom', wallC = lin(tk.backdrop), acc = lin(tk.accent), travel = num('travel', 1), tilt = num('tilt') * PI / 180;
      U.uT.value = t * 6 / LOOP; U.uTau.value = tau; U.uWall.value.set(...wallC); U.uAccent.value.set(...acc); U.uRings.value = num('rings'); U.uFerns.value = num('ferns'); U.uRound.value = num('round', 20);
      U.uC1.value.set(...lin(tk['card-a'])); U.uC2.value.set(...lin(tk['card-b'])); U.uC3.value.set(...lin(tk['card-c'])); bodyM.uniforms.uMetal.value.set(...lin(tk.metal));

      // where the phone floats, how the picture is framed
      const hit = tau > 0 ? Math.exp(-tau * 7) : 0, sh = num('shake') * hit * .016, dip = isPaper ? smooth(st.A - .3, st.A + .35, t) * (1 - smooth(lerp(st.A, st.end, BEATS.tear), lerp(st.A, st.end, BEATS.tear + .2), t)) : 0;
      const wide = isPaper ? dip : isBloom ? smooth(st.A - .1, lerp(st.A, st.end, .4), t) * (1 - smooth(lerp(st.A, st.end, .8), st.ready, t)) : 0;
      const F = tall ? { x: 0, y: -.155, V: 1.98 + wide * (isPaper ? .30 : .16), side: .62 } : { x: .43 + wide * (isPaper ? .06 : -.03), y: -.30 + (isBloom ? .20 * wide : 0), V: 1.64 + wide * (isPaper ? .30 : .24), side: 1 };
      if (tall) { const grow = F.V * Math.max(1, .8 * h / w) - F.V; F.V += grow; F.y += grow / 2 * .86; } // a taller screen shows more of the phone, not more wall
      const lean = st.lean, buzz = t < st.A ? st.hold ** 3 * .0022 * num('shake') : 0; // it goes to the reader, and springs back with the answer
      const X = F.x - lean * .035 * F.side + Math.sin(tau * 88) * (sh + buzz), Y = F.y - dip * (tall ? .77 : .89) + Math.sin(turn) * .012 + Math.cos(tau * 71) * sh * .7, yaw = -tilt * F.side * (1 - .55 * lean) * (1 + .16 * Math.sin(turn)) + (isCard && live ? Math.sin(k * PI) * .10 : 0);
      pose(P, X, Y + lean * .03, lean * .30, tilt * .22 - lean * .13 + Math.cos(turn) * .012, yaw, -tilt * .30 * F.side * (1 - .5 * lean) + Math.sin(turn * 2) * .004);
      camera.aspect = w / h; camera.fov = 21; camera.updateProjectionMatrix(); const D = F.V / 2 / Math.tan(camera.fov * PI / 360); camera.position.set(Math.sin(turn) * .05, .02 + Math.cos(turn) * .03, D - .05 * smooth(0, st.A, t) * (1 - st.leave)); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
      U.uPx.value = F.V / h; body.matrix.copy(P); glass.matrix.copy(P); for (const b of buttons) b.matrix.multiplyMatrices(P, b.local); U.uInv.value.copy(P).invert(); occlude(0, P, W / 2, H / 2, .17, .92);
      wallM.uniforms.uPhoneAt.value.set(F.x - .02, F.y + .30); U.uSweep.value = -.35 + .16 * Math.sin(turn) + (tau > 0 ? .9 * (1 - Math.exp(-tau * 1.4)) * (1 - st.leave) : 0) * .5;

      // the screen
      const G = glassM.uniforms, check = payoff === 'check', a = tk.accent, r = num('round', 20), key = `${a}${r}`;
      G.uPay.value = flat(`pay${check}${key}`, () => UI.lower(check ? 'wait' : 'pay', a, r)); G.uDoneT.value = flat(`done${check}${key}`, () => UI.lower(check ? 'check' : 'done', a, r)); G.uSheetT.value = flat(`sheet${payoff}${key}`, () => UI.sheet(a, r, payoff)); G.uTop.value = flat(`top${a}`, () => UI.top(a));
      G.uDone.value = st.done; { const m = P.elements, nx = m[8], ny = m[9], nz = m[10], vx = camera.position.x - X, vy = camera.position.y - Y, vz = camera.position.z, l = Math.hypot(vx, vy, vz), d = (nx * vx + ny * vy + nz * vz) / l, rz = 2 * d * nz - vz / l; G.uSheen.value = ((2 * d * nx - vx / l) + .55 * (2 * d * ny - vy / l)) / rz + lerp(.52, -.56, smooth(st.A - .3, st.A + 1.5, t)); G.uSheenK.value = 1.3; } G.uFill.value = st.fill; G.uSheet.value = st.sheet; G.uLean.value = clamp(st.lean); G.uLeanT.value = Math.max(0, t); G.uSpin.value = turn * 6 + Math.sin(turn * 4) * .5; G.uCheck.value = check ? spring(tau / .3, .3 + st.o) * (tau > 0 ? 1 : 0) : -1; G.uPulse.value = tau > 0 ? Math.exp(-tau * 4.2) * Math.min(1, tau * 24) : 0;

      // the card
      shapeCard(r); const cu = cardM.uniforms; let lift = 0, cy = CARD.y, cx = 0, rx = 0, ry = 0, rz = 0, cz = depth + .0045 - CARD.d;
      if (isCard && k > 0 && k < 1) {
        const u = smooth(0, .34, k), d = smooth(.62, .92, k); lift = u * (1 - d) + Math.sin(clamp(k / .5) * PI) * st.o * .10;
        const spin = 1 - (1 - clamp(k / .46)) ** 2.6; ry = PI * (spin * .94 + smooth(.40, .72, k) * .14 + smooth(.62, .94, k) * .92);
        cx = (tall ? -.05 : -.29) * lift; cy = CARD.y + .13 * smooth(.3, .6, k) + (tall ? -.30 : -.01) * lift; cz += lift * (tall ? .66 : 1.05) * travel; rx = -.20 * lift + Math.sin(k * 9) * .03 * lift; rz = .17 * lift; ry += (tall ? .1 : .16) * lift;
        G.uOut.value = smooth(0, .08, lift) * 1;
      } else { G.uOut.value = 0; if (isCard && st.hold > 0) { const u = smooth(.25, 1, st.hold); lift = .05 * u; cz += .07 * u * travel; rx = -.05 * u; ry = .07 * u; rz = Math.sin(t * 60) * .004 * u; G.uOut.value = smooth(0, .3, u); } }
      cz += Math.abs(Math.sin(ry)) * CARD.w * .5 + Math.abs(Math.sin(rx)) * CARD.h * .5 * clamp(lift * 4); pose(M, cx, cy, cz, rx, ry, rz); card.matrix.multiplyMatrices(P, M); occlude(1, card.matrix, CARD.w / 2, CARD.h / 2, r / 390 * .944, lift > .004 ? .78 : 0);
      if (isCard && k >= 1) cy += .13 * (1 - spring(st.settle, st.o)); cu.uLift.value = lift * Math.max(.35, travel); cu.uStamp.value = isCard ? smooth(.45, .5, k) * (1 - st.leave) : 0; cu.uClip.value = st.sheet > .001 ? py(836 - 586 * st.sheet) : -9;

      // the receipt
      paper.visible = isPaper && k > 0 && k < 1; if (paper.visible) { const b = bendPaper(st); paper.matrix.copy(P); const on = b.free; pose(M, 0, lerp(H / 2 + b.e * .5, mid.y, on), lerp(-.03, mid.z, on)); M.premultiply(P); occlude(2, M, PW / 2, lerp(b.e * .46, b.len / 2, on), .01, .8 * paperM.uniforms.uFade.value); } else U.uOccS.value[2].w = 0;

      // the fern
      const grow = isBloom ? smooth(-.03, .50, k) * (1 - smooth(BEATS.gather, .99, k)) : 0; leaves.visible = isBloom && k > 0 && k < 1;
      if (leaves.visible) { leafU.uGrow.value = grow; leafU.uKeep.value = tall ? 0 : 1; leafU.uGather.value = smooth(.66, 1, k); leafU.uSpread.value = st.o * 1.6; leafU.uTravel.value = travel * (1 + st.o * .12 * Math.sin(clamp(k / .5) * PI)) * (tall ? .84 : 1); leaves.matrix.copy(P); leafShadow.matrix.copy(P); leafShadow.matrixWorldNeedsUpdate = leaves.matrixWorldNeedsUpdate = true;
        leafU.uLeafA.value.set(...mixc(acc, [0, .05, .03], .25)); leafU.uLeafB.value.set(...mixc(acc, [.62, .82, .12], .62)); leafU.uPet1.value.set(...mixc(lin(tk['card-b']), [1, .98, .93], .90)); leafU.uPet2.value.set(...mixc(lin(tk['card-b']), lin(tk['card-a']), .30)); }
      const flash = tau > 0 && !check ? Math.exp(-tau * 2.6) * Math.min(1, tau * 14) : 0; U.uBloom.value = isBloom ? (flash * .6 + .16 * grow) : flash * .4; if (tau < 0) U.uBloom.value = .42 * st.lean; U.uGlowCol.value.set(...mixc([1, .93, .72], acc, tau < 0 ? .12 : isBloom ? .05 : .3)); U.uCenter.value.set(0, RING, .22).applyMatrix4(P);
      halo.visible = tau > 0 && U.uBloom.value > .01 && isBloom; pose(M, 0, RING, depth + .02, 0, 0, 0, 1.5); halo.matrix.multiplyMatrices(P, M);

      // leaves by the lens
      nearU.uNear.value.set(...wallC.map((c) => c * (c * .5 + .1))); const sway = Math.sin(turn) * .04, half = F.V / 2, hw = half * w / h, zoom = 1 - 1.3 / D; for (const n of near) n.visible = num('ferns') > .02;
      pose(near[0].matrix, (hw + .05) * zoom, -(half + (tall ? -.1 : .12)) * zoom, 1.3, 0, 0, .75 + sway, .52); pose(near[1].matrix, -(hw + .02) * zoom, (half + .1) * zoom, 1.3, 0, 0, 3.75 - sway, tall ? .4 : .5);
      for (const o of scene.children) o.matrixWorldNeedsUpdate = true;

      wallM.uniforms.uLeafOn.value = leaves.visible ? 1 : 0;
      if (leaves.visible) { renderer.setRenderTarget(shadowRT); const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0, 1); renderer.render(shadowScene, camera); renderer.setClearColor(cc, ca); }
      const T = pipe.targets(w, h); renderer.setRenderTarget(T.main); renderer.render(scene, camera);
      const n = Math.min(6, T.chain.length); let src = T.main; for (let i = 0; i < n; i++) { pipe.down.set({ src: src.texture, cut: i ? 0 : 1.25 }); pipe.down.u.px.value.set(1 / src.width, 1 / src.height); pipe.down.render(renderer, T.chain[i]); src = T.chain[i]; }
      const auto = renderer.autoClear; renderer.autoClear = false; for (let i = n - 1; i > 0; i--) { pipe.up.set({ src: T.chain[i].texture, gain: .8 }); pipe.up.u.px.value.set(1 / T.chain[i].width, 1 / T.chain[i].height); pipe.up.render(renderer, T.chain[i - 1]); } renderer.autoClear = auto;
      final.set({ src: T.main.texture, glow: T.chain[0].texture, bloom: .085, seed: (t * 24 | 0) % 97, fadeAt: tall ? .30 : 0 }); final.u.res.value.set(w, h); final.u.fade.value.set(...wallC); final.render(renderer, null);
    } };
}
