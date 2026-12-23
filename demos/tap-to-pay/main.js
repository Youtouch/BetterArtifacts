// Pocketfern on a review page: the picture, the stopwatch beside it, and the sounds. All three read story.js.
import { stage } from '../lib/stage.js';
import { rng } from '../lib/util.js';
import { make } from './scene.js';
import { story, BEATS } from './story.js';
import w5 from './figtree-500.woff2'; import w6 from './figtree-600.woff2'; import w7 from './figtree-700.woff2';
import still_today from './stills/today.webp';
import still_a from './stills/a.webp';
import still_b from './stills/b.webp';
import still_c from './stills/c.webp';
const stills = { today: still_today, a: still_a, b: still_b, c: still_c };

let world = null; const views = new Set();
if (typeof FontFace !== 'undefined') Promise.all([[500, w5], [600, w6], [700, w7]].map(([weight, src]) => new FontFace('Figtree', `url(${src})`, { weight: String(weight) }).load().then((f) => document.fonts.add(f)))).then(() => { world?.redrawText(); for (const v of views) v.redraw(); }).catch(() => {});

/* ---- sound: struck glass and wood, paper, air ---- */
let room = null;
function bus(ac) {
  if (room) return room;
  const n = Math.floor(ac.sampleRate * 2.2), ir = ac.createBuffer(2, n, ac.sampleRate), r = rng(11), noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), nd = noise.getChannelData(0);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += ((r() * 2 - 1) - lp) * (.55 - .42 * k); d[i] = lp * (1 - k) ** 3.2 * (i < 400 ? i / 400 : 1); } }
  for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
  const input = ac.createGain(), wet = ac.createGain(), conv = ac.createConvolver(), comp = ac.createDynamicsCompressor(), out = ac.createGain();
  conv.buffer = ir; wet.gain.value = .55; comp.threshold.value = -14; comp.ratio.value = 5; out.gain.value = .5; input.connect(comp); input.connect(conv).connect(wet).connect(comp); comp.connect(out).connect(ac.destination);
  return (room = { input, noise });
}
function kitOf(ac, tk) {
  const { input, noise } = bus(ac), now = ac.currentTime + .012, vol = Number(tk.volume) * .8, pitch = Number(tk.pitch), hold = .25 + Number(tk.ring) * 1.9, air = Number(tk.paper);
  const pan = (x) => { const p = ac.createStereoPanner(); p.pan.value = x; p.connect(input); return p; };
  const env = (p, at, peak, attack, dur) => { p.setValueAtTime(.0001, at); p.exponentialRampToValueAtTime(Math.max(.0002, peak), at + attack); p.exponentialRampToValueAtTime(.0001, at + attack + dur); };
  /** One struck note: a round body, and a bright partial that dies first, as on a marimba (wood) or a glass (glass). */
  const note = (f, { at = 0, g = .3, glass = .3, x = 0, len = 1 } = {}) => {
    if (vol <= 0) return; f *= pitch; const t0 = now + at, out = pan(x), a = ac.createGain(), car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain(); car.frequency.value = f; mod.frequency.value = f * (glass > .5 ? 3.01 : 4); env(mg.gain, t0, f * (.5 + glass * 1.6), .001, .05 + glass * .35); env(a.gain, t0, g * vol, .004, hold * len);
    mod.connect(mg).connect(car.frequency); car.connect(a).connect(out); const top = ac.createOscillator(), tg = ac.createGain(); top.frequency.value = f * 2.003; env(tg.gain, t0, g * vol * .22 * (.4 + glass), .002, hold * len * .45); top.connect(tg).connect(out); for (const o of [car, mod, top]) { o.start(t0); o.stop(t0 + hold * len + .1); } };
  /** Air or paper: noise through a band that slides from f0 to f1. */
  const puff = (f0, f1, dur, { at = 0, g = .3, q = .9, attack = .4, x = 0, to = x } = {}) => {
    if (vol * air <= 0) return; const t0 = now + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(), a = ac.createGain(), p = pan(x); s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f0, t0); b.frequency.exponentialRampToValueAtTime(f1, t0 + dur); p.pan.linearRampToValueAtTime(to, t0 + dur); env(a.gain, t0, g * vol * air * 1.6, dur * attack, dur * (1 - attack)); s.connect(b).connect(a).connect(p); s.start(t0, (f0 % 97) / 97); s.stop(t0 + dur + .1); };
  const thud = (f, g = .4, at = 0) => { if (vol <= 0) return; const t0 = now + at, o = ac.createOscillator(), a = ac.createGain(); o.frequency.setValueAtTime(f * 1.8, t0); o.frequency.exponentialRampToValueAtTime(f, t0 + .05); env(a.gain, t0, g * vol, .003, .16); o.connect(a).connect(input); o.start(t0); o.stop(t0 + .3); };
  return { note, puff, thud };
}
const HZ = (n) => 440 * 2 ** ((n - 69) / 12);
/** [seconds into the loop, what sounds] for these tokens. */
function score(tk) {
  const s = story(tk, 0), C = s.end - s.A, at = (k) => s.A + C * k, L = [[.04, (k) => { k.thud(120, .12); k.puff(320, 2400, Math.max(.2, s.A - .06), { g: .16, attack: .85, x: -.2, to: .1 }); [0, .33, .62].forEach((u, i) => k.note(HZ(64 + [0, 7, 12][i]), { at: s.A * u, g: .05 + i * .02, glass: .7, x: i * .2 - .2, len: .4 })); }]];
  const add = (t, f) => L.push([t, f]);
  if (s.payoff === 'check') { add(s.A, (k) => { k.note(HZ(76), { g: .30, glass: .1 }); k.note(HZ(83), { at: .11, g: .34, glass: .15 }); }); }
  if (s.payoff === 'card') {
    add(s.A, (k) => { k.thud(90, .22); k.puff(300, 2600, .55, { g: .30, attack: .55, x: .3, to: -.5 }); [64, 71, 76].forEach((n, i) => k.note(HZ(n), { at: i * .06, g: .24, glass: .2, x: -.3 + i * .3 })); });
    add(at(.42), (k) => { k.note(HZ(88), { g: .12, glass: .9, x: -.4 }); k.note(HZ(95), { at: .07, g: .08, glass: .9, x: -.2 }); });
    add(at(.66), (k) => k.puff(2400, 260, .45, { g: .26, attack: .6, x: -.5, to: .2 }));
    add(at(BEATS.land), (k) => { k.thud(150, .34); k.puff(3200, 1800, .05, { g: .30, attack: .05 }); k.note(HZ(76), { g: .26, glass: .25 }); k.note(HZ(83), { at: .09, g: .24, glass: .3 }); });
  }
  if (s.payoff === 'receipt') {
    add(s.A, (k) => { k.note(HZ(74), { g: .30, glass: .1 }); k.note(HZ(81), { at: .1, g: .26, glass: .1 }); });
    const p = C * (BEATS.tear - .06); for (let i = 0; i < 13; i++) add(s.A + p * i / 13, (k) => { k.puff(1900 + (i % 3) * 260, 1300, .055, { g: .24, q: 2.2, attack: .1, x: (i % 2) * .16 - .08 }); k.puff(5200, 4200, .035, { g: .07, attack: .1 }); k.thud(210 + (i % 2) * 24, .035); });
    add(at(BEATS.tear), (k) => { k.puff(2200, 6200, .17, { g: .42, q: .6, attack: .3, x: -.4, to: .4 }); k.puff(700, 1500, .4, { at: .1, g: .12, attack: .5 }); });
    add(at(BEATS.fold), (k) => k.puff(3400, 1200, .12, { g: .28, attack: .15 })); add(at(.88), (k) => k.puff(2600, 900, .10, { g: .22, attack: .15 }));
    add(s.end, (k) => { k.thud(170, .2); k.note(HZ(81), { g: .22, glass: .2 }); k.note(HZ(86), { at: .08, g: .2, glass: .2 }); });
  }
  if (s.payoff === 'bloom') {
    add(s.A, (k) => { k.thud(70, .28); k.puff(240, 1900, .9, { g: .14, attack: .5, x: -.3, to: .3 }); [52, 59, 64].forEach((n) => k.note(HZ(n), { g: .16, glass: .05, len: 1.7 })); });
    [64, 68, 71, 73, 76, 80, 83, 85, 88, 92].forEach((n, i) => add(s.A + .04 + C * .40 * (i / 10) ** .85, (k) => k.note(HZ(n), { g: .20 - i * .009, glass: .35 + i * .05, x: Math.sin(i * 1.9) * .6 })));
    [90, 95, 88].forEach((n, i) => add(at(.50 + i * .085), (k) => k.note(HZ(n), { g: .055, glass: .9, x: i * .5 - .5 })));
    add(at(BEATS.gather), (k) => { k.puff(1800, 300, .5, { g: .14, attack: .6, x: .4, to: -.3 }); [88, 83, 80, 76].forEach((n, i) => k.note(HZ(n), { at: i * .075, g: .13, glass: .4, x: .5 - i * .3 })); });
    add(s.end, (k) => { k.thud(140, .2); k.note(HZ(64), { g: .22, glass: .1 }); k.note(HZ(76), { at: .02, g: .2, glass: .3 }); });
  }
  add(s.ready, (k) => k.puff(4200, 3000, .03, { g: .14, attack: .1 }));
  return L.sort((a, b) => a[0] - b[0]);
}

