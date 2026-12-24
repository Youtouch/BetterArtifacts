// One file at the end of a review, including removed options, changed media and individual submissions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { JSDOM } from 'jsdom';
import { filesOf, specToHtml, withHistory, withModels, withOthers } from '../tools/review.mjs';
import { roundEntry, revision } from '../tools/rounds.mjs';
import { check } from '../tools/check.mjs';
import { readPage, startRound, pageHtml, filesNeeded, fromPage, lastFileNumber, pageParts } from '../maker/page.js';
import { pageHtml as inSession } from '../tools/session.mjs';

const kit = readFileSync(new URL('../kit/review-kit.js', import.meta.url), 'utf8');
const asset = (v) => 'data:image/png;base64,' + Buffer.from(v).toString('base64');
const picture = (file) => ({ kind: 'picture', file, w: 800, h: 600 });
const make = (st, files) => pageHtml(st, Object.fromEntries(filesNeeded(st, files).map((n) => [n, files[n]])), { kit });
const note = 'Keep this </script><script>window.bad = true</script> & that.';
const feedback = (round, reviewer) => ({ round, reviewer, review: 'demo', pick: 'a', extra: { $rkAsset: 1, value: '\0rk:1' }, overall: note, options: { a: { rating: 4, note: 'Feedback ' + round,
  ...(round === 2 ? { layout: { picture: { moved: [14, -8], scale: 1.2 } } } : {}), marks: [{ n: 1, kind: 'pin', at: [0.3, 0.25], label: 'Here' }] } } });
function fiveRounds() {
  let st = { round: 1, id: 'demo', title: 'Round trip', options: [{ now: true, label: 'Base' }, { label: 'Choice' }] }, files = {}, html;
  for (let round = 1; round <= 5; round++) {
    if (round === 2) { st.options.push({ label: 'Removed' }); st.slots = ['Scene', 'Caption']; st.view = 'grid'; }
    if (round === 3) { st.options.pop(); st.slots = []; st.view = 'side'; }
    st.options.forEach((o, i) => {
      const name = 'pictures/' + i + '.png';
      files[name] = { type: 'image/png', url: asset(i ? round + '-' + i : 'same') };
      o.items = [picture(name)];
      if (round === 2) o.items.push({ kind: 'words', text: 'Option ' + i });
    });
    html = make(st, files);
    if (round === 5) break;
    const sam = feedback(round, 'Sam');
    sam.state = { v: 1, cur: 'a', pick: 'a', opts: [{ id: 'a', layout: round === 2 ? { picture: { dx: 9, dy: 2 } } : {} }],
      marks: [{ opt: 'a', id: 'saved', kind: 'pen', pts: [[1, 5], [200, 40]], label: 'Line' }] };
    ({ st, files } = startRound(readPage(html), [sam, feedback(round, 'Bo')]));
    st.last.replies['a#1'] = 'done: adjusted ' + round;
  }
  return html;
}

test('round archive saves every layout and submission once and survives an edit of the latest page', () => {
  const html = fiveRounds(), page = readPage(html);
  assert.deepEqual(check(html).errors, []);
  assert.deepEqual(page.revisions.map((r) => r.spec.round), [1, 2, 3, 4]);
  assert.equal(html.split(asset('same')).length, 2);
  assert.equal(html.split(asset('2-2')).length, 2);
  assert.ok(!html.includes(note));
  const two = page.revisions[1];
  assert.equal(two.files['pictures/2.png'], asset('2-2'));
  assert.equal(two.spec.options[2].label, 'Removed');
  assert.equal(two.spec.panels.length, 2);
  assert.equal(two.spec.view, 'grid');
  assert.ok(two.spec.css.includes('.bm-words'));
  assert.deepEqual(two.feedback.map((d) => d.reviewer), ['Sam', 'Bo']);
  assert.equal(two.feedback[1].overall, note);
  assert.deepEqual(two.feedback[1].extra, feedback(2, 'Bo').extra);
  assert.equal(two.reply.replies['a#1'], 'done: adjusted 2');
  assert.ok(page.revisions.every((r) => !r.spec.history && !r.spec.revisions));
  const edit = fromPage(page);
  assert.deepEqual(readPage(make(edit.st, edit.files)).revisions, page.revisions);
});

