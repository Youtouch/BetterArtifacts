// Text reviews (Review Format 1.3 `text` and `passage`): Markdown read with its place in the file, marks on its words, and the edits written back.
// jsdom has no layout, so words are selected with a range and the bar's buttons are pressed; the real mouse and touch are in test/browser/text.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { applyText, isTextJob, mdTree, textEdits, findPassage, textHash, withText } from '../tools/text-review.mjs';
import { colleague, feedbackIssues, lastRoundOf, mergeFeedback, nextRound, specToHtml } from '../tools/review.mjs';
import { check as formatCheck } from '../tools/format.mjs';
import { check as pageCheck } from '../tools/check.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), tool = (...a) => [join(root, 'tools', a[0]), ...a.slice(1)];
const core = /\/\*<text>\*\/([\s\S]*?)\/\*<\/text>\*\//.exec(readFileSync(join(root, 'kit/review-kit.js'), 'utf8'))[1];
const K = new Function(`${core}\nreturn { mdPassage, textDiff, textOf };`)();
const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const skip = !JSDOM && 'jsdom not installed', opened = [];
after(() => { for (const w of opened) w.close(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DASH = `# Dash

The dash moves the player **4.5 metres** in 180 ms. It costs 25 stamina.

- Works from idle, run and jump
- Cancels light attacks
  - Not on a hit
- Leaves a trail, see [the notes](trail.md)

| Value | Today |
|---|---:|
| Distance | 4 m |
| Cooldown | 0.9 s |

> Asked for in 9 of 12 sessions.

\`\`\`json
{ "distance": 4.5 }
\`\`\`
`;
const does = (kind, words, to, src = DASH) => {
  const a = src.indexOf(words), p = K.mdPassage(mdTree(src), src, kind, a, a + words.length, to);
  assert.ok(a >= 0, words);
  return { p, out: textEdits(src, [{ kind, passage: p, ref: 'x' }]).text };
};

test('Markdown: every piece knows its place in the file', () => {
  for (const f of ['README.md', 'docs/FEATURES.md', 'spec/feedback.md', 'CHANGELOG.md']) {
    const src = readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n'), t = mdTree(src);
    let at = 0;
    for (const l of t.leaves) { assert.ok(l.from >= at && l.to >= l.from, `${f}: in order at ${l.from}`); at = l.to; if (l.text.length === l.to - l.from && !l.img) assert.equal(src.slice(l.from, l.to).replace(/\s/g, ' '), l.text.replace(/\s/g, ' ')); }
    const words = (s) => (s.match(/[\p{L}\p{N}]{4,}/gu) || []).length;
    assert.ok(words(t.leaves.map((l) => l.text).join(' ')) > words(src) * 0.7, `${f}: its words are there`);
  }
  const kinds = mdTree(DASH).kids.map((k) => k.t);
  assert.deepEqual(kinds, ['h', 'p', 'list', 'table', 'quote', 'code']);
  assert.deepEqual(mdTree('a\n\nb', true).kids.map((k) => k.t), ['plain'], 'plain text is not read as Markdown');
});

test('strike: the marks of an emphasis, a bullet or a row go with the words; what stays is still Markdown', () => {
  assert.match(does('strike', '4.5 metres').out, /the player in 180 ms\./);
  assert.match(does('strike', '4.5').out, /the player \*\*metres\*\* in/);
  assert.match(does('strike', 'player **4.5').out, /moves the \*\*metres\*\* in/);
  assert.ok(!/idle|^- *$/m.test(does('strike', 'Works from idle, run and jump').out), 'no empty bullet is left');
  assert.ok(does('strike', 'Works from idle, run and jump\n- Cancels light attacks\n  - Not on a hit').out.includes('25 stamina.\n\n- Leaves'));
  assert.ok(!/Cooldown/.test(does('strike', 'Cooldown | 0.9 s').out));
  assert.match(does('strike', '4 m').out, /\| Distance \|\s+\|/, 'a cell is emptied, the row stays');
  assert.match(does('strike', 'the notes').out, /see\n/, 'a link goes with its address');
  assert.match(does('strike', ', see').out, /a trail \[the notes\]/);
  assert.ok(!does('strike', '{ "distance": 4.5 }').out.includes('```'), 'all of the code: its fence goes too');
  assert.equal(does('strike', 'one', undefined, 'a `one` b').out, 'a b');
  assert.equal(does('strike', '/', undefined, '`a`/`b`').out, '`a` `b`');
  assert.equal(does('strike', 'b', undefined, 'a b\nc').out, 'a\nc');
});

test('replace and add: whole pieces of markup, exactly as written', () => {
  assert.match(does('replace', '25 stamina', '20 stamina').out, /costs 20 stamina\./);
  assert.equal(does('replace', '5 metres** in', 'x').p.quote, '**4.5 metres** in', 'no half of ** is left behind');
  assert.match(does('insert', 'a trail', ' of light').out, /a trail of light, see/);
  assert.match(does('insert', '180 ms.', ' \n\nNew.').out, /180 ms\. \n\nNew\. It costs/);
});

test('a passage is found again when the file changed, and never guessed', () => {
  const p = does('replace', '25 stamina', '20 stamina').p;
  assert.deepEqual(p.line, [3, 3]);
  assert.equal(findPassage(`One.\n\nTwo.\n\n${DASH}`, p, 'replace').from, DASH.indexOf('25 stamina') + 12);
  assert.equal(findPassage(DASH.replace('25 stamina', '20 stamina'), p, 'replace').done, true);
  assert.equal(findPassage(DASH.replace('25 stamina', '30 stamina'), p, 'replace'), null);
  const twice = 'It costs 5.\n\nIt costs 5.\n\nIt costs 5.\n', q = does('strike', '5', undefined, twice).p;
  const r = textEdits(`Other.\n\n${twice.replaceAll('It costs', 'Costs')}`, [{ kind: 'strike', passage: q, ref: 'x' }]);
  assert.equal(r.put.length, 0); assert.equal(r.left[0].why, 'unsure');
  // line breaks moved by a formatter
  assert.ok(findPassage(DASH.replace('It costs 25', 'It costs\n25'), does('comment', 'ms. It costs 25').p).loose);
});

test('edits that touch: one goes in, the other says why', () => {
  const e = (kind, words, to, ref) => ({ kind, ref, passage: does(kind, words, to).p });
  const r = textEdits(DASH, [e('strike', 'It costs 25 stamina', undefined, 'a'), e('replace', '25', '20', 'b'), e('replace', '180', '200', 'c'), e('insert', '180', ' or so', 'd')]);
  assert.deepEqual(r.put.map((x) => x.ref).sort(), ['a', 'c', 'd']);
  assert.deepEqual(r.left.map((x) => [x.ref, x.why, x.with]), [['b', 'overlap', 'a']]);
});

test('what changed between two versions, in words', () => {
  const now = DASH.replace('25 stamina', '20 stamina').replace('- Cancels light attacks\n', '').replace('0.9 s', '0.6 s') + '\nA new paragraph, about nothing that was here.\n';
  const d = K.textDiff(DASH, now);
  assert.deepEqual(d.adds.map(([a, b]) => now.slice(a, b)), ['20', '0.6', 'A new paragraph, about nothing that was here.']);
  assert.deepEqual(d.cuts.map((c) => c.text), ['25', '- Cancels light attacks', '0.9']);
  let big = ''; for (let i = 0; i < 3000; i++) big += `## Part ${i}\n\nText ${i} with **words**.\n\n`;
  const t0 = Date.now(); K.textDiff(big, big.replace('Text 1500 with', 'Text 1500, no')); mdTree(big);
  assert.ok(Date.now() - t0 < 4000, 'a long file stays quick');
});

const project = (text = DASH) => { const d = mkdtempSync(join(tmpdir(), 'ba-text-')); mkdirSync(join(d, 'docs')); writeFileSync(join(d, 'docs/dash.md'), text); return d; };
const run = (cwd, ...a) => { const r = spawnSync(process.execPath, tool(...a), { cwd, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const mark = (n, kind, words, to, more = {}) => ({ n, kind, on: [], meaning: 'change', passage: { file: 'docs/dash.md', ...does(kind, words, to).p }, ...more });
const sent = (marks, more = {}) => ({ format: 'betterartifacts.feedback/1.3', review: 'dash', round: 1, title: 'Dash', status: 'sent', reviewer: 'Sam', pick: null, sentAt: '2026-01-02T10:00:00Z', text: { files: [{ file: 'docs/dash.md', hash: textHash(DASH), lines: 19, edits: marks.length, notes: 0 }] }, options: { text: { label: 'dash.md', marks } }, digest: 'REVIEW dash r1: Dash', ...more });

test('the whole way round: document, read, apply, next, build', () => {
  const d = project();
  let r = run(d, 'text-review.mjs', 'docs/dash.md', '--out', 'reviews/dash');
  assert.equal(r.code, 0, r.out);
  const spec = JSON.parse(readFileSync(join(d, 'reviews/dash/review.json'), 'utf8'));
  assert.equal(spec.text, 'docs/dash.md'); assert.equal(spec.title, 'Dash');
  assert.deepEqual(formatCheck(spec).errors, []);
  assert.equal(readFileSync(join(d, 'reviews/dash/text.r1/dash.md'), 'utf8'), DASH, 'what was reviewed is kept');
  const fb = sent([mark(1, 'replace', '25 stamina', '20 stamina', { label: 'cheaper' }), mark(2, 'strike', 'Cancels light attacks\n  - Not on a hit'), mark(3, 'insert', 'a trail', ' of light'), mark(4, 'comment', '4 m', undefined, { label: 'in both modes?' }), mark(5, 'comment', 'Asked for', undefined, { meaning: 'like' })], { approval: 'changes-required' });
  assert.deepEqual(formatCheck(fb).errors, []);
  writeFileSync(join(d, 'dash-r1.feedback.json'), JSON.stringify(fb));
  // the file moved on since, with Windows line ends and a mark in front
  writeFileSync(join(d, 'docs/dash.md'), '\ufeff' + DASH.replace('# Dash\n', '# Dash\n\nDraft.\n').replace(/\n/g, '\r\n'));
  r = run(d, 'review.mjs', 'read', 'dash-r1.feedback.json');
  assert.match(r.out, /CHANGES REQUIRED: write their edits in/); assert.match(r.out, /changed since they read it.*apply writes 3 edits/); assert.match(r.out, /text#4 is on line 14 now/);
  r = run(d, 'review.mjs', 'apply', 'dash-r1.feedback.json', '--dry');
  assert.match(r.out, /would write text#1/); assert.ok(readFileSync(join(d, 'docs/dash.md'), 'utf8').includes('25 stamina'), '--dry writes nothing');
  r = run(d, 'review.mjs', 'apply', 'dash-r1.feedback.json', '--skip', 'text#3');
  assert.equal(r.code, 0); assert.match(r.out, /2 edits written, 1 not, 1 note left to you/); assert.match(r.out, /text#4 .*: "in both modes\?"/); assert.match(r.out, /Keep as it is:\n {2}text#5/);
  const now = readFileSync(join(d, 'docs/dash.md'), 'utf8');
  assert.equal(now, '\ufeff' + DASH.replace('# Dash\n', '# Dash\n\nDraft.\n').replace('25 stamina', '20 stamina').replace('- Cancels light attacks\n  - Not on a hit\n', '').replace(/\n/g, '\r\n'), 'only the words changed');
  r = run(d, 'review.mjs', 'apply', 'dash-r1.feedback.json');
  assert.match(r.out, /wrote text#3/); assert.match(r.out, /nothing to do text#1 .*in the file already/);
  assert.match(run(d, 'review.mjs', 'apply', 'dash-r1.feedback.json', '--skip', 'text#9').out, /no such mark here/);
  r = run(d, 'review.mjs', 'next', 'reviews/dash/review.json', 'dash-r1.feedback.json');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /to do: text#4/); assert.doesNotMatch(r.out, /to do: text#[1235]/, 'what is in the file is not on the list');
  const reply = JSON.parse(readFileSync(join(d, 'reviews/dash/reply.r1.json'), 'utf8'));
  assert.match(reply.replies['text#1'], /^done:/); assert.match(reply.replies['text#5'], /^done:/); assert.equal(reply.replies['text#4'], '');
  r = run(d, 'review.mjs', 'reviews/dash/review.json', 'reviews/dash');
  assert.equal(r.code, 0, r.out);
  const html = readFileSync(join(d, 'reviews/dash/index.html'), 'utf8'), cfg = JSON.parse(/<script[^>]*id="rk-config"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.equal(cfg.text.files[0].was, DASH); assert.ok(cfg.text.files[0].body.includes('Draft.')); assert.equal(cfg.lastRound.items[0].passage.quote, '25 stamina');
  assert.match(run(d, 'text-review.mjs', 'docs/dash.md', '--out', 'reviews/dash').out, /is there already, at round 2/);
});

test('apply writes only where the review asked, and never outside the project unasked', () => {
  const d = project(), m = mark(1, 'replace', '25 stamina', '20 stamina'), spec = { review: 'dash', text: 'docs/dash.md' };
  const at = (file) => ({ ...sent([{ ...m, passage: { ...m.passage, file } }]) });
  writeFileSync(join(d, 'other.md'), DASH); writeFileSync(join(d, 'CLAUDE.md'), DASH); writeFileSync(join(d, 'x.json'), DASH);
  assert.match(applyText(at('other.md'), { root: d, spec }).skipped[0].why, /did not come from the page/);
  assert.match(applyText(at('../dash.md'), { root: d }).skipped[0].why, /no file/);
  assert.match(applyText(at('x.json'), { root: d }).skipped[0].why, /not a Markdown or text file/);
  assert.match(applyText(at('CLAUDE.md'), { root: d }).skipped[0].why, /tools obey/);
  assert.equal(applyText(at('CLAUDE.md'), { root: d, spec: { review: 'dash', text: ['CLAUDE.md'] }, dry: true }).applied.length, 1, 'a review of CLAUDE.md itself can change it');
  for (const f of ['other.md', 'CLAUDE.md', 'x.json']) assert.equal(readFileSync(join(d, f), 'utf8'), DASH);
  const far = mkdtempSync(join(tmpdir(), 'ba-plan-')), plan = join(far, 'plan.md');
  writeFileSync(plan, DASH);
  const out = { review: 'dash', text: { file: 'plan.md', path: plan } };
  let r = applyText(at('plan.md'), { root: d, spec: out });
  assert.match(r.skipped[0].why, /add --outside/); assert.equal(readFileSync(plan, 'utf8'), DASH);
  r = applyText(at('plan.md'), { root: d, spec: out, outside: true });
  assert.equal(r.applied.length, 1); assert.match(readFileSync(plan, 'utf8'), /20 stamina/);
  assert.ok(!JSON.stringify(withText(out, join(d, 'review.json'), { cwd: d })).includes(far), 'the page does not say where it is on this computer');
  writeFileSync(join(d, 'docs/dash.md'), Buffer.from([0x63, 0xe9, 0x0a]));
  assert.match(applyText(sent([m]), { root: d, spec }).skipped[0].why, /UTF-8/);
});

test('two people: the same edit goes in once, different ones wait for an answer', () => {
  const a = sent([mark(1, 'replace', '25 stamina', '20 stamina'), mark(2, 'strike', 'Works from idle, run and jump')]), b = sent([mark(1, 'strike', '25 stamina'), mark(2, 'strike', 'Works from idle, run and jump'), mark(3, 'comment', '0.9 s', undefined, { label: 'long' })], { reviewer: 'Kim' });
  const m = mergeFeedback([a, b]);
  assert.deepEqual(formatCheck(m).errors, []);
  assert.deepEqual(m.text.files.map((f) => [f.file, f.edits, f.notes]), [['docs/dash.md', 4, 1]]);
  assert.equal(m.conflicts.length, 1); assert.deepEqual(m.conflicts[0].marks, [1, 3]);
  assert.match(m.digest, /DISAGREE docs\/dash\.md L3: text#1 and text#3 .*Ask which/); assert.ok(!/PICK none/.test(m.digest));
  const d = project(), spec = { review: 'dash', text: 'docs/dash.md' };
  let r = applyText(m, { root: d, spec, dry: true });
  assert.deepEqual(r.applied.map((x) => x.ref), ['text#2']); assert.equal(r.skipped.filter((x) => /want different things/.test(x.why)).length, 2); assert.ok(r.skipped.some((x) => x.same));
  r = applyText(m, { root: d, spec, skip: ['text#3'] });
  assert.match(readFileSync(join(d, 'docs/dash.md'), 'utf8'), /costs 20 stamina/);
});

test('the next round, tracker issues and a colleague carry the words', () => {
  const fb = sent([mark(1, 'replace', '25 stamina', '20 stamina', { label: 'cheaper' }), mark(2, 'comment', '4 m', undefined, { label: 'sure?' })]);
  const items = lastRoundOf(fb, { replies: { 'text#1': 'done: in' } }, 1).items;
  assert.equal(items[0].kind, 'replace'); assert.equal(items[0].status, 'done'); assert.match(items[0].what, /docs\/dash\.md L3 "25 stamina" → "20 stamina"/);
  const n = nextRound({ review: 'dash', round: 1, text: 'docs/dash.md' }, fb);
  assert.equal(n.spec.round, 2); assert.equal(n.spec.options, undefined); assert.deepEqual(Object.keys(n.reply.replies), ['text#1', 'text#2']); assert.equal(n.todo.length, 2);
  const [x, y] = feedbackIssues(fb);
  assert.equal(x.title, 'Say “20 stamina” instead of “25 stamina” (dash.md, line 3)'); assert.match(x.body, /The text there:\n> 25 stamina/); assert.ok(x.labels.includes('edit')); assert.match(y.title, /^Sure\? \(dash\.md, line 12\)/);
  assert.equal(colleague(fb).options.text.marks[0].passage.to, '20 stamina');
});

test('review.json: what a text review needs, in plain words', () => {
  const page = (o) => pageCheck(specToHtml({ review: 'x', title: 't', question: 'q', search: 's', ...o }, 'review-kit.js')).errors;
  assert.deepEqual(page({ text: { files: [{ file: 'a.md', body: '# A' }] } }), []);
  assert.match(page({ text: 'a.md' })[0], /build with review\.mjs/);
  assert.match(page({ text: [] })[0], /name at least one file/);
  const d = project();
  assert.throws(() => withText({ text: 'gone.md' }, join(d, 'review.json'), { cwd: d }), /no file gone\.md/);
  assert.throws(() => withText({ text: 'a.json' }, join(d, 'review.json'), { cwd: d }), /reads \.md/);
  assert.throws(() => withText({ text: '/etc/hosts.md' }, join(d, 'review.json'), { cwd: d }), /no file/);
  // from the folder above the review.json, whatever folder it is run from
  mkdirSync(join(d, 'reviews/x'), { recursive: true });
  assert.equal(withText({ text: 'docs/dash.md' }, join(d, 'reviews/x/review.json'), { cwd: tmpdir() }).text.files[0].body, DASH);
  // pictures beside the text come along, ones on the web and outside do not
  writeFileSync(join(d, 'docs/a.png'), Buffer.from('iVBORw0KGgo=', 'base64')); writeFileSync(join(d, 'docs/p.md'), '![a](a.png) ![b](https://x.test/b.png) ![c](../../c.png)');
  assert.deepEqual(Object.keys(withText({ text: 'docs/p.md' }, join(d, 'review.json'), { cwd: d }).text.files[0].images), ['a.png']);
  assert.ok(isTextJob([join(d, 'docs/dash.md'), '--out', 'x'])); assert.ok(!isTextJob(['a.pdf', '--out', 'x.md']));
});

async function page(spec, { saved } = {}) {
  const errs = [], dom = new JSDOM(specToHtml({ review: 'dash', title: 'Dash', question: 'Ready?', search: 's', round: 1, ...spec }), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Element.prototype.setPointerCapture = () => {}; w.Element.prototype.scrollIntoView = () => {};
      w.CSS ||= {}; w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&');
      w.Range.prototype.getClientRects = () => [{ left: 100, right: 200, top: 200, bottom: 216, width: 100, height: 16 }];
      if (saved) for (const [k, v] of Object.entries(saved)) w.localStorage.setItem(k, v);
      w.addEventListener('error', (e) => errs.push(e.message));
    },
  });
  opened.push(dom.window);
  await wait(60);
  const w = dom.window, d = w.document, doc = () => d.querySelector('.rk-doc');
  const until = async (sel) => { for (let i = 0; i < 100 && !d.querySelector(sel); i++) await wait(20); };
  const select = async (words) => {
    const walk = d.createTreeWalker(doc(), 4), ns = []; let all = '';
    while (walk.nextNode()) { const n = walk.currentNode; if (n.parentElement.closest('.rk-tn,.rk-ti,.rk-tcut')) continue; ns.push([n, all.length]); all += n.data; }
    const i = all.indexOf(words); assert.ok(i >= 0, `"${words}" is on the page`);
    const at = (p, end) => { const [n, s] = [...ns].reverse().find((x) => (end ? x[1] < p : x[1] <= p)); return [n, p - s]; };
    const r = d.createRange(); r.setStart(...at(i)); r.setEnd(...at(i + words.length, true));
    const s = w.getSelection(); s.removeAllRanges(); s.addRange(r);
    await wait(20); d.querySelector('.rk-tsel').hidden = true; doc().dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true })); await until('.rk-tsel:not([hidden]) [data-tact]');
  };
  const key = (k, o = {}) => (d.activeElement && d.activeElement !== d.body ? d.activeElement : w).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  const pop = () => d.querySelector('.rk-tpop'), write = (sel, v) => { const t = pop().querySelector(sel); t.value = v; t.dispatchEvent(new w.Event('input', { bubbles: true })); }, save = () => { pop().dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); d.activeElement?.blur?.(); }; // jsdom leaves the focus in a hidden box
  return { w, d, doc, errs, select, key, pop, write, save, act: (k) => d.querySelector(`[data-tact="${k}"]`).click(), fb: () => JSON.parse(JSON.stringify(w.ReviewKit.feedback())), digest: () => w.ReviewKit.digest() };
}
const files = (body = DASH, more = {}) => ({ text: { files: [{ file: 'docs/dash.md', body, ...more }] } });

test('the page: comment, strike, replace, add and keep; what goes back goes into the file', { skip }, async () => {
  const p = await page(files());
  assert.equal(p.doc().querySelectorAll('h1, table, blockquote, pre').length, 4);
  await p.select('25 stamina'); p.act('replace'); p.write('[data-tto]', '20 stamina'); p.write('[data-tlabel]', 'cheaper'); p.save();
  await p.select('Cancels light attacks'); p.act('strike');
  await p.select('a trail'); p.act('insert'); p.write('[data-tto]', 'of light'); p.save();
  await p.select('0.9 s'); p.act('comment'); p.write('[data-tlabel]', 'too long'); p.save();
  await p.select('4.5 metres'); p.act('keep');
  const fb = p.fb(), marks = fb.options.text.marks;
  assert.deepEqual(formatCheck(fb).errors, []);
  assert.deepEqual(marks.map((m) => [m.kind, m.meaning]), [['replace', 'change'], ['strike', 'change'], ['insert', 'change'], ['comment', 'change'], ['comment', 'like']]);
  assert.deepEqual(fb.text.files, [{ file: 'docs/dash.md', hash: textHash(DASH), lines: 19, edits: 3, notes: 2 }]);
  assert.match(p.digest(), /TEXT docs\/dash\.md: 3 edits to write in, 2 notes/); assert.match(p.digest(), /1\. L3 "25 stamina" → "20 stamina" \(why: "cheaper"\)/);
  const d = project(), r = applyText(fb, { root: d, spec: { review: 'dash', text: 'docs/dash.md' } });
  assert.equal(r.applied.length, 3);
  assert.equal(readFileSync(join(d, 'docs/dash.md'), 'utf8'), DASH.replace('25 stamina', '20 stamina').replace('Cancels light attacks', '').replace('- \n', '-\n').replace('a trail', 'a trail of light'));
  p.key('v'); assert.ok(p.doc().textContent.includes('a trail of light')); assert.ok(!p.doc().querySelector('.rk-tdel'), 'with the edits in, nothing is struck');
  p.key('v'); p.key('z', { ctrlKey: true }); assert.equal(p.fb().options.text.marks.length, 4, 'undo');
  assert.deepEqual(p.errs, []);
  // it is all there after a reload
  const saved = Object.fromEntries(Object.keys(p.w.localStorage).map((k) => [k, p.w.localStorage.getItem(k)]));
  await wait(700);
  const again = await page(files(), { saved: Object.fromEntries(Object.keys(p.w.localStorage).map((k) => [k, p.w.localStorage.getItem(k)])) });
  assert.equal(again.fb().options.text.marks.length, 4); assert.ok(again.doc().querySelector('.rk-tdel')); assert.ok(saved);
});

test('the page: by keyboard, what changed since, and text that is not to be trusted', { skip }, async () => {
  const p = await page({ ...files(DASH, { was: DASH.replace('4.5 metres', '4 metres') }), round: 2 });
  assert.equal(p.doc().querySelector('.rk-tadd').textContent, '4.5'); assert.equal(p.doc().querySelector('.rk-tcut').textContent, '4');
  p.key('j'); p.key('j'); p.key('x');
  assert.match(p.fb().options.text.marks[0].passage.quote, /^The dash moves[\s\S]*stamina\.\n/, 'a whole paragraph goes with its line');
  const bad = await page(files('# <img src=x onerror="window.hit=1">\n\n[go](javascript:window.hit=1) <script>window.hit=1</script> ![p](https://x.test/a.png)\n\n<iframe src="https://x.test"></iframe>\n'));
  await wait(30);
  assert.equal(bad.w.hit, undefined); assert.equal(bad.doc().querySelectorAll('script, iframe, img').length, 0); assert.equal(bad.doc().querySelectorAll('a[href]').length, 0);
  assert.deepEqual([...p.errs, ...bad.errs], []);
});

test('the page: a colleague\'s marks are in the text under their initials, and what went at the end of a line stays there', { skip }, async () => {
  const kim = await page(files()); await kim.select('25 stamina'); kim.act('replace'); kim.write('[data-tto]', '20 stamina'); kim.save();
  await kim.select('a trail'); kim.act('comment'); kim.write('[data-tlabel]', 'which color?'); kim.save();
  const p = await page({ ...files(), others: [colleague({ ...kim.fb(), reviewer: 'Kim' })] });
  assert.deepEqual([...p.doc().querySelectorAll('.rk-tn.rk-theirs')].map((e) => e.textContent), ['K1', 'K2']);
  assert.equal(p.doc().querySelector('.rk-tdel.rk-theirs').textContent, '25 stamina');
  assert.ok(!/no pick/.test(p.w.document.querySelector('.rk-olist').textContent), 'a text has nothing to pick');
  const cut = await page({ ...files(DASH, { was: DASH.replace('Cancels light attacks\n', 'Cancels light attacks and looks cool\n').replace('of 12 sessions.', 'of 12 sessions, so far.') }), round: 2 });
  assert.match(cut.doc().querySelector('.rk-tcut').closest('li').textContent, /^Cancels light attacks/, 'words taken out stay on their own line');
  assert.deepEqual([...kim.errs, ...p.errs, ...cut.errs], []);
});
