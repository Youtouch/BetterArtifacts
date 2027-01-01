// The review window for Unreal (engines/unreal/review_window), whole: the real pages in jsdom on one side, the real Python on
// the other, and a stand-in for the `unreal` module under it (test/py/window/unreal.py). What it can't show is Unreal itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { skip, EFFECT, key, Editor, openEffect, slide, stopAt } from './py/window/editor.mjs';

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
  // who flies around it stays there while they step on, and a press on the camera takes them back
  const stands = async () => (await e.py('out = S["pilot"] and S["pilot"].at.list()'))?.join();
  await e.py('S["pilot"].at = unreal.Vector(10, 20, 30)');
  e.click('[data-act="step-"]');
  assert.deepEqual((await e.until(() => { const p = e.shows('side'); return p?.effects[0]?.frame === 5 && p; }, 'the next picture')).at, side.at, 'the page has the camera\'s picture');
  await e.until(async () => await stands() === '10,20,30', 'the viewport where the person flew');
  e.click('[data-screenpick="side"]');
  await e.until(async () => await stands() === side.at.join(), 'the viewport back at the camera');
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
  const last = [...form.querySelectorAll('.ue-val')].at(-1), row = [...last.children].slice(0, 3).concat([...last.children[3].children]);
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
  await e.until(() => /None yet/.test(e.d.getElementById('none')?.textContent), 'the first page');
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
  assert.doesNotMatch(html.slice(html.indexOf('window.RK_WINDOW=')), /file:\/\/|shot-1\/|"live": true/);
  assert.equal(await e.py('out = unreal.STATE.get("late captures", 0)'), 0, 'no camera of ours leaves a picture for later, when what it draws into is gone: Unreal 5.7 crashes');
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
  const whom = [...e.d.querySelectorAll('.ue-sheet .ue-file')]; assert.deepEqual(whom.map((b) => b.children[0].textContent), ['A colleague', 'Nobody yet']);
  whom[1].click();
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
  for (const line of [/^ok +Unreal: 5\.8\.1/m, /^ok +the names it uses of Unreal's Python: all \d{3}/m, /^ok +reviews can be handed over: with Perforce/m, /^skipped +the studio's settings file: there is none/m, /^skipped +source control says who submitted a file: the p4 command isn't on this computer/m, /^ok +Unreal's Data Validation answers/m, /^ok +values read: 4 of 4/m, /^ok +the same frame looks the same twice/m, /^ok +every game moves on by one frame: 0\.0167, 0\.0167, 0\.0167 s/m, /^ok +a picture from a player's screen/m, /^ok +two editors can connect/m, /^ok +an animation stands in the level: 33 frames/m, /^ok +an animation steps to a frame/m, /^ok +and back to the same pose/m, /^ok +a model turns/m, /^ok +and can be out of sight/m, /^ok +a material's values read: 1/m, /^ok +a material's value changes the picture/m,
    /^ok +a texture written out as a picture: 64 by 32/m, /^ok +a sound wave written out: 0\.50 s, mono/m, /^ok +a Sound Cue or MetaSound, played once and recorded: 0\.\d+ s, stereo/m, /^ok +an interface screen drawn: 1 parts/m, /^ok +and a value changes it/m, /^skipped +a screen's animation steps/m, /^ok +a text read, and written back letter for letter/m]) assert.match(report, line);
  assert.doesNotMatch(report, /Trail|\/Game|Weapons/);
  assert.equal(await e.py('out = len(unreal.WORLDS)'), 0, 'the game it started is stopped again');
  assert.deepEqual(await e.py('out = [a.label for a in unreal.EDITOR.actors]'), []);
  await e.end();
});

test('every name and argument of ours is one that Unreal has, and the stand-in of these tests takes no others', { skip }, () => {
  // names.json is made from the listing that Unreal writes itself; tools/unreal-names.py says how
  const r = spawnSync('python3', [fileURLToPath(new URL('../tools/unreal-names.py', import.meta.url))], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /^ok: \d{3} names of Unreal/);
});

