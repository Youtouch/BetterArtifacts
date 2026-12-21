// Makes the three tables of this example: what an artist would export from Photoshop, Resolve or the engine.
// node make-luts.mjs   (golden is a .cube, night and faded are Unreal's 256x16 strip)
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const clamp = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, t) => a + (b - a) * t, luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const looks = {
  // warm lights, slightly blue shadows, a soft S curve
  golden: (c) => { const l = luma(c), s = c.map((x) => mix(x, x * x * (3 - 2 * x), 0.35)); return [s[0] * mix(0.96, 1.12, l), s[1] * mix(0.97, 1.02, l), s[2] * mix(1.08, 0.74, l)]; },
  // day turned to night: dark, blue, most color gone, the brightest parts held back
  night: (c) => { const l = luma(c); return [0.16, 0.27, 0.5].map((k, i) => mix(c[i], l, 0.6) ** 1.25 * (k + 0.25)); },
  // lifted blacks and washed colors, like an old print
  faded: (c) => { const l = luma(c); return c.map((x, i) => [0.1, 0.09, 0.12][i] + mix(x, l, 0.45) * [0.84, 0.82, 0.74][i]); },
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
