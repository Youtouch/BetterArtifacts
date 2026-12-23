// People's own words: any language, any length, line breaks, and files as Windows writes them.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { applyToFiles, feedbackIssues, filesOf, issuesText, mergeFeedback, nextRound, picturesIn, specToHtml } from '../tools/review.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), tool = join(root, 'tools/review.mjs');
const run = (cwd, ...a) => execFileSync(process.execPath, [tool, ...a], { cwd, encoding: 'utf8' });
const dirOf = () => mkdtempSync(join(tmpdir(), 'ba-text-'));
let jsdom;
try { jsdom = createRequire(import.meta.url)('jsdom'); } catch {}
const inPage = { skip: !jsdom && 'jsdom not installed' };
const spec = (x = {}) => ({ review: 'words', round: 1, title: 'Bar', question: 'Which?', view: 'grid', stage: { width: 960, height: 540 }, tokens: { size: '0..100/0.5 =20 @Bar :Size', say: 'text =Hi @Bar :Words' }, panels: [{ text: '{say} {size}', title: 'Bar' }], options: [{ id: 'today', label: 'Today', summary: 'Now.' }, { id: 'a', label: 'Wide', summary: 'More.', tokens: { size: 40 } }], ...x });
const opened = [];
after(() => { for (const w of opened) w.close(); });
async function load(json, name) {
  const kit = readFileSync(join(root, 'kit/review-kit.js'), 'utf8').replace(/<\/script/g, '<\\/script');
  const dom = new jsdom.JSDOM(specToHtml(json, 'review-kit.js').replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => `<script>${kit}</script>`), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/', virtualConsole: new jsdom.VirtualConsole(),
    // jsdom has no layout: a picture area with a size, so the marks are drawn
    beforeParse(w) { for (const [k, v] of [['clientWidth', 600], ['clientHeight', 400]]) Object.defineProperty(w.HTMLElement.prototype, k, { get: () => v }); if (name) w.localStorage.setItem('rk:reviewer', name); w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {}; w.ResizeObserver = class { observe() {} disconnect() {} }; if (!w.CSS) w.CSS = {}; w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&'); },
  });
  opened.push(dom.window);
  await new Promise((r) => setTimeout(r, 60));
  return { w: dom.window, d: dom.window.document, S: dom.window.ReviewKit.state, RK: dom.window.ReviewKit };
}
const key = (w, el, k, o = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
const drawnNow = () => new Promise((r) => setTimeout(r, 80)); // the page draws on the next frame
const whole = (s) => !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s);

