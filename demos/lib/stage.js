// Puts a 3D scene on a review page: one drawing context for every option, drawn from the page's shared clock, at the size
// it is shown. Slows nobody down: nothing is drawn while nothing changes, and the picture gets coarser before it gets slow.
import * as THREE from 'three';
import { Pipeline } from './pipeline.js';

const small = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700; // a phone
let gpu = null;
function shared() {
  if (gpu) return gpu;
  const canvas = document.createElement('canvas');
  // a computer without a working graphics chip can still draw this, in software, at a frame every second or so, and the page
  // would hang with it: the stills are better there. #3d at the end of the address asks for the scene all the same.
  const slowOk = /[#&]3d\b/.test(location.hash);
  const how = { failIfMajorPerformanceCaveat: !slowOk, alpha: false, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' };
  let renderer; try { // asked for here first, so a browser without it gets the stills and no complaint
    const gl = canvas.getContext('webgl2', how); if (!gl?.getShaderPrecisionFormat?.(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) return (gpu = { failed: true });
    const chip = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(chip ? chip.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); // some browsers draw in software without saying so
    if (!slowOk && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) return (gpu = { failed: true, weak: true });
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false });
  } catch { return (gpu = { failed: true }); }
  renderer.setPixelRatio(1);
  const g = (gpu = { canvas, renderer, pipe: new Pipeline(renderer), views: new Set(), quality: small() ? .8 : 1, slow: 0, fast: 0, world: null, lost: false, crawl: 0, stuck: 0, was: 0, slowOk });
  // a phone may take the graphics chip away (another app, low memory): the stills show, and the scene comes back with it
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); g.lost = true; for (const v of g.views) v.still(true); });
  canvas.addEventListener('webglcontextrestored', () => { g.lost = false; for (const v of g.views) v.still(false); });
  return g;
}
let raf = 0, last = 0, turn = 0;
function loop(now) {
  raf = requestAnimationFrame(loop);
  const g = gpu, dt = Math.min(.1, (now - last) / 1000); last = now; turn++; let drew = 0, n = 0;
  if (document.hidden || g.lost || g.gaveUp) return;
  // at its coarsest and still slow: the option in focus keeps every frame, the others take turns
  for (const v of g.views) if (!g.turns || v.active() || (n++ + turn) % 3 === 0) drew += v.draw(dt) ? 1 : 0;
  // as coarse as it gets and still under 8 pictures a second for a while: stop, show the stills, and leave the page quick to use
  // One long wait is the graphics chip getting a new effect ready, which is normal at the start; a row of them is a machine that can't do it.
  const gap = now - g.was; g.was = now;
  if (drew && !g.slowOk) {
    g.stuck = gap > 400 ? g.stuck + 1 : 0; g.crawl = gap > 125 && g.quality <= .4 ? g.crawl + 1 : Math.max(0, g.crawl - 2);
    if (g.stuck === 5) { g.quality = .4; g.turns = true; }
    if (g.stuck > 12 || g.crawl > 40) { g.gaveUp = true; for (const v of g.views) { v.still(true); v.say('A still picture: 3D is slow on this device'); } }
  }
  if (drew) { // the picture gets coarser when the machine can't keep up, and finer again when it can. A phone saving power runs at 30 a second (33 ms) whatever we do: two steps down at most for that
    if (dt > .04 || (dt > .03 && g.quality > .65)) { g.slow++; g.fast = 0; } else if (dt < .019) { g.fast++; g.slow = Math.max(0, g.slow - .5); }
    if (g.slow > 14) { if (g.quality <= .4) g.turns = true; g.quality = Math.max(.4, g.quality * .8); g.slow = 0; }
    if (g.fast > 420) { g.quality = Math.min(1, g.quality * 1.12); g.fast = 0; }
  }
}
let swiped = false, first = null; // on a phone one option fills the screen: say once that there are more
function swipeHint(el, ctx, top) {
  if (first === null) first = ctx.option; if (ctx.option !== first) swiped = true;
  if (swiped || !small() || innerWidth > 700) return;
  const n = [...document.querySelectorAll('.rk-tabs [role="tab"]')], h = document.createElement('div'), px = ctx.stage.width / Math.max(300, innerWidth);
  h.textContent = `${n.length > 1 ? `${n.length} versions: s` : 'S'}wipe to compare \u2192`; h.setAttribute('aria-hidden', 'true');
  h.style.cssText = `position:absolute;left:50%;top:${top || `${12 * px}px`};translate:-50% 0;padding:${7 * px}px ${14 * px}px;border-radius:${20 * px}px;background:#000c;color:#fff;font:600 ${14 * px}px system-ui,sans-serif;white-space:nowrap;pointer-events:none;z-index:3;transition:opacity .6s`;
  el.append(h); setTimeout(() => { h.style.opacity = 0; setTimeout(() => h.remove(), 700); }, 5500);
}
/**
 * ReviewKit.mount(name, …) for a scene. `make({ THREE, renderer, pipe })` is called once for the page and gives
 * { frame({ tokens, t, w, h, state, ctx, dt }) } which draws one picture on the renderer's canvas at w x h.
 * `extra(el, ctx, api)` may add what one option needs beyond the picture (sound, a playable mode, captions):
 * { update, frame(t, dt), state, destroy, busy() }. `stills` ({ option id: picture }) show until the first frame, and where 3D can't run.
 */
