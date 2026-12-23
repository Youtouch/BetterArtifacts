// The art connections: notes as layers in a .psd, pictures in and out of Photoshop and Aseprite files, and the add-ons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exportNotes, connections, pixels, pageTemplate } from '../tools/connect.mjs';
import { encodePng, decodePng } from '../connect/png.mjs';
import { writePsd, readPsd } from '../connect/psd.mjs';
import { strokeFont, wrap } from '../connect/draw.mjs';
import { notesByPerson, layerName } from '../connect/layers.mjs';
import { reviewPictures } from '../connect/review-page.mjs';
import { buildArtAddons, stageKrita } from '../tools/art-addons.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const has = (cmd, ...a) => spawnSync(cmd, a.length ? a : ['--version']).status === 0;
const flat = (w, h, c) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < data.length; i += 4) data.set(c, i); return { width: w, height: h, data }; };
const at = (p, x, y) => [...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];
const app = async (way, id) => (await connections(way)).find((x) => x.id === id);
const mark = (o) => ({ opt: 'a', color: '#ff3b30', label: '', ...o });
const doc = (o = {}) => ({ review: 'pose', round: 2, title: 'Pose', reviewer: 'Sam', stage: [800, 400], pick: 'a',
  options: { a: { label: 'Wider', note: 'Close.\nLower arm?', marks: [
    { n: 1, id: 'm1', kind: 'arrow', meaning: 'dislike', label: 'too stiff, "bend" it', at: [0.1, 0.1] },
    { n: 2, id: 'm2', kind: 'pin', meaning: 'change', label: '腕を下げて 🙏', at: [0.5, 0.5], t: 1.2 },
    { n: 3, id: 'm3', kind: 'pin', meaning: 'like', label: 'settled', at: [0.9, 0.9], resolved: { by: 'Lee' } }] } },
  state: { marks: [mark({ id: 'm1', kind: 'arrow', x1: 80, y1: 40, x2: 400, y2: 200 }), mark({ id: 'm2', kind: 'pin', x: 400, y: 200, color: '#ffb020' })] }, ...o });

test('PNG: written and read back, and every kind of .png another program writes', async (t) => {
  const p = { width: 7, height: 5, data: Uint8ClampedArray.from({ length: 140 }, (_, i) => (i * 37) % 256) };
  assert.deepEqual(await decodePng(await encodePng(p)), p);
  const solid = flat(9, 3, [10, 20, 30, 255]);
  assert.deepEqual((await decodePng(await encodePng(solid))).data, solid.data);
  await assert.rejects(decodePng(Uint8Array.of(1, 2, 3)), /not a \.png/);
  const icon = await decodePng(new Uint8Array(readFileSync(join(root, 'engines/unreal/BetterArtifacts/Resources/Icon128.png'))));
  assert.deepEqual([icon.width, icon.height], [128, 128]);
  if (!has('convert', '-version')) return t.skip('no ImageMagick for the other kinds');
  const dir = mkdtempSync(join(tmpdir(), 'png-'));
  writeFileSync(join(dir, 'in.png'), await encodePng({ width: 23, height: 17, data: Uint8ClampedArray.from({ length: 23 * 17 * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 11) % 256)) }));
  for (const [name, args] of Object.entries({ gray: ['-colorspace', 'Gray', '-type', 'Grayscale'], bits: ['-colorspace', 'Gray', '-depth', '1', '-type', 'Bilevel'], pal: ['-colors', '9', '-type', 'Palette'], deep: ['-depth', '16'], lace: ['-interlace', 'PNG'] })) {
    execFileSync('convert', [join(dir, 'in.png'), ...args, join(dir, `${name}.png`)]);
    const want = execFileSync('convert', [join(dir, `${name}.png`), '-colorspace', 'sRGB', '-depth', '8', 'rgba:-']), got = await decodePng(new Uint8Array(readFileSync(join(dir, `${name}.png`))));
    const off = Math.max(...got.data.map((v, i) => Math.abs(v - want[i])));
    assert.ok(got.width === 23 && off <= 1, `${name}: off by ${off}`);
  }
});

test('words: a line fits its room, and the alphabet knows what it can write', () => {
  assert.ok(strokeFont.can('Près de l\'œil: "50%" → déjà, señor Müller… ok?'));
  assert.ok(!strokeFont.can('腕') && !strokeFont.can('🙏'));
  const lines = wrap(strokeFont, 'one two three four five six seven', 10, 60, 8);
  assert.ok(lines.length > 2 && lines.every((l) => strokeFont.wide(l, 10) <= 60));
  assert.equal(lines.join(' '), 'one two three four five six seven');
  assert.ok(wrap(strokeFont, 'word '.repeat(90), 10, 60, 3)[2].endsWith('…'));
  assert.ok(wrap(strokeFont, 'x'.repeat(50), 10, 40, 8).every((l) => strokeFont.wide(l, 10) <= 40));
});

