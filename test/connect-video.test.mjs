// Notes to video editors and sound software (connect/to), and their markers back (connect/from/markers.mjs).
// OpenTimelineIO, mido and xmllint check the files when they are here (BA_PYTHON names a Python that has the first two); the
// rest of the checks read the files by themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { connections, exportNotes } from '../tools/connect.mjs';
import { frameCode, codeFrames, frameRate, timecode } from '../connect/notes.mjs';
import { onFrames, clock, cut } from '../connect/timeline.mjs';

const to = Object.fromEntries((await connections('to')).map((c) => [c.id, c])), from = Object.fromEntries((await connections('from')).map((c) => [c.id, c]));
const dir = mkdtempSync(join(tmpdir(), 'connect-video-'));
const ODD = 'Too "long", <b>drags</b> & 5 | tabs\there — 遅すぎる 🎬 é', LONG = `starts here ${'and goes on '.repeat(300)}`.trim();
const review = (marks, more = {}) => ({ format: 'betterartifacts.feedback/1.3', review: 'cut', round: 2, title: 'Intro & "cut" 予告', reviewer: 'Zoë', options: { b: { label: 'Fast', marks } }, ...more });
const pin = (n, t, label, meaning = 'change', more = {}) => ({ n, kind: 'pin', meaning, label, on: ['shot'], t, ...more });
const span = (n, a, b, label, meaning = 'change') => ({ n, kind: 'span', meaning, label, on: [], t: a, span: [a, b] });
const hard = review([pin(1, 0, ODD, 'dislike'), pin(2, 0, 'same moment'), span(3, 2.5, 4, 'Good\npace', 'like'), pin(4, 10.01, LONG, 'idea'), pin(5, 3599.98, 'near the hour', 'change', { priority: 'high', tags: ['bug'] }), span(6, 3601.5, 3605.25, 'last')]);
const file = (id, doc, options = {}) => exportNotes(to[id], [].concat(doc), { option: 'b', options });
const RATES = ['23.976', '24', '25', '29.97', '30', '59.94', '60'];

