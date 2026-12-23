// Puts a 3D scene on a review page: one drawing context for every option, drawn from the page's shared clock, at the size
// it is shown. Slows nobody down: nothing is drawn while nothing changes, and the picture gets coarser before it gets slow.
import * as THREE from 'three';
import { Pipeline } from './pipeline.js';

let gpu = null;
function shared() {
  if (gpu) return gpu;
  const canvas = document.createElement('canvas');
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }); } catch { return (gpu = { failed: true }); }
  renderer.setPixelRatio(1);
  return (gpu = { canvas, renderer, pipe: new Pipeline(renderer), views: new Set(), quality: 1, slow: 0, fast: 0, world: null });
}
let raf = 0, last = 0;
function loop(now) {
  raf = requestAnimationFrame(loop);
  const g = gpu, dt = Math.min(.1, (now - last) / 1000); last = now; let drew = 0;
  if (document.hidden) return;
  for (const v of g.views) drew += v.draw(dt) ? 1 : 0;
  if (drew) { // the picture gets coarser when the machine can't keep up, and finer again when it can
    if (dt > .03) { g.slow++; g.fast = 0; } else if (dt < .019) { g.fast++; g.slow = Math.max(0, g.slow - .5); }
    if (g.slow > 24) { g.quality = Math.max(.4, g.quality * .82); g.slow = 0; }
    if (g.fast > 420) { g.quality = Math.min(1, g.quality * 1.12); g.fast = 0; }
  }
}
/**
 * ReviewKit.mount(name, …) for a scene. `make({ THREE, renderer, pipe })` is called once for the page and gives
 * { frame({ tokens, t, w, h, state, ctx, dt }) } which draws one picture on the renderer's canvas at w x h.
 * `extra(el, ctx, api)` may add what one option needs beyond the picture (sound, a playable mode, captions):
 * { update, frame(t, dt), state, destroy, busy() }.
 */
export function stage(name, make, extra, { maxWidth = 1600 } = {}) {
  window.ReviewKit.mount(name, (el, tokens, ctx) => {
    const g = shared();
    const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; el.prepend(cv);
    if (g.failed) { el.insertAdjacentHTML('beforeend', '<p style="position:absolute;inset:0;display:grid;place-items:center;margin:0;color:#cfd6e4;font:500 28px system-ui">This picture needs WebGL, which this browser has turned off.</p>'); return {}; }
    if (!g.world) g.world = make({ THREE, renderer: g.renderer, pipe: g.pipe });
    const c2 = cv.getContext('2d', { alpha: false }); let t = tokens, key = '', dirty = true;
    const more = extra ? extra(el, ctx, { tokens: () => t, redraw: () => { dirty = true; } }) : {};
    const view = { draw(dt) {
      if (!el.isConnected) return false;
      const b = el.getBoundingClientRect(); // as shown: the stage is scaled to its card
      if (b.width < 8 || b.bottom < 0 || b.top > innerHeight || b.right < 0 || b.left > innerWidth) return false;
      const time = ctx.time(); more.frame?.(time, dt);
      const scale = Math.min(maxWidth, b.width * Math.min(2, devicePixelRatio || 1)) * g.quality, w = Math.max(64, Math.round(scale / 8) * 8), h = Math.max(36, Math.round(w * ctx.stage.height / ctx.stage.width * (el.offsetHeight / ctx.stage.height) / (el.offsetWidth / ctx.stage.width)));
      const k = `${time}|${w}|${h}`; if (k === key && !dirty && !more.busy?.()) return false;
      key = k; dirty = false;
      if (g.canvas.width !== w || g.canvas.height !== h) g.renderer.setSize(w, h, false);
      g.world.frame({ tokens: t, t: time, w, h, state: more.state, ctx, dt });
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      c2.drawImage(g.canvas, 0, 0); return true;
    } };
    g.views.add(view); if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    return { ...more, update(tk) { t = tk; dirty = true; more.update?.(tk); }, destroy() { g.views.delete(view); more.destroy?.(); if (!g.views.size) { cancelAnimationFrame(raf); raf = 0; } } };
  });
}