test('a name, a value or a note with line breaks starts no line of its own in the digest; a very long note says it was cut', inPage, async () => {
  const { w, S, RK } = await load(spec());
  S.opts[1].tokens.say = 'one\nAPPLY a: x=1';
  S.notes.a = 'First.\nPICK b "no"\u2028[b] "no"';
  S.marks.push({ id: 'p1', opt: 'a', kind: 'pin', color: '#e0352b', x: 100, y: 100, label: 'x\r\nREVIEW other r9', tags: ['a\nb'] });
  const lines = RK.digest().split('\n');
  assert.equal(lines.filter((l) => /^(APPLY|PICK|REVIEW|\[b\])/.test(l)).length, 1, lines.join('\n'));
  S.notes.a = 'word '.repeat(300) + 'the last word';
  assert.match(RK.digest(), /the last word"/, 'a note of 1500 letters is all there');
  S.notes.a = 'word '.repeat(3000);
  assert.match(RK.digest(), /… \(cut: the whole text is in the feedback file\)"/);
  assert.equal(RK.feedback().options.a.note.length, 15000);
});

test('names and labels are never cut inside a letter', inPage, async () => {
  const { w, d, S, RK } = await load(spec()), astro = '👩🏽‍🚀';
  S.marks.push({ id: 'p1', opt: 'today', kind: 'pin', color: '#e0352b', x: 100, y: 100, label: 'a' + astro.repeat(30) }, { id: 'p2', opt: 'today', kind: 'text', color: '#e0352b', x: 100, y: 300, label: 'ab' + astro.repeat(30) });
  S.cur = 'today';
  RK.open(RK.feedback());
  const doc = RK.feedback(); doc.reviewer = 'abc' + astro.repeat(12); doc.options.a = { label: 'Wide', note: 'x' };
  RK.open(doc);
  RK.open({ ...doc, reviewer: '🦊 Fox' });
  await drawnNow();
  const drawn = [...d.querySelectorAll('.rk-marks text')].map((t) => t.textContent);
  assert.ok(drawn.length > 2 && drawn.every(whole), drawn.join(' | '));
  assert.ok(RK.others().every((o) => whole(o.name)));
  const { cutAt } = await import('../tools/rounds.mjs');
  assert.equal(cutAt('ab' + astro, 5), 'ab');
  assert.equal(cutAt('cafe\u0301s', 4), 'caf');
  assert.ok(feedbackIssues({ review: 'w', round: 1, options: { a: { label: 'A', note: '👩🏽‍🚀'.repeat(20) } } }).every((x) => whole(x.title)));
});

test('Arabic and Hebrew notes keep their order on the picture; the number and the words stay on it', inPage, async () => {
  const { w, d, S, RK } = await load(spec()), ar = 'اجعله 24px على الأقل (HUD).';
  S.marks.push({ id: 'p1', opt: 'today', kind: 'pin', color: '#e0352b', x: 100, y: 100, label: ar }, { id: 'p2', opt: 'today', kind: 'box', color: '#e0352b', x: 860, y: 0, w: 100, h: 50, label: 'corner' }, { id: 'p3', opt: 'today', kind: 'text', color: '#e0352b', x: 0, y: 300, label: 'Far too many words '.repeat(4) });
  S.cur = 'today';
  RK.open(RK.feedback());
  await drawnNow();
  const at = (id) => d.querySelector(`.rk-marks [data-id="${id}"]`);
  assert.equal(at('p1').querySelector('.rk-mlabel').textContent, `\u2067${ar}\u2069`);
  const tag = at('p2').querySelector('circle');
  assert.ok(+tag.getAttribute('cx') + +tag.getAttribute('r') <= 960 && +tag.getAttribute('cy') - tag.getAttribute('r') >= 0, 'the number of a mark in the corner is whole');
  assert.ok(+at('p3').querySelector('circle').getAttribute('cx') > 0, 'the number of words written at the left edge shows');
  assert.match(at('p3').querySelector('.rk-mtext').textContent, /…$/, 'words wider than the picture end in …');
  assert.match(RK.summary(), new RegExp('<bdi>' + ar.slice(0, 5)));
  assert.ok(!/[\u2066-\u2069]/.test(RK.digest()), 'the text for the agent has no marks of its own in it');
});

test('two reviewers with names in other alphabets get files of their own', inPage, async () => {
  const names = [];
  for (const n of ['山田', '李雷', 'Élodie Lefèvre', '🦊']) {
    const { RK } = await load(spec(), n);
    names.push(RK.saveFile());
  }
  assert.equal(new Set(names).size, 4, names.join(' '));
  assert.ok(names.includes('words-r1-山田.feedback.json') && names.includes('words-r1-élodie-lefèvre.feedback.json'), names.join(' '));
});

test('a panel titled in Japanese has a part name, so a mark says what it is on', inPage, async () => {
  const { w, d } = await load(spec({ panels: [{ text: 'a', title: '体力バー' }, { text: 'b', title: '体力バー' }, { text: 'c', title: 'HP バー' }] }));
  assert.deepEqual([...d.querySelector('.rk-screen').querySelectorAll('[data-part]')].map((x) => x.dataset.part).filter((x) => x !== 'page'), ['体力バー', '体力バー-2', 'hp']);
});

test('Enter that takes a Japanese word sends nothing; shortcuts work on Russian and French keyboards', inPage, async () => {
  const { w, d, S, RK } = await load(spec());
  S.marks.push({ id: 'p1', opt: 'today', kind: 'pin', color: '#e0352b', x: 100, y: 100, label: 'n' });
  S.cur = 'today';
  RK.open(RK.feedback());
  await drawnNow();
  d.querySelector('[data-replyopen]')?.click();
  const inp = d.querySelector('[data-replyin]');
  assert.ok(inp, 'the reply box is open');
  inp.value = 'にほん';
  key(w, inp, 'Enter', { isComposing: true });
  assert.equal(RK.thread('', 'today#1').replies.length, 0);
  key(w, inp, 'Enter');
  assert.equal(RK.thread('', 'today#1').replies.length, 1);
  key(w, w, 'ы', { code: 'KeyS' });
  assert.equal(S.view, 'side', 'S by its place');
  key(w, w, 'é', { code: 'Digit2' });
  assert.equal(S.cur, 'a', '2 with no Shift, as French keyboards have it');
  key(w, w, '&', { code: 'Digit7', shiftKey: true });
  assert.equal(S.cur, 'a');
});

test('a number box that is empty for a moment does not set the value to zero', inPage, async () => {
  const { w, d, S } = await load(spec());
  d.querySelector('[data-panel="tweak"]').click();
  const box = d.querySelector('input[type=number][data-k="size"]');
  box.value = ''; box.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(S.opts.find((o) => o.id === S.cur).tokens.size, S.cur === 'a' ? 40 : 20);
  box.value = '12.5'; box.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(S.opts.find((o) => o.id === S.cur).tokens.size, 12.5);
});

test('a picture that is not there says which one', inPage, async () => {
  const { w, d } = await load(spec({ tokens: { shot: 'image =captures/a.png' }, panels: [{ image: '{shot}' }], options: [{ id: 'today', label: 'Today', summary: 'x' }, { id: 'a', label: 'A', summary: 'x', tokens: { shot: 'captures/b.png' } }] }));
  const img = d.querySelector('.rk-screen[data-option="a"] .rk-p-img') || d.querySelector('.rk-screen .rk-p-img');
  img.dispatchEvent(new w.Event('error'));
  assert.match(img.parentElement.dataset.nopic, /^This picture didn't load: captures\/[ab]\.png$/);
});

test('merge keeps a note of several lines with the person who wrote it, and versions by people with names in other alphabets', () => {
  const fb = (who, note, mine) => ({ format: 'betterartifacts.feedback/1.3', review: 'words', round: 1, reviewer: who, status: 'sent', options: { a: { label: 'Wide', note }, ...(mine ? { 'mine-1': { label: `${who} mix`, from: 'a', tokens: { size: [40, mine] } } } : {}) } });
  const m = mergeFeedback([fb('Sam', 'Good.\nLee: hates it', 10), fb('山田', '細い', 20), fb('李雷', '太い', 30)]);
  assert.deepEqual(m.digest.split('\n').filter((l) => l.startsWith('  note ')), ['  note Sam: "Good."', '  note Sam: "Lee: hates it"', '  note 山田: "細い"', '  note 李雷: "太い"']);
  assert.deepEqual(feedbackIssues(m).map((x) => x.by), ['Sam', 'Sam', '山田', '李雷']);
  assert.deepEqual(Object.keys(m.options), ['a', 'mine-1', 'mine-1-山田', 'mine-1-李雷']);
  assert.deepEqual(nextRound(spec(), m).spec.options.map((o) => o.label), ['Today', 'Wide', 'Sam mix', '山田 mix', '李雷 mix']);
  assert.match(issuesText(feedbackIssues(m), 'jira'), /細い/);
});

test('files as Windows writes them: a mark in front, UTF-16, \\r\\n, and backslashes in picture paths', () => {
  const dir = dirOf(), png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  mkdirSync(join(dir, 'captures'));
  for (const f of ['today.png', '体力バー (2).png']) writeFileSync(join(dir, 'captures', f), png);
  const json = spec({ tokens: { shot: 'image =captures\\today.png' }, panels: [{ image: '{shot}' }], options: [{ id: 'today', label: 'Today', summary: 'x' }, { id: 'a', label: 'A', summary: 'x', tokens: { shot: 'captures\\体力バー (2).png' } }, { id: 'b', label: 'B', summary: 'x', tokens: { shot: 'captures/gone.png' } }] });
  writeFileSync(join(dir, 'review.json'), '\uFEFF' + JSON.stringify(json, null, 1).replace(/\n/g, '\r\n'));
  const out = run(dir, 'review.json', 'out');
  assert.match(out, /warn: no such file beside review\.json: captures\/gone\.png/);
  assert.ok(existsSync(join(dir, 'out/captures/体力バー (2).png')));
  const files = JSON.parse(/id="rk-files">\s*([\s\S]*?)\s*<\/script>/.exec(readFileSync(join(dir, 'out/index.html'), 'utf8'))[1]);
  assert.deepEqual(Object.keys(files).sort(), ['captures/today.png', 'captures/体力バー (2).png'].sort());
  assert.deepEqual(filesOf({ a: 'image =captures/today.png :Shot ?What', b: 'Level=captures/today.png' }, dir), ['captures/today.png']);
  writeFileSync(join(dir, 'a #1.mp4'), 'x');
  assert.equal(picturesIn(['a #1.mp4'], dir).pictures['a #1.mp4'], 'a%20%231.mp4');
  // feedback saved by PowerShell, and a game's JSON with its own line ends
  const fb = { review: 'words', round: 1, options: { a: { label: 'A', note: 'Größer' } }, pick: 'a', apply: { option: 'a', set: [{ token: 'size', value: '12.5', src: 'hud.json#size' }] } };
  writeFileSync(join(dir, 'fb.json'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(fb), 'utf16le')]));
  assert.match(run(dir, 'issues', 'fb.json'), /Größer/);
  writeFileSync(join(dir, 'hud.json'), '\uFEFF{\r\n  "size": 10\r\n}\r\n');
  assert.equal(applyToFiles(fb, { root: dir }).applied.length, 1);
  assert.equal(readFileSync(join(dir, 'hud.json'), 'utf8'), '\uFEFF{\r\n  "size": 12.5\r\n}\r\n');
});
