// How a layer mixes with what is under it, as painting apps do it (the W3C's compositing formulas, which they share).
// https://www.w3.org/TR/compositing-1/#blending

const { min, max, sqrt, abs } = Math;
const EACH = { // one color channel at a time: b is under, s is on top, both 0 to 1
  multiply: (b, s) => b * s, screen: (b, s) => b + s - b * s, overlay: (b, s) => EACH.hard(s, b), darken: min, lighten: max,
  dodge: (b, s) => (b === 0 ? 0 : s >= 1 ? 1 : min(1, b / (1 - s))), burn: (b, s) => (b >= 1 ? 1 : s <= 0 ? 0 : 1 - min(1, (1 - b) / s)),
  hard: (b, s) => (s <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
  soft: (b, s) => (s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : sqrt(b)) - b)),
  difference: (b, s) => abs(b - s), exclusion: (b, s) => b + s - 2 * b * s, add: (b, s) => min(1, b + s), subtract: (b, s) => max(0, b - s), divide: (b, s) => (b === 0 ? 0 : b >= s ? 1 : b / s),
};
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], sat = (c) => max(...c) - min(...c);
const setLum = (c, l) => {
  const d = l - lum(c), o = c.map((v) => v + d), y = lum(o), lo = min(...o), hi = max(...o);
  return o.map((v) => { if (lo < 0) v = y + ((v - y) * y) / (y - lo); if (hi > 1) v = y + ((v - y) * (1 - y)) / (hi - y); return v; });
};
const setSat = (c, s) => { const lo = min(...c), hi = max(...c); return c.map((v) => (hi > lo ? ((v - lo) * s) / (hi - lo) : 0)); };
const WHOLE = { // the color as a whole
  hue: (b, s) => setLum(setSat(s, sat(b)), lum(b)), saturation: (b, s) => setLum(setSat(b, sat(s)), lum(b)), color: (b, s) => setLum(s, lum(b)), luminosity: (b, s) => setLum(b, lum(s)),
};
export const blends = (mode) => mode === 'normal' || mode in EACH || mode in WHOLE;

/** A layer { x, y, width, height, data, opacity } mixed into a picture of RGBA pixels W wide and H tall, both with straight alpha.
 * `strong`: over see-through pixels Aseprite mixes a little more than the formula says, so its files need it to look as they do there. */
export function mix(to, W, H, l, mode = 'normal', strong = false) {
  const each = EACH[mode], whole = WHOLE[mode], k = (l.opacity ?? 1) / 255, src = l.data;
  for (let y = max(0, l.y), y1 = min(H, l.y + l.height); y < y1; y++) for (let x = max(0, l.x), x1 = min(W, l.x + l.width); x < x1; x++) {
    const s = ((y - l.y) * l.width + x - l.x) * 4, d = (y * W + x) * 4, a = src[s + 3] * k;
    if (!a) continue;
    const u = to[d + 3] / 255, r = a + u - a * u;
    if (u && (each || whole)) {
      const under = [to[d] / 255, to[d + 1] / 255, to[d + 2] / 255], top = [src[s] / 255, src[s + 1] / 255, src[s + 2] / 255], mixed = whole ? whole(under, top) : null, m = strong ? 1 - (1 - u) * (1 - u * a) : u;
      for (let c = 0; c < 3; c++) to[d + c] = ((top[c] * a * (1 - m) + under[c] * u * (1 - a) + (whole ? mixed[c] : each(under[c], top[c])) * a * m) / r) * 255;
    } else for (let c = 0; c < 3; c++) to[d + c] = (src[s + c] * a + to[d + c] * u * (1 - a)) / r;
    to[d + 3] = r * 255;
  }
}
