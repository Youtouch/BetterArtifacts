// Pictures a browser doesn't open by itself: camera raw files, TIFF, and the linear pictures renderers write (OpenEXR,
// Radiance HDR). A raw file is not developed here: the JPEG the camera put inside it is taken out, the one its own
// screen shows. Written from the public descriptions of the formats; no dependencies.
export const RAW = ['cr2', 'cr3', 'nef', 'nrw', 'arw', 'sr2', 'dng', 'orf', 'rw2', 'raf', 'pef', 'srw', '3fr', 'erf', 'mrw'];
export const RASTER = ['tif', 'tiff', 'exr', 'hdr', ...RAW];

const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const MOST = 160e6; // pixels: more than any browser draws
const roomFor = (w, h) => { if (!(w > 0 && h > 0 && w * h <= MOST)) throw new Error('This picture is too big for a browser.'); };

/* ---------- TIFF: directories, for TIFF itself and for most raw files ---------- */
const BYTES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];
function directories(b) {
  const v = view(b), le = b[0] === 0x49, u16 = (o) => v.getUint16(o, le), u32 = (o) => v.getUint32(o, le), out = [], seen = new Set();
  if (!((b[0] === 0x49 && b[1] === 0x49) || (b[0] === 0x4d && b[1] === 0x4d))) return out;
  const value = (type, n, at) => {
    if (n * BYTES[type] > 4) at = u32(at);
    if (at + n * BYTES[type] > b.length) return [];
    if (type === 2 || type === 7 || type === 1 || type === 6) return n > 64 ? { at, n } : Array.from(b.subarray(at, at + n));
    const read = { 3: (o) => u16(o), 4: (o) => u32(o), 13: (o) => u32(o), 5: (o) => u32(o) / (u32(o + 4) || 1), 8: (o) => v.getInt16(o, le), 9: (o) => v.getInt32(o, le), 10: (o) => v.getInt32(o, le) / (v.getInt32(o + 4, le) || 1), 11: (o) => v.getFloat32(o, le), 12: (o) => v.getFloat64(o, le) }[type];
    return read ? Array.from({ length: n }, (_, i) => read(at + i * BYTES[type])) : [];
  };
  const walk = (at, depth) => {
    while (at && at + 2 <= b.length && !seen.has(at) && out.length < 40) {
      seen.add(at); const n = u16(at), d = new Map(); if (at + 2 + n * 12 > b.length) return;
      for (let i = 0; i < n; i++) { const e = at + 2 + i * 12, type = u16(e + 2), count = u32(e + 4); if (BYTES[type] && count) try { d.set(u16(e), value(type, count, e + 8)); } catch {} }
      out.push(d);
      if (depth < 3) for (const tag of [330, 34665]) if (Array.isArray(d.get(tag))) for (const sub of d.get(tag).slice(0, 8)) walk(sub, depth + 1);
      at = at + 6 + n * 12 <= b.length ? u32(at + 2 + n * 12) : 0;
    }
  };
  walk(u32(4), 0);
  return out;
}

