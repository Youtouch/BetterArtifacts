// CSS colors to the #rrggbb(aa) a review page works in, and back into the notation a file already uses.
// The matrices and formulas are CSS Color 4's (https://www.w3.org/TR/css-color-4/#color-conversion-code).
const NAMED = 'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 transparent 00000000 turquoise 40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32'.split(' ');
const names = new Map();
for (let i = 0; i < NAMED.length; i += 2) names.set(NAMED[i], NAMED[i + 1]);

const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
function inv([[a, b, c], [d, e, f], [g, h, i]]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C);
  return [[A, c * h - b * i, b * f - c * e], [B, a * i - c * g, c * d - a * f], [C, b * g - a * h, a * e - b * d]].map((r) => r.map((x) => x * k));
}
const signed = (f) => (x) => Math.sign(x) * f(Math.abs(x));
const srgbIn = signed((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)), srgbOut = signed((x) => (x > 0.0031308 ? 1.055 * x ** (1 / 2.4) - 0.055 : 12.92 * x));
const RGB = { // to XYZ (D65), and each one's own curve (rec2020 is left out: its curve in CSS has changed, and browsers disagree)
  'srgb': [[[506752 / 1228815, 87881 / 245763, 12673 / 70218], [87098 / 409605, 175762 / 245763, 12673 / 175545], [7918 / 409605, 87881 / 737289, 1001167 / 1053270]], srgbIn, srgbOut],
  'display-p3': [[[608311 / 1250200, 189793 / 714400, 198249 / 1000160], [35783 / 156275, 247089 / 357200, 198249 / 2500400], [0, 32229 / 714400, 5220557 / 5000800]], srgbIn, srgbOut],
  'a98-rgb': [[[573536 / 994567, 263643 / 1420810, 187206 / 994567], [591459 / 1989134, 6239551 / 9945670, 374412 / 4972835], [53769 / 1989134, 351524 / 4972835, 4929758 / 4972835]], signed((x) => x ** (563 / 256)), signed((x) => x ** (256 / 563))],
};
RGB['srgb-linear'] = [RGB.srgb[0], (x) => x, (x) => x];
const D50 = [[1.0479297925449969, 0.022946870601609652, -0.05019226628920524], [0.02962780877005599, 0.9904344267538799, -0.017073799063418826], [-0.009243040646204504, 0.015055191490298152, 0.7518742814281371]];
const LMS = [[0.819022437996703, 0.3619062600528904, -0.1288737815209879], [0.0329836539323885, 0.9292868615863434, 0.0361446663506424], [0.0481771893596242, 0.2642395317527308, 0.6335478284694309]];
const OK = [[0.210454268309314, 0.7936177747023054, -0.0040720430116193], [1.9779985324311684, -2.4285922420485799, 0.450593709617411], [0.0259040424655478, 0.7827717124575296, -0.8086757549230774]];
const W50 = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585], K = 24389 / 27, E = 216 / 24389;
const polar = ([l, a, b]) => { const c = Math.hypot(a, b), flat = c < 1e-5 * (l > 1.5 ? 100 : 1) * 4; return [l, flat ? 0 : c, flat ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360]; };
const square = ([l, c, h]) => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
const viaRgb = (to, from) => [(v) => SPACES.srgb[0](to(v)), (x) => from(SPACES.srgb[1](x))];
const hslRgb = ([h, s, l]) => { const f = (n) => { const k = (n + h / 30) % 12, a = (s / 100) * Math.min(l / 100, 1 - l / 100); return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
const hue = ([r, g, b], max, d) => (d < 1e-7 ? 0 : (60 * (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360);
const rgbHsl = (c) => { const max = Math.max(...c), min = Math.min(...c), d = max - min, l = (max + min) / 2; return [hue(c, max, d), d < 1e-7 ? 0 : (100 * (max - l)) / Math.min(l, 1 - l), l * 100]; };
const hwbRgb = ([h, w, b]) => { w /= 100; b /= 100; return w + b >= 1 ? Array(3).fill(w / (w + b)) : hslRgb([h, 100, 50]).map((x) => x * (1 - w - b) + w); };
const rgbHwb = (c) => { const max = Math.max(...c), min = Math.min(...c); return [hue(c, max, max - min), min * 100, (1 - max) * 100]; };
/** Every space as [to XYZ D65, from it], with components in the ranges design tokens use (hsl in percent, lab 0 to 100, the rest 0 to 1). */
const SPACES = Object.fromEntries(Object.entries(RGB).map(([k, [m, i, o]]) => { const back = inv(m); return [k, [(v) => mul(m, v.map(i)), (x) => mul(back, x).map(o)]]; }));
const lmsBack = inv(LMS), okBack = inv(OK), d50Back = inv(D50);
SPACES['xyz-d65'] = [(v) => v, (x) => x];
SPACES['xyz-d50'] = [(v) => mul(d50Back, v), (x) => mul(D50, x)];
SPACES.oklab = [(v) => mul(lmsBack, mul(okBack, v).map((x) => x ** 3)), (x) => mul(OK, mul(LMS, x).map(Math.cbrt))];
SPACES.lab = [([l, a, b]) => { const y = (l + 16) / 116, f = [a / 500 + y, y, y - b / 200]; return mul(d50Back, [f[0] ** 3 > E ? f[0] ** 3 : (116 * f[0] - 16) / K, l > K * E ? y ** 3 : l / K, f[2] ** 3 > E ? f[2] ** 3 : (116 * f[2] - 16) / K].map((x, i) => x * W50[i])); },
  (x) => { const f = mul(D50, x).map((v, i) => v / W50[i]).map((v) => (v > E ? Math.cbrt(v) : (K * v + 16) / 116)); return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])]; }];
SPACES.oklch = [(v) => SPACES.oklab[0](square(v)), (x) => polar(SPACES.oklab[1](x))];
SPACES.lch = [(v) => SPACES.lab[0](square(v)), (x) => polar(SPACES.lab[1](x))];
SPACES.hsl = viaRgb(hslRgb, rgbHsl);
SPACES.hwb = viaRgb(hwbRgb, rgbHwb);

const DIRECT = { srgb: (v) => v, hsl: hslRgb, hwb: hwbRgb }; // no detour through XYZ, so a half rounds as in a browser
const h2 = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255 + 1e-9).toString(16).padStart(2, '0');
/** Components in a space as #rrggbb, or #rrggbbaa when it is see-through. What sRGB can't show is cut at its edge. */
export function componentsToHex(space, components, alpha = 1) {
  const s = SPACES[space], v = components.map((x) => (x === 'none' || x == null ? 0 : +x));
  if (!s || v.length !== 3 || v.some((x) => !Number.isFinite(x))) return '';
  const rgb = DIRECT[space] ? DIRECT[space](v) : SPACES.srgb[1](s[0](v)), a = alpha === 'none' || alpha == null ? 1 : +alpha;
  return `#${rgb.map(h2).join('')}${a < 1 ? h2(a) : ''}`;
}
const split = (hex) => { const h = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(hex).trim()); return h && { rgb: [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16) / 255), a: h[2] ? parseInt(h[2], 16) / 255 : 1 }; };
export function hexToComponents(hex, space) { const c = split(hex); return c && SPACES[space] ? (space === 'srgb' ? c.rgb : SPACES[space][1](SPACES.srgb[0](c.rgb))) : null; }
const alphaText = (a) => String(+a.toFixed(h2(+a.toFixed(2)) === h2(a) ? 2 : 3));

