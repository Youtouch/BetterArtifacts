// The notes and the page maker inside the game engines, for people without an agent. What each engine must make of the
// same feedback files is in test/files/engine-notes/expected.json. Godot's half runs in real Godot editors and Unity's is
// compiled and run by dotnet (.github/workflows/engines.yml); here: the files are valid, the page is one the kit takes, the
// packages carry what they need, and Unreal's menu runs against a stand-in for its Python module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildEditorAddons, stageGodot, stageUnity, stageUnrealPython, stageUnreal, listFiles, copyrightLine } from '../tools/engines.mjs';
import { pageTemplate } from '../tools/connect.mjs';
import { doctor, formatDoctor } from '../tools/doctor.mjs';
import { check } from '../tools/format.mjs';
import { feedbackIssues, feedbackOf, roundOf } from '../connect/notes.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), read = (f) => readFileSync(join(root, f), 'utf8');
const tmp = (name) => mkdtempSync(join(tmpdir(), name));
const files = 'test/files/engine-notes', expected = JSON.parse(read(`${files}/expected.json`)), rounds = expected.rounds;
const py = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 7))']).status === 0);
const has = (cmd) => spawnSync(cmd, ['--version']).error === undefined;

test('engine notes: the shared files are feedback, and the list agrees with the other connections', () => {
  for (const who of ['sam', 'lee']) {
    const doc = JSON.parse(read(`${files}/hud-${who}.feedback.json`));
    assert.deepEqual(check(doc).errors, []);
    // the same notes ask for something as in every other export: likes out, a colleague's tick isn't in the file itself
    const asks = feedbackIssues(doc).map((x) => x.ref).filter((r) => /#\d/.test(r));
    const mine = rounds.two.notes.filter((n) => n.who === doc.reviewer && n.meaning !== 'like' && /#\d/.test(n.ref)).map((n) => n.ref);
    assert.deepEqual(asks, who === 'sam' ? mine : []);
  }
  for (const [name, r] of Object.entries(rounds)) {
    for (const x of r.replies || []) assert.deepEqual(check(x.doc).errors, [], x.name);
    if (r.files.includes('odd.json')) continue; // a file no page writes, which these connections refuse
    const docs = r.files.map((f) => feedbackOf(JSON.parse(read(`${files}/${f}`))));
    if (r.why) { assert.throws(() => roundOf(docs), Error, name); continue; }
    // who said what, on every mark and option: the same as the connections that run without Python
    const lines = (list) => list.filter((x) => /^[^#]+#(\d+|note)$/.test(x[0]) && !/^picture#/.test(x[0])).map((x) => x.join(' | ')).sort();
    const js = roundOf(docs).flatMap((d) => feedbackIssues(d, { all: true })).map((x) => [x.ref.replace(/:note\d*$/, '#note'), x.by, x.said.trim(), x.labels.includes('resolved')]);
    const own = r.notes.map((n) => [n.ref, n.who, /^Spoken note/.test(n.text) ? '' : n.text, n.resolved]);
    if (docs.length === 1 || r.files.some((f) => /merged/.test(f))) assert.deepEqual(lines(js), lines(own), name); // one person's note is one line there for each line they wrote
    else assert.deepEqual(lines(js).filter((x) => /#\d/.test(x)), lines(own).filter((x) => /#\d/.test(x)), name);
  }
});

test('engine notes: the page the engines make passes the kit\'s checker', () => {
  const { spec, files: pictures } = expected.page;
  assert.deepEqual(check(spec).errors, []);
  assert.deepEqual(Object.keys(pictures), spec.options.map((o) => o.media.src));
  assert.deepEqual(spec.options.map((o) => o.id), ['today', 'a']);
});

test('engine notes: the Python that Unreal uses makes the same page and ids', { skip: !py && 'no Python 3.7 or newer' }, () => {
  const out = JSON.parse(execFileSync(py, ['-c', `import sys, json; sys.dont_write_bytecode = True; sys.path.insert(0, sys.argv[1])
from review_page import image_review, slug
spec, files = image_review(slug(sys.argv[2]), sys.argv[2], [("Today", "a.png"), ("B", "b.JPG")], "", size=(1280, 720), round=2, fill=True)
spec.pop("css"); print(json.dumps([spec, files, {t: slug(t) for t in json.loads(sys.argv[3])}]))`, join(root, 'connect/apps'), expected.page.spec.title, JSON.stringify(Object.keys(expected.ids))], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } }));
  assert.deepEqual(out, [expected.page.spec, expected.page.files, expected.ids]);
});

test('engine notes: each package carries its panel, the empty page and the licence', () => {
  const out = tmp('ba-eng-'), page = pageTemplate();
  const godot = join(stageGodot(out), 'addons/betterartifacts'), unity = join(stageUnity(out), 'package'), python = join(stageUnrealPython(out), 'BetterArtifacts'), unreal = stageUnreal(out, '5.8');
  for (const [dir, list, template] of [
    [godot, ['panel.gd', 'notes.gd', 'plugin.gd', 'bridge.gd', 'LICENSE.md'], 'template.html'],
    [unity, ['package.json', 'Editor/ReviewKitBridge.cs', 'Editor/ReviewNotes.cs', 'Editor/ReviewNotesWindow.cs', 'Editor/BetterArtifacts.Editor.asmdef', 'LICENSE.md', 'NOTICE.md'], 'Editor/template.html'],
    [python, ['BetterArtifacts.uplugin', 'Content/Python/init_unreal.py', 'Content/Python/review_kit_bridge.py', 'Content/Python/review_kit_panel/__init__.py', 'Content/Python/review_kit_panel/review_notes.py', 'Content/Python/review_kit_panel/review_page.py', 'LICENSE.txt'], 'Content/Python/review_kit_panel/template.html'],
    [unreal, ['Source/BetterArtifactsEditor/BetterArtifactsEditor.Build.cs', 'Content/Python/review_kit_panel/__init__.py', 'Content/Python/review_kit_panel/review_page.py'], 'Content/Python/review_kit_panel/template.html'],
  ]) {
    const got = listFiles(dir);
    for (const f of [...list, template]) assert.ok(got.includes(f), `${dir}: ${f}`);
    assert.equal(readFileSync(join(dir, template), 'utf8'), page, 'the empty page is this kit\'s');
    assert.ok(!got.some((f) => /__pycache__|\.pyc$/.test(f)));
  }
  assert.ok(readFileSync(join(unity, 'LICENSE.md'), 'utf8').startsWith(copyrightLine()));
  // Unity leaves out a file of a package that has no .meta, and two with one id fight
  const metas = listFiles(unity).filter((f) => f.endsWith('.meta')), ids = metas.map((f) => /^guid: ([0-9a-f]{32})$/m.exec(readFileSync(join(unity, f), 'utf8'))[1]);
  for (const f of listFiles(unity).filter((x) => !x.endsWith('.meta'))) assert.ok(metas.includes(`${f}.meta`), `${f}.meta`);
  assert.equal(new Set(ids).size, ids.length, 'every id is its own');
  // without Source there is no module to build and no engine version to ask about
  const p = JSON.parse(readFileSync(join(python, 'BetterArtifacts.uplugin'), 'utf8'));
  assert.ok(!('Modules' in p) && !('EngineVersion' in p) && p.CanContainContent && p.Plugins.some((x) => x.Name === 'PythonScriptPlugin' && x.Enabled));
  assert.ok(!existsSync(join(python, 'Source')));
  assert.match(readFileSync(join(python, 'Content/Python/review_kit_panel/__init__.py'), 'utf8'), /^# Copyright \d{4} the BetterArtifacts authors\./);
});

test('engine notes: nothing in the panels uses a network', () => {
  for (const f of ['engines/godot/addons/betterartifacts/panel.gd', 'engines/godot/addons/betterartifacts/notes.gd', 'engines/unity/Editor/ReviewNotes.cs', 'engines/unity/Editor/ReviewNotesWindow.cs', 'engines/unreal/review_kit_panel/__init__.py']) {
    assert.doesNotMatch(read(f), /HTTPRequest|HTTPClient|WebRequest|WebClient|HttpClient|Sockets|^\s*(import|from)\s+(urllib|requests|socket|http|ssl|subprocess)\b/m, f);
  }
});

test('engine notes: the downloads open as their engines expect', { skip: !(has('tar') && has('zip')) && 'no tar or zip' }, () => {
  const out = tmp('ba-dl-'), [tgz, zip] = buildEditorAddons({ out });
  const inTar = execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' }).trim().split('\n');
  assert.ok(inTar.includes('package/package.json') && inTar.every((f) => f.startsWith('package/')), 'a tarball for Unity\'s Package Manager');
  const inZip = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
  assert.ok(inZip.includes('BetterArtifacts/BetterArtifacts.uplugin') && inZip.every((f) => f.startsWith('BetterArtifacts/')), 'one folder to put in Plugins');
});

test('engine notes: the Review menu for Unreal, against a stand-in for its Python module', { skip: !py && 'no Python 3.7 or newer' }, () => {
  const python = join(stageUnrealPython(tmp('ba-un-')), 'BetterArtifacts/Content/Python'), out = join(tmp('ba-spec-'), 'spec.json');
  const log = execFileSync(py, [join(root, 'test/py/test_unreal_panel.py'), python, out], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' } });
  assert.match(log, /unreal panel ok/);
  assert.deepEqual(check(JSON.parse(readFileSync(out, 'utf8'))).errors, []);
});

test('engine notes: doctor --fix brings the panel, and says when it is old', async () => {
  const say = async (dir, fixIt) => formatDoctor(await doctor({ root: dir, ping: 0, fixIt }));
  const u = tmp('ba-doc-u-');
  for (const d of ['Assets/Editor', 'ProjectSettings']) mkdirSync(join(u, d), { recursive: true });
  writeFileSync(join(u, 'Assets/Editor/ReviewKitBridge.cs'), read('engines/unity/Editor/ReviewKitBridge.cs'));
  assert.match(await say(u), /note +for a window with the notes/);
  assert.match(await say(u, true), /installed the Review window .*ReviewNotes\.cs, ReviewNotesWindow\.cs/);
  assert.deepEqual(readdirSync(join(u, 'Assets/Editor')).sort(), ['ReviewKitBridge.cs', 'ReviewNotes.cs', 'ReviewNotesWindow.cs']);
  assert.equal(readFileSync(join(u, 'ReviewKit/template.html'), 'utf8'), pageTemplate());
  assert.match(await say(u), /^ready/m);
  writeFileSync(join(u, 'Assets/Editor/ReviewNotes.cs'), '// old');
  assert.match(await say(u), /fix +the Review window is an older copy/);

  const n = tmp('ba-doc-n-');
  writeFileSync(join(n, 'Game.uproject'), '{}');
  assert.match(await say(n, true), /installed Tools > Feedback and Pages \(Content\/Python\/review_kit_panel\)/);
  for (const f of ['__init__.py', 'review_notes.py', 'review_page.py', 'template.html']) assert.ok(existsSync(join(n, 'Content/Python/review_kit_panel', f)), f);
  assert.match(await say(n), /^ready/m);
  writeFileSync(join(n, 'Content/Python/review_kit_panel/review_page.py'), '# old');
  assert.match(await say(n), /fix +the Feedback and Pages menu at Content\/Python\/review_kit_panel is an older copy/);

  const g = tmp('ba-doc-g-');
  writeFileSync(join(g, 'project.godot'), 'config_version=5\n');
  assert.match(await say(g, true), /put the empty review page in the add-on/);
  assert.ok(existsSync(join(g, 'addons/betterartifacts/panel.gd')) && existsSync(join(g, 'addons/betterartifacts/template.html')));
});
