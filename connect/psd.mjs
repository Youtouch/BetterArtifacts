// Photoshop files (.psd), written and read in plain JavaScript: RGB with layers, groups and a merged picture. It writes 8 bits a
// channel and reads 16 too, as 8: a page shows no more.
// Follows Adobe's own description of the format: https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/
// A layer is { name, x, y, width, height, data (RGBA, straight alpha), hidden, opacity (0 to 1), blend, color } and a group
// { name, children, hidden, open, color }. Lists run from the bottom of the picture up, as the file does.

import { inflate } from './png.mjs';
const LABEL = { red: 1, orange: 2, yellow: 3, green: 4, blue: 5, violet: 6, gray: 7 }; // the color tag beside a layer's name
const isGroup = (l) => Array.isArray(l.children);

/** PackBits: a run of the same byte is two bytes, anything else is copied with its length in front. */
function pack(row, out) {
  const n = row.length;
  for (let i = 0; i < n;) {
    let r = 1;
    while (i + r < n && r < 128 && row[i + r] === row[i]) r++;
    if (r > 1) { out.byte(257 - r); out.byte(row[i]); i += r; continue; }
    let j = i + 1;
    while (j < n && j - i < 128 && !(row[j] === row[j + 1] && row[j] === row[j + 2])) j++;
    out.byte(j - i - 1); out.copy(row.subarray(i, j)); i = j;
  }
}
function unpack(src, at, end, out, to, n) {
  const stop = to + n;
  while (at < end && to < stop) {
    const c = src[at++];
    if (c < 128) for (let k = 0; k <= c && to < stop; k++) out[to++] = src[at++];
    else if (c > 128) { const v = src[at++]; for (let k = 0; k < 257 - c && to < stop; k++) out[to++] = v; }
  }
}
class Out { // bytes that grow; numbers are big-endian
  constructor(n = 1 << 16) { this.b = new Uint8Array(n); this.n = 0; }
  room(k) { if (this.n + k > this.b.length) { const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); b.set(this.b.subarray(0, this.n)); this.b = b; } }
  byte(v) { this.room(1); this.b[this.n++] = v; }
  u2(v) { this.byte((v >> 8) & 255); this.byte(v & 255); }
  u4(v) { this.u2((v >>> 16) & 65535); this.u2(v & 65535); }
  copy(a) { this.room(a.length); this.b.set(a, this.n); this.n += a.length; }
  text(s) { for (const c of s) this.byte(c.charCodeAt(0)); }
  unicode(s) { this.u4(s.length); for (let i = 0; i < s.length; i++) this.u2(s.charCodeAt(i)); }
  put4(at, v) { this.b[at] = v >>> 24; this.b[at + 1] = v >>> 16; this.b[at + 2] = v >>> 8; this.b[at + 3] = v; }
  put2(at, v) { this.b[at] = v >> 8; this.b[at + 1] = v; }
  sized(fn, pad = 1) { const at = this.n; this.u4(0); fn(); while ((this.n - at - 4) % pad) this.byte(0); this.put4(at, this.n - at - 4); }
  done() { return this.b.slice(0, this.n); }
}
function plane(o, data, w, h, ch, row) { // one channel's rows, packed, after the table with each row's length
  const at = o.n;
  for (let y = 0; y < h; y++) o.u2(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0, p = y * w * 4 + ch; x < w; x++, p += 4) row[x] = data[p];
    const from = o.n;
    pack(row, o);
    o.put2(at + y * 2, o.n - from);
  }
}
// A name's old field holds 255 plain letters at most; the real one is in "luni". Cut between letters, never inside one.
const cut = (s, n) => { s = String(s || 'Layer').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() || 'Layer'; return s.length <= n ? s : s.slice(0, n - 1).replace(/[\ud800-\udbff]$/, '').trimEnd() + '…'; };

/** One layer over a picture of RGBA pixels, both with straight alpha. */
export function over(to, W, H, l) {
  const a0 = l.opacity ?? 1, x0 = Math.max(0, l.x), x1 = Math.min(W, l.x + l.width), y0 = Math.max(0, l.y), y1 = Math.min(H, l.y + l.height);
  for (let y = y0; y < y1; y++) for (let x = x0, s = ((y - l.y) * l.width + x0 - l.x) * 4, d = (y * W + x0) * 4; x < x1; x++, s += 4, d += 4) {
    const a = (l.data[s + 3] / 255) * a0;
    if (!a) continue;
    if (a === 1) { to[d] = l.data[s]; to[d + 1] = l.data[s + 1]; to[d + 2] = l.data[s + 2]; to[d + 3] = 255; continue; }
    const b = to[d + 3] / 255, r = a + b * (1 - a);
    for (let c = 0; c < 3; c++) to[d + c] = Math.round((l.data[s + c] * a + to[d + c] * b * (1 - a)) / r);
    to[d + 3] = Math.round(r * 255);
  }
}
export function flatten(width, height, layers, to = new Uint8ClampedArray(width * height * 4)) {
  for (const l of layers) if (!l.hidden) isGroup(l) ? flatten(width, height, l.children, to) : l.width && over(to, width, height, l);
  return to;
}

