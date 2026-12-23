// The page maker: what it makes from the options someone put together, and the round trip back from a page and its feedback.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../maker/page.js';
import * as S from '../maker/set.js';
import { fitSaid, readSaid } from '../maker/said.js';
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
  for (const n of ['a.psb', 'a.xcf', 'b.max', 'c.blend', 'e.avi']) assert.ok(P.howToExport(n), n);
  for (const n of ['x.GLB', 'x.fbx', 'x.stl', 'x.ply']) { assert.equal(P.kindOf(n), 'model'); assert.equal(P.howToExport(n), ''); }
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
  assert.throws(() => P.fromPage({ spec: { options: [] }, files: {} }), /An agent or another app made this page/);
  assert.throws(() => P.fromPage({ spec: { maker: {}, options: [] }, files: {} }), /its next round comes from there/, 'a page made inside Godot, Blender or Krita');
  assert.throws(() => P.readPage('<p>hello</p>'), /not a review page/);
});

test('the maker is one file with nothing from outside, and its script parses', async () => {
  const html = await makerHtml();
  assert.doesNotThrow(() => new Function(bundle('maker/maker.js')));
  assert.doesNotMatch(html.replace(/<script type="[^"]+"[\s\S]*?<\/script>/g, ''), /<(?:script|link|img)[^>]+(?:src|href)="https?:/);
  assert.ok(readFileSync(new URL('../maker/maker.css', import.meta.url), 'utf8').includes('prefers-reduced-motion'));
});

test('many pictures: names, sides and pairs from the folders they were in', () => {
  assert.deepEqual(S.withoutRoot(['shoot/day 1/a.jpg', 'shoot/day 2/b.jpg']), ['day 1/a.jpg', 'day 2/b.jpg']);
  assert.deepEqual(S.withoutRoot(['shoot/a.jpg']), ['a.jpg']);
  assert.deepEqual(S.sideOf('before/menu/start.png'), { side: 'old', name: 'menu/start.png' });
  assert.deepEqual(S.sideOf('home-after.png'), { side: 'now', name: 'home.png' });
  assert.deepEqual(S.sideOf('newsletter.png'), { side: '', name: 'newsletter.png' });
  const p = (name, sum) => ({ name, file: `pictures/${name}-${sum}`, w: 800, h: 600, sum });
  const set = { ask: 'changes', old: [p('home.png', 1), p('gone.png', 2), p('same.png', 3)], pics: [p('home.webp', 4), p('same.png', 3), p('fresh.png', 5)] };
  assert.deepEqual(S.pairs(set).list.map((x) => [x.name, !!x.old, !!x.now]), [['fresh.png', false, true], ['gone.png', true, false], ['home.webp', true, true]]);
  assert.equal(S.pairs(set).same, 1);
  assert.equal(S.addPics([p('b10.png', 1), p('b2.png', 1)], [p('b2.png', 9)]).map((x) => x.name + x.sum).join(), 'b2.png9,b10.png1');
});

