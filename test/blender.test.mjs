// The Blender add-on without Blender: the zip, its manifest, that every file is Python, and the parts that don't need bpy
// (the page builders and the notes reader in connect/apps). In a real Blender: engines/blender/tests/run.py, run by
// .github/workflows/blender.yml.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildBlender, BLENDER_ADDON } from '../tools/blender-addon.mjs';
import { listFiles, copyrightLine } from '../tools/engines.mjs';
import { kitVersion } from '../tools/version.mjs';
import { check as formatCheck } from '../tools/format.mjs';
import { packGltfBytes } from '../tools/gltf-pack.mjs';
import { packGltf } from '../tools/gltf.mjs';
import { timedNotes } from '../connect/notes.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'blender-'));
const py = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 7))']).status === 0);
const noPy = !py && 'no Python 3.7 or newer';
const run = (code, ...args) => execFileSync(py, ['-c', `import sys, json, os; sys.path.insert(0, ${JSON.stringify(join(root, 'connect/apps'))})\n${code}`, ...args], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' }, maxBuffer: 1e8 });
const SAM = join(root, 'engines/blender/tests/ball-hop-sam.feedback.json'); // saved by a page the add-on made, in a browser
const pic = join(root, 'engines/unreal/BetterArtifacts/Resources/Icon128.png');

test('Blender: the zip has the add-on, the page maker, the empty page and the licence, at the kit version', () => {
  const stage = buildBlender({ out: dir, zip: false }), files = listFiles(stage), v = kitVersion();
  const own = readdirSync(BLENDER_ADDON).filter((f) => f !== '__pycache__');
  assert.deepEqual(files, [...own, 'LICENSE.txt', 'NOTICE.txt', 'README.md', 'review_notes.py', 'review_page.py', 'template.html'].sort());
  const read = (f) => readFileSync(join(stage, f), 'utf8'), init = read('__init__.py');
  assert.match(init, new RegExp(`"version": \\(${v.split('.').join(', ')}\\),`));
  for (const slot of ['RK-TITLE', '/*RK-CONFIG*/', '/*RK-FILES*/']) assert.equal(read('template.html').split(slot).length, 2, slot);
  assert.ok(read('LICENSE.txt').startsWith(copyrightLine()));
  for (const [, m] of init.matchAll(/from \. import ([^#\n]+)/g)) for (const f of m.split(',')) assert.ok(files.includes(`${f.trim()}.py`), f);
  for (const f of files.filter((x) => x.endsWith('.py'))) assert.doesNotMatch(read(f), /^\s*(import|from)\s+(urllib|requests|socket|http|ssl|subprocess)\b/m, `${f} uses no network`);
  if (spawnSync('zip', ['-v']).status === 0) {
    const zip = buildBlender({ out: dir });
    assert.ok(zip.endsWith(`betterartifacts-blender-${v}.zip`));
    if (py) assert.deepEqual(run('import zipfile; print("\\n".join(sorted(n for n in zipfile.ZipFile(sys.argv[1]).namelist() if not n.endswith("/"))))', zip).trim().split(/\r?\n/), files.map((f) => `betterartifacts/${f}`).sort());
  }
});

test('Blender: the manifest keeps the rules of the extensions platform', () => { // docs.blender.org/manual/en/latest/advanced/extensions/getting_started.html
  const t = readFileSync(join(buildBlender({ out: dir, zip: false }), 'blender_manifest.toml'), 'utf8'), get = (k) => new RegExp(`^${k} = "([^"]*)"$`, 'm').exec(t)?.[1];
  assert.equal(get('schema_version'), '1.0.0'); assert.equal(get('id'), 'betterartifacts'); assert.equal(get('type'), 'add-on');
  assert.equal(get('version'), kitVersion()); assert.equal(get('blender_version_min'), '4.2.0');
  for (const k of ['name', 'maintainer']) assert.ok(get(k), k);
  for (const k of ['tagline', 'files']) { assert.ok(get(k).length <= 64, k); assert.doesNotMatch(get(k), /[.!?]$/, `${k} ends without punctuation`); }
  assert.match(t, /^license = \["SPDX:Apache-2\.0"\]$/m);
  assert.doesNotMatch(t, /^(network|clipboard|camera|microphone) =/m, 'it asks for files and nothing else');
});

test('Blender: every file is Python that 3.10 (Blender 4.0) can read', { skip: noPy }, () => {
  const stage = buildBlender({ out: dir, zip: false }), files = [...listFiles(stage).filter((f) => f.endsWith('.py')).map((f) => join(stage, f)), join(root, 'engines/blender/tests/run.py')];
  run('import ast\nfor f in sys.argv[1:]:\n    ast.parse(open(f, encoding="utf-8").read(), f, feature_version=(3, 10))', ...files);
  run('import ast\nfor f in sys.argv[1:]:\n    ast.parse(open(f, encoding="utf-8").read(), f, feature_version=(3, 7))', join(root, 'connect/apps/review_page.py'), join(root, 'connect/apps/review_notes.py'));
});

test('image sequences: a page any app can make, on one clock, with moments that land on their frame', { skip: noPy }, () => {
  const out = JSON.parse(run(`from review_page import *
p = sys.argv[1]
spec, files = sequence_review("Hop", "Hop </style>", [{"label": "Today", "pictures": [p] * 48, "fps": 24, "moments": [(i / 24.0, str(i)) for i in range(48)]},
  {"label": "跳", "pictures": [p] * 30, "fps": 24000 / 1001.0}], (320, 180), "Heavy?")
html = page_html("<title>RK-TITLE</title></head>/*RK-CONFIG*/ /*RK-FILES*/", spec, dict(list(files.items())[:1]))
bad = []
for shots in ([], [{"label": "x", "pictures": [], "fps": 24}], [{"label": "x", "pictures": [p] * 301, "fps": 24}]):
    try: sequence_review("a", "a", shots, (1, 1))
    except ValueError as e: bad.append(str(e))
print(json.dumps({"spec": spec, "files": sorted(files), "html": html, "bad": bad, "ids": option_ids(30)[-4:]}))`, pic));
  assert.deepEqual(formatCheck(out.spec).errors, []);
  assert.equal(out.spec.loop, 2); assert.equal(out.files.length, 78);
  assert.deepEqual(out.spec.data.frames.a[29], 'a/0029.png');
  out.spec.options[0].moments.forEach((m, i) => assert.equal(Math.floor(m.t * 24 + 1e-6), i, `moment ${i}`)); // as the kit's sprite panel counts
  assert.equal(out.spec.options[1].tokens['shot-fps'], 23.977);
  assert.match(out.html, /<style>\n\.rk-panels[^<]*<\/style>\n<\/head>\{/); assert.doesNotMatch(out.html, /"css"/);
  assert.match(out.html, /<title>Hop &lt;\/style&gt;<\/title>/);
  assert.equal(out.bad.length, 3); assert.match(out.bad[2], /300 is the most/);
  assert.deepEqual(out.ids, ['z', 'a2', 'b2', 'c2']);
});

test('models: a .glb goes in the page without what the page does not draw', { skip: noPy }, () => {
  const glb = join(dir, 'hero.glb'), slim = join(dir, 'slim.glb');
  writeFileSync(glb, Buffer.from(packGltf(join(root, 'examples/hero-walk/models/character.glb')).data.split(',')[1], 'base64')); // its picture inside
  const out = JSON.parse(run(`from review_page import *
raw = open(sys.argv[1], "rb").read()
small = slim_glb(raw)
open(sys.argv[2], "wb").write(small)
spec, files = model_review("Hero", "Hero", [("Today", sys.argv[1]), ("B", sys.argv[2])])
errs = []
for b in (b"nope", raw[:20] + raw[20:].replace(b'"scenes"', b'"extensionsRequired":["KHR_draco_mesh_compression"],"scenes"', 1)):
    try: slim_glb(b)
    except ValueError as e: errs.append(str(e))
print(json.dumps({"spec": spec, "small": len(small), "raw": len(raw), "errs": errs}))`, glb, slim));
  const a = packGltfBytes(readFileSync(glb)), b = packGltfBytes(readFileSync(slim));
  for (const k of ['triangles', 'clips', 'materials', 'pictures']) assert.deepEqual(b[k], a[k], k);
  assert.ok(out.small <= out.raw + 64);
  assert.ok(out.spec.data.models.today.startsWith('data:model/gltf-binary;base64,Z2xURg'));
  assert.deepEqual(formatCheck(out.spec).errors, []);
  assert.match(out.errs[0], /not a \.glb/);
});

test('the notes reader: a page\'s own file with its drawings, and every file the format allows', { skip: noPy }, () => {
  const all = readdirSync(join(root, 'conformance/valid')).filter((f) => /^feedback-.*\.json$/.test(f)).map((f) => join(root, 'conformance/valid', f));
  const out = JSON.parse(run(`from review_notes import *
print(json.dumps({"sam": notes_of(read_files([sys.argv[1]])), "all": {f: notes_of(read_files([f])) for f in sys.argv[2:]}}))`, SAM, ...all));
  assert.deepEqual(out.sam.map((n) => [n.ref, n.shape.kind, n.shape.exact, n.meaning]), [['a#1', 'pen', true, 'dislike'], ['a#2', 'circle', true, 'change'], ['a#3', 'arrow', true, 'idea'], ['a#4', 'pin', true, 'like'], ['a#5', 'box', true, 'change'], ['a#6', 'text', true, 'dislike']]);
  assert.deepEqual(out.sam[0].times, [[0.79, null]]);
  assert.ok(Math.abs(out.sam[3].shape.points[0][0] - 0.1) < 0.01 && Math.abs(out.sam[3].shape.points[0][1] - 0.85) < 0.01, 'the pin is where it was put');
  // the same moments as the other connections find
  for (const f of all) {
    let d = JSON.parse(readFileSync(f, 'utf8')); d = d.options ? d : d.data;
    const mine = out.all[f].filter((n) => !n.resolved).flatMap((n) => n.times.map((t) => `${n.ref} ${t[0]} ${t[1] ?? ''}`)).sort();
    assert.deepEqual(mine, timedNotes([d]).map((x) => `${x.ref} ${x.t} ${x.end ?? ''}`).sort(), f);
  }
});

test('the notes reader: several people, their talk, odd files, and the replies', { skip: noPy }, () => {
  const w = (name, d) => { const f = join(dir, name); writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d)); return f; };
  const mark = (n, x) => ({ n, id: `m${n}`, kind: 'pin', on: [], meaning: 'change', ...x }), doc = (reviewer, marks, x = {}) => ({ review: 'hop', round: 2, reviewer, options: { a: { label: 'A', marks } }, ...x });
  const sam = w('sam.json', doc('Sam', [mark(1, { label: 'Line one\n"two" 🎬', t: 1 }), mark(2, { at: [0.2, 0.3], kind: 'circle' }), mark(3, { at: [2] })], { overall: ' ', lastRound: { 'b#1': { ok: false, text: 'still slow' }, 'b#2': { ok: true } } }));
  const lee = w('lee.json', doc('Léa', [mark(1, { label: 'mine' })], { team: [{ on: 'Sam:a#1', id: 'm1', replies: [{ text: 'agree' }] }, { on: 'Sam:a#2', resolved: { done: true, at: '1' } }, { on: 'Sam:a#2', resolved: { done: false, at: '2' } }] }));
  const out = JSON.parse(run(`from review_notes import *
docs = read_files(sys.argv[1:4])
notes = notes_of(docs)
said = {(0, "a#1"): answer_of(True, ""), (1, "a#1"): answer_of(False, "Won't do: it is the style"), (0, "last:b#1"): answer_of(True, "x")}
errs = []
for f in sys.argv[4:]:
    try: read_files([f] if "," not in f else f.split(","))
    except ValueError as e: errs.append(str(e))
print(json.dumps({"n": notes, "docs": len(docs), "replies": reply_docs(docs, said), "none": [answer_of(False, " "), answer_of(False, "Sure?")], "errs": errs}))`,
  sam, lee, sam, w('broken.json', '{'), w('list.json', '[]'), w('review.json', { review: 'x', panels: [], options: [] }), w('session.json', { pages: [] }), `${sam},${w('other.json', { review: 'z', options: {} })}`, join(dir, 'gone.json')));
  assert.equal(out.docs, 2, 'the same file twice is one');
  const n = out.n.find((x) => x.doc === 0 && x.ref === 'a#1');
  assert.equal(n.text, 'Line one "two" 🎬'); assert.deepEqual(n.replies, [['Léa', 'agree']]);
  const c = out.n.find((x) => x.doc === 0 && x.ref === 'a#2');
  assert.equal(c.resolved, false, 'opened again last'); assert.deepEqual(c.shape, { kind: 'pin', points: [[0.2, 0.3]], exact: false }, 'its drawing is not in the file');
  assert.equal(out.n.find((x) => x.ref === 'a#3').shape, null);
  assert.match(out.n.find((x) => x.ref === 'last:b#1').text, /still slow/); assert.ok(!out.n.some((x) => x.ref === 'overall'));
  assert.deepEqual(out.replies.map(([f]) => f), ['hop-r2-sam.reply.json', 'hop-r2-léa.reply.json']);
  assert.deepEqual(out.replies[0][1].replies, { 'a#1': { status: 'done', text: 'Done.' } });
  assert.deepEqual(out.replies[1][1].replies, { 'a#1': { status: 'wontdo', text: 'it is the style' } });
  for (const [, d] of out.replies) assert.deepEqual(formatCheck(d).errors, []);
  assert.deepEqual(out.none, [null, { status: 'question', text: 'Sure?' }]);
  [/broken\.json is not a feedback file/, /list\.json is not/, /is the review itself/, /whole session/, /different reviews/, /can't be read/].forEach((re, i) => assert.match(out.errs[i], re));
});
