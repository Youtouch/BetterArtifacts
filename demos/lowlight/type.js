// The posters' lettering: fonts, the strict small-text grid, and masks drawn with Canvas 2D at the size they are shown.
import * as THREE from 'three';
import anton from './fonts/anton.woff2'; import bowlby from './fonts/bowlby.woff2'; import archivo from './fonts/archivo.woff2';
import archivox from './fonts/archivox.woff2'; import grotesk from './fonts/grotesk.woff2'; import jetmono from './fonts/jetmono.woff2';

export const W = 1080, H = 1350;
const FACES = { 'LL Anton': anton, 'LL Print': bowlby, 'LL Text': archivo, 'LL Wide': archivox, 'LL Round': grotesk, 'LL Mono': jetmono };
let version = 0;
export const loaded = () => version > 0;
/** Resolves when every face can be drawn. In a browser through FontFace; in the lab through the canvas package. */
export const ready = (async () => {
  if (typeof FontFace !== 'undefined') await Promise.all(Object.entries(FACES).map(async ([n, src]) => document.fonts.add(await new FontFace(n, `url(${src})`).load())));
  else globalThis.addFace && Object.entries(FACES).forEach(([n, src]) => globalThis.addFace(Uint8Array.from(atob(src.split(',')[1]), (c) => c.charCodeAt(0)), n)); // drawing without a browser
  version++;
})();

/** One line of text with even letter spacing (canvas letterSpacing is not in every browser), its strokes grown by `fat` px. Gives its width. */
export function line(g, s, x, y, track = 0, align = 0, fat = 0) {
  const ws = [...s].map((c) => g.measureText(c).width + track), full = g.measureText(s).width + track * (s.length - 1);
  const put = (c, at) => { g.fillText(c, at, y); if (fat) { g.strokeStyle = g.fillStyle; g.lineWidth = fat; g.lineJoin = 'round'; g.strokeText(c, at, y); } };
  if (!track) { put(s, x - full * align); return full; }
  let at = x - full * align; [...s].forEach((c, i) => { put(c, at); at += ws[i]; }); return full;
}
/** A word stretched to fill a box: x, y are its top left, w and h its size, `fat` grows the strokes (px). */
export function word(g, s, x, y, w, h, fat = 0) {
  const m = g.measureText(s), a = m.actualBoundingBoxAscent, b = m.actualBoundingBoxDescent, l = m.actualBoundingBoxLeft, r = m.actualBoundingBoxRight;
  g.save(); const sx = w / (l + r), sy = h / (a + b); g.translate(x + l * sx, y + a * sy); g.scale(sx, sy); g.fillText(s, 0, 0);
  if (fat > 0) { g.lineWidth = (fat * 2) / Math.sqrt(sx * sy); g.lineJoin = 'miter'; g.miterLimit = 3; g.strokeStyle = g.fillStyle; g.strokeText(s, 0, 0); }
  if (fat < 0) { g.globalCompositeOperation = 'source-over'; g.lineWidth = (-fat * 2) / Math.sqrt(sx * sy); g.lineJoin = 'miter'; g.miterLimit = 3; g.strokeStyle = '#000'; g.strokeText(s, 0, 0); }
  g.restore();
}

export const INFO = {
  line1: 'A festival of', line2: 'light and sound', nights: '3 nights', place: 'Port Alder', dates: '12–14 March',
  days: [['Fri 12', 'Volt Choir', 'Paper Comet'], ['Sat 13', 'Halogen Club', 'Sable Arcade'], ['Sun 14', 'Tin Meridian', 'Slow Voltage']],
};
export const X = [60, 390, 720], R = 1020; // three columns, one margin

/** A cache of canvas textures: `get(key, w, h, paint)` paints in poster units (1080 x 1350) and repaints only for a new key or size. */
export class Layers {
  constructor() { this.m = new Map(); }
  get(key, w, h, paint, { mip = false } = {}) {
    const k = `${key}|${w}x${h}|${version}`; let t = this.m.get(k);
    if (t) { this.m.delete(k); this.m.set(k, t); return t; }
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.scale(w / W, h / H); g.textBaseline = 'alphabetic'; g.globalCompositeOperation = 'lighter';
    paint(g);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
    this.m.set(k, t);
    if (this.m.size > 14) { const [k0, old] = this.m.entries().next().value; old.dispose(); this.m.delete(k0); }
    return t;
  }
}

/** Letters that sag like wax: how far (px) the drawing at p (px) has run down. `m` 0 is still, 1 is melting. */
export const SAG = /* glsl */`vec2 sag(vec2 p, float m){ return vec2(p.x+m*12.*sin(p.y*.017+1.), p.y-m*(30.+34.*sin(p.x*.0117+1.3)+26.*sin(p.x*.0271+2.))*smoothstep(150.,1000.,p.y+250.)); }`;
