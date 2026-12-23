// A lamp swings behind a wall with the word cut through it. Real shafts: every point in the haze asks which part of the
// wall stands between it and the lamp. Units: 1 is 1000 poster pixels, the wall is z = 0, the floor y = 0.
import * as THREE from 'three';
import { Pass } from '../lib/index.js';
import { INFO as I, X, line, SAG } from './type.js';

export const FLOOR = 940, TOP = 170, TALL = FLOOR - TOP; // where the letters stand and end, in poster px
export function paint(g, k) {
  const s = k.small; g.fillStyle = '#0f0'; g.font = `500 ${38.5 * s}px "LL Mono"`; const a = 46 * s, b = 1.7;
  line(g, I.line1, 60, 80, -1, 0, b); line(g, I.line2, 60, 80 + a, -1, 0, b); line(g, I.dates, 1020, 80, -1, 1, b); line(g, `${I.nights}, ${I.place}`, 1020, 80 + a, -1, 1, b);
  I.days.forEach((d, i) => d.forEach((q, j) => line(g, q, X[i], 1208 + (j + (j ? .25 : 0)) * a, -1, 0, b)));
}
/** The eight letters as slits: tall bars with square corners, `s` wide. */
export function slits(g, k) {
  g.scale(1, 1350 / TALL); // this layer holds only the band the letters stand in
  g.translate(0, -TOP); g.fillStyle = '#fff'; g.globalCompositeOperation = 'source-over';
  g.translate(540, FLOOR); g.rotate((k.tilt * Math.PI) / 180); g.scale(k.size, k.size); g.translate(-540, -FLOOR);
  const s = 40 + k.weight * 1.1, t = 46 + k.weight, y0 = TOP + 4, y1 = FLOOR, hgt = y1 - y0, gap = 28, B = (x, y, w, h) => g.fillRect(x, y, w, h);
  const box = (x, y, w, h, r) => { const f = (x, y, w, h, r) => { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); }; g.beginPath(); f(x, y, w, h, r); f(x + s, y + t, w - 2 * s, h - 2 * t, Math.max(2, r - s * .9)); g.fill('evenodd'); };
  const w = { L: 78, O: 106, W: 158, I: s, G: 106, H: 102, T: 100 }, word = 'LOWLIGHT', total = [...word].reduce((n, c) => n + w[c], 0) + gap * 7; let x = (1080 - total) / 2;
  for (const c of word) { const e = x + w[c];
    if (c === 'L') { B(x, y0, s, hgt); B(x, y1 - t, w.L, t); }
    if (c === 'O') box(x, y0, w.O, hgt, 54);
    if (c === 'W') { const m = (x + e) / 2; g.beginPath(); for (const [a, b] of [[x, 0], [x + s, 0], [x + s + 12, .80], [m - 15, .30], [m + 15, .30], [e - s - 12, .80], [e - s, 0], [e, 0], [e - 26, 1], [e - 26 - s * .95, 1], [m, .58], [x + 26 + s * .95, 1], [x + 26, 1]]) g.lineTo(a, y0 + b * hgt); g.fill(); }
    if (c === 'I') B(x, y0, s, hgt);
    if (c === 'G') { box(x, y0, w.G, hgt, 54); g.save(); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; B(e - s - 4, y0 + hgt * .27, s + 8, hgt * .2); g.restore(); B(x + s + 14, y0 + hgt * .47, w.G - s - 14, t * .8); }
    if (c === 'H') { B(x, y0, s, hgt); B(e - s, y0, s, hgt); B(x, y0 + hgt * .45, w.H, t); }
    if (c === 'T') { B(x, y0, w.T, t); B((x + e - s) / 2, y0, s, hgt); }
    x = e + gap; }
}
const COMMON = /* glsl */`precision highp sampler2D;
uniform sampler2D slit; uniform vec3 lamp; uniform float soft, ph, melt;
${SAG}
const vec3 CAM=vec3(0.,.50,2.35);
float cut(vec2 q,float b){ // how much of the wall is open around q (x, y), seen with blur b (units)
  if(melt>0.){ vec2 z=sag(vec2(q.x*1000.+540.,${FLOOR}.-q.y*1000.),melt); q=vec2((z.x-540.)/1000.,(${FLOOR}.-z.y)/1000.); }
  vec2 u=vec2(q.x/1.08+.5,q.y/${TALL / 1000}); vec2 k=step(vec2(-.02),u)*step(u,vec2(1.02,1.)); return textureLod(slit,u,log2(max(b*948.,1.))).r*k.x*k.y; }
float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float nn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
float least=.0015;
float shaft(vec3 P){ // light reaching P through the letters
  float k=-lamp.z/(P.z-lamp.z); vec2 q=lamp.xy+(P.xy-lamp.xy)*k; float d=length(P-lamp);
  float b=soft*P.z/(P.z-lamp.z)*1.; float s=cut(q,max(b,least));
  float a=(q.x-lamp.x)*70.; float z=nn(vec2(a*1.1,q.y*2.4+7.)); s*=.34+1.75*z*z; // the lens is dirty: thousands of fine streaks
  return s*.55/(d*d+.12); }`;
