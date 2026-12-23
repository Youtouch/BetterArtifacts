// Liquid chrome: letters poured as real metal. A height field is solved once from the drawn letters (the shape a drop
// of liquid takes on that outline), then bent, melted and dripped in the shader, and lit by a studio of colored lamps.
import * as THREE from 'three';
import { Pass } from '../lib/index.js';
import { INFO as I, X, line } from './type.js';

export function paint(g, k) {
  const s = k.small; g.fillStyle = '#0f0'; g.font = `620 ${36 * s}px "LL Wide"`; const a = 45 * s, b = 1.2;
  line(g, I.line1, 60, 78, 0, 0, b); line(g, I.line2, 60, 78 + a, 0, 0, b); line(g, I.dates, 1020, 78, 0, 1, b); line(g, `${I.nights}, ${I.place}`, 1020, 78 + a, 0, 1, b);
  I.days.forEach((d, i) => d.forEach((q, j) => line(g, q, X[i], 1212 + (j + (j ? .25 : 0)) * a, 0, 0, b)));
}
// Letters as strokes that swell and taper: [x, y, radius] along a smooth path, in poster units.
const S = {
  L1: [[[84, 168, 1], [96, 250, 30], [102, 380, 47], [102, 505, 50], [116, 590, 50], [190, 614, 44], [276, 604, 22], [340, 590, 1]]],
  O: [[[498, 236, 32], [408, 272, 40], [366, 400, 49], [390, 540, 49], [488, 618, 42], [584, 574, 40], [622, 440, 47], [598, 298, 45], [498, 236, 32]]],
  W: [[[676, 160, 1], [712, 250, 30], [730, 410, 42], [756, 552, 43], [788, 600, 38], [822, 520, 36], [846, 380, 28], [858, 290, 10]], [[848, 340, 18], [866, 460, 36], [896, 566, 42], [926, 600, 38], [960, 510, 40], [988, 350, 34], [1014, 240, 21], [1050, 150, 1]]],
  L2: [[[62, 664, 1], [82, 750, 28], [88, 880, 42], [90, 990, 44], [106, 1052, 41], [160, 1068, 31], [228, 1052, 1]]],
  I: [[[276, 630, 1], [278, 730, 27], [278, 860, 39], [278, 980, 39], [276, 1066, 25], [270, 1150, 1]]],
  G: [[[590, 742, 1], [545, 716, 22], [482, 706, 33], [420, 756, 39], [396, 880, 43], [414, 1006, 41], [482, 1068, 37], [548, 1032, 36], [560, 950, 34], [552, 902, 27]], [[464, 890, 1], [505, 892, 20], [552, 896, 27], [590, 888, 1]]],
  H: [[[656, 650, 1], [660, 750, 28], [662, 880, 38], [662, 1000, 37], [658, 1070, 24], [648, 1142, 1]], [[796, 630, 1], [796, 740, 28], [796, 880, 38], [798, 1000, 37], [804, 1070, 24], [816, 1152, 1]], [[662, 902, 27], [728, 890, 20], [796, 894, 27]]],
  T: [[[856, 752, 1], [896, 734, 22], [954, 726, 35], [1010, 714, 22], [1064, 686, 1]], [[954, 726, 33], [956, 850, 39], [954, 980, 39], [948, 1070, 25], [940, 1170, 1]]],
};
const GX = 432, GY = 540; // the field's cells, 2.5 units each
function mask() {
  const c = document.createElement('canvas'); c.width = GX; c.height = GY; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, GX, GY); g.scale(GX / 1080, GY / 1350); g.fillStyle = '#fff';
  const cr = (a, b, c1, d, t) => .5 * (2 * b + (c1 - a) * t + (2 * a - 5 * b + 4 * c1 - d) * t * t + (3 * b - a - 3 * c1 + d) * t * t * t);
  for (const paths of Object.values(S)) for (const p of paths) { const loop = p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1];
    const at = (i) => loop ? p[(i + p.length - 1) % (p.length - 1)] : p[Math.max(0, Math.min(p.length - 1, i))];
    g.beginPath(); for (let i = 0; i < p.length - 1; i++) for (let s = 0; s < 40; s++) { const t = s / 40, q = [0, 1, 2].map((j) => cr(at(i - 1)[j], at(i)[j], at(i + 1)[j], at(i + 2)[j], t)); const r = Math.max(.6, q[2]); g.moveTo(q[0] + r, q[1]); g.arc(q[0], q[1], r, 0, 7); } g.fill('nonzero'); }
  const d = g.getImageData(0, 0, GX, GY).data, m = new Float32Array(GX * GY); for (let i = 0; i < m.length; i++) m[i] = d[i * 4] / 255; return m;
}
function blur(src, w, h, r, times = 3) { // three box blurs, close to a Gaussian
  let a = Float32Array.from(src), b = new Float32Array(src.length);
  for (let n = 0; n < times; n++) for (const [len, count, step, jump] of [[w, h, 1, w], [h, w, w, 1]]) { for (let y = 0; y < count; y++) { let s = 0; const o = y * jump; for (let x = -r; x < len; x++) { if (x + r < len) s += a[o + (x + r) * step]; if (x - r - 1 >= 0) s -= a[o + (x - r - 1) * step]; if (x >= 0) b[o + x * step] = s / (2 * r + 1); } } [a, b] = [b, a]; }
  return a;
}
function swell(m) { // solves "laplacian u = -1 inside, 0 outside" from coarse to fine: u is the square of a drop's height / 2
  const lv = [{ m, w: GX, h: GY }]; while (lv.at(-1).w > 30) { const p = lv.at(-1), w = p.w >> 1, h = p.h >> 1, q = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * p.w + 2 * x; q[y * w + x] = (p.m[i] + p.m[i + 1] + p.m[i + p.w] + p.m[i + p.w + 1]) / 4; } lv.push({ m: q, w, h }); }
  let u = null, pw = 0, ph = 0;
  for (let n = lv.length - 1; n >= 0; n--) { const { m: c, w, h } = lv[n], cell = 2 ** n, v = new Float32Array(w * h), f = cell * cell;
    if (u) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = Math.min(pw - 1.001, Math.max(0, x / 2 - .25)), fy = Math.min(ph - 1.001, Math.max(0, y / 2 - .25)), x0 = fx | 0, y0 = fy | 0, a = fx - x0, b = fy - y0, i = y0 * pw + x0; v[y * w + x] = (u[i] * (1 - a) + u[i + 1] * a) * (1 - b) + (u[i + pw] * (1 - a) + u[i + pw + 1] * a) * b; }
    for (let s = 0; s < ([8, 12, 24, 40, 60][n] ?? 60); s++) for (let o = 0; o < 2; o++) for (let y = 1; y < h - 1; y++) for (let x = 1 + ((y + o) & 1); x < w - 1; x += 2) { const i = y * w + x, k = c[i]; if (k <= 0) { v[i] = 0; continue; } const lam = k >= 1 ? 0 : 6 * (1 - k); v[i] = (v[i - 1] + v[i + 1] + v[i - w] + v[i + w] + k * f) / (4 + lam); }
    u = v; pw = w; ph = h; }
  return u;
}
function outside(m) { const d = new Float32Array(m.length); for (let i = 0; i < d.length; i++) d[i] = m[i] <= 0 ? 1e6 : m[i] >= 1 ? 0 : 1 - m[i]; const s = Math.SQRT2;
  for (let y = 1; y < GY - 1; y++) for (let x = 1; x < GX - 1; x++) { const i = y * GX + x; d[i] = Math.min(d[i], d[i - 1] + 1, d[i - GX] + 1, d[i - GX - 1] + s, d[i - GX + 1] + s); }
  for (let y = GY - 2; y > 0; y--) for (let x = GX - 2; x > 0; x--) { const i = y * GX + x; d[i] = Math.min(d[i], d[i + 1] + 1, d[i + GX] + 1, d[i + GX + 1] + s, d[i + GX - 1] + s); }
  for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) if (!x || !y || x === GX - 1 || y === GY - 1) d[y * GX + x] = d[Math.min(GY - 2, Math.max(1, y)) * GX + Math.min(GX - 2, Math.max(1, x))];
  return d; }