/* ---------- raw files: the largest JPEG inside ---------- */
/** What a JPEG says about itself: { w, h, turn } or null when it is none, or one a browser can't show (lossless). */
export function jpegInfo(b, at = 0) {
  if (b[at] !== 0xff || b[at + 1] !== 0xd8) return null;
  let turn = 0;
  for (let p = at + 2; p + 9 < b.length;) {
    if (b[p] !== 0xff) return null;
    const m = b[p + 1]; if (m === 0xff) { p++; continue; }
    const len = (b[p + 2] << 8) | b[p + 3];
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) return b[p + 4] === 8 ? { h: (b[p + 5] << 8) | b[p + 6], w: (b[p + 7] << 8) | b[p + 8], turn } : null;
    if (m === 0xda || m === 0xd9 || (m > 0xc2 && m < 0xd0 && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)) return null;
    if (m === 0xe1 && b[p + 4] === 0x45 && b[p + 5] === 0x78) turn = directories(b.subarray(p + 10, p + 2 + len))[0]?.get(274)?.[0] || turn;
    p += 2 + len;
  }
  return null;
}
function inCr3(b) { // boxes, like an MP4: each track holds one picture
  const v = view(b), found = [];
  const walk = (from, to, trak) => {
    for (let p = from; p + 8 <= to;) {
      let n = v.getUint32(p), h = 8; const type = String.fromCharCode(...b.subarray(p + 4, p + 8));
      if (n === 1) { n = Number(v.getBigUint64(p + 8)); h = 16; } if (n < h) break;
      if (type === 'trak') { const t = {}; walk(p + h, p + n, t); if (t.at && t.size) found.push([t.at, t.size]); }
      else if (['moov', 'mdia', 'minf', 'stbl'].includes(type)) walk(p + h, p + n, trak);
      else if (type === 'stsz' && trak) trak.size = v.getUint32(p + h + 4) || v.getUint32(p + h + 12);
      else if (type === 'co64' && trak) trak.at = Number(v.getBigUint64(p + h + 8));
      else if (type === 'stco' && trak) trak.at = v.getUint32(p + h + 8);
      p += n;
    }
  };
  walk(0, b.length, null);
  return found;
}
/** The picture a camera shows for its raw file: { jpeg: bytes, w, h, turn } where `turn` is how to set it upright, as EXIF counts it. */
export function rawPicture(b) {
  const text = String.fromCharCode(...b.subarray(0, 16)), spots = [], v = view(b);
  let turn = 0;
  if (text.startsWith('FUJIFILMCCD-RAW')) spots.push([v.getUint32(84), v.getUint32(88)]);
  else if (text.slice(4, 11) === 'ftypcrx') spots.push(...inCr3(b));
  else for (const d of directories(b)) {
    turn ||= d.get(274)?.[0] || 0;
    if (d.get(513)?.[0]) spots.push([d.get(513)[0], d.get(514)?.[0] || 0]);
    if (d.get(46)?.at) spots.push([d.get(46).at, d.get(46).n]); // Panasonic
    if ([6, 7].includes(d.get(259)?.[0]) && d.get(273)?.length === 1) spots.push([d.get(273)[0], d.get(279)?.[0] || 0]);
  }
  const look = (list) => list.filter(([at]) => at > 0 && at < b.length).map(([at, n]) => ({ at, n: n && at + n <= b.length ? n : b.length - at, i: jpegInfo(b, at) })).filter((x) => x.i).sort((x, y) => y.i.w * y.i.h - x.i.w * x.i.h)[0];
  let best = look(spots);
  if (!best || best.i.w < 1000) { // some makers keep it in a place of their own: look for one
    const more = []; for (let p = b.indexOf(0xff, 1); p >= 0 && p < b.length - 3 && more.length < 200; p = b.indexOf(0xff, p + 1)) if (b[p + 1] === 0xd8 && b[p + 2] === 0xff) more.push([p, 0]);
    const other = look(more); if (other && (!best || other.i.w > best.i.w)) best = other;
  }
  if (!best || Math.max(best.i.w, best.i.h) < 300) throw new Error('There is no picture inside this raw file that a browser can show. Export it as JPEG.');
  return { jpeg: b.slice(best.at, best.at + best.n), w: best.i.w, h: best.i.h, turn: best.i.turn > 1 ? 0 : turn > 1 ? turn : 0 };
}