test('.psd: layers, groups, names and pixels come back as they went in', () => {
  const layers = [{ name: 'Picture', x: 0, y: 0, ...flat(40, 30, [0, 0, 255, 255]) }, { name: 'Sam', open: true, children: [{ name: '腕を下げて 🙏', x: 5, y: 6, color: 'red', ...flat(8, 4, [255, 0, 0, 128]) }, { name: 'gone', hidden: true, x: 0, y: 0, ...flat(4, 4, [0, 255, 0, 255]) }] }];
  const file = writePsd({ width: 40, height: 30, layers }), back = readPsd(file);
  assert.deepEqual([back.width, back.height, back.layers.map((l) => l.name)], [40, 30, ['Picture', 'Sam']]);
  const [note, gone] = back.layers[1].children;
  assert.equal(note.name, '腕を下げて 🙏');
  assert.deepEqual([note.x, note.y, note.width, note.height, gone.hidden, note.hidden], [5, 6, 8, 4, true, false]);
  assert.deepEqual(at(note, 0, 0), [255, 0, 0, 128]);
  assert.deepEqual(at(back.merged, 6, 7), [128, 0, 127, 255]);
  assert.deepEqual(at(back.merged, 30, 20), [0, 0, 255, 255]);
  const clear = readPsd(writePsd({ width: 40, height: 30, layers: layers.slice(1) }));
  assert.deepEqual(at(clear.merged, 6, 7).map((v) => Math.round(v / 3)), [255, 0, 0, 128].map((v) => Math.round(v / 3)), 'a clear background stays clear');
  assert.equal(at(clear.merged, 30, 20)[3], 0);
  assert.throws(() => writePsd({ width: 40000, height: 10, layers: [] }), /30000/);
});