test('only compare saved values in a layout that can still display them', () => {
  const spec = { review: 'demo', title: 'Numbers', round: 1, options: [{ id: 'a' }, { id: 'b' }],
    tokens: { n: { type: 'number', default: 41, min: 1, max: 99 } }, panels: [{ text: 'Amount {n}' }] };
  const doc = feedback(1, 'Sam');
  const entry = (old, current, files = {}) => {
    const history = [roundEntry(1, { spec: old, fb: doc })];
    const html = specToHtml({ ...current, round: 2, history }, 'kit.js', {}, [revision(old, files, [doc])]);
    return readPage(html).spec.history[0];
  };
  const newDefault = { ...spec, tokens: { n: { ...spec.tokens.n, default: 87 } } };
  const changed = entry(spec, newDefault);
  assert.equal(changed.values.n, 41);
  assert.ok(!changed.openOnly);
  const limited = { ...spec, tokens: { n: { ...spec.tokens.n, min: 60 } } };
  assert.ok(entry(spec, limited).openOnly);
  const direct = { ...spec, panels: [{ image: 'background.png' }] };
  assert.ok(entry(direct, direct, { 'background.png': asset('old') }).openOnly);
  const inline = (v) => ({ ...spec, tokens: { art: 'image' }, options: [{ id: 'a', tokens: { art: asset(v) } }, { id: 'b' }] });
  assert.ok(entry(inline('before'), inline('after')).openOnly);
  const prototype = { ...spec, panels: [{ page: 'demo.html' }] };
  assert.ok(entry(prototype, prototype, { 'demo.html': 'data:text/html;base64,QQ==' }).openOnly);
  doc.options.a.layout = { caption: { hidden: true, moved: [13, 15] } };
  assert.ok(entry(spec, spec).openOnly);
});

const open = async (html, t, setup) => {
  const { window: w } = new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.test/', pretendToBeVisual: true,
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.HTMLMediaElement.prototype.pause = () => {};
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.CSS ||= {}; w.CSS.escape ||= String;
      w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
      setup?.(w);
    } });
  t.after(() => w.close());
  await new Promise((done) => w.addEventListener('load', done, { once: true }));
  assert.ok(w.ReviewKit?.state);
  assert.equal(w.bad, undefined);
  return w;
};
test('an earlier implicit value stays at its default beside a newer override', async (t) => {
  const spec = { review: 'demo', title: 'Numbers', round: 1, view: 'single', options: [{ id: 'a' }, { id: 'b' }],
    tokens: { amount: '10..100' }, panels: [{ text: 'Amount {amount}' }] };
  const fb = feedback(1, 'Sam'), history = [roundEntry(1, { spec, fb })];
  const now = { ...spec, round: 5, history, options: spec.options.map((o) => ({ ...o, tokens: { amount: 80 } })) };
  const build = (current) => specToHtml(current, 'inline', {}, [revision(spec, {}, [fb])]);
  const w = await open(build(now), t);
  w.document.querySelector('[data-panel="history"]').click();
  w.document.querySelector('[data-rcmpwith="r1"]').click();
  assert.deepEqual([...w.document.querySelectorAll('.rk-rdiff td')].map((x) => x.textContent), ['10', '80']);
  w.document.querySelector('[data-act="rcmp-stop"]').click();
  w.document.querySelector('[data-revision="1"]').click();
  const past = await open(w.document.querySelector('dialog iframe').srcdoc, t);
  past.document.querySelectorAll('.rk-tabs button')[1].click();
  for (const key of ['Enter', ' ']) {
    const button = past.document.querySelector('[data-hold]');
    button.dispatchEvent(new past.KeyboardEvent('keydown', { key, bubbles: true }));
    assert.equal(past.ReviewKit.state.flash, true);
    past.dispatchEvent(new past.KeyboardEvent('keyup', { key }));
    assert.equal(past.ReviewKit.state.flash, false);
  }
  assert.ok(readPage(build({ ...now, tokens: { amount: '10..100 =42' } })).spec.history[0].openOnly);
});

