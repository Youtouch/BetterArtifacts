// A page of live markup at several widths: its own @media rules answer to the stage, a note keeps its width, and what the
// tools make of it. The layout itself is checked in real browsers (test/browser/widths.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { feedbackIssues, specPage } from '../tools/review.mjs';
import { lastRoundOf } from '../tools/rounds.mjs';
import { check } from '../tools/check.mjs';

const require = createRequire(import.meta.url), kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8');
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const opened = [];
after(() => { for (const w of opened) w.close(); });
const css = `.co{width:50vw;min-height:calc(100vh - 10px);background:url(a/10vw.png)}
@media (max-width: 600px){.co{color:red}}@media screen and (min-width: 40em) and (max-width: 60em){.co{a:b}}
@media print, (max-width: 400px){.co{b:c}}@media (max-width:400px), (min-width:900px){.co{c:d}}@media (prefers-color-scheme: dark){.co{content:"}"}}
/* @media (max-width: 1px){ */ @media (orientation: landscape) and (min-width: 600px){@media (400px <= width <= 700px){.co{d:e}}}`;
const spec = { review: 'co', round: 1, title: 'Checkout', question: 'Which?', widths: [390, { name: 'Small tablet', width: 700, height: 900 }, 1280], css, tokens: { pad: 'px 4..20 =8 ?Room' },
  panels: [{ html: '<div class="co" data-part="form" style="padding:2vw"><b>Pay</b></div>', title: 'The form' }], options: [{ id: 'today', label: 'Today', summary: 'Now' }, { id: 'a', label: 'Two steps', summary: 'Less', tokens: { pad: 12 } }] };
const page = (s = spec) => specPage(s, { kitTag: '<script src="review-kit.js"></script>' });
async function load(s, seed) {
  const errs = [], dom = new JSDOM(page(s).replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>'), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) { w.ResizeObserver = class { observe() {} disconnect() {} }; w.Element.prototype.setPointerCapture = () => {}; w.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') }; w.addEventListener('error', (e) => errs.push(e.message)); if (seed) w.localStorage.setItem(...seed); },
  });
  opened.push(dom.window);
  await new Promise((r) => setTimeout(r, 60));
  return { w: dom.window, d: dom.window.document, errs, S: dom.window.ReviewKit.state };
}
const pin = (width, x, y, label) => ({ id: 'm' + width + x, kind: 'pin', opt: 'a', color: '#ff3b30', label, x, y, width });

test('widths in review.json are checked, and what can’t be laid out again is said', () => {
  assert.deepEqual(check(page()).errors, []);
  assert.match(check(page()).warns.join('\n'), /@media on height or orientation still looks at the browser window/);
  assert.match(check(page({ ...spec, widths: [39, 'wide'] })).errors.join('\n'), /39 is not a width[^]*"wide" is not a width/);
  assert.match(check(page({ ...spec, css: '', tokens: { shot: 'image =a.png' }, panels: [{ image: '{shot}' }], options: [{ id: 'today', summary: 'x' }, { id: 'a', summary: 'y', tokens: { shot: 'b.png' } }] })).warns.join('\n'), /no panel is html or page; pictures taken at several widths go in a set/);
});

test('a width goes with its note into issues and the next round', () => {
  const fb = JSON.parse(readFileSync(new URL('../conformance/valid/feedback-widths.json', import.meta.url), 'utf8'));
  assert.match(feedbackIssues(fb)[0].body, /On the page laid out 390 px wide, 506 px down\./);
  const item = lastRoundOf(fb).items[0];
  assert.equal(item.width, 390);
  assert.match(item.what, /pin on pay at 390 px wide/);
});

test('the page’s own rules for the width answer to the stage', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { d, errs } = await load();
  assert.deepEqual(errs, []);
  const t = [...d.querySelectorAll('style')].find((x) => x.id !== 'rk-css').textContent;
  assert.match(t, /\.co\{width:calc\(50\*var\(--rk-vw\)\);min-height:calc\(calc\(100\*var\(--rk-vh\)\) - 10px\);background:url\(a\/10vw\.png\)\}/);
  assert.match(t, /@container rk-page \(max-width: 600px\)\{\.co\{color:red\}\}/);
  assert.match(t, /@media screen\{@container rk-page \(min-width: 640px\) and \(max-width: 960px\)\{\.co\{a:b\}\}\}/);
  assert.match(t, /@media print\{\.co\{b:c\}\}\n@container rk-page \(max-width: 400px\)\{\.co\{b:c\}\}/);
  assert.match(t, /@container rk-page \(\(max-width:400px\)\) or \(\(min-width:900px\)\)\{\.co\{c:d\}\}/);
  assert.match(t, /@media \(prefers-color-scheme: dark\)\{\.co\{content:"\}"\}\}/);
  assert.match(t, /\/\* @media \(max-width: 1px\)\{ \*\/ @media \(orientation: landscape\)\{@container rk-page \(min-width: 600px\)\{@container rk-page \(400px <= width <= 700px\)\{\.co\{d:e\}\}\}\}/);
  assert.match(d.querySelector('.rk-screen .co').getAttribute('style'), /padding: ?calc\(2 ?\* ?var\(--rk-vw\)\)/);
});

