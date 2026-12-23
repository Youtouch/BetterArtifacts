// The sound of the summon, made on the spot: a strike, a rising swell with a choir-like chord, the cry, a wing beat, the
// dive and the blast. Each creature has its own voice: fire crackles, ice rings like glass, the void pulls everything down.
import { rng } from '../lib/util.js';
const VOICE = {
  fire: { chord: [73.4, 110, 146.8, 220, 293.7, 349.2], wave: 'sawtooth', open: [260, 2600], q: .7, tone: 1, bright: 1, cry: [1250, 2300, 820], tail: 1.1 },
  ice: { chord: [82.4, 164.8, 247, 370, 493.9, 740], wave: 'triangle', open: [500, 5200], q: .8, tone: 1.5, bright: 1.7, cry: [1900, 2900, 1500], tail: 2.2 },
  void: { chord: [49, 69.3, 98, 103.8, 138.6, 196], wave: 'sawtooth', open: [120, 1100], q: 2.2, tone: .62, bright: .5, cry: [900, 420, 260], tail: 1.7 },
};
let noise = null, rooms = {};
export function sound(ac, tokens) {
  const v = VOICE[tokens.element] || VOICE.fire, T = (k) => Number(tokens[k]) || 0, now = ac.currentTime + .012;
  if (!noise) { const r = rng(3), n = ac.sampleRate * 3; noise = ac.createBuffer(1, n, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = r() * 2 - 1; }
  const room = rooms[tokens.element] ||= (() => { const r = rng(8), n = ac.sampleRate * (1.2 + v.tail) | 0, b = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const k = i / n; lp += ((r() * 2 - 1) - lp) * (.75 - .6 * k); d[i] = lp * (1 - k) ** 2.6; } } return b; })();
  const out = ac.createGain(), limit = ac.createDynamicsCompressor(), end = ac.createGain(), wet = ac.createGain(), conv = ac.createConvolver();
  limit.threshold.value = -16; limit.ratio.value = 12; limit.attack.value = .003; limit.release.value = .2; end.gain.value = .56 * T('volume'); conv.buffer = room; wet.gain.value = tokens.element === 'ice' ? .75 : .45;
  out.connect(limit); out.connect(conv).connect(wet).connect(limit); limit.connect(end).connect(ac.destination);
  const env = (peak, a, d, at = 0, hold = 0) => { const g = ac.createGain(), s = now + at; g.gain.setValueAtTime(.0001, s); g.gain.linearRampToValueAtTime(Math.max(.0002, peak), s + a); if (hold) g.gain.setValueAtTime(Math.max(.0002, peak), s + a + hold); g.gain.exponentialRampToValueAtTime(.0001, s + a + hold + d); g.connect(out); return g; };
  const tone = (f0, f1, dur, peak, { type = 'sine', at = 0, a = .005, glide = dur } = {}) => { const o = ac.createOscillator(), s = now + at; o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(Math.max(12, f1), s + glide); o.connect(env(peak, a, dur, at)); o.start(s); o.stop(s + a + dur + .05); };
  const hiss = (type, f0, f1, dur, peak, { at = 0, a = .005, q = .8, glide = dur + a } = {}) => { const b = ac.createBufferSource(), f = ac.createBiquadFilter(), s = now + at; b.buffer = noise; b.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, s); f.frequency.exponentialRampToValueAtTime(f1, s + glide); b.connect(f).connect(env(peak, a, dur, at)); b.start(s, (at * 7.3) % 2); b.stop(s + a + dur + .05); };
  const bells = (at, peak) => [1, 1.51, 2.02, 2.74, 3.98].forEach((m, i) => tone(740 * m, 738 * m, 2.4 - i * .3, peak / (i + 1.4), { at: at + i * .055 }));
  const crackle = (at, dur, n, peak) => { const r = rng(n); for (let i = 0; i < n; i++) hiss('bandpass', 1400 + r() * 3600, 900, .02 + r() * .03, peak * (.3 + r()), { at: at + r() * dur, q: 3 }); };
  const D = T('depth'), W = T('whoosh'), C = T('choir');
  return { end, room: 6,
    strike() { hiss('highpass', 5200 * v.bright, 900, .22, .5); hiss('lowpass', 1500 * v.tone, 90, .9, .55); tone(120 * v.tone, 34, .8, .9 * D); if (tokens.element === 'ice') bells(.02, .16); },
    burst() { // the ground opens; everything rises until the wings do
      tone(78 * v.tone, 26, 1.3, 1.0 * D); hiss('lowpass', 420, 70, .8, .5 * D);
      hiss('bandpass', v.open[0], v.open[1], .5, .34, { a: 1.42, q: v.q, glide: 1.45 });
      const f = ac.createBiquadFilter(), g = env(.17 * C, 1.4, 2.3, .05, .25); f.type = 'lowpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(180, now); f.frequency.exponentialRampToValueAtTime(2100 * v.bright, now + 1.5); f.frequency.exponentialRampToValueAtTime(260, now + 3.8); f.connect(g);
      v.chord.forEach((hz, i) => [-7, 0, 6].forEach((c) => { const o = ac.createOscillator(), m = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.type = v.wave; o.frequency.value = hz; o.detune.value = c * 1.7 + i; m.gain.value = .34 / (1 + i * .35); l.frequency.value = 4.6 + i * .21; lg.gain.value = 5; l.connect(lg).connect(o.detune); o.connect(m).connect(f); for (const x of [o, l]) { x.start(now); x.stop(now + 4.2); } }));
      if (tokens.element === 'fire') crackle(.2, 3.2, 34, .16); },
    open() { tone(60 * v.tone, 30, 1.5, .85 * D); hiss('lowpass', 2600 * v.bright, 160, .9, .34 * W);
      const [a, b, c] = v.cry; for (const [m, p] of [[1, .10], [1.5, .05], [2.01, .035]]) { const o = ac.createOscillator(), g = env(p, .05, .75), l = ac.createOscillator(), lg = ac.createGain(), s = now; o.type = 'triangle'; o.frequency.setValueAtTime(a * m, s); o.frequency.exponentialRampToValueAtTime(b * m, s + .16); o.frequency.exponentialRampToValueAtTime(c * m, s + .8); l.frequency.value = 31; lg.gain.value = 60 * m; l.connect(lg).connect(o.frequency); o.connect(g); for (const x of [o, l]) { x.start(s); x.stop(s + .9); } }
      if (tokens.element === 'ice') bells(.05, .2); },
    beat() { hiss('bandpass', 240 * v.tone, 900 * v.tone, .55, 1.5 * W, { a: .16, q: 1, glide: .3 }); hiss('lowpass', 500, 80, .8, .7 * W, { at: .12 }); tone(70 * v.tone, 32, .7, .6 * D * W, { at: .14 }); },
    dive() { hiss('bandpass', 2400 * v.tone, 380 * v.tone, .12, 1.3 * W, { a: .52, q: 1.6 }); tone(520 * v.tone, 90, .12, .12 * W, { a: .5, type: 'triangle', glide: .6 }); },
    blast() { tone(96 * v.tone, 22, 1.9, 1.1 * D); hiss('lowpass', 4200 * v.bright, 70, 1.5, .85); hiss('highpass', 3000 * v.bright, 6000, .25, .22); if (tokens.element === 'fire') crackle(.15, 1.3, 40, .22); if (tokens.element === 'ice') { bells(.05, .22); crackle(.05, .8, 26, .2); } if (tokens.element === 'void') hiss('bandpass', 180, 1500, .1, .5, { at: .35, a: .9, q: 3 }); },
  };
}
export const BEATS = [[.0001, 'strike'], [.34, 'burst'], [1.78, 'open'], [3.2, 'beat'], [4.82, 'dive'], [5.4, 'blast']];