test('a sprite only requires the current sheet after a sequence is replaced', () => {
  for (const coin of ['sprite @Coin', { block: 'sprite', group: 'Coin' }]) {
    const sprite = (file) => ({ round: 2, tokens: { coin }, options: [{ id: 'a', tokens: { 'coin-sheet': file } }] });
    const now = withHistory(sprite('current.png'), sprite('frames/missing_##.webp'));
    assert.doesNotThrow(() => withModels(now, 'review.json'));
    assert.throws(() => filesOf(now, '.', { requireMedia: true }), /missing media: current.png/);
  }
  const tokens = { coin: { block: 'sprite', defaults: { sheet: 'default.png' } } };
  assert.throws(() => filesOf({ tokens }, '.', { requireMedia: true }), /missing media: default.png/);
});

test('editing a reopened round keeps extensionless sounds and models when adding another option', () => {
  for (const [kind, ext] of [['sound', 'wav'], ['model', 'glb']]) {
    const file = (n) => kind + 's/r2-' + n + '.' + ext;
    const option = (n) => ({ label: 'Option ' + n, items: [{ kind, file: file(n) }] });
    const start = { id: 'demo', round: 2, title: 'Edit', options: [option(1), option(4)] };
    const urls = ['YQ==', 'Yg==', 'Yw=='].map((v) => 'data:' + (kind === 'sound' ? 'audio/wav' : 'model/gltf-binary') + ';base64,' + v);
    const { st, files } = fromPage(readPage(make(start, { [file(1)]: { url: urls[0] }, [file(4)]: { url: urls[1] } })));
    const next = lastFileNumber(st.round, files) + 1;
    st.options.push(option(next));
    files[file(next)] = { url: urls[2] };
    assert.deepEqual(Object.values(pageParts(st, files).spec.data[kind + 's']), urls);
  }
});

test('unchanged sounds and models are shared with the current page and reopen in the archive', async (t) => {
  const data = { sounds: { click: 'data:audio/wav;base64,YQ==' }, models: { scene: 'data:model/gltf-binary;base64,Yg==' } };
  const spec = { review: 'demo', title: 'Shared assets', round: 1, options: [{ id: 'a' }, { id: 'b' }], data };
  const fb = feedback(1, 'Sam'), history = [roundEntry(1, { spec, fb })];
  const html = specToHtml({ ...spec, round: 2, history }, 'inline', {}, [revision(spec, {}, [fb])]);
  for (const url of [data.sounds.click, data.models.scene]) assert.equal(html.split(url).length, 2);
  assert.deepEqual(readPage(html).revisions[0].spec.data, data);
  const w = await open(html, t);
  w.document.querySelector('[data-panel="history"]').click();
  w.document.querySelector('[data-revision="1"]').click();
  assert.deepEqual(readPage(w.document.querySelector('dialog iframe').srcdoc).spec.data, data);
});

