// Last year's poster: two flat colors, huge condensed type, one disc that sinks through it.
import { Pass } from '../lib/index.js';
import { INFO as I, X, line, word, SAG } from './type.js';

export function paint(g, k) {
  const s = k.small; g.fillStyle = '#f00'; g.font = '400 400px "LL Anton"';
  g.save(); g.translate(540, 690); g.rotate((k.tilt * Math.PI) / 180); g.scale(k.size, k.size); g.translate(-540, -690);
  word(g, 'LOW', 60, 196, 960, 500, k.weight); word(g, 'LIGHT', 60, 726, 960, 404, k.weight); g.restore();
  g.globalCompositeOperation = 'lighter'; g.fillStyle = '#0f0';
  g.font = `650 ${42 * s}px "LL Text"`; const a = 45 * s, y0 = 84, b = .8;
  line(g, I.line1, X[0], y0, 0, 0, b); line(g, I.line2, X[0], y0 + a, 0, 0, b);
  line(g, I.nights, X[1], y0, 0, 0, b); line(g, I.place, X[1], y0 + a, 0, 0, b);
  line(g, I.dates, X[2], y0, 0, 0, b);
  I.days.forEach((d, i) => d.forEach((q, j) => line(g, q, X[i], 1214 + (j + (j ? .25 : 0)) * a, 0, 0, b)));
  g.fillRect(60, 1160, 960, 4);
}
export const make = () => new Pass(/* glsl */`precision highp sampler2D; uniform sampler2D ink; uniform vec2 res; uniform vec3 back, c1, c2, c3, disc; uniform float melt, glow;
${SAG}
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
void main(){ vec2 p=vec2(v.x,1.-v.y)*vec2(1080.,1350.); float px=1080./res.x; vec2 q=sag(p,melt); float t=texture(ink,vec2(q.x/1080.,1.-q.y/1350.)).r, s=texture(ink,v).g;
  float r=length(p-disc.xy)-disc.z, d=clamp(.5-r/px,0.,1.); float on=glow*exp(-max(r,0.)/160.)*.8;
  vec3 col=mix(lin(back),lin(c2),max(d,on)); col=mix(col,mix(lin(c1),lin(back),d),t); col=mix(col,mix(lin(c3),lin(back),d),s); // where the disc crosses the type, the two swap
  o=vec4(pow(col,vec3(1./2.2)),1.); }`, Object.fromEntries('ink res back c1 c2 c3 disc melt glow'.split(' ').map((k) => [k, 0])));
