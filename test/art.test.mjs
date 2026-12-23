// The art connections: notes as layers in a .psd, pictures in and out of Photoshop and Aseprite files, and the add-ons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { readAse, playOrder } from '../connect/ase.mjs';
import { asOrder } from '../connect/from/aseprite.mjs';
import { check as formatCheck } from '../tools/format.mjs';
import { exportNotes, connections, pixels, pageTemplate } from '../tools/connect.mjs';
import { encodePng, decodePng } from '../connect/png.mjs';
import { writePsd, readPsd, openPsd } from '../connect/psd.mjs';
import { strokeFont, wrap, paint } from '../connect/draw.mjs';
import { notesByPerson, layerName } from '../connect/layers.mjs';
import { reviewPictures, shownPictures } from '../connect/review-page.mjs';
import { buildArtAddons, stageKrita, stageAseprite, stagePhotoshop } from '../tools/art-addons.mjs';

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
  assert.deepEqual(shownPictures({ ...base, panels: [{ image: 'x.png' }], options: [{ id: 'today' }] }, true).today.area, [0, 0, 800, 400], 'a page whose style takes the margin off');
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
sys.path.insert(0, sys.argv[1] + "/betterartifacts")
from review_notes import read_files
docs = read_files(sys.argv[2:])
print(json.dumps([[[name, [[n.layer_name(m), m["kind"]] for m in marks]] for name, marks in n.people(docs, "a")], n.options_with_notes(docs)[0]]))
try: read_files([sys.argv[1] + "/betterartifacts/template.html"])
except ValueError as e: print(e)`;
  const [json, said] = execFileSync(py, ['-B', '-c', code, plugin, join(dir, 'sam.json'), join(dir, 'lee.json')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf8' } }).trim().split('\n');
  const [people, options] = JSON.parse(json), js = notesByPerson([doc(), lee], 'a');
  assert.deepEqual(options, ['a', 'b']);
  assert.deepEqual(people, js.map(({ name, marks }) => [name, marks.map((m) => [layerName(m), m.kind])]));
  assert.match(said, /not a feedback file/);
});

const sample = (f) => new Uint8Array(readFileSync(join(root, 'test/files/art', f)));
const near = (a, b, most = 1) => { assert.equal(a.length, b.length); let off = 0; for (let i = 0; i < a.length; i += 4) { off = Math.max(off, Math.abs(a[i + 3] - b[i + 3])); if (b[i + 3]) for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs(a[i + c] - b[i + c])); } assert.ok(off <= most, `off by ${off}`); };
const pageParts = (html) => { const json = (id) => JSON.parse(new RegExp(`id="${id}">\\n([\\s\\S]*?)\\n</script>`).exec(html)[1]); return { spec: json('rk-config'), files: json('rk-files') }; };

test('Aseprite files: every frame as Aseprite itself exports it', async () => {
  const tags = await readAse(sample('layers_and_tags.aseprite'));
  assert.deepEqual([tags.width, tags.height, tags.frames.map((f) => f.ms)], [16, 16, [100, 100, 100, 100]]);
  assert.deepEqual(tags.tags.map((t) => [t.name, t.from, t.to, t.way]), [['T1', 0, 1, 'forward'], ['T3', 1, 3, 'forward'], ['T2', 3, 3, 'forward']]);
  for (const [name, n, digits] of [['layers_and_tags', 4], ['linked_cels', 3], ['transparency', 2]]) {
    const s = await readAse(sample(`${name}.aseprite`));
    assert.equal(s.frames.length, n, name);
    for (let i = 0; i < n; i++) near(s.frames[i].data, (await decodePng(sample(`${name}_0${i + 1}.png`))).data);
  }
  near((await readAse(sample('tilemap_indexed.aseprite'))).frames[0].data, (await decodePng(sample('tilemap_indexed.png'))).data);
  assert.deepEqual(['forward', 'reverse', 'pingpong', 'pingpong_reverse'].map((way) => playOrder({ from: 2, to: 5, way }).join('')), ['2345', '5432', '234543', '543234']);
  await assert.rejects(readAse(sample('hidden-groups.psd')), /not an Aseprite file/);
  await assert.rejects(readAse(sample('linked_cels.aseprite').slice(0, 700)), /damaged or cut short/);
});

test('Aseprite into a review: tags or files, their timing, one frame size', async () => {
  assert.deepEqual(asOrder([0, 1, 2], [100, 100, 200]), { fps: 10, off: 0, order: [0, 1, 2, 2] });
  assert.deepEqual(asOrder([0, 1], [83, 83]).fps, 12);
  assert.deepEqual(asOrder([0], [2500]), { fps: 2, off: 0, order: [0, 0, 0, 0, 0] });
  const from = await app('from', 'aseprite'), one = [{ name: 'Slime.aseprite', bytes: sample('layers_and_tags.aseprite') }];
  const r = await from.read({ files: one, options: { tag: '' } }), spec = JSON.parse(r.files[0].text);
  assert.deepEqual(spec.options.map((o) => [o.id, o.label, o.tokens['sprite-order'], o.tokens['sprite-fps']]), [['today', 'T1', '0 1', 10], ['a', 'T3', '1 2 3', 10], ['b', 'T2', '3', 10]]);
  assert.deepEqual(r.files.map((f) => f.name), ['review.json', 'sprites/today.png'], 'tags of one file share its sheet');
  assert.deepEqual(formatCheck(spec).errors, []);
  const sheet = await decodePng(r.files[1].bytes);
  assert.deepEqual([sheet.width, sheet.height, spec.panels[0].frame], [64, 16, '16x16']);
  const two = await from.read({ files: [...one, { name: 'tiles.ase', bytes: sample('tilemap_indexed.aseprite') }], options: {} }), s2 = JSON.parse(two.files[0].text);
  assert.deepEqual([s2.options.map((o) => o.label), s2.panels[0].frame, two.files.length], [['Slime', 'tiles'], '32x32', 3]);
  assert.match(two.say.join(' '), /different sizes/);
  await assert.rejects(from.read({ files: one, options: { tag: 'run' } }), /no tag "run" in Slime; there is T1, T3, T2/);
  assert.equal(JSON.parse((await from.read({ files: one, options: { tag: 't3' } })).files[0].text).options.length, 1);
});

test('Photoshop files: what Photoshop saved, whole or a group at a time', async () => {
  const p = readPsd(sample('hidden-groups.psd'));
  assert.deepEqual([p.width, p.height, p.real, p.layers.map((l) => [l.name, !!l.children])], [100, 200, true, [['Background', false], ['Group 1', true], ['Group 2', true]]]);
  const { render } = await import('../connect/from/psd.mjs'), m = readPsd(sample('masks3.psd')), odd = new Set();
  near(render(m.layers, m.width, m.height, odd), m.merged.data, 3);
  assert.equal(odd.size, 0, 'a group\'s own mask is followed');
  const from = await app('from', 'psd'), one = [{ name: 'Key art.psd', bytes: sample('hidden-groups.psd') }];
  const whole = await from.read({ files: [...one, { name: 'Key art.psd', bytes: sample('masks3.psd') }], options: { compare: 'files' } }), spec = JSON.parse(whole.files[0].text);
  assert.deepEqual([spec.options.map((o) => o.label), spec.stage, spec.review], [['Key art', 'Key art (2)'], { width: 100, height: 200 }, 'key-art']);
  assert.deepEqual(formatCheck(spec).errors, []);
  const groups = await from.read({ files: one, options: { compare: 'groups' } });
  assert.deepEqual(JSON.parse(groups.files[0].text).options.map((o) => o.label), p.layers.filter((l) => l.children).map((l) => l.name));
  assert.notDeepEqual(groups.files[1].bytes, groups.files[2].bytes);
  await assert.rejects(from.read({ files: [{ name: 'a.psd', bytes: writePsd({ width: 2, height: 2, layers: [] }) }], options: { compare: 'groups' } }), /no groups at the top/);
  assert.throws(() => readPsd(sample('masks3.psd').slice(0, 9000)), /damaged or cut short/);
  const bits = sample('masks3.psd'); bits[23] = 32;
  await assert.rejects(from.read({ files: [{ name: 'light.psd', bytes: bits }] }), /light\.psd: 32 bits a channel.*8 Bits\/Channel/);
  // 16 bits a channel: Photoshop zips the layers and puts them in a block of their own
  const deep = await openPsd(sample('deep.psd')), zipped = new Map(); readPsd(sample('deep.psd'), { zipped });
  assert.ok(zipped.size, 'zipped layers'); assert.throws(() => readPsd(sample('deep.psd')), /packed in a way/);
  assert.deepEqual(deep.layers.map((l) => [l.name, l.x, l.y, l.width, l.height]), [['Background', 0, 0, 5, 5], ['Background copy', 0, 0, 5, 5], ['Background copy 2', 4, 1, 1, 3]]);
  near(render(deep.layers, 5, 5, odd), deep.merged.data, 1);
  assert.equal(readPsd(sample('deep.psd'), { layers: false }).merged.data.length, 100);
});

test('the Aseprite extension, run by Lua with a stand-in for the app', (t) => {
  const dir = stageAseprite(join(mkdtempSync(join(tmpdir(), 'ase-')), 'x'));
  const pack = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.match(pack.version, /^\d+\.\d+\.\d+$/); assert.equal(pack.contributes.scripts[0].path, './review.lua');
  const lua = ['lua5.4', 'lua5.3', 'lua'].find((x) => has(x, '-v'));
  if (!lua) return t.skip('no Lua');
  const run = (what) => { const out = join(dir, `${what}.html`), said = execFileSync(lua, [join(root, 'test/files/art/fake-aseprite.lua'), join(dir, 'review.lua'), dir, out, what], { encoding: 'utf8' }); return { said, ...pageParts(readFileSync(out, 'utf8')) }; };
  const tags = run('tags');
  assert.match(tags.said, /group file_export/); assert.match(tags.said, /launch url .*tags\.html/);
  assert.deepEqual(tags.spec.options.map((o) => [o.id, o.label, o.tokens['sprite-fps'], o.tokens['sprite-order']]), [['today', 'Hop "up" </script>', 20, '0 0 1 1 2 2 2 2 3'], ['a', '戻る', 10, '0 1 2 2 1'], ['b', 'back', 20, '3 2 2 2 2 1 1']]);
  assert.deepEqual(formatCheck(tags.spec).errors, []);
  const sheet = (f) => Buffer.from(f.split(',')[1], 'base64').toString('latin1').slice(4);
  assert.equal(sheet(tags.files['sheet-1.png']), '192x32 /art/slime.aseprite@1 0,0;/art/slime.aseprite@2 48,0;/art/slime.aseprite@3 96,0;/art/slime.aseprite@4 144,0');
  const open = run('open');
  assert.equal(open.spec.options.length, 2);
  assert.equal(sheet(open.files['sheet-2.png']), '96x32 @1 16,16;@2 64,16', 'a smaller sprite stands on the same line');
  assert.equal(run('alone').spec.view, 'single');
});

test('the Photoshop script: ES3, and the page it writes, with a stand-in for Photoshop', () => {
  const dir = join(stagePhotoshop(join(mkdtempSync(join(tmpdir(), 'ps-')), 'x')), 'BetterArtifacts for Photoshop'), src = readFileSync(join(dir, 'Review page.jsx'), 'utf8').replace(/^#target.*$/m, '');
  const es3 = spawnSync(process.execPath, ['--expose-internals', '-e', "const a = require('internal/deps/acorn/acorn/dist/acorn'); a.parse(require('fs').readFileSync(0, 'utf8'), { ecmaVersion: 3 }); console.log('ok')"], { input: src, encoding: 'utf8' });
  if (/Cannot find module/.test(es3.stderr)) assert.doesNotMatch(src, /=>|\blet\b|\bconst\b|`/); else assert.match(es3.stdout, /ok/, es3.stderr);
  const run = (choose) => {
    const log = [], disk = {}, px = (v) => ({ as: () => v });
    class File { constructor(p) { p = p.replaceAll('\\', '/'); this.fsName = p; this.name = p.split('/').pop(); this.parent = p.split('/').slice(0, -1).join('/'); } get exists() { return this.fsName.endsWith('Review page.html'); } open() { return true; } close() {} remove() { log.push('removed'); }
      read() { return this.fsName.endsWith('.html') ? readFileSync(this.fsName, 'utf8') : disk[this.fsName]; } write(s) { disk.out = s; } execute() { log.push(`opened ${this.name}`); } }
    File.saveDialog = () => new File('/art/Hero');
    const doc = (name, clear) => { const d = { name, mode: 1, layerComps: [], layerSets: [], activeHistoryState: 'h0', duplicate(as, flat) { const seen = d.layerSets.map((s) => (s.visible ? s.name : '')).join('') + (d.comp || ''); return { mode: 2, bitsPerChannel: 16, width: px(6000), height: px(3000), activeLayer: { isBackgroundLayer: !clear }, changeMode() {}, convertProfile() {}, resizeImage(w, h) { log.push(`resized ${w.v}x${h.v}`); }, saveAs(f) { disk[f.fsName] = `\u00ff${name}:${seen}`; }, close() { log.push('closed'); } }; } }; return d; };
    const main = doc('Hero "ü".psd', false), other = doc('Other.psd', true);
    main.layerSets.push({ name: 'New', visible: true }, { name: 'Old', visible: false });
    for (const n of ['Day', 'Night']) main.layerComps.push({ name: n, apply() { main.comp = n; main.activeHistoryState = n; } });
    const box = { add: (kind, _, v) => (kind === 'dropdownlist' ? { set selection(i) {}, get selection() { return { index: v.findIndex((x) => x.startsWith(choose)) }; } } : kind === 'group' ? { add() {} } : { text: v }) };
    const docs = [other, main];
    vm.runInNewContext(src, { File, Folder: { temp: '/tmp' }, $: { fileName: join(dir, 'Review page.jsx') }, UnitValue: (v) => ({ v }), Window: class { constructor() { this.add = box.add; } show() { return 1; } }, alert: (m) => { throw new Error(m); }, app: { documents: docs, activeDocument: main },
      ...Object.fromEntries(['PNGSaveOptions', 'JPEGSaveOptions'].map((k) => [k, class {}])), DocumentMode: { RGB: 2 }, ChangeMode: {}, BitsPerChannelType: { EIGHT: 8 }, Intent: {}, ResampleMethod: {}, Extension: {}, SaveOptions: {}, DialogModes: {} });
    return { log, main, ...pageParts(disk.out) };
  };
  const text = (u) => Buffer.from(u.split(',')[1], 'base64').toString('latin1');
  const groups = run('Top groups');
  assert.deepEqual(groups.spec.options.map((o) => [o.id, o.label, text(groups.files[o.media.src])]), [['today', 'Old', 'ÿHero "ü".psd:Old'], ['a', 'New', 'ÿHero "ü".psd:New']]);
  assert.deepEqual([groups.main.layerSets.map((s) => s.visible), groups.main.activeHistoryState], [[true, false], 'h0'], 'the document is as it was');
  assert.deepEqual([groups.spec.title, groups.spec.review, groups.spec.stage], ['Hero "ü"', 'hero-ü', { width: 3000, height: 1500 }]);
  assert.ok(groups.log.includes('resized 3000x1500') && groups.log.at(-1) === 'opened Hero.html');
  assert.deepEqual(formatCheck(groups.spec).errors, []);
  assert.deepEqual(run('Layer comps').spec.options.map((o) => o.label), ['Day', 'Night']);
  const open = run('Open documents');
  assert.deepEqual(open.spec.options.map((o) => [o.label, o.media.src]), [['Hero "ü"', 'today.jpg'], ['Other', 'a.png']]);
});

test('words with an emoji keep its colors: a mask can bring its own', () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]), at = { mask: new Uint8Array([255, 255]), x: 3, y: 2, w: 2, h: 1, color: [9, 9, 9] };
  const own = paint([{ ...at, rgba }], 8, 8), flat = paint([at], 8, 8), px = (l, x, y) => [...l.data.slice(((y - l.y) * l.width + x - l.x) * 4).slice(0, 4)];
  assert.deepEqual([px(own, 3, 2), px(own, 4, 2)], [[255, 0, 0, 255], [0, 255, 0, 255]]);
  assert.deepEqual(px(flat, 3, 2), [9, 9, 9, 255]);
  assert.deepEqual(px(paint([{ ...at, rgba, x: -1 }], 8, 8), 0, 2), [0, 255, 0, 255], 'half off the picture');
});