test('notes as layers: what was drawn, where, whose, and in the words they wrote', async () => {
  const psd = await app('to', 'psd'), files = [{ name: 'pose.png', bytes: await encodePng(flat(1600, 800, [40, 40, 60, 255])) }];
  const ready = await psd.prepare({ docs: [doc()], files, picture: pixels }), r = exportNotes(psd, [doc()], { ready }), p = readPsd(r.bytes);
  assert.equal(r.file, 'pose-r2-notes.psd');
  assert.deepEqual([p.width, p.height, p.layers.map((l) => l.name)], [1600, 800, ['Wider', 'Sam']]);
  assert.deepEqual(p.layers[1].children.map((l) => l.name), ['Note: Close. Lower arm?', '2 change at 1.2 s: 腕を下げて 🙏', '1 dislike: too stiff, "bend" it'], 'the first note on top, a settled one left out');
  const arrow = p.layers[1].children[2];
  assert.deepEqual(at(p.merged, 480, 240), [255, 59, 48, 255], 'halfway along the arrow, at twice the page\'s size');
  assert.ok(arrow.x < 160 && arrow.x + arrow.width > 795 && arrow.y + arrow.height > 395);
  assert.match(r.say.join(' '), /a#2: these words are in the layers' names only/);
  const none = exportNotes(psd, [doc()], {}), q = readPsd(none.bytes);
  assert.deepEqual([q.width, q.height, q.layers.length], [1600, 800, 1]);
  assert.match(none.say.join(' '), /clear background/);
  assert.equal(readPsd(exportNotes(psd, [doc()], { options: { words: 'no' } }).bytes).layers[0].children.length, 3, 'without words on the picture they are still in the names');
});

test('notes as layers: several people, several options, files with no session, tiny pictures, long names', async () => {
  const psd = await app('to', 'psd'), lee = doc({ reviewer: 'Lee', state: undefined });
  lee.options.today = { label: 'Today', marks: [{ n: 1, kind: 'circle', meaning: 'change', label: 'x'.repeat(400), at: [0.5, 0.5], also: { options: ['a'] } }] };
  const p = readPsd(exportNotes(psd, [doc(), lee], {}).bytes);
  assert.deepEqual(p.layers.map((l) => [l.name, l.hidden]), [['today: Today', true], ['a: Wider (picked)', false]]);
  assert.deepEqual(p.layers[1].children.map((g) => g.name), ['Lee', 'Sam']);
  const names = p.layers[1].children[0].children.map((l) => l.name);
  assert.ok(names.some((n) => n.startsWith('Ltoday1 change: xxx') && n.length === 250 && n.endsWith('…')), 'the note placed on both options is on both');
  assert.ok(names.some((n) => n.startsWith('L1 dislike')), 'a file with no session has pins at the spots');
  const nobody = exportNotes(psd, [doc({ reviewer: undefined, pick: undefined })], {});
  assert.equal(readPsd(nobody.bytes).layers[0].name, 'Notes');
  const ready = await reviewPictures({ docs: [doc()], files: [{ name: 'i.png', bytes: await encodePng(flat(32, 16, [9, 9, 9, 255])) }], picture: pixels });
  assert.match(exportNotes(psd, [doc()], { ready }).say.join(' '), /too small to write on/);
  assert.throws(() => exportNotes(psd, [doc({ options: { a: { label: 'A', rating: 3 } } })], {}), /nothing here asks for a change|no notes here/);
  const team = readdirSync(join(root, 'examples/team-review/feedback')).map((f) => JSON.parse(readFileSync(join(root, 'examples/team-review/feedback', f), 'utf8')));
  assert.deepEqual(notesByPerson(team, 'b', { overall: false }).map((x) => x.name).sort(), ['Ana', 'Lee', 'Sam']);
});

test('the review page brings each option\'s picture and the exact spots', async () => {
  const png = async (c) => `data:image/png;base64,${Buffer.from(await encodePng(flat(800, 400, c))).toString('base64')}`;
  const page = async (cfg, files) => ({ name: 'pose.html', bytes: new TextEncoder().encode(pageTemplate().replace('/*RK-CONFIG*/', () => JSON.stringify(cfg)).replace('/*RK-FILES*/', () => JSON.stringify(files))) });
  const base = { review: 'pose', stage: { width: 800, height: 400 } }, files = { 't.png': await png([1, 1, 1, 255]), 'a.png': await png([2, 2, 2, 255]) };
  const full = await reviewPictures({ docs: [doc()], picture: pixels, files: [await page({ ...base, options: [{ id: 'today', media: { type: 'image', src: 't.png' } }, { id: 'a', media: { type: 'image', src: 'a.png' } }] }, files)] });
  assert.deepEqual([full.pictures.a.rect, at(full.pictures.a.image, 0, 0)], [[0, 0, 800, 400], [2, 2, 2, 255]]);
  const panel = await reviewPictures({ docs: [doc()], picture: pixels, files: [await page({ ...base, tokens: { shot: 'image =t.png ?The shot' }, panels: [{ image: '{shot}' }], options: [{ id: 'today' }, { id: 'a', tokens: { shot: 'a.png' } }, { id: 'b', extends: 'a' }] }, files)] });
  assert.deepEqual(panel.pictures.today.rect, [40, 20, 720, 360], 'inside the panels\' margin');
  assert.equal(panel.pictures.b.image, panel.pictures.a.image);
  const drawn = await reviewPictures({ docs: [doc()], picture: pixels, files: [await page({ ...base, panels: [{ html: '<b>hi</b>' }], options: [{ id: 'today' }, { id: 'a' }] }, {})] });
  assert.match(drawn.say.join(' '), /add a screenshot/);
  await assert.rejects(reviewPictures({ docs: [doc({ review: 'other' })], picture: pixels, files: [await page({ ...base, options: [] }, {})] }), /another review/);
  await assert.rejects(reviewPictures({ docs: [doc()], picture: pixels, files: [{ name: 'a.jpg', bytes: Uint8Array.of(255, 216) }] }), /reads \.png/);
});

test('Krita: the plugin\'s zip, and its notes the same as the .psd\'s', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'krita-')), plugin = stageKrita(join(dir, 'krita'));
  for (const f of ['betterartifacts.desktop', 'betterartifacts/__init__.py', 'betterartifacts/docker.py', 'betterartifacts/review_page.py', 'betterartifacts/template.html', 'betterartifacts/Manual.html', 'betterartifacts/LICENSE.txt']) assert.ok(readFileSync(join(plugin, f)).length > 100, f);
  if (has('zip', '-v') && has('unzip', '-v')) {
    const [file] = buildArtAddons({ out: join(dir, 'dist') }), list = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n');
    assert.ok(list.includes('betterartifacts/') && list.includes('betterartifacts.desktop'), 'Krita\'s importer looks for the folder\'s own entry');
  }
  const py = ['python3', 'python'].find((p) => has(p));
  if (!py) return t.skip('no Python');
  const lee = doc({ reviewer: 'Lee', state: undefined, overall: 'Nearly' });
  lee.options.b = { label: 'B', marks: [{ n: 1, kind: 'span', span: [1, 2], meaning: 'idea', label: '', also: { options: ['a'] } }, { n: 2, kind: 'pin', at: ['x', null] }] };
  writeFileSync(join(dir, 'sam.json'), JSON.stringify(doc())); writeFileSync(join(dir, 'lee.json'), JSON.stringify(lee));
  const code = `import sys, json; sys.path.insert(0, sys.argv[1])
import importlib.util
s = importlib.util.spec_from_file_location("notes", sys.argv[1] + "/betterartifacts/notes.py"); n = importlib.util.module_from_spec(s); s.loader.exec_module(n)
docs = [n.load(p) for p in sys.argv[2:]]
print(json.dumps([[[name, [[n.layer_name(m), m["kind"]] for m in marks]] for name, marks in n.people(docs, "a")], n.options_with_notes(docs)[0]]))
try: n.load(sys.argv[1] + "/betterartifacts/template.html")
except ValueError as e: print(e)`;
  const [json, said] = execFileSync(py, ['-B', '-c', code, plugin, join(dir, 'sam.json'), join(dir, 'lee.json')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf8' } }).trim().split('\n');
  const [people, options] = JSON.parse(json), js = notesByPerson([doc(), lee], 'a');
  assert.deepEqual(options, ['a', 'b']);
  assert.deepEqual(people, js.map(({ name, marks }) => [name, marks.map((m) => [layerName(m), m.kind])]));
  assert.match(said, /not a feedback file/);
});
