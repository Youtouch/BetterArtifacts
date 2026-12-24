// Review sessions: several pages in one file, gone through one after another, one send for all of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { sessionHtml, pageHtml } from '../tools/session.mjs';
import { splitSession } from '../tools/review.mjs';
import { check as formatCheck } from '../tools/format.mjs';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const ex = (d) => fileURLToPath(new URL(`../examples/${d}/review.json`, import.meta.url));
const kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8');

test('a session holds every page, the kit once, and the pictures the pages name', () => {
  const html = sessionHtml(['health-bar', 'damage-numbers', 'hit-shake'].map((d) => ({ html: pageHtml(ex(d)) })), { title: 'Thursday combat reviews' });
  assert.equal(html.split("const VERSION = '").length - 1, 1, 'the kit is in the file once');
  assert.match(html, /<title>Thursday combat reviews<\/title>/);
  assert.equal((html.match(/id="ba-page-\d"/g) || []).length, 3);
  const pages = JSON.parse(/<script type="application\/json" id="ba-pages">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.deepEqual(pages.map((p) => p.review), ['health-bar', 'damage-numbers', 'hit-shake']);
  const p1 = JSON.parse(/<script type="application\/json" id="ba-page-1">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.doesNotMatch(p1.replace(/<script data-ba-kit><\/script>/, ''), /"stills\/[\w-]+\.webp/, 'local pictures are inside the page now');
  assert.match(p1, /data:image\/webp;base64,/);
  assert.match(p1, /<script data-ba-kit><\/script>/, 'the page gets the kit back when it opens');
});

test('the session page: a list, one frame per page as you go, Next page, and a digest of them all', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const html = sessionHtml(['health-bar', 'damage-numbers'].map((d) => ({ html: pageHtml(ex(d)) })), { title: 'Two pages' });
  const errs = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.test/s.html', beforeParse(w) { w.addEventListener('error', (e) => errs.push(e.message)); } });
  const w = dom.window, d = w.document;
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(errs, []);
  assert.equal(d.querySelectorAll('#ba-list li').length, 2);
  const f1 = d.querySelector('iframe');
  assert.ok(f1, 'the first page opens');
  assert.match(f1.getAttribute('srcdoc'), /const VERSION = '/, 'with the kit put back');
  assert.match(f1.getAttribute('srcdoc'), /"review": "health-bar"/);
  d.getElementById('ba-next').click();
  const fs = d.querySelectorAll('iframe');
  assert.equal(fs.length, 2, 'the second page opens in a frame of its own');
  assert.equal(fs[0].hidden, true, 'the first is kept, out of sight, with what was done on it');
  assert.equal(d.getElementById('ba-next').disabled, true, 'nothing after the last');
  assert.match(fs[1].getAttribute('srcdoc'), /window\.BA_PAGE=\{n:2,of:2\}/, 'the page knows its place');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('ba-session:Two pages|health-bar-r1|damage-numbers-r1')), { cur: 2, seen: [1, 2] }, 'a reload brings both back');
  const from = (f, data) => w.dispatchEvent(new w.MessageEvent('message', { data, source: f.contentWindow }));
  from(fs[0], { type: 'ba-session:said', any: true, said: 'Picked Chunky, 2 notes' });
  assert.match(d.querySelector('#ba-list li').textContent, /Picked Chunky, 2 notes/);
  assert.equal(d.querySelector('#ba-list li').dataset.state, 'said');
  assert.equal(d.querySelector('#ba-list [aria-current="true"]').dataset.n, '2');
  const dig = w.BA_SESSION.digestOf([{ digest: 'REVIEW health-bar r1: Health bar\nPICK b "Chunky"', reviewer: 'Sam' }, null]);
  assert.match(dig, /^SESSION "Two pages": 2 pages, 1 reviewed \(from Sam\)$/m);
  assert.match(dig, /^=== 1 of 2: $/m);
  assert.match(dig, /^=== 2 of 2: damage-numbers r1 "[^"]+": not reviewed$/m);
  // Send all, then Print: a sheet with every page's line, then the sheet each page made, each with its own styles
  const wait = async (f) => { for (let i = 0; i < 80 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(f()); };
  let printed = 0; w.print = () => { printed++; };
  for (const f of fs) f.contentWindow.postMessage = (m) => setTimeout(() => from(f, m.type === 'ba-session:sheet'
    ? { type: 'ba-session:sheet-is', id: m.id, sheet: { html: `<h1>Sheet ${f.dataset.n}</h1>`, css: ':root{--a:1}:root[data-theme=dark]{--a:2}@font-face{font-family:x}' } }
    : { type: 'ba-session:feedback-is', id: m.id, doc: { digest: 'd', pick: 'a' }, any: true, said: 'Picked it', plain: 'p' }));
  d.getElementById('ba-send').click();
  await wait(() => d.querySelector('[data-print]'));
  d.querySelector('[data-print]').click();
  await wait(() => printed === 1);
  const secs = [...d.querySelectorAll('#ba-sheet>section')];
  assert.equal(secs.length, 3); assert.match(secs[0].textContent, /Two pages.*Picked it/s);
  assert.match(secs[2].shadowRoot.innerHTML, /Sheet 2/); assert.match(secs[2].shadowRoot.innerHTML, /:host\{--a:1\}:host\(\[data-theme=dark\]\)/);
  assert.equal(d.querySelectorAll('#ba-sheet>style').length, 2, 'fonts count for the whole document');
  assert.equal(fs[0].hidden, true); assert.equal(d.title, 'Two pages');
  fs[0].contentWindow.postMessage = (m) => setTimeout(() => from(fs[0], { type: 'ba-session:sheet-is', id: m.id, sheet: null }));
  d.querySelector('[data-print]').click();
  await wait(() => !d.querySelector('[data-print]').disabled);
  assert.equal(printed, 1, 'do not print a partial session');
  assert.match(d.querySelector('.did').textContent, /page 1.*try printing again/);
  assert.equal(d.getElementById('ba-sheet'), null);
  assert.equal(fs[0].hidden, true);
  w.close();
});

test('a page answers the session with its feedback, only inside a session\'s own frame', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const page = readFileSync(new URL('../examples/unity-hud/index.html', import.meta.url), 'utf8').replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>');
  const load = (url, parentStub) => {
    const dom = new JSDOM(page, { runScripts: 'dangerously', pretendToBeVisual: true, url, beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Element.prototype.setPointerCapture = () => {};
      if (parentStub) Object.defineProperty(w, 'parent', { value: parentStub, configurable: true });
    } });
    return dom.window;
  };
  const got = [];
  const parent = { postMessage: (m) => got.push(m) };
  const w = load('about:srcdoc', parent);
  await new Promise((r) => setTimeout(r, 80));
  w.ReviewKit.state.pick = 'c';
  w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'ba-session:feedback', id: 7 }, source: parent }));
  assert.equal(got.length, 1);
  assert.equal(got[0].type, 'ba-session:feedback-is');
  assert.equal(got[0].id, 7);
  assert.equal(got[0].doc.pick, 'c');
  assert.equal(got[0].doc.state, undefined);
  // its printed sheet, for the session's one document: markup and styles, and nothing left behind on the page
  w.dispatchEvent(new w.MessageEvent('message', { data: { type: 'ba-session:sheet', id: 8 }, source: parent }));
  for (let i = 0; i < 60 && got.length < 2; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(got[1].type, 'ba-session:sheet-is'); assert.equal(got[1].id, 8);
  assert.match(got[1].sheet.html, /Review summary, round/); assert.match(got[1].sheet.html, /Picked/); assert.match(got[1].sheet.css, /\.rk-print/);
  assert.equal(w.document.querySelector('.rk-print'), null);
  w.document.querySelector('[data-panel="feedback"]').click();
  assert.match(w.document.querySelector('.rk-out .rk-hint').textContent, /part of a review session/);
  w.close();
  // a page opened from somewhere else, even in someone's frame, says nothing
  const got2 = [], other = { postMessage: (m) => got2.push(m) };
  const w2 = load('https://example.test/page.html', other);
  await new Promise((r) => setTimeout(r, 80));
  w2.dispatchEvent(new w2.MessageEvent('message', { data: { type: 'ba-session:feedback', id: 1 }, source: other }));
  assert.equal(got2.length, 0);
  w2.close();
});

