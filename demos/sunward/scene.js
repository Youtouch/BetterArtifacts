// Sunward: a hover racer over a sea of cloud. One picture is a pure function of the tokens and either the loop's time
// (demo() below works the run out in closed form) or the state of a game being played (main.js).
import { THREE, Pipeline, Pass, clamp, lerp, smooth, rng } from '../lib/index.js';
import { buildCraft, NOZZLE } from './craft.js';
import { SHARED, FRAG, SKY_FS, NOISE_FS, CLOUD_FS, WARP_FS } from './glsl.js';
export { THREE, Pipeline };

export const LOOP = 5.8, HIT = 1.0;
const base = { cruise: 430, gain: 40, rise: .5, hold: 2.6, view: 58, widen: 0, lag: 0, 'cam-height': 3.1, shake: 0, blur: .1,
  flame: 2.2, 'flame-color': '#8fe3ff', diamonds: .15, heat: .1, sparks: 0, streaks: .2, threads: 0, cool: 0, sun: 6, haze: .5,
  volume: .7, thump: .1, rumble: .25, wind: .35, tone: .5 };
export const OPTIONS = {
  today: { ...base },
  a: { ...base, gain: 75, rise: .22, view: 56, widen: 36, lag: 11, shake: .6, blur: .75, flame: 5.5, 'flame-color': '#ffb066', diamonds: .4, heat: .25, streaks: .75, volume: .8, thump: .95, rumble: .3, wind: .6, tone: .55 },
  b: { ...base, gain: 60, rise: .3, view: 62, widen: 12, lag: 1.5, 'cam-height': 2.0, shake: .9, blur: .14, flame: 8.5, 'flame-color': '#ff6a14', diamonds: 1, heat: 1, sparks: .9, streaks: .35, volume: .85, thump: .6, rumble: 1, wind: .3, tone: .25 },
  c: { ...base, gain: 90, rise: 1.0, view: 60, widen: 17, lag: 0, 'cam-height': 2.7, shake: 0, blur: .35, flame: 3.4, 'flame-color': '#9ffcf0', diamonds: 0, heat: 0, streaks: .5, threads: .95, cool: .85, volume: .65, thump: 0, rumble: 0, wind: .9, tone: .85 },
};

/* ---------- the run ---------- */
const PX = [[70, TAU(1230), .9], [26, TAU(610), 2.2], [9, TAU(330), .4]], PY = [[15, TAU(870), 2.5], [5.5, TAU(410), .7], [0, .01, 0]];
function TAU(len) { return Math.PI * 2 / len; }
export const HALF = 8.2, ARCH = 270, S0 = 1064; // half the width you can fly in, metres between arches, where the loop begins
/** Across, up and lean of the track, d metres on from s. */
export function track(s, d) {
  let x = 0, y = 0, vx = 0, vy = 0, k = 0;
  for (const [a, f, p] of PX) { const q = f * (s + d) + p; x += a * (Math.sin(q) - Math.sin(f * s + p)); vx += a * f * Math.cos(q); k -= a * f * f * Math.sin(q); }
  for (const [a, f, p] of PY) { const q = f * (s + d) + p; y += a * (Math.sin(q) - Math.sin(f * s + p)); vy += a * f * Math.cos(q); }
  return { x, y, vx, vy, curve: k };
}
const N = (tk, k) => Number(tk[k]);
/** What is on the track around s: arches to fly under, rings to hit. */
export const archesIn = (a, b) => { const out = []; for (let i = Math.floor(a / ARCH); i * ARCH < b; i++) out.push(i * ARCH); return out; };
/** The loop, worked out for any time: the boost follows 1 - e^-kt up and e^-kt down, so distance has a closed form too. */
export function demo(tk, t) {
  const v0 = N(tk, 'cruise') / 3.6, gain = N(tk, 'gain') / 100, ku = 2.6 / Math.max(.05, N(tk, 'rise')), kd = 1.5, hold = N(tk, 'hold');
  const run = (q) => { const u = q - HIT; if (u <= 0) return [0, v0 * q];
    if (u <= hold) { const e = 1 - Math.exp(-ku * u); return [e, v0 * q + v0 * gain * (u - e / ku)]; }
    const e1 = 1 - Math.exp(-ku * hold), w = u - hold, e = e1 * Math.exp(-kd * w); return [e, v0 * q + v0 * gain * (hold - e1 / ku + (e1 - e) / kd)]; };
  const [b, d] = run(t), s = S0 + d, end = S0 + run(LOOP)[1] + 5, speed = v0 * (1 + gain * b);
  const at = (q) => { const c = track(S0 + run(q)[1], 0).curve; return c; };
  const c0 = at(t), c1 = at(t - .22); // the lean follows the turn a little late
  const x = c0 * 620 + Math.sin(t * 1.25 + .6) * .8, xh = at(HIT) * 620 + Math.sin(HIT * 1.25 + .6) * .8;
  const arches = archesIn(s - 40, s + 2600).filter((q) => Math.abs(q - end) > 120); arches.push(end); arches.sort((p, q) => p - q);
  return { time: t, s, speed, x: clamp(x, -HALF, HALF), slip: 0, bank: clamp(c1 * -58, -.25, .25) + Math.sin(t * 1.7) * .03, boost: b, age: t >= HIT ? t - HIT : -1, off: t >= HIT + hold ? t - HIT - hold : -1,
    meter: t < HIT ? 1 : t < HIT + hold ? 1 - (t - HIT) / hold * .92 : .08 + .92 * smooth(0, LOOP - HIT - hold - .3, t - HIT - hold), scrape: 0, arches, fin: end,
    rings: [{ s: S0 + run(HIT)[1] + .5, x: xh, hit: t >= HIT ? t - HIT : -1 }],
    flash: 0, sweep: t > LOOP / 2 ? t - LOOP : t }; // seconds from the loop's cut, which sunlight sweeps over
}

/* ---------- geometry ---------- */
const attr = (g, name, arr, n, inst) => { g.setAttribute(name, inst ? new THREE.InstancedBufferAttribute(new Float32Array(arr), n) : new THREE.BufferAttribute(new Float32Array(arr), n)); return g; };
function ribbon(profile, d0, d1, n, pow = 1.9) { // a cross-section [x, y, part] drawn along the track, finer near the camera
  const pos = [], nor = [], part = [], idx = []; let row = 0; const m = [];
  for (let i = 0; i < profile.length - 1; i++) { const [ax, ay, p] = profile[i], [bx, by] = profile[i + 1], l = Math.hypot(bx - ax, by - ay); m.push([ax, ay, (by - ay) / l, -(bx - ax) / l, p], [bx, by, (by - ay) / l, -(bx - ax) / l, p]); }
  for (let k = 0; k <= n; k++) { const q = k / n, d = d0 + (d1 - d0) * q ** pow; for (const [x, y, nx, ny, p] of m) { pos.push(x, y, d); nor.push(-nx, -ny, 0); part.push(p); } }
  row = m.length; for (let k = 0; k < n; k++) for (let i = 0; i < row; i += 2) { const a = k * row + i; idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row); }
  const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'normal', nor, 3); attr(g, 'part', part, 1); g.setIndex(idx); return g;
}
const inst = (geo, count) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.instanceCount = count; return g; };
/** Extrudes a flat outline [[x, y] …] (closed, with an optional hole) with a bevel; part number goes with it. */
function slab(outline, depth, bevel, part, holes = []) {
  const sh = new THREE.Shape(outline.map((p) => new THREE.Vector2(...p))); for (const h of holes) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }); g.translate(0, 0, -depth / 2); g.deleteAttribute('uv');
  return attr(g, 'part', new Float32Array(g.attributes.position.count).fill(part), 1);
}
const join = (list) => { const pos = [], nor = [], part = []; for (let g of list) { g = g.index ? g.toNonIndexed() : g; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); part.push(...g.attributes.part.array); } const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'normal', nor, 3); attr(g, 'part', part, 1); return g; };
const arc = (r, a0, a1, n, sx = 1) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [Math.cos(a) * r * sx, Math.sin(a) * r]; });

