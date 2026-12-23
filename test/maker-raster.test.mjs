// The page maker's readers for pictures a browser doesn't open: TIFF, EXR, HDR, camera raw files and zips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heicPixels } from '../maker/heic.js';
import { readFileSync } from 'node:fs';
import { jpegInfo, pickChannels, rawPicture, readRaster } from '../maker/raster.js';
import { unzip } from '../maker/zip.js';
import { howToExport, kindOf } from '../maker/page.js';

const file = (n) => new Uint8Array(readFileSync(new URL(`./files/raster/${n}`, import.meta.url))), W = 48, H = 32;
const want = (x, y) => [x * 5, y * 7, (x + y) * 3]; // what every file here shows
const lit = (v) => { const x = v / 255; return 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055); };
const off = (r, to = (v) => v) => { let m = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) want(x, y).forEach((v, c) => { m = Math.max(m, Math.abs(r.data[(y * W + x) * 4 + c] - to(v))); }); return m; };

test('TIFF: LZW, 16 bits in tiles with the bytes the other way round, and print colors', async () => {
  for (const n of ['lzw.tif', 'deep.tif']) { const r = await readRaster(file(n), 'tif'); assert.deepEqual([r.w, r.h], [W, H]); assert.equal(off(r), 0, n); assert.equal(r.data[3], 255); }
  const p = await readRaster(file('print.tif'), 'tif'); assert.ok(off(p) <= 1); assert.match(p.about, /CMYK/);
});
test('EXR and HDR: linear light as a screen shows it', async () => {
  for (const n of ['render.exr', 'render-rle.exr']) { const r = await readRaster(file(n), 'exr'); assert.deepEqual([r.w, r.h], [W, H]); assert.ok(off(r, lit) <= 1, n); }
  assert.ok(off(await readRaster(file('light.hdr'), 'hdr')) <= 10) // eight bits and one exponent for all three;
  assert.deepEqual(pickChannels(['ViewLayer.Combined.A', 'ViewLayer.Combined.B', 'ViewLayer.Combined.G', 'ViewLayer.Combined.R', 'ViewLayer.Normal.X']), { layer: 'ViewLayer.Combined', others: 0, R: 'ViewLayer.Combined.R', G: 'ViewLayer.Combined.G', B: 'ViewLayer.Combined.B', A: 'ViewLayer.Combined.A' });
  assert.equal(pickChannels(['diffuse.R', 'diffuse.G', 'diffuse.B', 'R', 'G', 'B']).R, 'R');
});

