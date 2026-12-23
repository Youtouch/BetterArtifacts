// The picture pipeline the 3D demos share: an HDR frame with smooth edges, light that spills (bloom), streaks from a
// point (radial blur), color fringes, film curve, vignette and grain. One set of targets per size, reused by every option.
import * as THREE from 'three';

const VS = /* glsl */`out vec2 v; void main(){ v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); }`;
const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); // never read: three wants one
const CAM = new THREE.Camera();

/** A full-screen pass: `frag` reads `in vec2 v` (0 to 1) and writes `out vec4 o`. */
export class Pass {
  constructor(frag, uniforms = {}, opts = {}) {
    this.u = Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }]));
    this.material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: `precision highp float;\n${VS}`, fragmentShader: `precision highp float; precision highp sampler2D;\nin vec2 v; out vec4 o;\n${frag}`, uniforms: this.u, depthTest: false, depthWrite: false, ...opts });
    const mesh = new THREE.Mesh(TRI, this.material); mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(mesh);
  }
  set(values) { for (const k in values) if (this.u[k]) this.u[k].value = values[k]; return this; }
  render(renderer, target) { renderer.setRenderTarget(target); renderer.render(this.scene, CAM); }
}

const DOWN = /* glsl */`uniform sampler2D src; uniform vec2 px; uniform float cut;
vec3 s(vec2 d){ vec3 c = texture(src, v + d * px).rgb; return min(c, vec3(60.)); }
void main(){ // 13 taps (Jimenez 2014), so small bright things don't flicker
  vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2)),j=s(vec2(-1,1)),k=s(vec2(1,1)),l=s(vec2(-1,-1)),m=s(vec2(1,-1));
  vec3 r=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;
  if(cut>0.){ float y=max(r.r,max(r.g,r.b)); r*=smoothstep(cut*.6,cut*1.6,y); }
  o=vec4(r,1.); }`;
const UP = /* glsl */`uniform sampler2D src; uniform vec2 px; uniform float gain;
void main(){ vec3 r=texture(src,v).rgb*4.; vec2 d=px;
  r+=(texture(src,v+vec2(d.x,0.)).rgb+texture(src,v-vec2(d.x,0.)).rgb+texture(src,v+vec2(0.,d.y)).rgb+texture(src,v-vec2(0.,d.y)).rgb)*2.;
  r+=texture(src,v+d).rgb+texture(src,v-d).rgb+texture(src,v+vec2(d.x,-d.y)).rgb+texture(src,v+vec2(-d.x,d.y)).rgb;
  o=vec4(r/16.*gain,1.); }`;
const FINAL = /* glsl */`uniform sampler2D src, glow; uniform vec2 center, res; uniform float bloom, exposure, vignette, grain, fringe, radial, seed, saturation, contrast, flash, stretch; uniform vec3 tint, lift, flashColor;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 film(vec3 x){ // ACES fit (Hill), keeps bright color from going flat
  x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x;
  x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.); }
void main(){
  vec2 d=v-center; float r2=dot(d*vec2(res.x/res.y,1.),d*vec2(res.x/res.y,1.)); vec3 c=vec3(0.);
  if(radial>0.001){ float n=hash(gl_FragCoord.xy+seed*61.),w=0.; for(int i=0;i<14;i++){ float k=(float(i)+n)/14.; float z=1.-k*radial*smoothstep(.0,.35,r2)*.35; float q=1.-k*.6; vec2 p=center+d*z;
      vec3 a=vec3(texture(src,p+d*fringe*r2).r,texture(src,p).g,texture(src,p-d*fringe*r2).b); c+=a*q; w+=q; } c/=w; }
  else c=vec3(texture(src,v+d*fringe*r2).r,texture(src,v).g,texture(src,v-d*fringe*r2).b);
  c=mix(c,texture(glow,v).rgb,bloom); c+=texture(glow,v).rgb*bloom*.6;
  c*=exposure*tint; c*=mix(1.,smoothstep(1.15,.12,r2),vignette); c+=flashColor*flash;
  c=film(c*1.7); c=pow(c,vec3(1./2.2));
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,saturation); c=mix(vec3(.5),c,contrast); c+=lift*(1.-l);
  c+=(hash(gl_FragCoord.xy+vec2(seed*137.,seed*91.))-.5)*grain; o=vec4(clamp(c,0.,1.),1.); }`;
