// Reads .mkv and .webm files (OBS writes the first, browsers record the second): where each picture and sound sample is, in
// the same shape as readMp4 gives. Follows the Matroska description: https://www.matroska.org/technical/elements.html
const big = (b, p, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[p + i]; return v; };
const text = (b) => new TextDecoder().decode(b).replace(/\0+$/, '');
const float = (b) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); return b.length === 8 ? v.getFloat64(0) : b.length === 4 ? v.getFloat32(0) : 0; };
/** The element at `p` of `b`: { id, at, size, head } with size -1 when the file doesn't say. */
function element(b, p) {
  const lead = (x) => Math.clz32(x) - 23; // how many bytes a number takes, from its first one
  const n = lead(b[p]); if (n > 4) return null;
  const m = lead(b[p + n]); if (m > 8 || p + n + m > b.length) return null;
  let size = b[p + n] & (0xff >> m), open = size === (0xff >> m);
  for (let i = 1; i < m; i++) { const x = b[p + n + i]; if (x !== 255) open = false; size = size * 256 + x; }
  return { id: big(b, p, n), head: n + m, at: p + n + m, size: open ? -1 : size };
}
function* kids(b) { for (let p = 0; p < b.length;) { const e = element(b, p); if (!e || e.size < 0) return; yield [e.id, b.subarray(e.at, e.at + e.size)]; p = e.at + e.size; } }
const field = (b, id) => { for (const [k, v] of kids(b)) if (k === id) return v; return null; };
const num = (b, id, or = 0) => { const v = field(b, id); return v ? big(v, 0, v.length) : or; };
const hex = (n) => n.toString(16).padStart(2, '0');
const box = (type, ...parts) => { const n = parts.reduce((a, x) => a + x.length, 8), out = new Uint8Array(n); out.set([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, ...[...type].map((c) => c.charCodeAt(0))]); let p = 8; for (const x of parts) { out.set(x, p); p += x.length; } return out; };
/** The box an MP4 wants for AAC sound, from the two bytes and more Matroska keeps. */
const esdsOf = (asc) => box('esds', [0, 0, 0, 0, 3, 23 + asc.length, 0, 0, 0, 4, 15 + asc.length, 0x40, 0x15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, asc.length, ...asc, 6, 1, 2]);
const dopsOf = (h) => box('dOps', [0, h[9], h[11], h[10], h[15], h[14], h[13], h[12], h[17], h[16], h[18], ...(h[18] ? h.subarray(19) : [])]); // the same facts, the other way round

export const isMkv = (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
export async function readMkv(blob) {
  let from = 0, got = new Uint8Array(0);
  const read = async (at, n) => { if (at < from || at + n > from + got.length) { from = at; got = new Uint8Array(await blob.slice(at, at + Math.max(n, 4e6)).arrayBuffer()); } return got.subarray(at - from, at - from + n); };
  const next = async (p) => { const e = element(await read(p, 12), 0); return e && { id: e.id, at: p + e.head, end: e.size < 0 ? blob.size : p + e.head + e.size, open: e.size < 0 }; };
  let scale = 1e6, time = 0; const tracks = new Map(), out = {};
  const take = (b, at, key, dur) => { // a block: its track, its time in the cluster, its flags, then the data
    const n = Math.clz32(b[0]) - 23, k = tracks.get(big(b, 0, n) - 2 ** (7 * n)); if (!k) return;
    const t = ((b[n] << 8) | b[n + 1]) << 16 >> 16, flags = b[n + 2]; if (flags & 6) { k.laced = true; return; }
    k.list.push({ at: at + n + 3, size: 0, key: key ?? !!(flags & 128), t: ((time + t) * scale) / 1e9, dur: dur ? (dur * scale) / 1e9 : 0 });
    return k.list[k.list.length - 1];
  };
  let p = 0, e;
  const head = await next(0); p = head.end;
  while (p < blob.size && (e = await next(p))) {
    if (e.id === 0x18538067 || e.id === 0x1f43b675) { p = e.at; continue; } // the segment and its clusters are walked into
    const size = e.end - e.at;
    if (e.id === 0x1549a966) scale = num(await read(e.at, size), 0x2ad7b1, 1e6) || 1e6;
    else if (e.id === 0x1654ae6b) {
      for (const [id, t] of kids((await read(e.at, size)).slice())) if (id === 0xae) {
        const type = num(t, 0x83), codec = text(field(t, 0x86) || new Uint8Array(0)), own = field(t, 0x63a2), v = field(t, 0xe0), a = field(t, 0xe1);
        tracks.set(num(t, 0xd7), { type, codec, own, list: [], each: num(t, 0x23e383) / 1e9, ...(v ? { width: num(v, 0xb0), height: num(v, 0xba) } : {}), ...(a ? { rate: Math.round(float(field(a, 0xb5) || new Uint8Array(0))) || 48000, channels: num(a, 0x9f, 1) } : {}) });
      }
    } else if (e.id === 0xe7) time = big(await read(e.at, size), 0, size);
    else if (e.id === 0xa3) { const s = take(await read(e.at, Math.min(size, 16)), e.at); if (s) s.size = e.end - s.at; }
    else if (e.id === 0xa0) { // a block with more said about it: without a reference to another, it stands on its own
      let q = e.at, block = null, dur = 0, alone = true, x;
      while (q < e.end && (x = await next(q))) { if (x.id === 0xa1) block = x; else if (x.id === 0x9b) dur = big(await read(x.at, x.end - x.at), 0, x.end - x.at); else if (x.id === 0xfb) alone = false; q = x.end; }
      if (block) { const s = take(await read(block.at, Math.min(block.end - block.at, 16)), block.at, alone, dur); if (s) s.size = block.end - s.at; }
    }
    p = e.end;
  }
  for (const k of tracks.values()) {
    if (!k.list.length || k.laced) continue;
    const shown = [...k.list].sort((x, y) => x.t - y.t); // the file is in decoding order; a sample lasts until the next one shown
    shown.forEach((s, i) => { s.dur ||= shown[i + 1] ? shown[i + 1].t - s.t : k.each || (i ? s.t - shown[i - 1].t : 1 / 30); });
    k.list.forEach((s, i) => { s.dts = shown[i].t; });
    if (k.type === 1 && !out.video) {
      const c = k.own, codec = { 'V_MPEG4/ISO/AVC': c && `avc1.${hex(c[1])}${hex(c[2])}${hex(c[3])}`, V_VP8: 'vp8', V_VP9: 'vp09.00.51.08', V_AV1: c && `av01.${c[1] >> 5}.${String(c[1] & 31).padStart(2, '0')}M.${c[2] & 64 ? '10' : '08'}` }[k.codec];
      if (!codec) throw new Error('This clip uses a format that can\'t be read here. Export it as MP4 (H.264).');
      out.video = { codec, ...(/^avc1/.test(codec) ? { description: c.slice() } : {}), width: k.width, height: k.height, turn: 0, list: k.list };
    } else if (k.type === 2 && !out.sound) {
      out.sound = { scale: k.rate, rate: k.rate, channels: k.channels, list: k.list, ...(k.codec === 'A_AAC' && k.own ? { esds: esdsOf(k.own) } : k.codec === 'A_OPUS' && k.own ? { esds: dopsOf(k.own), opus: true, scale: 48000, rate: 48000 } : { esds: null }) };
    }
  }
  if (!out.video) throw new Error('There is no picture in this clip that can be read. Export it as MP4 (H.264).');
  out.length = Math.max(...out.video.list.slice(-20).map((s) => s.t + s.dur));
  return out;
}
