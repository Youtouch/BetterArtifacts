// The review window for Unreal with an animation, a model and a material: the real pages and the real Python, with a
// stand-in for the `unreal` module under them (test/py/window/unreal.py). What it can't show is Unreal itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, Editor, slide, stopAt } from './py/window/editor.mjs';

const open = async (e, name, python) => {
  await e.py(python + '\nreview_window.open_window()');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'what is selected on the first page');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review page');
};
const thing = (e, cam) => e.shows(cam)?.things.find((t) => !t.hidden);
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('an animation: every frame it was made with, on its own character', { skip, timeout: 60000 }, async () => {
  const e = new Editor('animation');
  await open(e, 'A_Reload', 'M = unreal.SkeletalMesh("/Game/Chars/SK_Soldier", middle=(0, 0, 90), reach=(40, 40, 90))\nS["selected_assets"] = [unreal.AnimSequence("/Game/Chars/A_Reload", M, 45, 1.5)]');
  assert.deepEqual(e.pageErrors, []);
  assert.deepEqual(await e.py('s = W.session.setup; out = [s["frames"], s["fps"], [c["name"] for c in s["cameras"] if c["on"]]]'), [46, 30, ['Front', 'Side', 'Angle', 'Above']]);
  assert.match(e.d.body.textContent, /Does this animation read well/);
  await stopAt(e, 12);
  const p = await e.until(() => { const t = thing(e, 'front'); return Math.abs((t?.seconds ?? 9) - 12.5 / 30) < 0.02 && t; }, 'the pose of frame 12');
  assert.equal(p.anim, '/Game/Chars/A_Reload'); near(p.seconds, 12 / 30, 0.001);
  e.click('[data-act="step+"]');
  await e.until(() => Math.abs((thing(e, 'front')?.seconds ?? 9) - 13 / 30) < 0.001, 'one frame on');
  await stopAt(e, 45);
  await e.until(() => Math.abs((thing(e, 'front')?.seconds ?? 9) - 1.5) < 0.001, 'the very last frame');
  // it stands in front of the person, whole, and faces the front camera
  const [mid, eye] = await e.py('t = W.session.stage.source; out = [t.middle, W.session.setup["cameras"][0]["view"]["at"]]');
  assert.ok(mid[0] > 250, 'in front of the person'); near(mid[2], 150, 1); assert.ok(eye[0] < mid[0], 'seen from the person\'s side');
  await e.py('review_window.close_review()');
  assert.deepEqual(await e.py('out = [a.label for a in unreal.EDITOR.actors]'), []);
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), []);
  await e.end();
});

test('a model from the level: it stands in for the one there, turns about its middle, and its level of detail can be chosen', { skip, timeout: 60000 }, async () => {
  const e = new Editor('model');
  await open(e, 'SM_Crate', `
M = unreal.StaticMesh("/Game/Props/SM_Crate", lods=3, verts=1204, middle=(40, 0, 50))
unreal.CameraActor(unreal.EDITOR, "Overview")
A = unreal.StaticMeshActor(unreal.EDITOR, "Crate 7"); A.at = unreal.Vector(500, 100, 0); A.scale = unreal.Vector(2, 2, 2)
A.parts.append(unreal.StaticMeshComponent(A, M)); A.parts[0].materials[0] = unreal.Material("/Game/M/M_Rust", {})
S["selected_actors"] = [A]`);
  assert.equal(await e.py('out = A.hidden'), true, 'the one in the level is out of sight');
  assert.match(e.d.body.textContent, /1,204 vertices, 3 levels of detail, 1 material/);
  assert.deepEqual(await e.py('out = [[c["name"], c["on"]] for c in W.session.setup["cameras"]]'), [['Front', true], ['Side', true], ['Above', true], ['Close', true], ['Overview', false]]);
  await stopAt(e, 9);
  const t = await e.until(() => { const x = thing(e, 'front'); return x?.yaw === 90 && x; }, 'a quarter turn');
  assert.equal(t.wears, 'M_Rust', 'with the material it wears in the level');
  near(t.at[0], 540); near(t.at[1], 60); // the middle stays at 540, 100
  slide(e, 'lod', 3);
  await e.until(() => thing(e, 'front')?.lod === 3, 'the coarsest one');
  // nothing to put into the project: a level of detail is only for looking
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /nothing to change/.test(m.text)), 'that there is nothing to apply');
  // the same one from another place: the cameras go with it
  e.click('[data-ue="home"]');
  await e.until(() => e.d.getElementById('sel'), 'the first page');
  assert.equal(await e.py('out = A.hidden'), false, 'the one in the level is back');
  await e.py('A.at = unreal.Vector(5000, 100, 0)');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review again');
  assert.ok(await e.py('out = W.session.setup["cameras"][0]["view"]["at"][0]') > 4000, 'the camera went along');
  await e.end();
});

