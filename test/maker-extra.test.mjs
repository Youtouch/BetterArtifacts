// Things to check, sizes on paper and every width, chosen in the page maker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checksFrom, checksText, printFor } from '../maker/extra.js';
import { fromPage, notesOf, pageHtml, specOf, startRound } from '../maker/page.js';
import { check } from '../tools/check.mjs';

const pic = (file, w, h) => ({ kind: 'picture', file, w, h });
const two = (over = {}) => ({ round: 1, title: 'Flyer', question: '', reviewers: [], view: 'auto', behind: 'auto', at: 'computer', slots: [], options: [{ label: 'One', summary: '', items: [pic('a.png', 1480, 2100)] }, { label: 'Two', summary: '', items: [pic('b.png', 1480, 2100)] }], ...over });
const page = (st) => ({ spec: JSON.parse(JSON.stringify(specOf(st))), files: { 'a.png': 'data:image/png;base64,AA', 'b.png': 'data:image/png;base64,AA' } });

test('typed lines become checks: list marks go, doubles go, last round\'s words stay', () => {
  assert.deepEqual(checksFrom('- Logo is new\n\n2. Date is right\n[ ] Logo is new\n24 hours is said'), ['Logo is new', 'Date is right', '24 hours is said']);
  const was = { text: 'Logo is new', id: 'logo-new', was: { round: 1, note: 'old one' } };
  assert.deepEqual(checksFrom('Logo is new\nDate is right', [was]), [was, 'Date is right']);
  assert.equal(checksText({ checks: [was, 'Date is right'] }), 'Logo is new\nDate is right');
});
test('a checklist goes there and back, and what failed comes back in round 2 to answer', () => {
  const st = two({ checks: ['Logo is new', 'Date is right'], mustCheck: true }), p = page(st);
  assert.deepEqual(p.spec.checklist, { items: ['Logo is new', 'Date is right'], required: true });
  const back = fromPage(p).st; assert.deepEqual(back.checks, st.checks); assert.equal(back.mustCheck, true);
  const fb = { review: p.spec.review, round: 1, reviewer: 'Ana', pick: 'a', options: { a: {}, b: {} }, overall: 'Nice', checklist: { total: 2, items: [{ id: 'logo-new', text: 'Logo is new', verdict: 'fail', note: 'It is the old one' }, { id: 'date-right', text: 'Date is right', verdict: 'pass' }] } };
  const next = startRound(p, [fb]).st;
  assert.equal(next.checks.length, 1); assert.equal(next.checks[0].was.note, 'It is the old one');
  assert.ok('check#logo-new' in next.last.replies);
  next.last.replies['check#logo-new'] = 'done: replaced the logo';
  const reply = { status: 'done', text: 'Replaced the logo' };
  assert.deepEqual(specOf(next).checklist.items[0].was.reply, reply);
  assert.deepEqual(specOf({ ...next, mustCheck: false }).checklist[0].was.reply, reply);
  assert.equal(next.checks[0].was.reply, undefined, 'building a preview leaves the checklist editable');
  const over = notesOf(next.last.fb)['']; assert.deepEqual(over.map((x) => x.key), ['check#logo-new', 'overall']); assert.match(over[0].parts.map((x) => x.text).join(' '), /Not right yet: Logo is new It is the old one/);
});
test('a size on paper turns with the pictures, and is left out when they have another shape', () => {
  assert.deepEqual(specOf(two({ paper: 'a5' })).print, { width: 148, height: 210, unit: 'mm', bleed: 3, safe: 3 }); assert.equal(printFor(two({ paper: 'a5' })).bleed, false);
  const wide = two({ paper: 'card', options: [{ label: 'One', summary: '', items: [pic('a.png', 910, 610)] }] });
  assert.equal(printFor(wide).print.width, 85); assert.equal(printFor(wide).bleed, true);
  assert.equal(specOf(two({ paper: 'letter' })).print, undefined); assert.equal(specOf(two()).print, undefined);
  assert.equal(fromPage(page(two({ paper: 'a5' }))).st.paper, 'a5');
});
test('web pages at every width', () => {
  const web = two({ at: 'every', options: [{ label: 'One', summary: '', items: [{ kind: 'page', file: 'a.html' }] }, { label: 'Two', summary: '', items: [{ kind: 'page', file: 'b.html' }] }] });
  assert.deepEqual(specOf(web).widths.map((x) => x.width), [1280, 768, 390]); assert.equal(specOf({ ...web, at: 'phone' }).widths, undefined);
});
test('the pages they make pass the checks', () => {
  const url = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', web = 'data:text/html;base64,PHA+aGk8L3A+', kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8');
  const pages = [{ label: 'One', summary: '', items: [{ kind: 'page', file: 'a.html' }] }, { label: 'Two', summary: '', items: [{ kind: 'page', file: 'b.html' }] }];
  for (const st of [two({ checks: ['Logo is new'], paper: 'a5' }), two({ paper: 'a5', options: [{ label: 'One', summary: '', items: [pic('a.png', 1540, 2160)] }, { label: 'Two', summary: '', items: [pic('b.png', 1540, 2160)] }] }), two({ at: 'every', options: pages })]) {
    const { errors } = check(pageHtml(st, { 'a.png': { url }, 'b.png': { url }, 'a.html': { url: web }, 'b.html': { url: web } }, { kit, generator: 'test' }));
    assert.deepEqual(errors, []);
  }
});