const SOUND = ['volume', 'pitch', 'ring', 'paper'];
stage('pocketfern', (x) => (world = make(x)), (el, ctx, api) => {
  const num = el.querySelector('.time b'), cap = el.querySelector('.time'), bar = el.querySelector('.time i'), $ = (n, v) => { if (cap.style.getPropertyValue(n) !== v) cap.style.setProperty(n, v); };
  let prev = ctx.time(), list = null, from = null, wait = 0; views.add(api);
  const play = (f, tk) => { const ac = window.ReviewKit.audio(); if (ac && ac.state === 'running') f(kitOf(ac, tk)); };
  window.ReviewKit.audio(); // the first click or key turns sound on
  return {
    frame(t) {
      const tk = api.tokens(), s = story(tk, t); if (from !== tk) { from = tk; list = score(tk); }
      const step = t - prev; if (step < 0 || step > .3) prev = step < 0 && t < .3 ? -1 : t;
      if (ctx.sound()) for (const [at, f] of list) if (at > prev && at <= t) { play(f, tk); if (at === list[1]?.[0] && ctx.coarse) try { navigator.vibrate?.(Math.round(Number(tk.shake) * 45)); } catch { /* not allowed */ } }
      prev = t;
      const { total } = s, run = t >= s.A && t < s.ready, over = t - s.ready, shown = (t < s.A ? 0 : run ? Math.min(total, Math.floor((t - s.A) * 10) / 10) : total).toFixed(1); if (num.textContent !== shown) num.textContent = shown; // counts the wait as it happens, and stops on it
      $('--run', String(Math.min(1, Math.max(0, t < s.A ? 0 : (t - s.A) / total)).toFixed(3))); $('--pop', (over < 0 || over > .5 ? 0 : Math.sin(Math.min(1, over / .34) * Math.PI) * (1 - over / .5)).toFixed(3)); $('--all', String(Math.min(1, total / 4).toFixed(3))); cap.classList.toggle('on', run); cap.classList.toggle('set', t >= s.ready); cap.classList.toggle('early', t < s.A); cap.classList.add('live');
      const c = tk.backdrop, l = [1, 3, 5].reduce((a, i, n) => a + parseInt(c.slice(i, i + 2), 16) / 255 * [.3, .59, .11][n], 0); cap.classList.toggle('light', l < .55);
    },
    update(next) { const old = from; if (old && SOUND.some((k) => next[k] !== old[k]) && ctx.sound()) { clearTimeout(wait); wait = setTimeout(() => { const s = story(next, 0); for (const [at, f] of score(next)) if (Math.abs(at - s.A) < .001) play(f, next); }, 220); } },
    destroy() { clearTimeout(wait); views.delete(api); },
  };
}, { stills, minRatio: 1.75 });
