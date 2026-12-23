// Lines, shapes and words as pixels, the same in Node and in a browser, for connections that draw notes on a picture.
// Everything is a distance: a pixel is as covered as it is inside the shape, which gives smooth edges at any size.

/* A single-line alphabet of our own. Each letter is strokes of points on a grid, one character for x and one for y (0-9 a-z):
   capitals stand from 0 to 12 (c), small letters from 4, tails go to 16 (g). Two characters alone are a dot. */
const GLYPHS = Object.fromEntries(String.raw`
A 0c408c 1878
B 0c00507174755606 567788 888a7b5c0c
C 827150301103091b3c5c7b8a
D 000c4c6b8983614000
E 80000c8c 0666
F 80000c 0666
G 827150301103091b3c5c7b8a8757
H 000c 808c 0686
I 000c
J 60695b4c2c1b09
K 000c 8007 348c
L 000c7c
M 0c0058a0ac
N 0c008c80
O 301103091b3c5c7b8983715030
P 0c0050718284755606
Q 301103091b3c5c7b8983715030 598d
R 0c0050718284755606 468c
S 827150301102041536567788 888a7b5c3c1b0a
T 0080 404c
U 00091b3c5c7b8980
V 004c80
W 003c609cc0
X 008c 800c
Y 004680 464c
Z 00800c8c
a 747c 7554241507091b2c5c7b
b 000c 05245465777a6c2c0b
c 7554241507091b2c5c7b
d 707c 7554241507091b2c5c7b
e 0878766554241507091b2c5c7b
f 5030212c 0454
g 747e6f5g2g0f 7554241507091b2c5c7b
h 000c 06244455676c
i 040c 01
j 343e2g0g 31
k 000c 6409 276c
l 000c
m 040c 062434555c 567484a5ac
n 040c 06244455676c
o 241507091b2c5c6b7977655424
p 040g 0524546577796b5c2c0b
q 747g 7554241507091b2c5c7b
r 040c 07254454
s 65541405071858696b5c1c0b
t 202b3c5c 0454
u 040a1b2c4c6a 646c
v 043c64
w 042c558ca4
x 046c 640c
y 043b 641g
z 04640c6c
0 201103091b2c5c6b7973615020
1 03303c
2 021120506172740c7c
3 0220506172746556 3656 5667787a6b5c2c0a
4 5c500878
5 70100625556678 787a6b5c2c0b
6 6150301204091b2c5c6b797866552507
7 00702c
8 20110204152656657472615020 2617080a1b2c5c6b7a786756
9 1b2c4c6a787361502011030416275775
. 0c
, 1c0e
: 06 0c
; 16 1c0e
! 0008 0c
? 021120506172744648 4c
' 0003
" 0003 3033
( 3013193c
) 0023290c
[ 30000e3e
] 00303e0e
{ 40212506272d4e
} 00212546272d0e
- 0858
_ 0e8e
+ 0888 444c
= 0686 0a8a
* 3137 0256 5206
/ 0e70
\ 007e
| 000e
< 73087d
> 03780d
~ 081727495978
^ 044084
@ 856444353849698884 8899b7b39170401103091b4c9c
# 301c 705c 0484 0888
$ 827150301102041536567788 888a7b5c3c1b0a 404d
% 0c80 10010213222110 78696a7b8a8978
& 8c14123040525407 070a2c4c88
° 10010213222110
€ 827150301103091b3c5c7b8a 0555 0858
£ 725030121c 0c7c 0757
ß 0c03112040616345676a5c3c
ı 040c
ł 202c 0846
ø 241507091b2c5c6b7977655424 1c64
Ø 301103091b3c5c7b8983715030 0c80
đ 707c 7554241507091b2c5c7b 4282
→ 08a8 75a87b
← 08a8 35083b
« 45084b 85488b
» 05480b 45884b
¡ 04 080g
¿ 34 38 38393a1c1e2g5g6f
• 18
`.trim().split('\n').map((l) => [[...l][0], l.slice([...l][0].length + 1)]));
const SAME = { '‘': "'", '’': "'", '‚': ',', '“': '"', '”': '"', '„': '"', '–': '-', '—': '-', '‑': '-', '−': '-', '…': '...', '\u00a0': ' ', '\t': ' ', '×': 'x', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE', '`': "'", '´': "'", '™': 'TM', '✓': 'v' };
// Accents, over the middle of a letter: the grid from -3 (above a small letter) to 0, or below the line for a cedilla
const ACCENTS = { '\u0300': [[-2, -3, 1, 0]], '\u0301': [[-1, 0, 2, -3]], '\u0302': [[-3, 0, 0, -3, 3, 0]], '\u0303': [[-3, -1, -1, -3, 1, -1, 3, -3]], '\u0304': [[-3, -1, 3, -1]], '\u0306': [[-3, -3, -1, -1, 1, -1, 3, -3]], '\u0307': [[0, -2]], '\u0308': [[-2, -2], [2, -2]], '\u030a': [[-1, -1, -1, -3, 1, -3, 1, -1, -1, -1]], '\u030b': [[-2, 0, 0, -3], [1, 0, 3, -3]], '\u030c': [[-3, -3, 0, 0, 3, -3]], '\u0327': [[0, 12, 0, 14, -2, 15]], '\u0328': [[1, 12, 0, 14, 2, 15]] };
const num = (c) => parseInt(c, 36), cache = new Map();
function glyph(ch) { // { w, lines } on the grid, or null for a letter this alphabet doesn't have
  if (cache.has(ch)) return cache.get(ch);
  let g = null;
  const [base, ...marks] = [...ch.normalize('NFD')], own = GLYPHS[ch] ?? (marks.every((m) => ACCENTS[m]) ? GLYPHS[marks.length && base === 'i' ? 'ı' : base] : null);
  if (ch === ' ') g = { w: 4, lines: [] };
  else if (own != null) {
    const lines = own.split(' ').map((s) => Array.from({ length: s.length / 2 }, (_, i) => [num(s[i * 2]), num(s[i * 2 + 1])]));
    const w = Math.max(...lines.flat().map((p) => p[0]));
    if (GLYPHS[ch] == null) for (const m of marks) for (const a of ACCENTS[m]) lines.push(Array.from({ length: a.length / 2 }, (_, i) => [w / 2 + a[i * 2], a[i * 2 + 1] + (a[1] >= 12 ? 0 : /[A-Z]/.test(base) ? -2 : 2)]));
    g = { w, lines };
  }
  cache.set(ch, g);
  return g;
}
const letters = (text) => [...String(text).normalize('NFC')].flatMap((c) => (GLYPHS[c] ? [c] : [...(SAME[c] ?? c)]));
const UNIT = 0.06, GAP = 3.2; // of the size; a capital is 12 units tall
/** The alphabet above as a font: can it write this, how wide is it, and the strokes to paint with its left end on the line at x, y. */
export const strokeFont = {
  can: (text) => letters(text).every((c) => c === '\n' || glyph(c)),
  wide: (text, size) => letters(text).reduce((a, c) => a + (glyph(c) ? glyph(c).w + GAP : 0), -GAP) * UNIT * size,
  paint(text, x, y, size, color, edge, bold) {
    const lines = [], k = UNIT * size;
    let at = 0;
    for (const c of letters(text)) { const g = glyph(c); if (!g) continue; for (const l of g.lines) lines.push(l.map(([a, b]) => [x + (at + a) * k, y + (b - 12) * k])); at += g.w + GAP; }
    const r = size * (bold ? 0.075 : 0.055);
    return lines.length ? [...(edge ? [{ lines, r: r + edge.r, color: edge.color, a: edge.a }] : []), { lines, r, color }] : [];
  },
};

/** Words cut into lines that fit `room`, at most `most` of them, the last ending in … when there is more. */
export function wrap(font, text, size, room, most = 8) {
  const out = [];
  for (const para of String(text).split(/\n+/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (line && font.wide(`${line} ${word}`, size) <= room) { line += ` ${word}`; continue; }
      if (line) out.push(line);
      line = word;
      while (font.wide(line, size) > room && [...line].length > 1) { // one long word, or a language without spaces
        const c = [...line];
        let n = 1;
        while (n < c.length && font.wide(c.slice(0, n + 1).join(''), size) <= room) n++;
        out.push(c.slice(0, n).join('')); line = c.slice(n).join('');
      }
    }
    if (line) out.push(line);
    if (out.length > most) break;
  }
  if (out.length > most) { out.length = most; let l = [...out[most - 1]]; while (l.length > 1 && font.wide(l.join('') + '…', size) > room) l.pop(); out[most - 1] = l.join('').trimEnd() + '…'; }
  return out;
}
export const ellipse = (cx, cy, rx, ry) => { const n = Math.max(24, Math.min(180, Math.round((rx + ry) / 3))); return Array.from({ length: n + 1 }, (_, i) => [cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)]); };
export const rgb = (c, or = [142, 142, 147]) => { const m = /^#([\da-f]{6})$/i.exec(c || ''); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : or; };

/** Where shapes are: [left, top, right, bottom]. */
export function boundsOf(shapes) {
  const b = [Infinity, Infinity, -Infinity, -Infinity], put = (x, y, r) => { b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r); };
  for (const s of shapes) { if (s.mask) { put(s.x, s.y, 0); put(s.x + s.w, s.y + s.h, 0); } for (const [x, y] of s.lines?.flat() || s.fill || []) put(x, y, s.r || 0); }
  return b;
}
/**
 * Shapes painted one over the other, as a layer { x, y, width, height, data }, or null when none of it is on the picture. A shape is
 * { lines: [[[x, y], …], …], r } (strokes with round ends, r half their width; one point is a dot), { fill: [[x, y], …], r } (a filled outline,
 * r bigger all round) or { mask, x, y, w, h }, each with a color [r, g, b] and maybe a (0 to 1). A mask can bring colors of its own
 * instead (rgba, four numbers a pixel), for words with an emoji in them.
 */
export function paint(shapes, W, H) {
  const [l, t, r, b] = boundsOf(shapes), x0 = Math.max(0, Math.floor(l - 1)), y0 = Math.max(0, Math.floor(t - 1)), x1 = Math.min(W, Math.ceil(r + 1)), y1 = Math.min(H, Math.ceil(b + 1));
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 0 && h > 0)) return null;
  const data = new Uint8ClampedArray(w * h * 4), cover = new Float32Array(w * h);
  for (const s of shapes) {
    cover.fill(0);
    const rad = s.r || 0, box = (ax, ay, bx, by, fn) => {
      const xa = Math.max(x0, Math.floor(ax - rad - 1)), xb = Math.min(x1, Math.ceil(bx + rad + 1)), yb = Math.min(y1, Math.ceil(by + rad + 1));
      for (let y = Math.max(y0, Math.floor(ay - rad - 1)); y < yb; y++) for (let x = xa; x < xb; x++) { const i = (y - y0) * w + x - x0; if (cover[i] < 1) { const c = Math.min(1, rad + 0.5 - fn(x + 0.5, y + 0.5)); if (c > cover[i]) cover[i] = c; } }
    };
    if (s.mask) for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const px = Math.round(s.x) + x - x0, py = Math.round(s.y) + y - y0; if (px >= 0 && py >= 0 && px < w && py < h) cover[py * w + px] = s.mask[y * s.w + x] / 255; }
    const far = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy); };
    for (const pts of s.lines || []) for (let i = Math.min(1, pts.length - 1); i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], c = pts[i]; box(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1]), (x, y) => far(x, y, a, c)); }
    if (s.fill) {
      const p = s.fill, xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
      box(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
        let d = Infinity, inside = false;
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) { d = Math.min(d, far(x, y, p[j], p[i])); if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside; }
        return inside ? -d : d;
      });
    }
    const al = s.a ?? 1;
    for (let i = 0; i < cover.length; i++) if (cover[i] > 0) {
      const a = cover[i] * al, d = i * 4, u = data[d + 3] / 255, o = a + u * (1 - a);
      const from = s.rgba ? ((Math.floor(i / w) + y0 - Math.round(s.y)) * s.w + (i % w) + x0 - Math.round(s.x)) * 4 : 0;
      for (let c = 0; c < 3; c++) data[d + c] = ((s.rgba ? s.rgba[from + c] : s.color[c]) * a + data[d + c] * u * (1 - a)) / o;
      data[d + 3] = o * 255;
    }
  }
  return { x: x0, y: y0, width: w, height: h, data };
}
