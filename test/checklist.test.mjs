// A checklist to go through before the decision: read from review.json, answered on the page, and what becomes of it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { checklistPage } from './browser/pages.mjs';
import { feedbackIssues, mergeFeedback, nextRound } from '../tools/review.mjs';
import { colleague } from '../tools/rounds.mjs';
import { check } from '../tools/check.mjs';
import { check as valid } from '../tools/format.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const opened = [];
after(() => { for (const w of opened) w.close(); });
const tmp = () => mkdtempSync(join(tmpdir(), 'ba-check-'));
const plain = (x) => JSON.parse(JSON.stringify(x));

const spec = { format: 'betterartifacts.review/1.3', review: 'poster', round: 1, title: 'Poster', question: 'Ready?', tokens: { ink: 'color =#112233' }, panels: [{ swatches: ['ink'], part: 'colors' }],
  options: [{ id: 'today', label: 'Today', summary: 'As it is.' }, { id: 'a', label: 'Red', summary: 'Louder.', tokens: { ink: '#aa2233' } }],
  checklist: ['No spelling mistakes', { text: 'The logo is the 2026 one', required: true, group: 'Brand' }, { text: 'The offer says who it is for', for: 'Legal' }] };
const said = (who, v, more = {}) => ({ format: 'betterartifacts.feedback/1.3', review: 'poster', round: 1, status: 'sent', reviewer: who, options: {}, ...more,
  checklist: { total: 3, items: [['no-spelling-mistakes', 'No spelling mistakes'], ['logo-2026-one', 'The logo is the 2026 one'], ['offer-says-who-for', 'The offer says who it is for']].map(([id, text], i) => ({ id, text, ...(i === 1 ? { required: true } : i === 2 ? { for: ['Legal'] } : {}), ...(v[i] ? (typeof v[i] === 'string' ? { verdict: v[i] } : { verdict: v[i][0], note: v[i][1] }) : {}) })) } });

