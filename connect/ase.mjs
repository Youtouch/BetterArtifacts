// Aseprite's own files (.aseprite, .ase), read in plain JavaScript: every frame as it shows, how long it stays, and the tags.
// The format is public: https://github.com/aseprite/aseprite/blob/main/docs/ase-file-specs.md
import { inflate } from './png.mjs';
import { mix } from './blend.mjs';

const MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'dodge', 'burn', 'hard', 'soft', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'add', 'subtract', 'divide'];
const WAYS = ['forward', 'reverse', 'pingpong', 'pingpong_reverse'];
export const isAse = (b) => b.length > 128 && b[4] === 0xe0 && b[5] === 0xa5;

/** { width, height, frames: [{ ms, data (RGBA) }], tags: [{ name, from, to, way }], layers: [{ name, visible }] } */
export async function readAse(b) {
  if (!isAse(b)) throw new Error('not an Aseprite file');
  try { return await parse(b); } catch (e) { throw e instanceof RangeError || e instanceof TypeError ? new Error('this Aseprite file is damaged or cut short') : e; }
}
async function parse(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u2 = (p) => v.getUint16(p, true), i2 = (p) => v.getInt16(p, true), u4 = (p) => v.getUint32(p, true);
  const text = (p) => new TextDecoder().decode(b.subarray(p + 2, p + 2 + u2(p)));
  const count = u2(6), W = u2(8), H = u2(10), bits = u2(12), flags = u4(14), speed = u2(18), clear = b[28], size = bits >> 3;
  if (![8, 16, 32].includes(bits)) throw new Error(`${bits} bits a pixel: not a kind of sprite this knows`);
  const colors = Array.from({ length: 256 }, () => [0, 0, 0, 255]), layers = [], tags = [], sets = new Map(), cels = [];
  // pixels of any kind as RGBA; in an indexed sprite one color stands for nothing, except on the background layer
  const rgba = (px, n, background) => {
    const out = new Uint8ClampedArray(n * 4);
    for (let i = 0, d = 0; i < n; i++, d += 4) {
      if (bits === 32) { out[d] = px[d]; out[d + 1] = px[d + 1]; out[d + 2] = px[d + 2]; out[d + 3] = px[d + 3]; }
      else if (bits === 16) { out[d] = out[d + 1] = out[d + 2] = px[i * 2]; out[d + 3] = px[i * 2 + 1]; }
      else if (px[i] !== clear || background) { const c = colors[px[i]]; out[d] = c[0]; out[d + 1] = c[1]; out[d + 2] = c[2]; out[d + 3] = c[3]; }
    }
    return out;
  };
  const frames = [];
  let at = 128, newColors = false;
  for (let f = 0; f < count; f++) {
    if (at + 16 > b.length || u2(at + 4) !== 0xf1fa) throw new Error('this Aseprite file is damaged or cut short');
    const next = at + u4(at), chunks = u4(at + 12) || u2(at + 6);
    frames.push({ ms: u2(at + 8) || speed || 100, cels: [] });
    let p = at + 16;
    for (let c = 0; c < chunks && p + 6 <= next; c++) {
      const len = u4(p), kind = u2(p + 4), d = p + 6, end = p + len;
      if (kind === 0x2004) {
        const l = { visible: !!(u2(d) & 1), background: !!(u2(d) & 8), reference: !!(u2(d) & 64), group: u2(d + 2) === 1, level: u2(d + 4), mode: MODES[u2(d + 10)] || 'normal', opacity: flags & 1 ? b[d + 12] / 255 : 1, name: text(d + 16) };
        if (u2(d + 2) === 2) l.set = u4(d + 18 + u2(d + 16));
        let up = layers.length - 1; // the group it's in is the last one above it a step further out
        while (up >= 0 && layers[up].level >= l.level) up--;
        l.parent = l.level ? up : -1;
        layers.push(l);
      } else if (kind === 0x2005) {
        const cel = { layer: u2(d), x: i2(d + 2), y: i2(d + 4), opacity: b[d + 6] / 255, z: i2(d + 9) }, t = u2(d + 7), q = d + 16;
        if (t === 1) cel.link = u2(q);
        else { cel.width = u2(q); cel.height = u2(q + 2); if (t === 0) cel.raw = b.subarray(q + 4, end); else if (t === 2) cel.packed = b.subarray(q + 4, end); else if (t === 3) { cel.tiles = { id: u4(q + 6), fx: u4(q + 10), fy: u4(q + 14), fd: u4(q + 18), bytes: u2(q + 4) >> 3 }; cel.packed = b.subarray(q + 32, end); } }
        frames[f].cels.push(cel); cels.push(cel);
      } else if (kind === 0x2018) {
        for (let n = u2(d), q = d + 10, i = 0; i < n; i++) { tags.push({ from: u2(q), to: u2(q + 2), way: WAYS[b[q + 4]] || 'forward', name: text(q + 17) }); q += 19 + u2(q + 17); }
      } else if (kind === 0x2019) {
        newColors = true;
        for (let i = u4(d + 4), last = u4(d + 8), q = d + 20; i <= last; i++) { if (i < 256) colors[i] = [b[q + 2], b[q + 3], b[q + 4], b[q + 5]]; q += 6 + (u2(q) & 1 ? 2 + u2(q + 6) : 0); }
      } else if ((kind === 4 || kind === 0x11) && !newColors) {
        for (let n = u2(d), q = d + 2, i = 0, to = 0; i < n; i++) { to += b[q]; const m = b[q + 1] || 256; q += 2; for (let k = 0; k < m; k++, q += 3, to++) if (to < 256) colors[to] = [0, 1, 2].map((j) => (kind === 4 ? b[q + j] : Math.round((b[q + j] * 255) / 63))).concat(255); }
      } else if (kind === 0x2023) {
        const has = u4(d + 4), s = { n: u4(d + 8), w: u2(d + 12), h: u2(d + 14), zero: !!(has & 4) };
        let q = d + 32; q += 2 + u2(q); if (has & 1) q += 8;
        if (has & 2) s.packed = b.subarray(q + 4, q + 4 + u4(q));
        sets.set(u4(d), s);
      }
      p = end;
    }
    at = next;
  }
  for (const s of sets.values()) if (s.packed) s.px = rgba(await inflate(s.packed), s.w * s.h * s.n);
  for (const c of cels) {
    const l = layers[c.layer], px = c.raw || (c.packed && await inflate(c.packed));
    if (!px || !l) continue;
    if (!c.tiles) { c.data = rgba(px, c.width * c.height, l.background); continue; }
    const s = sets.get(l.set), t = c.tiles, tv = new DataView(px.buffer, px.byteOffset, px.byteLength), cols = c.width, rows = c.height, w = cols * (s?.w || 1), h = rows * (s?.h || 1), out = new Uint8ClampedArray(w * h * 4);
    if (!s?.px) throw new Error(`the layer "${l.name}" uses tiles from another file: embed them, or export a sheet`);
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
      const at = (r * cols + q) * t.bytes, raw = t.bytes === 4 ? tv.getUint32(at, true) : t.bytes === 2 ? tv.getUint16(at, true) : px[at], id = (raw & t.id) >>> 0;
      if ((s.zero && id === 0) || id >= s.n) continue;
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
        let sx = raw & t.fx ? s.w - 1 - x : x, sy = raw & t.fy ? s.h - 1 - y : y;
        if (raw & t.fd) [sx, sy] = [sy, sx];
        const from = (id * s.h + sy) * s.w + sx, to = (r * s.h + y) * w + q * s.w + x;
        for (let k = 0; k < 4; k++) out[to * 4 + k] = s.px[from * 4 + k];
      }
    }
    Object.assign(c, { width: w, height: h, data: out });
  }
  const shows = (i) => { for (let l = layers[i]; l; l = layers[l.parent]) if (!l.visible) return false; return true; };
  const together = !!(flags & 2); // groups with a mode or opacity of their own are put together first
  const shown = frames.map(({ ms, cels: own }) => {
    const list = own.map((c) => { const from = c.link != null ? frames[c.link]?.cels.find((x) => x.layer === c.layer) : c; return { ...c, x: from?.x ?? c.x, y: from?.y ?? c.y, width: from?.width, height: from?.height, data: from?.data, at: c.layer + c.z }; })
      .filter((c) => c.data && layers[c.layer] && !layers[c.layer].reference && shows(c.layer)).sort((p, q) => p.at - q.at || p.z - q.z);
    const put = (cels, parent, to) => {
      for (let i = 0; i < cels.length;) {
        const l = layers[cels[i].layer];
        if (l.parent === parent || !together) { mix(to, W, H, { ...cels[i], opacity: cels[i].opacity * l.opacity }, l.mode, true); i++; continue; }
        let g = cels[i].layer; while (layers[g].parent !== parent) g = layers[g].parent; // the group at this step that holds it
        const inside = (n) => { for (; n >= 0; n = layers[n].parent) if (n === g) return true; return false; };
        let j = i; while (j < cels.length && inside(cels[j].layer)) j++;
        if (layers[g].mode === 'normal' && layers[g].opacity === 1) put(cels.slice(i, j), g, to);
        else { const own = new Uint8ClampedArray(W * H * 4); put(cels.slice(i, j), g, own); mix(to, W, H, { x: 0, y: 0, width: W, height: H, data: own, opacity: layers[g].opacity }, layers[g].mode, true); }
        i = j;
      }
      return to;
    };
    return { ms, data: put(list, -1, new Uint8ClampedArray(W * H * 4)) };
  });
  return { width: W, height: H, frames: shown, tags, layers: layers.map((l) => ({ name: l.name, visible: l.visible, group: l.group })) };
}
/** The frames a tag plays, in order, over one loop. */
export function playOrder({ from, to, way }) {
  const up = Array.from({ length: Math.max(1, to - from + 1) }, (_, i) => from + i), down = [...up].reverse();
  return way === 'reverse' ? down : way === 'pingpong' ? [...up, ...down.slice(1, -1)] : way === 'pingpong_reverse' ? [...down, ...up.slice(1, -1)] : up;
}
