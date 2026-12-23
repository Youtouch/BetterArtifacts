// Other words, typed on the page (Review Format 1.3 `words`): the box, what comes back, merge, issues, the next round.
// jsdom has no layout, so each piece of text gets a made-up spot of its own; the real clicks are in test/browser/words.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { wordsPage } from './browser/words.mjs';
import { colleague, feedbackIssues, lastRoundOf, mergeFeedback, nextRound } from '../tools/review.mjs';
import { check as formatCheck } from '../tools/format.mjs';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const opened = [];
after(() => { for (const w of opened) w.close(); });
const skip = !JSDOM && 'jsdom not installed';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let file;
async function page(saved, other) {
  file ??= wordsPage(mkdtempSync(join(tmpdir(), 'ba-words-')));
  const html = readFileSync(other || file, 'utf8');
  const errs = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Element.prototype.setPointerCapture = () => {};
      if (!w.CSS) w.CSS = {};
      w.CSS.escape ||= (s) => String(s).replace(/["\\]/g, '\\$&');
      // a spot for each element that holds text: 100 px wide, 16 high, 20 apart
      w.Range.prototype.getClientRects = function () {
        const c = this.startContainer, host = c.nodeType === 3 ? c.parentElement : c, sc = host.closest('.rk-screen');
        if (!sc || host.closest('.rk-off') || !this.toString().trim()) return [];
        const top = [...sc.querySelectorAll('*')].indexOf(host) * 20;
        return [{ left: 100, right: 200, top, bottom: top + 16, width: 100, height: 16 }];
      };
      if (saved) for (const [k, v] of Object.entries(saved)) w.localStorage.setItem(k, v);
      w.addEventListener('error', (e) => errs.push(e.message));
    },
  });
  opened.push(dom.window);
  await wait(60);
  const w = dom.window, d = w.document, S = w.ReviewKit.state;
  const frame = (id) => d.querySelector(`.rk-frame[data-opt="${id}"] .rk-stage:not(.rk-under)`);
  const units = (id) => [...frame(id).querySelectorAll('.rk-screen *')];
  const texts = (id) => frame(id).querySelector('.rk-screen').textContent;
  const press = (id, words, n = 0) => {
    const host = units(id).filter((el) => [...el.childNodes].some((c) => c.nodeType === 3 && c.data.trim() === words))[n];
    assert.ok(host, `"${words}" is on ${id}`);
    const y = units(id).indexOf(host) * 20 + 8, svg = frame(id).querySelector('.rk-marks');
    for (const t of ['pointerdown', 'pointerup']) svg.dispatchEvent(new w.MouseEvent(t, { clientX: 150, clientY: y, button: 0, bubbles: true }));
  };
  const box = d.querySelector('.rk-reword');
  const type = (v) => { const ta = box.querySelector('textarea'); ta.value = v; ta.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const tick = (k) => { const c = box.querySelector(`[data-w="${k}"]`); c.checked = !c.checked; c.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const keep = () => box.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  const key = (k, o = {}) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
  const show = (id) => d.querySelector(`.rk-tabs [data-opt="${id}"]`).click();
  return { w, d, S, errs, texts, press, box, type, tick, keep, key, show, tool: () => d.querySelector('.rk-marking [data-tool="words"]').click(), doc: () => JSON.parse(JSON.stringify(w.ReviewKit.feedback())) };
}

test('change words: typed on the page, shown at once, sent as old and new, undone and kept over a reload', { skip }, async () => {
  const p = await page();
  p.show('today'); p.tool();
  assert.equal(p.S.tool, 'words');
  p.press('today', 'Plans for evryone');
  assert.equal(p.box.hidden, false);
  assert.equal(p.box.querySelector('textarea').value, 'Plans for evryone', 'it starts from the words as they are');
  assert.match(p.box.textContent, /2 other options/, 'the other options say it too');
  p.type('Plans for everyone');
  assert.match(p.texts('today'), /Plans for everyone/, 'on the page while typing');
  p.keep();
  assert.equal(p.box.hidden, true);
  const fb = p.doc();
  assert.deepEqual(formatCheck(fb).errors, []);
  const m = fb.options.today.marks[0];
  assert.deepEqual([m.kind, m.meaning, m.words], ['words', 'change', { from: 'Plans for evryone', to: 'Plans for everyone' }]);
  assert.match(fb.digest, /1\. change words .*"Plans for evryone" → "Plans for everyone"/);
  assert.match(p.w.ReviewKit.summary(), /“Plans for evryone” → “Plans for everyone”/, 'in the printed summary');
  p.press('today', 'Try it'); p.type('Give it a go'); p.keep();
  assert.match(p.texts('today'), /Press Give it a go to see it work/, 'the words around it stay');
  // undo, one suggestion at a time; Esc leaves things as they were
  p.key('z', { ctrlKey: true });
  assert.match(p.texts('today'), /Press Try it to/);
  p.press('today', 'Solo'); p.type('Me');
  p.box.querySelector('textarea').dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.match(p.texts('today'), /Solo/); assert.equal(p.S.marks.length, 1);
  // typing the old words again takes the suggestion off
  p.press('today', 'Plans for everyone'); p.type('Plans for evryone'); p.keep();
  assert.equal(p.S.marks.length, 0);
  p.press('today', 'For one person'); p.type(''); p.keep();
  assert.match(p.doc().digest, /"For one person" → \(take it out\)/);
  const saved = Object.fromEntries(Object.keys(p.w.localStorage).map((k) => [k, p.w.localStorage.getItem(k)]));
  const again = await page(saved);
  again.show('today');
  assert.doesNotMatch(again.texts('today'), /For one person/, 'kept over a reload');
  assert.deepEqual([...p.errs, ...again.errs], []);
});

test('change words: everywhere it says it, on other options, and on a version made from one', { skip }, async () => {
  const p = await page();
  p.show('a'); p.tool();
  p.press('a', 'Learn more', 1);
  assert.match(p.box.textContent, /Everywhere it says this \(2 places\)/);
  p.type('See inside');
  assert.equal(p.texts('a').match(/See inside/g).length, 1);
  p.tick('everywhere'); p.tick('all'); p.keep();
  assert.equal(p.texts('a').match(/See inside/g).length, 2);
  const m = p.doc().options.a.marks[0];
  assert.deepEqual([m.words.everywhere, m.also.options], [true, ['today', 'b']]);
  p.show('b');
  assert.equal(p.texts('b').match(/See inside/g).length, 2, 'on the other options too');
  // the words written out in an expression are words; the option that says something else is not offered
  p.show('a'); p.tool(); p.press('a', 'The one to get');
  assert.equal(p.box.querySelector('[data-w="all"]'), null);
  p.type('The best one'); p.keep();
  p.d.querySelector('[data-panel="tweak"]').click();
  p.d.querySelector('[data-act="dup"]').click();
  assert.match(p.texts(p.S.cur), /The best one/, 'your version starts with them');
  const fb = p.doc();
  assert.deepEqual(fb.options.a.marks[1].also, { options: [p.S.cur] });
  assert.deepEqual(p.errs, []);
});

test('change words: a text value changes in Tweak, worked out words say where they come from', { skip }, async () => {
  const p = await page();
  p.show('b'); p.tool();
  p.press('b', 'Buy now');
  assert.match(p.box.textContent, /Button is a value/);
  p.type('Pay $24'); p.keep();
  assert.equal(p.S.marks.length, 0, 'no second truth beside the value');
  assert.match(p.doc().digest, /values: cta Buy now→Pay \$24/);
  p.key('z', { ctrlKey: true });
  assert.match(p.texts('b'), /Buy now/);
  p.tool(); p.press('b', '3 seats');
  assert.equal(p.box.hidden, true);
  assert.match(p.d.querySelector('.rk-toast').textContent, /worked out from Seats/);
  // a colleague's words: listed, not applied, and one press to try
  p.press('b', 'Solo'); p.type('Just me'); p.keep();
  const theirs = { ...p.doc(), reviewer: 'Sam' };
  p.key('z', { ctrlKey: true });
  p.w.ReviewKit.open(theirs); p.d.querySelector('[data-panel="feedback"]').click();
  assert.match(p.texts('b'), /Solo/);
  p.d.querySelector('[data-wtry]').click();
  assert.match(p.texts('b'), /Just me/);
  assert.deepEqual(p.errs, []);
});

test('change words: the tool is not there on a page with no real text of its own', { skip }, async () => {
  const p = await page(null, wordsPage(mkdtempSync(join(tmpdir(), 'ba-nowords-')), {
    review: 'curve', title: 'Curve', question: 'Which one?', tokens: { ease: 'motion' },
    panels: [{ curve: 'ease', title: 'A title of the panel is not the game\'s words' }, { text: '{ease-duration} ms', title: 'Numbers' }],
    options: [{ id: 'today', label: 'Today' }, { id: 'a', label: 'Slow', tokens: { 'ease-duration': 600 } }],
  }));
  assert.equal(p.d.querySelector('.rk-marking [data-tool="words"]').hidden, true);
  assert.deepEqual(p.errs, []);
});

const doc = (reviewer, to, more = {}) => ({ format: 'betterartifacts.feedback/1.3', review: 'plans', round: 1, status: 'sent', reviewer, options: { a: { label: 'Loud', marks: [{ n: 1, id: 'm' + reviewer, kind: 'words', meaning: 'change', on: ['buy'], region: 'bottom-left', at: [0.1, 0.8], label: '', words: { from: 'Buy now', to }, ...more }] } } });

test('change words: the next round, a merge where two people want different words, issues, a colleague on the page', () => {
  const fb = doc('Sam', 'Pay $24', { label: 'says the price' });
  const item = lastRoundOf(fb, { replies: { 'a#1': 'done: changed' } }, 1).items[0];
  assert.deepEqual([item.key, item.what, item.said, item.status], ['a#1', 'change words on buy "Buy now" → "Pay $24"', 'says the price', 'done']);
  const m = mergeFeedback([fb, doc('Lee', 'Pay')]);
  assert.deepEqual(m.conflicts, [{ option: 'a', words: 'Buy now', values: { Sam: 'Pay $24', Lee: 'Pay' } }]);
  assert.match(m.digest, /DISAGREE a words "Buy now": Sam "Pay \$24", Lee "Pay"/);
  assert.match(m.digest, /1\. change words on buy "Buy now" → "Pay \$24" "says the price" \(Sam\)/);
  assert.deepEqual(formatCheck(m).errors, []);
  assert.equal(mergeFeedback([fb, doc('Lee', 'Pay $24')]).conflicts, undefined, 'the same words: nothing to settle');
  const i = feedbackIssues(fb)[0];
  assert.match(i.title, /^Say “Pay \$24” instead of “Buy now”/);
  assert.match(i.body, /Change the words: "Buy now" → "Pay \$24"/);
  assert.match(feedbackIssues(doc('Sam', ''))[0].title, /^Take out “Buy now”/);
  assert.deepEqual(colleague(fb).options.a.marks[0].words, { from: 'Buy now', to: 'Pay $24' });
  const next = nextRound({ review: 'plans', round: 1, options: [{ id: 'today', label: 'Today' }, { id: 'a', label: 'Loud' }], panels: [] }, fb);
  assert.match(next.todo.join('\n'), /a#1 change words \[buy\] "Buy now" → "Pay \$24"/);
});

test('what a note points at: the element under it, with its words, role and source, never the kit\'s own', { skip }, async () => {
  const p = await page();
  p.show('today');
  const sc = p.d.querySelector('.rk-frame[data-opt="today"] .rk-screen');
  let under = [];
  p.d.elementsFromPoint = () => [p.d.querySelector('.rk-frame[data-opt="today"] .rk-marks'), ...under];
  const pin = (el) => {
    under = [el, sc]; p.d.querySelector('[data-tool="pin"]').click();
    const svg = p.d.querySelector('.rk-frame[data-opt="today"] .rk-marks');
    for (const t of ['pointerdown', 'pointerup']) svg.dispatchEvent(new p.w.MouseEvent(t, { clientX: 150, clientY: 5, button: 0, bubbles: true }));
    p.d.querySelector('.rk-pop').dispatchEvent(new p.w.Event('submit', { bubbles: true, cancelable: true }));
    return p.doc().options.today.marks.at(-1).element;
  };
  const b = pin(sc.querySelector('.btn'));
  assert.deepEqual([b.selector, b.text, b.role], ['[data-testid="buy-button"]', 'Buy now', 'button']);
  assert.deepEqual([pin(sc.querySelector('h1')).selector, pin(sc.querySelector('h1')).component], ['h1', 'Headline']);
  assert.equal(pin(sc.querySelectorAll('.more')[1]).selector, 'span.more', 'one of its kind in the part that holds it');
  sc.querySelector('.tag').setAttribute('data-tsd-source', 'src/Tag.tsx:4:2');
  assert.equal(pin(sc.querySelector('.tag')).source, 'src/Tag.tsx:4:2');
  assert.equal(pin(sc.querySelector('.rk-p > h3')), undefined, 'a panel title is not the page\'s');
  const fb = p.doc();
  assert.match(fb.digest, /\n     on <\[data-testid="buy-button"\] "Buy now">/);
  assert.deepEqual(formatCheck(fb).errors, []);
  assert.deepEqual(p.errs, []);
});

test('what a note points at: in issues and in a merge', () => {
  const fb = JSON.parse(readFileSync(new URL('../conformance/valid/feedback-element.json', import.meta.url), 'utf8'));
  const line = '<button.pay "Pay now"> PayButton 320×48, 16px #ffffff on #1d6fd0, padding 12 20, src/checkout/PayButton.tsx:14';
  assert.ok(feedbackIssues(fb)[0].body.includes(`Element: \`${line}\``));
  assert.ok(mergeFeedback([{ ...fb, reviewer: 'Sam' }]).digest.includes(`\n     on ${line}`));
});
