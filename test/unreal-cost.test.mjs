// How many particles an effect has on each frame (engines/window/review_kit_core/cost.py): the page says it for the frame it is on, where the most
// are and in which part, and the studio's limit counts when somebody checks it or hands it over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, Editor, openEffect, slide, stopAt } from './py/window/editor.mjs';

const badge = (e) => { const b = e.d.querySelector('.ue-cost'); return b.hidden ? '' : b.textContent; };
const table = (e) => [...e.d.querySelectorAll('.ue-costs tbody tr')].map((r) => [...r.children].map((c) => c.textContent));

test('an effect under review: its particles by frame and part, the frame with the most, other values beside it, and the limit of the studio', { skip, timeout: 90000 }, async () => {
  const e = new Editor('cost'); mkdirSync(join(e.project, 'ReviewKit'), { recursive: true });
  const limit = (n) => writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ folders: { '/Game/FX': { limits: { particles: n } } } }));
  limit(60); await openEffect(e);
  await stopAt(e, 20); await e.until(() => badge(e) === '32 particles', 'the particles of frame 20');
  e.click('[data-ue="cost"]');
  // it may have played on past that one before it stopped: the more frames it was on, the more it has counted
  const [, most, on] = e.d.querySelector('.ue-sheet').textContent.match(/At most (\d+) particles, on frame (\d+)\. The limit is 60\./); assert.ok(+on >= 20 && +on <= 40 && +most === +on + 12, most + ' on ' + on);
  const counted = +e.d.querySelector('.ue-sheet .ue-hint').textContent.match(/^Counted on (\d+) of 60 frames so far\.$/)[1]; assert.ok(on < 40 ? counted === +on + 1 : counted > 40, counted + ' of them');
  assert.deepEqual(table(e), [['Sparks', '20', on, 'Frame ' + on], ['Smoke', '12', '12', 'Frame 10'], ['All of it', '32', most, 'Frame ' + on]]);
  // the rest of it, without waiting until it has played
  e.click('.ue-all'); await e.until(() => /Counted on every frame/.test(e.d.querySelector('.ue-sheet .ue-hint')?.textContent), 'that every frame is counted');
  assert.match(e.d.querySelector('.ue-sheet').textContent, /At most 52 particles, on frame 40/); assert.equal(e.d.querySelector('.ue-all').hidden, true);
  assert.deepEqual(table(e)[2], ['All of it', '32', '52', 'Frame 40']); assert.equal(badge(e), '32 particles');
  // a press on it goes there
  e.d.querySelector('.ue-costs .ue-sum button').click(); await e.until(() => badge(e) === '52 particles', 'the frame with the most'); assert.equal(e.d.querySelector('.ue-cost').dataset.bad, '');
  await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 40, 'the viewport there');
  // other values: counted anew, above the limit
  const key = e.w.ReviewKit.versions()[0].tokens; slide(e, Object.keys(key).find((k) => /width/i.test(k)), 9);
  await e.until(() => badge(e) === '132 particles', 'three times the sparks'); assert.equal(e.d.querySelector('.ue-cost').dataset.bad, '1');
  e.click('[data-ue="cost"]'); assert.match(e.d.querySelector('.ue-over').textContent, /^More particles than your studio allows: 132 on frame 40, and the limit is 60\.$/); e.click('.ue-cancel');
  // what the project has is within the limit, and the check says so; then it isn't
  const check = async () => { e.click('[data-ue="check"]'); const s = await e.until(() => e.d.querySelector('.ue-sheet .ue-checked'), 'what the check says'); const t = s.textContent; e.click('.ue-cancel'); return t; };
  assert.doesNotMatch(await check(), /particles/); await e.until(() => badge(e) === '132 particles', 'the values that are being tried, after it');
  limit(50); assert.match(await check(), /NS_Trail has 52 particles on one frame\. The limit is 50\./);
  await e.until(async () => (await e.py('out = [W.session.stage.source.frame, W.session.stage.source.parts[0].values["User.Width"]]')).join() === '40,9', 'the viewport, back where it was');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('where it is drawn over itself: the viewport and the pictures show it that way, what goes out does not, and the person has their view back', { skip, timeout: 240000 }, async () => {
  const e = new Editor('ways'); await e.py('import unreal; unreal.STATE["view mode"] = unreal.ViewModeIndex.VMI_UNLIT'); await openEffect(e); await stopAt(e, 20);
  const mode = () => e.py('out = unreal.STATE["view mode"]'), button = () => e.d.querySelector('[data-ue="ways"]');
  const pick = (name) => { e.click('[data-ue="ways"]'); [...e.d.querySelectorAll('.ue-ways button')].find((b) => b.firstChild.textContent === name).click(); };
  const last = () => e.py('import glob, json, os\nall_ = sorted(glob.glob(os.path.join(W.session.dir, "shots", "*.png")))\nraw = open(all_[-1], "rb").read() if all_ else b"{}"\nout = json.loads(raw[raw.index(b"{"):])');
  assert.deepEqual([...button().parentNode.querySelectorAll('b')].map((b) => b.textContent), ['As in the game', 'Overdraw', 'Shader complexity', 'Wireframe', 'Unlit', 'As on Low', 'As on Medium', 'As on High']);
  await e.until(async () => (await last()).effects?.[0].frame === 20, 'a picture as it always is'); assert.equal((await last()).mode, 2);
  pick('Overdraw'); await e.until(() => button().textContent === 'Overdraw', 'that it is on'); assert.equal(await mode(), 9); assert.equal(e.d.querySelector('.ue-ways').hidden, true);
  await e.until(async () => (await last()).mode === 9, 'a new picture of the same frame'); assert.equal((await last()).effects[0].frame, 20);
  // it stays on when the page comes again, and while it steps
  const loads = e.loads; await e.py('W.session.save(); W.session.reload = True'); await e.until(() => e.loads > loads && button()?.textContent === 'Overdraw', 'the page again');
  await stopAt(e, 21); await e.until(async () => (await last()).effects?.[0].frame === 21 && (await last()).mode === 9, 'the next frame');
  // what others get is as the game shows it
  e.click('[data-ue="look"]'); await e.until(async () => await mode() === 2, 'the usual view for a kept look'); await e.until(() => button().textContent === 'As in the game', 'that it says so');
  await e.until(async () => (await e.py('out = len([x for x in W.session.setup["shots"] if x.get("kept")])')) === 1, 'the kept look', 90000);
  // somebody who works in another pane meanwhile hears that the first one is theirs to turn back
  pick('Wireframe'); await e.until(async () => await mode() === 0, 'its triangles'); await e.py('unreal.STATE["pane"] = "2"'); pick('Overdraw');
  await e.until(() => e.said.some((m) => m.is === 'say' && /^Another of your viewports still shows it that way/.test(m.text)), 'what is left to do'); assert.deepEqual(await e.py('out = [unreal.STATE["view modes"][k] for k in "12"]'), [0, 9]);
  pick('As in the game'); await e.until(async () => await mode() === 3, 'the second pane as it was'); await e.py('unreal.STATE["pane"] = "1"; unreal.STATE["view modes"]["1"] = unreal.STATE["view mode"] = 2');
  pick('Shader complexity'); await e.until(async () => await mode() === 8, 'another way');
  // where no viewport gives a picture, a camera of the window's own takes it the same way
  await e.py('unreal.STATE["no_viewport"] = True\nimport review_kit_core.session as X\nX.WAIT = 0.3'); await stopAt(e, 30);
  await e.until(async () => JSON.stringify((await last()).flags) === '{"ShaderComplexity":true}', 'a picture without the viewport, that way'); assert.equal((await last()).effects[0].frame, 30);
  pick('As in the game'); await e.until(async () => (await last()).camera === 'capture' && !(await last()).flags, 'and one as the game shows it');
  assert.equal(await e.py('out = unreal.STATE.get("late captures", 0)'), 0);
  pick('Shader complexity'); await e.until(async () => await mode() === 8, 'once more');
  e.click('[data-ue="home"]'); await e.until(async () => await mode() === 2, 'the view that the person had before');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('as players have it with a lower effects quality: fewer particles, counted beside the others, and the editor has its own quality back', { skip, timeout: 90000 }, async () => {
  const e = new Editor('quality'); await openEffect(e); await stopAt(e, 20); await e.until(() => badge(e) === '32 particles', 'the particles of frame 20');
  const quality = () => e.py('out = unreal.STATE["console"]["sg.EffectsQuality"]'), button = () => e.d.querySelector('[data-ue="ways"]');
  const pick = (name) => { e.click('[data-ue="ways"]'); [...e.d.querySelectorAll('.ue-ways button')].find((b) => b.firstChild.textContent === name).click(); };
  assert.deepEqual([...e.d.querySelectorAll('.ue-ways b')].map((b) => b.textContent).slice(5), ['As on Low', 'As on Medium', 'As on High'], 'the editor itself is on Epic');
  pick('As on Low'); await e.until(() => badge(e) === '20 particles', 'without the smoke'); assert.equal(await quality(), 0); assert.equal(button().textContent, 'As on Low');
  await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 20, 'the same frame');
  e.click('[data-ue="cost"]'); assert.match(e.d.querySelector('.ue-others').textContent, /^As you have it ?At most \d+ particles, on frame \d+/); e.click('.ue-cancel');
  pick('As on High'); await e.until(() => badge(e) === '32 particles', 'with the smoke, at once'); assert.equal(await quality(), 2);
  e.click('[data-ue="cost"]'); assert.deepEqual([...e.d.querySelectorAll('.ue-others b')].map((b) => b.textContent), ['As you have it', 'As on Low']); e.click('.ue-cancel');
  pick('As on Medium'); await e.until(() => badge(e) === '20 particles', 'without it again');
  // what goes out is as the editor has it
  e.click('[data-ue="hand"]'); await e.until(() => e.d.querySelector('.ue-sheet form [name="to"]'), 'the form'); e.click('.ue-cancel');
  assert.equal(await e.py('got = W.session.count_up(True); out = [list(got.values())[0]["particles"], unreal.STATE["console"]["sg.EffectsQuality"]]').then(String), '52,3');
  pick('As on Low'); await e.until(async () => await quality() === 0, 'Low once more'); e.click('[data-ue="home"]'); await e.until(async () => await quality() === 3, 'the quality that the editor had');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('an engine that can\'t count says nothing, and nothing of it is on the page', { skip, timeout: 60000 }, async () => {
  const e = new Editor('uncounted'); await e.py('import unreal; unreal.STATE["no_cache"] = True'); await openEffect(e);
  await stopAt(e, 5); assert.equal(badge(e), ''); assert.deepEqual(e.pageErrors, []); await e.end();
});

test('what a material, a texture and a character cost, and the limits of the studio for them', { skip, timeout: 60000 }, async () => {
  const e = new Editor('weights'); mkdirSync(join(e.project, 'ReviewKit'), { recursive: true });
  writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ folders: { '/Game': { limits: { instructions: 40, samplers: 4, memory: 2, vertices: 100 } } } }));
  const [found, weights] = await e.py(`import unreal, review_window
from review_kit_core import studio
from review_kit_core.engine import ENGINE
base = unreal.Material("/Game/M/M_Master", {"Roughness": 0.4, "Glow": 1.0})
all_ = ["/Game/M/MI_Metal", "/Game/M/T_Metal", "/Game/M/SK_Soldier"]
made = [unreal.MaterialInstanceConstant(all_[0], base, {"Tint": unreal.LinearColor(1, 0, 0, 1)}), unreal.Texture2D(all_[1], 1024, 1024), unreal.SkeletalMesh(all_[2], verts=900)]
out = [studio.look_over(all_)["bad"], [ENGINE.measured(p) for p in all_]]`);
  assert.ok(weights[0].instructions > 40 && weights[0].samplers === 2, JSON.stringify(weights)); assert.ok(weights[1].memory > 0.001); assert.ok(weights[2].vertices > 100);
  assert.deepEqual(found.map((x) => x.replace(/^\S+ has [\d.,]+/, 'It has N')), ['It has N shader instructions. The limit is 40.', 'It has N MB in memory. The limit is 2.', 'It has N vertices. The limit is 100.']);
  await e.end();
});