test('saved media uses embedded files and saved widths remain navigable', async (t) => {
  const spec = { review: 'demo', title: 'Media', round: 1, view: 'grid', widths: [390, 800], loop: 2,
    tokens: { image: { type: 'image', default: 'a.png' } },
    options: [{ id: 'a', media: { type: 'video', src: 'intro.mp4' } }, { id: 'b', media: { type: 'audio', src: 'track.wav' } }] };
  const doc = { ...feedback(1, 'Sam'), checklist: { items: [{ id: 'task17', text: 'Check clarity', verdict: 'pass' }] } };
  const history = [roundEntry(1, { spec, fb: doc })];
  assert.equal(history[0].todayValues.image, 'a.png');
  const files = { 'intro.mp4': 'data:video/mp4;base64,YQ==', 'track.wav': 'data:audio/wav;base64,Yg==' };
  const w = await open(specToHtml({ ...spec, round: 2, history }, 'inline', files, [revision(spec, files, [doc])]), t);
  w.document.querySelector('[data-panel="history"]').click();
  w.document.querySelector('[data-revision="1"]').click();
  const past = await open(w.document.querySelector('dialog iframe').srcdoc, t, (w) => {
    w.matchMedia = (query) => ({ matches: query.includes('reduced-motion') });
  });
  assert.equal(past.ReviewKit.state.playing, false);
  const d = past.document;
  assert.equal(d.querySelector('.rk-media-video video').src, files['intro.mp4']);
  assert.equal(d.querySelector('.rk-media-audio audio').src, files['track.wav']);
  assert.match(d.querySelector('.rk-pbody').textContent, /Check clarity/);
  d.querySelector('[data-act="all-widths"]').click();
  assert.equal(past.ReviewKit.state.view, 'widths');
});

test('saved timed feedback keeps translated controls and releases a span when visiting another note', async (t) => {
  const spec = { review: 'demo', round: 1, title: 'Intro', lang: 'fr', loop: 5, panels: [{ html: '<div>Intro</div>' }],
    options: [{ id: 'a', label: 'Premier' }, { id: 'b', label: 'Second' }] };
  const doc = feedback(1, 'Jo');
  doc.options.a.marks = [{ n: 1, kind: 'span', span: [1, 2], label: 'Trim' }, { n: 2, kind: 'pin', at: [0.3, 0.4], t: 4, label: 'Ending' }];
  const w = await open(specToHtml({ ...spec, round: 2, history: [{ round: 1 }] }, 'inline', {}, [revision(spec, {}, [doc])]), t);
  w.document.querySelector('[data-panel="history"]').click();
  w.document.querySelector('[data-revision="1"]').click();
  const past = await open(w.document.querySelector('dialog iframe').srcdoc, t);
  const d = past.document;
  assert.match(d.querySelector('[data-view="side"]').textContent, /Côte à côte/);
  d.querySelector('[data-saved-mark]').click();
  assert.equal(past.ReviewKit.state.sect.a, 1);
  d.querySelector('.rk-pbody [data-act="sect"]').click();
  assert.equal(past.ReviewKit.state.sect, null);
  d.querySelector('[data-saved-mark]').click();
  d.querySelectorAll('[data-saved-mark]')[1].click();
  assert.equal(past.ReviewKit.state.sect, null);
});

