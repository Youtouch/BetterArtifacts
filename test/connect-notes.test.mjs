// Nothing a person wrote may go missing on its way to another app, and an answer has to come back to its own note.
// test/fixtures/feedback/ holds files saved by Send on real pages: Lee answered Zoë's notes on the cutscene; Lea went through two sets of pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connections, exportNotes, pixels, pageTemplate } from '../tools/connect.mjs';
import { timedNotes, timedOption, feedbackIssues, roundOf } from '../connect/notes.mjs';
import { trackerNotes, repliesFrom } from '../connect/trackers.mjs';
import { picturesApart } from '../connect/layers.mjs';
import { reviewPictures } from '../connect/review-page.mjs';
import { encodePng } from '../connect/png.mjs';
import { readPsd } from '../connect/psd.mjs';
import { slug } from '../connect/pictures.mjs';
import { mergeFeedback, lastRoundOf, nextRound } from '../tools/rounds.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), at = (n) => join(root, 'test/fixtures/feedback', `${n}.feedback.json`);
const read = (n) => JSON.parse(readFileSync(at(n), 'utf8'));
const lee = read('cutscene-timing-r1-lee'), zoe = read('cutscene-timing-r1-zoe'), shoot = read('shoot-r1-lea'), theme = read('theme-r1-lea');
const app = async (id) => (await connections('to')).find((x) => x.id === id);

test('one person\'s own file: what they settled is out, who takes a note is in', () => {
  const list = feedbackIssues(lee);
  assert.deepEqual(list.map((x) => [x.ref, x.assignee || '']), [['a#1', 'Mia'], ['a#3', ''], ['a#timing', '']]);
  assert.match(list[0].body, /For Mia \(assigned by Lee\)/);
  assert.match(list[1].body, /The same note: also on option c; also at 6\.36 s/);
  assert.deepEqual(timedNotes([lee], 'a').map((x) => x.ref), ['a#1', 'a#timing', 'a#3', 'a#3', 'a#timing']);
});

