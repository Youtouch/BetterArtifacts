// The page side of Sunward: the readout over the picture, the engine's sound, and the playable run.
import { stage } from '../lib/stage.js';
import { clamp, lerp, rng } from '../lib/util.js';
import { make, demo, HIT, LOOP, HALF } from './scene.js';
import { fresh, step, DT, RUN } from './game.js';
import anton from './anton.woff2';
import still_today from './stills/today.webp';
import still_a from './stills/a.webp';
import still_b from './stills/b.webp';
import still_c from './stills/c.webp';
const stills = { today: still_today, a: still_a, b: still_b, c: still_c };

try { const f = new FontFace('Sunward', `url(${anton})`); f.load().then((x) => document.fonts.add(x)).catch(() => {}); } catch { /* the fallback font is fine */ }

/* ---------- sound: one engine for the page, tuned each frame to the option being heard ---------- */
let syn = null;
function synth(ac) {
  if (syn) return syn;
  const g = (v, to) => { const n = ac.createGain(); n.gain.value = v; n.connect(to); return n; }, r = rng(4);
  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = noise.getChannelData(0); let lp = 0; for (let i = 0; i < d.length; i++) { d[i] = r() * 2 - 1; lp += d[i]; }
  for (let i = 0; i < 2400; i++) { const k = i / 2400; d[i] = d[i] * k + d[d.length - 2400 + i] * (1 - k); } // no click where it repeats
  const room = ac.createBuffer(2, ac.sampleRate * 1.1 | 0, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = room.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (r() * 2 - 1) * (1 - i / q.length) ** 3.2; }
  const lim = ac.createDynamicsCompressor(); lim.threshold.value = -14; lim.knee.value = 10; lim.ratio.value = 9; lim.attack.value = .003; lim.release.value = .16; lim.connect(ac.destination);
  const out = g(0, lim), conv = ac.createConvolver(); conv.buffer = room; conv.connect(g(.32, out)); const send = g(.35, conv);
  const osc = (type, f, to) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; }, loop = (to, rate = 1) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(ac.currentTime, r() * 1.8); return s; };
  const filt = (type, f, q, to) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const eng = g(0, out); eng.connect(send); const ef = filt('lowpass', 300, 5, eng), saws = [-9, 0, 8, 12].map((c, i) => { const o = osc('sawtooth', 70, g(i === 3 ? .10 : .22, ef)); o.detune.value = c; return o; });
  const subG = g(0, out), sub = osc('sine', 40, subG), roarG = g(0, out), roarF = filt('lowpass', 260, .8, roarG); loop(roarF, .6); const windG = g(0, out); windG.connect(send); const windF = filt('bandpass', 900, .7, windG); loop(windF);
  const whineG = g(0, out), whine = osc('triangle', 600, whineG), airG = g(0, out); airG.connect(send); [220, 330, 440, 660, 990].forEach((f, i) => { const o = osc('sine', f, g(.16 / (1 + i * .5), airG)); o.detune.value = i * 3 - 5; });
  const scrG = g(0, out), scrF = filt('bandpass', 2600, 1.6, scrG); loop(scrF, 1.3);
  return (syn = { ac, out, send, noise, eng, ef, saws, subG, sub, roarG, roarF, windG, windF, whineG, whine, airG, scrG, g, filt });
}
const hear = () => { const ac = window.ReviewKit.audio(); return ac && ac.state === 'running' ? synth(ac) : null; };
function engine(tk, st) { // every frame while the option is heard; fades by itself when the frames stop coming
  const y = hear(); if (!y) return; const now = y.ac.currentTime, n = (k) => Number(tk[k]), to = (p, v, k = .05) => p.setTargetAtTime(v, now, k);
  const b = st.boost, vr = st.speed / 119, tone = lerp(.62, 1.7, n('tone')), f = 52 * tone * (.55 + .45 * vr), quiet = 1 - .82 * n('threads') * b, rum = n('rumble');
  y.out.gain.cancelScheduledValues(now); to(y.out.gain, n('volume') * .62, .06); y.out.gain.setTargetAtTime(0, now + .3, .07);
  for (const o of y.saws) to(o.frequency, f * (o === y.saws[3] ? 2 : 1)); to(y.eng.gain, (.16 + .10 * b) * quiet); to(y.ef.frequency, (260 + 520 * tone * vr * .6 + b * (900 + 900 * rum)) * (quiet * .7 + .3));
  to(y.sub.frequency, 34 + 10 * vr); to(y.subG.gain, (.06 + .30 * rum * b) * quiet); to(y.roarF.frequency, 220 + 900 * b * rum); to(y.roarG.gain, (.04 + .62 * rum * b) * (1 + .3 * Math.sin(st.time * 71) * rum));
  to(y.windF.frequency, 500 + 700 * vr + 900 * b); to(y.windG.gain, n('wind') * (.05 + .13 * vr * vr * (.5 + b * .6))); to(y.whine.frequency, 420 * tone * (.7 + .5 * vr)); to(y.whineG.gain, .010 * tone * quiet); to(y.airG.gain, .20 * n('threads') * b, .25); to(y.scrG.gain, st.scrape ? .30 : 0, .02);
}
function burst(tk, kind) {
  const y = hear(); if (!y) return; const { ac } = y, now = ac.currentTime + .005, n = (k) => Number(tk[k]);
  const env = (p, peak, a, len) => { p.setValueAtTime(.0001, now); p.exponentialRampToValueAtTime(Math.max(.0002, peak), now + a); p.exponentialRampToValueAtTime(.0001, now + len); };
  const hiss = (f0, f1, q, peak, a, len, wet = true) => { const v = y.g(0, y.out); if (wet) v.connect(y.send); const f = y.filt('bandpass', f0, q, v), s = ac.createBufferSource(); s.buffer = y.noise; s.connect(f); f.frequency.setValueAtTime(f0, now); f.frequency.exponentialRampToValueAtTime(f1, now + len * .8); env(v.gain, peak, a, len); s.start(now, .2, len + .1); };
  const tonev = (type, f0, f1, peak, a, len, wet) => { const v = y.g(0, y.out); if (wet) v.connect(y.send); const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, now); o.frequency.exponentialRampToValueAtTime(f1, now + len * .7); o.connect(v); env(v.gain, peak, a, len); o.start(now); o.stop(now + len + .05); };
  if (kind === 'boost') { const th = n('thump'), w = n('wind'), rise = Number(tk.rise);
    if (th > .02) { tonev('sine', 150, 33, .85 * th, .006, .75); tonev('triangle', 92, 30, .30 * th, .004, .35); hiss(320, 90, .7, .55 * th, .004, .28, false); }
    hiss(260, 3600, .9, .10 + .30 * w, Math.min(.5, .05 + rise * .4), .7 + rise * .9); if (n('rumble') > .5) hiss(1800, 500, .5, .38 * n('rumble'), .004, .5); }
  if (kind === 'release') hiss(1900, 240, .8, .05 + .12 * n('wind'), .03, .8);
  if (kind === 'arch') hiss(700, 260, 1.1, .16, .035, .24);
  if (kind === 'ring') { tonev('sine', 880, 880, .14, .004, .5, true); tonev('sine', 1318, 1320, .12, .03, .7, true); hiss(900, 4200, 1.2, .12, .02, .35); }
  if (kind === 'hit') { tonev('triangle', 160, 48, .45, .004, .25); hiss(2400, 700, .7, .35, .003, .22); }
}

