// Connections (connect/): the list, the command line and the one-file page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { connections, exportNotes, connectPage, pageTemplate } from '../tools/connect.mjs';
import { timedNotes, frameRate, allNotes } from '../connect/notes.mjs';
import { check as formatCheck } from '../tools/format.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
const sam = read('examples/cutscene-timing/feedback/cutscene-timing-r1-sam.feedback.json');
const team = readdirSync(join(root, 'examples/team-review/feedback')).map((f) => read(`examples/team-review/feedback/${f}`));
const card = [read('test/code/card-r1.feedback.json'), read('test/code/review.json')]; // a pick with values, and the review it was made on
const DOCS = { timed: [sam], notes: team, values: card };
const plain = (r) => r.text ?? Buffer.from(r.bytes).toString('base64');

test('a note someone resolved, in their own file or a colleague\'s, is not written out as open, and replies come once', () => {
  const doc = (reviewer, team, marks) => ({ review: 'x', round: 1, reviewer, status: 'sent', options: { c: { label: 'C', marks: marks.map((label, i) => ({ n: i + 1, id: `${reviewer}${i}`, kind: 'pin', meaning: 'change', on: [], region: 'center', at: [0.5, 0.5], label, t: i })) } }, team });
  const sam = doc('Sam', [{ on: 'c#1', id: 'Sam0', resolved: { done: true, at: '1' } }], ['one', 'two', 'three']);
  const lee = doc('Lee', [{ on: 'Sam:c#2', id: 'Sam1', resolved: { done: true, at: '2' } }, { on: 'Sam:c#3', id: 'Sam2', replies: [{ text: 'agreed', at: '3' }] }], ['four']);
  assert.deepEqual(allNotes([sam, lee], { all: false }).map((x) => x.ref), ['Sam:c#3', 'Lee:c#1']);
  assert.deepEqual(timedNotes([sam, lee]).map((x) => x.ref), ['Lee:c#1', 'Sam:c#3']);
  assert.equal(allNotes([sam, lee], { all: false })[0].body.split('agreed').length, 2);
  assert.equal(sam.options.c.marks[0].resolved, undefined, 'the file itself stays as it was');
});

test('every connection says what it is, how to use the file, and has a guide', async () => {
  for (const way of ['to', 'from']) for (const c of await connections(way)) {
    for (const k of ['id', 'name', 'group', 'what']) assert.ok(typeof c[k] === 'string' && c[k], `${way}/${c.id}: ${k}`);
    assert.ok(existsSync(join(root, 'connect', way, `${c.id}.mjs`)), `${c.id} is in a file with its own name`);
    assert.ok(Array.isArray(c.how) && c.how.length, `${c.id}: how`);
    assert.ok(existsSync(join(root, 'docs/connect', `${c.guide || c.id}.md`)), `docs/connect/${c.guide || c.id}.md`);
    for (const [k, o] of Object.entries(c.options || {})) assert.ok(o.label && o.value !== undefined, `${c.id}.${k}`);
    if (way === 'to') { assert.ok(['timed', 'notes', 'values'].includes(c.takes), c.id); assert.ok(c.ext, c.id); assert.equal(typeof c.write, 'function'); }
    else { assert.ok(Array.isArray(c.accept), c.id); assert.equal(typeof c.read, 'function'); }
  }
});

test('every app gets a file from a real review, the same from the page as from the command line', async () => {
  const html = connectPage(), js = /<script type="module">([\s\S]*?)<\/script>/.exec(html)[1];
  const modules = js.slice(0, js.indexOf('const ORDER')).replace(/<\\\/script/g, '</script').replace(/<\\!--/g, '<!--');
  const M = vm.runInNewContext(`${modules}\nM`, { TextEncoder, TextDecoder, Uint8Array, URL, Buffer: undefined, atob, btoa });
  for (const c of await connections('to')) {
    const docs = DOCS[c.takes], opt = c.takes === 'timed' ? { option: 'a' } : {};
    const r = exportNotes(c, docs, opt);
    assert.ok(r.count > 0 && plain(r).length > 20, c.id);
    assert.match(r.file, new RegExp(`${c.ext}$`));
    assert.equal(plain(exportNotes(M[`to/${c.id}.mjs`].default, docs, opt)), plain(r), `${c.id}: the page writes the same file`);
  }
});

test('timed notes: stretches, other moments of the same note, tried timing, several people', () => {
  assert.deepEqual(timedNotes([sam], 'b').map((x) => [x.t, x.end, x.ref]), [[0, 3.5, 'b#1'], [0.5, 1.5, 'b#timing']]);
  const doc = { review: 'x', round: 1, reviewer: 'Lee', options: { a: { marks: [{ n: 1, kind: 'pin', meaning: 'change', label: 'late', t: 1, also: { times: [2.5] } }, { n: 2, kind: 'pin', t: 0.5, resolved: { by: 'Ana' } }, { n: 3, kind: 'pin' }] } } };
  assert.deepEqual(timedNotes([doc], 'a').map((x) => [x.t, x.ref]), [[1, 'a#1'], [2.5, 'a#1']], 'settled notes and notes with no time stay out');
  const two = timedNotes([doc, { ...doc, reviewer: 'Ana' }], 'a');
  assert.deepEqual([...new Set(two.map((x) => x.ref))].sort(), ['Ana:a#1', 'Lee:a#1']);
  assert.ok(allNotes([doc, { ...doc, reviewer: 'Ana' }]).some((x) => x.ref === 'Ana:a#1'));
  assert.deepEqual(frameRate(24), { fps: 24, base: 24, ntsc: false });
  assert.equal(frameRate('23.976').ntsc, true); assert.equal(frameRate(29.97).base, 30);
  assert.throws(() => frameRate(12.5), /whole number/);
});