// which numbers a function takes: the space, and what 100% is for each component
const FN = { rgb: ['srgb', [255, 255, 255]], hsl: ['hsl', [360, 100, 100]], hwb: ['hwb', [360, 100, 100]], lab: ['lab', [100, 125, 125]], lch: ['lch', [100, 150, 360]], oklab: ['oklab', [1, 0.4, 0.4]], oklch: ['oklch', [1, 0.4, 360]] };
const HUE = { hsl: 0, hwb: 0, lch: 2, oklch: 2 }, TURN = { deg: 1, '': 1, rad: 180 / Math.PI, grad: 0.9, turn: 360 };
const NUM = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?`;
/** A color as CSS writes it, taken apart, or null: { space, v, alpha, and how it is written }. */
function parse(css) {
  const s = String(css).trim(), low = s.toLowerCase();
  const hx = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (hx && [3, 4, 6, 8].includes(hx[1].length)) { const h = hx[1].length < 5 ? [...hx[1]].map((c) => c + c).join('') : hx[1], c = split(`#${h}`); return { kind: 'hex', space: 'srgb', v: c.rgb, alpha: c.a, short: hx[1].length < 5, upper: /[A-F]/.test(hx[1]) && !/[a-f]/.test(hx[1]), had: h.length === 8 }; }
  if (names.has(low)) { const c = split(`#${names.get(low)}`); return { kind: 'name', space: 'srgb', v: c.rgb, alpha: c.a }; }
  // Tailwind 3 and shadcn keep the three numbers of an hsl() alone: 222.2 47.4% 11.2%
  const bare = new RegExp(`^${NUM}(?:deg)?\\s+${NUM}%\\s+${NUM}%$`, 'i').test(s), m = bare ? [s, 'hsl', s] : /^(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(\s*([^()]*?)\s*\)$/i.exec(s);
  if (!m) return null;
  let fn = m[1].toLowerCase(), body = m[2], space;
  if (fn === 'color') { const p = /^([\w-]+)\s+/.exec(body); space = p && { xyz: 'xyz-d65' }[p[1]] || p?.[1]; if (!SPACES[space] || !/^(srgb|srgb-linear|display-p3|a98-rgb|xyz-d65|xyz-d50)$/.test(space)) return null; body = body.slice(p[0].length); } else space = FN[fn][0];
  const parts = [...body.matchAll(new RegExp(`(${NUM}|none)(%|deg|rad|grad|turn)?`, 'gi'))], seps = [];
  let at = 0;
  for (const p of parts) { seps.push(body.slice(at, p.index)); at = p.index + p[0].length; }
  if (body.slice(at).trim() || parts.length < 3 || parts.length > 4 || seps[0] || seps.slice(1).some((x) => !/^\s*[,/]?\s*$/.test(x) || !x)) return null;
  const full = fn === 'color' ? [1, 1, 1] : FN[fn][1];
  const v = parts.slice(0, 3).map((p, i) => { const n = p[1].toLowerCase() === 'none' ? 0 : +p[1], u = (p[2] || '').toLowerCase(); return i === HUE[fn] ? n * (TURN[u] ?? 1) : u === '%' ? (n / 100) * full[i] : n; });
  const a = parts[3], alpha = a ? (a[1].toLowerCase() === 'none' ? 0 : a[2] === '%' ? +a[1] / 100 : +a[1]) : 1;
  return { kind: 'fn', fn, space, v: fn === 'rgb' ? v.map((x) => x / 255) : v, alpha, parts, seps, full, text: s, body, bare };
}
/** '#rrggbb' or '#rrggbbaa' for any CSS color, or '' when it isn't one (or needs the page to work it out: var(), color-mix()). */
export function cssToHex(css) { const p = parse(css); return p ? componentsToHex(p.space, p.v, p.alpha) : ''; }
/** The color `hex` written the way `old` is: the same function, separators, units and about as many decimals. */
export function cssLike(old, hex) {
  const p = parse(old), c = split(hex);
  if (!p || !c) return null;
  if (p.kind !== 'fn') {
    let h = `${c.rgb.map(h2).join('')}${c.a < 1 || p.had ? h2(c.a) : ''}`;
    if (p.short && /^(?:(.)\1)+$/.test(h)) h = [...h].filter((_, i) => i % 2 === 0).join('');
    return `#${p.upper ? h.toUpperCase() : h}`;
  }
  const want = componentsToHex('srgb', c.rgb), v = p.fn === 'rgb' ? c.rgb.map((x) => x * 255) : hexToComponents(hex, p.space);
  const shown = v.map((x, i) => { const u = (p.parts[i][2] || '').toLowerCase(); return i === HUE[p.fn] ? x / (TURN[u] ?? 1) : u === '%' ? (x / p.full[i]) * 100 : x; });
  const had = p.parts.slice(0, 3).map((x) => (x[1].split('.')[1] || '').replace(/e.*/i, '').length);
  for (let more = 0; more < 8; more++) { // as few decimals as still give exactly this color
    let out = '';
    shown.forEach((x, i) => { const n = +x.toFixed(had[i] + more); out += `${i ? p.seps[i] : ''}${Object.is(n, -0) ? 0 : n}${p.parts[i][2] || ''}`; });
    const a = p.parts[3];
    if (a) out += `${p.seps[3]}${a[2] === '%' ? `${+(c.a * 100).toFixed(1)}%` : alphaText(c.a)}`; else if (c.a < 1) { if (p.bare) return null; out += p.seps[1].includes(',') ? `, ${alphaText(c.a)}` : ` / ${alphaText(c.a)}`; }
    const text = p.bare ? out : p.text.replace(p.body, () => out);
    if (cssToHex(text).slice(0, 7) === want) return text;
  }
  return null;
}
