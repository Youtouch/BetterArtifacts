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

test('round 2: timeline, frame steps, key moments, wipe, hold, help and the phone layout', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const log = [];
  const { w, d, errs } = await load(fx, (win) => fakeMedia(win, log));
  // the timeline shows the key moments from the config
  const ticks = [...d.querySelectorAll('.rk-moments i')].map((i) => i.textContent);
  assert.deepEqual(ticks, ['Swing', 'Contact']);
  // pause, then scrub to just after contact: every option reads the same time
  d.querySelector('[data-act="play"]').click();
  assert.equal(w.ReviewKit.playing(), false);
  const scrub = d.querySelector('.rk-scrub input');
  scrub.value = '0.62';
  scrub.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.ok(Math.abs(w.ReviewKit.time() - 0.62) < 0.01, 'seek moves the shared clock');
  d.querySelector('[data-act="step+"]').click();
  assert.ok(w.ReviewKit.time() > 0.64 && w.ReviewKit.time() < 0.67, 'one frame forward');
  d.querySelector('[data-act="step-"]').click();
  // slow motion
  d.querySelector('[data-act="speed"]').click();
  assert.equal(d.querySelector('.rk-speed').textContent, '0.5×');
  // a pin while paused records the time and the nearest key moment
  d.querySelector('[data-view="single"]').click();
  key(w, 'p');
  const svg = d.querySelector('.rk-marks');
  ptr(w, svg, 'pointerdown', 640, 330); ptr(w, svg, 'pointerup', 640, 330);
  const inp = d.querySelector('.rk-pop input');
  inp.value = 'sparks die too fast';
  d.querySelector('.rk-pop').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  assert.match(w.ReviewKit.digest(), /@0\.62s \(Contact \+0\.07s\)/);
  // wipe view: two stages in one frame, a draggable line, marks only on the top one
  key(w, 'w');
  const vp = d.querySelector('.rk-vp');
  assert.equal(vp.querySelectorAll(':scope > .rk-stage').length, 2);
  assert.ok(vp.querySelector('.rk-under') && vp.querySelector('.rk-over') && vp.querySelector('.rk-wipe'));
  const line = vp.querySelector('.rk-wipe');
  line.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  assert.ok(+line.getAttribute('aria-valuenow') < 50, 'arrow keys move the wipe line');
  // hold for today, by touch or mouse
  key(w, 'w');
  key(w, '3');
  const hold = d.querySelector('[data-hold]');
  assert.ok(hold, 'hold button in single view');
  hold.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true }));
  assert.equal(d.querySelector('.rk-frame').dataset.opt, 'today');
  w.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true }));
  assert.equal(d.querySelector('.rk-frame').dataset.opt, 'b');
  // help opens and closes
  d.querySelector('.rk-helpb').click();
  assert.equal(d.querySelector('.rk-help').hidden, false);
  assert.match(d.querySelector('.rk-help').textContent, /Hold for Today|hold for Today/i);
  key(w, 'Escape');
  assert.equal(d.querySelector('.rk-help').hidden, true);
  assert.deepEqual(errs, []);
});

test('phone layout: one option at a time, swipe to change, bottom sheet opens from the tabs', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const phone = (win) => {
    win.matchMedia = (q) => ({ matches: /max-width: 760px|pointer: coarse/.test(q), addEventListener() {}, removeEventListener() {} });
  };
  const { w, d, errs } = await load(example, phone);
  assert.equal(d.querySelectorAll('.rk-frame').length, 1, 'single view on a phone even when the page asks for a grid');
  const root = d.querySelector('.rk');
  assert.equal(root.dataset.sheet, 'peek');
  d.querySelector('[data-panel="tweak"]').click();
  assert.equal(root.dataset.sheet, 'half', 'tapping a panel tab opens the sheet');
  d.querySelector('.rk-grip').click();
  assert.equal(root.dataset.sheet, 'peek');
  // a one-finger swipe changes option
  const vp = d.querySelector('.rk-vp');
  const first = d.querySelector('.rk-frame').dataset.opt;
  const P = (type, x) => vp.dispatchEvent(new w.MouseEvent(type, { clientX: x, clientY: 200, bubbles: true }));
  const touch = (type, x) => { const e = new w.MouseEvent(type, { clientX: x, clientY: 200, bubbles: true }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); Object.defineProperty(e, 'pointerId', { value: 7 }); vp.dispatchEvent(e); };
  touch('pointerdown', 300); touch('pointermove', 200); touch('pointerup', 150);
  assert.notEqual(d.querySelector('.rk-frame').dataset.opt, first, 'swipe moved to the next option');
  void P;
  assert.match(d.querySelector('.rk-coach').textContent, /Swipe/);
  assert.deepEqual(errs, []);
});

