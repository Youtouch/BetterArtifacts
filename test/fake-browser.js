// Minimal browser stand-in to run the runtime (and simple games) inside Node's vm.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RUNTIME_SRC = fs.readFileSync(path.join(ROOT, 'src/runtime/runtime.js'), 'utf8');

export function fakeBrowser({ boot, inFrame = false } = {}) {
  const posted = [];
  const listeners = {};
  const noop = () => {};
  const ctx2d = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true });
  class FakeMedia {
    constructor(src) { this.src = src; this.played = 0; }
    cloneNode() { const c = new FakeMedia(this.src); c.parentRef = this; return c; }
    play() { (this.parentRef || this).played++; return Promise.resolve(); }
  }
  const win = {
    __BA_BOOT__: boot,
    devicePixelRatio: 1,
    innerWidth: 800,
    innerHeight: 600,
    addEventListener: (t, fn) => (listeners[t] ||= []).push(fn),
    setTimeout,
    clearTimeout,
    requestAnimationFrame: noop,
    fetch: () => Promise.resolve({ ok: true }),
    console,
    Image: class { constructor() { this.src = ''; this.complete = false; } },
    Audio: FakeMedia,
    document: {
      getElementById: () => ({ getContext: () => ctx2d, width: 0, height: 0 }),
      createElement: () => new FakeMedia(''),
    },
  };
  win.window = win;
  win.parent = inFrame ? { postMessage: (m) => posted.push(m) } : win;
  win.postMessage = noop;
  const context = vm.createContext(win);
  return {
    win,
    posted,
    run(src, file = 'script.js') { vm.runInContext(src, context, { filename: file }); },
    dispatch(type, event) { for (const fn of listeners[type] || []) fn(event); },
  };
}
