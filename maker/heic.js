// iPhone photos (HEIC) in a browser that can't open them, which is every one but Safari. The first one fetches libheif
// (LGPL 3.0, unchanged, not part of this project): one exact version, checked against its fingerprint before it runs. The photo
// itself is read here and goes nowhere.
const AT = 'https://cdn.jsdelivr.net/npm/libheif-js@1.23.7/libheif-wasm/libheif-bundle.mjs', PRINT = 'sha384-opi1RawzE1n3Ps8o7nlgKs8Xlilb1BsUhGqqE28uTW5PoLWvsK+xaMPfM/oIoOAj';
import { noBlob } from './pdf.js';
let lib = null;
async function reader() {
  let bytes; try { const r = await fetch(AT, { integrity: PRINT, referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw new Error(String(r.status)); bytes = await r.arrayBuffer(); } catch { throw new Error('This browser needs to be online once to open iPhone photos (HEIC). Or export it as JPEG.'); }
  const code = new Blob([bytes], { type: 'text/javascript' }), url = URL.createObjectURL(code); let m;
  try { if (noBlob()) throw 0; m = await import(url); } catch { m = await import(await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(code); })); } finally { URL.revokeObjectURL(url); }
  return m.default();
}
/** The photo's pixels, upright: { w, h, data, p3 }. p3 says its colors are the wide ones iPhones save. */
export async function heicPixels(b, get = reader) {
  const L = await (lib ||= get().catch((e) => { lib = null; throw e; })); let list = [];
  try { list = new L.HeifDecoder().decode(b); } catch {} const im = list.find((x) => x.is_primary?.()) || list[0]; if (!im) throw new Error('This HEIC photo can\'t be opened. Export it as JPEG.');
  const w = im.get_width(), h = im.get_height(), out = await new Promise((ok) => im.display({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }, ok)); list.forEach((x) => x.free?.()); if (!out) throw new Error('This HEIC photo can\'t be opened. Export it as JPEG.');
  return { w, h, data: out.data, p3: /Display P3|D\0i\0s\0p\0l\0a\0y\0 \0P\x003/.test(new TextDecoder('latin1').decode(b.subarray(0, 60000))) };
}