test('merge: one no fails a check, with who said what; one nobody answered is named', () => {
  const m = mergeFeedback([said('Ana', ['pass', ['fail', 'Still the old one']]), said('Sam', ['pass', ['pass', 'Looks new to me']])]);
  assert.deepEqual(valid(m).errors, []);
  assert.deepEqual(m.checklist.items.map((x) => x.verdict || null), ['pass', 'fail', null]);
  assert.deepEqual(m.checklist.items[1].by, { fail: ['Ana'], pass: ['Sam'] });
  assert.match(m.digest, /CHECKLIST 3 checks: 1 failed, 1 passed, 1 nobody answered/);
  assert.match(m.digest, /FAILED check#logo-2026-one "The logo is the 2026 one" \(required\): no from Ana, yes from Sam\. Ana: "Still the old one"; Sam: "Looks new to me"/);
  assert.match(m.digest, /NOBODY ANSWERED check#offer-says-who-for "The offer says who it is for" \(for Legal\)/);
  assert.equal(mergeFeedback([{ ...said('Ana', []), checklist: undefined }]).checklist, undefined, 'files with no checklist merge as before');
  assert.deepEqual(colleague(said('Ana', ['pass'])).checklist.items.map((x) => x.id), ['no-spelling-mistakes'], 'built into a page: only what they answered');
});

test('a failed check is an issue, and comes back next round with what they said', () => {
  const fb = said('Ana', ['pass', ['fail', 'Still the old one'], '']), is = feedbackIssues(fb);
  assert.deepEqual(is.map((x) => [x.ref, x.title, x.by]), [['check#logo-2026-one', 'Check failed: The logo is the 2026 one', 'Ana']]);
  assert.match(is[0].body, /Brand|required/);
  const { spec: next, reply, todo } = nextRound(spec, fb);
  assert.deepEqual(next.checklist, [{ text: 'The logo is the 2026 one', required: true, group: 'Brand', id: 'logo-2026-one', was: { round: 1, note: 'Still the old one' } }, { text: 'The offer says who it is for', for: 'Legal' }]);
  assert.deepEqual(Object.keys(reply.replies), ['check#logo-2026-one']);
  assert.match(todo.join('\n'), /check#logo-2026-one "The logo is the 2026 one" failed: "Still the old one"[^]*put back any that your changes could break: "No spelling mistakes"/);
  assert.match(next.changes.join(), /1 check you settled is not asked again/);
  assert.equal(nextRound(spec, said('Ana', ['pass', 'pass', 'na'])).spec.checklist, undefined, 'all settled: no list');
  assert.deepEqual(nextRound({ ...spec, checklist: { required: true, items: ['No spelling mistakes', 'New'] } }, fb).spec.checklist, { required: true, items: ['New'] });
});

test('review.mjs next, then build: the answer in the reply file is under the check on the page', () => {
  const dir = tmp(), run = (...a) => spawnSync(process.execPath, [join(root, 'tools/review.mjs'), ...a], { cwd: dir, encoding: 'utf8' });
  writeFileSync(join(dir, 'review.json'), JSON.stringify(spec)); writeFileSync(join(dir, 'fb.json'), JSON.stringify(said('Ana', ['pass', ['fail', 'Still the old one']])));
  assert.equal(run('next', 'review.json', 'fb.json').status, 0);
  const rf = join(dir, 'reply.r1.json'), rep = JSON.parse(readFileSync(rf, 'utf8'));
  rep.replies['check#logo-2026-one'] = 'done: the new logo is in';
  writeFileSync(rf, JSON.stringify(rep));
  const b = run('review.json', 'out');
  assert.equal(b.status, 0, b.stdout + b.stderr);
  const cfg = JSON.parse(/id="rk-config">([^]*?)<\/script>/.exec(readFileSync(join(dir, 'out/index.html'), 'utf8'))[1]);
  assert.deepEqual(cfg.checklist[0].was, { round: 1, note: 'Still the old one', reply: { status: 'done', text: 'The new logo is in' } });
});

test('check.mjs names a check with no text, and one that points nowhere', () => {
  const page = (checklist, more = {}) => check(`<title>x</title><meta name="claude:search" content="x"><script src="review-kit.js"></script><script type="application/json" id="rk-config">${JSON.stringify({ review: 'x', title: 't', question: 'q', set: ['a.png', 'b.png'], checklist, ...more })}</script>`);
  assert.deepEqual(page(spec.checklist), { ...page(spec.checklist), errors: [], warns: [] });
  assert.match(page([]).errors.join(), /give a list of checks/);
  assert.match(page([{ id: 'x' }]).errors.join(), /needs a "text"/);
  assert.match(page([{ text: 'x', screen: 'c.png' }]).errors.join(), /no picture "c\.png" in the set/);
  assert.match(page([{ text: 'x', option: 'b' }]).errors.join(), /no option "b"/);
  assert.match(page([{ text: 'x', requird: true }]).warns.join(), /"requird" is not used/);
});

async function open(file) {
  const errs = [], dom = new JSDOM(readFileSync(file, 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) { w.ResizeObserver = class { observe() {} disconnect() {} }; w.Element.prototype.setPointerCapture = () => {}; w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {}; w.addEventListener('error', (e) => errs.push(e.message)); } });
  const w = dom.window, d = w.document;
  opened.push(w);
  await new Promise((r) => setTimeout(r, 50));
  const type = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  return { w, d, S: w.ReviewKit?.state, errs, type, key: (k, o = {}) => (d.activeElement || d.body).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })) };
}

test('a full phone checklist stays visible after marking in a wider window and returning', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, key, errs } = await open(checklistPage(tmp()));
  let phone = true;
  w.matchMedia = (q) => ({ matches: phone && q.includes('max-width: 760px') });
  key('C', { shiftKey: true });
  const root = d.querySelector('.rk');
  assert.equal(root.dataset.sheet, 'full');
  phone = false;
  d.querySelector('[data-tool="pin"]').click();
  assert.ok(root.classList.contains('rk-ismarking'));
  phone = true;
  d.querySelector('[data-act="send"]').click();
  assert.ok(d.querySelector('.rk-ckask'));
  assert.equal(root.dataset.sheet, 'full');
  assert.equal(root.classList.contains('rk-ismarking'), false);
  assert.deepEqual(errs, []);
});