test('round 3: take a color from the picture, nudge parts with buttons, agent replies on marks', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, errs } = await load(example, (win) => {
    win.document.elementsFromPoint = () => [...win.document.querySelectorAll('.rk-frame[data-opt="b"] [data-part="hotbar"]')];
  });
  key(w, '3'); // option b
  d.querySelector('[data-view="single"]').click();
  // the hotbar's own background becomes the accent
  d.querySelector('[data-panel="tweak"]').click();
  const hot = d.querySelector('[data-part="hotbar"]');
  hot.style.backgroundColor = 'rgb(18, 52, 86)';
  d.querySelector('[data-pickcolor="accent"]').click();
  assert.ok(d.querySelector('.rk').classList.contains('rk-picking'));
  ptr(w, d.querySelector('.rk-marks'), 'pointerdown', 300, 300);
  assert.equal(w.ReviewKit.feedback().options.b.tokens.accent[1], '#123456');
  assert.ok(!d.querySelector('.rk').classList.contains('rk-picking'));
  // select a part with the move tool, then nudge it with the pad
  key(w, 'v');
  const marks = d.querySelector('.rk-marks');
  // jsdom has no layout to hit-test, so select the part the way the move tool does
  w.ReviewKit.state.sel = { opt: 'b', part: 'hotbar' };
  d.querySelector('[data-panel="tweak"]').click();
  d.querySelector('[data-act="nstep"]').click();
  d.querySelector('[data-nudge="1,0"]').click();
  d.querySelector('[data-nscale="1"]').click();
  const lay = w.ReviewKit.feedback().options.b.layout.hotbar;
  assert.equal(JSON.stringify(lay.moved), '[10,0]');
  assert.equal(lay.scale, 1.05);
  // a pin, then the agent answers it and leaves a note on the option
  key(w, 'p');
  ptr(w, marks, 'pointerdown', 200, 200); ptr(w, marks, 'pointerup', 200, 200);
  key(w, 'Escape');
  const fb = w.ReviewKit.feedback().options.b.marks[0];
  assert.equal(fb.n, 1);
  assert.ok(fb.id, 'marks carry a stable id');
  w.ReviewKit.agentReply({ round: 1, message: 'Thanks', replies: { 'b#1': 'Moving it up in round 2' }, notes: { b: 'Keeping this layout' } });
  d.querySelector('[data-panel="feedback"]').click();
  assert.match(d.querySelector('.rk-marklist').textContent, /Moving it up in round 2/);
  assert.match(d.querySelector('.rk-pbody').textContent, /Keeping this layout/);
  assert.match(d.querySelector('.rk-marks').innerHTML, /Moving it up/);
  // replies meant for another round are not shown
  w.ReviewKit.agentReply({ round: 2, replies: { 'b#1': 'old' } });
  assert.doesNotMatch(d.querySelector('.rk-pbody').textContent, /Moving it up/);
  assert.deepEqual(errs, []);
});

