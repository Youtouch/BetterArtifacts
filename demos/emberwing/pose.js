// How the bird moves over the loop: a few hand-set keys per joint, joined by smooth curves and baked into a small table
// that the shaders look up at any moment, past ones too (that is how feathers trail behind the wings).
import { clamp } from '../lib/util.js';
const K = {
  a1: [[0, 62], [.9, 68], [1.32, 60], [1.72, 44], [2.1, 37], [2.65, 34], [3.08, 60], [3.24, 34], [3.44, -22], [3.72, -14], [4.3, 46], [4.75, 62], [5.1, 44], [5.4, 38], [7.5, 38]],
  a2: [[0, -100], [.95, -92], [1.3, -10], [1.66, 40], [1.95, 25], [2.65, 20], [3.12, 50], [3.3, 14], [3.5, -34], [3.82, -34], [4.4, 34], [4.82, 52], [5.12, -20], [5.4, -48], [7.5, -48]],
  a3: [[0, -116], [1.05, -110], [1.4, -34], [1.76, 36], [2.05, 15], [2.65, 8], [3.16, 46], [3.36, 6], [3.56, -44], [3.9, -52], [4.46, 24], [4.88, 50], [5.16, -62], [5.4, -86], [7.5, -86]],
  fan: [[0, 0], [1.05, .02], [1.45, .4], [1.8, 1.04], [2.2, 1], [2.7, .97], [3.1, .86], [3.4, 1.06], [3.9, .8], [4.7, 1], [5.05, .35], [5.4, .08], [7.5, .08]],
  x: [[0, 0], [2.6, 0], [4.8, .4], [5.4, 0], [7.5, 0]],
  y: [[0, 2], [.4, 2.4], [1.05, 7.6], [1.6, 12.1], [2, 12.3], [2.7, 11.9], [3.12, 11.2], [3.5, 13.9], [4.1, 12.7], [4.72, 13.6], [5.1, 10.6], [5.4, 3.4], [7.5, 3]],
  z: [[0, -22], [1.6, -22], [3.2, -22.2], [4.72, -25], [5.1, -17], [5.4, -8], [7.5, -9]],
  grow: [[0, .5], [.5, .55], [1.7, 1], [7.5, 1]],
  pitch: [[0, .1], [1.2, .12], [1.75, -.1], [2.6, -.02], [3.12, .13], [3.46, -.16], [4, 0], [4.7, -.3], [5.05, .75], [5.4, 1.2], [7.5, 1.2]],
  roll: [[0, 0], [1.6, 0], [2.6, .03], [3.4, -.02], [4.4, .03], [5.1, .1], [5.4, .05], [7.5, 0]],
  neck: [[0, .8], [1.1, .7], [1.6, -.12], [2.1, .06], [2.8, .2], [3.2, .45], [3.5, -.1], [4.2, .15], [4.75, .35], [5.1, .6], [7.5, .6]],
  jaw: [[0, 0], [1.5, 0], [1.82, 1], [2.3, .85], [2.75, .08], [4.6, .05], [4.85, 1], [5.4, 1], [7.5, 1]],
  sweep: [[0, 1.6], [1, 1.5], [1.7, 0], [2.7, .05], [3.12, -.5], [3.4, .9], [3.8, .3], [4.75, -.7], [5.1, -1.6], [5.4, -2], [7.5, -2]],
  form: [[0, 0], [.55, 0], [1.05, .45], [1.62, 1], [5.36, 1], [5.47, 0], [7.5, 0]],
  glow: [[0, .1], [.3, .16], [.42, .7], [.9, .72], [1.45, .95], [1.82, 1.32], [2.2, 1.05], [3.05, .85], [3.42, 1.3], [4.1, .95], [4.8, 1.15], [5.3, 1.5], [5.4, 0], [7.5, 0]],
};
function curve(keys, t) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, k = clamp((t - t0) / h);
  const m = (j) => { if (j <= 0 || j >= keys.length - 1) return 0; const l = (keys[j][1] - keys[j - 1][1]) / (keys[j][0] - keys[j - 1][0]), r = (keys[j + 1][1] - keys[j][1]) / (keys[j + 1][0] - keys[j][0]); return l * r <= 0 ? 0 : 2 * l * r / (l + r); };
  const m0 = m(i) * h, m1 = m(i + 1) * h, k2 = k * k, k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * b + (k3 - k2) * m1;
}
export const SIZE = 320;
/** The clock of the flames: slows down while the wings open. */
export function flowAt(t, slow) { const a = 1.72, b = 2.95; return t < a ? t : t < b ? a + (t - a) * slow : a + (b - a) * slow + (t - b); }
export function bird(t, { beat = 1, lift = 0, slowmo = 1 } = {}) {
  const v = {}; for (const k in K) v[k] = curve(K[k], t);
  const s = clamp((t - 2.75) / .3) * clamp((4.3 - t) / .4); // how hard the wings beat
  for (const k of ['a1', 'a2', 'a3']) v[k] = 34 + (v[k] - 34) * (1 + (beat - 1) * .6 * s);
  const open = clamp((t - 1.2) / .5) * clamp((5.05 - t) / .3); v.a1 += lift * open; v.a2 += lift * open * 1.1; v.a3 += lift * open;
  const float = Math.sin(t * 2.1) * .18 * open; v.y += float + (v.y - 12.3) * (beat - 1) * .4 * s;
  v.flow = flowAt(t, slowmo); return v;
}
export function bake(opts) {
  const d = new Float32Array(SIZE * 4 * 4);
  for (let i = 0; i < SIZE; i++) {
    const p = bird(i / (SIZE - 1) * 8 - .5, opts), rows = [[p.x, p.y, p.z, p.grow], [p.a1, p.a2, p.a3, p.fan], [p.pitch, p.roll, p.neck, p.jaw], [p.sweep, p.form, p.glow, p.flow]];
    rows.forEach((r, j) => d.set(r, (j * SIZE + i) * 4));
  }
  return d;
}
