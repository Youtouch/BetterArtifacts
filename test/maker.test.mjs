// The page maker: what it makes from the options someone put together, and the round trip back from a page and its feedback.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../maker/page.js';
import { check } from '../tools/check.mjs';
import { bundle, makerHtml } from '../tools/maker.mjs';

const u = (t) => ({ type: t, url: `data:${t};base64,AA==` });
const make = (st, files) => P.pageHtml(st, files, { kit: 'KIT', generator: 'test' });
const errorsOf = (html) => check(html.replace(/<script>\nKIT\n<\/script>/, '<script src="review-kit.js"></script>')).errors;
const pic = (file, more = {}) => ({ kind: 'picture', file, w: 800, h: 600, ...more });

test('names from files: what they share goes, camera names stay blank', () => {
  assert.deepEqual(P.niceNames(['logo_v2-fox.png', 'logo_v2-owl.png']), ['Fox', 'Owl']);
  assert.deepEqual(P.niceNames(['menu dark.png', 'menu light.png']), ['Dark', 'Light']);
  assert.deepEqual(P.niceNames(['v1.png', 'v2.png']), ['Version 1', 'Version 2']);
  assert.deepEqual(P.niceNames(['IMG_1234.jpg', 'Screenshot 2026-12-01 at 10.10.10.png']), ['', '']);
  assert.deepEqual(P.niceNames(['heroIdle.png']), ['Hero Idle']);
});

test('numbered pictures are one animation; six or more, evenly numbered', () => {
  const f = (n) => ({ name: `coin_${String(n).padStart(2, '0')}.png` });
  assert.equal(P.numbered(Array.from({ length: 8 }, (_, i) => f(i)))[0].list.length, 8);
  assert.equal(P.numbered(Array.from({ length: 4 }, (_, i) => f(i))).length, 0);
  assert.equal(P.numbered([0, 1, 2, 3, 9, 12].map(f)).length, 0);
});

test('files a browser cannot show say how to export them', () => {
  for (const n of ['a.psd', 'b.fbx', 'c.blend', 'd.pdf', 'e.avi']) assert.ok(P.howToExport(n), n);
  assert.equal(P.kindOf('x.GLB'), 'model');
  assert.equal(P.kindOf('noname', 'image/png'), 'picture');
});

test('every kind of file makes a page the checker accepts', () => {
  const files = { 'pictures/a.png': u('image/png'), 'pictures/b.png': u('image/png'), 'clips/c.mp4': u('video/mp4'), 'sounds/a.wav': u('audio/wav'), 'sounds/b.wav': u('audio/wav'),
    'models/a.obj': { text: 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3' }, 'models/b.obj': { text: 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3' } };
  const two = (f) => ({ round: 1, options: ['a', 'b'].map((k) => ({ label: k, items: [].concat(f(k)) })) });
  assert.deepEqual(errorsOf(make(two((k) => pic(`pictures/${k}.png`)), files)), []);
  assert.deepEqual(errorsOf(make(two((k) => ({ kind: 'sound', file: `sounds/${k}.wav` })), files)), []);
  assert.deepEqual(errorsOf(make(two((k) => ({ kind: 'model', file: `models/${k}.obj` })), files)), []);
  assert.deepEqual(errorsOf(make(two((k) => ({ kind: 'words', text: `Hello <b>${k}</b>` })), files)), []);
  assert.deepEqual(errorsOf(make(two((k) => ({ kind: 'frames', file: `frames/${k}_##.png`, list: ['pictures/a.png', 'pictures/b.png'], fps: 12 })), files)), []);
  assert.deepEqual(errorsOf(make(two(() => [pic('pictures/a.png'), pic('pictures/b.png')]), files)), []);
  const mixed = make({ round: 1, options: [{ label: 'Still', items: [pic('pictures/a.png')] }, { label: 'Clip', items: [{ kind: 'clip', file: 'clips/c.mp4', w: 800, h: 600, dur: 2 }] }, { label: 'Text', items: [{ kind: 'words', text: 'Hi' }] }] }, files);
  assert.deepEqual(errorsOf(mixed), []);
  assert.equal(P.readPage(mixed).spec.loop, 2);
});

