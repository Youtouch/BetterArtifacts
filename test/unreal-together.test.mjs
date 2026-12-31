// Two people in one review, each in their own Unreal (engines/unreal/review_window/together.py and engines/window/review_kit_core/live.py): two whole editors
// from test/py/window/editor.mjs, connected the way two computers are, over a socket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, EFFECT, Editor, Browser, openEffect, slide, stopAt, sleep, root, frameNow, py } from './py/window/editor.mjs';

/** Lets both editors run until f() holds. */
async function both(a, b, f, what, ms = 15000) {
  for (const t = Date.now(); Date.now() - t < ms;) {
    for (const e of [a, b]) { while (e.lines.length) await e.ask({ line: e.lines.shift() }); await e.ask({ tick: 2 }); }
    const got = await f(); if (got) return got;
    await sleep(15);
  }
  assert.fail(`never: ${what}. First: ${JSON.stringify(a.said.slice(-3)).slice(0, 500)} Second: ${JSON.stringify(b.said.slice(-3)).slice(0, 500)}`);
}
const type = (e, el, v) => { el.value = v; el.dispatchEvent(new e.w.Event('input', { bubbles: true })); el.dispatchEvent(new e.w.Event('change', { bubbles: true })); };
const submit = (e, form) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
async function invite(e, name) {
  e.click('[data-ue="live"]');
  const form = e.d.querySelector('.ue-sheet form');
  type(e, form.elements.me, name); submit(e, form);
  await e.until(() => e.d.querySelector('.ue-sheet textarea'), 'a code to send');
  const [code, link] = [...e.d.querySelectorAll('.ue-sheet textarea')].map((x) => x.value);
  e.link = link;
  return code;
}
async function join_(e, code, name) {
  await e.until(() => e.d.getElementById('me')?.value, 'the first page, with a name in it');
  type(e, e.d.getElementById('code'), code); type(e, e.d.getElementById('me'), name); submit(e, e.d.getElementById('join'));
}
async function shot(e, kind) { // the game starts, and someone fires
  await e.until(async () => (await e.py('out = S["play"]')) === 'asked', 'the game asked to start');
  await e.py(`unreal.WORLDS[:] = [unreal.World("Server", "server"), unreal.World("Game", "${kind}")]`);
  await e.until(async () => (await e.py('c = W.session.catcher; out = bool(c and c.watch.on is not None)')), 'waiting for a shot');
  const loads = e.loads;
  await e.py('unreal.fire(unreal.WORLDS[1], unreal.TRAIL, (100, 0, 150), life=0.1)');
  await e.until(() => e.loads > loads && /Shots from the game/.test(e.bar), 'the review of the shot', 20000);
}
const live = (e) => e.w.ReviewKit?.live?.();
async function together(name, setup = '') {
  const a = new Editor(name + '-a'), b = new Editor(name + '-b');
  await openEffect(a);
  await b.py(EFFECT + setup + '\nreview_window.open_window()');
  await join_(b, await invite(a, 'Ada'), 'Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  return [a, b];
}

// the frame of the effect that is seen: one that steps back is shown by its twin
const SEEN = 'out = [round(c.age * 60) for c in unreal.EDITOR.effects if not getattr(c.outer, "hidden", False)][0]';

test('two editors with the same effect: one frame, one camera, one set of values, in both viewports', { skip, timeout: 60000 }, async () => {
  const [a, b] = await together('same');
  assert.equal([live(a).with, live(b).with, live(b).presenter].join(), 'Kim,Ada,Ada');
  assert.equal(a.d.querySelector('.ue-sheet'), null, 'the code goes away when someone is here');
  assert.match(a.d.querySelector('[data-ue="live"]').textContent, /Live · 2/);
  assert.equal(b.d.querySelector('[data-ue="apply"]'), null, 'the project the pick goes into is the one of who invited');
  assert.match(b.bar, /Live in the viewport/);
  await stopAt(a, 9);
  a.click('[data-screenpick="side"]');
  slide(a, 'width', 7);
  await both(a, b, () => { const p = b.shows('side'); return p?.effects[0]?.frame === 9 && p.effects[0].values['User.Width'] === 7; }, 'the second viewport on the same moment');
  assert.equal(await b.py('out = unreal.EDITOR.effects[0].values["User.Width"]'), 7, 'it is the second editor\'s own effect');
  // a note of one is on the other's page, with their name
  b.w.ReviewKit.open({ format: 'betterartifacts.feedback/1.3', review: b.w.ReviewKit.config.review, round: 1, reviewer: 'Kim', comments: { overall: 'Too wide at the end' } });
  await both(a, b, () => a.w.ReviewKit.others().some((o) => o.name === 'Kim'), 'the other one\'s notes');
  // the other one presents
  b.click('[data-act="live-now"]'); b.click('[data-live="present"]');
  await both(a, b, () => live(a).presenter === 'Kim', 'Kim presents');
  await stopAt(b, 4);
  await both(a, b, () => frameNow(a) === 4 && a.shows('side')?.effects[0]?.frame === 4, 'the first viewport follows');
  for (const [act, f] of [['step+', 5], ['step+', 6], ['step-', 5]]) { b.click(`[data-act="${act}"]`); await both(a, b, () => frameNow(b) === f && frameNow(a) === f, 'one step at a time, to frame ' + f); }
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  // leaving ends it, and nothing listens any more
  await a.py('review_window.close_review()');
  await both(a, b, () => !live(b).on && b.said.some((m) => m.is === 'say' && /ended the live review/.test(m.text)), 'the second one hears that it ended');
  assert.equal(await a.py('from review_kit_core.together import LIVE; out = LIVE.on'), false);
  await a.end(); await b.end();
});

test('an animation together: the same pose on a character in both levels', { skip, timeout: 60000 }, async () => {
  const [a, b] = [new Editor('pose-a'), new Editor('pose-b')], it = 'S["selected_assets"] = [unreal.AnimSequence("/Game/Chars/A_Reload", unreal.SkeletalMesh("/Game/Chars/SK_Soldier"), 45, 1.5)]\nreview_window.open_window()';
  for (const e of [a, b]) await e.py(it);
  await a.until(() => /A_Reload/.test(a.d.getElementById('sel-name')?.textContent), 'the animation on the first page');
  a.click('#sel');
  await a.until(() => /Live in the viewport/.test(a.bar), 'its review');
  await join_(b, await invite(a, 'Ada'), 'Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  assert.match(b.bar, /Live in the viewport/, 'it plays in the second level too');
  await stopAt(a, 20);
  const pose = (e) => e.shows('front')?.things[0]?.seconds;
  await both(a, b, () => Math.abs(pose(a) - 20 / 30) < 0.001 && Math.abs(pose(b) - 20 / 30) < 0.001, 'one pose on both');
  assert.deepEqual(b.shows('front').things[0].at, a.shows('front').things[0].at, 'in the same place');
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

test('two materials compared together: a colleague without them gets pictures of the version that is on screen', { skip, timeout: 60000 }, async () => {
  const a = new Editor('pair-a'), b = new Editor('pair-b');
  await a.py(`BASE = unreal.Material("/Game/M/M_Master", {"Roughness": 0.4})
S["selected_assets"] = [unreal.MaterialInstanceConstant("/Game/M/MI_New", BASE, {"Roughness": 0.8}), unreal.MaterialInstanceConstant("/Game/M/MI_Old", BASE, {"Roughness": 0.2})]
review_window.open_window()`);
  await b.py('review_window.open_window()');
  await a.until(() => /MI_New and MI_Old/.test(a.d.getElementById('sel-name')?.textContent), 'both on the first page');
  assert.equal(a.d.getElementById('sel').textContent, 'Compare them');
  a.click('#sel');
  await a.until(() => /Live in the viewport/.test(a.bar), 'the review');
  await join_(b, await invite(a, 'Ada'), 'Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  assert.match(b.bar, /Pictures from Ada's Unreal/);
  await stopAt(a, 5);
  const ball = (e) => e.shows('ball')?.things.find((t) => !t.hidden)?.wears.Roughness;
  await both(a, b, () => ball(a) === 0.8 && ball(b) === 0.8, 'the first one on both');
  a.w.ReviewKit.show('mi-old');
  await both(a, b, () => ball(a) === 0.2 && ball(b) === 0.2, 'the second one on both');
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

test('a sound together: a colleague without it gets the recording, and one in a browser has it in the page', { skip, timeout: 60000 }, async () => {
  const a = new Editor('hear-a'), b = new Editor('hear-b');
  await a.py('S["selected_assets"] = [unreal.SoundWave("/Game/Audio/S_Shot", volume=0.5, seconds=0.4)]; review_window.open_window()');
  await b.py('review_window.open_window()');
  await a.until(() => /S_Shot/.test(a.d.getElementById('sel-name')?.textContent), 'the sound on the first page');
  a.click('#sel');
  await a.until(() => /From the project/.test(a.bar), 'the review');
  await join_(b, await invite(a, 'Ada'), 'Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  assert.match(b.bar, /From Ada's project/);
  const sound = (html) => JSON.parse(/<script[^>]*id="rk-config"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]).data.sounds.today;
  const mine = sound(readFileSync(a.file, 'utf8'));
  await both(a, b, () => sound(readFileSync(b.file, 'utf8')) === mine, 'the same recording in the other window');
  assert.equal(sound(await a.py('out = W.session.page_for("Sam", "Ada")')), mine);
  slide(a, 'snd-gain', -3);
  await both(a, b, () => b.said.some((m) => m.is === 'live' && /"snd-gain":-3/.test(m.s || '')), 'the volume goes to the other page');
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

test('a screen together: a colleague without it sees the size and the values that are on, and can get an animation to play', { skip, timeout: 60000 }, async () => {
  const a = new Editor('ui-a'), b = new Browser();
  await a.py('S["selected_assets"] = [unreal.WidgetBlueprint("/Game/UI/WBP_HUD", [unreal.TextBlock(None, "Title", text=unreal.Text("Wave 3"))], {}, {"Hit": 0.1})]; review_window.open_window()');
  await a.until(() => /WBP_HUD/.test(a.d.getElementById('sel-name')?.textContent), 'the screen on the first page');
  a.click('#sel');
  await a.until(() => a.d.getElementById('rk-config') && a.shows('Full-HD'), 'the screen');
  await invite(a, 'Ada');
  let there = false; b.open(a.link.replace(/\/\/[\d.]+/, '//127.0.0.1')).then(() => { there = true; });
  await a.until(() => there, 'the door'); b.join('Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  a.click('[data-screenpick="handheld"]');
  await both(a, b, () => b.shows('handheld')?.parts.Title.text === 'Wave 3', 'the screen on a handheld');
  const pick = (e, k, v) => { e.click('[data-panel="tweak"]'); type(e, e.d.querySelector(`select[data-k="${k}"], input[data-k="${k}"], textarea[data-k="${k}"]`), v); };
  pick(a, 'title-text', 'Vague 3');
  await both(a, b, () => b.shows('handheld')?.parts.Title.text === 'Vague 3', 'the text that is being tried');
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  b.close(); await a.end();
});

test('a colleague with another version of the effect gets pictures from the first Unreal, until both are the same', { skip, timeout: 60000 }, async () => {
  const [a, b] = await together('other', 'unreal.TRAIL.users["User.Width"] = 5.0');
  assert.match(b.bar, /Pictures from Ada's Unreal/);
  await stopAt(a, 6);
  const p = await both(a, b, () => { const x = b.shows('shooter'); return x?.effects[0]?.frame === 6 && x; }, 'the picture from the other editor');
  assert.equal(p.effects[0].values['User.Width'], 3);
  assert.deepEqual(await b.py('out = [len(unreal.EDITOR.effects), len(unreal.EDITOR.actors)]'), [0, 0], 'nothing was put in the second level');
  // on your own: another frame than the one that is presented, and the first viewport goes back to where it was
  b.click('[data-act="live-now"]'); const f = b.d.querySelector('[data-livefollow]'); f.checked = false; f.dispatchEvent(new b.w.Event('change', { bubbles: true }));
  await stopAt(b, 2);
  await both(a, b, () => b.shows('shooter')?.effects[0]?.frame === 2, 'a frame only the second one looks at');
  await both(a, b, async () => frameNow(a) === 6 && (await a.py(SEEN)) === 6, 'the first viewport is back on its frame');
  // they get the latest: from now on it plays in their own viewport
  await b.py('unreal.TRAIL.users["User.Width"] = 3.0; unreal.save(unreal.TRAIL)');
  await both(a, b, () => /Live in the viewport/.test(b.bar) && live(b)?.on, 'the second editor shows the effect itself');
  // and when the first one saves a change, pictures again
  await a.py('unreal.TRAIL.users["User.Smoke"] = False; unreal.save(unreal.TRAIL)');
  await both(a, b, () => /Pictures from Ada's Unreal/.test(b.bar) && live(b)?.on, 'the effects differ again');
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

test('a shot from the game reaches the colleague, and so does the next one; their feedback comes back', { skip, timeout: 60000 }, async () => {
  const a = new Editor('game-a'), b = new Editor('game-b');
  await a.py(EFFECT + 'review_window.catch_shot()');
  await shot(a, 'client');
  await b.py('review_window.open_window()');
  await join_(b, await invite(a, 'Ada'), 'Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  await stopAt(a, 3);
  const cam = a.w.RK_WINDOW.cameras[0].id;
  await both(a, b, () => frameNow(b) === 3 && a.shows(cam) && JSON.stringify(b.shows(cam)) === JSON.stringify(a.shows(cam)), 'the same picture on the other computer');
  assert.equal(b.d.querySelector('[data-ue="catch"]'), null);
  assert.equal(b.d.querySelector('.ue-tag').textContent.includes('on its way'), false);
  // the next shot, with other values, comes by itself
  slide(a, 'width', 8);
  await both(a, b, () => a.d.querySelector('.ue-bar').classList.contains('ue-need'), 'a version without a shot');
  await a.py('unreal.WORLDS[:] = []; S["play"] = None');
  a.click('[data-ue="catch"]');
  await shot(a, 'client');
  await both(a, b, () => live(a)?.on && live(b)?.on && b.w.ReviewKit.versions().length === 2 && b.shows(cam)?.effects[0]?.values['User.Width'] === 8, 'the second shot on the other computer');
  // Send on the second computer
  b.click('[data-panel="feedback"]');
  type(b, b.d.querySelector('.rk-pbody textarea'), 'The end comes too soon');
  b.click('[data-act="send"]');
  await both(a, b, () => a.files().some((n) => /-r1-kim\.feedback\.json$/.test(n)), 'Kim\'s feedback in Ada\'s project');
  assert.match(readFileSync(join(a.project, 'ReviewKit', a.files().find((n) => /kim/.test(n))), 'utf8'), /The end comes too soon/);
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

test('a MetaSound together: someone in a browser hears the values that are being tried', { skip, timeout: 60000 }, async () => {
  const a = new Editor('hum-a'), b = new Browser();
  await a.py('S["selected_assets"] = [unreal.MetaSoundSource("/Game/Audio/MS_Hum", {"Level": 0.8}, seconds=0.2)]; review_window.open_window()');
  await a.until(() => /MS_Hum/.test(a.d.getElementById('sel-name')?.textContent), 'the sound on the first page');
  a.click('#sel');
  await a.until(() => a.d.getElementById('rk-config') && /From the project/.test(a.bar) && a.w.ReviewKit.versions()[0].summary.includes('stereo'), 'its recording');
  await invite(a, 'Ada');
  let there = false; b.open(a.link.replace(/\/\/[\d.]+/, '//127.0.0.1')).then(() => { there = true; });
  await a.until(() => there, 'the door'); b.join('Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  assert.match(b.bar, /From Ada's project/);
  const came = []; b.w.ReviewKit.sound = (name, src) => { if (src) came.push(src); };
  slide(a, 'level', 0.3);
  await both(a, b, () => came.length, 'the recording in the browser');
  assert.match(came[0], /^data:audio\/wav;base64,UklGR/);
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  b.close(); await a.end();
});

test('someone without Unreal opens the link: the same frame, every frame, and their feedback in the project', { skip, timeout: 60000 }, async () => {
  const a = new Editor('web-a'), b = new Browser();
  await openEffect(a);
  await invite(a, 'Ada');
  assert.match(a.link, /^http:\/\/[\d.]+:\d+\/#RKU-/);
  let there = false; b.open(a.link.replace(/\/\/[\d.]+/, '//127.0.0.1')).then(() => { there = true; });
  await a.until(() => there, 'the door');
  assert.doesNotMatch(b.door.document.documentElement.outerHTML, /NS_Trail/, 'the door says nothing of the review');
  b.join('Ada');
  await both(a, b, () => /already in this review/.test(b.door.document.getElementById('say').textContent), 'a name that is taken');
  b.join('Kim');
  await both(a, b, () => live(a)?.on && live(b)?.on, 'both are in one review');
  assert.match(b.bar, /Pictures from Ada's Unreal/);
  for (const x of ['home', 'apply', 'settings', 'share']) assert.equal(b.d.querySelector(`[data-ue="${x}"]`), null);
  await stopAt(a, 6); slide(a, 'width', 7);
  await both(a, b, () => { const x = b.shows('shooter'); return x?.effects[0]?.frame === 6 && x.effects[0].values['User.Width'] === 7; }, 'the picture of the presenter\'s frame, with their values');
  // every frame, to see it move here
  b.click('[data-act="live-now"]'); const f = b.d.querySelector('[data-livefollow]'); f.checked = false; f.dispatchEvent(new b.w.Event('change', { bubbles: true }));
  b.click('[data-ue="film"]');
  await both(a, b, () => /Every frame is here/.test(b.d.querySelector('.rk-toast')?.textContent), 'every frame', 30000);
  assert.ok(a.said.some((m) => /getting every frame/.test(m.text || '')), 'the first one knows why the viewport moves');
  await stopAt(b, 40);
  await both(a, b, () => b.shows('shooter')?.effects[0].frame === 40, 'a frame that was already here');
  await both(a, b, async () => (await a.py(SEEN)) === 6, 'the first viewport is back where it was');
  // Send
  b.click('[data-panel="feedback"]'); type(b, b.d.querySelector('.rk-pbody textarea'), 'Lovely, a bit long');
  b.click('[data-act="send"]');
  await both(a, b, () => a.files().some((n) => /-r1-kim\.feedback\.json$/.test(n)), 'the feedback in the project');
  // the first page is made anew (another set up): the browser gets the new one by itself
  a.click('[data-ue="settings"]'); await both(a, b, () => a.d.querySelector('.ue-sheet form')?.elements.frames, 'the form');
  const form = a.d.querySelector('.ue-sheet form'); form.elements.frames.value = 20; submit(a, form);
  await both(a, b, () => b.w.RK_WINDOW?.frames === 20 && live(a)?.on && live(b)?.on, 'the new set up in the browser');
  await a.py('review_window.close_review()');
  await both(a, b, () => !b.door.document.getElementById('over').hidden && /Ada ended the live review/.test(b.door.document.getElementById('over').textContent), 'the end of it, in words');
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); b.close();
});

test('a code that is wrong, a name that is taken, and strangers at the door', { skip, timeout: 60000 }, () => {
  const out = execFileSync(py, [join(root, 'test/py/live.py'), join(root, 'engines/window')], { encoding: 'utf8', timeout: 50000 });
  assert.match(out, /all good/);
});

test('both change the values: one version, live in both viewports, that each keeps', { skip, timeout: 60000 }, async () => {
  const [a, b] = await together('joint');
  await stopAt(a, 6);
  b.w.document.querySelector('.rk-livebox [data-live="joint"]') || b.click('[data-ue="live"]');
  b.click('.rk-livebox [data-live="joint"]');
  const label = (e) => e.w.ReviewKit.versions().find((v) => v.shown)?.label, width = (e) => e.py('c = W.session.stage.source.parts[0]; out = c.values["User.Width"]');
  await both(a, b, () => label(a) === 'Together' && label(b) === 'Together', 'the version on both pages');
  slide(b, 'width', 8);
  await both(a, b, async () => await width(a) === 8 && await width(b) === 8, 'Kim\'s value in both viewports');
  slide(a, 'width', 5);
  await both(a, b, async () => await width(a) === 5 && await width(b) === 5, 'Ada\'s value in both viewports');
  // the pick goes into Ada's project like any version
  await a.py('S["answers"].append(unreal.AppReturnType.YES)');
  a.click('[data-ue="apply"]');
  await both(a, b, () => a.said.some((m) => /Left for you: set Width = 5|is in the project/.test(m.text)), 'Apply');
  for (const e of [a, b]) { assert.deepEqual(e.pageErrors, []); await e.end(); }
});
