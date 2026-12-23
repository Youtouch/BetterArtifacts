// The page maker reads drawing apps' own files, so nobody has to export first (maker/art.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { artFrames, artPicture, readTga, unzip } from '../maker/art.js';
import { decodePng, encodePng } from '../connect/png.mjs';
import { writePsd } from '../connect/psd.mjs';
import { bundle } from '../tools/maker.mjs';

const sample = (n) => new Uint8Array(readFileSync(new URL(`../test/files/art/${n}`, import.meta.url)));
const bytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
function zip(files) { // [name, bytes, packed]
  const parts = [], list = []; let at = 0;
  const head = (sig, more) => { const b = Buffer.alloc(more); b.writeUInt32LE(sig, 0); return b; };
  for (const [name, data, packed] of files) {
    const body = packed ? deflateRawSync(data) : Buffer.from(data), l = head(0x04034b50, 30), c = head(0x02014b50, 46), n = Buffer.from(name);
    for (const [b, o] of [[l, 0], [c, 2]]) { b.writeUInt16LE(packed ? 8 : 0, 8 + o); b.writeUInt32LE(body.length, 18 + o); b.writeUInt32LE(data.length, 22 + o); b.writeUInt16LE(n.length, 26 + o); }
    c.writeUInt32LE(at, 42); parts.push(l, n, body); list.push(c, n); at += 30 + n.length + body.length;
  }
  const end = head(0x06054b50, 22); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...list, end]));
}

test('a .psd, a .kra and an .ora become the picture their app shows', async () => {
  const data = new Uint8ClampedArray(4 * 3 * 4).fill(255); data.set([200, 30, 40, 255], 0);
  const psd = writePsd({ width: 4, height: 3, layers: [{ name: 'Ink', x: 0, y: 0, width: 4, height: 3, data }] }), a = await artPicture(psd, 'psd');
  assert.deepEqual([...(await decodePng(await bytes(a.blob))).data.slice(0, 4)], [200, 30, 40, 255]);
  const png = await encodePng({ width: 4, height: 3, data }), kra = zip([['mimetype', Buffer.from('application/x-krita')], ['mergedimage.png', png, true]]);
  assert.deepEqual(await bytes((await artPicture(kra, 'kra')).blob), png);
  assert.deepEqual(await bytes((await artPicture(zip([['mergedimage.png', png]]), 'ora')).blob), png);
  assert.equal(await unzip(new Uint8Array(40), 'x'), null);
  await assert.rejects(artPicture(zip([['a', png]]), 'kra'), /no finished picture/);
  await assert.rejects(artPicture(new Uint8Array(200), 'psd'), /Not a \.psd\. Export it from Photoshop as PNG\./);
});

test('.tga: from the bottom up, packed or not, gray or with a color map', () => {
  const head = (kind, bits, desc, map = [0, 0, 0, 0, 0]) => [0, map[0] ? 1 : 0, kind, 0, 0, map[1], 0, map[2], 0, 0, 0, 0, 2, 0, 2, 0, bits, desc];
  const px = (x) => [...x.data].reduce((o, v, i) => { (o[i >> 2] ||= []).push(v); return o; }, []), R = [255, 0, 0, 255], G = [0, 255, 0, 255], B = [0, 0, 255, 255], W = [255, 255, 255, 255];
  assert.deepEqual(px(readTga(Uint8Array.from([...head(2, 24, 0), 255, 0, 0, 255, 255, 255, 0, 0, 255, 0, 255, 0]))), [R, G, B, W]);
  assert.deepEqual(px(readTga(Uint8Array.from([...head(10, 32, 0x28), 0x82, 0, 0, 255, 255, 0, 255, 0, 0, 128]))), [R, R, R, [0, 0, 255, 128]]);
  assert.deepEqual(px(readTga(Uint8Array.from([...head(3, 8, 0x20), 9, 8, 7, 6])))[0], [9, 9, 9, 255]);
  assert.deepEqual(px(readTga(Uint8Array.from([...head(1, 8, 0x20, [1, 2, 24]), 0, 0, 255, 255, 0, 0, 0, 1, 1, 0]))), [R, B, B, R]);
  assert.throws(() => readTga(Uint8Array.from(head(2, 24, 0))), /cut short/);
});

test('an Aseprite file plays with its own timing; alone, each of its tags is an option', async () => {
  const b = sample('layers_and_tags.aseprite'), whole = await artFrames(b, false), tags = await artFrames(b, true);
  assert.equal(whole.length, 1);
  assert.ok(whole[0].blobs.length > 1 && whole[0].fps > 0 && whole[0].order.length >= whole[0].blobs.length);
  assert.ok(tags.length > 1 && tags.every((t) => t.name && t.order.every((i) => t.blobs[i])));
  assert.equal((await decodePng(await bytes((await artPicture(b, 'aseprite')).blob))).width, whole[0].w);
});

test('the bundled maker carries them', () => { const js = bundle('maker/maker.js'); assert.match(js, /mergedimage\.png/); new Function(js); });
