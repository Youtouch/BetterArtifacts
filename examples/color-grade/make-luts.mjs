// Makes the three tables of this example: what an artist would export from Photoshop, Resolve or the engine.
// node make-luts.mjs   (golden is a .cube, night and faded are Unreal's 256x16 strip)
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const clamp = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, t) => a + (b - a) * t, luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const peak = (c) => Math.max(...c);
const looks = {
  // everything in the light of a low sun: gold lights over warm amber shadows, a little more contrast
  golden: (c) => { const l = luma(c), s = c.map((x) => mix(x, x * x * (3 - 2 * x), 0.45)); return s.map((x, i) => mix(x, [1.06, 0.64, 0.2][i] * l ** 0.74 * 1.32, 0.72) + [0.045, 0.02, 0][i] * (1 - l)); },
  // fire turned to moonlight: nearly all color gone, deep blue shadows and cold silver lights
  night: (c) => { const l = 0.4 * luma(c) + 0.6 * peak(c), m = c.map((x) => mix(x, l, 0.93)); return m.map((x, i) => x ** 1.05 * mix([0.1, 0.3, 0.78][i], [0.8, 0.97, 1.12][i], l)); },
  // lifted blacks and washed colors, like an old print
  faded: (c) => { const l = 0.65 * luma(c) + 0.35 * peak(c); return c.map((x, i) => [0.17, 0.175, 0.2][i] + mix(x, l, 0.6) * [0.8, 0.75, 0.62][i]); },
};
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const chunk = (type, d) => { const b = Buffer.concat([Buffer.from(type), d]), o = Buffer.alloc(8 + b.length); let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(~c >>> 0, 4 + b.length); return o; };
function strip(f, n = 16) {
  const rows = [];
  for (let g = 0; g < n; g++) { rows.push(0); for (let b = 0; b < n; b++) for (let r = 0; r < n; r++) rows.push(...f([r, g, b].map((x) => x / (n - 1))).map((x) => Math.round(clamp(x) * 255))); }
  const h = Buffer.alloc(13); h.writeUInt32BE(n * n); h.writeUInt32BE(n, 4); h[8] = 8; h[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', deflateSync(Buffer.from(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function cube(f, title, n = 17) {
  const out = [`TITLE "${title}"`, `LUT_3D_SIZE ${n}`];
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) out.push(f([r, g, b].map((x) => x / (n - 1))).map((x) => clamp(x).toFixed(5)).join(' '));
  return out.join('\n') + '\n';
}
writeFileSync(new URL('luts/golden.cube', import.meta.url), cube(looks.golden, 'Golden hour'));
writeFileSync(new URL('luts/night.png', import.meta.url), strip(looks.night));
writeFileSync(new URL('luts/faded.png', import.meta.url), strip(looks.faded));
