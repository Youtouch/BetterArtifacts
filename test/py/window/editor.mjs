// An editor with its review window for the tests: the real pages in jsdom on one side, the real Python on the other, and a
// stand-in for the `unreal` module under it (unreal.py).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageUnrealPython } from '../../../tools/engines.mjs';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const { JSDOM, VirtualConsole } = await import('jsdom').catch(() => ({}));
export const py = ['python3', 'python'].find((p) => { try { execFileSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']); return true; } catch { return false; } });
export const skip = !JSDOM ? 'jsdom not installed' : !py ? 'no Python 3.9' : false;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Set(), editors = [];
let out, python;
export const setUp = () => { if (skip || out) return; out = mkdtempSync(join(tmpdir(), 'rk-window-')); python = join(stageUnrealPython(out), 'BetterArtifacts/Content/Python'); };
before(setUp);
export const tearDown = () => { for (const e of editors) e.close(); for (const c of running) c.kill(); if (out) rmSync(out, { recursive: true, force: true }); };
after(tearDown);

/** What jsdom leaves out: sizes, pictures and a canvas that remembers which picture it shows. */
export function browserish(w, storage) {
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.Element.prototype.setPointerCapture = () => {};
  w.CSS ||= {}; w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&'); w.CSS.supports = () => true;
  Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { get() { return this.closest('.rk-off,[hidden]') ? null : this.parentNode; } });
  w.Image = class { set src(v) { this._s = v; } get src() { return this._s; } get complete() { return true; } get naturalWidth() { return 1280; } get naturalHeight() { return 720; } };
  w.HTMLCanvasElement.prototype.getContext = function () { const c = this; return new Proxy({}, { get: (_, k) => (k === 'drawImage' ? (im) => { c.shows = im.src; } : () => ({ data: [], addColorStop() {}, width: 0 })), set: () => true }); };
  const kept = { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: (k) => { delete storage[k]; }, key: (i) => Object.keys(storage)[i] ?? null, get length() { return Object.keys(storage).length; }, clear() {} };
  Object.defineProperty(w, 'localStorage', { value: kept });
}

/** An editor with its review window: py() runs Python in it, turn() lets the engine run and the page answer. */
export class Editor {
  constructor(name, program = 'test/py/window/run.py') {
    editors.push(this); this.project = join(out, name); mkdirSync(this.project);
    this.child = spawn(py, [join(root, program), python], { env: { ...process.env, RK_PROJECT: this.project, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
    running.add(this.child); this.child.on('close', () => running.delete(this.child));
    this.answers = []; this.waiting = [];
    createInterface({ input: this.child.stdout }).on('line', (l) => { const a = JSON.parse(l), w = this.waiting.shift(); w ? w(a) : this.answers.push(a); });
    this.lines = []; this.said = []; this.storage = {}; this.loads = 0; this.pageErrors = [];
  }
  async ask(c) {
    this.child.stdin.write(JSON.stringify(c) + '\n');
    const a = this.answers.shift() || await new Promise((r) => this.waiting.push(r));
    assert.equal(a.failed, undefined, a.failed);
    assert.deepEqual(this.mayFail ? a.errors.filter((x) => !this.mayFail.test(x)) : a.errors, []);
    for (const x of a.browser) x.load ? await this.load(x.load) : this.run(x.run);
    return a.out;
  }
  py(code) { return this.ask({ py: code }); }
  run(script) {
    if (!this.w) return; // a browser without a page
    const m = /RKLink\.got\(([\s\S]*)\)$/.exec(script); this.said.push(JSON.parse(m[1]));
    this.w.eval(script);
  }
  async load(url) {
    this.close(); this.loads++;
    const file = fileURLToPath(url), lines = this.lines, storage = this.storage, vc = new VirtualConsole();
    vc.on('jsdomError', (e) => { if (e.type !== 'not implemented' && !/^Not implemented/.test(e.message)) this.pageErrors.push(e.message); });
    vc.on('log', (t) => { if (String(t).startsWith('RKW ')) lines.push(String(t)); });
    this.w = new JSDOM(readFileSync(file, 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc, beforeParse(w) { browserish(w, storage); } }).window;
    this.file = file;
    await sleep(80);
  }
  get d() { return this.w.document; }
  close() { this.w?.close(); }
  /** Lets both sides run until f() holds. */
  async until(f, what, ms = 25000) {
    for (const t = Date.now(); Date.now() - t < ms;) {
      while (this.lines.length) await this.ask({ line: this.lines.shift() });
      await this.ask({ tick: 2 });
      const got = await f(); if (got) return got;
      await sleep(15);
    }
    assert.fail(`never: ${what}. The window said ${JSON.stringify(this.said.slice(-4)).slice(0, 700)}`);
  }
  click(sel) { const e = this.d.querySelector(sel); assert.ok(e, `no ${sel} on the page`); e.click(); }
  /** The picture the page shows for a camera, as the words the stand-in wrote in it. */
  shows(cam) {
    const c = [...this.d.querySelectorAll(`.rk-stage .ue-cam[data-cam="${cam}"] canvas`)].find((x) => x.offsetParent); if (!c?.shows || c.closest('.ue-old')) return null;
    const raw = c.shows.startsWith('data:') ? Buffer.from(c.shows.split(',')[1], 'base64') : readFileSync(join(dirname(this.file), c.shows)), t = raw.toString('latin1');
    return JSON.parse(t.slice(t.indexOf('{"')));
  }
  async end() { this.close(); this.child.stdin.end(); await new Promise((r) => this.child.on('close', r)); }
  get bar() { return this.d.querySelector('.ue-status')?.textContent || ''; }
  files(...at) { const p = join(this.project, 'ReviewKit', ...at); return existsSync(p) ? readdirSync(p) : []; }
}
export const EFFECT = `
unreal.TRAIL = unreal.NiagaraSystem("/Game/FX/NS_Trail", {"User.Width": 3.0, "User.Color": unreal.LinearColor(1, .5, .1, 1), "User.Smoke": True, "User.Drift": unreal.Vector(0, 0, 1)})
unreal.DATA = unreal.DataAsset("/Game/Weapons/DA_Trail"); unreal.DATA.props.update(speed=400.0, brightness=1)
S["selected_assets"] = [unreal.TRAIL]
`;
export const key = (e, k) => e.d.body.dispatchEvent(new e.w.KeyboardEvent('keydown', { key: k, bubbles: true }));
export async function openEffect(e, live = /Live in the viewport/) {
  await e.py(EFFECT + 'review_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the selected effect on the first page');
  e.click('#sel');
  await e.until(() => live.test(e.bar), 'the review page');
}
export function slide(e, k, v) {
  e.click('[data-panel="tweak"]');
  const r = e.d.querySelector(`.rk-range[data-k="${k}"]`); assert.ok(r, `${k} has a slider`);
  r.value = v; for (const t of ['input', 'change']) r.dispatchEvent(new e.w.Event(t, { bubbles: true }));
}
export const frameNow = (e) => +/frame (\d+)/.exec(e.d.querySelector('.rk-time').textContent)?.[1];
export async function stopAt(e, n) {
  if (e.w.ReviewKit.playing()) e.click('[data-act="play"]');
  for (let i = 0; i < 80 && frameNow(e) !== n; i++) e.click(`[data-act="step${frameNow(e) > n ? '-' : '+'}"]`);
  assert.equal(frameNow(e), n);
}

/** Someone without Unreal: a browser that opens the link. The door and the review in it are two pages, as in a real one. */
export class Browser {
  constructor() { this.pageErrors = []; this.storage = {}; editors.push(this); }
  async open(link) {
    const me = this, url = new URL(link), html = await (await fetch(url.origin + '/', { headers: { connection: 'close' } })).text(), vc = new VirtualConsole();
    vc.on('jsdomError', (e) => { if (!/^Not implemented/.test(e.message)) this.pageErrors.push('door: ' + e.message); });
    vc.on('warn', (...a) => this.pageErrors.push('door: ' + a.join(' ')));
    this.door = new JSDOM(html, { runScripts: 'dangerously', url: link, virtualConsole: vc, beforeParse(w) {
      browserish(w, me.storage);
      Object.assign(w, { TextEncoder, TextDecoder, Response, DecompressionStream, Uint8Array, Int32Array, DataView, ArrayBuffer });
      w.Blob = class { constructor([b]) { this.b = b; } };
      w.URL.createObjectURL = (x) => 'data:;base64,' + Buffer.from(x.b).toString('base64'); w.URL.revokeObjectURL = () => {};
      Object.defineProperty(w.HTMLIFrameElement.prototype, 'srcdoc', { set(text) { me.show(text, this); } });
      const inside = { postMessage: (m) => me.w && me.pass(me.w, m, me.w.parent_) };
      me.inside = inside; Object.defineProperty(w.HTMLIFrameElement.prototype, 'contentWindow', { get: () => inside });
    } }).window;
  }
  pass(w, data, source) { setTimeout(() => { if (w.closed) return; const e = new w.MessageEvent('message', { data }); Object.defineProperty(e, 'source', { value: source }); w.dispatchEvent(e); }, 0); }
  show(text) {
    const me = this, vc = new VirtualConsole(); this.w?.close();
    vc.on('jsdomError', (e) => { if (!/^Not implemented/.test(e.message)) this.pageErrors.push(e.message); });
    const up = { postMessage: (m) => me.pass(me.door, m, me.inside) };
    this.w = new JSDOM(text.replaceAll('parent.postMessage', 'parent_.postMessage').replace('e.source===parent&&', 'e.source===parent_&&'), { runScripts: 'dangerously', pretendToBeVisual: true, url: this.door.location.href, virtualConsole: vc, beforeParse(w) { browserish(w, me.storage); w.parent_ = up; } }).window;
  }
  join(name) { const d = this.door.document; d.getElementById('name').value = name; d.getElementById('form').dispatchEvent(new this.door.Event('submit', { bubbles: true, cancelable: true })); }
  get d() { return this.w.document; }
  get bar() { return this.w?.document.querySelector('.ue-status')?.textContent || ''; }
  get said() { return []; }
  lines = [];
  ask() {}
  click(sel) { const e = this.d.querySelector(sel); assert.ok(e, `no ${sel} on the page`); e.click(); }
  shows(cam) { return this.w && Editor.prototype.shows.call(this, cam); }
  close() { this.w?.close(); this.door?.close(); }
}
