// The review window for Unreal (engines/unreal/review_window), whole: the real pages in jsdom on one side, the real Python on
// the other, and a stand-in for the `unreal` module under it (test/py/window/unreal.py). What it can't show is Unreal itself.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageUnrealPython } from '../tools/engines.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { JSDOM, VirtualConsole } = await import('jsdom').catch(() => ({}));
const py = ['python3', 'python'].find((p) => { try { execFileSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']); return true; } catch { return false; } });
const skip = !JSDOM ? 'jsdom not installed' : !py ? 'no Python 3.9' : false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Set();
let out, python;
before(() => { if (skip) return; out = mkdtempSync(join(tmpdir(), 'rk-window-')); python = join(stageUnrealPython(out), 'BetterArtifacts/Content/Python'); });
after(() => { for (const c of running) c.kill(); if (out) rmSync(out, { recursive: true, force: true }); });

/** An editor with its review window: py() runs Python in it, turn() lets the engine run and the page answer. */
class Editor {
  constructor(name) {
    this.project = join(out, name); mkdirSync(this.project);
    this.child = spawn(py, [join(root, 'test/py/window/run.py'), python], { env: { ...process.env, RK_PROJECT: this.project, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
    running.add(this.child); this.child.on('close', () => running.delete(this.child));
    this.answers = []; this.waiting = [];
    createInterface({ input: this.child.stdout }).on('line', (l) => { const a = JSON.parse(l), w = this.waiting.shift(); w ? w(a) : this.answers.push(a); });
    this.lines = []; this.said = []; this.storage = {}; this.loads = 0; this.pageErrors = [];
  }
  async ask(c) {
    this.child.stdin.write(JSON.stringify(c) + '\n');
    const a = this.answers.shift() || await new Promise((r) => this.waiting.push(r));
    assert.equal(a.failed, undefined, a.failed);
    assert.deepEqual(a.errors, []);
    for (const x of a.browser) x.load ? await this.load(x.load) : this.run(x.run);
    return a.out;
  }
  py(code) { return this.ask({ py: code }); }
  run(script) {
    const m = /RKLink\.got\(([\s\S]*)\)$/.exec(script); this.said.push(JSON.parse(m[1]));
    this.w.eval(script);
  }
  async load(url) {
    this.close(); this.loads++;
    const file = fileURLToPath(url), lines = this.lines, storage = this.storage, vc = new VirtualConsole();
    vc.on('jsdomError', (e) => { if (e.type !== 'not implemented' && !/^Not implemented/.test(e.message)) this.pageErrors.push(e.message); });
    vc.on('log', (t) => { if (String(t).startsWith('RKW ')) lines.push(String(t)); });
    this.w = new JSDOM(readFileSync(file, 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: vc, beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Element.prototype.setPointerCapture = () => {};
      w.CSS ||= {}; w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&'); w.CSS.supports = () => true;
      Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { get() { return this.closest('.rk-off,[hidden]') ? null : this.parentNode; } });
      w.Image = class { set src(v) { this._s = v; } get src() { return this._s; } get complete() { return true; } get naturalWidth() { return 1280; } get naturalHeight() { return 720; } };
      w.HTMLCanvasElement.prototype.getContext = function () { const c = this; return new Proxy({}, { get: (_, k) => (k === 'drawImage' ? (im) => { c.shows = im.src; } : () => ({ data: [], addColorStop() {}, width: 0 })), set: () => true }); };
      const kept = { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: (k) => { delete storage[k]; }, key: (i) => Object.keys(storage)[i] ?? null, get length() { return Object.keys(storage).length; }, clear() {} };
      Object.defineProperty(w, 'localStorage', { value: kept });
    } }).window;
    this.file = file;
    await sleep(80);
  }
  get d() { return this.w.document; }
  close() { this.w?.close(); }
  /** Lets both sides run until f() holds. */
  async until(f, what, ms = 9000) {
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
    return JSON.parse(t.slice(t.indexOf('{')));
  }
  async end() { this.close(); this.child.stdin.end(); await new Promise((r) => this.child.on('close', r)); }
  get bar() { return this.d.querySelector('.ue-status')?.textContent || ''; }
  files(...at) { const p = join(this.project, 'ReviewKit', ...at); return existsSync(p) ? readdirSync(p) : []; }
}
const EFFECT = `
unreal.TRAIL = unreal.NiagaraSystem("/Game/FX/NS_Trail", {"User.Width": 3.0, "User.Color": unreal.LinearColor(1, .5, .1, 1), "User.Smoke": True, "User.Drift": unreal.Vector(0, 0, 1)})
unreal.DATA = unreal.DataAsset("/Game/Weapons/DA_Trail"); unreal.DATA.props.update(speed=400.0, brightness=1)
S["selected_assets"] = [unreal.TRAIL]
`;
const key = (e, k) => e.d.body.dispatchEvent(new e.w.KeyboardEvent('keydown', { key: k, bubbles: true }));
async function openEffect(e) {
  await e.py(EFFECT + 'review_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the selected effect on the first page');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review page');
}
function slide(e, k, v) {
  e.click('[data-panel="tweak"]');
  const r = e.d.querySelector(`.rk-range[data-k="${k}"]`); assert.ok(r, `${k} has a slider`);
  r.value = v; for (const t of ['input', 'change']) r.dispatchEvent(new e.w.Event(t, { bubbles: true }));
}
const frameNow = (e) => +/frame (\d+)/.exec(e.d.querySelector('.rk-time').textContent)?.[1];
async function stopAt(e, n) {
  if (e.w.ReviewKit.playing()) e.click('[data-act="play"]');
  for (let i = 0; i < 80 && frameNow(e) !== n; i++) e.click(`[data-act="step${frameNow(e) > n ? '-' : '+'}"]`);
  assert.equal(frameNow(e), n);
}

test('an effect by itself: every frame, camera and value on the page is the one in the level', { skip, timeout: 60000 }, async () => {
  const e = new Editor('effect');
  await openEffect(e);
  assert.deepEqual(e.pageErrors, []);
  await stopAt(e, 7);
  const one = await e.until(() => { const p = e.shows('shooter'); return p?.effects[0]?.frame === 7 && p; }, 'a picture of frame 7');
  assert.equal(one.effects[0].values['User.Width'], 3);
  assert.equal(await e.py('out = unreal.EDITOR.effects[0].paused'), true);
  // back one frame, then another camera on the same frame
  e.click('[data-act="step-"]');
  await e.until(() => e.shows('shooter')?.effects[0]?.frame === 6, 'the frame before');
  e.click('[data-screenpick="side"]');
  const side = await e.until(() => { const p = e.shows('side'); return p?.effects[0]?.frame === 6 && p; }, 'the same frame from the side');
  assert.notDeepEqual(side.at, one.at);
  await e.until(async () => (await e.py('out = S["pilot"] and S["pilot"].at.list()'))?.join() === side.at.join(), 'the viewport looks through that camera again after the picture');
  // a slider changes the effect itself
  slide(e, 'width', 6);
  await e.until(() => e.shows('side')?.effects[0]?.values['User.Width'] === 6, 'the picture with the new width');
  assert.equal(await e.py('out = unreal.TRAIL.users["User.Width"]'), 3, 'the asset itself is as it was');
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), []);
  await e.py('review_window.close_review()');
  assert.deepEqual(await e.py('out = [a.label for a in unreal.EDITOR.actors]'), [], 'nothing is left in the level');
  await e.end();
});

test('set up: a line to fly along, a value of another asset, and a name that is not there', { skip, timeout: 60000 }, async () => {
  const e = new Editor('setup');
  await openEffect(e);
  e.click('[data-ue="settings"]');
  const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form');
  assert.equal(form.querySelectorAll('.ue-val').length, 4, 'the effect\'s own values are there without typing');
  assert.match(form.querySelector('.ue-val').textContent, /number, now 3/);
  const set = (el, v) => { el.value = v; el.dispatchEvent(new e.w.Event('input', { bubbles: true })); };
  form.elements.flies.checked = true; form.elements.flies.onchange(); set(form.elements.speed, 300); set(form.elements.distance, 30); set(form.elements.frames, 20);
  form.querySelector('.ue-addval').click();
  const row = [...form.querySelectorAll('.ue-val')].at(-1).children;
  set(row[1], '/Game/Weapons/DA_Trail.Brightness'); set(row[3], 0); set(row[5], 5);
  const loads = e.loads;
  form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
  await e.until(() => e.loads > loads && /Live/.test(e.bar), 'the page again with the new set up');
  await stopAt(e, 4);
  const p = await e.until(() => { const x = e.shows('shooter'); return x?.effects[0]?.frame === 4 && x; }, 'frame 4 on the line');
  assert.equal(p.effects[0].at[0], 300 + 300 * 100 * 4 / 60, 'at 300 m/s it is 20 m along after 4 frames');
  e.click('[data-ue="settings"]');
  const again = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form again');
  again.querySelector('.ue-addval').click(); set([...again.querySelectorAll('.ue-val')].at(-1).children[1], 'Widht');
  again.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
  await e.until(() => e.said.some((m) => m.is === 'say' && /no value called Widht/.test(m.text)), 'a sentence about the wrong name');
  await e.end();
});

test('the pick goes into the project as one undo step, after a look and a check out', { skip, timeout: 60000 }, async () => {
  const e = new Editor('apply');
  await e.py(EFFECT);
  await openEffect(e);
  await e.py(`
s = W.session; s.on_setup({"frames": 30, "fps": 60, "path": None, "cameras": s.setup["cameras"], "values": s.setup["values"] + [{"name": "/Game/Weapons/DA_Trail.Speed", "min": 100, "max": 900}]})`);
  await e.until(() => /Live/.test(e.bar) && e.w.ReviewKit.versions()[0].tokens.speed === 400, 'the speed on the page');
  slide(e, 'speed', 250);
  await e.until(async () => (await e.py('out = unreal.DATA.props["speed"]')) === 250, 'the value tried in the asset');
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), [], 'trying a value never marks the asset changed');
  await e.py('S["others"]["/Game/Weapons/DA_Trail"] = "Sam"; S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /DA_Trail is checked out by Sam, so nothing was changed/.test(m.text)), 'who has the file');
  await e.py('S["others"].clear(); S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text)), 'the values in the project');
  assert.match(await e.py('out = S["asked"][-1]'), /Speed: 250, was 400/);
  assert.equal(await e.py('out = unreal.DATA.props["speed"]'), 250);
  assert.deepEqual(await e.py('out = S["checked_out"]'), ['/Game/Weapons/DA_Trail']);
  await e.py('review_window.close_review()');
  assert.equal(await e.py('out = unreal.DATA.props["speed"]'), 250, 'closing leaves what was applied');
  await e.end();
});

const GAME = (kinds) => `
unreal.WORLDS[:] = [${kinds.map((k, i) => `unreal.World("Game${i}", "${k}")`).join(', ')}]
`;
for (const [what, kinds, words, views] of [
  ['a server and two clients', ['server', 'client', 'client'], /2 players and a server/, ['Client 1 (fires)', 'Client 2', 'Side', 'Target', 'Muzzle']],
  ['a game alone', ['alone'], /The game is running/, ['Player', 'Side', 'Target', 'Muzzle']],
]) test(`a shot caught from ${what}: every view is the same instant, and the game goes on after it`, { skip, timeout: 90000 }, async () => {
  const e = new Editor(kinds.join('-'));
  await e.py(EFFECT + 'S["selected_assets"] = []\nreview_window.open_window()');
  await e.until(() => /None yet/.test(e.d.getElementById('list')?.textContent), 'the first page');
  e.click('#catch');
  await e.until(async () => (await e.py('out = S["play"]')) === 'asked', 'the game asked to start');
  await e.py(GAME(kinds));
  await e.until(() => words.test(JSON.stringify(e.said.at(-1) || '')) || e.said.some((m) => words.test(m.game || '')), 'what is running');
  await e.py('CATCH = W.session.catcher; out = None');
  await e.until(async () => (await e.py('out = bool(W.session.catcher and W.session.catcher.watch.on is not None)')), 'waiting for a shot');
  // the same shot shows on every player's screen, one frame later on the others
  await e.py(`
shooter = [w for w in unreal.WORLDS if w.kind != "server"]
for w in shooter: unreal.fire(w, unreal.TRAIL, (100, 0, 150), life=0.2)
`);
  await e.until(() => /Shots from the game/.test(e.bar), 'the review of the shot', 20000);
  assert.deepEqual(e.pageErrors, []);
  assert.deepEqual([...e.d.querySelectorAll('[data-screenpick]')].map((b) => b.textContent.trim()).slice(0, views.length).length, views.length);
  assert.deepEqual(await e.py('out = [c["name"] for c in W.session.setup["cameras"]]'), views);
  await stopAt(e, 5);
  e.click('[data-screenpick="all"]');
  await e.until(() => e.shows('side'), 'the pictures of frame 5');
  const cams = await e.py('out = [c["id"] for c in W.session.setup["cameras"]]'), seen = cams.map((c) => e.shows(c));
  assert.equal(new Set(seen.map((s) => s.effects[0].frame)).size, 1, 'all views show one frame of the effect');
  const one = seen[0].effects[0].frame;
  // through a player's eyes: the arms and the gun, not the player's own body. From the side: the other way round
  assert.deepEqual(seen[0].parts, ['arms', 'gun']);
  assert.deepEqual(e.shows('side').parts, ['body', 'gun for others']);
  await stopAt(e, 6);
  await e.until(() => e.shows('side')?.effects[0]?.frame === one + 1, 'the next frame is exactly one on');
  // the games got their clocks back, and the arms and the gun are the player's own again
  assert.equal(await e.py('out = all(c.props["only_owner_see"] == (c.name_ in ("arms", "gun")) for c in unreal.OBJECTS if isinstance(c, unreal.PrimitiveComponent))'), true);
  const clocks = await e.py('out = [[w.dilation, w.settings.props["min_undilated_frame_time"], w.settings.props["max_undilated_frame_time"]] for w in unreal.WORLDS]');
  for (const c of clocks) assert.deepEqual(c, [1, 0.0005, 0.4]);
  assert.equal(await e.py('out = len([o for o in unreal.OBJECTS if isinstance(o, unreal.RenderTarget) and not o.dead])'), 0);
  // another version: change a value, and the next shot is caught with it
  slide(e, 'width', 8);
  await e.until(() => e.d.querySelector('.ue-bar.ue-need'), 'Shoot this version');
  e.click('[data-ue="catch"]');
  await e.until(async () => (await e.py('out = bool(W.session.catcher and W.session.catcher.watch.on is not None)')), 'waiting for the second shot');
  await e.py('for w in shooter: unreal.fire(w, unreal.TRAIL, (100, 0, 150), life=0.2)');
  await e.until(async () => (await e.py('out = len(W.session.setup["shots"])')) === 2 && /Shots from the game/.test(e.bar), 'the second shot', 20000);
  assert.equal(await e.py('out = W.session.setup["shots"][1]["tokens"]["width"]'), 8);
  assert.deepEqual(await e.py('out = [s["label"] for s in W.session.setup["shots"]]'), ['Shot 1', 'Width 8'], 'named after what is different');
  // shared: one file with every picture in it
  e.click('[data-ue="share"]');
  const file = await e.until(() => e.files().find((f) => f.endsWith('.html')), 'the shared page');
  const html = readFileSync(join(e.project, 'ReviewKit', file), 'utf8');
  assert.doesNotMatch(html.slice(html.indexOf('window.RK_UNREAL=')), /file:\/\/|shot-1\/|"live": true/);
  await e.end();
});

test('notes are kept: Send writes the file, and a computer with no notes in its browser gets the editor\'s copy', { skip, timeout: 60000 }, async () => {
  const e = new Editor('notes');
  await openEffect(e);
  const note = e.d.querySelector('.rk-panel textarea, textarea');
  key(e, 'v'); e.w.ReviewKit.versions();
  e.click('[data-panel="feedback"]');
  const overall = e.d.querySelector('.rk-pbody textarea'); assert.ok(overall || note);
  overall.value = 'The trail is too thin at the end'; overall.dispatchEvent(new e.w.Event('input', { bubbles: true })); overall.dispatchEvent(new e.w.Event('change', { bubbles: true }));
  e.click('[data-act="send"]');
  const sent = await e.until(() => e.files().find((f) => f.endsWith('.feedback.json')), 'the feedback file');
  assert.match(readFileSync(join(e.project, 'ReviewKit', sent), 'utf8'), /too thin at the end/);
  e.click('[data-ue="home"]');
  await e.until(() => /feedback sent/.test(e.d.getElementById('list')?.textContent), 'the review in the list');
  e.storage = {}; // another browser, or its memory cleared
  e.click('#list button');
  await e.until(() => /Live/.test(e.bar) && /too thin at the end/.test(JSON.stringify(e.w.ReviewKit.feedback())), 'the notes back on the page');
  await e.end();
});

test('Check this Unreal: a line for each thing the window needs, with no name from the project in it', { skip, timeout: 60000 }, async () => {
  const e = new Editor('check');
  await e.py(EFFECT + 'review_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the first page');
  e.click('#check');
  await e.until(async () => (await e.py('out = S["play"]')) === 'asked', 'the game asked to start', 20000);
  await e.py(GAME(['server', 'client', 'client']));
  const report = await e.until(() => e.files().includes('unreal-check.txt') && readFileSync(join(e.project, 'ReviewKit/unreal-check.txt'), 'utf8'), 'the report', 20000);
  assert.doesNotMatch(report, /^NO/m, report);
  for (const line of [/^ok +Unreal: 5\.8\.1/m, /^ok +values read: 4 of 4/m, /^ok +the same frame looks the same twice/m, /^ok +every game moves on by one frame: 0\.0167, 0\.0167, 0\.0167 s/m, /^ok +a picture from a player's screen/m]) assert.match(report, line);
  assert.doesNotMatch(report, /Trail|\/Game|Weapons/);
  assert.equal(await e.py('out = len(unreal.WORLDS)'), 0, 'the game it started is stopped again');
  assert.deepEqual(await e.py('out = [a.label for a in unreal.EDITOR.actors]'), []);
  await e.end();
});

test('the game can be stopped at any moment: nothing of the window holds on to it, which would crash Unreal', { skip, timeout: 60000 }, async () => {
  const e = new Editor('stopped');
  await e.py(EFFECT + 'S["selected_assets"] = []\nreview_window.open_window()');
  await e.until(() => /None yet/.test(e.d.getElementById('list')?.textContent), 'the first page');
  // running, with an effect heard
  await e.py(GAME(['server', 'client', 'client']) + 'unreal.fire(unreal.WORLDS[1], unreal.TRAIL, life=9)');
  await e.until(() => /2 players and a server/.test(e.d.getElementById('game-text')?.textContent), 'what runs');
  await e.py('unreal.fire(unreal.WORLDS[2], unreal.TRAIL, life=9)');
  await e.until(() => e.d.querySelector('#heard button'), 'the effect that was heard');
  assert.deepEqual(await e.py('out = unreal.end_play()'), []);
  await e.until(() => /Play as you always do/.test(e.d.getElementById('game-text')?.textContent), 'no game');
  // halfway through a shot
  await e.py(GAME(['server', 'client', 'client']));
  await e.until(() => /2 players and a server/.test(e.d.getElementById('game-text')?.textContent), 'what runs again');
  await e.py('unreal.PLAY.props["RunUnderOneProcess"] = False');
  e.click('#catch');
  await e.until(() => /turn on Run Under One Process/.test(e.d.body.textContent), 'why only one screen could be caught');
  await e.py('unreal.PLAY.props["RunUnderOneProcess"] = True');
  e.click('#catch');
  await e.until(() => !/Stop waiting/.test(e.d.getElementById('catch').textContent), 'not waiting');
  e.click('#catch');
  await e.until(async () => (await e.py('out = bool(W.session.catcher and W.session.catcher.watch.on is not None)')), 'waiting for a shot');
  await e.py('unreal.fire(unreal.WORLDS[1], unreal.TRAIL, life=0.5)');
  await e.until(async () => (await e.py('out = bool(W.session.catcher and W.session.catcher.frame > 3)')), 'a shot half caught');
  assert.deepEqual(await e.py('out = unreal.end_play()'), []);
  await e.until(() => /stopped before a shot/.test(e.d.getElementById('say')?.textContent || e.d.body.textContent), 'what happened, in words');
  await e.end();
});

test('Unreal 5.8 with Niagara Toolsets on: Apply writes the effect\'s own values, and says which one did not get in', { skip, timeout: 60000 }, async () => {
  const e = new Editor('toolsets');
  await e.py(EFFECT + 'unreal.ToolsetRegistry = unreal.Toolset\nS["t3d"] = False\nS["answers"] = [unreal.AppReturnType.YES] * 3\nreview_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the first page');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
  assert.equal(await e.py('out = len(W.session.setup["values"])'), 4, 'the names come from the plugin');
  slide(e, 'width', 8);
  await e.settle?.();
  e.click('[data-ue="apply"]');
  await e.until(async () => (await e.py('out = unreal.TRAIL.users["User.Width"]')) === 8, 'the width in the effect');
  assert.ok((await e.py('out = S["modified"]')).includes('NS_Trail'), 'undo knows how it was');
  await e.py('S["refused"] = ["Width"]');
  slide(e, 'width', 5);
  e.click('[data-ue="apply"]');
  await e.until(() => /Left for you: set Width = 5/.test(e.d.body.textContent), 'what is left to do by hand');
  assert.equal(await e.py('out = unreal.TRAIL.users["User.Width"]'), 8);
  await e.end();
});

test('another level closes a review of an effect in the old one, and a picture needs no open viewport', { skip, timeout: 60000 }, async () => {
  const e = new Editor('level');
  await e.py(EFFECT + 'S["no_viewport"] = True\nimport review_window.session as X\nX.WAIT = 0.3\nreview_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the first page');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
  await stopAt(e, 4);
  await e.until(() => e.shows('side') || e.shows('shooter'), 'a picture taken without the viewport', 15000);
  await e.py('unreal.open_level()');
  await new Promise((r) => setTimeout(r, 200));
  await e.py('unreal.tab_again()');
  await e.until(() => /Another level was opened/.test(e.d.body.textContent), 'why it closed');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('list')?.textContent), 'the review in the list');
  await e.py('unreal.open_level(); unreal.tab_again()'); // with no review open: the list is there again
  await e.until(() => /NS_Trail/.test(e.d.getElementById('list')?.textContent), 'the list, once more');
  e.click('#list button');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review, in the other level');
  await e.end();
});

// Unreal 5.8.3 can crash when Python's garbage collector finds one of Unreal's own functions in a loop of objects that point
// at each other. So the window makes no such loops: everything it drops goes at once, without the collector.
test('nothing the window drops is left for the garbage collector', { skip, timeout: 90000 }, async () => {
  const e = new Editor('loops');
  await e.py('import gc, types\ngc.collect()\ngc.disable()\n' + EFFECT + 'review_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the first page');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
  await stopAt(e, 3);
  await e.until(() => e.shows('side') || e.shows('shooter'), 'a picture');
  e.click('[data-ue="home"]');
  await e.until(() => e.d.getElementById('catch'), 'the first page again');
  await e.py(GAME(['server', 'client']));
  await e.until(() => /1 player and a server/.test(e.d.getElementById('game-text')?.textContent), 'what runs');
  e.click('#catch');
  await e.until(async () => (await e.py('out = bool(W.session.catcher and W.session.catcher.watch.on is not None)')), 'waiting for a shot');
  await e.py('unreal.fire(unreal.WORLDS[1], unreal.TRAIL, life=0.2)');
  await e.until(() => /Shots from the game/.test(e.bar), 'the shot', 20000);
  await e.py('review_window.close_review()');
  const loops = await e.py(`
gc.set_debug(gc.DEBUG_SAVEALL)
gc.collect()
gc.set_debug(0)
ours = lambda x: type(x).__module__.startswith("review_window") or (isinstance(x, types.FrameType) and "review_window" in x.f_code.co_filename) or (isinstance(x, types.MethodType) and isinstance(x.__self__, unreal.Object))
out = sorted({repr(x)[:140] for x in gc.garbage if ours(x)})
gc.garbage.clear()`);
  assert.deepEqual(loops, []);
  await e.end();
});
