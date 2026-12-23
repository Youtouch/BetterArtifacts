import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildAudio, deskHtml } from '../tools/audio.mjs';
import { cueReport, cueCsv, makeCue, timeline, retakes } from '../maker/audio.js';
import { check } from '../tools/check.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cue = { title: 'Footsteps', kind: 'game', id: 'steps', blind: true, options: [
  { label: 'Walk', file: 'soft.wav', wwise: { path: 'private event path', offsetMs: 780 } },
  { label: 'Run', file: 'bright.wav', language: 'en', line: 'ADR-1' },
] };
const data = async (file, mime) => 'data:' + mime + ';base64,AA==';

test('audio desk builds standalone blind pages and multi-cue sessions without leaking designer paths', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'ba-audio-'));
  for (const f of cue.options) copyFileSync(join(root, 'examples/pickup-sound/sounds', f.file), join(folder, f.file));
  const file = join(folder, 'cue.json');
  writeFileSync(file, JSON.stringify(cue));
  const { html, map } = await buildAudio(file);
  assert.deepEqual(check(html).errors, []);
  assert.match(html, /data:audio\/wav;base64,/);
  assert.doesNotMatch(html, /private event path/);
  assert.equal(map.cues[0].options.today.wwise.offsetMs, 780);
  assert.match(deskHtml(), /Build a listening session/);
  const second = { ...cue, id: 'two', title: 'Dialogue', kind: 'dialogue' };
  writeFileSync(file, JSON.stringify({ cues: [cue, second] }));
  assert.equal((await buildAudio(file)).map.cues.length, 2);
  writeFileSync(file, JSON.stringify({ cues: [cue, cue] }));
  await assert.rejects(buildAudio(file), /unique/);
  writeFileSync(file, JSON.stringify({ ...cue, picture: join(root, 'examples/lowlight/show.mp4') }));
  await assert.rejects(buildAudio(file), /beside/);
});

test('aligned stems have identical names, separate controls and safe headroom', async () => {
  const mix = { ...cue, kind: 'music', bpm: 120, moments: [{ t: 2, label: 'Cut' }],
    options: ['A', 'B'].map(label => ({ label, stems: { Voice: 'voice.wav', FX: 'fx.wav' } })) };
  const { spec } = await makeCue(mix, data);
  assert.equal(spec.options[1].tokens['track1-gain'], -7);
  assert.equal(spec.data.mixer.track2, 'FX');
  assert.equal(spec.moments[0].label, 'Cut · 2.1');
  assert.equal(Object.keys(spec.data.sounds).length, 4);
  delete mix.options[1].stems.FX;
  await assert.rejects(makeCue(mix, data), /same named stems/);
  await assert.rejects(makeCue({ ...cue, options: [] }, data), /two to nine/);
  await assert.rejects(makeCue({ ...cue, picture: 'wrong.svg' }, data), /mp4/);
});

test('frame, bar and beat positions include drop frame boundaries and picture start', () => {
  assert.equal(timeline({ fps: 29.97, start: '00:00:00;00' })(60.06).tc, '00:01:00;02');
  assert.equal(timeline({ fps: 23.976, start: '01:00:00:00' })(1.001).tc, '01:00:01:00');
  assert.equal(timeline({ bpm: 120, beats: 3 })(1.5).barBeat, '2.1');
  assert.throws(() => timeline({ fps: 29.97, start: '00:01:00;01' }), /timecode/);
  assert.throws(() => timeline({ fps: 30, start: '00:00:00;00' }), /timecode/);
});

test('cue sheet keeps sparse votes, open ranges, failed checks and general notes, ignores resolved marks', async () => {
  const { map } = await makeCue(cue, data);
  const doc = { review: 'steps', round: 1, reviewer: 'Sam', pick: 'a', options: {} };
  assert.equal(cueReport([map], [doc])[0].take, 'Run');
  doc.options.a = { rating: 4, marks: [{ n: 1, span: [1, 2], label: '=click', priority: 'high' },
    { n: 2, t: 2, label: 'resolved note', resolved: true }] };
  doc.overall = 'Plosives';
  doc.checklist = { items: [{ id: 'test', verdict: 'fail', text: 'Clear' }] };
  const rows = cueReport([map], [doc]);
  const mark = rows.find(r => r.ref === 'a#1');
  assert.equal(mark.line, 'ADR-1');
  assert.equal(mark.endTc, '00:00:02:00');
  assert.equal(mark.priority, 'high');
  assert.ok(rows.some(r => r.ref === 'overall'));
  assert.ok(rows.some(r => r.ref === 'check#test'));
  assert.match(cueCsv(rows), /'=click/);
  assert.doesNotMatch(cueCsv(rows), /resolved note/);
  assert.throws(() => cueReport([map], [{ ...doc, round: 2 }]), /matching/);
});

test('retake sheets include explicit requests, preserve changes and identify the selected stem', async () => {
  const { map } = await makeCue(cue, data);
  const rows = cueReport([map], [{ review: 'steps', round: 1, options: { a: { rating: 1, tokens: { 'recording-gain': [0, -4] },
    marks: [{ n: 1, t: 1, label: '#ADR phrase ending', on: ['recording'] }, { n: 2, t: 2, label: 'fine' }] } } }]);
  assert.deepEqual(retakes(rows).map(r => r.ref), ['a#1']);
  assert.equal(rows[0].track, 'Recording');
  assert.match(rows[0].tweaks, /0 → -4/);
});

test('Wwise adapter works against a local stand-in without the Wwise SDK', () => {
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  execFileSync(python, ['-B', join(root, 'test/py/test_wwise.py')]);
});
