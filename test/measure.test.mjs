// A measurement kept as a note: what comes back, a colleague's, the merge, issues and the next round's checklist.
// Taking one needs layout and pixels, so that is done in real browsers (test/browser/measure.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mergeFeedback, feedbackIssues } from '../tools/review.mjs';
import { lastRoundOf } from '../tools/rounds.mjs';

const require = createRequire(import.meta.url), doc = JSON.parse(readFileSync(new URL('../conformance/valid/feedback-measure.json', import.meta.url), 'utf8'));
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const opened = [];
after(() => { for (const w of opened) w.close(); });
async function load() {
  const kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8'), html = readFileSync(new URL('../examples/unity-hud/index.html', import.meta.url), 'utf8'), errs = [];
  const dom = new JSDOM(html.replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>'), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) { w.ResizeObserver = class { observe() {} disconnect() {} }; w.Element.prototype.setPointerCapture = () => {}; w.CSS = { escape: (s) => String(s).replace(/["\\]/g, '\\$&') }; w.addEventListener('error', (e) => errs.push(e.message)); },
  });
  opened.push(dom.window);
  await new Promise((r) => setTimeout(r, 60));
  return { w: dom.window, d: dom.window.document, errs };
}

test('a measurement goes with its note into the merge, the issues and the next round', () => {
  const sam = structuredClone(doc); doc.reviewer = 'Ada'; sam.reviewer = 'Sam'; sam.options.a.marks.length = 1;
  const m = mergeFeedback([doc, sam]);
  assert.equal(m.options.a.marks.filter((x) => x.measure?.px === 23).length, 2);
  assert.match(m.digest, /change measurement on form \[measured 23 px between .*; today 16 px\] "make this 16" \(Sam\)/);
  const issue = feedbackIssues(doc)[0];
  assert.match(issue.body, /Change measurement on form.*\n"make this 16".*\nMeasured 23 px between div\.f "Email" and div\.btn "Pay"; today 16 px\./);
  assert.match(lastRoundOf(doc).items[0].what, /change measurement on form \[measured 23 px between/);
});

test('the page sends a kept measurement, shows a colleague’s, and leaves nothing behind when it is not kept', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { w, d, errs } = await load(), S = w.ReviewKit.state, key = (k) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true }));
  const row = d.querySelector('.rk-fly [data-tool="measure"]');
  assert.ok(row, 'a row in the View menu');
  key('-');
  assert.equal(S.tool, 'measure');
  assert.equal(d.querySelector('.rk-marking').hidden, false);
  assert.equal(d.querySelector('.rk-marking').dataset.kind, 'measure');
  assert.equal(row.getAttribute('aria-pressed'), 'true');
  assert.ok(d.querySelector('[data-act="meas-keep"]').disabled, 'nothing to keep yet');
  d.querySelector('[data-measmode="color"]').click();
  assert.match(d.querySelector('.rk-mread').textContent, /contrast/);
  // the measured option is out of sight: an arrow key moves nothing and breaks nothing
  S.view = 'single'; S.cur = 'a';
  S.meas = { kind: 'line', opt: 'not-shown', a: { x: 10, y: 10 }, b: { x: 40, y: 10 } };
  key('ArrowLeft');
  assert.equal(S.meas.b.x, 40);
  assert.deepEqual(errs, []);
  S.meas = null;
  key('Escape');
  assert.equal(S.tool, 'look');
  assert.equal(S.marks.length, 0);
  assert.doesNotMatch(w.ReviewKit.digest(), /measure/);
  S.marks.push({ id: 'm1', kind: 'measure', opt: 'b', color: '#ffb020', label: 'make this 16', x1: 100, y1: 200, x2: 123, y2: 200, measure: { text: 'measured 23 px wide', px: 23, axis: 'x', options: { today: '16 px' } } });
  assert.match(w.ReviewKit.digest(), /1\. change measurement .*"make this 16".*\[measured 23 px wide; today 16 px\]/);
  const m = w.ReviewKit.feedback().options.b.marks[0];
  assert.equal(m.kind, 'measure');
  assert.equal(m.measure.px, 23);
  assert.match(w.ReviewKit.summary(), /measured 23 px wide; today 16 px/);
  const fb = JSON.parse(JSON.stringify(w.ReviewKit.feedback()));
  fb.reviewer = 'Sam'; fb.state.marks[0].measure.extra = '<b>'; fb.state.marks[0].measure.size = ['x', 2];
  w.ReviewKit.open(fb);
  d.querySelector('[data-panel="feedback"]').click(); d.querySelector('.rk-tabs [data-opt="b"]').click();
  assert.match(d.querySelector('.rk-others').textContent, /23 px make this 16/);
  delete fb.state; // a file with no session: the note is a pin where it was made, with its numbers
  w.ReviewKit.open(fb);
  assert.match(d.querySelector('.rk-others').textContent, /23 px make this 16/);
  assert.deepEqual(errs, []);
});