const HAZE = /* glsl */`${COMMON} uniform float haze; uniform vec2 res;
void main(){ vec2 p=vec2(v.x*1080.,(1.-v.y)*1350.); vec3 W=vec3((p.x-540.)/1000.,(${FLOOR}.-p.y)/1000.,0.), dir=W-CAM; float far=W.y<0.?CAM.y/(CAM.y-W.y):1.;
  float n=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))), s=0., near=.12; const int N=22;
  for(int i=0;i<N;i++){ float f=(float(i)+n)/float(N); f=near+(far-near)*(1.-(1.-f)*(1.-f)); vec3 P=CAM+dir*f; float w=(far-near)*2.*(1.-(f-near)/(far-near)+.02)/float(N);
    float fog=.55+.9*nn(P.xy*4.5+vec2(P.z*3.+sin(ph*6.2831853)*.35,cos(ph*6.2831853)*.35)); s+=shaft(P)*fog*w*exp(-P.z*1.5); }
  o=vec4(s*1.9,0.,0.,1.); }`;
const FRAG = /* glsl */`${COMMON} uniform sampler2D air, text; uniform vec2 res, apx; uniform vec3 back, c1, c2, c3; uniform float haze, shift;
float turn=0.; // once a loop the deep end of the light swings to the far side of the color wheel
vec3 heat(float x,float side){ // dim light is deep, strong light is hot
  vec3 a=mix(c1,c2,clamp(side,0.,1.)); a=mix(a,vec3(c2.b*.6+c2.r*.2,c2.g*.6,c2.r*1.15),turn); return a*x*1.05+mix(a,c3,.8)*x*x*x*.085; }
float behind(vec2 q){ float d=length((q-lamp.xy)*vec2(1.,.55)); return .58+.34*exp(-d*d*2.6)+1.3*exp(-d*d*14.)+2.5*exp(-d*d*200.)+.3*nn(q*vec2(3.,2.))*exp(-d*2.); }
void main(){ vec2 p=vec2(v.x*1080.,(1.-v.y)*1350.); vec3 W=vec3((p.x-540.)/1000.,(${FLOOR}.-p.y)/1000.,0.); float px=1./res.x*1.08; vec3 col=back;
  float side=.5+.5*sin(ph*6.2831853+W.x*1.6-.6); turn=.92*exp(-pow((W.x-.1*W.y-mix(-2.4,2.4,clamp((ph-.44)/.44,0.,1.)))/.62,2.));
  if(W.y>=0.){ float s=cut(W.xy,px*.8); // the wall and its openings, with lit edges in the thickness of the wall
    vec2 in_=normalize(W.xy-lamp.xy+1e-4)*.011*min(1.,length(W.xy-lamp.xy)*2.5); float t=cut(W.xy-in_,px*.8);
    float g=.75+.5*nn(W.xy*vec2(26.,9.))*nn(W.xy*90.); col+=heat(.035*exp(-length(W.xy-lamp.xy)*2.6),side)*g;
    col=mix(col,heat(behind(W.xy)*.42,side),s*(1.-t)); col=mix(col,heat(behind(W.xy),side)+c3*5.*exp(-dot(W.xy-lamp.xy,W.xy-lamp.xy)*500.),s*t);
  } else { float f=CAM.y/(CAM.y-W.y); vec3 P=CAM+(W-CAM)*f; // the floor: shafts land on it, and a wet film mirrors the wall
    float rough=nn(P.xz*vec2(9.,5.))*.6+nn(P.xz*vec2(40.,17.))*.4; least=max(.0015,px*.5*CAM.z*CAM.y/((CAM.y-W.y)*(CAM.y-W.y))); float s=shaft(vec3(P.x,.0,P.z)); col+=heat(s*1.55*(.55+.9*rough),side)*.9;
    vec2 m=vec2(W.x+(rough-.5)*.018*(1.+P.z*3.),-W.y*1.0+(rough-.5)*.05); float r=cut(m,.004+P.z*.035); float fre=.10+.35*pow(1.-CAM.y/length(P-CAM),2.); col+=heat(behind(m)*r,side)*fre*(.35+smoothstep(.35,.75,rough));
    col*=smoothstep(1.7,.0,P.z)*.9+.1; }
  float a=0.; for(int i=0;i<9;i++){ vec2 d=vec2(float(i%3)-1.,float(i/3)-1.); a+=texture(air,v+d*apx*1.3).r*(i==4?.25:(i%2==1?.125:.0625)); }
  a*=a*(1.7-.5*a*.5); a=min(a,3.); col+=heat(a*haze*.9,side);
  col*=1.-.62*smoothstep(1110.,1190.,p.y); // the floor goes quiet where the line-up stands
  col=mix(col,vec3(.86,.83,.79),texture(text,v).g);
  o=vec4(col,1.); }`;
