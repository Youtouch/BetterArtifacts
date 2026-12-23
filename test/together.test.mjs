// The checklist, widths, measuring, other words and what a note points at, all on one page: they are kept over a reload
// together, and an odd or hostile file with any of them in it neither runs nor breaks the page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { specPage } from '../tools/review.mjs';

const require = createRequire(import.meta.url), kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8');
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const skip = !JSDOM && 'jsdom not installed', opened = [], plain = (x) => JSON.parse(JSON.stringify(x));
after(() => { for (const w of opened) w.close(); });
const spec = { review: 'all', round: 1, title: 'Checkout', question: 'Which?', widths: [390, 1280], checklist: [{ id: 'prices', text: 'Prices are right' }, { id: 'reads-well', text: 'Reads well', required: true }], tokens: { pad: 'px 4..20 =8 ?Room' },
  panels: [{ html: '<div class="co" data-part="form" style="padding:{pad}"><button>Pay now</button></div>', title: 'The form' }], options: [{ id: 'today', label: 'Today', summary: 'Now' }, { id: 'a', label: 'Two steps', summary: 'Less', tokens: { pad: 12 } }] };
async function load(seed) {
  const errs = [], dom = new JSDOM(specPage(spec, { kitTag: '<script src="review-kit.js"></script>' }).replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>'), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) { w.ResizeObserver = class { observe() {} disconnect() {} }; w.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') }; w.addEventListener('error', (e) => errs.push(e.message)); if (seed) w.localStorage.setItem(...seed); },
  });
  opened.push(dom.window);
  await new Promise((r) => setTimeout(r, 60));
  return { w: dom.window, d: dom.window.document, errs, S: dom.window.ReviewKit.state };
}
const marks = [
  { id: 'm1', kind: 'measure', opt: 'a', color: '#ffb020', label: 'make this 16', x1: 10, y1: 20, x2: 33, y2: 20, width: 390, measure: { text: 'measured 23 px', px: 23, options: { today: '16 px' } } },
  { id: 'm2', kind: 'words', opt: 'a', color: '#ffb020', label: '', x: 10, y: 10, w: 80, h: 20, width: 390, words: { from: 'Pay now', to: 'Pay $24' }, el: { selector: 'button', text: 'Pay now', size: [80, 20], fontSize: 16, color: '#ffffff' } },
];

test('what each of them adds comes back after a reload', { skip }, async () => {
  const a = await load();
  a.S.width = 390; a.S.cur = 'a'; a.S.marks.push(...marks); a.S.checks['prices'] = { v: 'fail', note: 'The total is old' };
  a.d.querySelector('[data-width="1280"]').click(); a.w.dispatchEvent(new a.w.Event('pagehide'));
  await new Promise((r) => setTimeout(r, 700));
  const [k] = Object.keys(a.w.localStorage).filter((x) => /^rk:all:r1/.test(x));
  const b = await load([k, a.w.localStorage.getItem(k)]);
  assert.deepEqual(plain(b.S.checks), { 'prices': { v: 'fail', note: 'The total is old' } });
  assert.equal(b.S.width, 1280);
  assert.deepEqual(plain(b.S.marks), marks);
  const [m, w] = plain(b.w.ReviewKit.feedback()).options.a.marks;
  assert.equal(m.width, 390); assert.equal(m.measure.px, 23);
  assert.deepEqual([w.words, w.element.selector], [{ from: 'Pay now', to: 'Pay $24' }, 'button']);
  assert.deepEqual([...a.errs, ...b.errs], []);
});

test('a file from someone else with odd or hostile values in them: nothing runs, nothing breaks', { skip }, async () => {
  const p = await load(), bad = '"><img src=x onerror=window.hit=1><script>window.hit=1</script>';
  const doc = { review: 'all', round: 1, reviewer: 'Sam', status: 'sent', options: {}, checklist: { total: 2, items: [{ id: 'prices', verdict: 'fail', note: bad }, { id: '__proto__', verdict: 'pass' }, null, { id: bad, verdict: bad }] },
    state: { v: 1, width: bad, spreads: bad, checks: { 'reads-well': { v: bad, note: bad } }, marks: [
      { ...marks[0], label: bad, width: 1e9, measure: { text: bad, px: bad, color: bad, size: [1, bad], options: { today: bad, [bad]: 'x' } } },
      { ...marks[0], id: 'm3', x1: bad },
      { ...marks[1], words: { from: bad, to: bad, i: bad, within: bad }, el: { selector: bad, text: bad, color: bad, size: bad, padding: [bad], fontSize: bad, source: bad } },
      { ...marks[1], id: 'm4', words: null }, { ...marks[1], id: 'm5', words: { from: {}, to: [] } }, { ...marks[1], id: 'm6', el: 7, measure: 'x' }] } };
  p.S.cur = 'a'; p.w.ReviewKit.open(plain(doc));
  p.d.querySelector('[data-panel="feedback"]').click();
  p.d.querySelector('[data-act="all-widths"]').click();
  p.w.ReviewKit.summary(); p.w.ReviewKit.digest(); p.w.ReviewKit.feedback();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(p.w.hit, undefined);
  assert.equal(p.d.querySelectorAll('img[onerror], [onerror]').length, 0);
  assert.match(p.d.querySelector('.rk-others').textContent, /Sam/);
  assert.equal(({}).v, undefined);
  assert.deepEqual(p.errs, []);
});
