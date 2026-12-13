// Smoke tests for the review kit in jsdom (no layout, so geometry is not checked here).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check } from '../tools/check.mjs';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8');
const example = readFileSync(new URL('../examples/unity-hud/index.html', import.meta.url), 'utf8');

const opened = [];
after(() => { for (const w of opened) w.close(); });
async function load(html = example, beforeParse = () => {}) {
  const errs = [];
  const dom = new JSDOM(html.replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>'), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Element.prototype.setPointerCapture = () => {};
      if (!w.CSS) w.CSS = {};
      w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&');
      w.addEventListener('error', (e) => errs.push(e.message));
      beforeParse(w);
    },
  });
  const w = dom.window;
  opened.push(w);
  await new Promise((r) => setTimeout(r, 50));
  return { w, d: w.document, errs };
}
const key = (w, k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const ptr = (w, el, type, x, y) => el.dispatchEvent(new w.MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }));

test('check.mjs accepts the example and catches mistakes', () => {
  assert.deepEqual(check(example).errors, []);
  const bad = example.replace('"hud-scale": 0.9', '"hud-scal": 0.9').replace('"accent": "#ffb21c"', '"accent": "orange"');
  const errs = check(bad).errors.join('\n');
  assert.match(errs, /unknown token "hud-scal" \(did you mean "hud-scale"\?\)/);
  assert.match(errs, /accent should be #rrggbb/);
});

test('kit boots, renders all options and switches views', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, errs } = await load();
  assert.deepEqual(errs, []);
  assert.equal(d.querySelectorAll('.rk-tabs button').length, 4);
  assert.equal(d.querySelectorAll('.rk-frame').length, 4, 'grid shows every option');
  key(w, 's');
  assert.equal(d.querySelectorAll('.rk-frame').length, 2, 'side by side');
  key(w, 's');
  key(w, '3');
  const frames = d.querySelectorAll('.rk-frame');
  assert.equal(frames.length, 1);
  assert.equal(frames[0].dataset.opt, 'b');
  assert.ok(frames[0].querySelector('[data-part="hotbar"]'), 'template cloned');
  assert.equal(frames[0].querySelector('.rk-screen').style.getPropertyValue('--accent'), '#ffb21c');
  key(w, ' ');
  assert.equal(d.querySelector('.rk-frame').dataset.opt, 'today', 'space flashes the baseline');
  w.dispatchEvent(new w.KeyboardEvent('keyup', { key: ' ' }));
  assert.equal(d.querySelector('.rk-frame').dataset.opt, 'b');
});

test('tweaks, marks, notes and ratings end up in the digest and feedback', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, errs } = await load();
  d.querySelector('[data-view="single"]').click();
  key(w, '4'); // option c, single view
  const inp = d.querySelector('.rk-pbody input.rk-hex[data-k="accent"]');
  inp.value = '#00ff88';
  inp.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(d.querySelector('.rk-screen').style.getPropertyValue('--accent'), '#00ff88');
  const scale = d.querySelector('.rk-pbody input[type=range][data-k="hud-scale"]');
  scale.value = '1.2';
  scale.dispatchEvent(new w.Event('input', { bubbles: true }));
  // draw a circle, then an arrow
  key(w, 'o');
  const svg = d.querySelector('.rk-marks');
  ptr(w, svg, 'pointerdown', 100, 100); ptr(w, svg, 'pointermove', 300, 260); ptr(w, svg, 'pointerup', 300, 260);
  const pop = d.querySelector('.rk-pop');
  assert.equal(pop.hidden, false, 'label popover opens');
  pop.querySelector('input').value = 'too busy here';
  pop.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  key(w, 'a');
  ptr(w, svg, 'pointerdown', 1700, 900); ptr(w, svg, 'pointermove', 1700, 120); ptr(w, svg, 'pointerup', 1700, 120);
  key(w, 'Escape');
  assert.equal(svg.querySelectorAll('.rk-mark').length, 2);
  // feedback tab: rate, pick, note
  d.querySelector('[data-panel="feedback"]').click();
  d.querySelector('[data-rate="c"][data-n="4"]').click();
  const pick = d.querySelector('[data-pick="c"]');
  pick.checked = true; pick.dispatchEvent(new w.Event('change', { bubbles: true }));
  const note = d.querySelector('textarea[data-note="c"]');
  note.value = 'Love the corners, the ability bar is too far right';
  note.dispatchEvent(new w.Event('input', { bubbles: true }));
  const dg = w.ReviewKit.digest();
  assert.match(dg, /^REVIEW combat-hud r1: Combat HUD rework/);
  assert.match(dg, /PICK c "Corners" \| stars c=4\/5/);
  assert.match(dg, /values: accent #ff9d47→#00ff88; hud-scale 1→1\.2/);
  assert.match(dg, /1\. dislike circle .*"too busy here"/);
  assert.match(dg, /2\. dislike arrow .*→ top-right/);
  const fb = w.ReviewKit.feedback();
  assert.equal(fb.pick, 'c');
  assert.equal(fb.options.c.marks.length, 2);
  assert.deepEqual([...fb.options.c.tokens.accent], ['#ff9d47', '#00ff88']);
  assert.ok(fb.state.opts.length >= 4);
  // undo removes the arrow
  key(w, 'z', { ctrlKey: true });
  assert.equal(w.ReviewKit.feedback().options.c.marks.length, 1);
  assert.deepEqual(errs, []);
});