const DUST_V = /* glsl */`precision highp float; ${COMMON}
in vec3 position; in vec4 seed; uniform float zoom, count; out float b;
void main(){ vec3 P=position; float w=6.2831853*ph; P.x+=.05*sin(w+seed.x*6.28)+.02*sin(2.*w+seed.y*6.28); P.y+=.04*cos(w+seed.z*6.28); P.z+=.05*sin(w+seed.y*6.28); P.y=max(P.y,.01);
  vec3 d=P-CAM; float f=-CAM.z/d.z; vec2 s=CAM.xy+d.xy*f; float dist=length(d); b=shaft(P)*(.4+1.6*seed.w*seed.w)*smoothstep(.25,.8,dist); 
  vec2 q=vec2((s.x*1000.+540.)/1080.,1.-(${FLOOR}.-s.y*1000.)/1350.); gl_Position=vec4(q*2.-1.,0.,1.); float r=(.9+2.4*seed.w*seed.w*seed.w)*2.2/dist; gl_PointSize=max(1.2,r*zoom); b*=min(1.,r*zoom/1.2); if(b<.02) gl_Position=vec4(9.); }`;
const DUST_F = /* glsl */`precision highp float; in float b; out vec4 o; uniform vec3 c1,c3; void main(){ vec2 q=gl_PointCoord*2.-1.; float a=smoothstep(1.,.0,dot(q,q)); o=vec4(mix(c1,c3,.6)*b*a*1.6,1.); }`;

export function make() {
  const u = (s) => Object.fromEntries(s.split(' ').map((k) => [k, 0]));
  const haze = new Pass(HAZE, u('slit lamp soft ph melt haze res')), main = new Pass(FRAG, u('slit lamp soft ph melt air text res apx back c1 c2 c3 haze shift'));
  const N = 5200, pos = new Float32Array(N * 3), seed = new Float32Array(N * 4); let s = 7; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < N; i++) { const z = r() ** 1.4 * 1.6; pos.set([(r() - .5) * 1.5, r() * 1.05, .01 + z], i * 3); seed.set([r(), r(), r(), r()], i * 4); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const du = Object.fromEntries('slit lamp soft ph melt zoom c1 c3'.split(' ').map((k) => [k, { value: 0 }]));
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: DUST_V, fragmentShader: DUST_F, uniforms: du, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; const scene = new THREE.Scene(); scene.add(pts); const cam = new THREE.Camera(); let rt = null;
  return { draw(renderer, target, w, h, values, dust) {
    const a = Math.ceil(w / 2), b = Math.ceil(h / 2); if (!rt) rt = new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false }); if (rt.width !== a || rt.height !== b) rt.setSize(a, b);
    haze.set(values).render(renderer, rt); main.set({ ...values, air: rt.texture, apx: new THREE.Vector2(1 / a, 1 / b) }).render(renderer, target);
    for (const k in du) if (k in values) du[k].value = values[k]; du.zoom.value = w / 1080; geo.setDrawRange(0, Math.round(N * dust * (w < 700 ? .6 : 1)));
    const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(target); renderer.render(scene, cam); renderer.autoClear = auto;
  } };
}
