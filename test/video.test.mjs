// Clips made smaller in the browser (maker/video.js): the parts that need no codec. test/browser/maker.mjs does the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bitsFor, fit, readMp4, writeMp4 } from '../maker/video.js';

const clip = new Blob([readFileSync(new URL('../examples/dash-clips/clips/a.mp4', import.meta.url))]);

test('an MP4 is read: its size, codec, and where each frame is', async () => {
  const m = await readMp4(clip), l = m.video.list;
  assert.match(m.video.codec, /^avc1\.[0-9a-f]{6}$/);
  assert.ok(m.video.width >= 320 && l.length > 10 && l[0].key && m.length > 0.5);
  assert.ok(Math.abs(Math.min(...l.map((s) => s.t))) < 0.05, 'starts at 0 once its edit list is counted');
  assert.ok(l.every((s) => s.at + s.size <= clip.size));
  await assert.rejects(readMp4(new Blob(['RIFF nothing here at all'])), /Only MP4 and MOV/);
});

test('what is written reads back the same, with sound beside it', async () => {
  const m = await readMp4(clip), data = async (s) => new Uint8Array(await clip.slice(s.at, s.at + s.size).arrayBuffer());
  const list = []; for (const [i, s] of m.video.list.slice(0, 12).entries()) list.push({ data: await data(s), t: i / 30, dur: 1 / 30, key: i === 0 });
  const esds = Uint8Array.from([0, 0, 0, 14, 101, 115, 100, 115, 0, 0, 0, 0, 3, 0]), sound = { scale: 48000, rate: 48000, channels: 2, esds, list: [1, 2, 3].map((n) => ({ data: Uint8Array.of(n, n), dur: 1024 / 48000 })) };
  const out = new Blob([writeMp4({ video: { width: 640, height: 360, avcC: m.video.description, list }, sound })]), back = await readMp4(out);
  assert.equal(back.video.codec, m.video.codec);
  assert.deepEqual([back.video.width, back.video.height, back.video.list.length, back.video.turn], [640, 360, 12, 0]);
  assert.deepEqual(back.video.list.map((s) => s.key), list.map((s) => s.key));
  assert.ok(back.video.list.every((s, i) => Math.abs(s.t - i / 30) < 1e-4));
  for (const [i, s] of back.video.list.entries()) assert.deepEqual(new Uint8Array(await out.slice(s.at, s.at + s.size).arrayBuffer()), list[i].data);
  assert.deepEqual([back.sound.rate, back.sound.channels, back.sound.list.length], [48000, 2, 3]);
  assert.deepEqual(back.sound.esds, esds);
  assert.deepEqual([...new Uint8Array(await out.slice(back.sound.list[2].at, back.sound.list[2].at + 2).arrayBuffer())], [3, 3]);
});

test('sizes stay even and in shape', () => {
  assert.deepEqual(fit(3840, 2160, 1280), [1280, 720]);
  assert.deepEqual(fit(1080, 1920, 1280), [720, 1280]);
  assert.deepEqual(fit(333, 251, 1280), [334, 252]);
  assert.ok(bitsFor(1280, 720) > 2.5e6 && bitsFor(1280, 720) < 3.5e6);
});

test('a clip written in pieces is read too', async () => {
  const u4 = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32BE(x >>> 0, i * 4)); return b; }, box = (t, ...p) => { const b = Buffer.concat(p); return Buffer.concat([u4(b.length + 8), Buffer.from(t), b]); };
  const m = await readMp4(clip), whole = Buffer.from(writeMp4({ video: { width: 64, height: 64, avcC: m.video.description, list: [] } }));
  // the same header with no samples of its own, the defaults of its track, and two pieces
  const moovAt = whole.indexOf('moov') - 4, moov = whole.subarray(moovAt, moovAt + whole.readUInt32BE(moovAt)), withEx = box('moov', moov.subarray(8), box('mvex', box('trex', u4(0, 1, 1, 3000, 0, 0x10000))));
  const piece = (at, sizes) => { const make = (off) => box('moof', box('mfhd', u4(0, 1)), box('traf', box('tfhd', u4(0x20000, 1)), box('tfdt', u4(0, at)), box('trun', u4(0x205, sizes.length, off, 0x2000000, ...sizes)))); const head = make(0); return Buffer.concat([make(head.length + 8), box('mdat', ...sizes.map((n, i) => Buffer.alloc(n, i + 1)))]); };
  const file = new Blob([whole.subarray(0, moovAt), withEx, piece(0, [5, 6]), piece(6000, [7])]), got = (await readMp4(file)).video.list;
  assert.deepEqual(got.map((s) => [s.size, s.key, Math.round(s.t * 90000)]), [[5, true, 0], [6, false, 3000], [7, true, 6000]]);
  assert.deepEqual([...new Uint8Array(await file.slice(got[1].at, got[1].at + 6).arrayBuffer())], [2, 2, 2, 2, 2, 2]);
});