test('values: what the pick changes, with units from the review.json, or why there is nothing to write', async () => {
  const [fb, review] = card, css = (await connections('to')).find((x) => x.id === 'css'), say = (docs) => { try { return exportNotes(css, docs); } catch (e) { return e.message; } };
  assert.equal(exportNotes(css, card).count, 7);
  assert.match(say([fb]).say.join(), /add the review\.json/);
  assert.match(say([{ ...fb, pick: null, apply: undefined }]), /no option is picked/);
  assert.match(say([{ ...fb, apply: undefined }, review]), /"Round", has the same values as today/);
  assert.match(say([review]), /this is the review itself/);
  assert.match(say([fb, { ...review, review: 'other' }]), /the review\.json is for "other"/);
  assert.match(say([{ ...fb, reviewer: 'Sam' }, { ...fb, reviewer: 'Lee', pick: 'today' }]), /picked different options/);
  assert.match(say([{ ...fb, reviewer: 'Sam' }, { ...fb, reviewer: 'Lee' }]).text, /reviewed by Sam, Lee/);
  assert.equal(exportNotes((await connections('to')).find((x) => x.id === 'resolve'), [sam, review], { option: 'a' }).count > 0, true, 'a review.json among the files is no feedback');
});

test('the command: lists the apps, writes the file, and says what went wrong in words', async () => {
  const cli = join(root, 'bin/betterartifacts.mjs'), src = 'examples/cutscene-timing/feedback/cutscene-timing-r1-sam.feedback.json';
  const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8', cwd: root });
  assert.match(run('connect').stdout, /DaVinci Resolve/);
  const out = join(mkdtempSync(join(tmpdir(), 'connect-')), 'n.edl');
  const ok = run('export', src, '--to', 'resolve', '--option', 'b', '--fps', '24', '--out', out);
  assert.match(ok.stdout, /2 notes for DaVinci Resolve/);
  assert.match(readFileSync(out, 'utf8'), /01:00:00:00 01:00:00:01/);
  assert.match(run('export', src, '--to', 'nowhere').stderr, /no connection "nowhere"[\s\S]*resolve/);
  assert.match(run('export', src, '--to', 'resolve', '--option', 'z').stderr, /no option "z"/);
  assert.match(run('export', 'examples/team-review/feedback', '--to', 'resolve').stderr, /no note here has a time/);
  assert.match(run('export', src, '--to', 'resolve', '--color', 'red').stderr, /--color: not known\. .*DaVinci Resolve takes --fps/);
  assert.match(run('export', 'package.json', '--to', 'resolve').stderr, /not a feedback file/);
  execFileSync(process.execPath, [cli, 'connect', 'page', join(out, '../page.html')], { cwd: root });
  assert.doesNotMatch(readFileSync(join(out, '../page.html'), 'utf8'), /https?:\/\/(?!github\.com|youtouch\.github\.io|www\.w3\.org)[\w.]+\/[^"'\s]*\.(js|css)/, 'the page loads nothing');
});

test('an app can make a review page itself: the template and the Python that fills it', (t) => {
  const tpl = pageTemplate();
  for (const slot of ['RK-TITLE', '/*RK-CONFIG*/', '/*RK-FILES*/']) assert.equal(tpl.split(slot).length, 2, `${slot} is there once`);
  const py = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
  if (!py) return t.skip('no Python');
  const dir = mkdtempSync(join(tmpdir(), 'app-page-')), out = join(dir, 'page.html');
  execFileSync(process.execPath, [join(root, 'tools/connect.mjs'), 'template', join(dir, 'template.html')]);
  const code = `import sys; sys.path.insert(0, sys.argv[1]); from review_page import *
spec, files = image_review("Hero pose", "Hero </script> pose", [("Today", sys.argv[3]), ("Wider", sys.argv[3])], size=(320, 200))
write_page(sys.argv[2] + "/template.html", sys.argv[2] + "/page.html", spec, files)`;
  const pic = join(root, 'engines/unreal/BetterArtifacts/Resources/Icon128.png');
  execFileSync(py, ['-c', code, join(root, 'connect/apps'), dir, pic]);
  const html = readFileSync(out, 'utf8'), json = (id) => JSON.parse(new RegExp(`id="${id}">\\n([\\s\\S]*?)\\n</script>`).exec(html)[1]);
  assert.equal(json('rk-config').title, 'Hero </script> pose');
  assert.deepEqual(json('rk-config').options.map((o) => [o.id, o.label]), [['today', 'Today'], ['a', 'Wider']]);
  assert.match(json('rk-files')['a.png'], /^data:image\/png;base64,/);
  assert.deepEqual(formatCheck(json('rk-config')).errors, []);
});
