// A printed piece: its size once cut, the marks, places in mm, and pictures with too few pixels for the paper.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { png, printPage } from './browser/pages.mjs';
import { feedbackIssues, mergeFeedback } from '../tools/review.mjs';
import { check } from '../tools/check.mjs';
import { check as valid } from '../tools/format.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const opened = [];
after(() => { for (const w of opened) w.close(); });
const tmp = () => mkdtempSync(join(tmpdir(), 'ba-print-'));
const kit = readFileSync(join(root, 'kit/review-kit.js'), 'utf8'), region = kit.slice(kit.indexOf('/*<normalize>*/'), kit.indexOf('/*</normalize>*/'));
const { printOf, printFit } = new Function(region + '\nreturn { printOf, printFit };')();
const A4 = { width: 210, height: 297, bleed: 3, safe: 5 };

test('a picture against its printed size: resolution, whether it holds the bleed, whether it is the page at all', () => {
  const p = printOf({ print: A4 });
  assert.deepEqual([p.unit, p.dpi], ['mm', 300]);
  const at300 = printFit(p, [2551, 3579]); // 216 × 303 mm at 300 dpi
  assert.deepEqual([at300.dpi, at300.noBleed, at300.fits, at300.size], [300, false, true, [216, 303]]);
  const cut = printFit(p, [1240, 1754]); // A4 with no bleed
  assert.deepEqual([cut.dpi, cut.noBleed, cut.fits, cut.bleed], [150, true, true, 0]);
  assert.equal(printFit(p, [1000, 1000]).fits, false);
  assert.equal(printFit(printOf({ print: { width: 100, height: 100, bleed: 3 } }), [1000, 1000]).noBleed, false, 'a square says nothing about its bleed: it is taken to have it');
  assert.equal(printOf({ print: { width: 420, height: 594 } }).dpi, 150, 'a poster, A2 and up');
  assert.equal(printOf({ print: { width: 297, height: 420 } }).dpi, 300);
  assert.equal(printOf({ print: { width: 24, height: 36, unit: 'in' } }).dpi, 150);
  assert.equal(printFit(printOf({ print: { width: 8.5, height: 11, unit: 'in' } }), [2550, 3300]).dpi, 300);
  assert.deepEqual(printOf({ print: { ...A4, fold: [105, { y: 148 }, 300] } }).fold, [{ x: 105 }, { y: 148 }], 'a fold off the page is no fold');
  assert.deepEqual([printOf({ print: A4 }, { print: { width: 85, height: 55 } }).width, printOf({}, { print: { width: 85, height: 55 } }).bleed, printOf({})], [85, 0, null]);
});

test('check.mjs: a printed page with no size, a stage of another shape, a picture too small for the paper', () => {
  const page = (cfg) => check(`<title>x</title><meta name="claude:search" content="x"><script src="review-kit.js"></script><script type="application/json" id="rk-config">${JSON.stringify({ review: 'x', title: 't', question: 'q', ...cfg })}</script>`);
  const set = (size) => ({ set: { ask: 'pages', items: [{ image: 'p1.png', size }] } });
  assert.deepEqual(page({ print: A4, ...set([2551, 3579]) }).warns, []);
  assert.match(page({ print: A4, ...set([1240, 1754]) }).warns.join(), /1240 × 1754 px is 150 dpi at 210 × 297 mm; 300 is asked for/);
  assert.match(page({ print: A4, ...set([1000, 1000]) }).warns.join(), /not the shape of a 210 × 297 mm page with 3 mm bleed/);
  assert.match(page({ print: { width: 210 }, ...set([10, 10]) }).errors.join(), /print: "width" and "height"/);
  assert.match(page({ print: { ...A4, unit: 'cm' }, ...set([2551, 3579]) }).errors.join(), /mm or in/);
  assert.match(page({ print: { ...A4, fold: [400] }, ...set([2551, 3579]) }).errors.join(), /print\.fold/);
  assert.match(page({ print: A4, stage: { width: 1280, height: 720 }, panels: [{ image: 'a.png' }], options: [{ id: 'today', summary: 's' }, { id: 'a', summary: 's' }] }).errors.join(), /1280 × 720 is not the shape of a 210 × 297 mm page/);
});