test('many pictures: a page to choose from, what people said, and the next round without what they turned down', () => {
  const files = Object.fromEntries([1, 2, 3, 4].map((n) => [`pictures/r1-${n}.jpg`, u('image/jpeg')]));
  const st = { round: 1, title: 'Lea and Tom', from: 'Mia', options: [], reviewers: ['Sam', 'Lee'], set: { ask: 'choose', limit: '2', old: [], pics: [1, 2, 3, 4].map((n) => ({ name: `day ${n % 2}/DSC_${n}.jpg`, file: `pictures/r1-${n}.jpg`, w: 1800, h: 1200 })) } };
  const html = make(st, files), page = P.readPage(html), ids = page.spec.set.items.map((x) => x.id);
  assert.deepEqual(errorsOf(html), []);
  assert.equal(page.spec.question, 'Which 2 should we keep?');
  assert.equal(new Set(ids).size, 4);
  assert.equal(page.spec.set.items[0].group, 'day 1');
  const fb = (reviewer, v) => ({ review: page.spec.review, round: 1, reviewer, sentAt: '2026-12-23T10:00:00Z', options: { set: { label: 'x', marks: [{ n: 1, kind: 'pin', at: [0.5, 0.5], meaning: 'change', label: `${reviewer} says crop`, screen: ids[1] }] } },
    set: { ask: 'choose', total: 4, limit: 2, items: v.map((verdict, i) => ({ id: ids[i], file: page.spec.set.items[i].file, ...(verdict ? { verdict } : {}), ...(i ? {} : { note: 'Lovely' }) })).filter((x) => x.verdict || x.note) } });
  const one = P.startRound(page, [fb('Sam', ['keep', 'keep', 'no', ''])]);
  assert.equal(S.saidLine(S.saidOn(one.st.last.fb, page.spec), 'choose', ['Sam']), 'Sam kept 2 of 4, 1 not decided.');
  assert.deepEqual(one.st.set.pics.map((x) => x.name), ['day 1/DSC_1.jpg', 'day 0/DSC_2.jpg', 'day 0/DSC_4.jpg']);
  assert.match(one.st.changes[0], /1 picture you said no to/);
  const two = P.startRound(page, [fb('Sam', ['keep', 'no', 'no', '']), fb('Lee', ['keep', 'keep', 'no', 'maybe'])]), said = S.saidOn(two.st.last.fb, page.spec);
  assert.deepEqual(said.map((x) => [x.verdict, x.split]), [['keep', false], ['', true], ['no', false], ['maybe', false]]);
  assert.deepEqual(said[0].notes.map((n) => n.who), ['Sam', 'Lee']);
  assert.equal(said[1].marks.length, 2);
  assert.equal(P.notesOf(two.st.last.fb).set.length, 0, 'notes on a picture are shown with that picture');
  two.st.last.replies['set#1'] = 'done: cropped';
  const next = make(two.st, two.files), p2 = P.readPage(next);
  assert.deepEqual(errorsOf(next), []);
  assert.equal(p2.spec.round, 2);
  assert.equal(p2.spec.review, page.spec.review);
  assert.equal(p2.spec.set.items.length, 3);
  assert.ok(!('pictures/r1-3.jpg' in p2.files), 'what was turned down is not in the page any more');
  assert.equal(p2.spec.lastRound.items.find((x) => x.key === 'set#1').status, 'done');
});

test('many pictures: before and after, accepted ones are not asked about again', () => {
  const files = Object.fromEntries(['a1', 'a2', 'b1', 'c2'].map((n) => [`pictures/${n}.png`, u('image/png')])), p = (name, f, sum) => ({ name, file: `pictures/${f}.png`, w: 1280, h: 800, sum });
  const st = { round: 1, options: [], set: { ask: 'changes', old: [p('home.png', 'a1', 1), p('old.png', 'b1', 2)], pics: [p('home.png', 'a2', 3), p('new.png', 'c2', 4)] } };
  const html = make(st, files), page = P.readPage(html), it = page.spec.set.items;
  assert.deepEqual(errorsOf(html), []);
  assert.equal(page.spec.title, 'What changed');
  assert.deepEqual(it.map((x) => x.note || ''), ['', 'New: only there after', 'Gone: only there before']);
  const r = P.startRound(page, [{ review: page.spec.review, round: 1, reviewer: 'Sam', sentAt: 'x', options: { today: {}, a: {} }, set: { ask: 'changes', total: 3, items: [{ id: it[0].id, file: it[0].file, verdict: 'reject', note: 'Button gone' }, { id: it[1].id, file: it[1].file, verdict: 'accept' }] } }]);
  assert.deepEqual(S.pairs(r.st.set).list.map((x) => x.name), ['home.png', 'old.png']);
  assert.equal(S.saidLine(S.saidOn(r.st.last.fb, page.spec), 'changes', ['Sam']), 'Sam accepted 1 of 3, 1 not decided.');
});

test('options of several files: what each one shows is written over it, and comes back', () => {
  const files = Object.fromEntries(['a1', 'a2', 'b1', 'b2'].map((n) => [`pictures/${n}.png`, u('image/png')]));
  const html = make({ round: 1, slots: ['Computer', 'Phone'], options: ['a', 'b'].map((k) => ({ label: k, items: [pic(`pictures/${k}1.png`), pic(`pictures/${k}2.png`)] })) }, files), page = P.readPage(html);
  assert.deepEqual(errorsOf(html), []);
  assert.deepEqual(page.spec.panels.map((p) => [p.title, p.part]), [['Computer', 'computer'], ['Phone', 'phone']]);
  assert.deepEqual(P.fromPage(page).st.slots, ['Computer', 'Phone']);
});

