#!/usr/bin/env node
// The Review dock in a real Godot editor: a test plugin (panel_test/driver.gd) opens feedback, selects notes, applies the
// pick, writes replies and makes a page, in a copy of the project.
//   GODOT=/path/to/godot node engines/godot/tests/panel_check.mjs            headless, as CI runs it
//   GODOT=... BA_WINDOW=1 [BA_SHOTS=folder] xvfb-run -a node ...              with a window: takes pictures of the scene too
// [BA_KEEP=1 keeps the copy]
import { cpSync, copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { stageGodot } from '../../../tools/engines.mjs';
import { check } from '../../../tools/format.mjs';

const here = dirname(fileURLToPath(import.meta.url)), godot = process.env.GODOT || 'godot', windowed = !!process.env.BA_WINDOW;
const project = mkdtempSync(join(tmpdir(), 'ba-dock-')), stage = mkdtempSync(join(tmpdir(), 'ba-stage-'));
cpSync(join(stageGodot(stage), 'addons'), join(project, 'addons'), { recursive: true }); // as it ships: with the empty page
rmSync(stage, { recursive: true, force: true });
cpSync(join(here, 'panel_test'), join(project, 'addons/panel_test'), { recursive: true });
const cfg = readFileSync(join(here, '../project.godot'), 'utf8');
writeFileSync(join(project, 'project.godot'), cfg);
mkdirSync(join(project, 'ReviewKit/from-people'), { recursive: true });
for (const who of ['sam', 'lee']) copyFileSync(join(here, '../../../test/files/engine-notes', `hud-${who}.feedback.json`), join(project, `ReviewKit/from-people/hud-${who}.feedback.json`));
mkdirSync(join(project, 'doors'));
for (const who of ['merged', 'lee', 'ana']) copyFileSync(join(here, '../../../test/files/engine-notes', `door-${who}.feedback.json`), join(project, `doors/door-${who}.feedback.json`));
copyFileSync(join(here, '../icon.png'), join(project, 'ReviewKit/one.png'));
// a 3D scene: a box in the middle of the camera's view and one off to its left
writeFileSync(join(project, 'boxes.tscn'), `[gd_scene load_steps=2 format=3]

[sub_resource type="BoxMesh" id="BoxMesh_1"]

[node name="Boxes" type="Node3D"]

[node name="Camera" type="Camera3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 5)

[node name="Middle" type="MeshInstance3D" parent="."]
mesh = SubResource("BoxMesh_1")

[node name="Left Box" type="MeshInstance3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, -2.5, 0, 0)
mesh = SubResource("BoxMesh_1")

[node name="Behind" type="MeshInstance3D" parent="."]
transform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 5)
mesh = SubResource("BoxMesh_1")
`);

const env = { ...process.env, BA_SHOTS: process.env.BA_SHOTS ? resolve(process.env.BA_SHOTS) : '' };
const run = (args) => {
  const r = spawnSync(godot, [...(windowed ? ['--rendering-driver', 'opengl3', '--resolution', '1600x1000', '--single-window'] : ['--headless']), '--path', project, '--editor', ...args], { encoding: 'utf8', timeout: 240000, env });
  return (r.stdout || '') + (r.stderr || '');
};
try {
  assert.doesNotMatch(run(['--quit']), /SCRIPT ERROR|Parse Error|Failed to load script/);
  writeFileSync(join(project, 'project.godot'), cfg.replace('"res://addons/betterartifacts/plugin.cfg"', '"res://addons/betterartifacts/plugin.cfg", "res://addons/panel_test/plugin.cfg"'));
  const log = run([]);
  let r = null;
  try { r = JSON.parse(readFileSync(join(project, 'ReviewKit/panel.json'), 'utf8')); } catch {}
  assert.ok(r, `the test plugin never finished\n${log}`);
  assert.deepEqual(r.fails, [], log);
  assert.doesNotMatch(log, /SCRIPT ERROR|Parse Error/, log);
  assert.equal(r.headless, !windowed);
  // the page it made is one the kit's own checker takes, with the words as they were typed
  const html = readFileSync(join(project, 'ReviewKit/pages/bar-test-601c60-r1.html'), 'utf8');
  const slot = (id) => JSON.parse(new RegExp(`id="${id}">\\n([\\s\\S]*?)\\n</script>`).exec(html)[1]);
  const spec = slot('rk-config'), files = slot('rk-files');
  assert.equal(spec.title, 'Bar <test> & 体力');
  assert.equal(spec.question, 'Which one? </script><!--');
  assert.deepEqual(check(spec).errors, []);
  assert.equal(spec.options.length, windowed ? 3 : 2);
  for (const o of spec.options) assert.match(files[o.media.src], /^data:image\/png;base64,iVBOR/);
  assert.match(html, /<title>Bar &lt;test&gt; &amp; 体力/);
  console.log('godot dock ok');
} finally {
  if (process.env.BA_KEEP) console.log(project); else rmSync(project, { recursive: true, force: true });
}