test('a saved picture set offers its included colleagues and a way back to the sheet', async (t) => {
  const spec = { review: 'demo', title: 'Sheet', round: 1, set: { ask: 'choose', items: ['a.png', 'b.png'] },
    others: [feedback(1, 'Jo'), feedback(1, 'SAM'), feedback(2, 'Other round')] };
  const doc = { review: 'demo', round: 1, reviewer: 'Sam', options: {} };
  const files = { 'a.png': asset('a'), 'b.png': asset('b') };
  const w = await open(specToHtml({ ...spec, round: 2, others: [], history: [{ round: 1 }] }, 'inline', files, [revision(spec, files, [doc])]), t);
  w.document.querySelector('[data-panel="history"]').click();
  w.document.querySelector('[data-revision="1"]').click();
  assert.deepEqual([...w.document.querySelectorAll('dialog [data-person] option')].map((o) => o.text), ['Original', 'Sam', 'Jo']);
  const past = await open(w.document.querySelector('dialog iframe').srcdoc, t);
  const d = past.document;
  d.querySelector('[data-saved-option]').click();
  d.querySelector('[data-setgo="1"]').click();
  d.querySelector('[data-act="set-all"]').click();
  assert.equal(past.ReviewKit.state.view, 'grid');
});
test('a repeat submission counts once and both versions can be read, newest first', async (t) => {
  const page = readPage(fiveRounds());
  const first = { ...feedback(5, 'Jo'), sentAt: '2026-01-01', overall: 'First' };
  const second = { ...first, sentAt: '2026-01-03', overall: 'Second' };
  for (const pair of [[second, first], [first, second]]) {
    const { st, files } = startRound(page, pair);
    assert.equal(st.last.fbs.length, 1);
    assert.equal(st.last.fb.overall, 'Second');
    const w = await open(make(st, files), t);
    w.document.querySelector('[data-panel="history"]').click();
    w.document.querySelector('[data-revision="5"]').click();
    const view = w.document.querySelector('dialog [data-person]');
    assert.deepEqual([...view.options].map((o) => o.text), ['Original', 'Jo · submission 2', 'Jo · submission 1']);
    assert.match(w.document.querySelector('dialog iframe').srcdoc, /"overall":"Second"/);
  }
});
test('round archive opens the original or either reviewer, isolates drafts and keeps old assets separate', async (t) => {
  const w = await open(fiveRounds(), t), d = w.document, state = w.ReviewKit.state;
  state.overall = 'Unfinished round 5';
  d.querySelector('[data-panel="history"]').click();
  assert.equal(d.querySelector('[data-rcmpwith="r2"]'), null, 'an old layout cannot use the current panels');
  d.querySelector('[data-rcmpwith="r3"]').click();
  assert.equal(d.querySelector('.rk-frame .rk-p-img').src, asset('3-1'));
  d.querySelector('[data-act="rcmp-stop"]').click();
  const trigger = d.querySelector('[data-revision="2"]');
  trigger.click();
  const frame = d.querySelector('dialog iframe'), view = d.querySelector('dialog [data-person]');
  assert.equal(frame.getAttribute('sandbox'), 'allow-scripts');
  assert.match(frame.title, /Round 2.*Sam/);
  const sam = await open(frame.srcdoc, t);
  assert.equal(sam.ReviewKit.state.opts[1].layout.picture.dx, 9);
  assert.equal(sam.ReviewKit.state.marks[0].kind, 'pen');
  assert.ok(sam.document.querySelector('.rk-pbody').textContent.includes(note));
  assert.equal(sam.document.querySelectorAll('.rk-tabs button').length, 3);
  assert.equal(sam.ReviewKit.saveFile, undefined);
  view.value = '1'; view.dispatchEvent(new w.Event('change'));
  const bo = await open(frame.srcdoc, t);
  assert.equal(bo.ReviewKit.state.opts[1].layout.picture.dy, -8);
  assert.equal(bo.ReviewKit.state.marks[0].kind, 'pin');
  assert.match(bo.document.querySelector('.rk-pbody').textContent, /Replies for this round.*Sam.*Here.*Adjusted 2/);
  view.value = '-1'; view.dispatchEvent(new w.Event('change'));
  const original = await open(frame.srcdoc, t);
  assert.equal(original.ReviewKit.state.marks.length, 0);
  assert.equal(original.ReviewKit.state.opts[1].layout.picture, undefined);
  assert.equal(original.document.querySelectorAll('.rk-p-img')[2].src, asset('2-2'));
  d.querySelector('[data-back]').click();
  assert.equal(d.activeElement, trigger);
  assert.equal(state.overall, 'Unfinished round 5');
  assert.equal(w.ReviewKit.config.round, 5);
});

