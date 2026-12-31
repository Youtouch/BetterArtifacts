// What the review window needs of an engine (engines/window/review_kit_core/engine.py), and who keeps to it: the example engine, the
// stand-in for Unreal, and engines that each do one thing wrong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Editor, EFFECT, py, root, skip, slide, stopAt } from './py/window/editor.mjs';

const python = (file) => execFileSync(py, ['-B', join(root, file)], { encoding: 'utf8', timeout: 60000 });
const core = join(root, 'engines/window/review_kit_core');

test('the shared part of the review window imports no engine', () => {
  const files = readdirSync(core).filter((f) => f.endsWith('.py'));
  assert.ok(files.length > 15);
  for (const f of files) {
    const text = readFileSync(join(core, f), 'utf8');
    assert.doesNotMatch(text, /^\s*(import|from)\s+(unreal|review_window|review_kit_bridge)\b/m, f);
    assert.doesNotMatch(text, /\bunreal\.\w/, `${f} calls Unreal`);
  }
});

test('the example engine keeps to the whole contract', { skip: !py }, () => {
  const lines = python('engines/window/example/try.py').trim().split('\n');
  assert.deepEqual(lines.filter((l) => l.startsWith('NO')), []);
  assert.ok(lines.filter((l) => l.startsWith('ok')).length > 55, lines.join('\n'));
});

test('an add-on in another language answers over a line, and keeps to it too', { skip: !py }, () => {
  const room = mkdtempSync(join(tmpdir(), 'rk-line-'));
  try {
    const lines = execFileSync(py, ['-B', '-m', 'review_kit_core.wire', room, py, '-B', join(root, 'test/py/contract/far.py')], { cwd: join(root, 'engines/window'), encoding: 'utf8', timeout: 60000 }).trim().split('\n');
    assert.deepEqual(lines.filter((l) => l.startsWith('NO')), []);
    assert.ok(lines.filter((l) => l.startsWith('ok')).length > 55, lines.join('\n'));
  } finally { rmSync(room, { recursive: true, force: true }); }
});

test('an engine that does one thing wrong is told which', { skip: !py }, () => {
  const said = JSON.parse(python('test/py/contract/broken.py'));
  for (const [wrong, words] of Object.entries({
    Forgets: /back to a frame from a later one/, Stays: /leaves nothing behind/, Sticks: /the project's own value is still known/, Deaf: /one of its own values changes the picture/,
    Boasts: /left and the project say two things/, Saves: /not saved behind the person's back/, Litters: /undo still takes back/, Shy: /no picture in/, Odd: /a view has nothing but/, Short: /a picture is missing/,
  })) assert.ok(said[wrong].some((l) => words.test(l)), `${wrong}: ${said[wrong].join('; ')}`);
});

test("Unreal's side keeps to the contract, on the stand-in: every kind of review it has", { skip, timeout: 90000 }, async () => {
  const e = new Editor('contract');
  const lines = await e.py(`${EFFECT}
import time
import os
from review_kit_core import conform, engine
S["uses"] = {"/Game/FX/NS_Trail": ["/Game/Weapons/DA_Trail"]}
BODY = unreal.SkeletalMesh("/Game/Chars/SK_Soldier", middle=(0, 0, 90), reach=(40, 40, 90))
unreal.AnimSequence("/Game/Chars/A_Reload", BODY, 45, 1.5)
unreal.StaticMesh("/Game/Props/SM_Crate", lods=3, verts=1204, middle=(40, 0, 50))
unreal.MaterialInstanceConstant("/Game/M/MI_Metal", unreal.Material("/Game/M/M_Master", {"Roughness": 0.4}), {"Roughness": 0.4})
unreal.SoundWave("/Game/Audio/S_Shot", volume=0.5, seconds=0.2, tone=0.9)
unreal.Texture2D("/Game/T/T_Crate")
class Rifle(unreal.DataAsset):
    """
    - \`\`damage\`\` (float):  [Read-Write] Taken for each hit
    """
unreal.new_rifle = Rifle("/Game/Weapons/DA_Rifle"); unreal.new_rifle.props.update(damage=24.0)
unreal.WidgetBlueprint("/Game/UI/WBP_HUD", [unreal.CanvasPanel(None, "Root"), unreal.ProgressBar(None, "Health", percent=0.5)], {"Ammo": 24}, {"Intro": 0.5})

class Bench(conform.Bench):
    samples = {"effect": {"asset": "/Game/FX/NS_Trail", "own": "User.Width", "outside": "/Game/Weapons/DA_Trail.speed", "at": [0.0, 0.0, 100.0]},
               "animation": {"asset": "/Game/Chars/A_Reload"}, "model": {"asset": "/Game/Props/SM_Crate"}, "material": {"asset": "/Game/M/MI_Metal", "own": "Material.Roughness"},
               "screen": {"asset": "/Game/UI/WBP_HUD", "own": "Screen.Ammo"}, "level": {"asset": engine.ENGINE.level()["asset"]}, "data": {"asset": "/Game/Weapons/DA_Rifle", "outside": "/Game/Weapons/DA_Rifle.Damage"}, "sound": {"asset": "/Game/Audio/S_Shot", "own": "Sound.Volume"}, "picture": {"asset": "/Game/T/T_Crate"}}
    files = [os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_content_dir()), x["asset"][6:] + ".uasset") for k, x in samples.items() if k != "level"]
    answers, folder = True, unreal.Paths.project_saved_dir() + "check"
    def scene(self): return [a.label for a in unreal.EDITOR.actors]
    def fire(self, asset): unreal.fire(unreal.WORLDS[1], unreal.TRAIL, life=9)
    def end_game(self): unreal.end_play()
    def felt(self, address): return unreal.ASSETS["/Game/Weapons/DA_Rifle"].props["damage"]

def turn():
    if S["play"] == "asked":
        S["play"] = None
        unreal.WORLDS[:] = [unreal.World("Game%d" % i, k) for i, k in enumerate(("server", "client", "client"))]
    unreal.engine_tick()
    time.sleep(0.0005)
out = conform.run(engine.ENGINE.it, Bench(), turn)`);
  assert.deepEqual(lines.filter((l) => l.startsWith('NO')), []);
  assert.deepEqual(lines.filter((l) => l.startsWith('skipped') && !/one undo/.test(l)), ['skipped a review of a sequence: nothing to try it on']);
  await e.end();
});