/* ---------- TIFF pictures ---------- */
function unLzw(b, size) {
  const out = new Uint8Array(size), from = new Uint16Array(4097), len = new Uint16Array(4097), byte = new Uint8Array(4097), first = new Uint8Array(4097);
  for (let i = 0; i < 256; i++) { byte[i] = first[i] = i; len[i] = 1; }
  let next = 258, bits = 9, prev = -1, o = 0, acc = 0, have = 0;
  for (let p = 0; o < size;) {
    while (have < bits) { if (p >= b.length) return out; acc = ((acc << 8) | b[p++]) >>> 0; have += 8; if (have > 24) break; }
    const code = (acc >>> (have - bits)) & ((1 << bits) - 1); have -= bits; acc &= (1 << have) - 1;
    if (code === 257) break;
    if (code === 256) { next = 258; bits = 9; prev = -1; continue; }
    if (code > next || (code === next && prev < 0)) break;
    if (prev >= 0 && next < 4097) { from[next] = prev; len[next] = len[prev] + 1; first[next] = first[prev]; byte[next] = code === next ? first[prev] : first[code]; next++; }
    const n = len[code]; let c = code;
    for (let k = o + n - 1; k >= o; k--) { if (k < size) out[k] = byte[c]; c = from[c]; }
    o += n; prev = code;
    if (next >= (1 << bits) - 1 && bits < 12) bits++;
  }
  return out;
}
function unPack(b, size) {
  const out = new Uint8Array(size);
  for (let p = 0, o = 0; p < b.length && o < size;) { const n = (b[p++] << 24) >> 24; if (n >= 0) { out.set(b.subarray(p, p + Math.min(n + 1, size - o)), o); p += n + 1; o += n + 1; } else if (n > -128) { out.fill(b[p++], o, o + 1 - n); o += 1 - n; } }
  return out;
}
/** A TIFF's first full picture as { w, h, data } (RGBA), with `about` when its colours are only close. */
export async function readTiff(b) {
  const le = b[0] === 0x49, all = directories(b).filter((d) => d.get(256)?.[0] && d.get(262)), dirs = all.filter((d) => !((d.get(254)?.[0] || 0) & 1)), d = dirs[0] || all[0];
  if (!d) throw new Error('This TIFF could not be read. Export it as PNG.');
  const one = (t, or) => d.get(t)?.[0] ?? or, w = one(256), h = one(257), bits = one(258, 1), spp = one(277, 1), kind = one(262), comp = one(259, 1), planar = one(284, 1) === 2 && spp > 1, pred = one(317, 1), format = one(339, 1);
  roomFor(w, h);
  if (![1, 5, 8, 32946, 32773].includes(comp) || ![1, 2, 4, 8, 16, 32].includes(bits) || ![0, 1, 2, 3, 5].includes(kind) || (bits === 32 && format !== 3) || (pred === 3 && bits !== 32)) throw new Error('This kind of TIFF is not read here. Save it with LZW or ZIP compression, or export it as PNG.');
  const tiled = d.has(322), tw = tiled ? one(322) : w, th = tiled ? one(323) : Math.min(h, one(278, h)), at = d.get(tiled ? 324 : 273) || [], sizes = d.get(tiled ? 325 : 279) || [], across = Math.ceil(w / tw), down = Math.ceil(h / th), ch = planar ? 1 : spp, row = Math.ceil((tw * ch * bits) / 8);
  const S = Math.min(spp, 5), px = bits === 32 ? new Float32Array(w * h * S) : new Uint8Array(w * h * S); // one byte a sample is all a screen shows
  for (let i = 0; i < at.length; i++) {
    const plane = planar ? Math.floor(i / (across * down)) : 0, j = planar ? i % (across * down) : i, x0 = (j % across) * tw, y0 = Math.floor(j / across) * th, rows = tiled ? th : Math.min(th, h - y0);
    if (rows <= 0 || plane >= S) continue;
    const raw = b.subarray(at[i], at[i] + (sizes[i] ?? b.length)), want = row * rows;
    let s = comp === 1 ? raw.slice() : comp === 5 ? unLzw(raw, want) : comp === 32773 ? unPack(raw, want) : await inflate(raw);
    if (s.length < want) { const t = new Uint8Array(want); t.set(s); s = t; }
    const v = view(s);
    if (pred === 2 && bits === 8) for (let y = 0; y < rows; y++) for (let k = y * row + ch; k < (y + 1) * row; k++) s[k] += s[k - ch];
    else if (pred === 2 && bits === 16) for (let y = 0; y < rows; y++) for (let k = y * row + ch * 2; k < (y + 1) * row; k += 2) v.setUint16(k, v.getUint16(k, le) + v.getUint16(k - ch * 2, le), le);
    else if (pred === 3) for (let y = 0; y < rows; y++) { const r = s.subarray(y * row, (y + 1) * row), n = row / 4; for (let k = ch; k < row; k++) r[k] += r[k - ch]; const c = r.slice(); for (let k = 0; k < n; k++) for (let q = 0; q < 4; q++) r[k * 4 + (le ? 3 - q : q)] = c[q * n + k]; }
    const max = (1 << bits) - 1;
    for (let y = 0; y < rows && y0 + y < h; y++) for (let x = 0; x < tw && x0 + x < w; x++) for (let c = 0; c < Math.min(ch, S); c++) {
      const n = x * ch + c, to = ((y0 + y) * w + x0 + x) * S + (planar ? plane : c);
      px[to] = bits === 8 ? s[y * row + n] : bits === 16 ? s[y * row + n * 2 + (le ? 1 : 0)] : bits === 32 ? v.getFloat32(y * row + n * 4, le) : ((s[y * row + ((n * bits) >> 3)] >> (8 - bits - ((n * bits) & 7))) & max) * (kind === 3 ? 1 : 255 / max);
    }
  }
  const data = new Uint8ClampedArray(w * h * 4), map = d.get(320), base = { 0: 1, 1: 1, 2: 3, 3: 1, 5: 4 }[kind], extra = d.get(338)?.[0], alpha = S > base && (extra === 1 || extra === 2), n = map ? map.length / 3 : 0, lin = bits === 32 ? toScreen : (x) => x;
  for (let i = 0; i < w * h; i++) {
    const k = i * S, o = i * 4, a = alpha ? (bits === 32 ? px[k + base] * 255 : px[k + base]) : 255, un = alpha && extra === 1 && a ? 255 / a : 1;
    if (kind === 3) { const x = px[k]; data[o] = map[x] >> 8; data[o + 1] = map[n + x] >> 8; data[o + 2] = map[2 * n + x] >> 8; }
    else if (kind === 5) { const K = 255 - px[k + 3]; for (let c = 0; c < 3; c++) data[o + c] = ((255 - px[k + c]) * K) / 255; }
    else for (let c = 0; c < 3; c++) { const x = lin(px[k + (base === 3 ? c : 0)] * un); data[o + c] = kind === 0 ? 255 - x : x; }
    data[o + 3] = a;
  }
  return { w, h, data, turn: one(274, 0) > 1 ? one(274) : 0, ...(kind === 5 ? { about: 'Its print colors (CMYK) are shown as close as a screen gets. Check the final color in your own app.' } : {}) };
}