const jump = readFileSync(new URL('../examples/jump-feel/index.html', import.meta.url), 'utf8');
test('playable page: the demo replays in sync, Play hands the keyboard to the option', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  assert.deepEqual(check(jump).errors, []);
  assert.deepEqual(check(jump).warns, []);
  const { w, d, errs } = await load(jump, (win) => fakeMedia(win, []));
  const sims = () => Object.fromEntries([...d.querySelectorAll('[data-mount="jump"]')].map((m) => { m.__jump.frame(); return [m.closest('[data-option]').dataset.option, m.__jump]; }));
  assert.equal(Object.keys(sims()).length, 4);
  // scrub near the end of the loop: the same inputs give each option its own arc
  d.querySelector('[data-act="play"]').click();
  const scrub = d.querySelector('input[aria-label="Time in the loop"]');
  scrub.value = '3'; scrub.dispatchEvent(new w.Event('input', { bubbles: true }));
  const s = sims();
  const onLedge = (j) => j.sim.events.some((e, i) => e.kind === 'land' && j.sim.events[i - 1]?.kind === 'jump' && i >= 5);
  assert.ok(onLedge(s.a) && onLedge(s.b), 'Snappy and Weighty land on the ledge');
  assert.equal(s.today.sim.stat.high, 104, 'today jumps 104 px, short of the ledge');
  assert.ok(s.today.sim.events.filter((e) => e.kind === 'jump').length >= 3);
  assert.ok(s.a.sim.events[1].t - s.a.sim.events[0].t < 0.4, 'a short tap makes a short hop on Snappy');
  assert.ok(s.today.sim.events[1].t - s.today.sim.events[0].t > 0.8, 'but not on today');
  // Play on option a, from the grid
  d.querySelector('[data-act="play"]').click();
  const btn = d.querySelector('.rk-frame[data-opt="a"] [data-control="play"]');
  btn.click();
  assert.equal(w.ReviewKit.state.cur, 'a');
  const a = () => d.querySelector('.rk-frame[data-opt="a"] [data-mount="jump"]').__jump;
  assert.equal(a().mode, 'play');
  const view = d.querySelectorAll('.rk-frame').length;
  key(w, 's'); key(w, '2');
  assert.equal(d.querySelectorAll('.rk-frame').length, view, 'review shortcuts are off while playing');
  assert.equal(w.ReviewKit.state.cur, 'a');
  const x0 = a().sim.x;
  key(w, 'ArrowRight');
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(a().sim.x > x0 + 20, 'arrow keys run');
  w.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'ArrowRight' }));
  key(w, 'Escape');
  assert.equal(a().mode, 'demo');
  key(w, '2');
  assert.equal(w.ReviewKit.state.cur, 'a', 'kit keys back after Esc');
  // side by side: Play on the compared option re-draws it in focus, already playing
  d.querySelector('[data-view="side"]').click();
  const other = [...d.querySelectorAll('.rk-frame')].find((f) => f.dataset.opt !== w.ReviewKit.state.cur);
  other.querySelector('[data-control="play"]').click();
  assert.equal(w.ReviewKit.state.cur, other.dataset.opt);
  const now = d.querySelector(`.rk-frame[data-opt="${other.dataset.opt}"] [data-mount="jump"]`).__jump;
  assert.equal(now.mode, 'play', 'the re-drawn option starts playing');
  key(w, '1');
  assert.equal(w.ReviewKit.state.cur, other.dataset.opt, 'and has the keyboard');
  key(w, 'Escape');
  assert.deepEqual(errs, []);
});

