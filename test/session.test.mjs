// Review sessions: several pages in one file, gone through one after another, one send for all of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { sessionHtml, pageHtml } from '../tools/session.mjs';
import { splitSession } from '../tools/review.mjs';
import { check as formatCheck } from '../tools/format.mjs';

const require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const ex = (d) => new URL(`../examples/${d}/review.json`, import.meta.url).pathname;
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
  assert.equal(d.querySelector('#ba-list [aria-current="true"]').dataset.n, '2');
  const dig = w.BA_SESSION.digestOf([{ digest: 'REVIEW health-bar r1: Health bar\nPICK b "Chunky"', reviewer: 'Sam' }, null]);
  assert.match(dig, /^SESSION "Two pages": 2 pages, 1 reviewed \(from Sam\)$/m);
  assert.match(dig, /^=== 1 of 2: $/m);
  assert.match(dig, /^=== 2 of 2: damage-numbers r1 "[^"]+": not reviewed$/m);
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

test('split: a session file back into one feedback file per page', () => {
  const doc = JSON.parse(readFileSync(new URL('../conformance/valid/session.json', import.meta.url), 'utf8'));
  assert.deepEqual(formatCheck(doc).errors, []);
  const list = splitSession(doc);
  assert.deepEqual(list.map((x) => x.name), ['health-bar-r1.feedback.json', 'hit-shake-r2.feedback.json']);
  for (const x of list) assert.deepEqual(formatCheck(x.doc).errors, [], `${x.name} is a valid feedback document`);
  assert.throws(() => splitSession({ review: 'x' }), /not a session file/);
});