/** The file's bytes for { width, height, layers }. The merged picture, which previews and simple readers show, is worked out here. */
export function writePsd({ width, height, layers }) {
  if (!(width > 0 && height > 0)) throw new Error('the picture has no size');
  if (width > 30000 || height > 30000) throw new Error(`${width}×${height}: a .psd holds at most 30000 pixels a side`);
  const merged = flatten(width, height, layers);
  let clear = false;
  for (let i = 3; i < merged.length; i += 4) if (merged[i] < 255) { clear = true; break; }
  // a group is two records: a hidden end mark below its layers, and its own name above them
  const flat = [];
  const add = (list) => { for (const l of list) if (isGroup(l)) { flat.push({ end: true, name: '</Layer group>' }); add(l.children); flat.push({ ...l, group: l.open ? 1 : 2 }); } else flat.push(l); };
  add(layers);
  const o = new Out(width * height + 65536);
  o.text('8BPS'); o.u2(1); o.u4(0); o.u2(0); o.u2(clear ? 4 : 3); o.u4(height); o.u4(width); o.u2(8); o.u2(3);
  o.u4(0); // no color table
  o.sized(() => {
    const res = (id, fn) => { o.text('8BIM'); o.u2(id); o.u2(0); const at = o.n; o.u4(0); fn(); o.put4(at, o.n - at - 4); if ((o.n - at) % 2) o.byte(0); };
    res(1005, () => { for (let i = 0; i < 2; i++) { o.u4(72 << 16); o.u2(1); o.u2(1); } }); // 72 pixels an inch
    res(1057, () => { o.u4(1); o.byte(1); o.unicode('BetterArtifacts'); o.unicode('BetterArtifacts'); o.u4(1); }); // the merged picture is a real one
  });
  o.sized(() => { // layers and masks
    if (flat.length) {
      o.sized(() => {
        o.u2((clear ? -flat.length : flat.length) & 65535); // below zero: the merged picture's fourth channel is its transparency
        const row = {}, planes = [];
        for (const l of flat) {
          const px = !l.end && !l.group, w = px ? l.width : 0, h = px ? l.height : 0, x = px ? l.x : 0, y = px ? l.y : 0;
          const body = new Out(px ? w * h + 1024 : 16), sizes = [];
          for (const ch of [3, 0, 1, 2]) { // transparency first, as Photoshop writes it
            const at = body.n;
            body.u2(w && h ? 1 : 0);
            if (w && h) plane(body, l.data, w, h, ch, row[w] ||= new Uint8Array(w));
            sizes.push(body.n - at);
          }
          planes.push(body);
          for (const v of [y, x, y + h, x + w]) o.u4(v >>> 0);
          o.u2(4);
          [65535, 0, 1, 2].forEach((id, i) => { o.u2(id); o.u4(sizes[i]); });
          o.text('8BIM'); o.text(l.blend || 'norm');
          o.byte(Math.round((l.opacity ?? 1) * 255)); o.byte(0); o.byte((l.hidden ? 2 : 0) | 8 | (px ? 0 : 16)); o.byte(0);
          o.sized(() => {
            o.u4(0); // no mask
            o.sized(() => { for (let i = 0; i < 5; i++) { o.u4(65535); o.u4(65535); } }); // blends over the full range
            const name = cut(l.name, 250), plain = name.replace(/[^\x20-\x7e]/g, '?').slice(0, 250);
            o.byte(plain.length); o.text(plain);
            for (let i = plain.length + 1; i % 4; i++) o.byte(0);
            const extra = (key, fn) => { o.text('8BIM'); o.text(key); o.sized(fn, 4); };
            extra('luni', () => o.unicode(name));
            if (l.end || l.group) extra('lsct', () => { o.u4(l.end ? 3 : l.group); if (l.group) { o.text('8BIM'); o.text(l.blend || 'norm'); } });
            if (LABEL[l.color]) extra('lclr', () => { o.u2(LABEL[l.color]); o.u2(0); o.u4(0); });
          });
        }
        for (const p of planes) o.copy(p.b.subarray(0, p.n));
      }, 4);
      o.u4(0); // no mask over the whole picture
    }
  });
  // The merged picture: transparent parts are blended with white, as Photoshop does
  o.u2(1);
  const table = o.n, row = new Uint8Array(width), chans = clear ? 4 : 3;
  for (let i = 0; i < height * chans; i++) o.u2(0);
  for (let c = 0; c < chans; c++) for (let y = 0; y < height; y++) {
    for (let x = 0, p = y * width * 4; x < width; x++, p += 4) row[x] = c === 3 ? merged[p + 3] : clear ? Math.round(255 + ((merged[p + c] - 255) * merged[p + 3]) / 255) : merged[p + c];
    const from = o.n;
    pack(row, o);
    o.put2(table + (c * height + y) * 2, o.n - from);
  }
  return o.done();
}

