// Four quiet eight-second loops made on the spot: every note is placed on the page's clock, so sound and picture stay together.
let room = null;
function hall(ac) { if (room) return room; const n = ac.sampleRate * 2.8 | 0, b = ac.createBuffer(2, n, ac.sampleRate); let s = 11; for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const w = s / 2147483648 - 1, k = i / n; low += (w - low) * (.75 - .6 * k); d[i] = low * (1 - k) ** 3.2 * Math.min(1, i / 300); } } return (room = b); }
let hiss = null;
function noise(ac) { if (hiss) return hiss; const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let s = 5; for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; } return (hiss = b); }
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function kit(ac, bus, send) {
  const env = (at, a, peak, len, curve = 'exp') => { const g = ac.createGain(); g.gain.setValueAtTime(.0001, at); g.gain.linearRampToValueAtTime(peak, at + a); if (curve === 'exp') g.gain.exponentialRampToValueAtTime(.0001, at + len); else { g.gain.setValueAtTime(peak, at + len * .55); g.gain.linearRampToValueAtTime(.0001, at + len); } return g; };
  const out = (node, wet, pan = 0) => { const p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); if (p.pan) p.pan.value = pan; node.connect(p); p.connect(bus); const w = ac.createGain(); w.gain.value = wet; p.connect(w); w.connect(send); };
  return {
    tone(at, f, { a = .005, len = 1, gain = .1, type = 'sine', wet = .3, pan = 0, to = 0, glide = .1 } = {}) { const o = ac.createOscillator(), g = env(at, a, gain, len); o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + glide); o.connect(g); out(g, wet, pan); o.start(at); o.stop(at + len + .05); },
    puff(at, f, { a = .002, len = .1, gain = .1, q = 1, wet = .15, pan = 0, to = 0, type = 'bandpass' } = {}) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = env(at, a, gain, len); s.buffer = noise(ac); s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, at); if (to) b.frequency.exponentialRampToValueAtTime(to, at + len); s.connect(b); b.connect(g); out(g, wet, pan); s.start(at, (f % 97) / 97); s.stop(at + len + .05); },
    pad(at, notes, { len = 4.4, gain = .05, dark = 220, bright = 1600, peak = .45, wet = .6, type = 'sawtooth' } = {}) { const f = ac.createBiquadFilter(), g = env(at, len * .3, gain, len, 'lin'); f.type = 'lowpass'; f.Q.value = .8; f.frequency.setValueAtTime(dark, at); f.frequency.exponentialRampToValueAtTime(bright, at + len * peak); f.frequency.exponentialRampToValueAtTime(dark, at + len); for (const m of notes) for (const d of [-6, 5]) { const o = ac.createOscillator(); o.type = type; o.frequency.value = hz(m); o.detune.value = d; o.connect(f); o.start(at); o.stop(at + len + .05); } f.connect(g); out(g, wet); },
  };
}
/** What each loop plays: [second in the loop, what to do]. `k` makes sounds, `at` is the audio time to make them. */
const LOOPS = {
  pulse: [
    ...[0, 2, 4, 6].map((t) => [t, (k, at) => { k.tone(at, 92, { to: 46, glide: .12, len: .9, gain: .34, wet: .12 }); k.puff(at, 900, { len: .05, gain: .03 }); }]),
    ...[[.5, 64], [1.25, 71], [2.5, 67], [3.5, 74], [4.5, 64], [5.25, 71], [6.5, 69], [7.25, 62]].map(([t, m], i) => [t, (k, at) => { k.tone(at, hz(m), { a: .01, len: 1.6, gain: .06, pan: i % 2 ? .4 : -.4, wet: .7 }); k.tone(at, hz(m + 12), { len: .7, gain: .018, pan: i % 2 ? -.3 : .3, wet: .8 }); }]),
    [0, (k, at) => k.pad(at, [40, 52, 59], { len: 8, gain: .035, dark: 160, bright: 480, type: 'triangle' })],
  ],
  metal: [
    [7.2, (k, at) => k.puff(at, 300, { a: .85, len: 1.05, gain: .09, q: 1.6, to: 3800, wet: .5 })],
    [0, (k, at) => { k.pad(at, [38, 45, 50], { len: 8.2, gain: .04, dark: 140, bright: 700, peak: .15 }); }],
    [.22, (k, at) => { k.tone(at, 130, { to: 38, glide: .22, len: 1.8, gain: .4, wet: .2 }); [[1, 3.4], [1.506, 2.8], [2.34, 2.2], [3.41, 1.5], [4.87, .9], [6.93, .5]].forEach(([r, l], i) => k.tone(at, 293.7 * r, { a: .003, len: l, gain: .055 / (1 + i * .55), pan: (i % 3 - 1) * .5, wet: .9 })); k.puff(at, 5200, { len: .22, gain: .05, wet: .6 }); }],
    ...[[1.6, 86, -.6], [2.72, 81, .1], [3.9, 90, .5], [4.16, 78, -.3], [5.5, 83, .6], [6.2, 88, -.2]].map(([t, m, p]) => [t, (k, at) => { k.tone(at, hz(m) * .72, { to: hz(m), glide: .05, len: .5, gain: .075, pan: p, wet: 1 }); k.tone(at + .09, hz(m + 7), { len: .28, gain: .022, pan: p, wet: 1 }); }]),
    ...[2.22, 4.22].map((t) => [t, (k, at) => k.tone(at, 73, { to: 37, glide: .3, len: 1.5, gain: .24, wet: .25 })]),
    [5.1, (k, at) => { k.tone(at, 220, { a: .9, to: 82, glide: 2.6, len: 2.9, gain: .06, type: 'triangle', wet: .9 }); k.puff(at, 1400, { a: 1.4, len: 2.8, gain: .035, to: 260, q: 2, wet: .8 }); }],
  ],
  press: [
    ...Array.from({ length: 16 }, (_, i) => [i * .5, (k, at) => { k.tone(at, i % 4 === 0 ? 120 : 98, { to: 52, glide: .06, len: .22, gain: i % 2 ? .13 : .26, wet: .06 }); k.puff(at + .012, i % 2 ? 2100 : 1500, { len: .045, gain: .11, q: 2.5, pan: -.25 }); k.puff(at + .25, i % 2 ? 3100 : 2600, { len: .035, gain: .08, q: 3, pan: .3 }); if (i % 4 === 3) k.puff(at + .09, 3400, { a: .05, len: .2, gain: .035, q: .6, to: 1300, pan: .1 }); }]),
    ...[[0, 62], [.75, 66], [1.25, 69], [2, 74], [2.75, 69], [3.5, 66], [4.5, 59], [5.25, 66], [5.75, 71], [6.5, 74], [7, 69], [7.5, 64]].map(([t, m], i) => [t, (k, at) => { k.tone(at, hz(m), { len: .42, gain: .1, wet: .25, pan: i % 2 ? .25 : -.25 }); k.tone(at, hz(m) * 3.93, { len: .07, gain: .035, wet: .2 }); }]),
    ...[[0, 38], [2, 35], [4, 31], [6, 33]].map(([t, m]) => [t, (k, at) => k.pad(at, [m, m + 12], { len: 1.9, gain: .07, dark: 200, bright: 420, wet: .1, type: 'triangle' })]),
    [3.76, (k, at) => { k.tone(at, 520, { to: 190, glide: .07, len: .12, gain: .12, wet: .2 }); k.tone(at + .5, 230, { to: 720, glide: .07, len: .12, gain: .1, wet: .3 }); }],
  ],
  pad: [
    [0, (k, at) => { k.pad(at, [38, 50, 57, 62, 65], { len: 4.6, gain: .06, dark: 150, bright: 2300, peak: .24 }); k.tone(at, 36.7, { a: .8, len: 4.6, gain: .2, wet: .1 }); k.puff(at, 260, { a: 1, len: 2.6, gain: .045, to: 2400, q: .7, wet: .8 }); }],
    [1, (k, at) => { k.tone(at, 62, { to: 34, glide: .5, a: .02, len: 2.4, gain: .3, wet: .3 }); [74, 81, 86].forEach((m, i) => k.tone(at + i * .16, hz(m), { a: .04, len: 2.4, gain: .028, pan: i * .4 - .4, wet: 1 })); }],
    [4, (k, at) => { k.pad(at, [34, 46, 53, 60, 65], { len: 4.5, gain: .055, dark: 170, bright: 1500, peak: .66 }); k.tone(at, 29.1 * 2, { a: .8, len: 4.4, gain: .11, wet: .1 }); }],
    [6.6, (k, at) => [77, 72].forEach((m, i) => k.tone(at + i * .3, hz(m), { a: .06, len: 1.9, gain: .024, pan: .4 - i * .8, wet: 1 }))],
  ],
};