test('the game can be stopped at any moment: nothing of the window holds on to it, which would crash Unreal', { skip, timeout: 60000 }, async () => {
  const e = new Editor('stopped');
  await e.py(EFFECT + 'S["selected_assets"] = []\nreview_window.open_window()');
  await e.until(() => /None yet/.test(e.d.getElementById('none')?.textContent), 'the first page');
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

test('a window that opens before the browser is ready: the page is loaded again until it is there', { skip, timeout: 30000 }, async () => {
  const e = new Editor('early');
  await e.py(EFFECT + 'import review_kit_core.desk as D\nD.PATIENCE = 0.2\nS["lost"] = 3\nreview_window.open_window()');
  await e.until(() => e.w && /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the first page');
  const loads = e.loads; await e.until(async () => { await new Promise((r) => setTimeout(r, 30)); return true; }, 'a moment');
  for (let i = 0; i < 20; i++) { await e.ask({ tick: 3 }); await new Promise((r) => setTimeout(r, 30)); }
  assert.equal(e.loads, loads, 'and not again after that');
  // the browser in the tab begins anew, as it does with another level: nothing else says so
  await e.py('unreal.BROWSERS[-1].title = ""');
  await e.until(() => e.loads > loads && /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the page again');
  await e.end();
});

test('another level closes a review of an effect in the old one, and a picture needs no open viewport', { skip, timeout: 60000 }, async () => {
  const e = new Editor('level');
  await e.py(EFFECT + 'S["no_viewport"] = True\nimport review_kit_core.session as X\nX.WAIT = 0.3\nreview_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the first page');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
  await stopAt(e, 4);
  await e.until(() => e.shows('side') || e.shows('shooter'), 'a picture taken without the viewport', 15000);
  assert.match((await e.py('import glob, os; out = sorted(os.path.basename(f) for f in glob.glob(os.path.join(W.session.dir, "shots", "*")))')).join(), /-own\.png/);
  // the viewport comes to it after all, as it does when Unreal had to make its shaders first: it takes them from then on, and no two kinds are mixed
  await e.py('S["no_viewport"] = False\nopen(W.session.late, "wb").write(b"late")'); await e.until(async () => (await e.py('out = W.session.plain')) === false, 'the viewport again');
  await e.until(async () => (await e.py('out = [os.path.basename(f) for f in W.session.have.values()]')).some((f) => !/-own/.test(f)), 'a picture from it, without being asked');
  await e.py('S["no_viewport"] = True\nX.RETURNS = 1'); await stopAt(e, 7); await e.until(async () => (await e.py('out = W.session.plain')) === true, 'our own camera once more');
  await e.py('open(W.session.late, "wb").write(b"late")'); await e.until(async () => (await e.py('out = W.session.late')) === null, 'a viewport that is always late'); assert.equal(await e.py('out = W.session.plain'), true, 'is left alone');
  await e.py('unreal.open_level()');
  for (let i = 0; i < 5; i++) await e.ask({ tick: 6 }); // Unreal is still busy with the level, and the window has no browser meanwhile
  await e.py('S["lost"] = 2; unreal.tab_again()'); // and the new browser loses what it is given at first
  await e.until(() => /Another level was opened/.test(e.d.body.textContent), 'why it closed');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('list')?.textContent), 'the review in the list');
  await e.py('unreal.open_level(); unreal.tab_again()'); // with no review open: the list is there again
  await e.until(() => /NS_Trail/.test(e.d.getElementById('list')?.textContent), 'the list, once more');
  e.click('#list button');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review, in the other level');
  assert.equal(await e.py('out = unreal.STATE.get("late captures", 0)'), 0, 'no camera of ours leaves a picture for later, when what it draws into is gone: Unreal 5.7 crashes');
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
ours = lambda x: type(x).__module__.startswith(("review_window", "review_kit_core")) or (isinstance(x, types.FrameType) and ("review_window" in x.f_code.co_filename or "review_kit_core" in x.f_code.co_filename)) or (isinstance(x, types.MethodType) and isinstance(x.__self__, unreal.Object))
out = sorted({repr(x)[:140] for x in gc.garbage if ours(x)})
gc.garbage.clear()`);
  assert.deepEqual(loops, []);
  await e.end();
});

test('the window leaves no unsaved asset in the project: its tab comes with the plugin, and only an Unreal that can\'t read it makes one', { skip, timeout: 60000 }, async () => {
  const e = new Editor('own-tab');
  await e.py(EFFECT + 'review_window.open_window()');
  await e.until(() => /NS_Trail/.test(e.d.getElementById('sel-name')?.textContent), 'the first page');
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), []);
  assert.equal(await e.py('out = W.blueprint.path'), '/BetterArtifacts/ReviewWindow');
  await e.end();
  const old = new Editor('own-tab-old');
  await old.py('unreal.ASSETS.pop("/BetterArtifacts/ReviewWindow", None)\n' + EFFECT + 'review_window.open_window()');
  await old.until(() => /NS_Trail/.test(old.d.getElementById('sel-name')?.textContent), 'the first page there too');
  assert.equal(await old.py('out = W.blueprint.path'), '/Game/ReviewKit/BetterArtifactsReview');
  await old.end();
});

test('what somebody writes is on disk while they still write: a crash takes two seconds of it at most', { skip, timeout: 60000 }, async () => {
  const e = new Editor('typing'); await openEffect(e);
  e.click('[data-panel="feedback"]');
  const words = [], kept = async () => (await e.py('import json, os; f = os.path.join(W.session.dir, "kept.feedback.json"); out = open(f, encoding="utf-8").read() if os.path.exists(f) else ""')) || '';
  const began = Date.now(); let seen = '';
  while (Date.now() - began < 6000 && !seen) { // never a second without another word
    words.push(`word${words.length}`);
    const t = e.d.querySelector('.rk-pbody textarea'); t.value = words.join(' ');
    for (const n of ['input', 'change']) t.dispatchEvent(new e.w.Event(n, { bubbles: true }));
    await new Promise((r) => setTimeout(r, 250)); seen = await e.until(async () => (await kept()) || ' ', 'an answer'); seen = seen.trim();
  }
  assert.match(seen, /word0/, 'there before the person paused');
  assert.ok(Date.now() - began < 5000, `after ${Date.now() - began} ms`);
  await e.end();
});