/* ---------- the readout and the run ---------- */
const best = { d: 0, by: '' }; // the longest run so far, across the options
const PLAYKEYS = { ArrowLeft: 'left', A: 'left', 'control:left': 'left', ArrowRight: 'right', D: 'right', 'control:right': 'right', Space: 'boost', ArrowUp: 'boost', W: 'boost', 'control:boost': 'boost' };
const KEYMAP = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ' ': 'boost', ArrowUp: 'boost', w: 'boost', W: 'boost' };

stage('sunward', make, (el, ctx, api) => {
  const $ = (q) => el.querySelector(q), hud = $('.hud'), num = $('.kmh b'), fill = $('.meter i'), playBtn = $('[data-control="play"]'), pad = $('.pad'), clock = $('.clock'), distE = $('.dist b'), card = $('.done'), keys = { left: false, right: false, boost: false };
  let mode = 'demo', sim = null, acc = 0, prevT = ctx.time(), prevS = 0, script = null, told = false; const shown = {};
  const put = (e, k, v) => { if (e && shown[k] !== v) { shown[k] = v; e.textContent = v; } };
  function setMode(m) {
    mode = m; ctx.takeKeys(m === 'play'); hud.classList.toggle('playing', m !== 'demo'); hud.classList.toggle('touch', m === 'play' && ctx.coarse); pad.classList.toggle('on', m === 'play' && ctx.coarse);
    playBtn.textContent = m === 'demo' ? '▶ Play it' : '■ Stop'; keys.left = keys.right = keys.boost = false; card.classList.remove('on'); told = false; acc = 0;
    if (m === 'demo') { sim = null; out.state = undefined; script = null; prevT = ctx.time(); } else restart();
    api.redraw();
  }
  function restart() { sim = fresh(); step(sim, api.tokens(), {}); sim.events.length = 0; told = false; card.classList.remove('on'); out.state = sim; }
  playBtn.addEventListener('click', (e) => { e.stopPropagation(); if (mode !== 'demo') return setMode('demo');
    const solo = el.getBoundingClientRect().width < innerWidth * .5 && document.querySelector('[data-view="single"]'); // a small card: fly it on the whole stage
    if (solo && solo.getClientRects().length && e.isTrusted !== false) { ctx.focus(); solo.click(); return void setTimeout(() => document.querySelector(`[data-option="${ctx.option}"] [data-control="play"]`)?.click(), 80); }
    if (ctx.focus('play')) setMode('play'); });
  $('[data-control="again"]').addEventListener('click', (e) => { e.stopPropagation(); if (mode === 'play') restart(); });
  for (const b of pad.querySelectorAll('button')) { const k = b.dataset.control, on = (v) => (e) => { e.preventDefault(); e.stopPropagation(); if (v) try { b.setPointerCapture(e.pointerId); } catch { /* older browsers */ } keys[k] = v; b.classList.toggle('down', v); };
    b.addEventListener('pointerdown', on(true)); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, on(false)); b.addEventListener('contextmenu', (e) => e.preventDefault()); }
  const onKey = (down) => (e) => {
    if (mode !== 'play' || !ctx.active() || e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (down && e.key === 'Escape') { e.preventDefault(); return setMode('demo'); }
    if (down && !e.repeat && (e.key === 'r' || e.key === 'R' || (sim.over && sim.time > RUN + .6 && (e.key === ' ' || e.key === 'Enter')))) { e.preventDefault(); keys.left = keys.right = keys.boost = false; return restart(); }
    const k = KEYMAP[e.key]; if (!k) return; e.preventDefault(); keys[k] = down;
  }, kd = onKey(true), ku = onKey(false), blur = () => { keys.left = keys.right = keys.boost = false; };
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', blur);

  function readout(st) {
    put(num, 'v', String(Math.round(st.speed * 3.6))); const m = Math.round(clamp(st.meter) * 100); if (shown.m !== m) { shown.m = m; fill.style.width = `${m}%`; }
    const hot = st.boost > .45; if (shown.h !== hot) { shown.h = hot; hud.classList.toggle('hot', hot); }
    if (mode !== 'demo') { put(clock, 'c', Math.max(0, RUN - st.time).toFixed(1)); put(distE, 'd', (st.dist / 1000).toFixed(2)); }
  }
  function finish() {
    told = true; const d = sim.dist, was = best.d, by = best.by; if (d > best.d && mode === 'play') { best.d = d; best.by = ctx.label; }
    put($('.done b'), 'fd', `${(d / 1000).toFixed(2)} km`); put($('.done span'), 'fs', was && d <= was ? `Best is ${(was / 1000).toFixed(2)} km, on ${by}` : was ? `New best. It was ${(was / 1000).toFixed(2)} km, on ${by}` : `${sim.got} rings. Now try the other three`); card.classList.add('on');
  }
  const out = {
    state: undefined, busy: () => mode !== 'demo' && ctx.playing,
    frame(t, dt) {
      const tk = api.tokens();
      if (mode === 'play' && !ctx.active()) setMode('demo');
      if (mode !== 'demo') {
        if (ctx.playing) { for (acc = Math.min(acc + dt * ctx.speed, .12); acc >= DT; acc -= DT) { if (mode === 'replay') { if (sim.time > script.end) break; for (const k of ['left', 'right', 'boost']) keys[k] = script.presses.some((p) => p.k === k && sim.time >= p.at && sim.time < p.at + p.held); } step(sim, tk, keys); }
          if (ctx.sound()) { engine(tk, sim); for (const e of sim.events) burst(tk, e); } }
        sim.events.length = 0; if (sim.over && !told) finish(); readout(sim); if (mode === 'replay' && sim.time > script.end) setMode('demo'); return;
      }
      const st = demo(tk, t); readout(st);
      if (ctx.sound() && ctx.playing) { engine(tk, st); const dT = t - prevT; if (dT > 0 && dT < .5) { const rel = HIT + Number(tk.hold); if (prevT < HIT && t >= HIT) burst(tk, 'boost'); if (prevT < rel && t >= rel) burst(tk, 'release'); if (st.arches.some((q) => q > prevS && q <= st.s)) burst(tk, 'arch'); } }
      prevT = t; prevS = st.s;
    },
    playback(play) { const presses = (play.presses || []).map((p) => ({ k: PLAYKEYS[p.key], at: +p.at, held: +p.held })).filter((p) => p.k); script = { presses, end: Math.min(RUN - .1, (+play.seconds || 0) + 1) }; setMode('replay'); },
    destroy() { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', blur); ctx.takeKeys(false); },
  };
  window.ReviewKit.audio(); // the first click or key turns sound on
  if (ctx.resumed === 'play') setTimeout(() => setMode('play'), 0);
  el.__sunward = { get mode() { return mode; }, get sim() { return sim; }, play: () => setMode('play'), keys, step: (n) => { for (let i = 0; i < n; i++) step(sim, api.tokens(), keys); api.redraw(); } }; // read by tests
  void LOOP; void HALF;
  return out;
}, { stills });
