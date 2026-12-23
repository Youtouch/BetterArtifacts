// Nuke, Maya and After Effects, none of which can run here: the add-ons work against stand-ins (test/files/dcc) that have only the calls,
// arguments and knobs of the vendors' own references, and the pages and replies they write are checked as every other page is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stageAfterEffects, stageMaya, stageNuke } from '../tools/art-addons.mjs';
import { listFiles, copyrightLine } from '../tools/engines.mjs';
import { check as formatCheck } from '../tools/format.mjs';
import { afterEffects } from './files/dcc/after-effects.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'dcc-'));
const py = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 7))']).status === 0), noPy = !py && 'no Python 3.7 or newer';
const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8', QT_QPA_PLATFORM: 'offscreen' };
const python = (...args) => execFileSync(py, args, { encoding: 'utf8', env, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
const stages = { nuke: stageNuke(join(dir, 'nuke')), maya: stageMaya(join(dir, 'maya')) };
const pack = { nuke: join(stages.nuke, 'betterartifacts/betterartifacts_nuke'), maya: join(stages.maya, 'betterartifacts_maya') };
const run = (app, ...more) => { const out = mkdtempSync(join(dir, `${app}-`)); return { out, ...JSON.parse(python(join(root, 'test/files/dcc/run.py'), app, stages[app], out, ...more).trim().split('\n').at(-1)) }; };
const pageParts = (file) => { const html = readFileSync(file, 'utf8'), json = (id) => JSON.parse(new RegExp(`id="${id}">\\n([\\s\\S]*?)\\n</script>`).exec(html)[1]); return { html, spec: json('rk-config'), files: json('rk-files') }; };
const isPng = (url) => /^data:image\/png;base64,iVBORw0KGgo/.test(url);

test('Nuke and Maya: the folder to copy is whole, is old enough Python, and uses no network', () => {
  for (const app of ['nuke', 'maya']) {
    const files = listFiles(pack[app]);
    assert.deepEqual(files, ['LICENSE.txt', 'NOTICE.txt', '__init__.py', 'review_desk.py', 'review_notes.py', 'review_page.py', 'review_window.py', app === 'nuke' ? 'script.py' : 'scene.py', 'template.html']);
    assert.ok(readFileSync(join(pack[app], 'LICENSE.txt'), 'utf8').startsWith(copyrightLine()));
    const code = files.filter((f) => f.endsWith('.py')).map((f) => join(pack[app], f));
    if (app === 'nuke') code.push(join(stages.nuke, 'betterartifacts/menu.py'));
    for (const f of code) assert.doesNotMatch(readFileSync(f, 'utf8'), /^\s*(import|from)\s+(urllib|requests|socket|http|ssl|subprocess)\b|\b(eval|exec)\(/m, f);
    if (py) python('-c', 'import ast, sys\nfor f in sys.argv[1:]: ast.parse(open(f, encoding="utf-8").read(), f, feature_version=(3, 7))', ...code);
  }
});

for (const app of ['nuke', 'maya']) {
  test(`${app === 'nuke' ? 'Nuke' : 'Maya'}: versions, the page, the notes back and the replies, with a stand-in`, { skip: noPy }, () => {
    const r = run(app);
    assert.match(r.errors.unsaved, /^Problem: Save the sc(ript|ene) first/);
    assert.match(r.errors['no view'], app === 'nuke' ? /View the node/ : /no 3D view/);
    assert.match(r.errors.stopped, /cancelled|Stopped/); assert.match(r.errors.order, /before the first/); assert.match(r.errors.empty, /nothing to send/);
    assert.match(r.errors['not feedback'], /^ball-hop-r1\.html is not a feedback file/); assert.match(r.errors['no answers'], /Tick Done/);
    assert.deepEqual(r['nothing left'], [], 'a render that failed leaves no folder');

    const pictures = pageParts(r.pictures), clips = pageParts(r.clips);
    for (const p of [pictures, clips]) { assert.deepEqual(formatCheck(p.spec).errors, []); assert.ok(Object.values(p.files).every(isPng)); }
    assert.deepEqual([basename(r.pictures), pictures.spec.title, pictures.spec.options.map((o) => o.label)], ['shot-010-r1.html', 'Shot 010', ['Today', 'Version 2']], 'the version number of the file is not in the name');
    assert.deepEqual(pictures.spec.stage, { width: 1920, height: 1080 });
    assert.notEqual(pictures.files['today.png'], pictures.files['a.png'], 'each is the frame it was taken at');
    assert.deepEqual([clips.spec.stage, clips.spec.loop, clips.spec.data.frames.a.length, clips.spec.options[1].label], [{ width: 960, height: 540 }, 2, 48, 'Heavier </script>']);
    assert.equal(new Set(Object.entries(clips.files).filter(([k]) => k.startsWith('a/')).map(([, v]) => v)).size, 48, '48 different frames');
    assert.deepEqual(clips.spec.options[1].moments, app === 'maya' ? [{ t: 1, label: 'Contact' }] : undefined);

    assert.deepEqual(r['picture notes'].map(([, f]) => f), Array(4).fill([[30, 30]]), 'notes on a picture are on its frame');
    const notes = Object.fromEntries(r.notes.map(([ref, who, ...x]) => [`${who} ${ref}`, x]));
    assert.deepEqual(notes['Sam a#1'], [[[13, 13]], false, 'Heavier </script>']);
    assert.deepEqual(notes['Sam a#2'][0], [[25, 37]]); assert.equal(notes['Léa a#3'][1], true, 'settled on the page');
    assert.match(r.said, /^10 notes from Léa, Sam\. They are /); assert.equal(r.round, 2);

    if (app === 'nuke') {
      assert.deepEqual([r.after.nodes.slice(0, 2), r.after.undo, r.after.groups], [['Grade1', 'Viewer2'], 0, 0], 'the Write is gone, undo is on again');
      const [lea, sam] = r.after.stickies;
      assert.match(lea[0], /^Léa\n/); assert.match(sam[0], /^Sam\n13 {2}Problem \(a#1\)\n25-37 {2}遅い 🎬, "heavier" \(a#2\)\n/);
      assert.ok(r.after.stickies.every(([t]) => !/[[\]\\$<>]/.test(t)), 'nothing a label would run or read as HTML'); assert.ok(lea[1] !== sam[1]);
      assert.ok(!r.fewer.stickies[1][0].includes('a#1'), 'a note that is done leaves the script'); assert.deepEqual(r.gone.nodes, ['Grade1', 'Viewer2']);
      assert.deepEqual(r['in a group'], ['Grade1, frame 30', 'Group3.Grade1', [1828, 778], 1], 'square pixels, and nothing left in the group');
    } else {
      assert.deepEqual(r.after.bookmarks.map((b) => b.slice(0, 3)), [['Contact', 25, 30], ['Sam: Problem (a#1)', 13, 13], ['Léa: Problem (a#1)', 13, 13], ['Sam: 遅い 🎬, "heavier" (a#2)', 25, 37], ['Léa: 遅い 🎬, "heavier" (a#2)', 25, 37]]);
      assert.equal(r.fewer.bookmarks.length, 4); assert.deepEqual(r.gone.bookmarks.map((b) => b[0]), ['Contact'], 'the animator\'s own bookmark stays');
      assert.equal(r.after.frame, 30, 'the time slider is where it was'); assert.match(r['no plug-in'], /load timeSliderBookmark/); assert.match(r.errors.lost, /made 2 of 4/);
    }
    assert.deepEqual(r.long.slice(1), [4, 6, 250]);
    assert.deepEqual(r.replies.map((f) => basename(f)), ['ball-hop-r1-sam.reply.json', 'ball-hop-r1-léa.reply.json']);
    const [sam, lea] = r.replies.map((f) => JSON.parse(readFileSync(f, 'utf8')));
    assert.deepEqual([sam.replies, lea.replies], [{ 'a#1': { status: 'done', text: 'Done.' } }, { 'a#2': { status: 'question', text: 'Really?' } }]);
    for (const d of [sam, lea]) assert.deepEqual(formatCheck(d).errors, []);
  });

  const qt = py && ['PySide6', 'PySide2'].some((m) => spawnSync(py, ['-c', `import ${m}.QtWidgets`]).status === 0);
  test(`${app === 'nuke' ? 'Nuke' : 'Maya'}: the window, every button of it`, { skip: noPy || (!qt && 'no PySide6 or PySide2') }, () => {
    const r = run(app, '--window');
    if (app === 'nuke') { assert.equal(r.menu.length, 6); assert.deepEqual(r.said, ['Write the frames as 1001-1050']); } else assert.deepEqual(r.said, []);
    assert.deepEqual(r.opened, ['shot-010-r1.html', 'ball-hop-r1.html']);
    assert.deepEqual([r.rows.length, r.rows[2].slice(0, 2), r.frame], [8, ['25-37', 'Sam'], 25]);
    assert.deepEqual(r.other, ['Other', 0, 0], 'another file has its own list'); assert.deepEqual(r.back, ['Ball hop', 2, 8]);
    assert.deepEqual(r.replies, ['ball-hop-r1-sam.reply.json']);
  });
}

// ---------- After Effects ----------
const AE = join(stageAfterEffects(join(dir, 'ae')), 'BetterArtifacts for After Effects'), JSX = join(AE, 'BetterArtifacts Review.jsx');
const names = { templates: ['_HIDDEN X-Factor', 'Verlustfrei', 'Kaputt', 'JPEG-Folge', 'Meine Bilder'], formats: { Verlustfrei: 'AVI', 'JPEG-Folge': 'JPEG-Sequenz', 'Meine Bilder': 'PNG-Sequenz' } };
const project = (more = {}) => { const at = mkdtempSync(join(dir, 'proj-')), ae = afterEffects({ script: JSX, project: join(at, 'Ball_hop v02.aep'), ...names, ...more }); return { at, ae, review: join(at, 'review') }; };
const hop = (ae) => {
  const c = ae.comp('Hop "slow"', 1920, 1080, 1, 4, 24), m = new ae.MarkerValue('Contact');
  c.workAreaStart = 0.5; c.workAreaDuration = 2; c.time = 1; c.markerProperty.setValueAtTime(1.5, m); c.markerProperty.setValueAtTime(3.9, new ae.MarkerValue('later'));
  ae.app.project.activeItem = c;
  return c;
};

test('After Effects: the script is JavaScript from 1999, with brackets where ExtendScript needs them, and never runs a file', () => {
  const src = readFileSync(JSX, 'utf8');
  assert.doesNotMatch(src, /\beval\b|\bFunction\(|\$\.evalFile|\bSocket\b|system\.callSystem/);
  const r = spawnSync(process.execPath, ['--expose-internals', '-e', `const a = require('internal/deps/acorn/acorn/dist/acorn'), src = require('fs').readFileSync(0, 'utf8'), bad = [];
    const walk = (n) => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk);
      for (const k of ['left', 'right']) if (n.type === 'LogicalExpression' && n[k].type === 'LogicalExpression' && n[k].operator !== n.operator) bad.push(src.slice(n.start, n.end));
      if (n.type === 'ConditionalExpression' && [n.test, n.consequent, n.alternate].some((x) => x.type === 'ConditionalExpression')) bad.push(src.slice(n.start, n.end));
      for (const k in n) if (k !== 'type') walk(n[k]); };
    walk(a.parse(src, { ecmaVersion: 3, preserveParens: true })); console.log(JSON.stringify(bad));`], { input: src, encoding: 'utf8' });
  if (/Cannot find module/.test(r.stderr)) assert.doesNotMatch(src, /=>|\blet\b|\bconst\b|`/); else { assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(r.stdout), []); }
});

test('After Effects: frames and work areas through the render queue, and nothing of the project changes', () => {
  const { ae, review } = project(), comp = hop(ae), waiting = ae.queued(ae.comp('Waiting', 100, 100, 1, 1, 24));
  ae.start(true);
  assert.equal(ae.press('Add this frame'), ''); comp.time = 2; assert.equal(ae.press('Add this frame'), '');
  assert.equal(ae.press('Make the page'), '');
  const pictures = pageParts(join(review, 'ball-hop-r1.html'));
  for (let i = 0; i < 2; i++) assert.equal(ae.press('Add the work area'), '');
  assert.equal(ae.press('Make the page'), '');
  const clips = pageParts(join(review, 'ball-hop-r1.html'));
  assert.deepEqual(ae.log, ['1 of 1920x1080 at 24 from 1', '1 of 1920x1080 at 24 from 2', '48 of 960x540 at 24 from 0.5', '48 of 960x540 at 24 from 0.5'].map((x) => `render Hop "slow": ${x}, PNG-Sequenz`));
  assert.deepEqual([ae.items.map((x) => x.name), ae.queue.length, waiting.render], [['Hop "slow"', 'Waiting'], 1, true], 'the composition and the queue item it made are gone, what waited waits again');
  assert.equal(ae.settings['BetterArtifacts Review/template'], 'Meine Bilder', 'found by its format, whatever it is called');
  for (const p of [pictures, clips]) { assert.deepEqual(formatCheck(p.spec).errors, []); assert.ok(Object.values(p.files).every(isPng)); }
  assert.notEqual(pictures.files['today.png'], pictures.files['a.png']);
  assert.deepEqual(clips.spec.options[0].moments, [{ t: 1, label: 'Contact' }], 'a marker in the work area is a moment, one after it isn\'t');
  assert.equal(new Set(Object.values(clips.files)).size, 48);
  if (!py) return;
  // the same page as the shared page maker writes
  const same = JSON.parse(python('-c', `import sys, json
sys.path.insert(0, sys.argv[1])
from review_page import *
given = json.loads(sys.argv[2])
s, _ = sequence_review("Ball hop", "Ball hop", [dict(o, pictures=["x.png"] * 48) for o in given["shots"]], (960, 540))
p, _ = image_review("Ball hop", "Ball hop", [(o["label"], "x.png") for o in given["shots"]], size=(1920, 1080), summaries={}, fill=True)
css = s.pop("css")
print(json.dumps([s, p.pop("css") == css and css, p]))`, join(root, 'connect/apps'),
  JSON.stringify({ shots: clips.spec.options.map((o) => ({ label: o.label, summary: o.summary, fps: 24, moments: [[1, 'Contact']] })) })));
  assert.deepEqual(clips.spec, same[0]);
  assert.ok(clips.html.includes(`<style>\n${same[1]}\n</style>\n</head>`));
  assert.deepEqual({ ...pictures.spec, options: pictures.spec.options.map((o) => ({ ...o, summary: '' })) }, same[2]);
});

test('After Effects: the notes come back as markers and guide layers, and go again', () => {
  const { ae, at, review } = project(), comp = hop(ae);
  ae.start(false);
  for (const b of ['Add the work area', 'Add the work area', 'Make the page']) assert.equal(ae.press(b), '');
  const mark = (n, x) => ({ n, id: `m${n}`, meaning: 'change', label: '', ...x });
  const doc = (reviewer, x = {}) => ({ format: 'betterartifacts.feedback/1.3', review: 'ball-hop', round: 1, reviewer, stage: [960, 540], pick: 'a', overall: 'Nearly',
    options: { a: { label: 'Version 2', note: 'fine', marks: [mark(1, { kind: 'arrow', at: [0.25, 0.5], t: 1, meaning: 'dislike', label: '遅い "x" 🎬\nnext' }), mark(2, { kind: 'circle', at: [0.5, 0.5], span: [0.5, 1] }), mark(3, { kind: 'pin', at: [0.1, 0.1], t: 1, resolved: { by: 'Lee' } })] } },
    state: { marks: [{ id: 'm1', opt: 'a', kind: 'arrow', x1: 240, y1: 270, x2: 480, y2: 270 }, { id: 'm2', opt: 'a', kind: 'circle', x: 240, y: 135, w: 480, h: 270 }] }, ...x });
  const file = (name, d) => { const f = join(at, name); writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d)); return f; };
  const said = (f) => { ae.answer.files = f; return ae.press('Bring notes in…'); };
  const sam = file('sam.json', '\ufeff' + JSON.stringify(doc('Sam')));
  assert.equal(said([sam, file('lee.json', doc('Léa', { state: undefined, overall: '' }))]), '');
  assert.match(ae.said, /^9 notes from Sam, Léa\. 4 markers and 4 drawings/);
  const keys = () => Array.from({ length: comp.markerProperty.numKeys }, (_, i) => [Math.round(comp.markerProperty.keyTime(i + 1) * 24), comp.markerProperty.keyValue(i + 1).comment, comp.markerProperty.keyValue(i + 1).label]);
  // the work area starts at 0.5 s: frame 12. "Contact" has frame 36, where both #1 are, so they go to the two after it
  assert.deepEqual(keys(), [[24, 'Sam: Change (a#2)', 2], [25, 'Léa: Change (a#2)', 2], [36, 'Contact', 0], [37, 'Sam: 遅い "x" 🎬 next (a#1)', 1], [38, 'Léa: 遅い "x" 🎬 next (a#1)', 1], [94, 'later', 0]]);
  assert.equal(comp.markerProperty.keyValue(1).duration, 0.5);
  assert.equal(comp._layers.length, 4); assert.ok(comp._layers.every((l) => l.guideLayer));
  const arrow = comp._layers.find((l) => l.name.startsWith('Sam: 遅い')), paths = arrow.property('ADBE Root Vectors Group').property(1).property('ADBE Vectors Group').kids;
  assert.deepEqual([paths[0].property('ADBE Vector Shape').value.vertices, arrow.inPoint * 24, Math.round((arrow.outPoint - arrow.inPoint) * 24)].flat(9), [480, 540, 960, 540, 36, 1], 'in the composition\'s pixels, on its frame');
  assert.deepEqual([paths.length, ...paths[2].property('ADBE Vector Stroke Color').value], [3, 1, 0.231, 0.188, 1]);
  // a click goes there, Done takes it out, an answer is written
  const list = ae.controls.listbox[1], reply = ae.controls.edittext.at(-1);
  assert.deepEqual(list.items.slice(0, 3).map((x) => [x.text, x.subItems[0].text, x.subItems[1].text]), [['f24', 'Sam', 'Change: Change'], ['f24', 'Léa', 'Change: Change'], ['f36', 'Sam', 'Problem: 遅い "x" 🎬 next']]);
  list.selection = 2; assert.equal(comp.time, 1.5);
  ae.controls.Done.value = true; ae.press('Done'); assert.ok(!keys().some(([, c]) => c.includes('Sam: 遅い'))); assert.equal(comp._layers.length, 3);
  list.selection = list.items.findIndex((x, i) => i > 2 && x.subItems[0].text === 'Léa' && x.subItems[1].text.includes('遅い')); reply.text = 'Won\'t do, "style" 🎬'; reply.onChange();
  assert.equal(ae.press('Write replies'), '');
  const replies = readdirSync(join(review, 'replies')).sort().map((f) => JSON.parse(readFileSync(join(review, 'replies', f), 'utf8')));
  assert.deepEqual(replies.map((d) => d.replies), [{ 'a#1': { status: 'wontdo', text: '"style" 🎬' } }, { 'a#1': { status: 'done', text: 'Done.' } }]);
  for (const d of replies) assert.deepEqual(formatCheck(d).errors, []);
  // the next session has it all, and Remove takes out only what is ours
  const next = afterEffects({ script: JSX, project: join(at, 'Ball_hop v03.aep'), ...names }); next.start(true);
  assert.deepEqual([next.controls.listbox.map((l) => l.items.length), next.controls.edittext.slice(0, 2).map((x) => x.text)], [[2, 9], ['Ball hop', '2']]);
  assert.equal(ae.press('Remove all notes'), ''); assert.deepEqual([keys().map((k) => k[1]), comp._layers.length], [['Contact', 'later'], 0]);
  // files that aren't feedback
  for (const [d, re] of [['{', /b\.json is not a feedback file/], ['{"a":1} x', /not a feedback/], ['[]', /not a feedback/], [{ review: 'x', panels: [], options: {} }, /review itself/], [{ pages: [] }, /whole session/], [doc('Sam', { options: {}, overall: '' }), /no notes/]]) assert.match(said([file('b.json', d)]), re);
  assert.match(said([sam, file('b.json', doc('Bo', { round: 2 }))]), /different reviews or rounds/);
  ae.answer.files = null; assert.equal(ae.press('Bring notes in…'), '');
});

test('After Effects: it reads notes as the other connections do', { skip: noPy }, () => {
  const inside = project().ae.start(true), files = [join(root, 'engines/blender/tests/ball-hop-sam.feedback.json'), ...readdirSync(join(root, 'conformance/valid')).filter((f) => /^feedback-.*\.json$/.test(f)).map((f) => join(root, 'conformance/valid', f))];
  const shared = 'test/files/engine-notes', rounds = Object.values(JSON.parse(readFileSync(join(root, shared, 'expected.json'), 'utf8')).rounds), paths = (r) => r.files.map((f) => join(root, shared, f));
  const team = readdirSync(join(root, 'examples/team-review/feedback')).map((f) => join(root, 'examples/team-review/feedback', f)), sets = [...files.map((f) => [f]), team, ...rounds.filter((r) => !r.why).map(paths)];
  const want = JSON.parse(python('-c', `import sys, json
sys.path.insert(0, sys.argv[1])
from review_notes import *
def slim(n):
    s = n["shape"]
    s = s and {k: v for k, v in dict(s, kind="pin" if s["kind"] == "text" else s["kind"]).items() if k != "exact"}
    return dict({k: n[k] for k in ("doc", "ref", "option", "label", "who", "text", "title", "meaning", "times", "on", "resolved", "replies", "also")}, shape=s)
print(json.dumps([[slim(n) for n in notes_of(read_files(f))] for f in json.loads(sys.argv[2])]))`, join(root, 'connect/apps'), JSON.stringify(sets)));
  const round = (v) => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'number' ? +x.toFixed(9) : k === 'key' ? undefined : x)));
  const read = (list) => inside.oneRound(list.map((f) => inside.feedbackOf(inside.parseJson(readFileSync(f, 'utf8')), basename(f))));
  sets.forEach((list, i) => {
    assert.deepEqual(round(inside.notesOf(read(list))), round(want[i]), list.map((f) => basename(f)).join());
  });
  const why = (f) => { try { f(); return ''; } catch (e) { return e.message; } }, { whys, answers } = JSON.parse(readFileSync(join(root, shared, 'expected.json'), 'utf8'));
  for (const r of rounds.filter((x) => x.why && !/different reviews/.test(x.why))) assert.equal(why(() => read(paths(r))), r.why);
  for (const [text, w] of Object.entries(whys)) if (/^\{/.test(text)) assert.equal(why(() => inside.feedbackOf(inside.parseJson(text), 'x.json')), w);
  for (const [text, [open, done]] of Object.entries(answers)) assert.deepEqual(round([inside.answerOf(false, text) || {}, inside.answerOf(true, text)]), [open, done], text);
  const odd = { a: 'é "q" \\ / \n\t\u2028 🎬 <b>', n: [0, -1.5e-7, 1e21, true, false, null], e: [{}, [], ''], 'k "x"': 1 };
  assert.deepEqual(round(inside.parseJson(JSON.stringify(odd))), round(odd));
  for (const s of ['', '{a:1}', "{'a':1}", '[1,]', '{"a":1,}', '01', 'alert(1)', '"\\x"', '"', '[1 2]', '{"a"}', 'NaN', '['.repeat(200)]) assert.throws(() => inside.parseJson(s), /not JSON/, s);
  assert.equal(inside.parseJson('{"__proto__":{"x":1}}').x, undefined);
});

test('After Effects: what goes wrong is said in words, and leaves nothing behind', () => {
  const none = project({ project: null }); none.ae.start(true); assert.match(none.ae.press('Add this frame'), /Save the project first/);
  const { ae, review } = project({ templates: ['Verlustfrei'] }); hop(ae); ae.start(true);
  assert.match(ae.press('Make the page'), /nothing to send/);
  assert.match(ae.press('Add this frame'), /Edit > Templates > Output Module/); assert.deepEqual([ae.items.length, ae.queue.length, readdirSync(join(review, 'versions'))], [1, 0, []]);
  ae.app.project.activeItem = null; assert.match(ae.press('Add the work area'), /Open a composition/);
  const stop = project(); hop(stop.ae); stop.ae.start(true); stop.ae.renderStops = true;
  assert.match(stop.ae.press('Add the work area'), /made 2 of 48|stopped/); assert.deepEqual([stop.ae.items.length, readdirSync(join(stop.review, 'versions'))], [1, []]);
  const locked = project({ noWriting: true }); hop(locked.ae); locked.ae.start(true); assert.match(locked.ae.press('Add this frame'), /Allow Scripts To Write Files/);
  const jpg = project({ templates: ['Verlustfrei', 'JPEG-Folge'] }); hop(jpg.ae); jpg.ae.start(true); assert.equal(jpg.ae.press('Add this frame'), ''); assert.match(jpg.ae.log[0], /JPEG/);
  mkdirSync(review, { recursive: true }); writeFileSync(join(review, 'ball_hop.desk.json'), '{'); // half a file
  const half = afterEffects({ script: JSX, project: join(review, '../Ball_hop v02.aep'), ...names }); half.start(true); assert.match(half.press('Add this frame'), /can't be read\. Rename or remove it/);
  // 1000 frames are thinned to a page's 300, wide pixels become square ones
  const long = project(), c = long.ae.comp('Long', 720, 480, 1.5, 1000 / 25, 25); long.ae.app.project.activeItem = c; long.ae.start(true);
  assert.equal(long.ae.press('Add the work area'), ''); assert.deepEqual(long.ae.log, ['render Long: 250 of 960x427 at 6.25 from 0, PNG-Sequenz']);
});