test('several files on one timeline: settled by a colleague, replies, a note about another option, one person\'s newest file', async () => {
  const notes = timedNotes([lee, zoe], 'a');
  assert.ok(!notes.some((x) => /a#2$/.test(x.ref)), 'Lee resolved Zoë\'s a#2 and their own');
  assert.match(exportNotes(await app('premiere'), [lee, zoe], { option: 'a' }).text, /Logo[\s\S]*?Lee: agree, &quot;strongly&quot;/);
  assert.deepEqual(timedNotes([lee], 'c').map((x) => [x.t, x.ref]), [[4.13, 'a#3'], [6.36, 'a#3']], 'the same note on c');
  assert.deepEqual(timedOption([lee]), { ids: ['a', 'c'], option: 'a' });
  const older = { ...zoe, sentAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' };
  assert.equal(timedNotes([older, lee, zoe], 'a').length, notes.length);
  const merged = mergeFeedback([lee, zoe]);
  assert.deepEqual(roundOf([merged, lee]), [merged], 'a merged file stands for the people in it');
  assert.throws(() => roundOf([merged, { ...lee, reviewer: 'Kim' }]), /doesn't have Kim's notes/);
  assert.throws(() => roundOf([lee, shoot]), /different reviews/);
  assert.throws(() => roundOf([lee, { ...zoe, round: 2 }]), /rounds 1 and 2/);
});

test('what a file leaves out, it says', async () => {
  const r = exportNotes(await app('resolve'), [zoe], { option: 'a' });
  assert.match(r.say.join('\n'), /3 notes with no time are not in it: "First line, with "quotes"", "Second: line", "Overall: nice but slow"\./);
  assert.match(r.text, /dislike on cut \(a#3\)/, 'a drawing with no words says what it is on');
  assert.match(exportNotes(await app('jira'), [zoe]).say.join('\n'), /the overall note \("Overall: nice but slow"\)/);
  assert.match(exportNotes(await app('trello'), [zoe], { options: { all: true } }).text, /Overall: nice but slow/);
  assert.match(exportNotes(await app('trello'), [lee]).say.join('\n'), /1 note the team settled is left out/);
  assert.match(exportNotes(await app('trello'), [lee]).text, /^Timing: 3\.50-6\.50 s at 0\.5×/m);
});

test('a set of pictures: notes and rejected changes become issues, and their answers come back to the picture', async () => {
  assert.deepEqual(trackerNotes([theme]).map((x) => [x.ref, x.title]), [['today#1', 'This light "too" hard (pay.png)'], ['picture#cart', 'Rejected change (cart.png)'], ['picture#pay', 'Crop the left side, please (pay.png)']]);
  assert.match(exportNotes(await app('trello'), [theme]).text, /On the picture cart\.png: the change is rejected by Lea/);
  assert.match(feedbackIssues(shoot)[0].body, /Problem on DSC 03\.jpg, at 288, 192 px/);
  const taken = { ...theme, options: {}, overall: '', set: { ...theme.set, items: [{ id: 'home', file: 'home.png', verdict: 'accept', note: 'nice' }] } };
  assert.equal(feedbackIssues(taken).length, 0, 'words on a change they took ask for nothing');
  const issues = trackerNotes([theme]).map((x) => ({ id: x.ref, text: `[theme r1 ${x.ref}]`, state: 'done', said: `about ${x.part || x.ref}` }));
  const reply = JSON.parse(repliesFrom(issues).files[0].text);
  const back = Object.fromEntries(lastRoundOf(theme, reply, 1).items.map((x) => [x.key, x]));
  assert.deepEqual([back['picture#cart'].reply, back['picture#cart'].screen, back['picture#cart'].option], ['About cart.png', 'cart', 'a']);
  assert.equal(back['picture#pay'].said, 'Crop the left side,\nplease');
  const spec = { review: 'theme', round: 1, title: 'T', set: { ask: 'changes', items: ['cart', 'home', 'pay'].map((x) => ({ file: `${x}.png`, before: `before/${x}.png`, after: `after/${x}.png` })) } };
  assert.ok(['picture#cart', 'picture#pay'].every((k) => k in nextRound(spec, theme).reply.replies), 'the reply file has a place for each');
  const both = mergeFeedback([theme, { ...theme, reviewer: 'Sam', options: {}, set: { ...theme.set, items: [{ id: 'cart', file: 'cart.png', verdict: 'accept', note: 'fine by me' }] } }]);
  assert.match(feedbackIssues(both).find((x) => x.ref === 'picture#cart').body, /rejected by Lea/);
});

test('a set of pictures as layers: each picture with its own notes, where they were drawn', async () => {
  const apart = picturesApart(theme).options;
  assert.deepEqual(Object.entries(apart).map(([k, f]) => [k, f.label, f.stage]), [['pay-today', 'pay.png (before)', [800, 600]], ['pay-a', 'pay.png (after)', undefined]]);
  const url = async (w, h, c) => `data:image/png;base64,${Buffer.from(await encodePng({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(c) })).toString('base64')}`;
  const cfg = { review: 'theme', set: { ask: 'changes', items: [{ file: 'cart.png', before: 'b/cart.png', after: 'a/cart.png' }, { file: 'pay.png', before: 'b/pay.png', after: 'a/pay.png' }] } };
  const files = { 'b/pay.png': await url(400, 300, 200), 'a/pay.png': await url(400, 300, 90) };
  const page = { name: 'theme.html', bytes: new TextEncoder().encode(pageTemplate().replace('/*RK-CONFIG*/', () => JSON.stringify(cfg)).replace('/*RK-FILES*/', () => JSON.stringify(files))) };
  const ready = await reviewPictures({ docs: [theme], files: [page], picture: pixels });
  assert.deepEqual(Object.keys(ready.pictures), ['pay-today', 'pay-a']);
  const r = exportNotes(await app('psd'), [theme], { ready }), p = readPsd(r.bytes);
  assert.deepEqual([p.width, p.height, p.layers.map((l) => l.name)], [400, 300, ['pay.png (after)', 'pay.png (before)']]);
  const pin = p.layers[1].children.at(-1).children.find((l) => /this light/.test(l.name));
  assert.ok(pin.x <= 180 && pin.x + pin.width >= 180 && pin.y <= 120 && pin.y + pin.height >= 119, 'the pin is at 45% and 40% of the picture');
  const byName = await reviewPictures({ docs: [shoot], files: [{ name: 'dsc 03.png', bytes: await encodePng({ width: 64, height: 48, data: new Uint8ClampedArray(64 * 48 * 4) }) }], picture: pixels });
  assert.deepEqual(Object.keys(byName.pictures), ['DSC-03'], 'a picture given by itself is matched by its name');
});

test('the command line writes the .psd, also with the review.json among the files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notes-')), out = join(dir, 'n.psd'), review = join(dir, 'review.json');
  writeFileSync(review, readFileSync(join(root, 'examples/cutscene-timing/review.json')));
  const r = spawnSync(process.execPath, [join(root, 'tools/connect.mjs'), 'export', review, at('cutscene-timing-r1-lee'), '--to', 'psd', '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(readPsd(new Uint8Array(readFileSync(out))).layers.length);
});

test('an answer to the timing several people tried comes back, from a merged file too', () => {
  const merged = mergeFeedback([lee, zoe]);
  const got = lastRoundOf(merged, { replies: { 'a#timing': 'done: held it' } }, 1).items.find((x) => x.key === 'a#timing');
  assert.deepEqual([got.status, got.reply], ['done', 'Held it']);
  assert.match(got.said, /^Lee: 3\.50-6\.50 s at 0\.5×/);
  const spec = JSON.parse(readFileSync(join(root, 'examples/cutscene-timing/review.json'), 'utf8'));
  assert.ok('a#timing' in nextRound(spec, merged).reply.replies);
});

test('names in every script: two reviews stay two', async () => {
  assert.notEqual(slug('走る.psd'), slug('跳ぶ.psd')); assert.equal(slug('Été !'), 'ete');
  assert.match(exportNotes(await app('markdown'), [{ ...lee, review: 'カット' }]).file, /^カット-r1/);
  assert.match(exportNotes(await app('psd'), [{ ...lee, review: 'カット' }]).file, /^カット-r1/);
});

test('the add-ons\' reader takes the same notes: settled ones, replies, merged files, sets of pictures', (t) => {
  const py = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
  if (!py) return t.skip('no Python');
  const dir = mkdtempSync(join(tmpdir(), 'notes-')), merged = join(dir, 'm.json');
  writeFileSync(merged, JSON.stringify({ ...mergeFeedback([lee, zoe]), overall: 'Zoë "Z" Müller, 田中: slow\nNote: still\nLee: fine' }));
  const code = `import sys, json; sys.path.insert(0, sys.argv[1])
from review_notes import read_files, notes_of
print(json.dumps([[[n["ref"], n["who"], n["text"], n["resolved"], len(n["replies"]), n["shape"] and n["shape"].get("points")] for n in notes_of(read_files(f.split("|")))] for f in sys.argv[2:]]))`;
  const r = spawnSync(py, ['-B', '-c', code, join(root, 'connect/apps'), [at('cutscene-timing-r1-lee'), at('cutscene-timing-r1-zoe')].join('|'), [merged, at('cutscene-timing-r1-lee')].join('|'), at('theme-r1-lea')], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf8' } });
  assert.equal(r.status, 0, r.stderr);
  const [two, one, set] = JSON.parse(r.stdout);
  assert.deepEqual(two.filter((x) => x[3]).map((x) => `${x[1]} ${x[0]}`), ['Lee a#2', 'Zoë "Z" Müller, 田中 a#2']);
  assert.equal(two.find((x) => /Logo/.test(x[2]))[4], 1);
  assert.equal(one.filter((x) => x[0] === 'a#1').length, 1, 'the merged file and a file it holds count once');
  assert.deepEqual(one.filter((x) => x[0] === 'overall').map((x) => x.slice(1, 3)), [['Zoë "Z" Müller, 田中', 'slow'], ['Zoë "Z" Müller, 田中', 'Note: still'], ['Lee', 'fine']]);
  assert.deepEqual(set.map((x) => [x[0], x[5]]), [['today#1', [[0.45, 0.4]]], ['picture#pay', null], ['overall', null]]);
});