// Blocks in a layer that mean it isn't just pixels: Photoshop works these out itself, so a reader without them must say so
const NEEDS = { lfx2: 'layer effects', lrFX: 'layer effects', ...Object.fromEntries('levl curv hue hue2 blnc brit CgEd mixr nvrt post thrs selc grdm phfl expA vibA clrL blwh'.split(' ').map((k) => [k, 'adjustment layers'])) };
export const isPsd = (b) => b[0] === 0x38 && b[1] === 0x42 && b[2] === 0x50 && b[3] === 0x53;
/**
 * A .psd as { width, height, merged, real, layers }: `merged` the picture as the app saw it ({ width, height, data } in RGBA; `real` false when the
 * app saved the file without one), `icc` its color profile, `layers` as writePsd takes them, with `needs` where a layer has more to it than pixels.
 */
/** The same with layers that are zipped, as Photoshop keeps them at 16 bits a channel. */
export async function openPsd(b, options) {
  const zipped = new Map(), first = readPsd(b, { ...options, zipped });
  if (!zipped.size) return first;
  for (const [at, end] of zipped) try { zipped.set(at, await inflate(b.subarray(at, end))); } catch { throw new Error('this .psd is damaged or cut short'); }
  return readPsd(b, { ...options, zipped });
}
export function readPsd(b, options) {
  if (!isPsd(b)) throw new Error('not a .psd');
  try { return parse(b, options); } catch (e) { throw e instanceof RangeError ? new Error('this .psd is damaged or cut short') : e; }
}
function parse(b, { layers: want = true, zipped } = {}) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u4 = (p) => v.getUint32(p), text = (p, n) => String.fromCharCode(...b.subarray(p, p + n));
  if (v.getUint16(4) !== 1) throw new Error('a .psb (large document) can\'t be read here: save it as .psd');
  const chans = v.getUint16(12), H = u4(14), W = u4(18), depth = v.getUint16(22), mode = v.getUint16(24);
  if (mode !== 3 && mode !== 1) throw new Error(`${{ 0: 'a bitmap', 2: 'an indexed', 4: 'a CMYK', 7: 'a multichannel', 8: 'a duotone', 9: 'a Lab' }[mode] || 'this'} document can't be read here: choose Image > Mode > RGB Color and save it again, or export a .png`);
  if (depth !== 8 && depth !== 16) throw new Error(`${depth} bits a channel can't be read here: choose Image > Mode > 8 Bits/Channel and save a copy, or export a .png`);
  const colors = mode === 3 ? 3 : 1, deep = depth / 8;
  let at = 26;
  at += 4 + u4(at);
  let real = true, icc = null;
  for (let p = at + 4, end = at + 4 + u4(at); p + 11 < end;) { // the image resources: whether the merged picture is a real one, and the color profile
    const id = v.getUint16(p + 4), name = (b[p + 6] + 2) & ~1, n = u4(p + 6 + name), d = p + 10 + name;
    if (id === 1057) real = b[d + 4] !== 0; else if (id === 1039 && n > 128) icc = b.slice(d, d + n);
    p = d + ((n + 1) & ~1);
  }
  at += 4 + u4(at);
  const after = at + 4 + u4(at), out = [];
  let clearMerged = false;
  let list = u4(at) && u4(at + 4) ? at + 8 : 0;
  if (!list && u4(at) > 12) for (let p = at + 12 + u4(at + 8); p + 12 < after && /^8B(IM|64)$/.test(text(p, 4));) { // at 16 bits the layers are in a block of their own
    if (text(p + 4, 4) === 'Lr16') { list = p + 12; break; }
    p += 12 + ((u4(p + 8) + 3) & ~3);
  }
  if (list) {
    let p = list, n = v.getInt16(p);
    clearMerged = n < 0; n = Math.abs(n); p += 2;
    const recs = [];
    for (let i = 0; want && i < n; i++) {
      const [y, x, y1, x1] = [0, 4, 8, 12].map((k) => v.getInt32(p + k)), l = { name: '', x, y, width: Math.max(0, x1 - x), height: Math.max(0, y1 - y), planes: [], needs: [] };
      const cn = v.getUint16(p + 16); p += 18;
      for (let c = 0; c < cn; c++, p += 6) l.planes.push([v.getInt16(p), u4(p + 2)]);
      l.blend = text(p + 4, 4); l.opacity = b[p + 8] / 255; l.clip = b[p + 9] === 1; l.hidden = !!(b[p + 10] & 2);
      const end = p + 16 + u4(p + 12); p += 16;
      if (u4(p) >= 18) { const [my, mx, my1, mx1] = [4, 8, 12, 16].map((k) => v.getInt32(p + k)); l.mask = { x: mx, y: my, width: mx1 - mx, height: my1 - my, out: b[p + 20], off: !!(b[p + 21] & 2) }; if (b[p + 21] & 16) l.needs.push('soft masks'); }
      p += 4 + u4(p); p += 4 + u4(p);
      const len = b[p]; l.name = new TextDecoder('latin1').decode(b.subarray(p + 1, p + 1 + len)); p += (len + 4) & ~3;
      while (p + 12 <= end) {
        const key = text(p + 4, 4), size = u4(p + 8), d = p + 12;
        if (key === 'luni') { l.name = ''; for (let k = 0; k < u4(d); k++) { const c = v.getUint16(d + 4 + k * 2); if (c) l.name += String.fromCharCode(c); } }
        else if (key === 'lsct' || key === 'lsdk') { l.section = u4(d); if (size >= 12) l.blend = text(d + 8, 4); }
        else if (key === 'iOpa') l.fill = b[d] / 255;
        else if (key === 'vmsk' || key === 'vsms') l.vector = !(u4(d + 4) & 4);
        else if (key === 'SoCo' || key === 'GdFl' || key === 'PtFl') l.filled = true;
        else if (key === 'artb') l.needs.push('artboards');
        else if (key === 'knko') { if (b[d]) l.needs.push('knockout'); }
        else if (key === 'clbl') { if (!b[d]) l.needs.push('unusual clipping'); }
        else if (key === 'lfx2' ? /enab/.test(text(d, Math.min(size, 60000))) : NEEDS[key]) l.needs.push(NEEDS[key]);
        if (key === 'iOpa' && b[d] < 255 && !/norm|mul |scrn|dark|lite/.test(l.blend)) l.needs.push('fill opacity');
        p = d + size; while (p < end && size % 2 && b[p] !== 0x38) p++; // some writers pad, some don't
        if (p + 12 <= end && text(p, 4) !== '8BIM' && text(p, 4) !== '8B64') p = (p + 3) & ~3;
      }
      if (l.vector && !l.filled) l.needs.push('vector masks'); // a shape's own pixels are already cut out, a picture's aren't
      p = end; recs.push(l);
    }
    for (const l of recs) {
      const px = l.width * l.height, data = new Uint8ClampedArray(px * 4);
      if (px > 4e8) throw new Error(`the layer "${l.name}" is too big to read here`);
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
      let mask = null;
      for (const [id, n] of l.planes) {
        const isMask = id === -2, w = isMask ? l.mask?.width : l.width, h = isMask ? l.mask?.height : l.height, how = n >= 2 ? v.getUint16(p) : 0;
        if (n > 2 && w > 0 && h > 0 && (id >= -1 && id < colors || isMask)) {
          if (how > 1 && (!zipped || how > 3)) throw new Error(`the layer "${l.name}" is packed in a way that can't be read here: save the file again from Photoshop, or export a .png`);
          const open = how > 1 && zipped.get(p + 2);
          if (how > 1 && !open?.length || typeof open === 'number') { zipped.set(p + 2, p + n); p += n; continue; } // openPsd opens it and comes back
          const one = how > 1 ? unzipped(open, w, h, deep, how === 3) : channel(b, p + 2, w, h, how, p + n, deep);
          if (isMask) mask = one;
          else for (let i = 0, d = id === -1 ? 3 : id; i < px; i++, d += 4) { data[d] = one[i]; if (id === 0 && colors === 1) data[d + 1] = data[d + 2] = one[i]; }
        }
        p += n;
      }
      if (l.mask && !l.mask.off && l.section) l.cover = { ...l.mask, data: mask }; // a group's: for whoever puts it together
      else if (l.mask && !l.mask.off && (mask || l.planes.some(([id]) => id === -2))) for (let y = 0; y < l.height; y++) for (let x = 0; x < l.width; x++) {
        const mx = x + l.x - l.mask.x, my = y + l.y - l.mask.y, m = mask && mx >= 0 && my >= 0 && mx < l.mask.width && my < l.mask.height ? mask[my * l.mask.width + mx] : l.mask.out;
        if (m < 255) data[(y * l.width + x) * 4 + 3] *= m / 255;
      }
      l.data = data;
    }
    const stack = [out]; // from the bottom up: an end mark opens a list, the group's own record closes it
    for (const l of recs) {
      const plain = { name: l.name, hidden: l.hidden, opacity: l.opacity * (l.fill ?? 1), blend: l.blend, ...(l.clip ? { clip: true } : {}), ...(l.needs.length ? { needs: [...new Set(l.needs)] } : {}) };
      if (l.section === 3) stack.push([]);
      else if (l.section === 1 || l.section === 2) { const children = stack.length > 1 ? stack.pop() : []; stack.at(-1).push({ ...plain, ...(l.cover ? { cover: l.cover } : {}), open: l.section === 1, children }); }
      else stack.at(-1).push({ ...plain, x: l.x, y: l.y, width: l.width, height: l.height, data: l.data });
    }
    while (stack.length > 1) { const rest = stack.pop(); stack.at(-1).push(...rest); }
  }
  const merged = new Uint8ClampedArray(W * H * 4), how = v.getUint16(after), n = clearMerged && chans > colors ? colors + 1 : colors;
  if (how > 1) throw new Error('the merged picture is packed in a way that can\'t be read here: export a .png');
  for (let i = 3; i < merged.length; i += 4) merged[i] = 255;
  let p = after + 2 + (how ? H * chans * 2 : 0);
  for (let c = 0; c < n; c++) {
    const row = W * deep, all = new Uint8Array(row * H);
    if (!how) all.set(b.subarray(p + c * row * H, p + (c + 1) * row * H));
    else for (let y = 0; y < H; y++) { const len = v.getUint16(after + 2 + (c * H + y) * 2); unpack(b, p, p + len, all, y * row, row); p += len; }
    const one = to8(all, deep);
    const d0 = c === colors ? 3 : c;
    for (let i = 0, d = d0; i < one.length; i++, d += 4) { merged[d] = one[i]; if (c === 0 && colors === 1) merged[d + 1] = merged[d + 2] = one[i]; }
  }
  if (n > colors) for (let i = 0; i < merged.length; i += 4) { const a = merged[i + 3] / 255; if (a && a < 1) for (let c = 0; c < 3; c++) merged[i + c] = 255 + (merged[i + c] - 255) / a; } // take the white back out
  return { width: W, height: H, real, icc: mode === 3 ? icc : null, merged: { width: W, height: H, data: merged }, layers: out };
}
function channel(b, p, w, h, how, end, deep) {
  const row = w * deep, out = new Uint8Array(row * h);
  if (!how) { out.set(b.subarray(p, p + row * h)); return to8(out, deep); }
  for (let y = 0, q = p + h * 2; y < h; y++) { const n = (b[p + y * 2] << 8) | b[p + y * 2 + 1]; unpack(b, q, Math.min(end, q + n), out, y * row, row); q += n; }
  return to8(out, deep);
}
function unzipped(src, w, h, deep, steps) { // with steps, each value is what it adds to the one before it in the row
  const out = new Uint8Array(w * h * deep);
  out.set(src.subarray(0, out.length));
  if (steps) for (let y = 0; y < h; y++) for (let x = 1, i = (y * w + 1) * deep; x < w; x++, i += deep) {
    if (deep === 1) { out[i] += out[i - 1]; continue; }
    const v = ((out[i] << 8) | out[i + 1]) + ((out[i - 2] << 8) | out[i - 1]); out[i] = v >> 8; out[i + 1] = v;
  }
  return to8(out, deep);
}
function to8(all, deep) {
  if (deep === 1) return all;
  const out = new Uint8Array(all.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(((all[i * 2] << 8) | all[i * 2 + 1]) / 257);
  return out;
}
