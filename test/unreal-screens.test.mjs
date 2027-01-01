// The review window for Unreal with an interface screen (a Widget Blueprint): the real pages and the real Python, with a
// stand-in for the `unreal` module under them (test/py/window/unreal.py). What it can't show is Unreal itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { skip, py, root, Editor, slide, stopAt } from './py/window/editor.mjs';

const HUD = `
T = unreal.TextBlock(None, "Title", text=unreal.translated("Wave 3")); N = unreal.TextBlock(None, "Note", text=unreal.Text("Reload"))
B = unreal.ProgressBar(None, "Health", percent=0.75, fill_color_and_opacity=unreal.LinearColor(1, 0, 0, 0.5))
HUD = unreal.WidgetBlueprint("/Game/UI/WBP_HUD", [unreal.CanvasPanel(None, "Root"), T, N, B], {"Ammo": 24, "OnShown": unreal.DelegateBase(), "Boss": unreal.Text("The Warden"), "Shaking": False}, {"Intro": 0.5, "Hit": 0.2})
S["selected_assets"] = [HUD]`;
const open = async (e, name, python) => {
  await e.py(python + '\nreview_window.open_window()');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'what is selected on the first page');
  assert.match(e.d.getElementById('sel-text').textContent, /several sizes of screen/);
  e.click('#sel');
  await e.until(() => /Drawn by Unreal/.test(e.bar), 'the review page');
};
const set = (e, k, v) => { // a choice or a text under Tweak
  e.click('[data-panel="tweak"]');
  const x = e.d.querySelector(`select[data-k="${k}"], input[data-k="${k}"], textarea[data-k="${k}"]`); assert.ok(x, `${k} is under Tweak`);
  x.value = v; for (const t of ['input', 'change']) x.dispatchEvent(new e.w.Event(t, { bubbles: true }));
};
const camera = (e, id) => e.click(`[data-screen-to="${id}"], [data-to="${id}"]`);

test('a screen: drawn at each size, with its own texts, bars and variables, and an animation frame by frame', { skip, timeout: 60000 }, async () => {
  const e = new Editor('screen');
  await open(e, 'WBP_HUD', HUD);
  assert.deepEqual(e.pageErrors, []);
  assert.match(e.d.body.textContent, /Does this screen read well/);
  const first = await e.until(() => e.shows('Full-HD'), 'the screen');
  assert.deepEqual(first.size, [1920, 1080]);
  assert.equal(first.parts.Title.text, 'Wave 3'); assert.equal(first.parts.Health.percent, 0.75); assert.equal(first.moment, null);
  assert.deepEqual(await e.py('s = W.session.setup; out = [s["frames"], s["about"], [[v["name"], v["kind"], v["on"]] for v in s["values"]]]'), [31, '4 parts, 2 animations', [
    ['Screen.Ammo', 'int', true], ['Screen.Boss', 'text', true], ['Screen.Shaking', 'bool', true], ['Screen.Title.Text', 'text', true], ['Screen.Note.Text', 'text', true], ['Screen.Health.Percent', 'float', true],
    ['Screen.Title.Size', 'float', false], ['Screen.Title.Color', 'color', false], ['Screen.Note.Size', 'float', false], ['Screen.Note.Color', 'color', false], ['Screen.Health.FillColor', 'color', false]]]);
  set(e, 'note-text', 'Reload | now = "R" ?');
  await e.until(() => e.shows('Full-HD')?.parts.Note.text === 'Reload | now = "R" ?', 'a text with every sign that means something elsewhere');
  slide(e, 'health-percent', 0.2);
  await e.until(() => e.shows('Full-HD')?.parts.Health.percent === 0.2, 'the bar');
  set(e, 'behind', 'light');
  await e.until(() => e.shows('Full-HD')?.behind === 0.8, 'something light behind it');
  // an animation, held on a frame
  set(e, 'animation', 'Intro');
  await stopAt(e, 12);
  await e.until(() => { const m = e.shows('Full-HD')?.moment; return m?.[0] === 'Intro' && Math.abs(m[1] - 0.2) < 0.001; }, 'frame 12 of the animation');
  await e.py('review_window.close_review()');
  assert.deepEqual(await e.py('out = [[a.label for a in unreal.EDITOR.actors], sorted(S["dirty"]), HUD.tree["Note"].props["text"]]'), [[], [], 'Reload']);
  await e.end();
});

test('Play on a screen gets every frame first, and then plays', { skip, timeout: 60000 }, async () => {
  const e = new Editor('screen-play');
  await open(e, 'WBP_HUD', HUD);
  set(e, 'animation', 'Hit');
  if (e.w.ReviewKit.playing()) e.click('[data-act="play"]');
  e.click('[data-act="play"]');
  await e.until(() => /Getting every frame/.test(e.bar), 'that it is getting the frames');
  await e.until(() => e.w.ReviewKit.playing(), 'that it plays by itself then', 30000);
  assert.match(e.bar, /Drawn by Unreal/);
  await e.end();
});

