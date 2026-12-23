import { schedule, dip } from './mix-model.js';
export const db = (d) => 10 ** (d / 20);
export const clamp = (a, b, v) => Math.max(a, Math.min(b, v));
export function motion(project, p, t, duration) {
  const width = Math.min(3.55, duration * 0.4),
    center = project.crossing ?? p.focus - width * 0.3;
  return (p.reverse ? -1 : 1) * clamp(-1, 1, (t - center) / width);
}
function gain(c, a, v) {
  let g = c.createGain();
  g.gain.value = v;
  a.connect(g);
  return g;
}
function biquad(c, a, type, f, q = 0.7, v = 0) {
  let b = c.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  b.gain.value = v;
  a.connect(b);
  return b;
}
function pan(c, a, v) {
  let b = c.createStereoPanner();
  b.pan.value = v;
  a.connect(b);
  return b;
}
// One signal path for audition, blind trials and offline prints. A solo or mute never alters an export.
export function mixGraph(c, p, from, when, out, { project, buffers, duration, monitor, mono, heard, one }) {
  const starts = schedule(project, p),
    pos = (mix, t) => motion(project, mix, t, duration);
  const srcs = [],
    master = c.createGain(),
    end = duration - from;
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 5;
  limiter.ratio.value = 16;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.14;
  master.connect(limiter);
  let final = gain(c, limiter, 0.81);
  if (monitor && mono) {
    const g = gain(c, final, 1);
    g.channelCount = 1;
    g.channelCountMode = 'explicit';
    final = g;
  }
  final.connect(out);
  const fade = master.gain;
  fade.setValueAtTime(0, when);
  fade.linearRampToValueAtTime(1, when + Math.min(0.012, end * 0.25));
  fade.setValueAtTime(1, when + Math.max(end * 0.5, end - 0.16));
  fade.linearRampToValueAtTime(0, when + end);
  const curve = (param, fn) => {
    let n = Math.max(2, Math.ceil(end * 160));
    param.setValueCurveAtTime(
      Float32Array.from({ length: n }, (_, i) => fn(from + (end * i) / (n - 1))),
      when,
      Math.max(0.001, end)
    );
  };
  buffers.forEach((b, i) => {
    const begin = starts[i], track = project.tracks[i];
    if ((one >= 0 && i !== one) || (monitor && !heard(i)) || from >= begin + b.duration) return;
    const src = c.createBufferSource();
    src.buffer = b;
    srcs.push(src);
    let a = gain(c, src, db(p.g[i]));
    if (i === project.moving) {
      const wall = biquad(c, a, 'lowpass', 18000);
      a = wall;
      const through = (t) =>
        (p.wall / 100) * clamp(0, 1, 1 - (t - (project.opening ?? p.focus) - p.offset / 1000) / 1.9);
      curve(wall.frequency, (t) => 19000 * Math.pow(0.021, through(t)));
      a = gain(c, a, 1);
      curve(a.gain, (t) => db(-4 * through(t) - 7 * Math.log2((p.distance + 2) / 4) - Math.abs(pos(p, t)) * 6));
      a = pan(c, a, 0);
      curve(a.pan, (t) => (p.width / 100) * pos(p, t));
    } else {
      if (!track.bed) a = biquad(c, a, 'peaking', 2000, 0.85, p.notch);
      a = gain(c, a, 1);
      curve(a.gain, (t) => db(-p.duck * dip(p, t) * (track.bed ? 0.6 : 1)));
      if (track.pan) a = pan(c, a, track.pan);
    }
    a.connect(master);
    if (!track.bed && p.wet > 0) {
      const wet = biquad(c, a, 'lowpass', 4100);
      for (const [delay, v, stereo] of [
        [0.037, 0.73, -0.88],
        [0.061, 0.53, 0.89],
        [0.113, 0.42, -0.55],
        [0.159, 0.27, 0.42],
        [0.241, 0.22, -0.65],
        [0.318, 0.14, 0.7],
      ]) {
        let d = c.createDelay(0.5);
        d.delayTime.value = delay;
        wet.connect(d);
        gain(c, pan(c, d, stereo), p.wet * 0.01 * v).connect(master);
      }
    }
    src.start(when + Math.max(0, begin - from), Math.max(0, from - begin));
  });
  return () => {
    const t = c.currentTime;
    fade.cancelScheduledValues(t);
    fade.setTargetAtTime(0, t, 0.004);
    srcs.forEach((s) => {
      try {
        s.stop(t + 0.025);
      } catch {}
    });
    setTimeout(() => final.disconnect(), 55);
  };
}
export function wav(b) {
  const l = b.getChannelData(0),
    r = b.getChannelData(1),
    buf = new ArrayBuffer(44 + 4 * b.length),
    d = new DataView(buf);
  const put = (i, t) => [...t].forEach((c, j) => d.setUint8(i + j, c.charCodeAt(0))),
    num = (i, x) => d.setUint32(i, x, true);
  put(0, 'RIFF');
  num(4, buf.byteLength - 8);
  put(8, 'WAVEfmt ');
  num(16, 16);
  num(20, 131073);
  num(24, 48000);
  num(28, 192000);
  num(32, 1048580);
  put(36, 'data');
  num(40, b.length * 4);
  for (let i = 0; i < b.length; i++) {
    d.setInt16(44 + i * 4, Math.round(clamp(-1, 1, l[i]) * 32767), true);
    d.setInt16(46 + i * 4, Math.round(clamp(-1, 1, r[i]) * 32767), true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}