test('mm reach a merged digest and the issues', () => {
  const mark = { n: 1, kind: 'box', meaning: 'change', on: [], region: 'top-left', at: [0.05, 0.2], print: { at: [12, 40.5], size: [24, 10], unit: 'mm' }, label: 'too close to the fold' };
  const fb = { format: 'betterartifacts.feedback/1.3', review: 'x', round: 1, status: 'sent', reviewer: 'Ana', print: { ...A4, unit: 'mm', pictures: [{ file: 'inside.png', px: [909, 648], dpi: 76, problem: 'low' }] }, options: { a: { label: 'A', marks: [mark] } } };
  assert.deepEqual(valid(fb).errors, []);
  const m = mergeFeedback([fb]);
  assert.match(m.digest, /PRINT 210 × 297 mm once cut, 3 mm bleed[^]*LOW RESOLUTION 76 dpi: inside\.png/);
  assert.match(m.digest, /box around at top-left at 12 mm, 40\.5 mm \(24 × 10 mm\)/);
  assert.match(feedbackIssues(fb)[0].body, /On paper: 12 mm, 40\.5 mm from the top left corner of the cut page, 24 × 10 mm\./);
});

async function open(file) {
  const errs = [], dom = new JSDOM(readFileSync(file, 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) { w.ResizeObserver = class { observe() {} disconnect() {} }; w.Element.prototype.setPointerCapture = () => {}; w.addEventListener('error', (e) => errs.push(e.message)); } });
  const w = dom.window;
  opened.push(w);
  await new Promise((r) => setTimeout(r, 50));
  return { w, d: w.document, S: w.ReviewKit?.state, errs };
}

test('a leaflet: marks drawn where the numbers say, notes in mm, low resolution and no bleed said on the page', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, S, errs } = await open(printPage(tmp()));
  assert.deepEqual(errs, []);
  assert.deepEqual([...d.querySelectorAll('.rk-cpr')].map((x) => x.textContent), ['76 dpi', 'no bleed'], 'on the sheet');
  d.querySelector('.rk-cpic[data-item="outside"]').click();
  const W = parseFloat(d.querySelector('.rk-stage').style.width), k = W / 303;
  assert.match(d.querySelector('.rk-prsec').textContent, /297 × 210 mm once cut, 3 mm bleed, 127 dpi/);
  const g = () => d.querySelector('.rk-guides').innerHTML, first = (cls) => /d="M([\d.]+) ([\d.]+)/.exec(new RegExp(`<path[^>]*class="rk-prl ${cls}"[^>]*>`).exec(g())[0]).slice(1).map(Number);
  assert.ok(Math.abs(first('rk-prc')[0] - 3 * k) < 0.01, 'the trim, 3 mm in from the edge of the picture');
  assert.ok(Math.abs(first('rk-prf')[0] - 102 * k) < 0.01, 'the first fold, 99 mm from the cut');
  d.querySelector('.rk-prsec [data-act="guides"]').click();
  assert.match(d.querySelector('.rk-menu').textContent, /Trim: 297 × 210 mm.*Bleed: 3 mm.*Safe margin: 5 mm.*Folds \(2\).*Dim what is cut off/);
  assert.doesNotMatch(d.querySelector('.rk-menu').textContent, /Aspect|TV/, 'nothing about screens');
  assert.doesNotMatch(g(), /rk-prs/);
  d.querySelector('[data-guide="margin"]').click(); d.querySelector('[data-guide="cut"]').click();
  assert.match(g(), /Safe, 5 mm in/); assert.match(g(), /rk-prcut/);
  const at = (x, y) => ({ x: (x + 3) * k, y: (y + 3) * k });
  S.marks.push({ id: 'm1', opt: S.cur, kind: 'pin', ...at(12, 40), color: '#ffb020', label: 'here', screen: 'outside', t: null }, { id: 'm2', opt: S.cur, kind: 'box', ...at(100, 50), w: 24 * k, h: 10 * k, color: '#ffb020', label: 'this', screen: 'outside', t: null },
    { id: 'm3', opt: S.cur, kind: 'pin', ...at(-2, 40), color: '#ff3b30', label: 'gone', screen: 'outside', t: null }, { id: 'm4', opt: S.cur, kind: 'pin', ...at(295, 40), color: '#ff3b30', label: 'tight', screen: 'outside', t: null });
  const dg = w.ReviewKit.digest(), fb = JSON.parse(JSON.stringify(w.ReviewKit.feedback()));
  assert.match(dg, /PRINT 297 × 210 mm once cut, 3 mm bleed, 5 mm safe margin; places on it are from the top left corner of the cut page\n {2}LOW RESOLUTION inside\.png: 909 × 648 px is 76 dpi at this size; 120 is asked for\n {2}NO BLEED card\.png/);
  assert.match(dg, /1\. change pin top-left, at 12 mm, 40 mm, \d+,\d+ px "here"/);
  assert.match(dg, /2\. change box around \S+, at 112 mm, 55 mm \(24 × 10 mm\)/, 'a box: its middle, and how large it is');
  assert.match(dg, /3\. .*at -2 mm, 40 mm, \d+,\d+ px, in the bleed: cut off "gone"/);
  assert.match(dg, /4\. .*2 mm from the trim \(the safe margin is 5\) "tight"/);
  assert.deepEqual(valid(fb).errors, []);
  assert.deepEqual(fb.options.set.marks[1].print, { at: [112, 55], size: [24, 10], unit: 'mm' });
  assert.deepEqual(fb.print.pictures.map((x) => [x.file, x.problem]), [['inside.png', 'low'], ['card.png', 'bleed']]);
  assert.match(w.ReviewKit.summary(), /at 12 mm, 40 mm/);
  // Real size asks for the screen once, keeps it, and goes with a zoom
  d.querySelector('.rk-prsec [data-act="real"]').click();
  assert.match(d.querySelector('.rk-cal').textContent, /How large is this screen\?/);
  d.querySelector('[data-act="real-ok"]').click();
  assert.ok(Math.abs(+w.localStorage.getItem('rk:pxmm') - 96 / 25.4) < 0.02, 'as it stood: 96 px to an inch');
  assert.equal(S.real, true);
  assert.equal(d.querySelector('.rk-cal').hidden, true);
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: '0', bubbles: true }));
  assert.equal(S.real, false);
});