test('CLI can advance twice after replacing a clip and removing its old filename', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rk-clips-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tool = fileURLToPath(new URL('../tools/review.mjs', import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [tool, ...args], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
  const file = join(dir, 'review.json');
  for (const round of [1, 2, 3]) {
    const clip = 'clip' + round + '.mp4';
    writeFileSync(join(dir, clip), 'take' + round);
    writeFileSync(file, JSON.stringify({ review: 'demo', round, title: 'Clips', panels: [{ video: '{clip}' }],
      tokens: { clip: { type: 'image', default: clip } }, options: [{ id: 'today', label: 'Base' }, { id: 'a', label: 'Clip', tokens: { clip } }] }));
    if (round === 3) break;
    writeFileSync(join(dir, 'notes.json'), JSON.stringify(feedback(round, 'Jo')));
    run('next', 'review.json', 'notes.json');
    rmSync(join(dir, clip));
  }
  run('review.json', 'out');
  const page = readPage(readFileSync(join(dir, 'out/index.html'), 'utf8'));
  assert.deepEqual(page.revisions.map((r) => Object.keys(r.files)), [['clip1.mp4'], ['clip2.mp4']]);
});

test('CLI next freezes old files before replacement and keeps individual feedback when merging', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rk-round-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tool = fileURLToPath(new URL('../tools/review.mjs', import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [tool, ...args], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
  const put = (file, value) => writeFileSync(join(dir, file), JSON.stringify(value));
  const spec = { review: 'demo', title: 'Test', round: 1, history: [], tokens: { shot: 'image =same.png', name: 'text =logo.png' }, panels: [{ image: '{shot}' }],
    options: [{ id: 'a', label: 'First' }, { id: 'b', label: 'Removed', tokens: { shot: 'b.png' } }] };
  put('review.json', spec);
  for (const name of ['Sam', 'Bo']) put(name + '.json', feedback(1, name));
  assert.throws(() => run('next', 'review.json', 'Sam.json'), /same.png/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'review.json'))), spec);
  put('review.json', { ...spec, tokens: { shot: 'image =captures/体力.png' } });
  assert.throws(() => run('next', 'review.json', 'Sam.json'), /captures\/体力.png/);
  put('review.json', spec);
  writeFileSync(join(dir, 'same.png'), 'first');
  writeFileSync(join(dir, 'b.png'), 'removed');
  for (const bad of [{ status: 'draft' }, { status: 'sent-then-edited' }, { round: 2 }]) {
    const doc = { ...feedback(1, 'Pat'), ...bad, overall: 'Not for publication' };
    put('Pat.json', doc);
    assert.throws(() => startRound({ spec, files: {} }, [doc]), /unsent|round 2/);
    assert.throws(() => run('next', 'review.json', 'Pat.json'), /unsent|round 2/);
    if (bad.status) assert.throws(() => run('merge', 'Sam.json', 'Pat.json', '--out', 'merged.json'), /unsent/);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'review.json'))), spec);
  }
  put('Draft.json', { ...feedback(1, 'Secret'), status: 'draft', overall: 'Not for publication' });
  const others = [{ ...feedback(1, 'Secret'), status: 'draft' }, { ...feedback(1, 'Wrong'), review: 'other' }, feedback(1, 'Jo')];
  assert.deepEqual(revision({ ...spec, others }, {}, []).spec.others, [others[2]]);
  assert.deepEqual(withOthers({ ...spec, others }, join(dir, 'review.json')).others, [others[2]]);
  run('next', 'review.json', '.');
  put('review.json', { ...spec, round: 2, options: [spec.options[0], { id: 'c', label: 'New' }] });
  put('reply.r1.json', { round: 1, decision: 'Picked the first' });
  writeFileSync(join(dir, 'same.png'), 'second');
  rmSync(join(dir, 'b.png'));
  run('review.json', 'out');
  for (const html of [readFileSync(join(dir, 'out', 'index.html'), 'utf8'), inSession(join(dir, 'review.json'))]) {
    assert.ok(!html.includes('Not for publication'));
    const [r] = readPage(html).revisions;
    assert.equal(r.files['same.png'], asset('first'));
    assert.equal(r.files['b.png'], asset('removed'));
    assert.equal(r.feedback.length, 2);
    assert.equal(r.reply.decision, 'Picked the first');
    const dom = await open(html, t);
    dom.document.querySelector('[data-panel="history"]').click();
    dom.document.querySelector('[data-rcmpwith="r1"]').click();
    assert.equal(dom.document.querySelector('.rk-frame .rk-p-img').src, asset('first'));
  }
  rmSync(join(dir, 'feedback.r1.json'));
  rmSync(join(dir, 'review.r1.json'));
  run('review.json', 'recovered');
  assert.equal(readPage(readFileSync(join(dir, 'recovered/index.html'), 'utf8')).revisions[0].feedback.length, 2);
});
