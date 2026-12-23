// Files from drawing, camera and 3D programs, from the command line: set choose and show.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as page from '../maker/page.js';
import * as mesh from '../maker/mesh.js';
import * as raster from '../maker/raster.js';
import { ART, MESH, RASTER, RAW, plain } from '../tools/plain.mjs';
import { readPng } from '../tools/png.mjs';
import { imageSize } from '../tools/set.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), files = join(root, 'test/files'), made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = mkdtempSync(join(tmpdir(), 'plain-')); made.push(d); return d; };
const run = (cwd, tool, ...a) => { const r = spawnSync(process.execPath, [join(root, tool), ...a], { cwd, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };

test('the command line and the page maker read the same files', () => assert.deepEqual([ART, MESH, RASTER, RAW], [page.ART, mesh.MESH, raster.RASTER, raster.RAW]));

test('drawings, light, print and models come out as files a browser shows', async () => {
  for (const [f, w, h] of [['raster/deep.tif', 48, 32], ['raster/render.exr', 48, 32], ['raster/light.hdr', 48, 32], ['art/masks3.psd', 32, 32]]) {
    const r = await plain(join(files, f)), p = readPng(r.bytes); assert.deepEqual([r.ext, p.w, p.h], ['png', w, h], f); assert.ok(new Set(p.data).size > 2, `${f} is not one flat color`);
  }
  const m = await plain(join(files, 'models/arm.fbx')); assert.equal(m.ext, 'glb'); assert.equal(m.bytes.toString('latin1', 0, 4), 'glTF');
});

test('a picture held sideways stands up', async () => {
  // a TIFF of 3 x 2 with one red pixel at the top left, held each of the eight ways
  const tiff = (turn) => { const px = Buffer.alloc(18); px[0] = 255; const tags = [[256, 3, 1, 3], [257, 3, 1, 2], [258, 3, 1, 8], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 8], [274, 3, 1, turn], [277, 3, 1, 3], [278, 3, 1, 2], [279, 4, 1, 18]], b = Buffer.alloc(8 + 18 + 2 + tags.length * 12 + 4); b.write('II'); b.writeUInt16LE(42, 2); b.writeUInt32LE(26, 4); px.copy(b, 8); b.writeUInt16LE(tags.length, 26); tags.forEach(([t, k, n, v], i) => { const o = 28 + i * 12; b.writeUInt16LE(t, o); b.writeUInt16LE(k, o + 2); b.writeUInt32LE(n, o + 4); k === 3 ? b.writeUInt16LE(v, o + 8) : b.writeUInt32LE(v, o + 8); }); return b; };
  for (const [turn, w, h, x, y] of [[1, 3, 2, 0, 0], [2, 3, 2, 2, 0], [3, 3, 2, 2, 1], [4, 3, 2, 0, 1], [5, 2, 3, 0, 0], [6, 2, 3, 1, 0], [7, 2, 3, 1, 2], [8, 2, 3, 0, 2]]) {
    const p = readPng((await plain('a.tif', tiff(turn))).bytes), i = [...Array(p.w * p.h).keys()].find((k) => p.data[k * 4] === 255);
    assert.deepEqual([p.w, p.h, i % p.w, Math.floor(i / p.w)], [w, h, x, y], `held ${turn}`);
  }
});

test('choose: drawings and camera files are on the page under their own names; a raw with its .jpg beside it is not there twice', () => {
  const d = temp(); for (const f of ['art/masks3.psd', 'raster/deep.tif', 'art/tilemap_indexed.aseprite', 'art/tilemap_indexed.png']) copyFileSync(join(files, f), join(d, f.split('/')[1]));
  writeFileSync(join(d, 'bad.cr2'), 'x');
  const r = run(d, 'tools/set.mjs', 'choose', '.', '--out', 'o', '--limit', '2'); assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^left out, a browser can't show it: bad\.cr2$/m); assert.match(r.out, /same name is there.*: tilemap_indexed\.aseprite$/m); assert.match(r.out, /made from them: deep\.tif, masks3\.psd$/m);
  const spec = JSON.parse(readFileSync(join(d, 'o/review.json'), 'utf8')); assert.deepEqual(spec.set.items.map((x) => [x.file, x.image]), [['deep.tif', 'pictures/deep.tif.png'], ['masks3.psd', 'pictures/masks3.psd.png'], ['tilemap_indexed.png', 'pictures/tilemap_indexed.png']]);
  assert.deepEqual(imageSize(readFileSync(join(d, 'o/pictures/deep.tif.png'))), [48, 32]);
});

test('show: two .fbx models turn next to each other', () => {
  const d = temp(), r = run(d, 'tools/show.mjs', join(files, 'models'), '--out', 'o'); assert.equal(r.code, 0, r.out); assert.ok(existsSync(join(d, 'o/media/arm.glb'))); assert.match(r.out, /one file/);
});