/* ---------- linear light: OpenEXR and Radiance HDR ---------- */
const toScreen = (x) => (x <= 0 || Number.isNaN(x) ? 0 : x >= 1 ? 255 : 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
const LIGHT = 'Bright parts end at white, as on a normal screen.';
const HALF = (() => { let t; return () => { if (t) return t; t = new Float32Array(65536); for (let i = 0; i < 65536; i++) { const s = i >> 15 ? -1 : 1, e = (i >> 10) & 31, f = i & 1023; t[i] = e === 31 ? (f ? NaN : s * Infinity) : s * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024)); } return t; }; })();
/** Which channels make the picture: the plain R, G, B, or the layer a renderer calls the finished one. */
export function pickChannels(names) {
  const layers = new Map();
  for (const n of names) { const i = n.lastIndexOf('.'), c = n.slice(i + 1).toUpperCase(), layer = n.slice(0, Math.max(0, i)); if (!layers.has(layer)) layers.set(layer, {}); layers.get(layer)[{ RED: 'R', GREEN: 'G', BLUE: 'B', ALPHA: 'A' }[c] || c] = n; }
  const full = [...layers].filter(([, l]) => l.R && l.G && l.B), [name, l] = full.find(([k]) => !k) || full.find(([k]) => /combined|beauty|composite|rgba|final/i.test(k)) || full[0] || [];
  if (l) return { layer: name, others: full.length - 1, R: l.R, G: l.G, B: l.B, A: l.A };
  const grey = [...layers.values()].map((x) => x.Y || x.Z).find(Boolean) || names[0];
  return { layer: '', others: 0, R: grey, G: grey, B: grey };
}
export async function readExr(b) {
  const v = view(b); if (v.getUint32(0, true) !== 20000630) throw new Error('This EXR could not be read.');
  const flags = v.getUint32(4, true); let p = 8;
  if (flags & 0x1a00) throw new Error('This kind of EXR (tiles or several parts) is not read here. Save it as scan lines, or export it as PNG.');
  const str = () => { let s = ''; while (b[p]) s += String.fromCharCode(b[p++]); p++; return s; }, head = {};
  while (b[p]) { const name = str(); str(); const n = v.getInt32(p, true); p += 4; head[name] = p; p += n; } p++;
  const end = p, box = [0, 4, 8, 12].map((k) => v.getInt32(head.dataWindow + k, true)), W = box[2] - box[0] + 1, H = box[3] - box[1] + 1, comp = b[head.compression], chans = [];
  roomFor(W, H);
  const lines = { 0: 1, 1: 1, 2: 1, 3: 16 }[comp];
  if (!lines) throw new Error('This EXR is packed in a way that is not read here. Save it with ZIP compression, or export it as PNG.');
  for (p = head.channels; b[p];) { const name = str(), type = v.getInt32(p, true); chans.push({ name, type, size: type === 1 ? 2 : 4, sx: v.getInt32(p + 8, true), sy: v.getInt32(p + 12, true) }); p += 16; }
  if (chans.some((c) => c.sx !== 1 || c.sy !== 1)) throw new Error('This kind of EXR is not read here. Export it as PNG.');
  const use = pickChannels(chans.map((c) => c.name)), row = chans.reduce((n, c) => n + c.size * W, 0), half = HALF(), data = new Uint8ClampedArray(W * H * 4), blocks = Math.ceil(H / lines);
  let off = 0; for (const c of chans) { c.off = off; off += c.size * W; }
  const want = ['R', 'G', 'B', 'A'].map((k) => chans.find((c) => c.name === use[k]));
  for (let i = 0; i < blocks; i++) {
    const at = Number(v.getBigUint64(end + i * 8, true)); if (!at || at + 8 > b.length) continue;
    const y0 = v.getInt32(at, true) - box[1], n = v.getInt32(at + 4, true), rows = Math.min(lines, H - y0), full = row * rows; let s = b.subarray(at + 8, at + 8 + n);
    if (comp && n < full) { // both kinds of packing: bytes split in two halves, each one the step from the last
      const t = comp === 1 ? unRle(s, full) : await inflate(s); for (let k = 1; k < t.length; k++) t[k] += t[k - 1] - 128;
      s = new Uint8Array(full); const m = (full + 1) >> 1; for (let k = 0; k < full; k++) s[k] = t[k & 1 ? m + (k >> 1) : k >> 1];
    } else s = s.slice();
    const d = view(s);
    for (let y = 0; y < rows; y++) for (let c = 0; c < 4; c++) {
      const from = want[c], o = ((y0 + y) * W) * 4 + c;
      if (!from) { for (let x = 0; x < W; x++) data[o + x * 4] = 255; continue; }
      const q = y * row + from.off;
      for (let x = 0; x < W; x++) { const val = from.type === 1 ? half[d.getUint16(q + x * 2, true)] : from.type === 2 ? d.getFloat32(q + x * 4, true) : d.getUint32(q + x * 4, true); data[o + x * 4] = c === 3 ? val * 255 : toScreen(val); }
    }
  }
  return { w: W, h: H, data, about: [use.others > 0 && use.layer ? `The layer "${use.layer}".` : '', LIGHT].filter(Boolean).join(' ') };
}
function unRle(b, size) {
  const out = new Uint8Array(size);
  for (let p = 0, o = 0; p < b.length && o < size;) { const n = (b[p++] << 24) >> 24; if (n < 0) { out.set(b.subarray(p, p + Math.min(-n, size - o)), o); p -= n; o -= n; } else { out.fill(b[p++], o, o + n + 1); o += n + 1; } }
  return out;
}
export function readHdr(b) {
  let p = 0; const line = () => { let s = ''; while (p < b.length && b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; };
  if (!line().startsWith('#?')) throw new Error('This HDR picture could not be read.');
  let l; while ((l = line())) if (p >= b.length) break;
  const m = /^([-+])Y (\d+) \+X (\d+)$/.exec(line()); if (!m) throw new Error('This HDR picture could not be read. Export it as PNG.');
  const h = +m[2], w = +m[3], data = new Uint8ClampedArray(w * h * 4), row = new Uint8Array(w * 4); roomFor(w, h);
  for (let y = 0; y < h; y++) {
    if (b[p] === 2 && b[p + 1] === 2 && ((b[p + 2] << 8) | b[p + 3]) === w) {
      p += 4; for (let c = 0; c < 4; c++) for (let x = 0; x < w;) { const n = b[p++]; if (n === undefined) return { w, h, data, about: LIGHT }; if (n > 128) { const val = b[p++]; for (let k = 0; k < n - 128 && x < w; k++) row[x++ * 4 + c] = val; } else for (let k = 0; k < n && x < w; k++) row[x++ * 4 + c] = b[p++]; if (!n) break; }
    } else { row.set(b.subarray(p, p + w * 4)); p += w * 4; }
    const to = (m[1] === '-' ? y : h - 1 - y) * w * 4;
    for (let x = 0; x < w; x++) { const f = row[x * 4 + 3] ? 2 ** (row[x * 4 + 3] - 136) : 0; for (let c = 0; c < 3; c++) data[to + x * 4 + c] = toScreen((row[x * 4 + c] ? row[x * 4 + c] + 0.5 : 0) * f); data[to + x * 4 + 3] = 255; }
  }
  return { w, h, data, about: LIGHT };
}
/** Any of them, by its first bytes: { jpeg, turn } for a raw file, { w, h, data } for the rest. */
export async function readRaster(b, ext) {
  if (ext === 'exr') return readExr(b);
  if (ext === 'hdr') return readHdr(b);
  return RAW.includes(ext) ? rawPicture(b) : readTiff(b);
}
