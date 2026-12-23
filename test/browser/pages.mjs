// Small pages for features no example shows yet, made while the browser check runs: a set of pictures to choose from,
// and two folders of screens to compare. The pictures are drawn here, so nothing is stored in the repository.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// A .png of w by h where at(x, y) gives [r, g, b].
export function png(w, h, at) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = at(x, y), i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = c[0]; raw[i + 1] = c[1]; raw[i + 2] = c[2]; }
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(b.length + 8); out.writeUInt32BE(data.length, 0); b.copy(out, 4); out.writeUInt32BE(crc(b), b.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const hsv = (h, s, v) => { const f = (n) => { const k = (n + h * 6) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); }; return [f(5), f(3), f(1)]; };
const photo = (n, w, h) => png(w, h, (x, y) => { const sun = Math.hypot(x - w * (0.2 + 0.07 * n), y - h * 0.35) < h * 0.16, hill = y > h * (0.62 + 0.1 * Math.sin(x / (40 + n * 9) + n)); return sun ? hsv((n * 0.13 + 0.5) % 1, 0.35, 1) : hill ? hsv((n * 0.13) % 1, 0.55, 0.35) : hsv((n * 0.13 + 0.06) % 1, 0.45, 0.6 + (0.35 * y) / h); });
// A web page as a screenshot: a dark bar, cards with lines of text, and a button at the end.
const screen = (w, h, { accent = [59, 91, 219], bar = [29, 35, 48], gap = 0 } = {}) => png(w, h, (x, y) => {
  if (y < 48) return x > 20 && x < 130 && y > 16 && y < 32 ? [255, 255, 255] : bar;
  if (y > h - 90 - gap && y < h - 46 - gap && x > 32 && x < 220) return accent;
  const card = Math.floor((y - 64) / 150), cy = (y - 64) % 150;
  if (y < 64 || y > h - 130 - gap || x < 32 || x > w - 32 || cy > 126) return [255, 255, 255];
  if (cy < 2 || cy > 124 || x < 34 || x > w - 34) return [207, 213, 225];
  if (x > 52 && cy > 20 && cy < 36 && x < w * (0.35 + 0.04 * (card % 4))) return [48, 56, 74];
  if (x > 52 && ((cy > 54 && cy < 62 && x < w * 0.8) || (cy > 74 && cy < 82 && x < w * (0.55 + 0.05 * (card % 5))))) return [185, 192, 206];
  return [255, 255, 255];
});

export function testPages(dir) {
  const src = join(dir, 'src'), put = (p, b) => { mkdirSync(dirname(join(src, p)), { recursive: true }); writeFileSync(join(src, p), b); };
  for (let n = 1; n <= 14; n++) put(`shoot/${n > 9 ? 'evening/' : ''}DSC_${String(n).padStart(4, '0')} (web).png`, n % 3 ? photo(n, 480, 320) : photo(n, 320, 480));
  const set = (when, name, ...a) => put(`${when}/${name}.png`, screen(...a));
  for (const when of ['before', 'after']) {
    const now = when === 'after';
    set(when, 'account/login', 960, 640, now ? { accent: [11, 114, 133] } : {});
    set(when, 'account/profile', 960, 640);
    set(when, 'shop/home', 960, 3400 + (now ? 160 : 0), now ? { gap: 60 } : {});
    set(when, 'shop/cart (phone)', 390, 844, now ? { accent: [224, 49, 49] } : {});
  }
  set('after', 'shop/wishlist', 960, 640);
  const run = (...a) => execFileSync(process.execPath, [join(root, 'tools/set.mjs'), ...a], { stdio: 'pipe' });
  run('choose', join(src, 'shoot'), '--out', join(dir, 'set-choose'), '--limit', '4', '--title', 'Lea and Tom, by the lake');
  run('compare', join(src, 'before'), join(src, 'after'), '--out', join(dir, 'set-changes'), '--title', 'Screens after the theme change');
  // one new bar color on three screens, and a notice put in above everything else on a fourth
  for (const when of ['before', 'after']) {
    const bar = when === 'after' ? { bar: [11, 114, 133] } : {}, add = when === 'after' ? 64 : 0;
    for (const [n, h] of [['account', 640], ['cart', 760], ['orders', 900]]) put(`theme/${when}/${n}.png`, screen(960, h, bar));
    put(`theme/${when}/news.png`, png(960, 2600 + add, (x, y) => { const v = y < 48 ? y : y - add; return y >= 48 && y < 48 + add ? (y > 58 && y < 48 + add && x > 32 && x < 928 ? [255, 224, 102] : [255, 255, 255]) : v < 48 ? [29, 35, 48] : (v + ((x >> 6) & 7) * 3) % 90 < 9 && x > 40 && x < 500 + ((v * 7) % 300) ? [70, 80, 100] : [255, 255, 255]; }));
  }
  run('compare', join(src, 'theme/before'), join(src, 'theme/after'), '--out', join(dir, 'set-outlines'), '--title', 'A new header color');
  // a document of five pages, and its second version: one page changed, one added
  for (const v of [1, 2]) for (let n = 1; n <= 3 + v; n++) put(`doc/Brochure v${v}/${n}.png`, png(620, 877, (x, y) => (n === 1 ? (y > 300 && y < 380 && x > 60 && x < 420 ? [255, 255, 255] : [28, 61, 90])
    : y > 70 && y < 100 && x > 60 && x < 200 + n * 30 ? [30, 34, 44] : y > 140 && y < 600 && y % 24 < 9 && x > 60 && x < 420 + ((y * 7 + n * 40) % 130) && (x * 3 + y) % 11 > 2 ? [90, 98, 112]
      : n === 3 && y > 680 && y < 780 && x > 350 && x < 560 ? (v === 2 ? [224, 49, 49] : [232, 182, 76]) : [255, 255, 255])));
  run('document', join(src, 'doc/Brochure v1'), join(src, 'doc/Brochure v2'), '--out', join(dir, 'set-pages'));
  return { pages: join(dir, 'set-pages', 'index.html'), outlines: join(dir, 'set-outlines', 'index.html'), choose: join(dir, 'set-choose', 'index.html'), changes: join(dir, 'set-changes', 'index.html') };
}