/** What a person reads on the page. */
const words = (e) => { const b = e.d.body.cloneNode(true); for (const x of b.querySelectorAll('script,style,template')) x.remove(); return b.textContent + [...b.querySelectorAll('[title],[aria-label]')].map((x) => `${x.title} ${x.getAttribute('aria-label') || ''}`).join(' '); };

test('the whole window on an engine that is not Unreal: step, try values, apply, hand it over, and answer', { skip, timeout: 60000 }, async () => {
  const e = new Editor('paper', 'test/py/contract/run.py');
  await e.py('from review_kit_core import team, session\nteam.EVERY = session.SAME_EVERY = 0.2\npaper.picked = ["res://fx/trail.json"]');
  await e.until(() => /trail/.test(e.d?.getElementById('sel-name')?.textContent), 'what is selected');
  assert.match(e.d.getElementById('check').textContent, /Check this Paper/); assert.doesNotMatch(words(e), /Unreal/);
  e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
  await stopAt(e, 7);
  await e.until(async () => (await e.py('out = W.session.stage.frame')) === 7, 'the same frame in the editor');
  slide(e, 'width', 8);
  await e.until(async () => (await e.py('out = W.session.stage.own.get("Width")')) === 8, 'the width being tried');
  assert.equal(await e.py('out = paper.load("res://fx/trail.json")["values"]["Width"]'), 3, 'only tried');
  // into the project, after a question that doesn't hold up the editor
  e.click('[data-ue="apply"]');
  await e.until(async () => (await e.py('out = paper.load("res://fx/trail.json")["values"]["Width"]')) === 8, 'the pick in the project');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text)), 'that it is in');
  assert.deepEqual(await e.py('out = paper.not_saved("res://fx/trail.json")'), ['trail.json']);
  await e.py('paper.save()');
  // to a colleague, who finds it in the same project
  e.click('[data-ue="menu"]'); e.click('[data-ue="hand"]');
  const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form');
  assert.doesNotMatch(words(e), /Unreal/);
  form.elements.to.value = 'Kim'; form.elements.me.value = 'Ada';
  form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
  await e.until(() => e.said.some((m) => /Handed over to Kim/.test(m.text)), 'that it is handed over', 15000);
  await e.py('from review_kit_core.together import LIVE; LIVE.called("Kim"); W.go(W.home())');
  const row = await e.until(() => [...e.d.querySelectorAll('#todo button')].find((b) => /trail/.test(b.textContent)), 'what waits for Kim', 15000);
  row.click();
  await e.until(() => e.d.querySelector('.ue-team')?.textContent === 'From Ada', "Kim's page");
  const views = await e.py('out = [c["view"] for c in W.session.setup["cameras"]]');
  assert.deepEqual(Object.keys(views[0]).sort(), ['at', 'turn', 'wide'], 'a camera without perspective stays one');
  assert.deepEqual(e.pageErrors, []);
  await e.end();
});
