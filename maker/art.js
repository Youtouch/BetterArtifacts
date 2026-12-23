// Files from drawing apps, read as they are so nobody has to export first: Photoshop (.psd), Aseprite (.ase, .aseprite),
// Krita (.kra), OpenRaster (.ora) and Targa (.tga). Plain JavaScript, for the page maker and Node's tests alike.
import { readAse, playOrder } from '../connect/ase.mjs';
import { openPsd } from '../connect/psd.mjs';
import { render } from '../connect/from/psd.mjs';
import { asOrder } from '../connect/from/aseprite.mjs';
import { encodePng } from '../connect/png.mjs';

/** One file inside a .zip, or null: a .kra and an .ora are zips with the finished picture in them. */
export async function unzip(b, name) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), text = (p, n) => new TextDecoder().decode(b.subarray(p, p + n));
  let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null;
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0 && v.getUint32(p, true) === 0x02014b50; i--) {
    const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    if (text(p + 46, n) === name) {
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), part = b.subarray(from, from + size);
      if (how === 0) return part.slice();
      if (how !== 8) return null;
      return new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return null;
}
/** A .tga as { width, height, data (RGBA) }: gray, color-mapped or true color, packed or not. */
export function readTga(b) {
  const u2 = (p) => b[p] | (b[p + 1] << 8), kind = b[2] & 7, packed = !!(b[2] & 8), width = u2(12), height = u2(14), bits = b[16], step = (bits + 7) >> 3, mapBits = b[7], mapStep = (mapBits + 7) >> 3;
  if (![1, 2, 3].includes(kind) || !width || !height || ![8, 15, 16, 24, 32].includes(bits)) throw new Error('This TGA is of a kind that can\'t be read here. Export it as PNG.');
  let p = 18 + b[0]; const map = p; if (b[1]) p += u2(5) * mapStep;
  const data = new Uint8ClampedArray(width * height * 4), seeThrough = (b[17] & 15) > 0, flipX = !!(b[17] & 16), fromTop = !!(b[17] & 32);
  const color = (at, n, to) => {
    if (n === 1) { data[to] = data[to + 1] = data[to + 2] = b[at]; data[to + 3] = 255; }
    else if (n === 2) { const c = u2(at); if (kind === 3) { data[to] = data[to + 1] = data[to + 2] = b[at]; data[to + 3] = b[at + 1]; return; } for (let i = 0; i < 3; i++) data[to + i] = (((c >> (10 - i * 5)) & 31) * 255) / 31; data[to + 3] = 255; }
    else { data[to] = b[at + 2]; data[to + 1] = b[at + 1]; data[to + 2] = b[at]; data[to + 3] = n === 4 && seeThrough ? b[at + 3] : 255; }
  };
  const put = (i, at) => { const x = i % width, y = (i / width) | 0, to = ((fromTop ? y : height - 1 - y) * width + (flipX ? width - 1 - x : x)) * 4; if (kind === 1) color(map + ((step === 2 ? u2(at) : b[at]) - u2(3)) * mapStep, mapStep, to); else color(at, step, to); };
  for (let i = 0, all = width * height; i < all;) {
    if (p >= b.length) throw new Error('This TGA is damaged or cut short.');
    if (!packed) { put(i++, p); p += step; continue; }
    const c = b[p++], n = (c & 127) + 1;
    if (c & 128) { for (let k = 0; k < n && i < all; k++) put(i++, p); p += step; } else for (let k = 0; k < n && i < all; k++, p += step) put(i++, p);
  }
  let any = false; for (let i = 3; i < data.length; i += 4) if (data[i]) { any = true; break; }
  if (!any) for (let i = 3; i < data.length; i += 4) data[i] = 255; // some tools leave the alpha empty when they don't use it
  return { width, height, data };
}
const png = async (x) => new Blob([await encodePng(x)], { type: 'image/png' });
const say = (e, app) => new Error(`${/[.!]$/.test(e.message) ? e.message : `${e.message[0].toUpperCase()}${e.message.slice(1)}.`}${/export|save|choose/i.test(e.message) ? '' : ` Export it from ${app} as PNG.`}`);
/** A drawing app's file as one picture: { blob, note }. */
export async function artPicture(bytes, ext) {
  if (ext === 'psd') {
    try {
      let p = await openPsd(bytes, { layers: false });
      if (p.real) return { blob: await png({ width: p.width, height: p.height, data: p.merged.data, icc: p.icc }) };
      p = await openPsd(bytes); const odd = new Set(), data = render(p.layers, p.width, p.height, odd);
      return { blob: await png({ width: p.width, height: p.height, data, icc: p.icc }), note: odd.size ? `Put together from its layers, without ${[...odd].join(', ')}. For the exact picture, save it from Photoshop with Maximize Compatibility on.` : '' };
    } catch (e) { throw say(e, 'Photoshop'); }
  }
  if (ext === 'kra' || ext === 'ora') {
    const inside = await unzip(bytes, 'mergedimage.png').catch(() => null);
    if (!inside) throw new Error(ext === 'kra' ? 'This Krita file has no finished picture in it. Save it again, or export it as PNG.' : 'This file has no finished picture in it. Export it as PNG.');
    return { blob: new Blob([inside], { type: 'image/png' }) };
  }
  if (ext === 'tga') return { blob: await png(readTga(bytes)) };
  const s = await readAse(bytes).catch((e) => { throw say(e, 'Aseprite'); });
  return { blob: await png({ width: s.width, height: s.height, data: s.frames[0].data }) };
}
/** An Aseprite file's animations: [{ name, w, h, fps, blobs, order, note }], one for each tag when `tags`. None when it has one frame. */
export async function artFrames(bytes, tags) {
  const s = await readAse(bytes).catch((e) => { throw say(e, 'Aseprite'); }), last = s.frames.length - 1;
  if (!last) return [];
  if (s.frames.length > 300) throw new Error(`${s.frames.length} frames are too many for one page. Use a shorter animation.`);
  const list = tags && s.tags.length > 1 ? s.tags : [{ name: '', from: 0, to: last, way: 'forward' }], blobs = [];
  for (const f of s.frames) blobs.push(await png({ width: s.width, height: s.height, data: f.data }));
  return list.map((t) => { const x = asOrder(playOrder({ ...t, from: Math.min(t.from, last), to: Math.min(t.to, last) }), s.frames.map((f) => f.ms)); return { name: t.name, w: s.width, h: s.height, fps: x.fps, order: x.order, blobs }; });
}