export function loop(ctx, api) {
  let bus = null, send = null, k = null, ac = null, prev = null;
  return { frame(t) {
    const tk = api.tokens(), on = ctx.sound() && ctx.playing !== false; if (!on && !bus) { prev = t; return; }
    if (!ac) { ac = window.ReviewKit.audio(); if (!ac) return; }
    if (!bus) { bus = ac.createGain(); bus.gain.value = 0; send = ac.createConvolver(); send.buffer = hall(ac); const wet = ac.createGain(), lim = ac.createDynamicsCompressor(); wet.gain.value = .5; lim.threshold.value = -12; lim.ratio.value = 8; const mix = ac.createGain(); mix.gain.value = 1; bus.connect(mix); send.connect(wet); wet.connect(mix); mix.connect(lim); lim.connect(ac.destination); bus.wetGain = wet; k = kit(ac, bus, send); }
    const vol = on ? Number(tk.volume) * .8 : 0; bus.gain.setTargetAtTime(vol, ac.currentTime, .06); bus.wetGain.gain.setTargetAtTime(vol * .6, ac.currentTime, on ? .06 : .25);
    if (on && ac.state === 'running' && prev !== null) { const d = (t - prev + 8) % 8; if (d > 0 && d < .4) for (const [at, play] of LOOPS[tk.sound] || LOOPS.pulse) { const e = (at - prev + 8) % 8; if (e < d) play(k, ac.currentTime + .01); } }
    prev = t;
  }, destroy() { if (bus) bus.gain.setTargetAtTime(0, ac.currentTime, .05); } };
}
