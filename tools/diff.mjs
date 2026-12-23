// Compares two .png files with the page's own code (kit/review-kit.js, diffPictures), for pictures that stay beside the page: opened from disk, a
// browser won't let the page read those, so what changed is worked out when the page is built and written into it.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../kit/review-kit.js'), 'utf8');
export const diffPictures = new Function(kit.slice(kit.indexOf('/*<diff>*/'), kit.indexOf('/*</diff>*/')) + '\nreturn diffPictures;')();

/** A .png as { w, h, data } in RGBA, or null when it isn't one or is interlaced (nothing a browser or a test saves). */
export function readPng(b) {
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) return null;
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), depth = b[24], type = b[25], parts = [];
  if (b[28] || !w || !h || w * h > 1e8) return null;
  let pal = null, clear = null;
  for (let i = 8; i + 8 <= b.length;) {
    const len = b.readUInt32BE(i), k = b.toString('latin1', i + 4, i + 8), d = b.subarray(i + 8, i + 8 + len);
    if (k === 'IDAT') parts.push(d); else if (k === 'PLTE') pal = d; else if (k === 'tRNS') clear = d; else if (k === 'IEND') break;
    i += 12 + len;
  }
  const n = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], bits = n * depth, line = Math.ceil((w * bits) / 8), bpp = Math.max(1, bits >> 3), raw = inflateSync(Buffer.concat(parts));
  if (!n || raw.length < (line + 1) * h) return null;
  const out = new Uint8ClampedArray(w * h * 4), wide = depth === 16 ? 2 : 1, clr = clear && type !== 3 ? [0, 2, 4].map((k) => (k + 1 < clear.length ? clear.readUInt16BE(k) : -1)) : null;
  let prev = new Uint8Array(line);
  for (let y = 0, at = 0; y < h; y++) {
    const f = raw[at++], cur = raw.subarray(at, at + line);
    at += line;
    if (f) for (let i = 0; i < line; i++) {
      const l = i >= bpp ? cur[i - bpp] : 0, u = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      if (f === 1) cur[i] += l; else if (f === 2) cur[i] += u; else if (f === 3) cur[i] += (l + u) >> 1;
      else { const p = l + u - c, pa = Math.abs(p - l), pb = Math.abs(p - u), pc = Math.abs(p - c); cur[i] += pa <= pb && pa <= pc ? l : pb <= pc ? u : c; }
    }
    prev = cur;
    for (let x = 0, o = y * w * 4; x < w; x++, o += 4) {
      if (depth < 8) { // several pixels in a byte: grey or a palette
        const v = (cur[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
        if (type === 3) { out[o] = pal[v * 3]; out[o + 1] = pal[v * 3 + 1]; out[o + 2] = pal[v * 3 + 2]; out[o + 3] = clear?.[v] ?? 255; }
        else { out[o] = out[o + 1] = out[o + 2] = (v * 255) / ((1 << depth) - 1); out[o + 3] = clr && clr[0] === v ? 0 : 255; }
        continue;
      }
      const i = x * n * wide, v = (k) => cur[i + k * wide], full = (k) => (wide === 2 ? cur[i + k * 2] * 256 + cur[i + k * 2 + 1] : cur[i + k]);
      if (type === 3) { const q = cur[i]; out[o] = pal[q * 3]; out[o + 1] = pal[q * 3 + 1]; out[o + 2] = pal[q * 3 + 2]; out[o + 3] = clear?.[q] ?? 255; }
      else if (n < 3) { out[o] = out[o + 1] = out[o + 2] = v(0); out[o + 3] = n === 2 ? v(1) : clr && clr[0] === full(0) ? 0 : 255; }
      else { out[o] = v(0); out[o + 1] = v(1); out[o + 2] = v(2); out[o + 3] = n === 4 ? v(3) : clr && [0, 1, 2].every((k) => clr[k] === full(k)) ? 0 : 255; }
    }
  }
  return { w, h, data: out };
}
/** What changed between two .png files: { boxes, share, … }, or null when one can't be read here. */
export function diffFiles(before, after) {
  let a, b;
  try { [a, b] = [before, after].map((f) => readPng(readFileSync(f))); } catch { return null; }
  if (!a || !b) return null;
  const w = Math.max(a.w, b.w);
  const rows = (k, y, n) => {
    const p = k ? b : a, out = new Uint8ClampedArray(w * n * 4);
    for (let r = Math.max(0, y); r < Math.min(p.h, y + n); r++) out.set(p.data.subarray(r * p.w * 4, (r + 1) * p.w * 4), (r - y) * w * 4);
    return out;
  };
  const it = diffPictures({ w, ha: a.h, hb: b.h, rows });
  for (let s = it.next(); ; s = it.next()) if (s.done) return s.value;
}