let fields = null;
function build() {
  if (fields) return fields; const m = mask(), u = swell(m), d = outside(m), g = blur(m, GX, GY, 7), far = blur(m, GX, GY, 16), c2 = 2.5 * 2.5, e = blur(u.map((q, i) => q * c2 - 40 * Math.max(0, d[i] - .3) * 2.5 - 30), GX, GY, 1, 4);
  const px = new Float32Array(GX * GY * 4); // height field, melted field, for the shader's smooth lookup (y up)
  for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) { const i = y * GX + x, o = i * 4; px[o] = e[i]; px[o + 1] = (g[i] - .33) * 2300; }
  const field = new THREE.DataTexture(px, GX, GY, THREE.RGBAFormat, THREE.FloatType); field.needsUpdate = true;
  const w = 108, h = 135, soft = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * 4 + 2) * GX + x * 4 + 2, o = ((h - 1 - y) * w + x) * 4; soft[o] = g[i] * 255; soft[o + 1] = far[i] * 255; soft[o + 3] = 255; }
  const near = new THREE.DataTexture(soft, w, h); near.minFilter = near.magFilter = THREE.LinearFilter; near.needsUpdate = true;
  return (fields = { field, near });
}

const FRAG = /* glsl */`precision highp sampler2D; uniform highp sampler2D field; uniform sampler2D near, text; uniform vec2 res; uniform vec3 back, c1, c2, c3; uniform float melt, snap, ph, lamp, film, haze, weight, size, tilt, drips, move, gloss;
#define TAU 6.2831853
float px; vec2 ga, gb;
vec2 fetch(vec2 p){ vec2 q=p/2.5-.5, f=fract(q); ivec2 i=ivec2(floor(q));
  vec4 wx=vec4(pow(1.-f.x,3.),3.*f.x*f.x*f.x-6.*f.x*f.x+4.,-3.*f.x*f.x*f.x+3.*f.x*f.x+3.*f.x+1.,f.x*f.x*f.x)/6., wy=vec4(pow(1.-f.y,3.),3.*f.y*f.y*f.y-6.*f.y*f.y+4.,-3.*f.y*f.y*f.y+3.*f.y*f.y+3.*f.y+1.,f.y*f.y*f.y)/6.;
  vec4 dx=vec4(-(1.-f.x)*(1.-f.x),3.*f.x*f.x-4.*f.x,-3.*f.x*f.x+2.*f.x+1.,f.x*f.x)*.5, dy=vec4(-(1.-f.y)*(1.-f.y),3.*f.y*f.y-4.*f.y,-3.*f.y*f.y+2.*f.y+1.,f.y*f.y)*.5;
  vec2 s=vec2(0.),sx=s,sy=s; for(int y=0;y<4;y++){ vec2 r=vec2(0.),rx=r; for(int x=0;x<4;x++){ vec2 c=texelFetch(field,clamp(i+ivec2(x-1,y-1),ivec2(0),ivec2(431,539)),0).rg; r+=c*wx[x]; rx+=c*dx[x]; } s+=r*wy[y]; sx+=rx*wy[y]; sy+=r*dy[y]; }
  ga=vec2(sx.r,sy.r)/2.5; gb=vec2(sx.g,sy.g)/2.5; return s; }
// how far (px) the metal at p has run: the upper row hangs and stretches, the lower one is pushed down into the pool
float run(vec2 p){ float w=.5+.27*sin(p.x*.0172+.9+.35*sin(ph*TAU))+.25*sin(p.x*.0391+2.2);
  return melt*(36.+178.*w)*(.22+.78*smoothstep(130.,700.,p.y))*(1.-smoothstep(690.,1150.,p.y)); }
vec2 bend(vec2 p){ // the metal sags and sways; every wave comes back to its start in one loop
  float m=max(melt,0.); vec2 q=p; q.y-=run(p);
  q.x+=m*(15.*sin(p.y*.015+ph*TAU*2.)+7.*sin(p.y*.037-ph*TAU+p.x*.01))+move*2.6*sin(p.y*.013+ph*TAU*2.+1.);
  q.y+=move*2.6*sin(p.x*.012-ph*TAU*2.);
  return q; }
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x+s*p.y,-s*p.x+c*p.y); }
float smax(float a,float b,float k,inout vec2 g1,vec2 g2){ float h=clamp(.5+.5*(a-b)/k,0.,1.); g1=mix(g2,g1,h); return mix(b,a,h)+k*h*(1.-h); }
float metal(vec2 p,out vec2 g){
  vec2 c=vec2(540.,640.), p0=rot(p-c,tilt)/size+c; vec2 q=bend(p0), ex=bend(p0+vec2(1.,0.))-q, ey=bend(p0+vec2(0.,1.))-q;
  vec2 f=fetch(q); float m=clamp(melt,-.2,1.); float u=mix(f.x+weight*34.,f.y+weight*34.,m); vec2 gr=mix(ga,gb,m); g=vec2(dot(gr,ex),dot(gr,ey));
  vec2 past=max(abs(q-vec2(540.,675.))-vec2(530.,665.),0.); u-=60.*length(past); gr-=60.*sign(q-540.)*step(.01,past); g=vec2(dot(gr,ex),dot(gr,ey)); // nothing beyond the drawn letters
  g=rot(g,-tilt)/size;
  if(melt>.01){ // the melt: ropes run off the upper letters over the lower ones, and it all gathers in a pool
    float M=clamp(melt,0.,1.);
    for(int i=0;i<9;i++){ vec4 D=i==0?vec4(112.,606.,250.,25.):i==1?vec4(214.,622.,120.,17.):i==2?vec4(430.,592.,330.,21.):i==3?vec4(506.,632.,190.,30.):i==4?vec4(584.,590.,90.,17.):i==5?vec4(770.,606.,205.,26.):i==6?vec4(850.,480.,240.,15.):i==7?vec4(934.,608.,64.,28.):vec4(1000.,470.,120.,14.);
      float k=smoothstep(.04*float((i*5)%9),1.,M), len=k*D.z+10., y0=D.y+run(vec2(D.x,D.y+60.))*.8-26., y1=y0+26.+len, x=p0.x-D.x-(5.*sin(p0.y*.021+D.x+ph*TAU*2.)*k), s=clamp((p0.y-y0)/(y1-y0),0.,1.);
      float r=D.w*k*(mix(1.05,.44,smoothstep(0.,.55,s))+.62*smoothstep(.72,1.,s)); vec2 b=vec2(x,p0.y-clamp(p0.y,y0,y1)); b.y*=.8;
      vec2 gn=-2.*b; float un=r*r-dot(b,b); u=smax(u,un,260.*k+1.,g,gn); }
    float yc=1112.+7.*sin(p0.x*.013+ph*TAU)+5.*sin(p0.x*.029-ph*TAU*2.), e=smoothstep(30.,190.,p0.x)*(1.-smoothstep(900.,1052.,p0.x)), H=(36.+7.*sin(p0.x*.019+1.))*smoothstep(.1,1.,M)*e; float dy=p0.y-yc;
    vec2 gn=vec2(2.*dy*(.09*cos(p0.x*.013+ph*TAU)+.145*cos(p0.x*.029-ph*TAU*2.)),-2.*dy); u=smax(u,H*H-dy*dy-700.*(1.-smoothstep(0.,.5,H/36.)),520.*M*e+1.,g,gn); }
  // drops that swell under a letter, stretch and let go, and are gone before the small print
  for(int i=0;i<7;i++){ if(float(i)>=drips) break; vec4 D=i==0?vec4(946.,1110.,.0,24.):i==1?vec4(110.,1086.,.37,22.):i==2?vec4(482.,1098.,.62,26.):i==3?vec4(806.,1090.,.21,16.):i==4?vec4(276.,1090.,.8,17.):i==5?vec4(188.,650.,.5,17.):vec4(656.,1090.,.93,17.);
    float k=fract(ph+D.z+.02), grow=smoothstep(0.,.5,k), fall=max(0.,k-.52)/.2; float len=grow*(36.+D.w*1.3)*(.4+.6*move), y1=D.y+len+fall*fall*520.+(D.y<1000.?run(vec2(D.x,D.y+60.)):0.), gone=smoothstep(1122.,1166.,y1+D.w*.4), r=D.w*(.45+.55*grow)*(1.-gone);
    float hang=1.-smoothstep(.5,.58,k); float yb=D.y-36., x=p0.x-D.x-3.*sin(p0.y*.03+ph*TAU);
    vec2 a=vec2(x,p0.y-y1); float lim=k>.76?0.:1.; r*=lim; float st=1.+fall*.8; vec2 aa=a*vec2(1.,1./st); float ud=(r*r-dot(aa,aa)*.9)*1.1-900.*gone; vec2 gd=-2.*a*vec2(1.,1./(st*st))*.99;
    float yy=clamp(p0.y,yb,D.y+len), rr=mix(D.w*.8,D.w*.32,clamp((yy-yb)/(len+37.),0.,1.))*mix(.0,1.,hang); vec2 b=vec2(x,p0.y-yy); float un=(rr*rr-dot(b,b))-(1.-hang)*900.; vec2 gn=-2.*b;
    float un2=smax(ud,un,140.,gd,gn); if(k<.76) u=smax(u,un2,200.,g,gd); }
  return u; }
float bar(float x,float a,float b,float s){ return smoothstep(a-s,a+s,x)*(1.-smoothstep(b-s,b+s,x)); }
vec3 studio(vec2 r,float s){ // what the metal sees: a black room with a few big colored lamps. r: where on the mirror ball
  r=rot(r,lamp); float rr=length(r); s=max(s,.012);
  vec3 c=vec3(.012,.012,.02)+c3*.05*smoothstep(-.2,1.,-r.y);
  float s1=s+.05, sw=.06*sin(r.x*5.+ph*TAU);
  c+=c1*4.*bar(r.x,-.80,-.2,s1*.7)*bar(r.y+sw,-.76,-.42,s1*.7);            // green, high on the left
  c+=c2*4.6*bar(r.x,.42,.9,s1*.8)*bar(r.y+r.x*.35+sw,.02,.44,s1);         // orange, low on the right
  c+=c3*4.*bar(r.x,-.9,-.15,s1)*bar(r.y-r.x*.3,.52,.88,s1);       // violet, from below
  c+=vec3(1.,.98,.95)*9.*bar(r.x,.0,.86,s+.012)*bar(r.y+r.x*.18,-.62,-.52,s+.008); // a long white tube
  c+=vec3(1.,.98,.95)*1.1*bar(r.x+r.y*.2,-.07,.05,s+.04)*bar(r.y,-.2,.16,s+.08);
  c+=(c1*.25+.75)*3.*bar(r.y+.12*sin(r.x*3.+1.),-.05,-.01,s+.01)*smoothstep(.1,.5,rr); // horizon
  c*=smoothstep(1.02,.93,rr)*.85+.15; c+=mix(c2,c1,.5+.5*r.x)*1.1*smoothstep(.90,.985,rr); // the far wall, seen at grazing angles
  return c; }
void main(){
  px=1080./res.x; vec2 p=vec2(v.x,1.-v.y)*vec2(1080.,1350.); vec2 g; float u=metal(p,g);
  // the wall behind: lamps spilling into haze, brighter near the metal
  vec2 q=(p-vec2(540.,675.))/675.; vec2 nr=texture(near,v).rg, up=texture(near,v+vec2(-.05,.05)).rg;
  vec3 col=back+haze*(c3*.05*exp(-2.2*dot(q-vec2(-.55,.75),q-vec2(-.55,.75)))+c2*.035*exp(-3.*dot(q-vec2(.75,.25),q-vec2(.75,.25)))+c1*.012*exp(-3.*dot(q-vec2(-.55,-.7),q-vec2(-.55,-.7))));
  col+=haze*mix(c2,c3,smoothstep(300.,1000.,p.y))*.11*nr.g*(1.-.7*nr.r); col*=1.-.75*smoothstep(.05,.5,texture(near,v+vec2(-.012,.022)).g);
  vec3 tx=texture(text,v).rgb; col=mix(col,vec3(.76,.77,.78),tx.g);
  float gl=length(g), al=clamp(.5+u/max(gl,1.)/px/1.7,0.,1.);
  { u=max(u,0.); // worked out everywhere, so the reflection's edges stay smooth
    float h=sqrt(2.*u); vec3 n=normalize(vec3(-g,h+4.));
    // ripples: the snap sends one ring through the metal, and the surface never quite sits still
    float d=length(p-vec2(540.,640.)), w=sin(d*.03-snap*26.)*exp(-pow((d-snap*1100.)/170.,2.))*.5*step(.001,snap); vec2 dir=(p-vec2(540.,640.))/max(d,1.);
    n.xy+=dir*w*move+move*.035*vec2(sin(p.y*.023+p.x*.011+ph*TAU*2.),cos(p.x*.021-p.y*.013-ph*TAU*2.)); n=normalize(n);
    vec3 E=normalize(vec3(-(p-vec2(540.,640.))*vec2(.00042,.00034),1.)); vec3 R=reflect(-E,n); // perspective makes each letter see a different part of the room
    vec2 m=n.xy+E.xy*.0; m=R.xy/sqrt(2.*(1.+max(R.z,-.98))); 
    float s=clamp(length(fwidth(m))*.7,.0,.25);
    vec3 c=studio(m,s);
    // neighbours in the reflection: letters mirror each other
    vec2 t2=v+vec2(R.x,-R.y)*vec2(.075,.06); float oc=smoothstep(.35,.95,texture(near,t2).r)*smoothstep(.25,.9,length(R.xy)); c*=1.-.72*oc; c+=oc*studio(vec2(-m.y,m.x)*.7,.2)*.10;
    float th=1.15*n.z+.5*sin(p.x*.004+p.y*.006+ph*TAU)+.9*(1.-n.z); vec3 irid=.5+.5*cos(TAU*(th*1.6+vec3(0.,.33,.67)));
    c*=mix(vec3(1.),irid*1.7,film*(.35+.65*(1.-n.z))); c+=irid*film*.05*(.3+pow(1.-n.z,2.)*2.);
    c=mix(c,studio(m,.3),1.-gloss);
    al/=1.+(1.-al)*min(max(c.r,max(c.g,c.b)),3.); col=mix(col,c,al); } // bright metal keeps a soft edge after the film curve
  o=vec4(max(col,0.),1.); }`;
export function make() {
  const p = new Pass(FRAG, Object.fromEntries('field near text res back c1 c2 c3 melt snap ph lamp film haze weight size tilt drips move gloss'.split(' ').map((k) => [k, 0])));
  p.fields = build; return p;
}
