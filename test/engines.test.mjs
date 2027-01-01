// The engine packages: the Godot add-on and the Unreal plugin follow the kit's version, carry what the stores ask
// for, build into the release zips, and the Godot demo's review page is bound to its scene. The add-on itself runs in
// real Godot editors in .github/workflows/engines.yml; the Unreal plugin is checked here by its files only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, cpSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const ADDON = 'engines/godot/addons/betterartifacts', PLUGIN = 'engines/unreal/BetterArtifacts';
const kit = () => read('kit/review-kit.js').match(/const VERSION = '([^']+)'/)[1];
const pngSize = (rel) => { const b = readFileSync(join(root, rel)); assert.equal(b.toString('latin1', 1, 4), 'PNG', rel); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
let zipOk = true;
try { execFileSync('zip', ['-v'], { stdio: 'ignore' }); } catch { zipOk = false; }

test('engines: the Godot add-on and the Unreal plugin carry the kit version', async () => {
  const { versions, pluginNumber, staleCopies } = await import('../tools/version.mjs');
  const v = kit(), all = versions();
  assert.equal(all[`${ADDON}/plugin.cfg`], v, 'run node tools/version.mjs');
  assert.equal(all[`${PLUGIN}/BetterArtifacts.uplugin`], v, 'run node tools/version.mjs');
  assert.equal(pluginNumber('0.27.4'), 2704);
  assert.ok(pluginNumber('1.0.0') > pluginNumber('0.99.99'), 'the Unreal version number grows with each release');
  assert.deepEqual(staleCopies(), [], 'the plugin ships the current Unreal bridge: run node tools/version.mjs');
});

test('engines: the Godot add-on is laid out the way the Asset Library asks', () => {
  const cfg = read(`${ADDON}/plugin.cfg`);
  for (const k of ['name', 'description', 'author', 'version', 'script']) assert.match(cfg, new RegExp(`^${k}="[^"]+"$`, 'm'), k);
  assert.match(cfg, /^script="plugin\.gd"$/m);
  assert.ok(existsSync(join(root, ADDON, 'plugin.gd')) && existsSync(join(root, ADDON, 'bridge.gd')));
  assert.match(read(`${ADDON}/plugin.gd`), /^@tool\nextends EditorPlugin/);
  assert.match(read(`${ADDON}/bridge.gd`), /^@tool\nextends RefCounted/);
  // Only addons/betterartifacts ships: every res:// path in it stays inside the add-on folder.
  for (const f of ['demo/hud.tscn', 'demo/hud.gd']) {
    for (const m of read(`${ADDON}/${f}`).matchAll(/res:\/\/([^"\s)]+)/g)) assert.ok(m[1].startsWith('addons/betterartifacts/'), `${f}: ${m[0]}`);
  }
  assert.match(read('engines/godot/project.godot'), /enabled=PackedStringArray\("res:\/\/addons\/betterartifacts\/plugin\.cfg"\)/);
  const [w, h] = pngSize('engines/godot/icon.png');
  assert.ok(w === h && w >= 128, 'the Asset Library icon is square, 128 px or more');
});

test('engines: the Godot demo review is bound to its scene, and apply writes it back', async () => {
  const { check } = await import('../tools/format.mjs');
  const { parseGodot, decPath } = await import('../tools/godot.mjs');
  const { applyToFiles } = await import('../tools/review.mjs');
  const spec = JSON.parse(read(`${ADDON}/demo/hud.review.json`));
  assert.deepEqual(check(spec).errors, []);
  const scene = read(`${ADDON}/demo/hud.tscn`), props = parseGodot(scene).props;
  const srcs = Object.values(spec.tokens).map((t) => / ~(\S+)/.exec(t)?.[1]).filter(Boolean);
  assert.equal(srcs.length, Object.keys(spec.tokens).length, 'every token is bound to the scene');
  for (const src of srcs) {
    const [file, field] = decPath(src).split('#'), colon = field.lastIndexOf(':');
    assert.equal(file, `addons/betterartifacts/demo/hud.tscn`);
    assert.ok(props.some((p) => p.target === field.slice(0, colon) && p.key === field.slice(colon + 1)), `${src} is set in hud.tscn`);
  }
  // review.mjs apply (no editor) writes an option of the demo into a copy of the scene
  const proj = mkdtempSync(join(tmpdir(), 'gd-'));
  cpSync(join(root, 'engines/godot/addons'), join(proj, 'addons'), { recursive: true });
  const b = spec.options.find((o) => o.id === 'b');
  const set = Object.entries(b.tokens).map(([k, value]) => ({ token: k, value: String(value), src: / ~(\S+)/.exec(spec.tokens[k])[1] }));
  const r = applyToFiles({ review: spec.review, apply: { option: 'b', set } }, { root: proj });
  assert.deepEqual(r.skipped, []);
  assert.ok(r.applied.length >= 3, JSON.stringify(r.applied));
  const out = readFileSync(join(proj, 'addons/betterartifacts/demo/hud.tscn'), 'utf8');
  assert.notEqual(out, scene, 'the scene changed');
  assert.equal(parseGodot(out).props.length, props.length, 'no line added or lost');
  // it builds into a page with no warnings
  const pages = mkdtempSync(join(tmpdir(), 'gdp-'));
  const log = execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(root, ADDON, 'demo/hud.review.json'), pages], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.doesNotMatch(log, /^\s*(warn|warning|error)\b/im, log);
  assert.ok(existsSync(join(pages, 'index.html')));
});

test('engines: where Unreal runs without an editor, as on a build machine, the plugin starts nothing', () => {
  const run = (line) => execFileSync('python3', ['-c', `
import sys, types
from types import SimpleNamespace as N
came = []
sys.modules["unreal"] = N(SystemLibrary=N(get_command_line=lambda: sys.argv[2]), log=print, log_warning=print)
for name in ("review_kit_bridge", "review_kit_panel", "review_window"):
    sys.modules[name] = N(start=lambda name=name: came.append(name), start_inbox=lambda create, name=name: came.append(name))
exec(open(sys.argv[1], encoding="utf-8").read())
print(" ".join(came))`, join(root, PLUGIN, 'Content/Python/init_unreal.py'), line], { encoding: 'utf8' }).trim();
  assert.equal(run('"C:/My Game/Game.uproject" -log'), 'review_kit_bridge review_kit_panel review_window');
  assert.equal(run('"C:/My Game/Game.uproject" -run=Cook -TargetPlatform=Windows'), '');
  assert.equal(run('Game.uproject -Run=pythonscript -script=x.py'), '');
});

test('engines: the Unreal plugin is laid out the way Fab asks for a code plugin', () => {
  const p = JSON.parse(read(`${PLUGIN}/BetterArtifacts.uplugin`));
  assert.equal(p.FileVersion, 3);
  assert.match(p.EngineVersion, /^5\.\d+\.0$/, 'EngineVersion names the engine version the zip is for');
  for (const k of ['FriendlyName', 'Description', 'Category', 'CreatedBy', 'CreatedByURL', 'DocsURL', 'SupportURL']) assert.ok(p[k], k);
  assert.ok('FabURL' in p, 'FabURL is filled in after the first Fab submission');
  assert.equal(p.CanContainContent, true, 'Content/Python ships the bridge');
  assert.ok(p.Modules.length >= 1, 'a code plugin has at least one module');
  for (const m of p.Modules) {
    assert.equal(m.Type, 'Editor');
    assert.deepEqual(m.PlatformAllowList, ['Win64', 'Mac', 'Linux'], `${m.Name}: every module names its platforms`);
    assert.ok(existsSync(join(root, PLUGIN, 'Source', m.Name, `${m.Name}.Build.cs`)), `${m.Name}.Build.cs`);
  }
  assert.ok(p.Plugins.some((d) => d.Name === 'PythonScriptPlugin' && d.Enabled));
  // the Web Browser brings a whole browser into a finished game, unless it is asked for the editor alone
  for (const d of p.Plugins) assert.deepEqual(d.TargetAllowList, ['Editor'], `${d.Name}: nothing of it goes into the studio's game`);
  for (const dir of ['Source', 'Content', 'Config', 'Resources']) assert.ok(existsSync(join(root, PLUGIN, dir)), dir);
  for (const dir of ['Binaries', 'Intermediate', 'Saved']) assert.ok(!existsSync(join(root, PLUGIN, dir)), `${dir} is never committed or shipped`);
  // Fab: the copyright notice is the first line of every source file.
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  const sources = walk(join(root, PLUGIN, 'Source')).filter((f) => /\.(h|cpp|cs)$/.test(f));
  assert.ok(sources.length >= 3);
  for (const f of sources) assert.match(readFileSync(f, 'utf8'), /^\/\/ Copyright \d{4} the BetterArtifacts authors\./, f);
  for (const f of ['Content/Python/init_unreal.py', 'Content/Python/review_kit_bridge.py']) assert.match(read(`${PLUGIN}/${f}`), /^# Copyright \d{4} the BetterArtifacts authors\./, f);
  // the menu calls functions the bridge has
  const cpp = read(`${PLUGIN}/Source/BetterArtifactsEditor/Private/BetterArtifactsEditor.cpp`), py = read(`${PLUGIN}/Content/Python/review_kit_bridge.py`);
  for (const fn of cpp.matchAll(/rk\.(\w+)\(/g)) assert.match(py, new RegExp(`^def ${fn[1]}\\(`, 'm'), fn[1]);
  assert.match(read(`${PLUGIN}/Content/Python/init_unreal.py`), /start_inbox\(create=False\)/, 'the plugin never makes ReviewKit/ by itself');
  assert.deepEqual(pngSize(`${PLUGIN}/Resources/Icon128.png`), [128, 128]);
  // Python lives in Content/Python only (Fab), with no hard-coded path
  for (const f of walk(join(root, PLUGIN)).filter((f) => f.endsWith('.py'))) {
    assert.match(f, /[\\/]Content[\\/]Python[\\/]/);
    assert.doesNotMatch(readFileSync(f, 'utf8'), /[A-Z]:\\\\|\/home\/|\/Users\//, f);
  }
});

test('engines: tools/engines.mjs builds the store and release packages', { skip: !zipOk && 'zip not installed' }, async () => {
  const { buildEngines, listFiles, copyrightLine } = await import('../tools/engines.mjs');
  const out = mkdtempSync(join(tmpdir(), 'eng-')), v = kit();
  const made = buildEngines({ out, unreal: ['5.6', '5.8'] });
  const names = made.map((p) => p.slice(out.length + 1));
  assert.deepEqual(names, ['engines/godot-addon', `betterartifacts-godot-${v}.zip`, `betterartifacts-unreal-${v}-UE5.6.zip`, `betterartifacts-unreal-${v}-UE5.8.zip`]);
  // the godot-addon branch: only addons/ goes into the Asset Library's download, with the license and its copyright line
  const branch = join(out, 'engines/godot-addon');
  assert.equal(readFileSync(join(branch, '.gitattributes'), 'utf8'), '/** export-ignore\n/addons !export-ignore\n/addons/** !export-ignore\n');
  const files = listFiles(branch);
  assert.ok(files.every((f) => f.startsWith('addons/betterartifacts/') || ['.gitattributes', 'LICENSE.md', 'README.md'].includes(f)), files.join(', '));
  for (const f of ['LICENSE.md', 'addons/betterartifacts/LICENSE.md']) {
    const t = readFileSync(join(branch, f), 'utf8');
    assert.ok(t.startsWith(copyrightLine() + '\n'), `${f} opens with the copyright statement`);
    assert.match(t, /Apache License\s+Version 2\.0/);
  }
  assert.match(copyrightLine(), /^Copyright \d{4} the BetterArtifacts authors$/);
  for (const f of ['plugin.cfg', 'plugin.gd', 'bridge.gd', 'README.md', 'NOTICE.txt', 'demo/hud.tscn']) assert.ok(files.includes(`addons/betterartifacts/${f}`), f);
  assert.ok(!files.some((f) => /\.godot\/|tests\/|gdlintrc|project\.godot/.test(f)), 'the add-on ships without the test project');
  // the zips
  const list = (zip) => execFileSync('unzip', ['-Z1', join(out, zip)], { encoding: 'utf8' }).trim().split('\n');
  const g = list(`betterartifacts-godot-${v}.zip`);
  assert.ok(g.every((f) => f.startsWith('addons/')), g.join(', '));
  const u = list(`betterartifacts-unreal-${v}-UE5.6.zip`);
  assert.ok(u.includes('BetterArtifacts.uplugin'), 'Fab: the .uplugin sits at the root of the zip');
  for (const f of ['LICENSE.txt', 'NOTICE.txt', 'README.md', 'Config/FilterPlugin.ini', 'Resources/Icon128.png', 'Content/Python/review_kit_bridge.py']) assert.ok(u.includes(f), f);
  assert.ok(!u.some((f) => /^(Binaries|Intermediate|Saved)\//.test(f)));
  const ue56 = JSON.parse(readFileSync(join(out, 'engines/unreal-5.6/BetterArtifacts/BetterArtifacts.uplugin'), 'utf8'));
  assert.equal(ue56.EngineVersion, '5.6.0', 'one zip per engine version, each naming its version');
  assert.equal(ue56.VersionName, v);
});

test('doctor: a Godot project with the add-on, and an Unreal project with the plugin', async () => {
  const { doctor, formatDoctor, noAnswer } = await import('../tools/doctor.mjs');
  const g = mkdtempSync(join(tmpdir(), 'gdoc-'));
  writeFileSync(join(g, 'project.godot'), 'config_version=5\n');
  let t = formatDoctor(await doctor({ root: g, ping: 0 }));
  assert.match(t, /Godot works without an add-on/);
  assert.match(t, /^ready/m);
  t = formatDoctor(await doctor({ root: g, ping: 0, fixIt: true }));
  assert.match(t, /installed addons\/betterartifacts \(version \d+\.\d+\.\d+\)/);
  assert.ok(existsSync(join(g, 'addons/betterartifacts/plugin.gd')));
  assert.match(t, /turn the add-on on: in Godot, Project > Project Settings > Plugins/);
  writeFileSync(join(g, 'project.godot'), 'config_version=5\n\n[editor_plugins]\n\nenabled=PackedStringArray("res://addons/betterartifacts/plugin.cfg")\n');
  t = formatDoctor(await doctor({ root: g, ping: 400 }));
  assert.match(t, /add-on addons\/betterartifacts installed and current/);
  assert.match(t, /Godot did not read the command: is the editor open on this project, with BetterArtifacts Review Bridge on/);
  writeFileSync(join(g, 'addons/betterartifacts/plugin.cfg'), read(`${ADDON}/plugin.cfg`).replace(/^version=".*"$/m, 'version="0.1.0"'));
  assert.match(formatDoctor(await doctor({ root: g, ping: 0 })), /is version 0\.1\.0, this kit has .*: run doctor --fix/);
  assert.match(noAnswer('godot', false), /Output panel/);

  const u = mkdtempSync(join(tmpdir(), 'udoc-'));
  writeFileSync(join(u, 'Game.uproject'), '{}');
  cpSync(join(root, PLUGIN), join(u, 'Plugins/BetterArtifacts'), { recursive: true });
  t = formatDoctor(await doctor({ root: u, ping: 0 }));
  assert.match(t, /BetterArtifacts plugin at Plugins\/BetterArtifacts, current; it starts the inbox when the editor opens/);
  assert.doesNotMatch(t, /bridge missing/);
  mkdirSync(join(u, 'Content/Python'), { recursive: true });
  writeFileSync(join(u, 'Content/Python/review_kit_bridge.py'), '# old');
  assert.match(formatDoctor(await doctor({ root: u, ping: 0 })), /remove Content\/Python\/review_kit_bridge\.py: the plugin ships its own/);
  writeFileSync(join(u, 'Plugins/BetterArtifacts/Content/Python/review_kit_bridge.py'), '# old');
  assert.match(formatDoctor(await doctor({ root: u, ping: 0 })), /is an older version: run doctor --fix/);
  assert.match(formatDoctor(await doctor({ root: u, ping: 0, fixIt: true })), /updated the BetterArtifacts plugin at Plugins\/BetterArtifacts/);
  assert.match(noAnswer('unreal', true), /Tools > Feedback and Pages > Let programs use this editor/);
});

test('engines: the release builds an Unreal zip for each engine version the docs list', () => {
  const listed = read('docs/RELEASING.md').match(/--unreal ([\d.,]+)/)[1];
  assert.match(read('.github/workflows/release.yml'), new RegExp(`tools/engines\\.mjs dist --unreal ${listed.replace(/\./g, '\\.')}\\b`));
});
