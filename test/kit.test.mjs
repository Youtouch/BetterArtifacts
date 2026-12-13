// Smoke tests for the review kit in jsdom (no layout, so geometry is not checked here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check } from '../tools/check.mjs';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8');
const example = readFileSync(new URL('../examples/unity-hud/index.html', import.meta.url), 'utf8');

async function load(html = example) {
  const dom = new JSDOM(html.replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>'), { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/' });
  const w = dom.window;
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.Element.prototype.setPointerCapture = () => {};
  if (!w.CSS) w.CSS = {};
  w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&');
  const errs = [];
  w.addEventListener('error', (e) => errs.push(e.message));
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
