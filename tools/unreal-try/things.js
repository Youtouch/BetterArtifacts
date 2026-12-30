/* What the stand-in for Unreal shows besides the bullet trail: a crate, a soldier who runs, and a painted metal. Drawn here
   from formulas, one moment at a time, in the same evening light as the trail's container yard. Metres, z up. */
const RKThings = (() => {
  'use strict';
  const FRAG = `
precision highp float;
uniform vec3 uEye, uTo; uniform vec2 uRes; uniform float uFov, uKind, uYaw, uLod, uRough, uWear; uniform vec3 uTint; uniform vec3 J[16];
const float PI = 3.14159265;
float hash(vec3 p) { p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { return noise(p) * .55 + noise(p * 2.1) * .28 + noise(p * 4.3) * .17; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float limb(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - mix(ra, rb, h); }
vec2 near(vec2 a, vec2 b) { return a.x < b.x ? a : b; }
vec2 soft(vec2 a, vec2 b, float k) { float h = clamp(.5 + .5 * (b.x - a.x) / k, 0.0, 1.0); return vec2(mix(b.x, a.x, h) - k * h * (1.0 - h), a.x < b.x ? a.y : b.y); }

vec3 inCrate(vec3 p) { p.xy = rot(uYaw) * p.xy; return p - vec3(0, 0, .36); }
vec2 crate(vec3 p) {
  p = inCrate(p);
  if (uLod > 2.5) return vec2(box(p, vec3(.42, .62, .34), .002), 1.0);
  float r = uLod > 1.5 ? .004 : .02;
  vec2 d = vec2(box(p - vec3(0, 0, -.05), vec3(.40, .60, .29), r), 1.0);
  d = near(d, vec2(box(p - vec3(0, 0, .28), vec3(.425, .625, .055), r), 1.0));                                  // the lid
  vec3 q = vec3(abs(p.x), abs(p.y), p.z);
  d = near(d, vec2(box(q - vec3(.40, .42, -.05), vec3(.025, .035, .285), r * .5), 1.0));                         // the ribs
  d = near(d, vec2(box(q - vec3(.24, .60, -.05), vec3(.035, .025, .285), r * .5), 1.0));
  d = near(d, vec2(box(q - vec3(.36, .56, -.33), vec3(.05, .05, .03), .006), 2.0));                              // the feet
  if (uLod < 1.5) {
    d = near(d, vec2(box(vec3(p.x - .435, abs(p.y) - .24, p.z - .19), vec3(.014, .045, .075), .006), 2.0));      // the latches
    vec3 h = vec3(p.x, abs(p.y) - .655, p.z - .06); h.x = abs(h.x);
    d = near(d, vec2(min(box(h - vec3(.11, 0, 0), vec3(.012, .035, .012), .006), box(h - vec3(0, .025, 0), vec3(.12, .012, .012), .008)), 2.0)); // the handles
  }
  return d;
}
vec2 soldier(vec3 p) {
  if (length(p - J[0]) > 1.7) return vec2(length(p - J[0]) - 1.2, 3.0);
  vec2 d = vec2(limb(p, J[0], J[1], .125, .115), 3.0);                                    // hips to waist
  d = soft(d, vec2(limb(p, J[1], J[2], .12, .155), 3.0), .07);                            // chest
  d = soft(d, vec2(limb(p, J[4], J[8], .07, .07), 3.0), .06);                             // shoulders
  d = near(d, vec2(limb(p, J[2], J[3], .055, .055), 4.0));                                // neck
  vec3 hd = p - J[3] - vec3(.02, 0, .08); d = soft(d, vec2(length(hd * vec3(1.0, 1.18, .86)) - .108, 3.0), .02);
  d = near(d, vec2(max(length(hd * vec3(1.0, 1.18, .86)) - .113, max(abs(hd.z - .02) - .024, .035 - hd.x)), 5.0));     // visor
  for (int s = 0; s < 2; s++) {
    vec3 a, b, c, h, k, f, t;
    if (s == 0) { a = J[4]; b = J[5]; c = J[6]; h = J[10]; k = J[11]; f = J[12]; } else { a = J[8]; b = J[9]; c = J[7]; h = J[13]; k = J[14]; f = J[15]; }
    d = near(d, vec2(limb(p, a, b, .058, .046), 3.0)); d = near(d, vec2(length(p - b) - .048, 4.0));
    d = near(d, vec2(limb(p, b, c, .046, .034), 3.0)); d = near(d, vec2(length(p - c) - .05, 4.0));
    d = soft(d, vec2(limb(p, h, k, .092, .062), 3.0), .03); d = near(d, vec2(length(p - k) - .064, 4.0));
    d = near(d, vec2(limb(p, k, f, .06, .042), 3.0));
    t = f + normalize(vec3(f.x - k.x, 0, f.z - k.z) + vec3(1e-4)).zyx * vec3(-1, 0, 1) * .15;
    d = near(d, vec2(limb(p, f + vec3(0, 0, -.02), t + vec3(0, 0, -.02), .05, .04), 4.0));
  }
  return d;
}
vec2 samples(vec3 p) {
  vec3 q = p - vec3(0, 0, 1.0); vec2 d = vec2(length(q) - .5, 6.0);
  q = p - vec3(0, 1.7, 1.0); q.xy = rot(uYaw) * q.xy; d = near(d, vec2(box(q, vec3(.42), .03), 6.0));
  q = p - vec3(0, 3.4, 1.0); q.xy = rot(.44 * sin(uYaw)) * q.xy; d = near(d, vec2(box(q, vec3(.02, .5, .5), .01), 6.0));
  float s = min(min(length(p.xy), length(p.xy - vec2(0, 1.7))), length(p.xy - vec2(0, 3.4)));
  return near(d, vec2(max(max(s - .05, p.z - .56), -p.z), 2.0));
}
float yard(vec3 p) { // containers far behind
  float d = box(p - vec3(-9.0, -5.5, 1.3), vec3(1.25, 3.1, 1.3), .03);
  d = min(d, box(p - vec3(-9.6, 1.6, 1.3), vec3(1.25, 3.1, 1.3), .03)); d = min(d, box(p - vec3(-9.4, -2.0, 3.9), vec3(1.25, 3.1, 1.3), .03));
  d = min(d, box(p - vec3(-8.6, 9.0, 1.3), vec3(1.25, 3.1, 1.3), .03)); d = min(d, box(p - vec3(2.0, 9.6, 1.3), vec3(3.1, 1.25, 1.3), .03));
  return min(d, box(p - vec3(0.5, -10.0, 1.3), vec3(3.1, 1.25, 1.3), .03));
}
vec2 map(vec3 p) {
  vec2 d = near(vec2(p.z, 0.0), vec2(yard(p), 7.0));
  return near(d, uKind < .5 ? crate(p) : uKind < 1.5 ? soldier(p) : samples(p));
}
vec3 sky(vec3 d) {
  float h = max(d.z, 0.0); vec3 c = mix(vec3(.27, .135, .15), vec3(.075, .085, .19), smoothstep(0.0, .4, h)); c = mix(c, vec3(.02, .028, .08), smoothstep(.3, 1.0, h));
  return c + vec3(.9, .42, .16) * pow(max(dot(d, normalize(vec3(-1.0, .5, .03))), 0.0), 9.0) * .3;
}
const vec3 LAMP = vec3(3.4, -2.6, 4.4);
float shade(vec3 p, vec3 l, float far) { float r = 1.0, t = .03; for (int i = 0; i < 26; i++) { float h = map(p + l * t).x; r = min(r, 9.0 * h / t); t += clamp(h, .03, .35); if (r < .01 || t > far) break; } return clamp(r, 0.0, 1.0); }
float open_(vec3 p, vec3 n) { float o = 0.0, s = 1.0; for (int i = 1; i < 5; i++) { float h = .055 * float(i); o += (h - map(p + n * h).x) * s; s *= .72; } return clamp(1.0 - 2.2 * o, 0.0, 1.0); }
vec3 normal(vec3 p) { vec2 e = vec2(.0009, -.0009); return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x); }
vec3 glint(vec3 n, vec3 v, vec3 l, float r, vec3 f0) { vec3 h = normalize(v + l); float a = r * r, a2 = a * a, nh = max(dot(n, h), 0.0), nv = max(dot(n, v), .02), nl = max(dot(n, l), 0.0), d = nh * nh * (a2 - 1.0) + 1.0, k = (r + 1.0) * (r + 1.0) / 8.0;
  return a2 / (PI * d * d) / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k) * 4.0) * (f0 + (1.0 - f0) * pow(1.0 - max(dot(h, v), 0.0), 5.0)); }
void main() {
  vec3 f = normalize(uTo - uEye), r = normalize(cross(f, vec3(0, 0, 1))), u = cross(r, f); vec2 s = (gl_FragCoord.xy * 2.0 - uRes) / uRes.x;
  vec3 d = normalize(f + tan(uFov * .5) * (s.x * r + s.y * u)), p = uEye; float t = 0.0; vec2 m = vec2(1.0, -1.0);
  for (int i = 0; i < 130; i++) { p = uEye + d * t; m = map(p); if (m.x < .0006 * t + .0002 || t > 45.0) break; t += m.x * .92; }
  vec3 c = sky(d);
  if (t < 45.0) {
    vec3 n = normal(p), base = vec3(.5), v = -d; float rough = .6, metal = 0.0;
    if (m.y < .5) { float w = smoothstep(.45, .62, fbm(vec3(p.xy * .7, 3.0))); base = mix(vec3(.085, .08, .082), vec3(.03, .032, .04), w); rough = mix(.75, .12, w); n = normalize(n + (vec3(noise(p * 21.0), noise(p * 21.0 + 7.0), 0.0) - .5) * mix(.12, .012, w)); }
    else if (m.y < 1.5) {
      vec3 q = inCrate(p); base = vec3(.115, .15, .062); rough = .55;
      if (abs(q.y) < .30 && abs(q.z + .06) < .075 && q.x > .3) base = mix(base, vec3(.80, .56, .09), step(.2, fract((q.y + q.z) * 9.0)) * .9);
      float e = smoothstep(.46, .72, fbm(q * 9.0) + .30 * smoothstep(.33, .42, max(abs(q.x), abs(q.y) - .2)) * smoothstep(.22, .33, abs(q.z)));
      base = mix(base, vec3(.42, .40, .37), e * .75); metal = e * .8; rough = mix(rough, .38, e); base *= .75 + .5 * fbm(q * 4.0);
    }
    else if (m.y < 2.5) { base = vec3(.11); metal = .7; rough = .42; }
    else if (m.y < 3.5) { base = vec3(.44, .45, .47); rough = .48; base *= .92 + .16 * noise(p * 34.0); }
    else if (m.y < 4.5) { base = vec3(.045, .047, .055); rough = .6; }
    else if (m.y < 5.5) { base = vec3(.95, .36, .06); rough = .18; }
    else if (m.y < 6.5) {
      vec3 q = p; if (p.y > .9 && p.y < 2.6) { q -= vec3(0, 1.7, 1.0); q.xy = rot(uYaw) * q.xy; } else if (p.y < .9) { q -= vec3(0, 0, 1.0); q.xy = rot(uYaw) * q.xy; }
      float w = fbm(q * 5.2 + 3.0) * .75 + fbm(q * 23.0) * .25, bare = smoothstep(.99 - uWear * .5, 1.02 - uWear * .5, w + .25), rim = smoothstep(.93 - uWear * .5, .99 - uWear * .5, w + .25) - bare;
      base = mix(uTint, vec3(.56, .55, .53), bare); base = mix(base, vec3(.16, .06, .025), rim * .85); metal = bare; rough = clamp(mix(uRough, .33, bare) + rim * .3 + (noise(q * 60.0) - .5) * .05, .04, 1.0);
      n = normalize(n + (vec3(noise(q * 95.0), noise(q * 95.0 + 5.0), noise(q * 95.0 + 9.0)) - .5) * (.03 + .07 * bare));
    }
    else { base = p.x > -2.0 ? vec3(.05, .16, .13) : p.z > 2.65 ? vec3(.30, .06, .04) : p.y > 5.0 ? vec3(.34, .17, .03) : p.y > -1.5 ? vec3(.05, .17, .14) : vec3(.32, .07, .05); base *= .7 + .3 * sin((p.x + p.y) * 21.0); rough = .7; }
    vec3 toLamp = LAMP - p; float far = length(toLamp); vec3 l = toLamp / far, sun = normalize(vec3(-1.0, .5, .32)), f0 = mix(vec3(.04), base, metal), diff = base * (1.0 - metal);
    float o = open_(p, n), nl = max(dot(n, l), 0.0) * shade(p + n * .004, l, far);
    vec3 lamp = vec3(1.0, .74, .46) * 46.0 / (far * far), rim_ = vec3(.75, .36, .26) * .9, away = reflect(d, n);
    c = (diff / PI + glint(n, v, l, rough, f0)) * lamp * nl + (diff / PI + glint(n, v, sun, max(rough, .2), f0)) * rim_ * max(dot(n, sun), 0.0);
    c += diff * mix(vec3(.05, .04, .042), vec3(.11, .125, .21), n.z * .5 + .5) * o;
    vec3 bounce = mix(vec3(.035, .03, .036), sky(normalize(away + n * rough * .6)), smoothstep(-.12 - rough * .5, .1 + rough * .4, away.z)); bounce = mix(bounce, vec3(.075, .07, .10), rough * .7);
    c += bounce * (f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - max(dot(n, v), 0.0), 5.0)) * o;
    c = mix(c, sky(vec3(d.xy, .02)) * .8, 1.0 - exp(-t * t * .0007));
  }
  c *= 1.25; c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  gl_FragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(.4545)) + (hash(vec3(gl_FragCoord.xy, 1.0)) - .5) / 255.0, 1.0);
}`;

  /* ---------- the run: 22 frames, from the hips out ---------- */
  const RUN = 22, rad = Math.PI / 180;
  function pose(frame) {
    const a = 2 * Math.PI * frame / RUN, j = [], put = (i, x, y, z) => { j[i] = [x, y, z]; return j[i]; };
    const lean = 13 * rad, z = 0.93 + 0.035 * Math.cos(2 * a + 0.9), sway = 0.02 * Math.sin(a), twist = 0.2 * Math.sin(a);
    const hip = put(0, 0, sway, z), up = (d, side = 0) => [hip[0] + Math.sin(lean) * d, hip[1] + side, hip[2] + Math.cos(lean) * d];
    put(1, ...up(0.2)); put(2, ...up(0.42)); const neck = up(0.6); put(3, neck[0] + 0.01, neck[1], neck[2]);
    for (const [s, sh, el, ha, hi, kn, ft] of [[1, 4, 5, 6, 10, 11, 12], [-1, 8, 9, 7, 13, 14, 15]]) {
      const w = a + (s > 0 ? 0 : Math.PI), c = up(0.49, s * 0.19 * Math.cos(twist)); c[0] -= s * 0.19 * Math.sin(twist); put(sh, ...c);
      const swing = -42 * Math.sin(w) * rad - 0.12, bend = (92 + 16 * Math.sin(w)) * rad; // an arm goes against its leg
      const e = put(el, c[0] + Math.sin(swing) * 0.29, c[1] + s * 0.07, c[2] - Math.cos(swing) * 0.28); put(ha, e[0] + Math.sin(swing + bend) * 0.25, e[1] - s * 0.09, e[2] - Math.cos(swing + bend) * 0.25);
      const h = put(hi, hip[0] + s * 0.1 * Math.sin(twist) * -1, hip[1] + s * 0.1, hip[2] - 0.04), thigh = (14 + 44 * Math.sin(w)) * rad, knee = (26 + 72 * Math.pow(Math.max(0, Math.sin(w - 4.55)), 1.3) + 14 * Math.sin(w)) * rad;
      const k = put(kn, h[0] + Math.sin(thigh) * 0.44, h[1] - s * 0.015, h[2] - Math.cos(thigh) * 0.44); put(ft, k[0] + Math.sin(thigh - knee) * 0.42, k[1], k[2] - Math.cos(thigh - knee) * 0.42);
    }
    const low = Math.min(j[12][2], j[15][2]); if (low < 0.07) for (const x of j) x[2] += 0.07 - low; // nobody runs through the ground
    return j;
  }

  /* ---------- a picture ---------- */
  const KIND = { model: 0, animation: 1, material: 2 };
  const CAMS = { // eye, what it looks at, field of view
    model: { front: [[3.1, 1.3, 1.05], [0, 0, 0.36], 34], side: [[0.35, 3.4, 0.7], [0, 0, 0.36], 34], above: [[1.9, 1.3, 2.7], [0, 0, 0.33], 34], close: [[1.95, 0.85, 1.0], [0, 0, 0.42], 38] },
    animation: { front: [[4.3, 0, 1.15], [0, 0, 0.9], 42], side: [[0.1, 4.3, 1.1], [0.05, 0, 0.9], 42], angle: [[3.3, 2.7, 1.7], [0, 0, 0.88], 42], above: [[1.7, 0.02, 4.4], [0, 0, 0.8], 42] },
    material: { ball: [[3.35, 0, 1.45], [0, 0, 1], 32], box: [[3.1, 1.7, 2.2], [0, 1.7, 1], 32], flat: [[3.35, 3.4, 1.4], [0, 3.4, 1], 32], close: [[0.95, 0.52, 1.24], [0, 0, 1.02], 40] },
  };
  const linear = (hex) => [1, 3, 5].map((i) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  function painter(gl) {
    const sh = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'the picture could not be made'); return s; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
    const at = (n) => gl.getUniformLocation(p, n);
    return (source, cam, frame, frames, t, w, h, joints) => {
      const [eye, to, fov] = Array.isArray(cam) ? cam : CAMS[source][cam] || Object.values(CAMS[source])[0];
      gl.viewport(0, 0, w, h); gl.uniform2f(at('uRes'), w, h); gl.uniform3fv(at('uEye'), eye); gl.uniform3fv(at('uTo'), to); gl.uniform1f(at('uFov'), fov * rad); gl.uniform1f(at('uKind'), KIND[source]);
      gl.uniform1f(at('uYaw'), -2 * Math.PI * frame / frames); gl.uniform1f(at('uLod'), +t.lod || 0); gl.uniform1f(at('uRough'), +(t.roughness ?? 0.35)); gl.uniform1f(at('uWear'), +(t.wear ?? 0.4)); gl.uniform3fv(at('uTint'), linear(t.tint || '#b8531f'));
      gl.uniform3fv(at('J[0]'), (joints || pose(frame % RUN)).flat()); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }
  let canvas = null, paint = null, said = null, large = null, coarse = false, share = 1;
  // Without a graphics card one picture can take seconds. So whatever moves, and many pictures in a row, get fewer dots
  // there, drawn large: as many as keep a picture quick. One picture by itself stays sharp.
  const size = () => (coarse ? [Math.round(1280 * share), Math.round(720 * share)] : [1280, 720]);
  function timed(gl) { const t = performance.now(); paint('animation', 'side', 0, RUN, {}, 1280, 720); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - t; }
  function shown() {
    if (!coarse) return canvas;
    large = large || Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
    large.getContext('2d').drawImage(canvas, 0, 720 - size()[1], ...size(), 0, 0, 1280, 720); return large;
  }
  function rough(on) { coarse = on && share < 1; }
  /** A canvas of one moment of one of them. Without WebGL it says so, in words. */
  function see(source, cam, frame, frames, tokens) {
    if (!canvas) { canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720; const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false }); paint = gl && painter(gl); if (gl) { timed(gl); const ms = timed(gl); if (ms > 150) share = Math.max(1 / 6, Math.min(1 / 2, Math.sqrt(100 / ms))); } }
    if (!paint) {
      if (!said) {
        said = document.createElement('canvas'); said.width = 1280; said.height = 720;
        const g = said.getContext('2d'); g.fillStyle = '#14161c'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#e2e2e2'; g.font = '600 34px system-ui, sans-serif'; g.textAlign = 'center';
        g.fillText('This browser has WebGL turned off, so it can\u2019t be drawn here.', 640, 345); g.font = '28px system-ui, sans-serif'; g.fillStyle = '#a9adb8'; g.fillText('In Unreal this is the real one, in your level.', 640, 395);
      }
      return said;
    }
    paint(source, cam, frame, frames, tokens, ...size());
    return shown();
  }
  /* ---------- a game: the soldier runs across the yard and jumps, with the values as they are at every moment ---------- */
  const run = { x: -4.4, z: 0, vx: 0, vz: 0, step: 0, jumps: 0 };
  function move(t, seconds) {
    const n = Math.max(1, Math.ceil(seconds / 0.01)), dt = seconds / n;
    for (let i = 0; i < n; i++) {
      const top = t['run-speed'] / 100, ground = run.z <= 0 && run.vz <= 0;
      run.vx += Math.max(-1, Math.min(1, (top - run.vx) * 20)) * Math.min(Math.abs(top - run.vx), (ground ? 1 : 0.25) * t['run-acceleration'] / 100 * dt);
      const was = run.x; run.x += run.vx * dt; if (ground) run.step += run.vx * dt * 8.6;
      if (ground) { run.z = run.vz = 0; run.jumps = 0; if (was < -1.4 && run.x >= -1.4 && t['jump-speed'] > 0) { run.vz = t['jump-speed'] / 100; run.jumps = 1; run.vx *= 0.92; } }
      if (run.vz !== 0 || run.z > 0) {
        run.vz -= 9.8 * t['jump-gravity'] * dt; run.z += run.vz * dt;
        if (run.jumps === 1 && run.vz < 0 && String(t['jump-double']) === 'true') { run.vz = t['jump-speed'] / 100 * 0.85; run.jumps = 2; }
        if (run.z <= 0) { run.z = run.vz = 0; run.vx *= 0.8; }
      }
      if (run.x > 4.6) { run.x = -4.6; run.vx *= 0.3; }
    }
  }
  function play(t, seconds) { move(t, seconds); return look(true); }
  /** The same moment from the cameras that go along with whoever plays. */
  function along(cam) {
    if (!canvas) see('animation', 'side', 0, RUN, {});
    if (!paint) return said;
    const x = run.x, views = { player: [[x - 3.4, -1.3, 2.1], [x + 1.6, 0, 1.1], 66], side: [[x, -4.6, 1.5], [x, 0, 1.15], 52], front: [[x + 4.4, 0.3, 1.4], [x, 0, 1.1], 50] };
    paint('animation', views[cam], 0, RUN, {}, ...size(), pose(run.z > 0 ? 6 : run.step % RUN).map((p) => [p[0] + run.x, p[1], p[2] + run.z]));
    return shown();
  }
  function look(moving) {
    if (!canvas) see('animation', 'side', 0, RUN, {});
    if (!paint) return said;
    const was = coarse; if (moving) rough(true);
    paint('animation', [[0.2, -7.6, 1.7], [0, 0, 1.25], 62], 0, RUN, {}, ...size(), pose(run.z > 0 ? 6 : run.step % RUN).map((p) => [p[0] + run.x, p[1], p[2] + run.z]));
    const cv = shown(); coarse = was; return cv;
  }
  return { see, play, move, look, along, rough, run, painter, pose, RUN, get drawn() { return !!paint; } };
})();
if (typeof module !== 'undefined') module.exports = RKThings;
