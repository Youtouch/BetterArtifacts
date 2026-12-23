// LOWLIGHT: four moving posters for one festival. `make` draws any of them from its tokens and the time in the loop.
import { THREE, Pipeline, Pass, clamp, lerp, smooth } from '../lib/index.js';
import { ready, loaded, Layers } from './type.js';
import * as Today from './today.js'; import * as Riso from './riso.js'; import * as Chrome from './chrome.js'; import * as Beam from './beam.js';
import { OPTIONS, LOOP } from './options.js';
export { THREE, Pipeline, OPTIONS, LOOP };

const rgb = (h) => { const n = parseInt(String(h).slice(1, 7), 16) || 0; return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const TAU = Math.PI * 2;
/** How melted the letters are through the loop: let go like a spring at its start (a little past their shape, then still),
 *  whole until 4.9 s, then running. 1 is a pool. */
export const melting = (t) => (t < 2 ? Math.exp(-5 * t) * (Math.cos(9 * t) + (5 / 9) * Math.sin(9 * t)) * smooth(2, 1.2, t) : smooth(4.9, 7.5, t));
/** Where the printed eye looks, in frames of its 8 a second: [frame, x, y, pupil], held between, with one frame on the way. */
const GAZE = [[0, 0, 0, 1], [7, -1.15, .05, .9], [14, 1.2, .1, .9], [21, -.8, 1, .95], [24, 0, 1.12, .95], [27, .85, 1, .95], [31, 0, 0, 1], [36, 0, 0, 1.5], [39, 0, 0, 1.36], [41, 0, 0, 1.46], [46, 0, 0, 1.3], [49, .9, -.95, .85], [55, -.9, -.95, .85], [60, 0, 0, 1]];
const LID = [.62, .16, 0, 0, .4, .9]; // frames 30 to 35
function gaze(f) { let i = GAZE.length - 1; while (GAZE[i][0] > f) i--; const b = GAZE[i], a = GAZE[Math.max(0, i - 1)], u = f === b[0] ? .55 : f === b[0] + 1 ? 1.06 : 1; return [1, 2, 3].map((n) => lerp(a[n], b[n], u)); }
// Print dots, slipped colors and paper, for the posters that are not printed to begin with.
const POST = /* glsl */`precision highp sampler2D; uniform sampler2D src; uniform vec2 res; uniform float dots, shift, fibre;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ vec2 p=vec2(v.x,1.-v.y)*vec2(1080.,1350.), k=1./vec2(1080.,1350.); float px=1080./res.x;
  vec2 a=vec2(-.8,.5)*shift*k,b=vec2(.7,.6)*shift*k; vec3 c=vec3(texture(src,v+a).r,texture(src,v).g,texture(src,v+b).b);
  if(dots>=2.){ vec3 t; for(int i=0;i<3;i++){ float r=.26+.52*float(i),cs=cos(r),sn=sin(r); vec2 q=mat2(cs,sn,-sn,cs)*p*6.28318/dots; t[i]=.5-.25*(cos(q.x)+cos(q.y)); } float w=max(.06,1.7*px/dots); c=mix(c,smoothstep(t-w,t+w,c),.85); }
  float wear=smoothstep(.62,.88,n(p*.33)*.6+n(p*.71+9.)*.4); c=mix(c,mix(c*(.86+.2*n(p*vec2(.02,.2))),vec3(.93,.9,.84),wear*.55),fibre); o=vec4(c,1.); }`;

export function make({ renderer, pipe }) {
  const layers = new Layers(), res = new THREE.Vector2(), today = Today.make(), riso = Riso.make(), chrome = Chrome.make(), beam = Beam.make();
  const lin = (h) => { const c = rgb(h); return c.set(c.x ** 2.2, c.y ** 2.2, c.z ** 2.2); };
  const post = new Pass(POST, { src: null, res, dots: 0, shift: 0, fibre: 0 }); let page = null, out = null;
  const draw = {
    today(k, t, w, h) {
      const q = (t / LOOP) * TAU, m = k.move, a = (k.angle * Math.PI) / 180, dx = 130 * Math.sin(q) * m, dy = -Math.cos(q) * 330 * m;
      today.set({ ink: layers.get(`t${k.weight}|${k.size}|${k.tilt}|${k.small}`, w, h, (g) => Today.paint(g, k)), res, back: rgb(k.back), c1: rgb(k.color1), c2: rgb(k.color2), c3: rgb(k.color3), disc: new THREE.Vector3(640 + dx * Math.cos(a) - dy * Math.sin(a), 700 + dx * Math.sin(a) + dy * Math.cos(a), 290), melt: .8 * melting(t) * k.melt, glow: k.glow }).render(renderer, out);
    },
    riso(k, t, w, h) {
      const f = t * 8, n = LOOP * 8, spin = (k.angle * Math.PI) / 180 + (f / n) * TAU, fr = Math.floor(f + 1e-3) % n, blink = LID[fr - 30] ?? 1, [gx, gy, wide] = gaze(fr);
      const look = new THREE.Vector2(gx * k.move, gy * k.move);
      riso.set({ ink: layers.get(`r${k.weight}|${k.size}|${k.tilt}|${k.small}`, w, h, (g) => Riso.paint(g, k)), res, eye: new THREE.Vector2(...Riso.EYE), look, paper: rgb(k.back), c1: rgb(k.color1), c2: rgb(k.color2), c3: rgb(k.color3), dots: k.dots, shift: k.shift, fibre: k.paper, grain: k.grain, spin, lid: blink, wide: lerp(1, wide, Math.min(1, k.move)), fr, move: k.move, glow: k.glow, tilt: (k.tilt * Math.PI) / 180, size: k.size, beams: 2, melt: .8 * melting(f / 8) * k.melt }).render(renderer, null);
    },
    chrome(k, t, w, h) {
      chrome.set({ ...chrome.fields(), text: layers.get(`c${k.small}`, w, h, (g) => Chrome.paint(g, k)), res, back: lin(k.back), c1: lin(k.color1), c2: lin(k.color2), c3: lin(k.color3), melt: melting(t) * k.melt, snap: t > .12 && t < 2 ? (t - .12) / 1.6 : 0, ph: t / LOOP, lamp: (k.angle * Math.PI) / 180 + .35 * k.move * Math.sin((t / LOOP) * TAU), film: k.film, haze: k.haze, weight: k.weight * .8, size: k.size, tilt: (k.tilt * Math.PI) / 180, drips: k.drips, move: k.move, gloss: 1 });
      pipe.render({ draw: (T) => chrome.render(renderer, T), w, h, time: t, out, look: { cut: .75, bloom: .05 + .16 * k.glow, vignette: .25, fringe: 0, grain: k.grain, levels: 5, saturation: 1.08 } });
    },
    beam(k, t, w, h) {
      // one slow turn: over the top from left to right through the title's moment, back low, never at rest and never past the outer letters
      const q = ((t - 1) / LOOP) * TAU, x = (Math.sin(q) - .05 * Math.sin(3 * q)) * .37 * k.move, a = (k.angle * Math.PI) / 180;
      const lamp = new THREE.Vector3(x * Math.cos(a), .49 + x * Math.sin(a) + .12 * Math.cos(q) * k.move, -.62);
      const dark = lin(k.back), lum = Math.max(dark.x, dark.y, dark.z); if (lum > .035) dark.multiplyScalar(.035 / lum); // a night scene stays night, whatever paper it is given
      const v = { slit: layers.get(`b${k.weight}|${k.size}|${k.tilt}`, 1024, 1024, (g) => Beam.slits(g, k), { mip: true }), text: layers.get(`bt${k.small}`, w, h, (g) => Beam.paint(g, k)), lamp, soft: .02, ph: t / LOOP, melt: .8 * melting(t) * k.melt, res, back: dark, c1: lin(k.color1), c2: lin(k.color2), c3: lin(k.color3), haze: k.haze, shift: 0 };
      pipe.render({ draw: (T) => beam.draw(renderer, T, w, h, v, 1), w, h, time: t, out, look: { cut: .75, bloom: .06 + .2 * k.glow, vignette: .35, fringe: .003, grain: k.grain, levels: 6, saturation: 1.05 } });
    },
  };
  const num = 'weight size tilt small move angle glow dots shift paper grain melt drips film haze'.split(' ');
  return {
    ready,
    frame({ tokens, t, w, h }) {
      if (!loaded()) { renderer.setRenderTarget(null); renderer.clear(); return; }
      const k = { ...tokens }; for (const n of num) k[n] = Number(tokens[n]) || 0;
      const fps = Number(tokens.frames) || 0; if (fps) t = Math.floor(t * fps + 1e-4) / fps;
      const print = tokens.poster !== 'riso' && (k.dots >= 2 || k.shift > 0 || k.paper > 0);
      if (print) { if (!page) page = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); if (page.width !== w || page.height !== h) page.setSize(w, h); }
      out = print ? page : null; res.set(w, h); draw[tokens.poster](k, t, w, h);
      if (print) post.set({ src: page.texture, dots: k.dots, shift: k.shift, fibre: k.paper }).render(renderer, null);
    },
  };
}
