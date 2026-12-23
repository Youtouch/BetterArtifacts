// PNG pictures, written and read with what Node and browsers both have (CompressionStream), so the same code runs in both.

const through = async (bytes, how) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(how)).arrayBuffer());
export const deflate = (bytes) => through(bytes, new CompressionStream('deflate'));
export const inflate = (bytes) => through(bytes, new DecompressionStream('deflate'));
let table;
function crc(b) {
  table ||= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const SIGN = [137, 80, 78, 71, 13, 10, 26, 10];

/** RGBA pixels (straight alpha) as a .png, with their color profile (an ICC file) when they have one of their own. */
export async function encodePng({ width, height, data, icc }) {
  let solid = true;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { solid = false; break; }
  const n = solid ? 3 : 4, row = width * n, raw = new Uint8Array((row + 1) * height);
  let up = new Uint8Array(row), cur = new Uint8Array(row);
  for (let y = 0; y < height; y++) {
    for (let x = 0, s = y * width * 4, d = 0; x < width; x++, s += 4) for (let c = 0; c < n; c++) cur[d++] = data[s + c];
    // each row as the difference from its left or upper neighbor, or as it is, whichever is smallest
    let best = 0, least = Infinity;
    for (let f = 0; f < 3; f++) { let a = 0; for (let i = 0; i < row && a < least; i++) { const v = (cur[i] - (f === 1 ? (i >= n ? cur[i - n] : 0) : f ? up[i] : 0)) & 255; a += v < 128 ? v : 256 - v; } if (a < least) { least = a; best = f; } }
    const at = y * (row + 1);
    raw[at] = best;
    for (let i = 0; i < row; i++) raw[at + 1 + i] = cur[i] - (best === 1 ? (i >= n ? cur[i - n] : 0) : best ? up[i] : 0);
    [up, cur] = [cur, up];
  }
  const packed = await deflate(raw), chunk = (name, body) => {
    const b = new Uint8Array(body.length + 12), v = new DataView(b.buffer);
    v.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) b[4 + i] = name.charCodeAt(i);
    b.set(body, 8); v.setUint32(body.length + 8, crc(b.subarray(4, body.length + 8)));
    return b;
  };
  const head = new Uint8Array(13), hv = new DataView(head.buffer);
  hv.setUint32(0, width); hv.setUint32(4, height); head[8] = 8; head[9] = solid ? 2 : 6;
  const parts = [Uint8Array.from(SIGN), chunk('IHDR', head), ...(icc ? [chunk('iCCP', Uint8Array.of(73, 67, 67, 0, 0, ...await deflate(icc)))] : []), chunk('IDAT', packed), chunk('IEND', new Uint8Array(0))], out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export const isPng = (b) => SIGN.every((v, i) => b[i] === v);
/** Any .png as { width, height, data } in RGBA, 8 bits a color. */
export async function decodePng(b) {
  if (!isPng(b)) throw new Error('not a .png');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), idat = [];
  let W = 0, H = 0, bits = 8, type = 6, lace = 0, colors = null, clear = null;
  for (let at = 8; at + 8 <= b.length;) {
    const n = v.getUint32(at), name = String.fromCharCode(...b.subarray(at + 4, at + 8)), d = b.subarray(at + 8, at + 8 + n);
    if (name === 'IHDR') { W = v.getUint32(at + 8); H = v.getUint32(at + 12); [bits, type] = [d[8], d[9]]; lace = d[12]; }
    else if (name === 'PLTE') colors = d; else if (name === 'tRNS') clear = d; else if (name === 'IDAT') idat.push(d); else if (name === 'IEND') break;
    at += n + 12;
  }
  const chans = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!W || !H || !chans || !idat.length) throw new Error('this .png is damaged');
  const all = new Uint8Array(idat.reduce((a, x) => a + x.length, 0)); let k = 0;
  for (const x of idat) { all.set(x, k); k += x.length; }
  const raw = await inflate(all), out = new Uint8ClampedArray(W * H * 4), bpp = Math.max(1, (chans * bits) >> 3), top = (1 << Math.min(bits, 8)) - 1;
  const key = clear && type !== 3 ? Array.from({ length: chans }, (_, i) => (clear[i * 2] << 8) | clear[i * 2 + 1]) : null;
  let at = 0;
  for (const [x0, y0, dx, dy] of lace ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]]) {
    const w = Math.ceil((W - x0) / dx), h = Math.ceil((H - y0) / dy), row = Math.ceil((w * chans * bits) / 8);
    if (w <= 0 || h <= 0) continue;
    let up = new Uint8Array(row);
    for (let y = 0; y < h; y++) {
      const f = raw[at++], cur = raw.subarray(at, at += row);
      if (cur.length < row) throw new Error('this .png is cut short');
      for (let i = 0; i < row; i++) {
        const a = i >= bpp ? cur[i - bpp] : 0, u = up[i], c = i >= bpp ? up[i - bpp] : 0;
        if (f === 1) cur[i] += a; else if (f === 2) cur[i] += u; else if (f === 3) cur[i] += (a + u) >> 1;
        else if (f === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); cur[i] += pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      }
      if (bits === 8 && (type === 6 || (type === 2 && !key))) { // the usual kinds, the quick way
        for (let x = 0, i = 0; x < w; x++, i += chans) { const o = ((y0 + y * dy) * W + x0 + x * dx) * 4; out[o] = cur[i]; out[o + 1] = cur[i + 1]; out[o + 2] = cur[i + 2]; out[o + 3] = type === 6 ? cur[i + 3] : 255; }
        up = cur;
        continue;
      }
      const at8 = (i) => (bits === 8 ? cur[i] : bits === 16 ? (cur[i * 2] << 8) | cur[i * 2 + 1] : (cur[(i * bits) >> 3] >> (8 - bits - ((i * bits) & 7))) & top);
      for (let x = 0; x < w; x++) {
        const o = ((y0 + y * dy) * W + x0 + x * dx) * 4, s = Array.from({ length: chans }, (_, c) => at8(x * chans + c)), full = (q) => (bits === 16 ? q >> 8 : (q * 255) / top);
        if (type === 3) { const i = s[0]; out[o] = colors?.[i * 3] ?? 0; out[o + 1] = colors?.[i * 3 + 1] ?? 0; out[o + 2] = colors?.[i * 3 + 2] ?? 0; out[o + 3] = clear?.[i] ?? 255; continue; }
        const g = type === 0 || type === 4;
        for (let c = 0; c < 3; c++) out[o + c] = full(s[g ? 0 : c]);
        out[o + 3] = type === 4 ? full(s[1]) : type === 6 ? full(s[3]) : key && key.every((q, i) => q === s[i]) ? 0 : 255;
      }
      up = cur;
    }
  }
  return { width: W, height: H, data: out };
}