const jump2 = readFileSync(new URL('../examples/jump-feel-round2/index.html', import.meta.url), 'utf8');
test('round 2: what changed is marked, old values show on hold, putting one back is reported', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  assert.deepEqual(check(jump2).errors, []);
  assert.deepEqual(check(jump2).warns, []);
  assert.match(check(jump.replace('"round": 1', '"round": 2')).warns.join('\n'), /say what changed/);
  const { w, d, errs } = await load(jump2, (win) => { fakeMedia(win, []); win.localStorage.setItem('rk:coach:1', '1'); });
  // a one-time card lists the round's changes
  const coach = d.querySelector('.rk-coach');
  assert.equal(coach.hidden, false);
  assert.match(coach.textContent, /Round 2: here's what changed/);
  assert.match(coach.textContent, /Snappy \(changed\).*Snappy, heavy landing \(new\)/);
  coach.querySelector('[data-act="news-ok"]').click();
  assert.equal(coach.hidden, true);
  assert.equal(w.localStorage.getItem('rk:news:jump-feel-sample:r2'), '1');
  // tabs
  const tabs = [...d.querySelectorAll('.rk-tabs button')].map((b) => b.querySelector('.rk-badge')?.textContent || '');
  assert.deepEqual(tabs, ['', 'changed', 'new', 'new']);
  // the Tweak panel of the changed option lists the changes and the old values
  key(w, '2');
  d.querySelector('[data-view="single"]').click();
  d.querySelector('[data-panel="tweak"]').click();
  const body = d.querySelector('.rk-pbody');
  assert.match(body.querySelector('.rk-since').textContent, /Changed since round 1.*10 px higher.*Jump height 135 → 145/s);
  assert.equal(body.querySelector('[data-k="jump-height"]').closest('.rk-tok').querySelector('.rk-was').textContent, 'was 135');
  // hold B (or the button) to see last round's values in place
  const screen = () => d.querySelector('.rk-frame[data-opt="a"] .rk-screen');
  assert.equal(screen().style.getPropertyValue('--jump-height'), '145px');
  assert.ok(d.querySelector('[data-holdwas="a"]'), 'hold button');
  key(w, 'b');
  assert.equal(screen().style.getPropertyValue('--jump-height'), '135px');
  assert.match(d.querySelector('.rk-fhead').textContent, /showing round 1/);
  w.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'b' }));
  assert.equal(screen().style.getPropertyValue('--jump-height'), '145px');
  d.querySelector('[data-holdwas="a"]').dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true }));
  assert.equal(screen().style.getPropertyValue('--jump-height'), '135px');
  w.dispatchEvent(new w.MouseEvent('pointerup', { bubbles: true }));
  assert.equal(screen().style.getPropertyValue('--jump-height'), '145px');
  // putting a value back is reported to the agent
  const r = d.querySelector('.rk-pbody input[type=range][data-k="jump-height"]');
  r.value = '135'; r.dispatchEvent(new w.Event('input', { bubbles: true })); r.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.deepEqual(JSON.stringify(w.ReviewKit.feedback().options.a.backToLastRound), '["jump-height"]');
  assert.match(w.ReviewKit.digest(), /put back to round 1: jump-height/);
  // the Feedback tab shows the round's changes and the agent's message
  w.ReviewKit.agentReply({ round: 2, message: 'Round 2 is ready.' });
  d.querySelector('[data-panel="feedback"]').click();
  assert.match(d.querySelector('.rk-pbody .rk-since').textContent, /From your agent for round 2.*Round 2 is ready.*You picked Snappy/s);
  assert.deepEqual(errs, []);
});

const sprite = readFileSync(new URL('../examples/sprite-palette/index.html', import.meta.url), 'utf8');
test('readability checks: values, blur, color blindness, silhouettes; marks say which check they were made in', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  assert.deepEqual(check(sprite).errors, []);
  assert.deepEqual(check(sprite).warns, []);
  const { w, d, errs } = await load(sprite);
  d.querySelector('[data-act="check"]').click();
  const items = [...d.querySelectorAll('.rk-menu [data-check]')].map((b) => b.dataset.check);
  assert.deepEqual(JSON.stringify(items), JSON.stringify(['', 'values', 'squint', 'protan', 'deutan', 'tritan', 'silhouette']));
  d.querySelector('.rk-menu [data-check="deutan"]').click();
  assert.equal(d.querySelector('.rk-menu').hidden, true);
  assert.equal(d.querySelector('.rk-stages').dataset.check, 'deutan');
  assert.equal(d.querySelector('[data-act="check"]').getAttribute('aria-pressed'), 'true');
  assert.match(d.querySelector('.rk-fhead').textContent, /green-blind check/);
  key(w, 'c');
  assert.equal(d.querySelector('.rk-stages').dataset.check, 'tritan', 'C steps through the checks');
  // a mark made during a check says so
  key(w, '2'); d.querySelector('[data-view="single"]').click();
  key(w, 'p');
  const svg = d.querySelector('.rk-marks');
  ptr(w, svg, 'pointerdown', 300, 300); ptr(w, svg, 'pointerup', 300, 300);
  key(w, 'Escape');
  assert.equal(w.ReviewKit.feedback().options.a.marks[0].seenAs, 'blue-blind');
  assert.match(w.ReviewKit.digest(), /\[seen in blue-blind check\]/);
  // pages without silhouette parts don't offer that check
  const { d: d2 } = await load();
  d2.querySelector('[data-act="check"]').click();
  assert.equal(d2.querySelector('.rk-menu [data-check="silhouette"]'), null);
  assert.deepEqual(errs, []);
});