test('on the page: answered by key and by press, a note on No, what is left, undo, and one question on Send', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, S, errs, type, key } = await open(checklistPage(tmp()));
  assert.deepEqual(errs, []);
  const sec = () => d.querySelector('.rk-checks');
  assert.ok(sec().compareDocumentPosition(d.querySelector('.rk-approval')) & 4, 'above the decision');
  assert.match(sec().querySelector('h4').textContent, /6 to go through/);
  assert.deepEqual([...sec().querySelectorAll('.rk-ckgroup')].map((x) => x.textContent), ['Brand', 'Words']);
  key('C', { shiftKey: true });
  assert.equal(d.activeElement.dataset.ck, 'logo-2026-one');
  key('n');
  assert.equal(d.activeElement.dataset.cknote, 'logo-2026-one', 'No opens a note');
  type(d.activeElement, 'Still the old one');
  key('Enter');
  assert.equal(d.activeElement.dataset.ck, 'colors-from-summer-palette', 'Enter goes on');
  key('y');
  assert.equal(d.activeElement.dataset.ck, 'dates-weekdays-match-calendar');
  key('y');
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  assert.deepEqual(plain(S.checks), { 'logo-2026-one': { v: 'fail', note: 'Still the old one' }, 'colors-from-summer-palette': { v: 'pass' } }, 'undo takes the last answer back');
  assert.match(sec().querySelector('h4').textContent, /4 left/);
  // a name: Legal's checks fold away, and only yours are asked about
  type(d.querySelector('[data-reviewer]'), 'Ana');
  assert.match(sec().querySelector('details summary').textContent, /For Legal \(2\)/);
  d.querySelector('[data-act="send"]').click();
  assert.match(d.querySelector('.rk-ckask').textContent, /One required check is still open/);
  assert.equal(d.querySelector('.rk-sentcard'), null, 'nothing sent yet');
  d.querySelector('[data-act="check-go"]').click();
  assert.equal(d.querySelector('.rk-ckask'), null);
  assert.equal(d.activeElement.dataset.ck, 'dates-weekdays-match-calendar');
  const dg = w.ReviewKit.digest();
  assert.match(dg, /CHECKLIST 6 checks: 1 failed, 1 passed, 4 not answered\n {2}FAILED check#logo-2026-one "The logo is the 2026 one" \(required\): "Still the old one"\n {2}NOT ANSWERED check#dates/);
  assert.deepEqual(valid(plain(w.ReviewKit.feedback())).errors, []);
  assert.match(w.ReviewKit.summary(), /<b>1 failed<\/b>[^]*<h3>Checklist<\/h3>[^]*✕<[^]*Still the old one[^]*Not answered/);
  d.querySelector('.rk-top [data-act="send"]').click();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(d.querySelector('.rk-ckask'), null, 'asked once');
  assert.ok(d.querySelector('.rk-sentcard'), 'and then it goes');
  // the draft survives a reload, and a colleague's answers sit beside yours
  assert.match(Object.values({ ...w.localStorage }).join(), /"checks":\{"logo-2026-one"/);
  w.ReviewKit.open({ review: 'swim-poster', round: 1, reviewer: 'Sam', options: {}, checklist: { total: 6, items: [{ id: 'colors-from-summer-palette', verdict: 'fail', note: 'Too red' }] } });
  assert.match(d.querySelector('[data-ckrow="colors-from-summer-palette"]').textContent, /Sam: No, “Too red”/);
  d.querySelector('[data-ck="logo-2026-one"][data-v="fail"]').click();
  assert.equal(S.checks['logo-2026-one'].v, undefined, 'the same press again takes it back; the note stays');
  d.querySelector('[data-ckshow="logo-2026-one"]').click();
  assert.equal(S.ckRing, 'logo');
});
