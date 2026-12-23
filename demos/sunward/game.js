// The playable run: a fixed-step simulation that fills the same fields demo() in scene.js works out for the loop.
import { clamp, lerp } from '../lib/util.js';
import { track, archesIn, HALF, ARCH } from './scene.js';
export const DT = 1 / 120, RUN = 40, RINGS = 310;
const hash = (i) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
/** Boost ring number i: where along the track, and how far to the side. */
const ring = (i) => ({ i, s: i * RINGS + 96, x: (hash(i) * 2 - 1) * 6 });
export const fresh = () => ({ time: 0, s: ARCH * 11 + 60, from: ARCH * 11 + 60, speed: 0, x: 0, vx: 0, slip: 0, bank: 0, lean: 0, boost: 0, on: false, spent: false, age: -1, off: -1, meter: .8, scrape: 0, slow: 0, go: 0, arches: [], rings: [], hits: {}, fin: -1, flash: .5, gate: 0, over: false, dist: 0, got: 0, events: [] });
export function step(g, tk, keys) {
  const n = (k) => Number(tk[k]), v0 = n('cruise') / 3.6; g.time += DT; g.over = g.time >= RUN;
  const steer = g.over ? clamp(-g.x * .4 - g.vx * .12, -1, 1) : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  // boost: held down, spends the meter; a spent meter needs a new press
  if (!keys.boost) g.spent = false;
  const want = !g.over && keys.boost && !g.spent && g.meter > (g.on ? 0 : .06);
  if (want && !g.on) { g.age = 0; g.off = -1; g.events.push('boost'); } if (!want && g.on) { g.off = 0; g.events.push('release'); if (g.meter <= 0) g.spent = true; }
  g.on = want; if (g.age >= 0) g.age += DT; if (g.off >= 0) g.off += DT;
  g.meter = clamp(g.meter + (want ? -DT / Math.max(.3, n('hold')) : DT * .085)); if (g.meter <= 0) g.spent = true;
  const ku = 2.6 / Math.max(.05, n('rise')); g.boost += ((want ? 1 : 0) - g.boost) * (1 - Math.exp(-(want ? ku : 1.5) * DT));
  g.go += (1 - g.go) * (1 - Math.exp(-2.4 * DT)); g.speed = v0 * lerp(.45, 1, g.go) * (1 + n('gain') / 100 * g.boost) * (1 - g.slow) * (g.over ? lerp(1, .7, clamp((g.time - RUN) / 2)) : 1);
  // steering: thrust sideways, thrown outward by the bend
  const c = track(g.s, 0).curve; g.vx += (steer * 50 * Math.max(.6, g.speed / 119) - c * g.speed * g.speed * .27 - g.vx * 2.7) * DT; g.x += g.vx * DT; g.scrape = 0;
  if (Math.abs(g.x) >= HALF) { const sd = Math.sign(g.x); if (g.vx * sd > 5) g.events.push('hit'); g.x = sd * HALF; if (g.vx * sd > 0) g.vx *= -.22; g.touch = .14; g.side = sd; }
  if (g.touch > 0) { g.touch -= DT; g.scrape = g.side; g.slow = Math.min(.42, g.slow + 1.1 * DT); } else g.slow = Math.max(0, g.slow - .55 * DT);
  g.lean += ((-steer * .40 - g.vx * .006 - c * 26) - g.lean) * (1 - Math.exp(-7 * DT)); g.bank = clamp(g.lean, -.6, .6); g.slip = g.vx / Math.max(60, g.speed);
  const s0 = g.s; g.s += g.speed * DT; if (!g.over) g.dist = g.s - g.from;
  // rings and arches
  const i0 = Math.floor((g.s - 130) / RINGS); g.rings = [0, 1, 2, 3].map((k) => { const q = ring(i0 + k); return { ...q, hit: g.hits[q.i] === undefined ? -1 : g.time - g.hits[q.i] }; });
  for (const q of g.rings) if (q.s > s0 && q.s <= g.s && Math.abs(q.x - g.x) < 3 && !g.over) { g.hits[q.i] = g.time; g.meter = Math.min(1, g.meter + .3); g.got++; g.flash = .10; g.events.push('ring'); }
  if (Math.floor(g.s / ARCH) !== Math.floor(s0 / ARCH)) g.events.push('arch');
  g.arches = archesIn(g.s - 40, g.s + 1700); g.flash *= Math.exp(-7 * DT);
}