export function stage(name, make, extra, { maxWidth = 1600, minRatio = 1, stills = {}, hintTop = '' } = {}) {
  window.ReviewKit.mount(name, (el, tokens, ctx) => {
    const g = shared();
    const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;background:#0a0c12 center/cover no-repeat'; el.prepend(cv);
    const pic = stills[ctx.option]; if (pic) cv.style.backgroundImage = `url(${pic})`;
    const say = (words) => { el.classList.add('is-still'); el.insertAdjacentHTML('beforeend', `<p style="position:absolute;left:50%;bottom:1.2em;translate:-50% 0;margin:0;padding:.35em .8em;border-radius:2em;background:#000c;color:#fff;font:500 ${ctx.stage.width / 54}px system-ui;white-space:nowrap;z-index:2">${words}</p>`); };
    if (g.failed && pic) { say(g.weak ? 'A still picture: this computer draws without a graphics chip' : 'A still picture: this browser has 3D turned off'); return {}; } // the still says it all but the movement
    if (g.failed) { el.insertAdjacentHTML('beforeend', '<p style="position:absolute;inset:0;display:grid;place-items:center;margin:0;color:#cfd6e4;font:500 28px system-ui">This picture needs WebGL, which this browser has turned off.</p>'); return {}; }
    const c2 = cv.getContext('2d'); // see-through, so the still shows until the first frame
    let t = tokens, key = '', dirty = true;
    const more = extra ? extra(el, ctx, { tokens: () => t, redraw: () => { dirty = true; } }) : {};
    const view = { say, active: () => ctx.active(), still(on) { if (on) { cv.width = cv.width; } key = ''; dirty = true; }, draw(dt) {
      if (!el.isConnected) return false;
      const b = el.getBoundingClientRect(); // as shown: the stage is scaled to its card
      if (b.width < 8 || b.bottom < 0 || b.top > innerHeight || b.right < 0 || b.left > innerWidth) return false;
      const time = ctx.time(); more.frame?.(time, dt);
      if (!g.world) { g.world = make({ THREE, renderer: g.renderer, pipe: g.pipe }); last = performance.now(); } // here and not when the page is built: the page and the stills are on the screen first
      const scale = Math.min(maxWidth, b.width * Math.max(minRatio, Math.min(2, devicePixelRatio || 1))) * g.quality, w = Math.max(64, Math.round(scale / 8) * 8), h = Math.max(36, Math.round(w * ctx.stage.height / ctx.stage.width * (el.offsetHeight / ctx.stage.height) / (el.offsetWidth / ctx.stage.width)));
      const k = `${time}|${w}|${h}`; if (k === key && !dirty && !more.busy?.()) return false;
      key = k; dirty = false;
      if (g.canvas.width !== w || g.canvas.height !== h) g.renderer.setSize(w, h, false);
      g.world.frame({ tokens: t, t: time, w, h, state: more.state, ctx, dt });
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      c2.drawImage(g.canvas, 0, 0); return true;
    } };
    swipeHint(el, ctx, hintTop);
    g.views.add(view); if (!raf) raf = requestAnimationFrame(() => { raf = requestAnimationFrame((n) => { last = n; loop(n); }); });
    return { ...more, update(tk) { t = tk; dirty = true; more.update?.(tk); }, destroy() { g.views.delete(view); more.destroy?.(); if (!g.views.size) { cancelAnimationFrame(raf); raf = 0; } } };
  });
}