test('there and back: a page, its feedback, and the next round', () => {
  const files = { 'pictures/r1-1.png': u('image/png'), 'pictures/r1-2.png': u('image/png') };
  const st = { round: 1, title: 'Fox or owl', from: 'Mia', options: [{ label: 'Fox', now: true, items: [pic('pictures/r1-1.png')] }, { label: 'Owl', items: [pic('pictures/r1-2.png')] }] };
  const page = P.readPage(make(st, files));
  assert.match(page.spec.review, /^fox-or-owl-[a-z0-9]{4}$/, 'two pages with one title keep their notes apart');
  assert.deepEqual(page.spec.options.map((o) => o.id), ['today', 'a']);
  const fb = (reviewer, pick, label) => ({ review: page.spec.review, round: 1, reviewer, pick, sentAt: '2026-12-23T10:00:00Z', overall: 'Close.', options: { a: { label: 'Owl', rating: 4, note: 'calmer', marks: [{ n: 1, kind: 'pin', at: [0.5, 0.25], label, meaning: 'change' }] } } });
  assert.throws(() => P.gather(page.spec, [{ ...fb('Sam', 'a', 'x'), review: 'other' }]), /for another page/);
  assert.throws(() => P.gather(page.spec, [{ ...fb('Sam', 'a', 'x'), round: 3 }]), /round 3, and the page is round 1/);
  const r = P.startRound(page, [fb('Sam', 'a', 'eyes'), fb('Lee', 'a', 'beak'), fb('Ana', 'today', 'tail')]);
  assert.equal(r.st.round, 2);
  assert.equal(P.votesOf(r.st.last.fb, r.st.options)[0].label, 'Owl');
  assert.deepEqual(P.notesOf(r.st.last.fb).a.filter((n) => n.kind === 'mark').map((n) => [n.who, n.text]), [['Sam', 'eyes'], ['Lee', 'beak'], ['Ana', 'tail']]);
  assert.deepEqual(P.notesOf(r.st.last.fb)[''][0].parts.map((p) => p.who), ['Sam', 'Lee', 'Ana']);
  r.files['pictures/r2-1.png'] = u('image/png');
  r.st.options[1].items[0] = pic('pictures/r2-1.png');
  r.st.last.replies['a#1'] = 'done: rounder';
  const html = make(r.st, r.files), p2 = P.readPage(html);
  assert.deepEqual(errorsOf(html), []);
  assert.equal(p2.spec.review, page.spec.review);
  assert.equal(p2.spec.options[1].was.shot, 'pictures/r1-2.png', 'holding B shows last round');
  assert.ok(p2.files['pictures/r1-2.png'], 'and the page carries that picture');
  assert.deepEqual(p2.spec.lastRound.items.filter((x) => x.status === 'done').map((x) => x.reply), ['Rounder']);
  assert.equal(p2.spec.history[0].pickLabel, 'Owl');
  // and once more
  const r3 = P.startRound(p2, [{ review: page.spec.review, round: 2, reviewer: 'Sam', pick: 'a', options: {}, lastRound: { 'a#1': { ok: true, retested: true } } }]);
  const p3 = P.readPage(make(r3.st, r3.files));
  assert.deepEqual(p3.spec.history.map((x) => x.round), [1, 2]);
  assert.deepEqual(p3.spec.history[0].retest.settled, ['a#1']);
});

test('words someone changed come back as the next round\'s words, and their own version as an option', () => {
  const st = { round: 1, options: [{ label: 'Short', items: [{ kind: 'words', text: 'Buy' }] }, { label: 'Long', items: [{ kind: 'words', text: 'Add to basket' }] }] };
  const page = P.readPage(make(st, {}));
  const r = P.startRound(page, [{ review: page.spec.review, round: 1, reviewer: 'Sam', pick: 'mine-1', options: { b: { label: 'Long', tokens: { words: ['Add to basket', 'Add to cart'] } }, 'mine-1': { label: 'Sam\'s', from: 'a', tokens: { words: ['Buy', 'Buy it'] } } } }]);
  assert.deepEqual(r.st.options.map((o) => o.items[0].text), ['Buy', 'Add to cart', 'Buy it']);
});

test('pages from agents are refused in plain words', () => {
  assert.throws(() => P.fromPage({ spec: { options: [] }, files: {} }), /An agent or a script made this page/);
  assert.throws(() => P.readPage('<p>hello</p>'), /not a review page/);
});

test('the maker is one file with nothing from outside, and its script parses', async () => {
  const html = await makerHtml();
  assert.doesNotThrow(() => new Function(bundle('maker/maker.js')));
  assert.doesNotMatch(html.replace(/<script type="[^"]+"[\s\S]*?<\/script>/g, ''), /<(?:script|link|img)[^>]+(?:src|href)="https?:/);
  assert.ok(readFileSync(new URL('../maker/maker.css', import.meta.url), 'utf8').includes('prefers-reduced-motion'));
});