test('switching widths, and a note that belongs to one', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, errs, S } = await load();
  const bar = () => [...d.querySelectorAll('.rk-widths button')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''));
  assert.deepEqual(bar(), ['Phone 390*', 'Small tablet 700', 'Desktop 1280', 'All widths']);
  assert.equal(d.querySelector('.rk-stage').style.width, '390px');
  assert.equal(d.querySelector('.rk-stage').style.height, '844px', 'as high as a phone shows, at least');
  S.view = 'single'; S.cur = 'a';
  S.marks.push(pin(390, 78, 506, 'cut off'), pin(1280, 640, 80, 'fine here'));
  d.querySelector('[data-width="700"]').click();
  assert.equal(S.width, 700);
  assert.equal(d.querySelector('.rk-stage').style.height, '900px');
  assert.equal(d.querySelectorAll('.rk-marks .rk-mark').length, 0, 'notes of other widths stay with theirs');
  d.querySelector('[data-panel="feedback"]').click();
  const go = d.querySelector('.rk-marklist [data-width="390"]');
  assert.equal(go.textContent, '390 px');
  go.click();
  assert.equal(S.width, 390);
  assert.equal(d.querySelectorAll('.rk-marks .rk-mark').length, 1);
  const fb = JSON.parse(JSON.stringify(w.ReviewKit.feedback())), [m1, m2] = fb.options.a.marks;
  assert.deepEqual([m1.width, m1.px, m1.at], [390, [78, 506], [0.2, 0.6]]);
  assert.deepEqual([m2.width, m2.px, m2.at], [1280, [640, 80], [0.5, 0.1]], 'its place is worked out at its own width');
  assert.match(fb.digest, /"cut off" \[at 390 px, Phone, 506 px down\]/);
  assert.match(fb.digest, /"fine here" \[at 1280 px, Desktop, 80 px down\]/);
  assert.match(w.ReviewKit.summary(), /390 px, Phone[^]*1280 px, Desktop/);
  d.querySelector('[data-act="all-widths"]').click();
  assert.deepEqual([...d.querySelectorAll('.rk-frame')].map((f) => [f.dataset.width, f.querySelector('.rk-stage').style.width, f.querySelectorAll('.rk-mark').length]), [['390', '390px', 1], ['700', '700px', 0], ['1280', '1280px', 1]]);
  d.querySelector('.rk-frame[data-width="1280"] .rk-fhead').click();
  assert.deepEqual([S.view, S.width], ['single', 1280]);
  const box = d.querySelector('[data-widthpx]'); box.value = '512'; box.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(S.width, 512);
  const doc = JSON.parse(JSON.stringify(w.ReviewKit.feedback())); doc.reviewer = 'Sam'; delete doc.state;
  w.ReviewKit.open(doc);
  d.querySelector('.rk-others [data-width="390"]').click();
  assert.equal(S.width, 390);
  assert.equal(d.querySelectorAll('.rk-othermark').length, 1);
  assert.deepEqual(errs, []);
});

test('the width comes back after a reload, and pages without widths have none of it', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const a = await load(); a.d.querySelector('[data-width="1280"]').click();
  const [k] = Object.keys(a.w.localStorage).filter((x) => /^rk:co:r1/.test(x));
  const b = await load(spec, [k, a.w.localStorage.getItem(k)]);
  assert.equal(b.S.width, 1280);
  const c = await load({ ...spec, widths: undefined });
  assert.equal(c.d.querySelector('.rk-widths').hidden, true);
  assert.equal(c.d.querySelector('.rk-stage').style.width, '1280px');
  assert.match([...c.d.querySelectorAll('style')].find((x) => x.id !== 'rk-css').textContent, /@media \(max-width: 600px\)/, 'its rules are left as they are');
  c.S.marks.push({ ...pin(0, 10, 10, 'x'), width: undefined });
  assert.equal('width' in c.w.ReviewKit.feedback().options.a.marks[0], false);
});
