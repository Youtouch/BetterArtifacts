// The commands an agent makes pages with: show, look, --help on each tool, and what they say when something is wrong.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { writePng } from '../tools/png.mjs';
import { browsers, reading } from '../tools/look.mjs';
import { lostFiles } from '../tools/review.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (cwd, tool, ...a) => { const r = spawnSync(process.execPath, [join(root, tool), ...a], { cwd, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const made = []; after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const temp = () => { const d = mkdtempSync(join(tmpdir(), 'make-')); made.push(d); return d; }, png = (w, h, a = 255) => { const data = Buffer.alloc(w * h * 4, 120); for (let i = 3; i < data.length; i += 4) data[i] = a; return writePng({ w, h, data }); };
const wav = () => { const b = Buffer.alloc(44 + 800); b.write('RIFF', 0); b.writeUInt32LE(836, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(800, 40); return b; };
const config = (page) => JSON.parse(/id="rk-config">\n([\s\S]*?)\n<\/script>/.exec(readFileSync(page, 'utf8'))[1]);

test('show: pictures side by side, the one in use first, names and lines of its own, one file', () => {
  const d = temp(); mkdirSync(join(d, 'logos'));
  for (const n of ['logo fox.png', 'logo owl.png', 'logo now.png']) writeFileSync(join(d, 'logos', n), png(200, 100, n.includes('owl') ? 0 : 255));
  const r = run(d, 'tools/show.mjs', 'logos', '--out', 'reviews/logo', '--now', 'logo now', '--as', 'logo fox.png=The fox: friendlier', '--title', 'Logo');
  assert.equal(r.code, 0, r.out); assert.match(r.out, /^today: Now \(logo now\.png, 200x100\)\na: The fox /); assert.match(r.out, /one file, it can be sent by itself/); assert.match(r.out, /look\.mjs/);
  const c = config(join(d, 'reviews/logo/index.html'));
  assert.deepEqual(c.options.map((o) => [o.id, o.label, o.summary]), [['today', 'Now', 'logo now.png'], ['a', 'The fox', 'friendlier'], ['b', 'Owl', 'logo owl.png']]);
  assert.equal(c.stage.width / c.stage.height, 2); assert.equal(c.maker, undefined, 'the page speaks of an agent'); assert.match(c.css ?? readFileSync(join(d, 'reviews/logo/index.html'), 'utf8'), /conic-gradient/, 'see-through pictures on squares');
  const mia = run(d, 'tools/show.mjs', 'logos/logo fox.png', 'logos/logo owl.png', '--out', 'mia', '--from', 'Mia');
  assert.equal(mia.code, 0, mia.out); assert.equal(config(join(d, 'mia/index.html')).from, 'Mia');
  assert.equal(run(d, 'tools/review.mjs', 'reviews/logo/review.json', 'again').code, 0, 'its review.json builds by itself');
});

test('show: clips in step with moments, sounds; and what it says when it cannot', () => {
  const d = temp(), clip = join(root, 'examples/dash-clips'), clips = readdirSync(clip, { recursive: true }).map(String).filter((f) => /\.mp4$/.test(f)).slice(0, 2).map((f) => join(clip, f));
  assert.equal(clips.length, 2);
  const r = run(d, 'tools/show.mjs', ...clips, '--out', 'dash', '--moment', '0.4 Dash starts', '--moment', '0.1s Ready');
  assert.equal(r.code, 0, r.out);
  const c = config(join(d, 'dash/index.html'));
  assert.ok(c.loop > 0); assert.deepEqual(c.moments, [{ t: 0.1, label: 'Ready' }, { t: 0.4, label: 'Dash starts' }]);
  writeFileSync(join(d, 'a.wav'), wav()); writeFileSync(join(d, 'b.wav'), wav()); writeFileSync(join(d, 'art.xcf'), 'x'); writeFileSync(join(d, 'raw.cr2'), 'x'); writeFileSync(join(d, 'x.png'), png(8, 8)); writeFileSync(join(d, 'p.html'), '<p>');
  assert.equal(run(d, 'tools/show.mjs', 'a.wav', 'b.wav', '--out', 's').code, 0);
  const says = (re, ...a) => { const x = run(d, 'tools/show.mjs', ...a); assert.notEqual(x.code, 0); assert.match(x.out, re); };
  says(/art\.xcf: a page can't show this\. Export it from GIMP/, 'x.png', 'art.xcf', '--out', 'o');
  says(/raw\.cr2 can't be read: There is no picture inside.*Export it as JPEG\.\n/, 'x.png', 'raw.cr2', '--out', 'o');
  says(/give at least two/, 'x.png', '--out', 'o');
  says(/--now y: not one of the files \(x\.png, a\.wav\)/, 'x.png', 'a.wav', '--now', 'y', '--out', 'o');
  says(/write the seconds, then the name/, 'x.png', 'a.wav', '--moment', 'start', '--out', 'o');
  says(/tools\/pages\.mjs/, 'p.html', 'x.png', '--out', 'o');
  says(/set\.mjs choose/, ...Array.from({ length: 10 }, () => 'x.png'), '--out', 'o');
  says(/no option --limt/, 'x.png', 'a.wav', '--limt', '--out', 'o');
  says(/--out <folder>/, 'x.png', 'a.wav');
  assert.ok(!existsSync(join(d, 'o')), 'nothing made when it cannot');
});

test('a build names pictures that are missing or outside the folder', () => {
  const d = temp(); mkdirSync(join(d, 'r/shots'), { recursive: true }); writeFileSync(join(d, 'r/shots/b.png'), png(4, 4)); writeFileSync(join(d, 'out.png'), png(4, 4));
  const spec = (pic) => JSON.stringify({ review: 'x', title: 'X', question: 'Which?', search: 's', tokens: { shot: 'image =shots/b.png ?The shot' }, panels: [{ image: '{shot}' }], options: [{ id: 'today', label: 'T', summary: 'Now' }, { id: 'a', label: 'A', summary: 'Like b.png but wider', tokens: { shot: pic } }] });
  const build = (pic) => { writeFileSync(join(d, 'r/review.json'), spec(pic)); return run(d, 'tools/review.mjs', 'r/review.json', 'page'); };
  const away = build('../out.png');
  assert.equal(away.code, 1); assert.match(away.out, /error: \.\.\/out\.png: files have to be in the folder of review\.json/);
  assert.match(build('shots/b.jpg').out, /warn: shots\/b\.jpg: no such file beside review\.json; there is shots\/b\.png/);
  const good = build('shots/b.png'); assert.equal(good.code, 0); assert.doesNotMatch(good.out, /warn|error/);
  for (const e of readdirSync(join(root, 'examples'))) { const f = join(root, 'examples', e, 'review.json'); if (existsSync(f)) assert.deepEqual(lostFiles(JSON.parse(readFileSync(f, 'utf8')), join(root, 'examples', e)), { outside: [], missing: [] }, e); }
});

test('every tool an agent runs says its options with --help', () => {
  for (const [t, ...a] of [['review.mjs'], ...['new', 'read', 'apply', 'next', 'merge', 'issues', 'wait', 'split', 'capture', 'ask', 'doctor'].map((c) => ['review.mjs', c]), ['set.mjs'], ['set.mjs', 'compare'], ['pages.mjs'], ['show.mjs'], ['look.mjs'], ['check.mjs'], ['build.mjs']]) {
    const r = run(tmpdir(), `tools/${t}`, ...a, '--help');
    assert.equal(r.code, 0, `${t} ${a}`); assert.match(r.out, new RegExp(`^usage: node tools/${t.replace('.', '\\.')}${a[0] && t === 'review.mjs' ? ` ${a[0]}` : ''}`), `${t} ${a}`);
  }
  assert.match(run(tmpdir(), 'bin/betterartifacts.mjs', 'help', 'compare').out, /--note/);
});

test('docs/HTML-PANEL.md: its example builds clean', () => {
  const d = temp(); writeFileSync(join(d, 'review.json'), /```json\n([\s\S]*?)```/.exec(readFileSync(join(root, 'docs/HTML-PANEL.md'), 'utf8'))[1]);
  const r = run(d, 'tools/review.mjs', 'review.json', 'out'); assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out, /warn|error/);
});

test('look: reads what the page says of itself, and finds browsers where they are kept', () => {
  assert.deepEqual(reading('<div class="rk-audit" role="region"><b>Layout audit: 1 problem</b> <button class="rk-x">×</button><ol><li>cut off · Tweak · “Dash &amp; run”</li></ol></div>'), { ran: true, stopped: '', found: ['cut off · Tweak · “Dash & run”'] });
  assert.equal(reading('<pre style="color:#b00;padding:16px">Review kit: no options</pre>').stopped, 'Review kit: no options');
  assert.equal(reading('<script>`<pre style="color:#b00">Review kit: ${x}</pre>`</script><div class="rk-audit"><button>×</button></div>').stopped, '', 'the kit has the words in its source');
  const h = temp(), exe = join(h, '.cache/ms-playwright/chromium-1200/chrome-linux/chrome'); mkdirSync(join(exe, '..'), { recursive: true }); writeFileSync(exe, '');
  assert.deepEqual(browsers({ env: {}, platform: 'linux', home: h }), [exe]);
});

const chrome = browsers()[0];
test('look: a picture of a built page, one option, the size of a phone', { skip: !chrome && 'no browser on this computer', timeout: 120000 }, () => {
  const d = temp();
  assert.equal(run(d, 'tools/review.mjs', join(root, 'examples/health-bar/review.json'), 'page').code, 0);
  const r = run(d, 'tools/look.mjs', 'page');
  assert.equal(r.code, 0, `${chrome}\n${r.out}`); assert.match(r.out, /picture: page\/look\.png \(1440x900\)/); assert.match(r.out, /no text cut off|to look at/);
  const b = readFileSync(join(d, 'page/look.png')); assert.equal(b.readUInt32BE(16), 1440); assert.ok(b.length > 20000, `${b.length} bytes: an empty page`);
  const one = run(d, 'tools/look.mjs', 'page', '--option', 'a', '--phone'); assert.equal(one.code, 0, one.out); assert.ok(existsSync(join(d, 'page/look-a-phone.png')));
  assert.match(run(d, 'tools/look.mjs', 'page', '--option', 'zz').out, /no option "zz" \(it has today, a/);
});

test('the build says what the person does there, for each kind of page', async () => {
  const { tellOf } = await import('../tools/review.mjs');
  assert.match(tellOf({ set: { ask: 'choose', limit: 6, items: [1, 2] }, from: 'Mia' }), /Keep \(Y\).*of 2 pictures; a count.*of the 6[\s\S]*send that file to Mia/);
  assert.match(tellOf({ set: { ask: 'changes', items: [1] } }), /1 picture, before and after.*Accept \(Y\) or Reject \(N\)[\s\S]*set\.mjs accept/);
  const clips = tellOf({ tokens: { clip: { type: 'image' } }, options: [{ tokens: { clip: 'a.mp4' } }, {}] });
  assert.match(clips, /compare 2 options.*in step/); assert.doesNotMatch(clips, /change the values/);
  assert.match(tellOf({ tokens: { gap: 'px 0..40 =12' }, options: [{}, {}] }, { alone: false }), /change the values[\s\S]*The folder opens/);
});

test('show: a moment of one clip only', () => {
  const d = temp(); for (const n of ['a.wav', 'b.wav']) writeFileSync(join(d, n), wav());
  const r = spawnSync(process.execPath, [join(root, 'tools/show.mjs'), 'a.wav', 'b.wav', '--out', 'o', '--moment', '0.1 Hit', '--moment', 'b.wav=0.05 Tail'], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const spec = JSON.parse(readFileSync(join(d, 'o/review.json'), 'utf8'));
  assert.deepEqual([spec.moments, spec.options[1].moments, spec.options[0].moments], [[{ t: 0.1, label: 'Hit' }], [{ t: 0.05, label: 'Tail' }, { t: 0.1, label: 'Hit' }], undefined]);
});

test('a page says its name at once: a slow phone shows the title and a turning ring, not a white sheet, until the kit has drawn it', () => {
  const dir = temp();
  writeFileSync(join(dir, 'review.json'), JSON.stringify({ review: 'w', title: 'Q & A <b>', question: 'Which?', tokens: { line: 'text =One' }, panels: [{ text: '{line}' }], options: [{ id: 'a', label: 'A', summary: 'x' }, { id: 'b', label: 'B', summary: 'x', tokens: { line: 'Two' } }] }));
  run(dir, 'tools/review.mjs', 'review.json', 'out');
  run(dir, 'tools/build.mjs', join(root, 'kit/starter.html'), 'own');
  for (const [f, title] of [['out', 'Q &amp; A &lt;b&gt;'], ['own', '']]) {
    const html = readFileSync(join(dir, f, 'index.html'), 'utf8'), at = html.indexOf('id="rk-wait"');
    assert.ok(at > 0 && at < html.indexOf('id="rk-config"'), 'before the config and the kit');
    assert.equal(html.split('id="rk-wait"').length, 2, 'once');
    assert.ok(html.includes(`<b>${title}`)); assert.match(html, /id="rk-wait" role="status" hidden/, 'a script shows it, so a preview that runs nothing never does');
    assert.match(html, /DOMContentLoaded',function\(\)\{w\.remove\(\)/);
  }
});