/* Raw files, put together here the way cameras do: a directory that points at JPEGs of a few sizes. */
const jpeg = (w, h, sof = 0xc0) => new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 2, 0xff, sof, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 9, 9, 0xff, 0xd9]);
function tiff(dirs, tail = []) { // dirs: [[tag, value]…], a value may be { data: bytes } for something at the end, or { dir: n }
  const b = [], u16 = (n) => b.push(n & 255, (n >> 8) & 255), u32 = (n) => { u16(n & 65535); u16(n >>> 16); }, size = dirs.map((d) => 2 + d.length * 12 + 4), at = size.map((_, i) => 8 + size.slice(0, i).reduce((x, y) => x + y, 0));
  let end = 8 + size.reduce((x, y) => x + y, 0); const datas = [], place = (d) => { const p = end; datas.push(d); end += d.length; return p; }, spots = new Map();
  b.push(0x49, 0x49); u16(42); u32(8);
  dirs.forEach((d, i) => { u16(d.length); for (const [tag, v] of d) { u16(tag); const n = typeof v === 'number' ? v : v.dir != null ? at[v.dir] : v.len ? v.of.length : (spots.has(v.data) ? spots.get(v.data) : spots.set(v.data, place(v.data)).get(v.data)); u16(tag === 274 || tag === 259 ? 3 : 4); u32(1); u32(n); } u32(dirs[i].next || 0); });
  return new Uint8Array([...b, ...datas.flatMap((d) => [...d]), ...tail]);
}
test('raw files: the largest picture inside a browser can show, and which way up', () => {
  const small = jpeg(1600, 1067), big = jpeg(6000, 4000), lossless = jpeg(6050, 4040, 0xc3), kept = [];
  const nef = tiff([[[256, 160], [274, 8], [330, { dir: 1 }]], [[513, { data: big }], [514, { len: 1, of: big }]]], kept);
  const r = rawPicture(nef); assert.deepEqual([r.w, r.h, r.turn, r.jpeg.length], [6000, 4000, 8, big.length]);
  const dng = tiff([[[259, 7], [273, { data: small }], [279, { len: 1, of: small }], [330, { dir: 1 }]], [[259, 7], [273, { data: lossless }], [279, { len: 1, of: lossless }]]]);
  assert.equal(rawPicture(dng).w, 1600, 'the sensor data itself is a kind no browser shows');
  const raf = new Uint8Array(200 + big.length); raf.set(new TextEncoder().encode('FUJIFILMCCD-RAW ')); new DataView(raf.buffer).setUint32(84, 200); new DataView(raf.buffer).setUint32(88, big.length); raf.set(big, 200);
  assert.equal(rawPicture(raf).w, 6000);
  assert.equal(rawPicture(new Uint8Array([...tiff([[[256, 100]]]), 0, 0, ...small])).w, 1600, 'one kept in a place of its own is found');
  assert.throws(() => rawPicture(tiff([[[256, 100]]])), /Export it as JPEG/);
  assert.equal(jpegInfo(lossless), null);
});
test('a Canon CR3 is boxes in boxes', () => {
  const big = jpeg(6000, 4000), box = (type, ...kids) => { const body = kids.flatMap((k) => [...k]), n = body.length + 8; return [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, ...new TextEncoder().encode(type), ...body]; }, u32 = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const make = (at) => [...box('ftyp', new TextEncoder().encode('crx '), u32(1)), ...box('moov', box('trak', box('mdia', box('minf', box('stbl', box('stsz', u32(0), u32(big.length), u32(1)), box('co64', u32(0), u32(1), u32(0), u32(at)))))))];
  const head = make(0).length; assert.equal(rawPicture(new Uint8Array([...make(head + 8), ...box('mdat', big)])).w, 6000);
});
test('a zip opens in place, without what the system hid in it', async () => {
  const l = await unzip(new Uint8Array(readFileSync(new URL('./files/web-build.zip', import.meta.url))));
  assert.deepEqual(l.map((x) => x.path), ['index.html', 'css/look.css']);
  assert.match(new TextDecoder().decode(l[1].bytes), /^body\{background:#123456/);
  await assert.rejects(unzip(new Uint8Array(100)), /Unpack it/);
});
test('the maker knows them all as pictures', () => {
  for (const n of ['a.NEF', 'b.cr3', 'c.tif', 'd.exr', 'e.hdr']) { assert.equal(kindOf(n), 'picture', n); assert.equal(howToExport(n), '', n); }
});

test('an iPhone photo: its pixels, its colors, and words when it is none', async () => {
  const freed = [], im = (first) => ({ is_primary: () => first, get_width: () => 2, get_height: () => 1, display: (d, ok) => { d.data.fill(first ? 200 : 9); ok(d); }, free: () => freed.push(first) });
  const fake = async () => ({ HeifDecoder: class { decode(b) { return b[0] ? [im(false), im(true)] : []; } } });
  const r = await heicPixels(new TextEncoder().encode('....Display P3....'), fake); assert.deepEqual([r.w, r.h, r.data[0], r.p3, freed.length], [2, 1, 200, true, 2]);
  assert.equal((await heicPixels(new Uint8Array([1, 2]), fake)).p3, false); await assert.rejects(heicPixels(new Uint8Array(4), fake), /can't be opened/);
});