test('a page in a session leaves sending to the session, and says what was said on it', { skip: !JSDOM && 'jsdom not installed' }, async (t) => {
  const page = readFileSync(new URL('../examples/unity-hud/index.html', import.meta.url), 'utf8').replace(/<script src="[^"]*review-kit\.js"><\/script>/, () => '<script>' + kit.replace(/<\/script/g, '<\\/script') + '</script>');
  const got = [], parent = { postMessage: (m) => got.push(JSON.parse(JSON.stringify(m))) };
  const w = new JSDOM(page, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'about:srcdoc', beforeParse(w) {
    w.ResizeObserver = class { observe() {} disconnect() {} };
    w.Element.prototype.setPointerCapture = () => {};
    w.navigator.getGamepads = () => { throw new w.DOMException('not in a frame', 'SecurityError'); }; // Chrome, in a frame that was not given gamepads
    w.BA_PAGE = { n: 1, of: 2 };
    Object.defineProperty(w, 'parent', { value: parent, configurable: true });
  } }).window, d = w.document;
  t.after(() => w.close());
  await new Promise((r) => setTimeout(r, 80));
  d.querySelector('[data-panel="feedback"]').click();
  d.querySelector('[data-pick="c"]').click();
  assert.match(d.querySelector('.rk-out .rk-btns').textContent, /Next page/);
  d.querySelector('.rk-out [data-act="send"]').click();
  assert.equal(got.at(-1).type, 'ba-session:next');
  assert.equal(d.querySelector('.rk-sent').hidden, true, 'no card of its own');
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual({ any: true, said: 'Picked Corners' }, (({ any, said }) => ({ any, said }))(got.filter((m) => m.type === 'ba-session:said').at(-1)));
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
  assert.deepEqual(got.at(-1), { type: 'ba-session:go', by: 1 });
});

test('split: a session file back into one feedback file per page', () => {
  const doc = JSON.parse(readFileSync(new URL('../conformance/valid/session.json', import.meta.url), 'utf8'));
  assert.deepEqual(formatCheck(doc).errors, []);
  const list = splitSession(doc);
  assert.deepEqual(list.map((x) => x.name), ['health-bar-r1.feedback.json', 'hit-shake-r2.feedback.json']);
  for (const x of list) assert.deepEqual(formatCheck(x.doc).errors, [], `${x.name} is a valid feedback document`);
  assert.throws(() => splitSession({ review: 'x' }), /not a session file/);
});