test('Apply writes a bar and a variable, and leaves a text that is there to be translated', { skip, timeout: 60000 }, async () => {
  const e = new Editor('screen-apply');
  await open(e, 'WBP_HUD', HUD);
  slide(e, 'health-percent', 0.5); slide(e, 'ammo', 30); set(e, 'title-text', 'Wave 4'); set(e, 'note-text', 'Press R');
  await e.until(() => e.shows('Full-HD')?.parts.Title.text === 'Wave 4', 'the new values');
  await e.py('S["answers"] += [unreal.AppReturnType.YES]');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /The rest is in\. Left for you: set Title\.Text = Wave 4 in WBP_HUD\. A text that is there to be translated/.test(m.text)), 'what is in, and what is left');
  assert.deepEqual(await e.py('out = [HUD.tree["Health"].props["percent"], HUD.variables["Ammo"], HUD.tree["Title"].props["text"], HUD.tree["Note"].props["text"], S["compiled"][-1], S["checked_out"], "WBP_HUD" in S["modified"]]'),
    [0.5, 30, 'Wave 3', 'Press R', 'WBP_HUD', ['/Game/UI/WBP_HUD'], true]);
  // undo in Unreal gives the designer its old bar, and the screen goes on being made from the last compile until there is another one
  assert.deepEqual(await e.py(`before = len(S["compiled"]); HUD.tree["Health"].props["percent"] = 0.75
from review_window.stage import Stage
stage = Stage(W.session.setup); stage.open(); now = [stage.read("Screen.Health.Percent")[1], len(S["compiled"]) - before]; stage.close()
stage.open(); out = now + [len(S["compiled"]) - before]; stage.close()`), [0.75, 1, 1], 'compiled once, and it shows the old one');
  await e.end();
});

test('two screens side by side, a size of your own, a project with its own scale, and a page for others', { skip, timeout: 60000 }, async () => {
  const e = new Editor('screen-two');
  mkdirSync(join(e.project, 'Config'));
  writeFileSync(join(e.project, 'Config/DefaultEngine.ini'), '[/Script/Engine.UserInterfaceSettings]\nUIScaleRule=Vertical\nUIScaleCurve=(EditorCurveData=(Keys=((Time=720.000000,Value=1.000000),(Time=1440.000000,Value=2.000000))),ExternalCurve=None)\n[Other]\nUIScaleRule=Horizontal\n');
  await open(e, 'WBP_HUD and WBP_HUD2', HUD + '\nHUD2 = unreal.WidgetBlueprint("/Game/UI/WBP_HUD2", [unreal.TextBlock(None, "Title", text=unreal.Text("WAVE 3"))])\nS["selected_assets"] = [HUD, HUD2]\nS["no_add"] = True');
  assert.deepEqual((await e.until(() => e.shows('Full-HD'), 'the first')).size, [1280, 720], 'at 150%, as this project has it');
  e.d.body.dispatchEvent(new e.w.KeyboardEvent('keydown', { key: '2', bubbles: true }));
  await e.until(() => e.shows('Full-HD')?.screen === '/Game/UI/WBP_HUD2', 'the second');
  // a size of your own
  e.click('[data-ue="settings"]');
  await e.until(() => e.d.querySelector('.ue-addcam'), 'the settings');
  assert.match(e.d.querySelector('.ue-sheet').textContent, /Sizes of screen.*Full HD|Sizes of screen/s);
  assert.match(e.d.querySelector('.ue-cams').textContent, /1920 × 1080, interface at 150%/);
  e.click('.ue-addcam');
  const row = e.d.querySelector('.ue-cams').lastElementChild; row.children[1].value = '2560x1440';
  e.d.querySelector('.ue-sheet form').dispatchEvent(new e.w.Event('submit', { cancelable: true }));
  await e.until(() => e.loads > 2 && /Drawn by Unreal/.test(e.bar), 'the page again');
  assert.deepEqual(await e.py('out = W.session.setup["cameras"][-1]'), { id: '2560-x-1440', name: '2560 × 1440', on: true, from: '2560 × 1440, interface at 200%', screen: [2560, 1440] });
  // a page for others has one picture for each size, and all frames only where an animation is on
  e.click('[data-ue="share"]');
  const file = await e.until(() => e.files().find((f) => f.endsWith('.html')), 'the page for others', 20000);
  const html = readFileSync(join(e.project, 'ReviewKit', file), 'utf8');
  assert.match(html, /Which of these screens reads best/); assert.match(html, /2560-x-1440-wbp-hud2-000/); assert.doesNotMatch(html, /2560-x-1440-wbp-hud2-001/);
  await e.end();
});

test('how large an interface is on a screen', { skip: !py }, () => {
  const code = `
import importlib.util, sys, json
sys.path.insert(0, ${JSON.stringify(join(root, 'test/py/window'))}); sys.path.insert(0, ${JSON.stringify(join(root, 'engines/unreal'))}); sys.path.insert(0, ${JSON.stringify(join(root, 'engines/window'))})
from review_window import screens as s
d = s.scale_rule("")
f = s.scale_rule("[/Script/Engine.UserInterfaceSettings]\\nUIScaleRule=ScaleToFit\\nDesignScreenSize=(X=1280,Y=720)\\n")
print(json.dumps([round(s.scale_on(d, *x), 3) for x in ((1920, 1080), (3840, 2160), (1280, 800), (640, 360), (20000, 20000))] + [s.scale_on(f, 1920, 1440)]))`;
  assert.deepEqual(JSON.parse(execFileSync(py, ['-c', code], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })), [1, 2, 0.74, 0.444, 8, 1.5]);
});

test('Check this Unreal with a screen selected steps through its animation', { skip, timeout: 60000 }, async () => {
  const e = new Editor('screen-check');
  await e.py(HUD + '\nreview_window.open_window()');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review WBP_HUD', 'the first page');
  e.click('#check');
  await e.until(() => e.said.some((m) => /back to the same picture/.test(m.text)), 'the part on screens', 40000);
  const report = await e.py('out = "\\n".join(W.session.check.lines)');
  for (const line of [/^ok +an interface screen drawn: 4 parts/m, /^ok +a screen's animation steps to a frame: 2 animations/m, /^ok +and back to the same picture/m]) assert.match(report, line);
  assert.doesNotMatch(report, /WBP|\/Game/);
  await e.end();
});
