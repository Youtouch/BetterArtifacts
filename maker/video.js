// Makes a clip shorter and smaller in the browser, so a page with a game capture or a phone video can be sent. Reads MP4 and
// MOV files, decodes and encodes with the browser's own codecs (WebCodecs), keeps the sound as it is, and writes an MP4
// that plays everywhere (H.264, its index first). The parts that need no codec run in Node's tests too.
import { isMkv, readMkv } from './mkv.js';

const code = (b, p) => String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
function* boxes(b, from = 0, to = b.length) {
  const v = view(b);
  for (let p = from; p + 8 <= to;) {
    let n = v.getUint32(p), head = 8;
    if (n === 1) { n = v.getUint32(p + 8) * 2 ** 32 + v.getUint32(p + 12); head = 16; } else if (n === 0) n = to - p;
    if (n < head) return;
    yield { type: code(b, p + 4), start: p, at: p + head, end: Math.min(p + n, to) };
    p += n;
  }
}
const find = (b, path, from = 0, to = b.length) => { let at = { at: from, end: to }; for (const t of path.split('/')) { let hit = null; for (const x of boxes(b, at.at, at.end)) if (x.type === t) { hit = x; break; } if (!hit) return null; at = hit; } return at; };
function deep(b, type, from, to) { // QuickTime puts the sound's settings one box further in
  for (const x of boxes(b, from, to)) { if (x.type === type) return x; if (x.type === 'wave') { const y = deep(b, type, x.at, x.end); if (y) return y; } }
  return null;
}
const hex = (n) => n.toString(16).padStart(2, '0');
/** The codec's name as browsers write it, with its settings: { codec, description }. */
function codecOf(b, entry) {
  const type = code(b, entry + 4), end = entry + view(b).getUint32(entry), kid = (t) => { for (const x of boxes(b, entry + 86, end)) if (x.type === t) return b.slice(x.at, x.end); return null; };
  if (/^avc[13]$/.test(type)) { const c = kid('avcC'); return c && { codec: `avc1.${hex(c[1])}${hex(c[2])}${hex(c[3])}`, description: c }; }
  if (/^h(vc|ev)1$/.test(type) || type === 'dvh1') {
    const c = kid('hvcC'); if (!c) return null;
    let compat = 0; const bits = view(c).getUint32(2); for (let i = 0; i < 32; i++) if (bits & (1 << i)) compat |= 1 << (31 - i);
    const more = [...c.subarray(6, 12)]; while (more.length && !more[more.length - 1]) more.pop();
    return { codec: `hvc1.${['', 'A', 'B', 'C'][c[1] >> 6]}${c[1] & 31}.${(compat >>> 0).toString(16)}.${c[1] & 32 ? 'H' : 'L'}${c[12]}${more.map((x) => `.${x.toString(16)}`).join('')}`, description: c };
  }
  if (type === 'av01') { const c = kid('av1C'); return c && { codec: `av01.${c[1] >> 5}.${String(c[1] & 31).padStart(2, '0')}${c[2] & 128 ? 'H' : 'M'}.${c[2] & 64 ? (c[2] & 32 ? '12' : '10') : '08'}` }; }
  if (type === 'vp09') { const c = kid('vpcC'); return c && { codec: `vp09.${[c[4], c[5], c[6] >> 4].map((x) => String(x).padStart(2, '0')).join('.')}` }; }
  return null;
}
function samplesOf(b, stbl) {
  const v = view(b), box = (t) => find(b, t, stbl.at, stbl.end), u = (p) => v.getUint32(p), out = [];
  const stsz = box('stsz'), stts = box('stts'), stsc = box('stsc'), stco = box('stco') || box('co64'), stss = box('stss'), ctts = box('ctts');
  if (!stsz || !stts || !stsc || !stco) return out;
  const same = u(stsz.at + 4), n = u(stsz.at + 8), wide = stco.type === 'co64', chunks = u(stco.at + 4), keys = stss && new Set(Array.from({ length: u(stss.at + 4) }, (_, i) => u(stss.at + 8 + i * 4) - 1));
  for (let i = 0; i < n; i++) out.push({ size: same || u(stsz.at + 12 + i * 4), key: !keys || keys.has(i) });
  let i = 0, t = 0;
  for (let k = 0, r = u(stts.at + 4); k < r; k++) for (let c = u(stts.at + 8 + k * 8), d = u(stts.at + 12 + k * 8); c > 0 && i < n; c--, i++) { out[i].dts = out[i].pts = t; out[i].dur = d; t += d; }
  if (ctts) { i = 0; for (let k = 0, r = u(ctts.at + 4); k < r; k++) for (let c = u(ctts.at + 8 + k * 8), d = v.getInt32(ctts.at + 12 + k * 8); c > 0 && i < n; c--, i++) out[i].pts += d; }
  i = 0;
  for (let k = 0, r = u(stsc.at + 4); k < r; k++) {
    const p = stsc.at + 8 + k * 12, last = k + 1 < r ? u(p + 12) - 1 : chunks, per = u(p + 4);
    for (let c = u(p) - 1; c < last && i < n; c++) { let at = wide ? u(stco.at + 8 + c * 8) * 2 ** 32 + u(stco.at + 12 + c * 8) : u(stco.at + 8 + c * 4); for (let s = 0; s < per && i < n; s++, i++) { out[i].at = at; at += out[i].size; } }
  }
  return out.filter((x) => x.at != null && x.dts != null);
}
/* A recording written in pieces (Chrome's own, OBS when it is told to) keeps its list of samples beside each piece. */
async function piecesOf(blob, moov, top, track) {
  const v = view(moov), out = [], base = { dur: 0, size: 0, flags: 0 }, mvex = find(moov, 'mvex', top.at, top.end); let next = 0;
  if (mvex) for (const x of boxes(moov, mvex.at, mvex.end)) if (x.type === 'trex' && v.getUint32(x.at + 4) === track) Object.assign(base, { dur: v.getUint32(x.at + 12), size: v.getUint32(x.at + 16), flags: v.getUint32(x.at + 20) });
  for (let p = 0; p + 8 <= blob.size;) {
    const h = new Uint8Array(await blob.slice(p, p + 16).arrayBuffer()), hv = view(h);
    let n = hv.getUint32(0); if (n === 1) n = hv.getUint32(8) * 2 ** 32 + hv.getUint32(12); else if (n === 0) n = blob.size - p;
    if (n < 8) break;
    if (code(h, 4) === 'moof') {
      const b = new Uint8Array(await blob.slice(p, p + n).arrayBuffer()), w = view(b), moof = find(b, 'moof');
      for (const traf of boxes(b, moof.at, moof.end)) {
        if (traf.type !== 'traf') continue;
        const tf = find(b, 'tfhd', traf.at, traf.end), on = w.getUint32(tf.at) & 0xffffff, d = { ...base }; let q = tf.at + 8, from = p;
        if (w.getUint32(tf.at + 4) !== track) continue;
        if (on & 1) { from = Number(w.getBigUint64(q)); q += 8; } if (on & 2) q += 4;
        if (on & 8) { d.dur = w.getUint32(q); q += 4; } if (on & 16) { d.size = w.getUint32(q); q += 4; } if (on & 32) d.flags = w.getUint32(q);
        const td = find(b, 'tfdt', traf.at, traf.end); if (td) next = b[td.at] ? Number(w.getBigUint64(td.at + 4)) : w.getUint32(td.at + 4);
        let at = from;
        for (const run of boxes(b, traf.at, traf.end)) {
          if (run.type !== 'trun') continue;
          const has = w.getUint32(run.at) & 0xffffff; let r = run.at + 8, first = null;
          if (has & 1) { at = from + w.getInt32(r); r += 4; } if (has & 4) { first = w.getUint32(r); r += 4; }
          for (let i = 0; i < w.getUint32(run.at + 4); i++) {
            const s = { dur: d.dur, size: d.size, flags: i === 0 && first != null ? first : d.flags }; let late = 0;
            if (has & 0x100) { s.dur = w.getUint32(r); r += 4; } if (has & 0x200) { s.size = w.getUint32(r); r += 4; } if (has & 0x400) { s.flags = w.getUint32(r); r += 4; } if (has & 0x800) { late = w.getInt32(r); r += 4; }
            out.push({ at, size: s.size, dur: s.dur, dts: next, pts: next + late, key: !(s.flags & 0x10000) }); at += s.size; next += s.dur;
          }
        }
      }
    }
    p += n;
  }
  return out;
}
/** What an MP4 or MOV file holds: { video, sound }, each with its samples (where they are, when they show), without their data. */
export async function readMp4(blob) {
  let moov = null;
  for (let p = 0; p + 8 <= blob.size;) {
    const h = new Uint8Array(await blob.slice(p, p + 16).arrayBuffer()), v = view(h);
    let n = v.getUint32(0); if (n === 1) n = v.getUint32(8) * 2 ** 32 + v.getUint32(12); else if (n === 0) n = blob.size - p;
    if (n < 8) break;
    if (code(h, 4) === 'moov') { moov = new Uint8Array(await blob.slice(p, p + n).arrayBuffer()); break; }
    p += n;
  }
  if (!moov) throw new Error('This clip can\'t be read here. Export it as MP4 (H.264).');
  const v = view(moov), top = find(moov, 'moov'), mvhd = find(moov, 'mvhd', top.at, top.end), movie = v.getUint32(mvhd.at + (moov[mvhd.at] ? 20 : 12)) || 1000, out = {};
  for (const trak of boxes(moov, top.at, top.end)) {
    if (trak.type !== 'trak') continue;
    const mdia = find(moov, 'mdia', trak.at, trak.end), hdlr = find(moov, 'hdlr', mdia.at, mdia.end), what = { vide: 'video', soun: 'sound' }[code(moov, hdlr.at + 8)];
    if (!what || out[what]) continue;
    const mdhd = find(moov, 'mdhd', mdia.at, mdia.end), scale = v.getUint32(mdhd.at + (moov[mdhd.at] ? 20 : 12)), stbl = find(moov, 'minf/stbl', mdia.at, mdia.end), entry = find(moov, 'stsd', stbl.at, stbl.end).at + 8;
    let shift = 0; // an edit list says how much of the start is left out, or comes later
    const elst = find(moov, 'edts/elst', trak.at, trak.end);
    if (elst) { const wide = moov[elst.at] === 1, step = wide ? 20 : 12; for (let i = 0, p = elst.at + 8; i < v.getUint32(elst.at + 4); i++, p += step) { const m = wide ? Number(v.getBigInt64(p + 8)) : v.getInt32(p + 4), d = wide ? Number(v.getBigUint64(p)) : v.getUint32(p); if (m === -1) shift += d / movie; else { shift -= m / scale; break; } } }
    const tk = find(moov, 'tkhd', trak.at, trak.end); let raw = samplesOf(moov, stbl);
    if (!raw.length) raw = await piecesOf(blob, moov, top, v.getUint32(tk.at + (moov[tk.at] ? 20 : 12)));
    const list = raw.map((s) => ({ at: s.at, size: s.size, key: s.key, dts: s.dts / scale + shift, t: s.pts / scale + shift, dur: s.dur / scale }));
    if (!list.length) { if (what === 'sound') continue; throw new Error('This clip has no pictures in it that can be read.'); }
    if (what === 'video') {
      const m = tk.at + (moov[tk.at] ? 52 : 40), [a, b] = [v.getInt32(m), v.getInt32(m + 4)];
      out.video = { ...codecOf(moov, entry), width: v.getUint16(entry + 32), height: v.getUint16(entry + 34), turn: b > 0 ? 90 : b < 0 ? 270 : a < 0 ? 180 : 0, list };
      if (!out.video.codec) throw new Error('This clip uses a format that can\'t be made smaller here.');
    } else {
      const esds = code(moov, entry + 4) === 'mp4a' ? deep(moov, 'esds', entry + 36 + ([0, 16, 36][v.getUint16(entry + 16)] || 0), entry + v.getUint32(entry)) : null;
      out.sound = { scale, channels: Math.max(1, v.getUint16(entry + 24)), rate: v.getUint32(entry + 32) >>> 16 || scale, esds: esds && moov.slice(esds.start, esds.end), list };
    }
  }
  if (!out.video) throw new Error('There is no picture in this clip.');
  const l = out.video.list; out.length = Math.max(...l.slice(-20).map((s) => s.t + s.dur));
  return out;
}