test('my version and layout edits are reported against the source option', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, errs } = await load();
  key(w, '2');
  d.querySelector('[data-act="dup"]').click();
  assert.equal(d.querySelectorAll('.rk-tabs button').length, 5);
  const fb0 = w.ReviewKit.feedback();
  assert.equal(fb0.options['mine-1'].from, 'a');
  // simulate a move of the minimap through the state (no layout engine in jsdom)
  w.ReviewKit.state.opts.find((o) => o.id === 'mine-1').layout.minimap = { dx: -40, dy: 300, hide: false };
  const dg = w.ReviewKit.digest();
  assert.match(dg, /\[mine-1\] "My version 1" \(my version, from a\)/);
  assert.match(dg, /layout: minimap moved -40,\+300px/);
  assert.deepEqual(errs, []);
});

const fx = readFileSync(new URL('../examples/impact-fx/index.html', import.meta.url), 'utf8');
// jsdom has no canvas or Web Audio: record calls on stand-ins instead.
function fakeMedia(w, log) {
  const noop = new Proxy(function () {}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : noop), apply: () => noop, set: () => true });
  w.HTMLCanvasElement.prototype.getContext = function () { return noop; };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = (kind) => { log.push(kind); return { connect: (n) => n, start() {}, stop() {}, frequency: param(), gain: param(), Q: param(), type: '', buffer: null }; };
  w.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; }
    resume() { return Promise.resolve(); }
    createGain() { return node('gain'); } createOscillator() { return node('osc'); } createBiquadFilter() { return node('filter'); }
    createConvolver() { return node('conv'); } createBufferSource() { return node('noise'); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  };
}

test('effect page: mounts run in sync, only the option in focus makes sound, sound tweaks replay it', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  assert.deepEqual(check(fx).errors, []);
  assert.deepEqual(check(fx).warns, []);
  const log = [];
  const { w, d, errs } = await load(fx, (win) => fakeMedia(win, log));
  assert.equal(d.querySelectorAll('.rk-frame').length, 4);
  assert.equal(d.querySelectorAll('.rk-screen canvas.fx').length, 4, 'one effect canvas per option');
  assert.equal(d.querySelector('[data-act="mute"]').closest('.rk-media').hidden, false, 'media controls shown for mounts');
  await new Promise((r) => setTimeout(r, 750)); // past the moment of contact
  const osc = log.filter((k) => k === 'osc').length;
  assert.equal(osc, 5, 'option a alone plays: a thump and four metal partials');
  // a sound tweak on the option in focus plays the sound again
  log.length = 0;
  d.querySelector('[data-view="single"]').click();
  const pitch = d.querySelector('.rk-pbody input[type=range][data-k="pitch"]');
  pitch.value = '1.2';
  pitch.dispatchEvent(new w.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 320));
  assert.ok(log.includes('osc'), 'audition after a sound tweak');
  // muting stops it
  d.querySelector('[data-act="mute"]').click();
  log.length = 0;
  pitch.value = '1.3';
  pitch.dispatchEvent(new w.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 320));
  assert.equal(log.length, 0, 'muted');
  // a mark records the time in the loop
  key(w, 'p');
  const svg = d.querySelector('.rk-marks');
  ptr(w, svg, 'pointerdown', 640, 330); ptr(w, svg, 'pointerup', 640, 330);
  key(w, 'Escape');
  const m = w.ReviewKit.feedback().options.a.marks[0];
  assert.equal(typeof m.t, 'number');
  assert.match(w.ReviewKit.digest(), /values: pitch 0\.85→1\.3/);
  assert.match(w.ReviewKit.digest(), /@\d+(\.\d+)?s/);
  assert.deepEqual(errs, []);
});