const pythons = [process.env.BA_PYTHON, '/tmp/otio/v/bin/python', 'python3'].filter(Boolean);
const having = (mod) => pythons.find((p) => spawnSync(p, ['-I', '-c', `import ${mod}`]).status === 0);
function python(bin, code, ...args) {
  const p = spawnSync(bin, ['-I', '-W', 'ignore', '-c', code, ...args], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf8' } });
  assert.equal(p.status, 0, p.stderr);
  return JSON.parse(p.stdout);
}

test('drop-frame timecode keeps up with the clock, both ways', () => {
  // The published ends of the count: a minute, ten minutes and an hour of 29.97 (1800, 17982 and 107892 frames)
  assert.deepEqual([1799, 1800, 17981, 17982, 107892].map((f) => frameCode(f, 30, true)), ['00:00:59;29', '00:01:00;02', '00:09:59;29', '00:10:00;00', '01:00:00;00']);
  assert.equal(frameCode(3600, 60, true), '00:01:00;04');
  for (const base of [30, 60]) for (let f = 0; f < 400000; f += 997) assert.equal(codeFrames(frameCode(f, base, true), base).frame, f);
  assert.equal(codeFrames('01:00:00:00', 24).frame, 86400);
  assert.equal(codeFrames('01:00:00:24', 24), null, 'no such frame');
  assert.equal(timecode(3601.5, 24), '01:00:01:12');
});

test('notes on one frame go to frames of their own, and long words are cut between characters', () => {
  assert.deepEqual(onFrames([{ t: 1 }, { t: 1 }, { t: 1.01, end: 2 }], 24).map((m) => [m.frame, m.length]), [[24, 0], [25, 0], [26, 22]]);
  assert.equal(cut('🎬🎬🎬🎬', 3), '🎬🎬…');
  assert.deepEqual([0, 7.25, 61, 3723.4501].map(clock), ['0:00.000', '0:07.250', '1:01.000', '1:02:03.450']);
});

test('Premiere and Final Cut: the right frames at every rate, checked with OpenTimelineIO when it is here', async (t) => {
  const bin = having('opentimelineio'), want = [], files = [];
  for (const fps of RATES) for (const id of ['premiere', 'finalcut', 'resolve']) {
    const r = frameRate(fps), notes = onFrames([{ t: 0 }, { t: 0 }, { t: 2.5, end: 4 }, { t: 10.01 }, { t: 3599.98 }, { t: 3601.5, end: 3605.25 }], r.fps);
    const f = join(dir, `${id}-${fps}.${to[id].ext}`), text = file(id, hard, { fps }).text;
    writeFileSync(f, text);
    if (id === 'premiere') assert.deepEqual([...text.matchAll(/<in>(\d+)<\/in><out>(-?\d+)<\/out><pproColor>/g)].map((m) => [+m[1], +m[2]]), notes.map((m) => [m.frame, m.length ? m.frame + m.length : -1]), fps);
    if (id === 'finalcut') {
      const [num, den] = r.ntsc ? [1001, r.base * 1000] : [100, r.base * 100];
      assert.deepEqual([...text.matchAll(/<marker start="(?:(\d+)\/(\d+)s|0s)"/g)].map((m) => (+m[1] || 0) / num), notes.map((m) => m.frame), fps);
      assert.match(text, new RegExp(`frameDuration="${num}/${den}s"`));
    }
    files.push([f, id, r.fps]); want.push(notes.map((m) => [m.frame, m.length]));
  }
  if (!bin) return t.skip('frames checked; OpenTimelineIO is not here');
  const got = python(bin, `
import json, sys, opentimelineio as otio
out = []
for path, kind, fps in json.load(open(sys.argv[1])):
    if kind == 'resolve':
        t = otio.adapters.read_from_file(path, rate=round(fps), ignore_timecode_mismatch=True)
        out.append([[[round(c.range_in_parent().start_time.value), 0] for c in t.find_clips()], [], []])
        continue
    if kind == 'finalcut':  # it reads the markers of clips and passes over those of a gap, so here the gap is a clip
        text = open(path, encoding='utf8').read().replace('<gap ', '<asset-clip ref="r2" ').replace('</gap>', '</asset-clip>')
        t = otio.adapters.read_from_string(text.replace('</resources>', '<asset id="r2" format="r1" hasVideo="1" name="x"/></resources>'), 'fcpx_xml')
    else:
        t = otio.adapters.read_from_file(path)
    while not isinstance(t, otio.schema.Timeline): t = t[0]
    found = list(t.tracks.markers) + [m for c in t.find_children() for m in getattr(c, 'markers', [])]
    out.append([[[round(m.marked_range.start_time.to_seconds() * fps), round(m.marked_range.duration.to_seconds() * fps)] for m in found], [m.name for m in found], []])
print(json.dumps(out))`, (writeFileSync(join(dir, 'list.json'), JSON.stringify(files)), join(dir, 'list.json')));
  got.forEach(([frames, names], i) => {
    const [, id] = files[i], w = want[i];
    const loose = id === 'finalcut' && files[i][2] % 1; // its FCPXML reader counts 23.976 as 23 and rounds down, so a frame either way
    if (loose) frames.forEach((f, k) => assert.ok(Math.abs(f[0] - w[k][0]) <= 1, `${files[i][0]}: ${f[0]}, not ${w[k][0]}`));
    else assert.deepEqual(frames.map((f) => f[0]), w.map((f) => f[0]), files[i][0]);
    if (id === 'resolve') return; // it knows the events' times and nothing of Resolve's own marker line
    if (!loose) assert.deepEqual(frames.map((f) => f[1]), w.map((f) => Math.max(id === 'finalcut' ? 1 : 0, f[1])), files[i][0]);
    assert.ok(names[0].startsWith('Zoë: Too "long", <b>drags</b> & 5 | tabs'), names[0]);
    assert.match(names[0], /遅すぎる 🎬/);
  });
});

test('Final Cut: to-dos for what asks for something, words kept whole, and valid against Apple\'s DTD when it is here', (t) => {
  const text = file('finalcut', hard, { fps: 25 }).text;
  assert.equal([...text.matchAll(/ completed="0"/g)].length, 5, 'all but the like');
  assert.ok(!/<marker[^>]*Good[^>]*completed/.test(text));
  assert.match(text, /&#10;change, high priority, bug, b#5"/);
  assert.throws(() => file('finalcut', hard, { fps: 12 }), /Final Cut Pro projects run at 23\.976, 24, 25/);
  const dtd = process.env.FCPXML_DTD; // Apple's own, not ours to pass on: developer.apple.com/documentation/professional-video-applications/document-type-definition
  if (!dtd || !existsSync(dtd)) return t.skip('set FCPXML_DTD to Apple\'s FCPXML 1.10 DTD to check against it');
  const f = join(dir, 'valid.fcpxml');
  writeFileSync(f, text);
  const p = spawnSync('xmllint', ['--noout', '--dtdvalid', dtd, f], { encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
});

test('Resolve: a drop-frame timeline, and no emoji', () => {
  const text = file('resolve', review([pin(1, 60.06, '🎬 cut 👩‍💻 here ❤')]), { fps: 29.97, start: '01:00:00;00' }).text;
  assert.match(text, /FCM: DROP FRAME/);
  assert.match(text, /01:01:00;02 01:01:00;03/, 'frame 1800 after the hour');
  assert.match(text, /\|M:Zoë: cut here ❤ \(b#1\)/);
  assert.throws(() => file('resolve', hard, { fps: 30, start: '01:00:00;00' }), /only 29\.97 and 59\.94/);
});

test('two reviewers: a marker says who once, and the reference is short', () => {
  const docs = [review([pin(1, 1, 'late')], { reviewer: 'Zoë' }), review([pin(1, 2, 'soft')], { reviewer: 'Kim' })];
  for (const id of ['premiere', 'finalcut', 'resolve', 'avid', 'reaper', 'audacity', 'audition', 'after-effects']) {
    const { text } = file(id, docs);
    assert.match(text, /b#1/, id);
    assert.doesNotMatch(text, /(Zoë|Zo\\u00eb|Kim):b#1/, id);
  }
});

test('Resolve: a stretch ends on the frame the other editors end it on, and a comma is a decimal point', () => {
  const doc = review([span(1, 1.03, 2.05, 'a')]), at = onFrames([{ t: 1.03, end: 2.05 }], 25)[0];
  assert.match(file('resolve', doc, { fps: 25 }).text, new RegExp(`\\|D:${at.length}\\r`));
  assert.equal(file('premiere', doc, { fps: '23,976' }).text, file('premiere', doc, { fps: '23.976' }).text);
  assert.deepEqual(file('midi', doc, { bpm: '97,5' }).bytes, file('midi', doc, { bpm: 97.5 }).bytes);
});

test('After Effects: the script runs, keeps markers that are there, and can be run twice', () => {
  const { text } = file('after-effects', hard);
  assert.ok(/^[\x00-\x7e]*$/.test(text), 'plain ASCII');
  assert.doesNotMatch(text.replace(/"(?:[^"\\]|\\.)*"/g, '""'), /=>|\blet\b|\bconst\b|`|\.\.\.|\.(forEach|map|trim|indexOf)\(/, 'nothing newer than ES3');
  class CompItem {}
  class MarkerValue { constructor(c) { this.comment = c; } }
  const keys = [], said = [], undo = [];
  const comp = Object.assign(new CompItem(), { name: 'Intro', duration: 20, frameDuration: 1 / 24, markerProperty: {
    get numKeys() { return keys.length; }, keyTime: (i) => keys[i - 1].t, keyValue: (i) => keys[i - 1].m,
    nearestKeyIndex: (t) => 1 + keys.reduce((b, k, i) => (Math.abs(k.t - t) < Math.abs(keys[b].t - t) ? i : b), 0),
    setValueAtTime: (t, m) => { const i = keys.findIndex((k) => Math.abs(k.t - t) < 1e-6); if (i >= 0) keys[i] = { t, m }; else { keys.push({ t, m }); keys.sort((a, b) => a.t - b.t); } } } });
  const app = { project: { activeItem: null }, beginUndoGroup: (n) => undo.push(n), endUndoGroup: () => undo.push('end') };
  const run = () => vm.runInNewContext(text, { app, CompItem, MarkerValue, alert: (s) => said.push(s) });
  run();
  assert.match(said.pop(), /^Open the composition/); assert.equal(undo.length, 0);
  app.project.activeItem = comp;
  keys.push({ t: 2.5, m: { comment: 'mine' } });
  run();
  assert.equal(keys.length, 7); assert.ok(keys.some((k) => k.m.comment === 'mine'), 'the marker that was there stays');
  assert.deepEqual(keys.slice(0, 4).map((k) => Math.round(k.t * 24)), [0, 1, 60, 61]);
  assert.equal(keys[0].m.comment, `Zoë: ${ODD.replace('\t', ' ')} (b#1)`);
  assert.deepEqual([keys[3].m.duration, keys[3].m.label, keys[0].m.label], [1.5, 9, 1]);
  assert.match(said.pop(), /^6 notes added as markers to Intro\.\n2 after the end/);
  run();
  assert.equal(keys.length, 7); assert.match(said.pop(), /^0 notes added.*\n6 already there/);
  assert.deepEqual(undo.slice(0, 2), ['Add review notes', 'end']);
});

test('Avid: eight columns, one line a note, no two markers on top of each other', () => {
  const r = file('avid', review([span(1, 1, 3, 'a long\tstretch'), pin(2, 2, 'inside it', 'dislike'), span(3, 5, 6, 'free', 'like')]), { fps: 24 });
  assert.equal(r.text, 'Zoë\t01:00:01:00\tV1\tYellow\ta long stretch (until 01:00:03:00) (b#1)\t1\t\tYellow\nZoë\t01:00:02:00\tV1\tRed\tinside it (b#2)\t1\t\tRed\nZoë\t01:00:05:00\tV1\tGreen\tfree (b#3)\t24\t\tGreen\n');
  assert.match(r.say[0], /accents/);
  assert.match(file('avid', review([pin(1, 1, 'x')], { reviewer: '' }), { track: 'tc1' }).text, /^Review\t01:00:01:00\tTC1\t/);
  assert.throws(() => file('avid', hard, { track: 'video' }), /like V1, A2/);
  for (const line of file('avid', hard).text.trimEnd().split('\n')) assert.equal(line.split('\t').length, 8);
});

test('Unreal: the script runs against a stand-in for the editor', (t) => {
  const bin = having('json');
  if (!bin) return t.skip('no Python');
  const f = join(dir, 'notes.py');
  writeFileSync(f, file('sequencer', hard).text);
  assert.ok(/^[\x00-\x7e]*$/.test(file('sequencer', hard).text));
  const out = python(bin, `
import sys, types, json, io, contextlib
u = types.ModuleType('unreal')
class Struct:
    def __init__(self): self.d = {'comment': '', 'label': ''}
    def set_editor_property(self, k, v): self.d[k] = v
    def get_editor_property(self, k): return self.d[k]
class FrameNumber:
    def __init__(self, v): self.value = v
class Seq:
    def __init__(self): self.m = []
    def get_display_rate(self): return types.SimpleNamespace(numerator=30000, denominator=1001)
    def get_playback_start(self): return 100
    def get_marked_frames_from_sequence(self): return list(self.m)
    def add_marked_frame_to_sequence(self, m, time_unit=None): self.m.append(m); return len(self.m) - 1
    def sort_marked_frames(self): self.m.sort(key=lambda m: m.d['frame_number'].value)
    def modify(self): pass
    def get_name(self): return 'Intro'
u.MovieSceneMarkedFrame, u.FrameNumber = Struct, FrameNumber
u.LinearColor = lambda *a: a
u.ScopedEditorTransaction = lambda name: contextlib.nullcontext()
u.AppMsgType = types.SimpleNamespace(OK=0)
said = []
u.log = lambda s: None
u.EditorDialog = types.SimpleNamespace(show_message=lambda *a: said.append(a[1]))
seq = [None]
u.LevelSequenceEditorBlueprintLibrary = types.SimpleNamespace(get_focused_level_sequence=lambda: seq[0], get_current_level_sequence=lambda: seq[0], refresh_current_level_sequence=lambda: None)
sys.modules['unreal'] = u
code = open(sys.argv[1], encoding='utf8').read()
exec(code, {}); seq[0] = Seq(); exec(code, {}); exec(code, {})
print(json.dumps([said, [[m.d['frame_number'].value, m.d['label'], m.d['comment']] for m in seq[0].m]]))`, f);
  const [said, marks] = out, fr = (s) => 100 + Math.round((s * 30000) / 1001);
  assert.match(said[0], /^Open the Level Sequence/);
  assert.deepEqual(said.slice(1), ['6 of 6 review notes added as marked frames to Intro.', '0 of 6 review notes added as marked frames to Intro.']);
  assert.deepEqual(marks.map((m) => m[0]), [100, 101, fr(2.5), fr(10.01), fr(3599.98), fr(3601.5)]);
  assert.ok(marks[0][2].includes('遅すぎる 🎬')); assert.match(marks[2][2], /until frame 220 \(4\.00 s\)$/);
});

test('MIDI: markers at the right second at any tempo, checked with mido when it is here', (t) => {
  const quiet = file('midi', hard);
  assert.equal(Buffer.from(quiet.bytes.slice(0, 4)).toString(), 'MThd');
  assert.deepEqual([...quiet.bytes.slice(8, 12)], [0, 0, 0, 1], 'one track: Ardour reads the markers of the last track with MIDI in it, and no other');
  assert.match(quiet.say[0], /accents/);
  assert.deepEqual(file('midi', review([pin(1, 1, 'It’s “late” … ok')], { reviewer: '', title: 'x' })).say, [], 'curly quotes become plain ones');
  assert.throws(() => file('midi', hard, { bpm: 'fast' }), /beats a minute/);
  const bin = having('mido');
  if (!bin) return t.skip('mido is not here');
  for (const bpm of [120, 97.5, 174]) {
    const f = join(dir, `${bpm}.mid`);
    writeFileSync(f, file('midi', hard, { bpm }).bytes);
    const got = python(bin, `
import sys, json, mido
m = mido.MidiFile(sys.argv[1], charset='utf8')
tempo = [e.tempo for e in m.tracks[0] if e.type == 'set_tempo'][0]
at, out = 0, []
for e in m.tracks[0]:
    at += e.time
    if e.type == 'marker': out.append([mido.tick2second(at, m.ticks_per_beat, tempo), e.text])
print(json.dumps([mido.tempo2bpm(tempo), out, m.length, m.type]))`, f);
    assert.ok(Math.abs(got[0] - bpm) < 0.001);
    [0, 0.01, 2.5, 10.01, 3599.98, 3601.5].forEach((s, i) => assert.ok(Math.abs(got[1][i][0] - s) < 0.001, `${bpm}: ${got[1][i]}`));
    assert.match(got[1][2][1], /Good pace \[to 0:04\.000\] \(b#3\)/);
    assert.ok(got[2] > 3605.25);
  }
});

test('Reaper, Audition and Audacity: the columns their own files have', () => {
  const doc = review([pin(1, 3723.4501, 'late, "very"', 'dislike'), span(2, 1, 2.5, 'ok', 'like')]);
  assert.equal(file('reaper', doc).text, "#,Name,Start,End,Length,Color\nR1,Zoë: ok (b#2),1.000,2.500,1.500,30A46C\nM1,Zoë: late; 'very' (b#1),3723.450,,,E5484D\n");
  assert.equal(file('audition', doc).text, "\ufeffName\tStart\tDuration\tTime Format\tType\tDescription\nZoë: ok\t0:01.000\t0:01.500\tdecimal\tCue\tZoë: ok | like, b#2\nZoë: late, 'very'\t1:02:03.450\t0:00.000\tdecimal\tCue\tZoë: late, 'very' | dislike, b#1\n");
  assert.equal(file('audacity', doc).text, '1.000000\t2.500000\tZoë: ok (b#2)\n3723.450100\t3723.450100\tZoë: late, "very" (b#1)\n');
});

test('markers from an editor become key moments', () => {
  const read = (name, text, options = {}, bytes) => from.markers.read({ files: [{ name, text, bytes: bytes || new TextEncoder().encode(text) }], options: { fps: 30, start: 'auto', ...options } });
  const moments = (...a) => JSON.parse(read(...a).files[0].text).moments;
  // Shapes copied from files the apps wrote: Reaper (github.com/mokabyls/reaper2gma3), Audition (github.com/zombak/csvtocue), Avid
  // (github.com/snorkem/avid-media-composer-scripts), Resolve (github.com/X-Raym/REAPER-ReaScripts issue 17), Premiere
  // (github.com/dsebastien/adobe-premiere-chapters-to-youtube)
  assert.deepEqual(moments('r.csv', '#,Name,Start,End,Length,Color\nR1,Introduction,0.000,86.000,86.000,\nM5,Intro Musique,38.131,,,F2FF00\n'), [{ t: 0, label: 'Introduction' }, { t: 38.131, label: 'Intro Musique' }]);
  assert.deepEqual(moments('a.csv', '\ufeffName\tStart\tDuration\tTime Format\tType\tDescription\nNinth\t1:08:02.786\t0:00.000\tdecimal\tCue\t\nFirst\t1:34.813\t0:00.000\tdecimal\tCue\t\n'), [{ t: 94.813, label: 'First' }, { t: 4082.786, label: 'Ninth' }]);
  assert.deepEqual(moments('avid.txt', 'afichera\t01:00:52:15\tV1\tRed\tHit\t1\t\tRed\nafichera\t01:03:12:20\tV1\tRed\t?\t1\t\tRed\n', { fps: 24 }), [{ t: 52.625, label: 'Hit' }, { t: 192.833, label: '?' }]);
  assert.deepEqual(moments('m.edl', 'TITLE: Wake\nFCM: NON-DROP FRAME\n\n001  001      V     C        01:00:01:15 01:00:01:16 01:00:01:15 01:00:01:16  \n |C:ResolveColorGreen |M:Marker 1 |D:1\n'), [{ t: 1.5, label: 'Marker 1' }]);
  const premiere = 'Marker Name\tDescription\tIn\tOut\tDuration\tMarker Type\r\nJump "now"\t\t00:00:01:12\t00:00:01:12\t00:00:00:00\tComment\r\n\tlands 着地\t00:00:02:00\t00:00:02:00\t00:00:00:00\tComment\r\n';
  const wide = new Uint8Array([0xff, 0xfe, ...Buffer.from(premiere, 'utf16le')]);
  assert.deepEqual(moments('p.csv', Buffer.from(wide).toString('utf8'), { fps: 24 }, wide), [{ t: 1.5, label: 'Jump "now"' }, { t: 2, label: 'lands 着地' }]);
  assert.deepEqual(moments('l.txt', '0.500000\t0.500000\tPress\n1.250000\t2.000000\t"Land"\n'), [{ t: 0.5, label: 'Press' }, { t: 1.25, label: '"Land"' }]);
  assert.deepEqual(moments('df.edl', file('resolve', hard, { fps: 29.97, start: '01:00:00;00' }).text, { fps: 29.97 }).map((m) => m.t.toFixed(1)), ['0.0', '0.0', '2.5', '10.0', '3600.0', '3601.5']);
  assert.equal(moments('x.csv', 'Marker Name\tIn\nlate\t02:00:10:00\n', { start: '01:59:00:00' })[0].t, 70);
  for (const id of ['avid', 'reaper', 'audition', 'audacity', 'resolve']) moments(`x.${id}`, file(id, hard).text, { fps: id === 'avid' ? 24 : 30 }).forEach((m, i) => assert.ok(Math.abs(m.t - [0, 0, 2.5, 10.01, 3599.98, 3601.5][i]) < 0.05, `${id}: ${m.t}`));
  const r = read('take 1.edl', file('resolve', hard).text);
  assert.equal(r.files[0].name, 'take 1.moments.json'); assert.match(r.say.join(' '), /at 30 frames a second, from 01:00:00:00\. .*6 markers from DaVinci Resolve/);
  assert.throws(() => read('r.csv', '#,Name,Start,Color\n1,Intro,5.1.00,0'), /choose Seconds/);
  assert.throws(() => read('p.csv', 'Marker Name\tIn\nx\t00:00:01:28', { fps: 24 }), /Check the frame rate/);
  assert.throws(() => read('x.csv', 'Marker Name\tIn\nx\t00:00:01:00', { start: '01:00:00:00' }), /1 marker is before 01:00:00:00/);
  assert.throws(() => read('notes.txt', 'hello'), /not a marker list/);
  assert.throws(() => read('r.csv', '#,Name,Start,End,Length,Color\n'), /no markers in it/);
});

test('Kdenlive: guides on their frames, in the colors of its own categories', () => {
  const list = JSON.parse(file('kdenlive', hard, { fps: 25 }).text), kinds = { dislike: 8, change: 4, like: 3, idea: 1 };
  assert.deepEqual(list.slice(0, 3).map((g) => [g.pos, g.duration, g.type]), [[0, 0, kinds.dislike], [1, 0, kinds.change], [63, 37, kinds.like]]);
  assert.match(list[0].comment, /^Zoë: Too "long".*遅すぎる 🎬 é \(b#1\)$/);
  assert.equal(new Set(list.map((g) => g.pos)).size, list.length);
  assert.ok(list.every((g) => Number.isInteger(g.pos) && [...g.comment].length < 330));
});