export const LOOK = { bloom: .12, cut: 0, exposure: 1, vignette: .6, grain: .035, fringe: .01, radial: 0, saturation: 1.05, contrast: 1.03, flash: 0, center: [.5, .5], tint: [1, 1, 1], lift: [0, 0, 0], flashColor: [1, 1, 1], levels: 6 };

export class Pipeline {
  constructor(renderer) {
    this.r = renderer; this.sizes = new Map();
    renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = true;
    this.down = new Pass(DOWN, { src: null, px: new THREE.Vector2(), cut: 0 });
    this.up = new Pass(UP, { src: null, px: new THREE.Vector2(), gain: 1 }, { blending: THREE.AdditiveBlending, transparent: true });
    this.final = new Pass(FINAL, { src: null, glow: null, center: new THREE.Vector2(), res: new THREE.Vector2(), tint: new THREE.Vector3(), lift: new THREE.Vector3(), flashColor: new THREE.Vector3(), bloom: 0, exposure: 1, vignette: 0, grain: 0, fringe: 0, radial: 0, seed: 0, saturation: 1, contrast: 1, flash: 0, stretch: 0 });
  }
  targets(w, h) {
    const key = `${w}x${h}`; let t = this.sizes.get(key);
    if (t) { this.sizes.delete(key); this.sizes.set(key, t); return t; }
    const hdr = this.hdr ??= !!(this.r.extensions.has('EXT_color_buffer_float') || this.r.extensions.has('EXT_color_buffer_half_float')); // a few old phones have neither
    const opt = { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    t = { main: new THREE.WebGLRenderTarget(w, h, { ...opt, depthBuffer: true, samples: 4 }), chain: [] };
    for (let i = 0, a = w >> 1, b = h >> 1; i < 7 && Math.min(a, b) >= 4; i++, a >>= 1, b >>= 1) t.chain.push(new THREE.WebGLRenderTarget(a, b, opt));
    this.sizes.set(key, t);
    if (this.sizes.size > 3) { const [k, old] = this.sizes.entries().next().value; old.main.dispose(); old.chain.forEach((c) => c.dispose()); this.sizes.delete(k); } // a window being resized
    return t;
  }
  /** Draws `scene` (or runs `draw(target)`) at w x h into `out` (null: the canvas), with a look (see LOOK). */
  render({ scene, camera, draw, w, h, look = {}, time = 0, out = null }) {
    const r = this.r, L = { ...LOOK, ...look }, T = this.targets(w, h);
    r.setRenderTarget(T.main);
    if (draw) draw(T.main); else r.render(scene, camera);
    const n = Math.min(L.levels, T.chain.length); let src = T.main;
    for (let i = 0; i < n; i++) { this.down.u.src.value = src.texture; this.down.u.px.value.set(1 / src.width, 1 / src.height); this.down.u.cut.value = i ? 0 : L.cut; this.down.render(r, T.chain[i]); src = T.chain[i]; }
    const auto = r.autoClear; r.autoClear = false;
    for (let i = n - 1; i > 0; i--) { this.up.u.src.value = T.chain[i].texture; this.up.u.px.value.set(1 / T.chain[i].width, 1 / T.chain[i].height); this.up.u.gain.value = .85; this.up.render(r, T.chain[i - 1]); }
    r.autoClear = auto;
    const u = this.final.u; u.src.value = T.main.texture; u.glow.value = T.chain[0].texture; u.res.value.set(w, h); u.seed.value = (time * 24 | 0) % 97 / 97;
    u.center.value.set(...L.center); u.tint.value.set(...L.tint); u.lift.value.set(...L.lift); u.flashColor.value.set(...L.flashColor);
    for (const k of ['bloom', 'exposure', 'vignette', 'grain', 'fringe', 'radial', 'saturation', 'contrast', 'flash']) u[k].value = L[k];
    this.final.render(r, out);
  }
}