test('a material: tried on a copy, applied to the instance, and a word where Unreal has to be told by hand', { skip, timeout: 60000 }, async () => {
  const e = new Editor('material');
  await open(e, 'MI_Metal', `
BASE = unreal.Material("/Game/M/M_Master", {"Roughness": 0.4, "Tint": unreal.LinearColor(1, 1, 1, 0.25), "Glow": unreal.LinearColor(4, 2, 0, 1), "Wear (edge)": 0.2})
MI = unreal.MaterialInstanceConstant("/Game/M/MI_Metal", BASE, {"Tint": unreal.LinearColor(1, 0, 0, 0.25)})
S["selected_assets"] = [MI]`);
  assert.deepEqual(await e.py('out = [[v["name"], v["kind"]] for v in W.session.setup["values"]]'), [['Material.Tint', 'color'], ['Material.Roughness', 'float'], ['Material.Glow', 'vec3']], 'its own first, and a name the page can\'t use is left out');
  await stopAt(e, 0);
  slide(e, 'roughness', 0.9);
  const t = await e.until(() => { const x = thing(e, 'ball'); return x?.wears?.Roughness === 0.9 && x; }, 'the ball with the new value');
  assert.deepEqual(t.wears.Tint, [1, 0, 0, 0.25], 'the fourth number of a color stays');
  assert.deepEqual(await e.py('out = [MI.users.get("Roughness"), sorted(S["dirty"])]'), [null, []], 'the material itself is as it was');
  await e.py('S["answers"] += [unreal.AppReturnType.YES] * 3');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text)), 'the value in the instance');
  assert.deepEqual(await e.py('out = [MI.users["Roughness"], BASE.users["Roughness"], S["updated"], S["checked_out"], "MI_Metal" in S["modified"]]'), [0.9, 0.4, 'MI_Metal', ['/Game/M/MI_Metal'], true]);
  // a material itself has no such call
  e.click('[data-ue="home"]');
  await e.until(() => e.d.getElementById('sel'), 'the first page');
  await e.py('S["selected_assets"] = [BASE]');
  await e.until(() => /M_Master/.test(e.d.getElementById('sel-name')?.textContent), 'the master');
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'its review');
  await stopAt(e, 0); slide(e, 'roughness', 0.7);
  await e.until(() => thing(e, 'ball')?.wears?.Roughness === 0.7, 'the new value on the ball');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /Left for you: set Roughness = 0.7 in the parameters of M_Master\. Apply can write into a material instance/.test(m.text)), 'what is left to do');
  await e.end();
});

test('a Blueprint without an effect is a model, a UI material says why not, and a page of a model goes to others', { skip, timeout: 60000 }, async () => {
  const e = new Editor('others');
  await open(e, 'BP_Lamp', 'BP = unreal.Blueprint("/Game/BP/BP_Lamp"); BP.mesh = unreal.StaticMesh("/Game/Props/SM_Lamp")\nS["selected_assets"] = [BP]');
  assert.equal(await e.py('out = W.session.setup["source"]'), 'model');
  await e.py('W.session.setup["frames"] = 3');
  e.click('[data-ue="share"]');
  const file = await e.until(() => e.files().find((f) => f.endsWith('.html')), 'the page for others', 20000);
  assert.match(readFileSync(join(e.project, 'ReviewKit', file), 'utf8'), /Does this model look right/);
  e.click('[data-ue="home"]');
  await e.until(() => e.d.getElementById('sel'), 'the first page');
  await e.py('S["selected_assets"] = [unreal.Material("/Game/UI/M_Bar", {}, unreal.MaterialDomain.MD_UI)]');
  await e.until(() => /M_Bar/.test(e.d.getElementById('sel-name')?.textContent), 'the material');
  e.click('#sel');
  await e.until(() => /not made for surfaces/.test(e.d.getElementById('say')?.textContent), 'why it can\'t be shown');
  assert.deepEqual(await e.py('out = [a.label for a in unreal.EDITOR.actors]'), []);
  await e.end();
});
