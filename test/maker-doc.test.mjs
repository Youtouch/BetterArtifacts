// Written work dropped on the page maker (maker/doc.js): Word, Markdown, plain text and tables as a page to read and mark; AIFF
// sounds as WAV (maker/aiff.js); and the picture of a model for its card. test/files/text/scene.docx was made with python-docx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readText } from '../maker/doc.js';
import { aiffToWav } from '../maker/aiff.js';
import { faces, readMesh } from '../maker/mesh.js';
import { packGltfBytes } from '../tools/gltf-pack.mjs';
import * as P from '../maker/page.js';

const bytes = (f) => new Uint8Array(readFileSync(new URL(`./files/${f}`, import.meta.url))), read = async (text, name) => { const r = await readText(new TextEncoder().encode(text), name); return { ...r, body: r.html.split('<body>\n')[1].split('\n</body>')[0].replace(/\n(?=<\/?(li|ul|ol))/g, '') }; };

test('a Word file keeps its headings, lists, table, picture and emphasis', async () => {
  const { html, note } = await readText(bytes('text/scene.docx'), 'scene.docx'); assert.equal(note, '');
  for (const s of ['<title>scene</title>', '<h1>The Lighthouse Keeper</h1>', '<h2>Scene 1: the storm</h2>', '<b>Rain</b> and <i>wind</i> come in &amp; &lt;stay&gt;.', '<p style="text-align:center">KEEPER</p>', 'Who is there?<br><u>Answer me.</u>', '<td><p>Lamp oil</p></td><td><p>12</p></td>', '<h3>Notes</h3>', '<span style="color:#C81E1E">Red words</span>', '<hr>']) assert.ok(html.includes(s), s);
  assert.match(html, /<ul>\n<li>A lamp[\s\S]*A key[\s\S]*<\/ul>\n<ol>\n<li>Light the lamp/); assert.match(html, /<img src="data:image\/png;base64,iVBOR[^"]+" alt="" width="96">/);
  await assert.rejects(readText(new Uint8Array(900), 'x.docx'), /can't be opened/); await assert.rejects(readText(bytes('web-build.zip'), 'x.docx'), /not a Word file/);
});
test('Markdown reads as people wrote it, and nothing in it can run', async () => {
  const { body } = await read('---\nkey: value\n---\n# Big *idea*\n\nText with **bold**, _it_, snake_case_name, 2 * 3 * 4, `a*b*` and <script>alert(1)</script>.\n\n- one\n- two\n  1. in\n- [x] done\n\n| a | b |\n|---|---|\n| 1 | 2 \\| 3 |\n\n> said\n\n```js\nlet x = "<b>";\n```\n\n3. three\n\n[link](javascript:alert(1))', 'a.md');
  for (const s of ['<h1>Big <i>idea</i></h1>', '<b>bold</b>, <i>it</i>, snake_case_name, 2 * 3 * 4, <code>a*b*</code>', '&lt;script&gt;', '<ul><li>one</li><li>two<ol><li>in</li></ol></li><li>\u2611 done</li></ul>', '<th>a</th><th>b</th></tr><tr><td>1</td><td>2 | 3</td>', '<blockquote><p>said</p></blockquote>', 'let x = &quot;&lt;b&gt;&quot;;', '<ol start="3">', '<u>link</u>']) assert.ok(body.includes(s), `${s}\n${body}`);
  assert.doesNotMatch(body, /<script|javascript:|value/);
});
test('plain text keeps its lines; a table finds its own commas; odd encodings are read', async () => {
  assert.equal((await read('INT. HOUSE\r\n\r\n   JO\r\nHello & <b>\r\n', 'a.txt')).body, '<p class="keep">INT. HOUSE</p>\n<p class="keep">   JO\nHello &amp; &lt;b&gt;</p>');
  const t = (await read('Weapon;Damage\n"Sword; long";12\nBow;8,5\n', 'a.csv')).body; assert.match(t, /<th>Weapon<\/th>/); assert.match(t, /<td>Sword; long<\/td><td class="n">12<\/td>/);
  assert.match((await readText(Uint8Array.from([0x43, 0x61, 0x66, 0xe9]), 'a.txt')).html, /Café/); assert.match((await readText(Uint8Array.from([0xff, 0xfe, 0x48, 0, 0x69, 0]), 'a.txt')).html, />Hi</);
  await assert.rejects(readText(new TextEncoder().encode('  \n'), 'a.txt'), /no text/);
});
test('an Excel file shows every sheet as it reads there', async () => {
  const { html, note } = await readText(bytes('text/weapons.xlsx'), 'weapons.xlsx'); assert.equal(note, '');
  for (const s of ['<h2>Weapons</h2>', '<h2>Notes &amp; dates</h2>', '<th>Weapon</th><th>Damage</th><th>Crit</th><th></th><th>Since</th>', '<td>Sword</td><td class="n">12.5</td><td class="n">15%</td><td></td><td>2026-12-01</td>', '<th>TRUE</th>']) assert.ok(html.includes(s), `${s}\n${html.split('<body>')[1]}`);
  assert.doesNotMatch(html, /hidden/); await assert.rejects(readText(bytes('text/scene.docx'), 'x.xlsx'), /not an Excel file/);
});
test('texts are reviewed on a sheet of their own width', () => {
  const item = (n) => ({ kind: 'page', paper: true, file: `pages/${n}.html` }), st = { title: '', question: '', from: '', options: [{ id: 'a', label: 'Draft 1', summary: '', items: [item(1)] }, { id: 'b', label: 'Draft 2', summary: '', items: [item(2)] }], behind: 'auto', view: 'auto', at: 'computer', slots: [], round: 1 };
  assert.ok(P.onPaper(st)); assert.equal(P.defaultTitle(st), '2 texts'); assert.match(P.defaultQuestion(st), /reads best/);
  const s = P.stageOf(st); assert.deepEqual([s.width, s.height], [820, 1060]);
  for (const n of ['a.odt', 'a.pages', 'a.xls', 'a.doc']) assert.ok(P.howToExport(n), n);
});
test('an AIFF becomes the same sound as a WAV', () => {
  const make = (kind, bits, data) => { const c = kind ? 'AIFC' : 'AIFF', extra = kind ? 6 : 0, b = new Uint8Array(12 + 8 + 18 + extra + 8 + 8 + data.length), d = new DataView(b.buffer), put = (o, s) => [...s].forEach((x, i) => { b[o + i] = x.charCodeAt(0); }); put(0, 'FORM'); d.setUint32(4, b.length - 8); put(8, c); put(12, 'COMM'); d.setUint32(16, 18 + extra); d.setUint16(20, 1); d.setUint32(22, data.length / (bits / 8)); d.setUint16(26, bits); d.setUint16(28, 16383 + 15); d.setUint32(30, 44100 * 2 ** 16); if (kind) put(38, kind); const o = 38 + extra; put(o, 'SSND'); d.setUint32(o + 4, 8 + data.length); b.set(data, o + 16); return b; };
  const w = aiffToWav(make('', 16, [0x12, 0x34, 0xff, 0xfe])), d = new DataView(w.buffer); assert.equal(d.getUint32(24, true), 44100); assert.equal(d.getUint16(34, true), 16); assert.deepEqual([d.getInt16(44, true), d.getInt16(46, true)], [0x1234, -2]);
  assert.deepEqual([...aiffToWav(make('', 24, [1, 2, 3])).subarray(44)], [3, 2, 1]); assert.deepEqual([...aiffToWav(make('sowt', 16, [1, 2])).subarray(44)], [1, 2]); assert.deepEqual([...aiffToWav(make('', 8, [0, 127])).subarray(44)], [128, 255]); assert.equal(new DataView(aiffToWav(make('fl32', 32, [0x3f, 0, 0, 0])).buffer).getFloat32(44, true), 0.5);
  assert.throws(() => aiffToWav(make('ima4', 16, [1, 2])), /packed as ima4/); assert.throws(() => aiffToWav(new Uint8Array(40)), /not an AIFF/);
});
test('the picture of a model for its card is drawn from every part, bent as it stands', async () => {
  for (const [f, n] of [['parts', 180], ['arm', 316]]) {
    const m = packGltfBytes((await readMesh(bytes(`models/${f}.fbx`), 'fbx', { picture: async (_, b) => b })).glb), r = faces(Uint8Array.from(atob(m.data.split(',')[1]), (c) => c.charCodeAt(0))); assert.equal(r.tris.length, n);
    const want = readFileSync(new URL(`./files/models/${f === 'arm' ? 'arm-1' : f}.txt`, import.meta.url), 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)), top = Math.max(...want.map((p) => p[1])); assert.ok(Math.abs(Math.max(...r.tris.flatMap((t) => [t[0][1], t[1][1], t[2][1]])) - top) < 1e-3);
    if (f === 'parts') assert.equal(r.materials.filter((x) => x.picture?.type === 'image/png').length, 1);
  }
  const m = packGltfBytes((await readMesh(bytes('models/arm.fbx'), 'fbx')).glb); assert.equal(faces(Uint8Array.from(atob(m.data.split(',')[1]), (c) => c.charCodeAt(0)), 100), null);
});
