// Just enough PNG to compare two screenshots: read one into pixels, write one back, and say how much differs and where.
// Nothing to install: Node has the compression, the rest is https://www.w3.org/TR/png-3/ .
import { inflateSync, deflateSync } from 'node:zlib';

const SIGN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
export const isPng = (b) => b.length > 24 && b.subarray(0, 8).equals(SIGN);
/** The pixels of a PNG as { w, h, data } with four bytes each (red, green, blue, alpha), or null for one it doesn't read. */
export function readPng(b, most = 64e6) {
  if (!isPng(b)) return null;
  let w = 0, h = 0, depth = 0, type = 0, laced = 0, pal = null, trns = null;
  const idat = [];
  for (let i = 8; i + 8 <= b.length;) {
    const n = b.readUInt32BE(i), k = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n);
    if (k === 'IHDR') { if (d.length < 13) return null; w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; laced = d[12]; }
    else if (k === 'PLTE') pal = d; else if (k === 'tRNS') trns = d; else if (k === 'IDAT') idat.push(d); else if (k === 'IEND') break;
    i += n + 12;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!w || !h || !ch || laced || w * h > most) return null; // interlaced screenshots don't happen
  const bits = ch * depth, row = Math.ceil((w * bits) / 8), bpp = Math.max(1, bits >> 3), out = Buffer.alloc(w * h * 4);
  let raw;
  try { raw = inflateSync(Buffer.concat(idat), { maxOutputLength: (row + 1) * h + 1024 }); } catch { return null; }
  if (raw.length < (row + 1) * h) return null;
  let prev = Buffer.alloc(row);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], l = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    if (f === 1) for (let i = bpp; i < row; i++) l[i] += l[i - bpp];
    else if (f === 2) for (let i = 0; i < row; i++) l[i] += prev[i];
    else if (f === 3) for (let i = 0; i < row; i++) l[i] += ((i >= bpp ? l[i - bpp] : 0) + prev[i]) >> 1;
    else if (f === 4) for (let i = 0; i < row; i++) {
      const a = i >= bpp ? l[i - bpp] : 0, u = prev[i], c = i >= bpp ? prev[i - bpp] : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
      l[i] += pa <= pb && pa <= pc ? a : pb <= pc ? u : c;
    } else if (f) return null;
    prev = l;
    const at = (x) => { if (depth === 8) return l[x]; if (depth === 16) return l[x * 2]; const s = 8 - depth - ((x * depth) & 7); return (l[(x * depth) >> 3] >> s) & ((1 << depth) - 1); };
    const max = depth >= 8 ? 255 : (1 << depth) - 1, key = trns && type !== 3 ? (i) => trns[i * 2 + (depth === 16 ? 0 : 1)] : null;
    for (let x = 0, o = y * w * 4; x < w; x++, o += 4) {
      if (type === 6) { out[o] = at(x * 4); out[o + 1] = at(x * 4 + 1); out[o + 2] = at(x * 4 + 2); out[o + 3] = at(x * 4 + 3); }
      else if (type === 2) { const r = at(x * 3), g = at(x * 3 + 1), u = at(x * 3 + 2); out[o] = r; out[o + 1] = g; out[o + 2] = u; out[o + 3] = key && r === key(0) && g === key(1) && u === key(2) ? 0 : 255; }
      else if (type === 3) { const p = at(x); out[o] = pal?.[p * 3] ?? 0; out[o + 1] = pal?.[p * 3 + 1] ?? 0; out[o + 2] = pal?.[p * 3 + 2] ?? 0; out[o + 3] = trns && p < trns.length ? trns[p] : 255; }
      else { const v = at(x * ch), g = max === 255 ? v : Math.round((v * 255) / max); out[o] = out[o + 1] = out[o + 2] = g; out[o + 3] = type === 4 ? at(x * 2 + 1) : key && v === key(0) ? 0 : 255; }
    }
  }
  return { w, h, data: out };
}
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function writePng({ w, h, data }) {
  const raw = Buffer.alloc((w * 4 + 1) * h), head = Buffer.alloc(13);
  for (let y = 0; y < h; y++) data.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const chunk = (type, d) => { const b = Buffer.concat([Buffer.from(type), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([SIGN, chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function cropPng(p, x, y, w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let r = 0; r < h; r++) p.data.copy(data, r * w * 4, ((y + r) * p.w + x) * 4, ((y + r) * p.w + x + w) * 4);
  return { w, h, data };
}
/** How two pictures (as readPng gives them) differ: the share of pixels, and the box around them as [x, y, w, h]; null when none do.
 * Pixels only one of the two has count as different. Two see-through pixels are the same whatever color hides in them. */
export function pngDiff(a, b) {
  const w = Math.max(a.w, b.w), h = Math.max(a.h, b.h);
  let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  if (a.w === b.w && a.h === b.h && a.data.equals(b.data)) return null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < a.w && x < b.w && y < a.h && y < b.h) {
      const i = (y * a.w + x) * 4, j = (y * b.w + x) * 4;
      if (a.data.readUInt32LE(i) === b.data.readUInt32LE(j) || (!a.data[i + 3] && !b.data[j + 3])) continue;
    }
    n++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return n ? { share: n / (w * h), box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1] } : null;
}