export function make({ renderer, pipe }) {
  const v3 = (...a) => new THREE.Vector3(...a), U = { uSun: { value: v3() }, uPX: { value: PX.map(() => v3()) }, uPY: { value: PY.map(() => v3()) }, uCam: { value: v3() }, uFlameCol: { value: v3() }, uSunCol: { value: v3(6.4, 3.1, 1.02) },
    uHaze: { value: .5 }, uS: { value: 0 }, uT: { value: 0 }, uBankK: { value: 92 }, uBoost: { value: 0 }, uSpeed: { value: 0 } };
  const own = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
  const mat = (vs, fs, u = {}, o = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...own(u) }, vertexShader: SHARED + vs, fragmentShader: SHARED + FRAG + fs, ...o });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, .3, 30000), add = (geo, m, order) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = order; o.matrixAutoUpdate = false; scene.add(o); return o; };
  const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, MIX = { transparent: true, depthWrite: false };

  /* tile of cloud shapes, made once */
  const tile = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  new Pass(NOISE_FS).render(renderer, tile);
  const cloud = new Pass(CLOUD_FS, { uTile: tile.texture, uInv: new THREE.Matrix4(), uOff: v3(), uSeed: 0 }); for (const k in U) cloud.material.uniforms[k] = U[k];
  const warp = new Pass(WARP_FS, { src: null, res: new THREE.Vector2(), uC: new THREE.Vector2(), uE0: new THREE.Vector2(), uE1: new THREE.Vector2(), uHeat: 0, uThread: 0, uCool: 0, uT: 0, uER: .1 });

  /* sky */
  const tri = attr(new THREE.BufferGeometry(), 'position', [-1, -1, 0, 3, -1, 0, -1, 3, 0], 3);
  const skyM = new THREE.ShaderMaterial({ uniforms: { ...U, ...own({ uInv: new THREE.Matrix4(), uCloud: null, uPx: new THREE.Vector2(), uPlanet: v3(-.40, .155, -1).normalize(), uRingN: v3(.30, .93, .30).normalize(), uSunR: .1, uStars: 0 }) }, vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,.99999,1.); }', fragmentShader: SKY_FS, depthTest: false, depthWrite: false });
  add(tri, skyM, -10);

  /* the track: deck, barriers, belly */
  const prof = [[0, -3.4, 5], [-7.5, -2.6, 5], [-11.2, -.9, 4], [-11.5, .5, 4], [-11.1, 1.25, 3], [-10.55, 1.3, 2], [-10.35, 1.15, 1], [-9.9, .12, 1], [-9.6, 0, 0], [9.6, 0, 1], [9.9, .12, 1], [10.35, 1.15, 2], [10.55, 1.3, 3], [11.1, 1.25, 4], [11.5, .5, 4], [11.2, -.9, 5], [7.5, -2.6, 5], [0, -3.4, 5]];
  const trackV = /* glsl */`attribute float part; varying vec3 vP,vL; varying float vPart; varying mat3 vF; uniform vec3 uShift; uniform float uFar;
    void main(){ vec3 p=position+uShift; mat3 F; vec3 q=bendAt(vec3(p.xy,p.z*mix(1.,.42,uFar)),F); if(uFar>.5){ q.z-=p.z*.58; q.y=q.y*.22+uShift.y*.55; } vP=q-uCam; vL=position; vL.z=p.z; vPart=part; vF=F; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`;
  const trackM = mat(trackV, /* glsl */`varying vec3 vP,vL; varying float vPart; varying mat3 vF; uniform vec4 uCraft; uniform float uArch[4],uFar,uPool; uniform vec3 uRingP; uniform float uWarm;
    void main(){ vec3 V=-normalize(vP); float D=length(vP),s=vL.z+uS,x=vL.x,part=floor(vPart+.5); vec3 dn=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(dn,V)<0.) dn=-dn;
      float blur=uSpeed*.011; vec3 c; vec3 lamp=mix(vec3(1.,.56,.2),uFlameCol,.0);
      if(abs(x)<9.75&&dot(dn,vF[1])>.7){ // the deck: near-black glass
        vec3 L=vec3(dot(V,vF[0]),dot(V,vF[1]),-dot(V,vF[2])); // toward the eye, along the track's own axes (z ahead)
        float cell=floor(s/12.),side=floor((x+9.6)/6.4); float pv=h21(vec2(cell,side)); float fade=exp(-D*.004);
        float wet=n2(vec2(x*.35,s*.045)); float rough=mix(.10,.26,pv*.5+wet*.5);
        float jt=stripes(s+.10,12.,.0167,blur), sm=line(abs(x)-3.2,.045,.0);
        vec2 rip=vec2(n2(vec2(x*2.1,s*.16))-.5,n2(vec2(x*.7+9.,s*.12))-.5)*.05+vec2(pv-.5,h21(vec2(side,cell))-.5)*.010;
        vec3 N=normalize(vF[1]+vF[0]*rip.x+vF[2]*rip.y*.5); float nv=max(dot(N,V),.02),fr=.04+.62*pow(1.-nv,4.);
        vec3 base=mix(vec3(.010,.022,.027),vec3(.022,.040,.045),pv*.6)*(1.-.75*max(jt,sm));
        // lane arrows, worn into the surface
        float ax=abs(x); float ch=stripes(s+ax*1.15,24.,.075,blur)*smoothstep(3.0,2.94,ax)*.8+stripes(s+ax*1.15+3.1,24.,.075,blur)*smoothstep(3.0,2.94,ax)*.45; ch*=.6+.4*wet;
        float dash=stripes(s,6.,.5,blur)*(line(ax-6.4,.07,0.))*.8;
        base=mix(base,vec3(.62,.44,.26),clamp(ch*.5*mix(1.,.35,clamp(blur*.5,0.,1.))+dash*.6,0.,1.));
        vec3 R=reflect(-V,N); c=base*(env(N,1.)*.8+uSunCol*max(dot(N,uSun),0.)*.10);
        vec3 refl=env(R,rough*.75); // the sun lies down in a long streak
        float sr=max(dot(normalize(R+vec3(0.,-R.y*.55+uSun.y*.55,0.)),uSun),0.); refl*=vec3(.62,.60,.62); refl+=uSunCol*(pow(sr,1400.)*2.2+pow(sr,160.)*.22);
        c+=refl*fr*(1.-.5*jt)*(.85+.3*pv);
        c+=lamp*ch*(.07+.05*uBoost)*fade;
        // arches mirrored in the deck: follow the reflected ray to each one
        vec3 Q=vec3(-L.x,L.y,-L.z); // reflected, in track axes
        for(int i=0;i<4;i++){ float dz=uArch[i]-vL.z; if(dz>0.&&Q.z>.02){ vec2 h=vec2(x+(rip.x-(pv-.5)*.01)*9.,0.)+Q.xy/Q.z*dz; float r=length((h-vec2(0.,3.4))*vec2(.86,1.)); float sf=1./(1.+dz*.03+D*.02); c+=lamp*(exp(-abs(r-11.)*1.1*sf)*.75*sf+exp(-abs(r-11.)*.3)*.08)*smoothstep(0.,2.5,h.y)*(fr*1.1+.05)*exp(-D*.03)*smoothstep(150.,60.,dz)*(.5+wet); } }
        // the craft mirrored in the wet deck: soft pools of its lights, drawn out toward the eye, fainter the further they reach
        { float dz=uCraft.y-3.1-vL.z; if(dz>-1.&&dz<30.&&Q.z>.02){ float g=max(dz,.3),sg=.40+.10*g,on=smoothstep(-1.,1.2,dz)*exp(-g*.16)*(.45+.9*wet); vec2 h=vec2(x+rip.x*g*2.5,0.)+Q.xy/Q.z*g-vec2(uCraft.x,1.02);
            float grain=.45+.9*n2(vec2(x*3.2,s*.02)); float m=0.; for(int i=0;i<2;i++){ float sd=i==0?-1.92:1.92; vec2 w=(h-vec2(sd,sd*uCraft.w))*vec2(1.,.38); m+=exp(-dot(w,w)/(sg*sg)*.6); }
            float bw=(h.y-h.x*uCraft.w)*.8/sg; c*=1.-.35*on*exp(-h.x*h.x*.12)*exp(-bw*bw*.25);
            c+=uFlameCol*m*grain*on*(.10+.16*uCraft.z)*.40/sg*(.4+fr); c+=vec3(1.,.15,.03)*exp(-bw*bw*.6)*exp(-h.x*h.x*.55)*on*.06; } }
        // edge light spilled on the deck, streaked toward the eye
        float e=9.6-ax; c+=lamp*(exp(-e*1.4)*.16+exp(-e*.4)*.02);
        // under the craft: its shadow, the hover glow, the light of its flames
        vec2 u=vec2(x-uCraft.x,vL.z-uCraft.y); float sh=exp(-pow(length(u*vec2(.42,.26)),3.)*1.0); c*=1.-.82*sh;
        float pl=0.; for(int i=0;i<2;i++){ float hx=uCraft.x+(i==0?-1.92:1.92); vec2 w=vec2(x-hx,vL.z-uCraft.y); c+=uFlameCol*.30*exp(-dot(w*vec2(1.7,.62),w*vec2(1.7,.62))*1.5); float bz=-(w.y+3.4); float L2=uPool; pl+=exp(-w.x*w.x*mix(1.2,.22,clamp(bz/8.,0.,1.)))*smoothstep(-1.4,.8,bz)*exp(-max(bz,0.)/L2); }
        c+=uFlameCol*pl*uCraft.z*(.07+.42*fr+.35*rip.x+.12*ch)*(.35+.6*wet+.55*n2(vec2(x*2.6+5.,s*.018)));
      } else { // barriers and belly: pale panels, dark gaps, a lit rail
        vec3 N=dn; float seg=stripes(s,12.,.965,blur*.5),sg=floor(s/12.); float pv=h21(vec2(sg,sign(x)*3.)); bool rail=vL.y>1.13&&abs(x)<10.62&&abs(x)>10.3;
        vec3 base=mix(vec3(.30,.31,.29),vec3(.40,.385,.34),pv); float ry=vL.y;
        if(vL.y<-.95) base=vec3(.05,.075,.08); else { float haz=smoothstep(.5,.55,fract(sg/4.+.01)*0.+stripes(s,48.,.25,blur)); base=mix(base,vec3(.62,.17,.035),haz*step(.2,ry)*.9); base=mix(base,vec3(.03,.045,.05),line(ry-.52,.03,0.)*.8); }
        if(uFar>.5){ base=vec3(.16,.17,.165); seg=1.; } base*=.2+.8*seg; float ao=mix(.35,1.,smoothstep(0.,.9,ry)); if(ry<-.9) ao=.5;
        c=lit(N,V,base,.34,.0,ao);
        if(rail) c=lamp*mix(3.0,2.0,uFar)*(uFar>.5?.8:(.35+.65*stripes(s,12.,.86,blur))); else if(abs(x)<10.4) c+=lamp*.22*smoothstep(0.,1.2,ry);
      }
      gl_FragColor=vec4(haze(c,vP,0.),1.); }`, { uCraft: new THREE.Vector4(), uArch: [0, 0, 0, 0], uShift: v3(), uFar: 0, uPool: 3, uRingP: v3(), uWarm: 0 }, { side: THREE.DoubleSide });
  add(ribbon(prof, -26, 3400, 300), trackM, 1);
  // the other leg of the circuit, far off to one side
  const leg = trackM.clone(); leg.uniforms = { ...trackM.uniforms, uShift: { value: v3(-520, 70, 0) }, uFar: { value: 1 }, uCraft: { value: new THREE.Vector4(999, 0, 0, 0) } }; add(ribbon(prof, 260, 4600, 240, 1.15), leg, 0);

  /* arches: a heavy split ring with a lit inner edge, legs down into the cloud */
  const R0 = 11, a0 = -.42, a1 = Math.PI + .42, q = (l) => l.map(([x, y]) => [x / .86, y + 3.4]);
  const half = (r1, r2, b0, b1, n, d, bev, part) => slab(q([...arc(r2, b0, b1, n), ...arc(r1, b1, b0, n)]), d, bev, part);
  const gateG = join([half(R0 + .5, R0 + 2.5, a0, Math.PI / 2 - .09, 16, 3.2, .25, 0), half(R0 + .5, R0 + 2.5, Math.PI / 2 + .09, a1, 16, 3.2, .25, 0), half(R0 + 1.1, R0 + 3.3, .62, 1.18, 6, 1.6, .2, 2), half(R0 + 1.1, R0 + 3.3, Math.PI - 1.18, Math.PI - .62, 6, 1.6, .2, 2), half(R0 + .9, R0 + 2.0, Math.PI / 2 - .13, Math.PI / 2 + .13, 3, 2.0, .15, 2),
    half(R0 + .16, R0 + .5, a0, a1, 34, .5, .03, 1), half(R0 + 2.52, R0 + 2.75, 1.25, Math.PI - 1.25, 10, .6, .0, 1),
    ...[-1, 1].map((s) => slab([[s * 12.2, 3], [s * 16.4, 3.4], [s * 17.6, -6], [s * 15.9, -170], [s * 13.4, -170], [s * 13.1, -8]].slice()[s < 0 ? 'reverse' : 'slice'](), 4.2, .35, 0)), ...[-1, 1].map((s) => slab([[s * 14.6, 0], [s * 15.1, 0], [s * 14.95, -60], [s * 14.6, -60]].slice()[s < 0 ? 'reverse' : 'slice'](), 5.1, 0, 1))]);
  const gates = inst(gateG, 6), gA = new THREE.InstancedBufferAttribute(new Float32Array(12), 2); gA.setUsage(THREE.DynamicDrawUsage); gates.setAttribute('at', gA);
  const solid = /* glsl */`varying vec3 vP,vN,vL; varying float vPart,vK;`;
  const cloudFade = 'float cloudCut(float y,float d){ return smoothstep(-70.-uOffY,-18.-uOffY,y); }';
  const gateM = mat(solid + /* glsl */`attribute float part; attribute vec2 at; void main(){ vec3 p=position*vec3(at.y,1.,1.); p.y=mix(p.y,(p.y-3.4)*at.y+3.4,step(0.,p.y)); mat3 F; vec3 c,T; float b; path(at.x,c,T,b); F=frameAt(T,b*.6); vec3 q=c+F[0]*p.x+F[1]*p.y+F[2]*p.z; vP=q-uCam; vN=F*normal; vL=position; vPart=part; vK=q.y; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
    solid + 'uniform float uOffY; ' + cloudFade + /* glsl */`void main(){ vec3 V=-normalize(vP),N=normalize(vN); if(dot(N,V)<0.) N=-N; float part=floor(vPart+.5); vec3 c;
      if(part==1.) c=vec3(1.,.56,.2)*(4.2+3.*uBoost); else { vec3 b=part==2.?vec3(.60,.16,.03):vec3(.20,.215,.21); float r=length((vL.xy-vec2(0.,3.4))*vec2(.86,1.)),a=atan(vL.y-3.4,vL.x*.86); if(part==0.&&vL.y>-4.){ b*=1.-.7*line(fract(a*6.5)-.5,.012,0.); b*=1.-.6*line(r-12.35,.05,0.); } else b*=1.-.6*line(fract(vL.y/7.)-.5,.012,0.); b*=.85+.3*h21(vec2(floor(a*6.5+.5),part));
        c=lit(N,V,b,.36,.25,.9); vec3 toC=normalize(vec3(-vL.x,3.4-vL.y,0.)); c+=vec3(1.,.56,.2)*b*max(dot(N,toC),0.)*1.2*step(-4.,vL.y)*exp(-max(r-11.,0.)*.5); }
      float a=cloudCut(vK,0.); gl_FragColor=vec4(haze(c,vP,0.),a); }`, { uOffY: 0 }, { transparent: true, side: THREE.DoubleSide });
  add(gates, gateM, 3);

  /* leaning lamp posts along both barriers */
  const postG = join([slab([[10.9, .6], [11.7, .4], [12.0, 3.2], [11.0, 6.3], [9.5, 7.5], [9.3, 7.2], [10.5, 5.8], [11.2, 3.1]], .34, .05, 0), slab([[9.42, 7.03], [10.40, 5.74], [10.33, 5.67], [9.35, 6.95]], .1, .0, 1)]);
  const posts = inst(postG, 64); attr(posts, 'k', Array.from({ length: 128 }, (_, i) => (i % 2 ? (i >> 1) & 1 ? 1 : -1 : i >> 2)), 2, true);
  const postM = mat(solid + /* glsl */`attribute float part; attribute vec2 k; void main(){ float per=30.,d=(k.x-1.)*per+per-mod(uS,per); vec3 p=position; p.x*=k.y; float sk=uSpeed*.010; p.z=p.z+sign(p.z)*sk*.5; mat3 F; vec3 q=bendAt(vec3(p.xy,d+p.z),F); vP=q-uCam; vN=F*vec3(normal.x*k.y,normal.y,-normal.z); vL=position; vPart=part; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
    solid + /* glsl */`void main(){ vec3 V=-normalize(vP),N=normalize(vN); if(dot(N,V)<0.) N=-N; vec3 c=vPart>.5?vec3(1.,.50,.16)*4.5:lit(N,V,vec3(.10,.115,.115),.35,.4,.9); gl_FragColor=vec4(haze(c,vP,0.),1.); }`, {}, { side: THREE.DoubleSide });
  add(posts, postM, 2);

  /* colossal pylons in the cloud */
  const pyl = (() => { const w = (y0, y1, x0, x1, X0, X1, d, p) => slab([[x0, y0], [x1, y0], [X1, y1], [X0, y1]], d, .012, p);
    return join([w(-.35, .62, -.050, -.012, -.040, -.012, .055, 0), w(-.35, .86, .012, .050, .012, .034, .055, 0), w(.62, .78, -.040, -.012, -.014, -.012, .05, 0), w(.86, 1.0, .012, .034, .0125, .016, .045, 0), w(.18, .205, -.07, .07, -.07, .07, .075, 0), w(.46, .475, -.056, .06, -.056, .06, .07, 0), w(.70, .708, -.03, .05, -.03, .05, .06, 0), w(-.35, .58, -.006, .006, -.006, .006, .02, 1)]); })();
  const PN = 26, pr = rng(11), pylons = inst(pyl, PN), pa = []; for (let i = 0; i < PN; i++) { const near = i % 3 === 0, side = i % 2 ? 1 : -1; pa.push(side * (near ? 190 + pr() * 120 : 520 + pr() * 1700), i * 250 + pr() * 120, (near ? 230 : 420) + pr() * 420, pr()); }
  attr(pylons, 'at', pa, 4, true);
  const pylM = mat(solid + /* glsl */`attribute float part; attribute vec4 at; void main(){ float P=${(PN * 250).toFixed(1)}; float d=mod(at.y-uS,P)-120.; vec3 c,T; float b; path(d,c,T,b); float a=at.w*2.4-1.2; vec3 p=position; float w=1.+at.w*.7; p.xz*=w; p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz; vec3 n=normal; n.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*n.xz;
      vec3 q=vec3(c.x*exp(-abs(at.x)*.0012)+at.x,-uOffY-40.,c.z)+p*at.z; vP=q-uCam; vN=n; vL=position; vPart=part; vK=q.y; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`.replace('varying vec3', 'uniform float uOffY; varying vec3').replace('attribute float part', 'uniform float uOffY; attribute float part'),
    solid + 'uniform float uOffY; ' + /* glsl */`void main(){ vec3 V=-normalize(vP),N=normalize(vN); if(dot(N,V)<0.) N=-N; vec3 c; if(vPart>.5) c=vec3(1.,.5,.16)*(1.2+1.5*step(.5,fract(vL.y*24.))); else { vec3 b=vec3(.17,.19,.19)*(1.-.5*line(fract(vL.y*22.)-.5,.03,0.)); c=lit(N,V,b,.42,.1,1.); }
      float a=smoothstep(-75.-uOffY,20.-uOffY,vK); gl_FragColor=vec4(haze(c,vP,length(vP)*.00022),a); }`, { uOffY: 0 }, { transparent: true, side: THREE.DoubleSide });
  add(pylons, pylM, -2);

  /* the craft (its reflection is worked out in the deck's own shader) */
  const craftG = buildCraft(), craftV = /* glsl */`attribute float mat; varying vec3 vP,vN,vL,vLN; varying vec2 vU; varying float vM; uniform mat4 uM; uniform mat3 uMN;
    void main(){ vec3 p=position; vec4 q=uM*vec4(p,1.); vP=q.xyz-uCam; vN=uMN*normal; vL=position; vLN=normal; vU=uv; vM=mat; gl_Position=projectionMatrix*viewMatrix*q; }`;
  const craftF = /* glsl */`varying vec3 vP,vN,vL,vLN; varying vec2 vU; varying float vM; uniform float uGlow,uHot; uniform vec3 uTail; uniform sampler2D uDecal;
    float seam(float x,float w){ float a=fwidth(x); return smoothstep(w+a,w,abs(fract(x-.5)-.5))*min(1.,w*2.5/(a+1e-5)); }
    void main(){ vec3 V=-normalize(vP),N=normalize(vN); if(dot(N,V)<0.) N=-N; float m=floor(vM+.5); vec3 c; float ax=abs(vL.x);
      float ao=.55+.45*smoothstep(-.5,.45,vL.y); ao*=mix(1.,.5,smoothstep(.75,.0,abs(ax-1.02))*smoothstep(.7,.0,abs(vL.y-.1))); 
      float pu=vU.x*8.,pv=vU.y*1.35; float sm=max(seam(pu,.014),seam(pv,.022)); float pid=h21(vec2(floor(pu+.5),floor(pv+.5))+m*7.); if(vU.y<-1.) { sm=0.; pid=.5; }
      vec3 fl=vec3(0.); { vec3 S=vec3(${NOZZLE.x},${NOZZLE.y},${(NOZZLE.z + .5).toFixed(2)})-vec3(ax,vL.yz); float d2=dot(S,S); vec3 ln=vec3(vLN.x*sign(vL.x),vLN.yz); fl=uFlameCol*uGlow*max(dot(ln,S/sqrt(d2))+.12,0.)/(d2+.35)*1.1; }
      if(m==0.){ vec3 b=mix(vec3(.60,.57,.50),vec3(.50,.50,.46),pid*.7); float r=.24+.12*pid; // ivory, with a teal belly and one burnt band
        b=mix(vec3(.030,.085,.095),b,smoothstep(-.10,-.075,vL.y-.02*vL.z)); 
        float band=smoothstep(.0,.012,vL.z+.35-ax*.25)*smoothstep(.0,.012,.02-vL.z-.0+ax*.25)*step(1.2,ax)*step(-1.2,vL.y); b=mix(b,vec3(.66,.13,.02),band*step(vL.y,.75));
        if(ax>1.9&&vL.y>.75){ vec2 dv=vec2((vL.z-1.25-(vL.y-.6)*1.15)*1.2,(vL.y-.72)*2.3); }
        b*=1.-.72*sm; float cl=1.; c=lit(N,V,b,r,.0,ao)+env(reflect(-V,N),.05)*.045*(1.+8.*pow(1.-max(dot(N,V),0.),4.))*ao; c+=b*fl+b*vec3(.10,.17,.18)*pow(max(dot(N,normalize(vec3(0.,.8,.6))),0.),1.5)*1.3; }
      else if(m==1.){ vec3 b=vec3(.022,.036,.040)*(1.-.5*sm); c=lit(N,V,b,.42,.2,ao)+b*fl*3.; }
      else if(m==2.){ c=lit(N,V,vec3(.42,.42,.40),.25,1.,ao)+fl*.1; }
      else if(m==3.){ float fr=.06+.94*pow(1.-max(dot(N,V),0.),4.); c=vec3(.004,.012,.015)+env(reflect(-V,N),.03)*fr*1.15; float hud=smoothstep(.06,.0,abs(vL.z+.55))*smoothstep(.2,.0,ax); c+=uFlameCol*hud*.08; }
      else if(m==4.){ vec3 b=vec3(.74,.13,.016)*(1.-.5*sm); c=lit(N,V,b,.3,.0,ao)+b*fl+b*.05; }
      else if(m==5.) c=uFlameCol*(1.5+2.6*uBoost);
      else if(m==6.){ float k=clamp((vL.z-2.46)/.6,0.,1.); vec3 tint=mix(mix(vec3(.34,.33,.31),vec3(.46,.29,.13),smoothstep(.0,.35,k)),mix(vec3(.20,.17,.34),vec3(.10,.22,.36),smoothstep(.6,1.,k)),smoothstep(.35,.7,k)); float pet=seam(vU.x*20.,.035); c=lit(N,V,tint*(1.-.75*pet),.3,1.,1.)+uFlameCol*uHot*pow(k,2.5)*1.0+vec3(1.,.22,.03)*uHot*pow(k,1.6)*.4; }
      else if(m==7.){ float k=clamp((3.06-vL.z)/.76,0.,1.),rr=length(vec2(ax-1.92,vL.y-.1))/.36; float van=smoothstep(.25,.6,abs(fract(vU.x*18.)-.5)*2.); c=mix(vec3(.02),uFlameCol*.55,smoothstep(.0,.5,k)*van); c=mix(c,mix(uFlameCol,vec3(1.),.5)*4.5,smoothstep(.75,.1,rr)*k)*(.45+.75*uHot); }
      else if(m==8.) c=mix(uFlameCol,vec3(1.),.25)*1.6; else c=uTail*(3.2+5.*uHot);
      if(m<5.){ float nv=max(dot(N,V),0.),e=uBoost*pow(1.-nv,1.5); c*=(1.-.30*uBoost)*(1.-.80*e*smoothstep(1.,.1,N.y)); } // a shadow side, so the outline holds against the fire
      gl_FragColor=vec4(c,1.); }`;
  const cu = { uM: new THREE.Matrix4(), uMN: new THREE.Matrix3(), uGlow: 1, uHot: 0, uTail: v3(1.0, .16, .03), uDecal: null };
  const craftM = mat(craftV, craftF, cu, { side: THREE.DoubleSide });
  add(craftG, craftM, 5);

  /* flames: soft discs strung along each jet, brighter where the gas pinches */
  const FN = 46, flameG = inst(new THREE.PlaneGeometry(2, 2), FN * 2); attr(flameG, 'k', Array.from({ length: FN * 4 }, (_, i) => (i % 2 ? ((i >> 1) % 2 ? 1 : -1) : (i >> 2) / (FN - 1))), 2, true);
  const flameM = mat(/* glsl */`attribute vec2 k; varying vec2 vUv; varying vec4 vC; uniform mat4 uM; uniform float uLen,uDia,uHot,uFlk; void main(){ float q=k.x,z=q*uLen; float n=sin(uT*61.+q*9.+k.y)*.5+sin(uT*97.+q*17.)*.5; float cells=max(1.,uLen*.95); float ph=q*cells; float pinch=pow(abs(cos(3.14159*ph)),9.)*exp(-q*1.7)*smoothstep(.02,.1,q);
      float r=mix(.34,.05,pow(q,.8))*(1.+.10*sin(3.14159*min(ph,1.)))*mix(1.,.80+.42*pinch,uDia)+n*.012*uFlk; vec3 jit=vec3(sin(uT*43.+q*8.),cos(uT*37.+q*7.),0.)*.03*q*uFlk;
      vec4 p=uM*vec4(vec3(k.y*${NOZZLE.x},${NOZZLE.y},${(NOZZLE.z - .12).toFixed(2)}+z)+jit,1.); vec4 mv=viewMatrix*p; mv.xy+=position.xy*r*1.9; float a=pow(1.-q,1.25)*(1.+.12*n)*min(1.,uLen/${FN}.*7.);
      float near=smoothstep(.8,3.2,-mv.z); vec3 hot=mix(uFlameCol,vec3(1.,.97,.92),clamp(.5*exp(-q*4.5)+uDia*pinch*.8,0.,.95)); vC=vec4(hot*(.30*smoothstep(-.05,.12,q)*(1.-.62*uDia)+uDia*pinch*2.3+.35*exp(-q*6.)*(1.-.6*uDia)),a*near*mix(.62,.40,clamp(uLen/9.,0.,1.))); vUv=position.xy; gl_Position=projectionMatrix*mv; }`,
    /* glsl */`varying vec2 vUv; varying vec4 vC; void main(){ float r=length(vUv); float a=exp(-r*r*5.5)-.004; if(a<=0.) discard; gl_FragColor=vec4(vC.rgb*vC.a*a*(1.+.8*exp(-r*r*22.)),1.); }`, { uM: cu.uM, uLen: 2, uDia: 0, uHot: 0, uFlk: 1 }, { ...ADD, depthTest: true });
  add(flameG, flameM, 8);
  const shellG = (() => { const g = new THREE.CylinderGeometry(1, 1, 1, 28, 24, true); g.rotateX(Math.PI / 2); g.translate(0, 0, .5); g.deleteAttribute('uv'); return inst(g, 2); })(); attr(shellG, 'k', [-1, 1], 1, true);
  const shellM = mat(/* glsl */`attribute float k; uniform mat4 uM; uniform float uLen,uDia,uFlk; varying vec3 vN,vP; varying float vQ; void main(){ float q=position.z,L=uLen*.62; float cells=max(1.,uLen*.95)*.62; float ph=q*cells; float r=.385*mix(1.,.10,pow(q,1.25))*(1.+uDia*.20*cos(6.28318*ph+3.14159)*exp(-q*1.6)); r*=1.+.03*sin(uT*71.+q*13.+k)*uFlk; vec3 p=vec3(position.xy*r+vec2(k*${NOZZLE.x},${NOZZLE.y}),${(NOZZLE.z - .02).toFixed(2)}+q*L); vec4 w=uM*vec4(p,1.); vP=w.xyz-uCam; vN=mat3(uM)*vec3(position.xy,.12); vQ=q; gl_Position=projectionMatrix*viewMatrix*w; }`,
    /* glsl */`varying vec3 vN,vP; varying float vQ; uniform float uAmt; void main(){ float e=1.-abs(dot(normalize(vN),normalize(vP))); float a=(.05+pow(clamp(e,0.,1.),2.2)*1.1)*pow(clamp(1.-vQ,0.,1.),1.1)*smoothstep(1.,3.5,length(vP)); gl_FragColor=vec4(mix(uFlameCol,vec3(1.),.12)*a*uAmt,1.); }`, { uM: cu.uM, uLen: 2, uDia: 0, uFlk: 1, uAmt: 1 }, ADD);
  add(shellG, shellM, 8);
  /* the round glare at each nozzle */
  const flareG = inst(new THREE.PlaneGeometry(2, 2), 2); attr(flareG, 'k', [-1, 1], 1, true);
  const flareM = mat(/* glsl */`attribute float k; varying vec2 vUv; uniform mat4 uM; uniform float uSize; void main(){ vec4 mv=viewMatrix*uM*vec4(k*${NOZZLE.x},${NOZZLE.y},${(NOZZLE.z + .1).toFixed(2)},1.); mv.xy+=position.xy*uSize; mv.z+=.4; vUv=position.xy; gl_Position=projectionMatrix*mv; }`,
    /* glsl */`varying vec2 vUv; uniform float uAmt; void main(){ float r=length(vUv); float a=exp(-r*r*9.)*.8+exp(-r*4.)*.22+exp(-abs(vUv.y)*46.)*exp(-abs(vUv.x)*3.6)*.5; a*=smoothstep(1.,.6,r); gl_FragColor=vec4(uFlameCol*a*uAmt,1.); }`, { uM: cu.uM, uSize: 1.6, uAmt: 1 }, ADD);
  add(flareG, flareM, 9);

  /* light trails from the fin tips, winglets and pods, left hanging along the track */
  const TN = 40, trailG = (() => { const pos = [], idx = []; [[2.88, 1.75, 3.0, .035], [2.9, -.3, 2.1, .03], [1.92, .1, 3.2, .16]].forEach(([x, y, z, w], j) => [-1, 1].forEach((s) => { const b = pos.length / 3; for (let i = 0; i <= TN; i++) for (const e of [-1, 1]) pos.push(i / TN, e, j * 2 + (s > 0 ? 1 : 0)); for (let i = 0; i < TN; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } })); const g = attr(new THREE.BufferGeometry(), 'position', pos, 3); g.setIndex(idx); return g; })();
  const trailM = mat(/* glsl */`uniform mat4 uM; uniform float uTL,uD0,uSlip,uX; varying vec3 vC; varying float vE; void main(){ float q=position.x,id=position.z,j=floor(id*.5),sd=mod(id,2.)*2.-1.; vec3 o=j<.5?vec3(2.88*sd,1.75,3.0):j<1.5?vec3(2.90*sd,-.40,2.1):vec3(1.92*sd,.1,3.6); float w=j<.5?.028:j<1.5?.022:.13;
      vec3 a=(uM*vec4(o,1.)).xyz; float back=pow(q,1.6)*uTL; vec3 c0,T0,c1,T1; float b0,b1; path(uD0,c0,T0,b0); path(uD0-back,c1,T1,b1); mat3 F0=frameAt(T0,b0),F1=frameAt(T1,b1); vec3 l=transpose(F0)*(a-c0); l.x+=uSlip*back; vec3 p=c1+F1[0]*l.x+F1[1]*l.y+F1[2]*l.z; vec3 v=normalize(p-uCam); vec3 side=normalize(cross(F1[2],v)); w*=1.+q*(j>1.5?5.:1.5); p+=side*w*position.y; vE=position.y;
      float dc=length(p-uCam); vC=(j<.5?vec3(1.,.16,.03)*1.6:j<1.5?uFlameCol*2.:uFlameCol*.30)*pow(1.-q,1.6)*smoothstep(1.2,5.,dc); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    /* glsl */`varying vec3 vC; varying float vE; uniform float uAmt; void main(){ float a=exp(-vE*vE*4.)-.018; gl_FragColor=vec4(vC*max(a,0.)*uAmt,1.); }`, { uM: cu.uM, uTL: 20, uD0: 0, uSlip: 0, uX: 0, uAmt: 1 }, ADD);
  add(trailG, trailM, 7);

  /* boost rings floating over the deck */
  const lights = (geo, part) => { geo.deleteAttribute('uv'); return attr(geo, 'part', new Float32Array(geo.attributes.position.count).fill(part), 1); }, seg = (r1, r2, a, w, d, b, part) => slab([...arc(r2, a - w, a + w, 8), ...arc(r1, a + w, a - w, 8)], d, b, part);
  const six = [0, 1, 2, 3, 4, 5].map((i) => i * Math.PI / 3 + Math.PI / 6), ringG = lights(new THREE.TorusGeometry(3.42, .055, 8, 72), 0);
  // a machined collar of six dark plates, clamped by small blocks at the joints, with a lit tube inside it
  const collarG = join([...six.map((a) => seg(3.56, 4.06, a, .475, .62, .05, 0)), ...six.map((a) => seg(3.50, 4.26, a + Math.PI / 6, .055, .9, .04, 2))]);
  const rA = new THREE.InstancedBufferAttribute(new Float32Array(12), 3); rA.setUsage(THREE.DynamicDrawUsage); const rings = inst(ringG, 4), collars = inst(collarG, 4); for (const g of [rings, collars]) g.setAttribute('at', rA);
  const ringV = (grow) => solid + /* glsl */`attribute float part; attribute vec3 at; void main(){ float k=${grow ? 'at.z<0.?1.:1.+at.z*5.' : '1.'}; vec3 p=position; p.xy*=k; p.x+=at.y; p.y+=1.9; mat3 F; vec3 c,T; float b; path(at.x,c,T,b); F=frameAt(T,b); vec3 q=c+F[0]*p.x+F[1]*p.y+F[2]*p.z; vP=q-uCam; vPart=part; vK=at.z<0.?1.:max(0.,1.-at.z*2.6); vL=position; vN=F*normal; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`;
  const collarM = mat(ringV(false), solid + /* glsl */`void main(){ vec3 V=-normalize(vP),N=normalize(vN); if(dot(N,V)<0.) N=-N; vec3 b=vPart>1.?vec3(.60,.16,.03):vec3(.13,.145,.145); b*=1.-.6*line(length(vL.xy)-3.86,.02,0.); vec3 c=lit(N,V,b,.34,.3,.9)+b*vec3(1.,.50,.18)*max(dot(N,normalize(vec3(-vL.xy,.6))),0.)*2.2; gl_FragColor=vec4(haze(c,vP,0.),smoothstep(3.5,7.,length(vP))); }`, {}, { transparent: true, side: THREE.DoubleSide });
  const ringM = mat(ringV(true), solid + /* glsl */`void main(){ if(vK<=0.) discard; vec3 c=mix(vec3(1.,.45,.12),vec3(1.),.35)*4.2; gl_FragColor=vec4(c*vK*smoothstep(4.,9.,length(vP))*exp(-length(vP)*.0012),1.); }`, {}, ADD);
  add(collars, collarM, 3); add(rings, ringM, 6);

  /* streaks of lit air, long thin and fast */
  const SN = 420, streakG = inst(attr(new THREE.PlaneGeometry(1, 2), 'part', [0, 0, 0, 0], 1), SN), sr = rng(5); attr(streakG, 'k', Array.from({ length: SN * 4 }, () => sr()), 4, true);
  const streakM = mat(/* glsl */`attribute vec4 k; uniform float uLong,uAmt,uThr; varying vec2 vUv; varying float vA; varying vec3 vC; void main(){ float P=170.,d=mod(k.x*P-uS*(.85+.3*k.w),P)-14.; float a=k.y*TAU,r=mix(5.,34.,pow(k.z,.8)); vec2 o=vec2(cos(a)*r*1.35,sin(a)*r*.8+4.5); if(o.y<.5) o.y=.5+(.5-o.y)*.5; float e=position.x+.5; float L=uLong*(.5+k.w); mat3 F; vec3 p0=bendAt(vec3(o,d),F),p1=bendAt(vec3(o,d+L),F); vec3 p=mix(p0,p1,e),v=normalize(p-uCam),sd=normalize(cross(normalize(p1-p0),v)); float D=length(p-uCam); float w=mix(.018,.05,k.w)+D*.0007; p+=sd*w*position.y; vUv=vec2(e,position.y); vA=step(k.x*7.3-floor(k.x*7.3),uAmt)*smoothstep(P-14.,P*.55,d)*smoothstep(1.5,9.,D)*(.4+.6*k.w); vC=mix(vec3(1.,.62,.28),uFlameCol,uThr*.8*step(.35,k.z)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    /* glsl */`varying vec2 vUv; varying float vA; varying vec3 vC; uniform float uGain; void main(){ float a=max(0.,1.-vUv.y*vUv.y)*smoothstep(0.,.25,vUv.x)*smoothstep(1.,.5,vUv.x); gl_FragColor=vec4(vC*a*vA*uGain,1.); }`, { uLong: 4, uAmt: 0, uThr: 0, uGain: 1 }, ADD);
  add(streakG, streakM, 6);

  /* wisps of cloud torn past the track */
  const WN = 26, wispG = inst(new THREE.PlaneGeometry(2, 2), WN), wr = rng(8); attr(wispG, 'k', Array.from({ length: WN * 4 }, () => wr()), 4, true);
  const wispM = mat(/* glsl */`attribute vec4 k; varying vec2 vUv; varying float vA,vS; varying vec3 vP; void main(){ float P=760.,d=mod(k.x*P-uS,P)-20.; float sd=k.y<.5?-1.:1.; vec3 o=vec3(sd*mix(24.,120.,k.z*k.z),mix(-26.,1.,k.w)-k.z*10.,d); mat3 F; vec3 p=bendAt(o,F); vec4 mv=viewMatrix*vec4(p,1.); float s=mix(13.,34.,fract(k.w*5.3)); mv.xy+=position.xy*vec2(s*2.1,s*.62); vUv=position.xy; vS=k.x*40.+k.y*9.; vP=p-uCam; vA=smoothstep(P-20.,P*.6,d)*smoothstep(6.,45.,length(vP)); gl_Position=projectionMatrix*mv; }`,
    /* glsl */`varying vec2 vUv; varying float vA,vS; varying vec3 vP; void main(){ float r=length(vUv); if(r>1.) discard; float n=fbm2(vUv*vec2(3.2,1.7)+vS); float a=smoothstep(.30,.85,n*1.25*(1.-r*r)+.10*(1.-r))*vA*.34; vec3 d=normalize(vP); float ph=max(dot(d,uSun),0.); vec3 c=mix(vec3(.09,.12,.12),vec3(.62,.30,.11),pow(ph,2.))*(.8+.5*n+.3*vUv.y)+uSunCol*pow(ph,12.)*.16; gl_FragColor=vec4(haze(c,vP,0.),a); }`, {}, MIX);
  add(wispG, wispM, 6);

  /* sparks off the skids and the barrier */
  const KN = 260, sparkG = inst(new THREE.PlaneGeometry(1, 2), KN), kr = rng(21); attr(sparkG, 'k', Array.from({ length: KN * 4 }, () => kr()), 4, true);
  const sparkM = mat(/* glsl */`attribute vec4 k; uniform mat4 uM; uniform float uAmt,uSide; varying vec2 vUv; varying vec3 vC; void main(){ float life=.28+.42*k.y; float a=fract(uT/life+k.x),t=a*life; float id=floor(uT/life+k.x); vec3 h=vec3(h11(id*3.1+k.x*91.),h11(id*7.7+k.z*57.),h11(id*1.9+k.w*33.)); float sd=k.z<.5?-1.:1.; if(abs(uSide)>.5) sd=sign(uSide);
      vec3 o=vec3(sd*(abs(uSide)>.5?2.9:2.3),-.42,mix(-1.,2.2,k.w)); vec3 v=vec3(sd*(abs(uSide)>.5?-1.:1.)*mix(1.,9.,h.x),mix(1.5,10.,h.y*h.y),mix(20.,52.,h.z)); vec3 p0=o+v*t+vec3(0.,-13.*t*t,0.),p1=p0+(v+vec3(0.,-26.*t,0.))*.022; p0.y=abs(p0.y+.62)-.62; p1.y=abs(p1.y+.62)-.62; vec3 a0=(uM*vec4(p0,1.)).xyz,a1=(uM*vec4(p1,1.)).xyz; vec3 p=mix(a0,a1,position.x+.5),w=normalize(p-uCam); float D=length(p-uCam); p+=normalize(cross(a1-a0,w))*position.y*(.010+D*.0011); vUv=vec2(position.x+.5,position.y); float on=step(fract(k.x*13.7),uAmt); vC=mix(vec3(1.,.85,.6)*9.,vec3(1.,.28,.04)*3.,smoothstep(.0,.7,a))*(1.-a)*on*smoothstep(.6,2.,D); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    /* glsl */`varying vec2 vUv; varying vec3 vC; void main(){ gl_FragColor=vec4(vC*max(0.,1.-vUv.y*vUv.y)*clamp(vUv.x,0.,1.),1.); }`, { uM: cu.uM, uAmt: 0, uSide: 0 }, ADD);
  add(sparkG, sparkM, 9);

  /* low sun sweeping across the lens: hides the loop's cut without a white flash */
  const sweepM = new THREE.ShaderMaterial({ uniforms: own({ uK: 0, uAsp: 1 }), vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: /* glsl */`varying vec2 vUv; uniform float uK,uAsp; void main(){ float x=vUv.x+(vUv.y-.5)*.35-.5-uK*1.7; float body=exp(-pow(abs(x)*1.12,3.)*3.6),core=exp(-x*x*26.); float a=clamp(body*1.02,0.,1.)*smoothstep(1.,.45,abs(uK)); float y=vUv.y-.56; vec3 c=mix(vec3(.21,.070,.017),vec3(.84,.35,.085),(core*.75+.25*body)*exp(-y*y*5.))+vec3(.55,.24,.07)*exp(-abs(y)*42.)*exp(-abs(x)*2.6); gl_FragColor=vec4(c,a); }`, transparent: true, depthTest: false, depthWrite: false });
  const sweep = add(tri, sweepM, 30);

  /* ---------- one picture ---------- */
  const own2 = new Map(); // half-size clouds and the picture before the warp, per size
  function targets(w, h) { const key = `${w}x${h}`; let t = own2.get(key); if (t) return t; const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    t = { cloud: new THREE.WebGLRenderTarget(Math.max(32, w >> 1), Math.max(32, h >> 1), o), pre: new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: 4 }) }; own2.set(key, t); if (own2.size > 3) { const [k, old] = own2.entries().next().value; old.cloud.dispose(); old.pre.dispose(); own2.delete(k); } return t; }
  const X = v3(), Y = v3(), Z = v3(), M4 = new THREE.Matrix4(), col = new THREE.Color(), UPV = v3(0, 1, 0), P = v3();
  function at(s, x, y, d) { const c = track(s, d); Z.set(c.vx, c.vy, -1).normalize(); X.crossVectors(Z, UPV).normalize(); Y.crossVectors(X, Z); const l = clamp(-c.curve * U.uBankK.value * -1 * -1, -.62, .62), cs = Math.cos(l), sn = Math.sin(l); const R = X.clone().multiplyScalar(cs).addScaledVector(Y, sn), V = Y.clone().multiplyScalar(cs).addScaledVector(X, -sn); return { p: v3(c.x, c.y, -d).addScaledVector(R, x).addScaledVector(V, y), R, U: V, T: Z.clone(), lean: l }; }

  return { frame({ tokens: tk, t, w, h, state }) {
    const n = (k) => N(tk, k), st = state || demo(tk, t), T = st.time, asp = w / h, tall = clamp((1.35 - asp) / .55), b = st.boost, age = st.age, off = st.off;
    const kick = age >= 0 ? Math.exp(-age * 5.5) : 0, S = st.s;
    // left behind: the craft leaps away, hangs there for a beat, then the camera whips back onto it and overshoots a little
    const lagU = age < 0 ? 0 : smooth(0, .16, age) * (1 - smooth(.30, .56, age)) - .30 * Math.exp(-Math.max(0, age - .56) * 5) * Math.sin(Math.max(0, age - .56) * 11) * (age > .56 ? 1 : 0);
    const wide = n('widen') * b * (1 + .22 * Math.max(0, lagU)) * lerp(1, .55, tall);
    // the lens widens while the camera closes in, so the world stretches and the craft keeps its size: `size` is how big it
    // looks next to cruising, measured at the engines, and never much under .6
    const back0 = lerp(7.9, 9.9, tall), tanH = (d) => Math.tan(d * Math.PI / 360), zoom = tanH(n('view')) / tanH(n('view') + wide), size = zoom ** .15 * (1 - .40 * (1 - Math.exp(-n('lag') / 7)) * lagU), back = 2.4 + (back0 - 2.4) * zoom / size;
    // sun, haze, track
    const el = n('sun') * Math.PI / 180; U.uSun.value.set(0.03, Math.sin(el), -Math.cos(el)).normalize(); U.uHaze.value = n('haze'); U.uS.value = S % 11880; U.uT.value = T % 1000; U.uBoost.value = b; U.uSpeed.value = st.speed;
    PX.forEach(([a, f, p], i) => U.uPX.value[i].set(a, f, (f * S + p) % (Math.PI * 2))); PY.forEach(([a, f, p], i) => U.uPY.value[i].set(a, f, (f * S + p) % (Math.PI * 2)));
    col.set(tk['flame-color']); U.uFlameCol.value.set(col.r, col.g, col.b).multiplyScalar(1.15 / Math.max(.2, Math.max(col.r, col.g, col.b)));
    const offY = PY.reduce((q, [a, f, p]) => q + a * Math.sin(f * S + p), 0), offX = PX.reduce((q, [a, f, p]) => q + a * Math.sin(f * S + p), 0);
    // the craft
    const jig = n('shake') * (.35 + .65 * b) * (.3 + n('rumble')), bob = Math.sin(T * 2.1) * .05 + Math.sin(T * 37) * .012 * jig;
    const C = at(S, st.x, .92 + bob, 0), bank = st.bank, pitch = -.045 + .05 * (age >= 0 ? Math.exp(-age * 4) : 0) - .012 * b, yaw = (st.slip || 0) * -.5 + bank * .18;
    M4.makeBasis(C.R, C.U, C.T.clone().negate()); M4.setPosition(C.p); const L = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, bank, 'YXZ'));
    cu.uM.copy(M4).multiply(L); cu.uMN.setFromMatrix4(cu.uM);
    const hot = .22 + .78 * b + .5 * kick; craftM.uniforms.uGlow.value = (.35 + 1.1 * b + .5 * kick) * (.5 + n('flame') * .12); craftM.uniforms.uHot.value = hot;
    // the camera
    const low = n('cam-height'), sh = n('shake'), amp = sh * (kick * .20 + b * .035 * (.25 + n('rumble')) + (st.scrape ? .08 * Math.abs(st.scrape) : 0)), wob = (f, p) => Math.sin(T * f + p) + .6 * Math.sin(T * f * 1.73 + p * 2.1);
    const cam = at(S, st.x * (state ? .94 : lerp(.76, .9, tall) - n('lag') * .012) + wob(47, 1) * amp, lerp(.92, low + .5 + tall * .5, lerp(1, back / back0, .55)) + wob(53, 2) * amp, -back), aim = at(S, st.x * (state ? .88 : lerp(.58, .8, tall)), lerp(1.3, state ? .9 : 2.7, tall) + (low - 3.1) * (low > 3.1 ? -.95 : .28), 16);
    camera.position.copy(cam.p); const roll = at(S, 0, 0, 0).lean; camera.up.set(0, 1, 0).lerp(cam.U, .55).addScaledVector(cam.R, -bank * .10 + wob(41, 3) * amp * .12).normalize(); camera.lookAt(aim.p); void roll;
    const f0 = (n('view') + wide) * Math.PI / 180, half = Math.tan(f0 / 2); camera.fov = clamp(2 * Math.atan(asp > 1.35 ? half : Math.max(half, half * lerp(1, .98 / asp, tall))) * 180 / Math.PI, 20, 128); camera.aspect = asp; camera.near = .25; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    U.uCam.value.copy(camera.position); const inv = M4.multiplyMatrices(camera.projectionMatrix, new THREE.Matrix4().copy(camera.matrixWorldInverse).setPosition(0, 0, 0)).invert(); skyM.uniforms.uInv.value.copy(inv); cloud.u.uInv.value.copy(inv); cloud.u.uOff.value.set(offX, offY, -S);
    // things on the track
    const ar = st.arches.filter((q) => q > S - 30).slice(0, 6), g = gA.array; for (let i = 0; i < 6; i++) { g[i * 2] = i < ar.length ? ar[i] - S : -9e3; g[i * 2 + 1] = ar[i] === st.fin ? 1.12 : 1; } gA.needsUpdate = true; for (let i = 0; i < 4; i++) trackM.uniforms.uArch.value[i] = i < ar.length ? ar[i] - S : -9e3;
    const rg = st.rings || [], ra = rA.array; for (let i = 0; i < 4; i++) { const r = rg[i]; ra[i * 3] = r ? r.s - S : -9e3; ra[i * 3 + 1] = r ? r.x : 0; ra[i * 3 + 2] = r ? r.hit : 9; } rA.needsUpdate = true;
    gateM.uniforms.uOffY.value = pylM.uniforms.uOffY.value = offY;
    trackM.uniforms.uCraft.value.set(st.x, 0, .25 + 1.25 * b + .5 * kick, Math.sin(bank)); trackM.uniforms.uPool.value = 1.5 + n('flame') * (.4 + .8 * b);
    // engines, trails, air
    const len = n('flame') * (.38 + .62 * b + .40 * kick); flameM.uniforms.uLen.value = Math.max(.8, len); flameM.uniforms.uDia.value = n('diamonds') * clamp(.35 + b * 1.3); flameM.uniforms.uHot.value = hot; flameM.uniforms.uFlk.value = .4 + n('rumble');
    for (const k of ['uLen', 'uDia', 'uFlk']) shellM.uniforms[k].value = flameM.uniforms[k].value; shellM.uniforms.uAmt.value = .22 + (1.5 - .5 * n('diamonds')) * b;
    flareM.uniforms.uSize.value = 1.1 + .10 * n('flame') * b + .8 * kick; flareM.uniforms.uAmt.value = .12 + .14 * b + .40 * kick * clamp(n('flame') / 5);
    trailM.uniforms.uTL.value = 8 + 26 * b + n('lag') * 1.2; trailM.uniforms.uD0.value = 0; trailM.uniforms.uAmt.value = .25 + .75 * b; trailM.uniforms.uSlip.value = -(st.slip || 0) * .35;
    const thr = n('threads') * (.20 + .80 * b); streakM.uniforms.uLong.value = 1.5 + st.speed * .022 + 9 * n('streaks') * b + 60 * thr; streakM.uniforms.uAmt.value = clamp(n('streaks') * (.30 + .9 * b) + thr * .5); streakM.uniforms.uThr.value = Math.max(thr, 0); streakM.uniforms.uGain.value = .9 + 1.1 * b + 1.2 * thr;
    sparkM.uniforms.uAmt.value = st.scrape ? .8 : n('sparks') * clamp(.16 + b * 1.2) * .8; sparkM.uniforms.uSide.value = st.scrape || 0;
    sweep.visible = st.sweep !== undefined && Math.abs(st.sweep) < .36; if (sweep.visible) sweepM.uniforms.uK.value = st.sweep / .36;
    // draw
    const own3 = targets(w, h), heat = n('heat') * clamp(.30 + b * 1.1 + kick), cool = n('cool') * lerp(.45, 1, smooth(0, 1, b)), px = (z) => { P.set(z * NOZZLE.x, NOZZLE.y + .1, NOZZLE.z + .9 + len * .3).applyMatrix4(cu.uM).project(camera); return [P.x * .5 + .5, P.y * .5 + .5]; };
    cloud.render(renderer, own3.cloud); skyM.uniforms.uCloud.value = own3.cloud.texture; skyM.uniforms.uPx.value.set(2 / w, 2 / h);
    P.copy(at(S, st.x * .4, 2.5, 420).p).project(camera); const vx = P.x * .5 + .5, vy = P.y * .5 + .5; P.copy(C.p).project(camera); const cx = clamp(lerp(vx, P.x * .5 + .5, .8), .2, .8), cy = clamp(lerp(vy, P.y * .5 + .5, .75), .2, .8), e0 = px(-1), e1 = px(1);
    P.copy(U.uSun.value).multiplyScalar(1e4).add(camera.position).project(camera);
    pipe.render({ w, h, time: T, draw(out) {
      if (heat > .01 || thr > .01 || cool > .01) { renderer.setRenderTarget(own3.pre); renderer.render(scene, camera); warp.u.res.value.set(w, h); warp.u.uC.value.set(cx, cy); warp.u.uE0.value.set(...e0); warp.u.uE1.value.set(...e1); warp.set({ src: own3.pre.texture, uHeat: heat, uThread: thr, uCool: cool, uT: T % 1000, uER: Math.max(.05, Math.hypot(e1[0] - e0[0], (e1[1] - e0[1]) / asp) * asp * .75) }); warp.render(renderer, out); }
      else { renderer.setRenderTarget(out); renderer.render(scene, camera); }
    }, look: { bloom: .075 + .02 * b, exposure: 1.02, vignette: .55, grain: .028, fringe: .006 + .05 * n('blur') * (b * .5 + kick * .6), radial: clamp(n('blur') * (.16 + b * .75 + kick * .5), 0, 1.2), center: [cx, cy], saturation: 1.16, contrast: 1.12, lift: [.0, .008, .012],
      flash: st.flash * .6 + kick * .03 * n('shake'), flashColor: [1.5, .70, .22] } });
  } };
}