test('where the page can\'t run, it still shows the question and the options, by number', () => {
  const files = { 'pictures/a.png': u('image/png'), 'pictures/b.png': u('image/png') }, st = { round: 1, title: 'Potion <3', options: [{ label: 'Bold', summary: 'Thick', items: [pic('pictures/a.png')] }, { label: 'Buy', items: [{ kind: 'words', text: 'Buy now' }] }] };
  const page = (more = {}) => P.pageHtml({ ...st, ...more }, files, { kit: 'KIT', generator: 'test', shown: { 'pictures/a.png': 'data:image/jpeg;base64,AA==' } }), html = page();
  assert.deepEqual(errorsOf(html), []);
  assert.match(html, /<div id="rk-asleep"[\s\S]*Potion &lt;3[\s\S]*reply with the number you would pick[\s\S]*1\. Bold<\/b><br>Thick<img src="data:image\/jpeg[\s\S]*2\. Buy<\/b>[\s\S]*Buy now[\s\S]*rk-asleep'\)\.remove/);
  assert.ok(!/>1\. Bold/.test(page({ blind: true })), 'names stay hidden when they should');
  assert.match(P.pageHtml(st, files, { kit: 'KIT', generator: 'test' }), /This page needs a web browser/);
});

test('an answer someone gave in a message counts like a file', () => {
  assert.deepEqual(P.numbersIn('1, 4 and 7-9, 40', 12), [1, 4, 7, 8, 9]);
  const files = { 'pictures/a.png': u('image/png'), 'pictures/b.png': u('image/png') }, st = { round: 1, options: ['a', 'b'].map((k) => ({ label: k, items: [pic(`pictures/${k}.png`)] })) }, page = P.readPage(make(st, files)), [a, b] = page.spec.options.map((o) => o.id);
  const sam = P.typedAnswer(page.spec, { who: 'Sam', pick: b, text: 'Bigger please' }), any = P.typedAnswer(page.spec, { text: 'Neither, sorry' });
  const r = P.startRound(page, [sam, any]);
  assert.deepEqual(P.votesOf(r.st.last.fb, page.spec.options).map((v) => [v.id, v.picks]).sort(), [[a, []], [b, ['Sam']]].sort());
  assert.match(JSON.stringify(P.notesOf(r.st.last.fb)), /Bigger please.*Neither, sorry|Neither, sorry.*Bigger please/);
});

test('a document in two versions: one question per page, a pick, and the next round with the corrected file', () => {
  const pages = (v, n) => Array.from({ length: n }, (_, i) => ({ name: `Page ${i + 1}`, file: `pictures/${v}-${i + 1}.png`, w: 1000, h: 1414 }));
  const files = Object.fromEntries([...pages('q', 2), ...pages('b', 3), ...pages('n', 3)].map((p) => [p.file, u('image/png')])), set = { ask: 'pages', limit: '', old: [], pics: [], docs: [] };
  S.addDoc(set, 'Quiet', pages('q', 2)); S.addDoc(set, 'Bright', pages('b', 3));
  const html = make({ round: 1, title: 'Leaflet', from: 'Mia', options: [], set }, files), page = P.readPage(html);
  assert.deepEqual(errorsOf(html), []);
  assert.deepEqual(page.spec.options.map((o) => [o.id, o.label]), [['a', 'Quiet'], ['b', 'Bright']]);
  assert.equal(page.spec.question, 'Which version works best, and what would you change?');
  assert.deepEqual(page.spec.set.items.map((x) => Object.keys(x.images).join()), ['a,b', 'a,b', 'b']);
  assert.match(P.pageHtml({ round: 1, title: 'Leaflet', options: [], set }, files, { kit: 'KIT', generator: 'test', shown: { 'pictures/q-2.png': 'data:image/webp;base64,AA==' } }), /Quiet, page 2/, 'where a page cannot run, the pages are shown with their names');
  const mark = (id, label, screen) => ({ [id]: { label: id, marks: [{ n: 1, kind: 'pin', at: [0.5, 0.5], meaning: 'change', label, screen }] } });
  const fb = (reviewer, pick, options) => ({ review: page.spec.review, round: 1, reviewer, pick, sentAt: '2026-12-23T10:00:00Z', options, set: { ask: 'pages', total: 3, items: [] } });
  const r = P.startRound(page, [fb('Sam', 'b', mark('b', 'Bigger map', 'page-3')), fb('Lee', 'b', {})]);
  assert.deepEqual(r.st.set.docs.map((d) => [d.id, d.label, d.pages.length]), [['a', 'Quiet', 2], ['b', 'Bright', 3]]);
  assert.equal(P.votesOf(r.st.last.fb, page.spec.options)[0].label, 'Bright');
  const said = S.saidOn(r.st.last.fb, page.spec);
  assert.deepEqual(said.map((x) => x.marks.length), [0, 0, 1]);
  assert.deepEqual(S.notedPages(said, page.spec).map((x) => [x.name, x.file, x.marks.length]), [['Page 3, Bright', 'pictures/b-3.png', 1]]);
  assert.equal(S.saidLine(said, 'pages', ['Sam', 'Lee']), '2 people left one note on 1 of 3 pages.');
  r.st.set.docs = r.st.set.docs.filter((d) => d.id === 'b'); S.addDoc(r.st.set, 'Bright', pages('n', 3)); r.st.last.replies['b#1'] = 'done: bigger';
  const next = make(r.st, r.files = { ...r.files, ...files }), p2 = P.readPage(next);
  assert.deepEqual(errorsOf(next), []);
  assert.equal(p2.spec.round, 2);
  assert.deepEqual(p2.spec.options.map((o) => o.id), ['b'], 'a version keeps its letter');
  assert.equal(p2.spec.set.items[2].images.b, 'pictures/n-3.png');
  assert.equal(p2.spec.lastRound.items.find((x) => x.key === 'b#1').status, 'done');
  const said2 = P.typedAnswer(page.spec, { who: 'Ana', pick: 'a', text: 'Too loud' });
  assert.equal(said2.pick, 'a');
});

test('feedback copied as text and pasted from a chat is read like the file', () => {
  const text = `Sam, 14:02
> REVIEW fox-or-owl-ab12 r1: Fox or owl (final) (from Sam)
> Q: Which one?
> PICK a "Owl" | stars today=2 a=4/5
> APPROVED WITH CHANGES: build a "Owl" with the notes below taken in; no new round
> OVERALL "Close. Nearly "there"."
> [today] "Fox"
>   note: "Too angry"
> [a] "Owl"
>   1. change circle top-left, at 200,150 px \u201cRounder eyes\u201d
>   2. like pin [beak] "Nice" @1.5s (priority high)
See you tomorrow!

REVIEW fox-or-owl-ab12 r1: Fox or owl (final) (from Lee)
PICK today "Fox"`;
  const [sam, lee, more] = readSaid(text);
  assert.equal(more, undefined);
  assert.deepEqual([sam.review, sam.round, sam.title, sam.reviewer, sam.pick, sam.approval], ['fox-or-owl-ab12', 1, 'Fox or owl (final)', 'Sam', 'a', 'approved-with-changes']);
  assert.deepEqual([sam.options.today.rating, sam.options.a.rating, sam.options.today.note, sam.overall], [2, 4, 'Too angry', 'Close. Nearly "there".']);
  assert.deepEqual(sam.options.a.marks.map((m) => [m.n, m.kind, m.meaning, m.label, m.t]), [[1, 'circle', 'change', 'Rounder eyes', undefined], [2, 'pin', 'like', 'Nice', 1.5]]);
  assert.doesNotMatch(sam.digest, /tomorrow/);
  assert.equal(lee.pick, 'today');
  const spec = { review: 'fox-or-owl-ab12', round: 1, options: [{ id: 'today', label: 'Fox' }, { id: 'a', label: 'Owl' }] };
  assert.equal(P.votesOf(P.gather(spec, [sam, lee].map((d) => fitSaid(d, spec))).fb, spec.options).reduce((n, v) => n + v.picks.length, 0), 2);
  assert.deepEqual(readSaid('Can you review this? I like the REVIEW page.'), []);
  // many pictures: the kept ones are named, and with none left open the others are a no
  const set = { review: 'shoot-1', round: 1, options: [{ id: 'set', label: 'The pictures' }], set: { ask: 'choose', items: ['a.jpg', 'b.jpg', 'c.jpg'].map((file, i) => ({ id: `p${i}`, file, image: file, size: [100, 200] })) } };
  const [ana] = readSaid('REVIEW shoot-1 r1: Shoot (from Ana)\nSET 3 pictures: 1 kept, 1 maybe, 1 no, 0 not decided\n  KEPT a.jpg\n  MAYBE b.jpg\n  note on b.jpg: "Dark"\n[set] "The pictures"\n  1. change pin center, at 50,50 px "Crop" [on b.jpg]');
  fitSaid(ana, set);
  assert.deepEqual(S.saidOn(ana, set).map((x) => [x.verdict, x.notes.length, x.marks.map((m) => m.at.join()).join()]), [['keep', 0, ''], ['maybe', 1, '0.5,0.25'], ['no', 0, '']]);
});

test('a corrected document takes the place of the version it is named after', () => {
  const set = { ask: 'pages', docs: [] }, p = (n) => [{ file: n }];
  S.addDoc(set, 'Calm', p(1)); S.addDoc(set, 'Loud', p(2)); S.addDoc(set, 'leaflet calm v2', p(3)); S.addDoc(set, 'Third', p(4));
  assert.deepEqual(set.docs.map((d) => [d.id, d.label, d.pages[0].file]), [['a', 'Calm', 3], ['b', 'Loud', 2], ['c', 'Third', 4]]);
});