/** What any clip this knows holds: MP4, MOV, MKV or WebM. */
export const readClip = async (blob) => (isMkv(new Uint8Array(await blob.slice(0, 4).arrayBuffer())) ? readMkv(blob) : readMp4(blob));

/* ---------- writing ---------- */
const join = (list) => { const out = new Uint8Array(list.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of list) { out.set(x, p); p += x.length; } return out; };
const all4 = (n) => { const b = new Uint8Array(n.length * 4), v = view(b); n.forEach((x, i) => v.setUint32(i * 4, x >>> 0)); return b; }, u4 = (...n) => all4(n); // long lists go in whole
const u2 = (...n) => { const b = new Uint8Array(n.length * 2), v = view(b); n.forEach((x, i) => v.setUint16(i * 2, x)); return b; };
const chars = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const box = (type, ...parts) => { const body = join(parts); return join([u4(body.length + 8), chars(type), body]); };
const runs = (list) => { const out = []; for (const x of list) { const l = out[out.length - 1]; if (l && l[1] === x) l[0]++; else out.push([1, x]); } return out; };
const MATRIX = u4(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
/** An MP4 from encoded frames: video { width, height, avcC, list: [{ data, t, dur, key }] } in seconds, sound { rate, channels, esds, scale, list, late }.
 * Frames that are not stored in the order they show in say when they are decoded too (dts). `late`: the sound starts so many seconds after the picture. */
export function writeMp4({ video, sound }) {
  const V = 90000, when = (x) => x.dts ?? x.t, tracks = [{ id: 1, scale: V, list: video.list, durs: video.list.map((x, i, l) => Math.max(1, Math.round((l[i + 1] ? when(l[i + 1]) : when(x) + x.dur) * V) - Math.round(when(x) * V))) }], shifts = runs(video.list.map((x) => Math.round(x.t * V) - Math.round(when(x) * V) + (video.list.length ? Math.round(when(video.list[0]) * V) : 0)));
  if (sound?.list.length) tracks.push({ id: 2, scale: sound.scale, list: sound.list, late: sound.late || 0, durs: sound.list.map((x) => Math.round(x.dur * sound.scale)) });
  const long = tracks.map((k) => Math.round((k.durs.reduce((a, b) => a + b, 0) / k.scale) * 1000));
  const trak = (k, i, at) => {
    const pic = k.id === 1, total = k.durs.reduce((a, b) => a + b, 0), stts = runs(k.durs), keys = k.list.map((x, n) => (x.key ? n + 1 : 0)).filter(Boolean);
    const entry = pic ? box('avc1', u4(0), u2(0, 1), u4(0, 0, 0, 0), u2(video.width, video.height), u4(0x480000, 0x480000, 0), u2(1), new Uint8Array(32), u2(24, 0xffff), box('avcC', video.avcC))
      : box(sound.opus ? 'Opus' : 'mp4a', u4(0), u2(0, 1), u4(0, 0), u2(sound.channels, 16, 0, 0), u4(sound.rate * 65536), sound.esds);
    return box('trak', box('tkhd', u4(3, 0, 0, k.id, 0, long[i], 0, 0), u2(0, 0, pic ? 0 : 0x100, 0), MATRIX, u4(pic ? video.width * 65536 : 0, pic ? video.height * 65536 : 0)),
      ...(Math.abs(k.late || 0) < 0.002 ? [] : [box('edts', box('elst', k.late > 0 ? u4(0, 2, Math.round(k.late * 1000), -1, 0x10000, long[i], 0, 0x10000) : u4(0, 1, long[i], Math.round(-k.late * k.scale), 0x10000)))]),
      box('mdia', box('mdhd', u4(0, 0, 0, k.scale, total), u2(0x55c4, 0)), box('hdlr', u4(0, 0), chars(pic ? 'vide' : 'soun'), u4(0, 0, 0), chars(pic ? 'Video\0' : 'Sound\0')),
        box('minf', pic ? box('vmhd', u4(1, 0, 0)) : box('smhd', u4(0, 0)), box('dinf', box('dref', u4(0, 1), box('url ', u4(1)))),
          box('stbl', box('stsd', u4(0, 1), entry), box('stts', u4(0, stts.length), all4(stts.flat())), ...(pic && shifts.some(([, d]) => d) ? [box('ctts', u4(0x1000000, shifts.length), all4(shifts.flat()))] : []), ...(pic ? [box('stss', u4(0, keys.length), all4(keys))] : []),
            box('stsc', u4(0, 1, 1, k.list.length, 1)), box('stsz', u4(0, 0, k.list.length), all4(k.list.map((x) => x.data.length))), box('stco', u4(0, 1, at))))));
  };
  const head = box('ftyp', chars('isom'), u4(512), chars('isomiso2avc1mp41')), sizes = tracks.map((k) => k.list.reduce((n, x) => n + x.data.length, 0));
  const moov = (from) => { let at = from; return box('moov', box('mvhd', u4(0, 0, 0, 1000, Math.max(...long), 0x10000), u2(0x100, 0), u4(0, 0), MATRIX, u4(0, 0, 0, 0, 0, 0, tracks.length + 1)), ...tracks.map((k, i) => { const x = trak(k, i, at); at += sizes[i]; return x; })); };
  const from = head.length + moov(0).length + 8;
  return join([head, moov(from), u4(sizes.reduce((a, b) => a + b, 8)), chars('mdat'), ...tracks.flatMap((k) => k.list.map((x) => x.data))]);
}

const reader = (blob) => { let from = 0, got = new Uint8Array(0); return async (at, n) => { if (at < from || at + n > from + got.length) { from = at; got = new Uint8Array(await blob.slice(at, at + Math.max(n, 4e6)).arrayBuffer()); } return got.slice(at - from, at - from + n); }; };
/** The same pictures and sound in an MP4, untouched: for OBS's .mkv files, which not every browser opens. Null when they aren't H.264. */
export async function toMp4(blob) {
  const m = await readClip(blob), V = m.video;
  if (!/^avc1/.test(V.codec)) return null;
  const read = reader(blob), hear = reader(blob), start = Math.min(...V.list.slice(0, 40).map((s) => s.t)), list = [], sound = m.sound?.esds ? { ...m.sound, late: m.sound.list[0].t - start, list: [] } : null;
  for (const s of V.list) list.push({ data: await read(s.at, s.size), t: s.t - start, dts: s.dts - start, dur: s.dur, key: s.key });
  if (sound) for (const s of m.sound.list) sound.list.push({ data: await hear(s.at, s.size), dur: s.dur });
  return { blob: new Blob([writeMp4({ video: { width: V.width, height: V.height, avcC: V.description, list }, sound })], { type: 'video/mp4' }), silent: !!m.sound && !sound };
}

/* ---------- shorter and smaller ---------- */
export const canShrink = () => typeof VideoEncoder === 'function' && typeof VideoDecoder === 'function' && typeof VideoFrame === 'function';
export const fit = (w, h, side) => { const k = Math.min(1, side / Math.max(w, h)); return [w, h].map((x) => Math.max(2, Math.round((x * k) / 2) * 2)); };
/** Bits a second that look right for a size: about 3 million for 1280 by 720 at 30 a second. */
export const bitsFor = (w, h, fps = 30) => Math.round(Math.max(600e3, w * h * Math.sqrt(fps / 30) * 3.2));
/** The part of a clip from `from` to `to` seconds, no bigger than `side` pixels: { blob, silent }, or null when stopped. */
export async function shrinkClip(blob, { from = 0, to = Infinity, side = 1280, onStep = () => {}, stopped = () => false } = {}) {
  const m = await readClip(blob), V = m.video, all = V.list, across = V.turn % 180 !== 0, [w, h] = fit(across ? V.height : V.width, across ? V.width : V.height, side);
  to = Math.min(to, m.length); from = Math.max(0, Math.min(from, to - 0.05));
  const fps = Math.min(60, Math.max(1, all.length / Math.max(0.01, m.length))), setup = { codec: V.codec, codedWidth: V.width, codedHeight: V.height, ...(V.description ? { description: V.description } : {}) };
  if (!(await VideoDecoder.isConfigSupported(setup).catch(() => ({}))).supported) throw new Error('This browser can\'t read this clip\'s format. Try another browser, such as Chrome or Edge.');
  let how = null;
  for (const c of ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a', 'avc1.42e02a']) { const x = { codec: c, width: w, height: h, bitrate: bitsFor(w, h, fps), framerate: Math.round(fps), avc: { format: 'avc' } }; if ((await VideoEncoder.isConfigSupported(x).catch(() => ({}))).supported) { how = x; break; } }
  if (!how) throw new Error('This browser can\'t write MP4 clips. Try another browser, such as Chrome or Edge.');
  const list = [], c = document.createElement('canvas'), g = c.getContext('2d', { alpha: false });
  c.width = w; c.height = h;
  let avcC = null, bad = null, first = null, last = -1, n = 0;
  const enc = new VideoEncoder({ error: (e) => { bad = e; }, output: (x, meta) => { if (meta?.decoderConfig?.description) { const d = meta.decoderConfig.description; avcC = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); } const data = new Uint8Array(x.byteLength); x.copyTo(data); list.push({ data, t: x.timestamp / 1e6, dur: 1 / fps, key: x.type === 'key' }); } });
  const dec = new VideoDecoder({ error: (e) => { bad = e; }, output: (f) => {
    const t = f.timestamp / 1e6;
    if (bad || t + 0.5 / fps <= from || t >= to - 0.001 || t - last < 0.8 / 60) return f.close();
    last = t; first ??= t;
    g.save(); g.translate(w / 2, h / 2); g.rotate((V.turn * Math.PI) / 180); g.drawImage(f, ...(across ? [-h / 2, -w / 2, h, w] : [-w / 2, -h / 2, w, h])); g.restore(); f.close();
    const x = new VideoFrame(c, { timestamp: Math.round((t - first) * 1e6), duration: Math.round(1e6 / fps) });
    try { enc.encode(x, { keyFrame: n++ % Math.max(1, Math.round(fps)) === 0 }); } catch (e) { bad = e; }
    x.close(); onStep(Math.min(1, (t - from) / (to - from)));
  } });
  try {
    enc.configure(how); dec.configure(setup);
    let i = 0; all.forEach((s, k) => { if (s.key && s.t <= from + 0.001) i = k; });
    const read = reader(blob);
    for (; i < all.length && all[i].dts < to + 0.001; i++) {
      if (stopped()) return null;
      if (bad) throw bad;
      const s = all[i];
      dec.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(s.t * 1e6), duration: Math.round(s.dur * 1e6), data: await read(s.at, s.size) }));
      while (!bad && !stopped() && (dec.decodeQueueSize > 12 || enc.encodeQueueSize > 12)) await new Promise((r) => setTimeout(r, 4));
    }
    await dec.flush(); await enc.flush();
    if (bad) throw bad;
  } catch (e) { throw new Error(`This clip could not be made smaller: ${e.message || e}`); } finally { for (const x of [dec, enc]) if (x.state !== 'closed') x.close(); }
  if (!list.length || !avcC) throw new Error('This clip could not be made smaller: nothing came out of that part.');
  let sound = null;
  if (m.sound?.esds) {
    const read = reader(blob), part = m.sound.list.filter((s) => s.t + s.dur / 2 > from && s.t < to), l = [];
    for (const s of part) l.push({ data: await read(s.at, s.size), dur: s.dur });
    sound = { ...m.sound, list: l, late: part.length ? part[0].t - first : 0 };
  }
  return { blob: new Blob([writeMp4({ video: { width: w, height: h, avcC, list }, sound })], { type: 'video/mp4' }), silent: !!m.sound && !sound };
}