test('one flyer in two versions: the stage is the page with its bleed; other pages have none of this', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const dir = tmp(), build = (spec) => { mkdirSync(join(dir, spec.review)); writeFileSync(join(dir, `${spec.review}.json`), JSON.stringify(spec)); execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(dir, `${spec.review}.json`), join(dir, spec.review)], { stdio: 'pipe' }); return join(dir, spec.review, 'index.html'); };
  for (const f of ['a.png', 'b.png']) writeFileSync(join(dir, f), png(108, 151, () => [200, 90, 60]));
  const spec = { review: 'flyer', title: 'Flyer', question: 'Which?', tokens: { shot: 'image =a.png' }, panels: [{ image: '{shot}' }], options: [{ id: 'today', label: 'One', summary: 'The first.' }, { id: 'a', label: 'Two', summary: 'Redder.', tokens: { shot: 'b.png' } }] };
  const { d, S, errs } = await open(build({ ...spec, print: A4 }));
  assert.deepEqual(errs, []);
  assert.deepEqual([d.querySelector('.rk-stage').style.width, d.querySelector('.rk-stage').style.height], ['1141px', '1600px']);
  assert.ok(d.querySelector('.rk-stages .rk-panels.rk-prpage'), 'the picture fills the page');
  assert.match(d.querySelector('.rk-guides').innerHTML, /Trim 210 × 297 mm/);
  assert.equal(d.querySelector('.rk-fly [data-act="real"]').hidden, false);
  const plain = await open(build({ ...spec, review: 'plain' }));
  assert.equal(plain.d.querySelector('.rk-fly [data-act="real"]').hidden, true);
  assert.equal(plain.d.querySelector('.rk-prsec'), null);
  assert.equal(plain.d.querySelector('.rk-guides').innerHTML, '');
  assert.equal(plain.w.ReviewKit.feedback().print, undefined);
  assert.equal(S.real, undefined);
});
