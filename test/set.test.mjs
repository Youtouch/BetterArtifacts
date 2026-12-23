// Many pictures in one review: the command that makes one, the page that goes through it, what comes back, the merge.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { png } from './browser/pages.mjs';
import { imageSize, listPictures, pairFolders, withChanged } from '../tools/set.mjs';
import { mergeFeedback } from '../tools/review.mjs';
import { check } from '../tools/check.mjs';
import { diffFiles, readPng } from '../tools/diff.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url);
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch { JSDOM = null; }
const opened = [];
after(() => { for (const w of opened) w.close(); });
const flat = (w, h, c = [90, 120, 200]) => png(w, h, () => c);
function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ba-set-'));
  for (const [p, b] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), b); }
  return dir;
}
const tool = (...a) => spawnSync(process.execPath, [join(root, 'tools/set.mjs'), ...a], { encoding: 'utf8' });

const fbOf = (dir, verdicts, more = {}) => {
  const f = join(dir, 'sent.json');
  writeFileSync(f, JSON.stringify({ format: 'betterartifacts.feedback/1.3', review: 'page', round: 1, status: 'sent', options: {}, set: { ask: 'changes', total: 9, items: Object.entries(verdicts).map(([file, v]) => ({ id: file.replace(/\W+/g, '-'), file, ...(v.verdict || v.note ? v : { verdict: v }) })) }, ...more }));
  return f;
};
const at = (cwd, ...a) => spawnSync(process.execPath, [join(root, 'tools/set.mjs'), ...a], { encoding: 'utf8', cwd });

test('accept: accepted pictures replace the old files; rejected, undecided and since changed ones are left alone', () => {
  const dir = folder({ 'old/a.png': flat(8, 8), 'old/b.png': flat(8, 8), 'old/c.png': flat(8, 8), 'old/gone.png': flat(8, 8), 'new/a.png': flat(8, 8, [1, 1, 1]), 'new/b.png': flat(8, 8, [2, 2, 2]), 'new/c.png': flat(8, 8, [3, 3, 3]), 'new/ui/fresh.png': flat(8, 8, [4, 4, 4]) });
  assert.equal(at(dir, 'compare', 'old', 'new', '--out', 'page').status, 0);
  const rv = JSON.parse(readFileSync(join(dir, 'page/review.json'), 'utf8'));
  assert.equal(rv.set.items[0].replaces, '../old/a.png');
  const fb = fbOf(dir, { 'a.png': 'accept', 'b.png': { verdict: 'reject', note: 'too dark' }, 'c.png': 'accept', 'gone.png': 'accept', 'ui/fresh.png': 'accept' });
  writeFileSync(join(dir, 'old/c.png'), flat(8, 8, [9, 9, 9])); // someone saved a newer one meanwhile
  const dry = at(dir, 'accept', 'page/review.json', fb, '--dry');
  assert.match(dry.stdout, /would write: old\/a\.png/);
  assert.ok(readFileSync(join(dir, 'old/a.png')).equals(flat(8, 8)), '--dry writes nothing');
  const r = at(dir, 'accept', 'page/review.json', fb);
  assert.equal(r.status, 1, 'one could not be done');
  assert.match(r.stdout, /wrote: old\/a\.png[^]*not done: c\.png: the file changed after the review was made[^]*removed: old\/gone\.png[^]*wrote: old\/ui\/fresh\.png[^]*left as it is: b\.png: rejected, "too dark"[^]*3 changes accepted, 1 left, 1 not done/);
  assert.ok(readFileSync(join(dir, 'old/a.png')).equals(flat(8, 8, [1, 1, 1])));
  assert.ok(readFileSync(join(dir, 'old/c.png')).equals(flat(8, 8, [9, 9, 9])), 'the newer one is kept');
  assert.equal(existsSync(join(dir, 'old/gone.png')), false);
  assert.match(at(dir, 'accept', 'page/review.json', fb).stdout, /already done: old\/a\.png/, 'twice does no harm');
  assert.match(at(join(dir, 'page'), 'accept', 'review.json', fb).stdout, /outside this folder/);
  assert.match(at(dir, 'accept', 'page/review.json', fbOf(dir, { 'a.png': 'accept' }, { status: 'draft' })).stderr, /has not pressed Send/);
});

test('compare --next: accepted and still the same is not asked again; a rejected one comes back with its note', () => {
  const dir = folder({ 'old/a.png': flat(8, 8), 'old/b.png': flat(8, 8), 'new/a.png': flat(8, 8, [1, 1, 1]), 'new/b.png': flat(8, 8, [2, 2, 2]) });
  at(dir, 'compare', 'old', 'new', '--out', 'page', '--title', 'Theme');
  const fb = fbOf(dir, { 'a.png': 'accept', 'b.png': { verdict: 'reject', note: 'too dark' } });
  writeFileSync(join(dir, 'new/b.png'), flat(8, 8, [5, 5, 5]));
  const r = at(dir, 'compare', 'old', 'new', '--out', 'page', '--next', fb);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /to do: b\.png \(rejected\): "too dark"/);
  const rv = JSON.parse(readFileSync(join(dir, 'page/review.json'), 'utf8'));
  assert.deepEqual([rv.round, rv.title, rv.set.items.map((x) => x.file)], [2, 'Theme', ['b.png']]);
  assert.deepEqual(rv.changes, ['1 change you accepted is not here again.', '1 picture you rejected is back to look at.']);
  assert.ok(readFileSync(join(dir, 'page/after/b.png')).equals(flat(8, 8, [2, 2, 2])), 'round 1 keeps its pictures');
  assert.ok(existsSync(join(dir, 'page/review.r1.json')) && existsSync(join(dir, 'page/feedback.r1.json')));
  assert.match(at(dir, 'accept', 'page/review.json', fbOf(dir, { 'b.png': 'accept' }, { round: 2 })).stdout, /wrote: old\/b\.png/);
});

test('compare a Playwright run: the last retry, its reference found by what is in it, then accepted into place', () => {
  const ref = flat(20, 10), dir = folder({ 'tests/home.spec.ts-snapshots/hero-chromium-linux.png': ref, 'tests/home.spec.ts-snapshots/hero-firefox-linux.png': ref, 'tests/other.png': ref,
    'test-results/home-hero-chromium/hero-expected.png': ref, 'test-results/home-hero-chromium/hero-actual.png': flat(20, 10, [1, 1, 1]), 'test-results/home-hero-chromium/hero-diff.png': ref, 'test-results/home-hero-chromium/test-failed-1.png': ref,
    'test-results/home-hero-chromium-retry1/hero-expected.png': ref, 'test-results/home-hero-chromium-retry1/hero-actual.png': flat(20, 10, [2, 2, 2]), 'test-results/cart-chromium/cart-actual.png': flat(6, 6) });
  assert.equal(at(dir, 'compare', 'test-results', '--out', 'page').status, 0);
  const { items } = JSON.parse(readFileSync(join(dir, 'page/review.json'), 'utf8')).set;
  assert.deepEqual(items.map((x) => [x.file, x.replaces, !!x.before]), [['cart-chromium/cart.png', undefined, false], ['home-hero-chromium/hero.png', '../tests/home.spec.ts-snapshots/hero-chromium-linux.png', true]]);
  const r = at(dir, 'accept', 'page/review.json', fbOf(dir, { 'cart-chromium/cart.png': 'accept', 'home-hero-chromium/hero.png': 'accept' }));
  assert.match(r.stdout, /not done: cart-chromium\/cart\.png: nothing says which file it replaces/);
  assert.ok(readFileSync(join(dir, 'tests/home.spec.ts-snapshots/hero-chromium-linux.png')).equals(flat(20, 10, [2, 2, 2])), 'the last retry');
  assert.ok(readFileSync(join(dir, 'tests/home.spec.ts-snapshots/hero-firefox-linux.png')).equals(ref), "the other browser's twin is left");
  assert.match(at(dir, 'compare', 'tests', '--out', 'none').stdout, /No screenshots that differ/);
});

test('accept --to copies the pictures kept, under their own names; next leaves out the ones refused', () => {
  const dir = folder({ 'shoot/1.png': flat(4, 4), 'shoot/2.png': flat(4, 4, [2, 2, 2]), 'shoot/x/3.png': flat(4, 4, [3, 3, 3]) });
  at(dir, 'choose', 'shoot', '--out', 'page');
  const fb = fbOf(dir, {}, { set: { ask: 'choose', total: 3, items: [{ id: '1', file: '1.png', verdict: 'no' }, { id: 'x-3', file: 'x/3.png', verdict: 'keep' }] } });
  assert.match(at(dir, 'accept', 'page/review.json', fb, '--to', 'kept').stdout, /copied the 1 picture they kept to kept: x\/3\.png/);
  assert.ok(existsSync(join(dir, 'kept/x/3.png')) && !existsSync(join(dir, 'kept/1.png')));
  const r = spawnSync(process.execPath, [join(root, 'tools/review.mjs'), 'next', 'page/review.json', fb], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rv = JSON.parse(readFileSync(join(dir, 'page/review.json'), 'utf8'));
  assert.deepEqual([rv.round, rv.options, rv.set.items.map((x) => x.file)], [2, undefined, ['2.png', 'x/3.png']]);
  assert.equal(spawnSync(process.execPath, [join(root, 'tools/review.mjs'), 'page/review.json', 'page'], { cwd: dir }).status, 0, 'and it builds');
});

async function open(file) {
  const errs = [];
  const dom = new JSDOM(readFileSync(file, 'utf8'), {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
    beforeParse(w) {
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Element.prototype.setPointerCapture = () => {};
      w.addEventListener('error', (e) => errs.push(e.message));
    },
  });
  const w = dom.window;
  opened.push(w);
  await new Promise((r) => setTimeout(r, 50));
  return { w, d: w.document, S: w.ReviewKit?.state, errs, key: (k) => w.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true })) };
}

test('the size of a picture is read from its first bytes', () => {
  assert.deepEqual(imageSize(flat(321, 45)), [321, 45]);
  assert.deepEqual(imageSize(readFileSync(join(root, 'examples/unity-hud/preview.webp'))).length, 2);
  assert.deepEqual(imageSize(Buffer.from('<svg xmlns="x" viewBox="0 0 24 48">')), [24, 48]);
  assert.deepEqual(imageSize(Buffer.from('<svg width="100px" height="50">')), [100, 50]);
  const jpg = (turn) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...(turn ? [Buffer.from([0xff, 0xe1, 0, 34]), Buffer.from('Exif\0\0II*\0'), Buffer.from([8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0])] : []), Buffer.from([0xff, 0xc0, 0, 17, 8, 0x0f, 0xa0, 0x17, 0x70, 3, 0, 0, 0, 0, 0, 0, 0])]);
  assert.deepEqual(imageSize(jpg(0)), [6000, 4000]);
  assert.deepEqual(imageSize(jpg(6)), [4000, 6000], 'a camera held upright');
  assert.equal(imageSize(Buffer.from('not a picture at all')), null);
});

test('a folder is listed in the order a person counts, with its subfolders; files a browser can\'t show are named', () => {
  const dir = folder({ 'b/x 10.png': flat(4, 4), 'b/x 2.png': flat(4, 4), 'a.jpg': 'x', 'raw.CR3': 'x', '.hidden.png': 'x', 'notes.txt': 'x' });
  const l = listPictures(dir);
  assert.deepEqual(l.files, ['a.jpg', 'b/x 2.png', 'b/x 10.png']);
  assert.deepEqual(l.skipped, ['raw.CR3']);
});

test('two folders: changed, new and gone; the ones that are the same are only counted', () => {
  const before = folder({ 'login.png': flat(8, 8), 'home.png': flat(8, 8), 'old.png': flat(8, 8) }), after = folder({ 'login.png': flat(8, 8, [1, 2, 3]), 'home.png': flat(8, 8), 'new.png': flat(8, 8) });
  const l = pairFolders(before, after);
  assert.equal(l.same, 1);
  assert.deepEqual(l.items.map((x) => [x.file, !!x.before, !!x.after]), [['login.png', true, true], ['new.png', false, true], ['old.png', true, false]]);
  const none = tool('compare', before, before, '--out', join(before, 'out'));
  assert.equal(none.status, 0);
  assert.match(none.stdout, /Nothing changed: all 3 pictures are the same/);
  assert.equal(existsSync(join(before, 'out')), false, 'no page to look at');
});

// a page with a colored header, cards with lines of "text", and optionally a banner put in under the header
const page = (h, { head = [25, 113, 194], title = 90, banner = 0, word = 0 } = {}) => png(400, h, (x, y) => {
  if (y < 40) return y > 14 && y < 26 && x > 20 && x < 20 + title ? [255, 255, 255] : head;
  if (y < 40 + banner) return y > 46 && y < 34 + banner && x > 10 && x < 390 ? [255, 243, 191] : [255, 255, 255];
  const v = y - banner, card = Math.floor((v - 40) / 50), cy = (v - 40) % 50;
  if (cy > 8 && cy < 20 && x > 20 && x < 60 + card * 17 + (card === 3 ? word : 0) && (x * 7 + cy * card) % 5) return [40, 48, 60];
  return [255, 255, 255];
});
test('what changed: places in the picture\'s own pixels, what only moved is not one, soft edges are not either', () => {
  const dir = folder({ 'a.png': page(500), 'teal.png': page(500, { head: [11, 114, 133] }), 'b.png': page(560, { banner: 60 }), 'c.png': page(500, { word: 30 }), 'longer.png': page(700, { title: 200 }), 'longer2.png': page(700, { title: 200, head: [11, 114, 133] }), 'not.png': Buffer.from('x') }), d = (a, b) => diffFiles(join(dir, a), join(dir, b));
  const head = d('a.png', 'teal.png');
  assert.deepEqual(head.places, [{ before: [0, 0, 400, 40], after: [0, 0, 400, 40] }]);
  assert.ok(head.share > 0.07 && head.share < 0.08);
  assert.equal(head.same, d('longer.png', 'longer2.png').same, 'one color became another in the same place: the same change, whatever the title says');
  const banner = d('a.png', 'b.png');
  assert.deepEqual(banner.moved.by, 60);
  assert.equal(banner.places.length, 1, 'the cards only moved');
  assert.ok(!banner.places[0].before && banner.places[0].after[1] >= 40 && banner.places[0].after[1] + banner.places[0].after[3] <= 112, JSON.stringify(banner.places));
  const gone = d('b.png', 'a.png');
  assert.ok(gone.places[0].before && !gone.places[0].after && gone.moved.by === -60);
  const word = d('a.png', 'c.png').places;
  assert.equal(word.length, 1);
  assert.ok(word[0].after[0] >= 100 && word[0].after[2] <= 31 && word[0].after[3] <= 12, JSON.stringify(word));
  assert.notEqual(d('a.png', 'c.png').same, head.same);
  assert.deepEqual(d('a.png', 'a.png').places, []);
  assert.equal(d('a.png', 'not.png'), null);
  // the edge of a letter drawn a little lighter: tiny, not a place
  const edge = (v) => png(64, 64, (x) => (x < 30 ? [0, 0, 0] : x === 30 ? [v, v, v] : [255, 255, 255]));
  writeFileSync(join(dir, 'e1.png'), edge(100)); writeFileSync(join(dir, 'e2.png'), edge(150));
  assert.deepEqual([d('e1.png', 'e2.png').places, d('e1.png', 'e2.png').tiny], [[], true]);
  assert.deepEqual([...readPng(edge(100)).data.slice(30 * 4, 31 * 4)], [100, 100, 100, 255]);
});

test('pictures too large to be in the page come with what changed on them', () => {
  const dir = folder({ 'old/a.png': page(300), 'new/a.png': page(300, { head: [11, 114, 133] }), 'old/b.jpg': 'x', 'new/b.jpg': 'y' }), spec = { set: { ask: 'changes', items: [{ file: 'a.png', before: 'old/a.png', after: 'new/a.png' }, { file: 'b.jpg', before: 'old/b.jpg', after: 'new/b.jpg' }] } };
  assert.equal(withChanged(spec, dir, []), spec, 'all in the page: it looks for itself');
  const it = withChanged(spec, dir, ['new/a.png']).set.items;
  assert.equal(it[0].changed.places.length, 1);
  assert.equal(it[1].changed, undefined, 'only .png is read here');
});

test('changes: outlines, on to the next one, and the same change on others in one press', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const names = ['cart', 'home', 'login', 'wish'], dir = folder(Object.fromEntries(names.flatMap((n) => [[`old/${n}.png`, page(400)], [`new/${n}.png`, page(400, { head: [11, 114, 133] })]])));
  const box = (y) => ({ before: [0, y, 400, 40], after: [0, y, 400, 40] }), changed = { places: [box(0)], share: 0.1, same: 'x' };
  writeFileSync(join(dir, 'review.json'), JSON.stringify({ review: 'theme', title: 'Theme', question: 'Right?', set: { ask: 'changes', items: names.map((n) => ({ file: `${n}.png`, before: `old/${n}.png`, after: `new/${n}.png`, changed: n === 'wish' ? { places: [box(0), { after: [10, 200, 30, 30] }], share: 0.2, moved: { from: 200, by: 30 }, same: 'y' } : changed })) } }));
  execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(dir, 'review.json'), join(dir, 'out')], { stdio: 'pipe' });
  const { w, d, S, errs, key } = await open(join(dir, 'out/index.html')), soon = () => new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(errs, []);
  assert.equal(d.querySelector('[data-act="diffs"]').hidden, false);
  d.querySelector('.rk-cell[data-cell="cart"] .rk-cpic').click();
  await soon();
  assert.match(d.querySelector('.rk-setdiff').textContent, /1 place changed/);
  assert.match(d.querySelector('.rk-pbody').textContent, /The same change is on 2 more/);
  key('n');
  assert.equal(S.screen, 'home');
  assert.match(d.querySelector('.rk-toast').textContent, /The change on cart is also on 2 more/);
  d.querySelector('.rk-toast button').click();
  assert.deepEqual({ ...S.setv }, { cart: 'reject', home: 'reject', login: 'reject' });
  assert.equal(S.screen, 'wish', 'on to the one still open');
  assert.match(d.querySelector('.rk-setdiff').textContent, /2 places changed/);
  d.querySelector('[data-setdiff]').click();
  assert.deepEqual([S.dnow.id, S.dnow.i], ['wish', 0]);
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  assert.deepEqual({ ...S.setv }, { cart: 'reject' }, 'one undo for all of them');
  d.querySelector('[data-setv="reject"]').click();
  const dg = w.ReviewKit.digest();
  assert.match(dg, /what changed on wish\.png: 2 places, 20% of the picture, in px: 0,0 400x40; new 10,200 30x30; what is below 200 px moved down by 30 px/);
  assert.match(dg, /what changed on cart\.png: 1 place, 10% of the picture, in px: 0,0 400x40/);
  assert.equal(w.ReviewKit.feedback().set.items.find((x) => x.id === 'wish').changed.places.length, 2);
  key('b');
  assert.equal(S.showDiff, false);
});

test('check.mjs reads a set: no panels, one option is enough, mistakes are named', () => {
  const page = (set, more = {}) => `<title>x</title><meta name="claude:search" content="x"><script src="review-kit.js"></script><script type="application/json" id="rk-config">${JSON.stringify({ review: 'x', title: 't', question: 'q', set, ...more })}</script>`;
  assert.deepEqual(check(page(['a.png', 'b.png'])).errors, []);
  assert.match(check(page([])).errors.join(), /give "items"/);
  assert.match(check(page({ items: ['a.png'], ask: 'chose' })).errors.join(), /set\.ask should be choose, changes, pages/);
  assert.match(check(page({ items: ['a.png'], limit: 0 })).errors.join(), /set\.limit/);
  assert.match(check(page({ items: [{ id: 'p', images: { today: 'a.png', bb: 'b.png' } }] }, { options: [{ id: 'today' }, { id: 'b' }] })).errors.join(), /pictures for "bb", which is not an option/);
  assert.match(check(page(['a.png'], { panels: [{ text: 'x' }] })).errors.join(), /not both/);
});

test('choose: a sheet of pictures, a verdict on each, up to a limit, and the file names come back', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const dir = folder({ 'DSC 1.png': flat(600, 400), 'DSC 2.png': flat(400, 600), 'DSC 3.png': flat(600, 400), 'late/DSC 4.png': flat(6000, 40) }), out = join(dir, 'page');
  assert.equal(tool('choose', dir, '--out', out, '--limit', '1').status, 0);
  const { w, d, S, errs, key } = await open(join(out, 'index.html'));
  assert.deepEqual(errs, []);
  assert.equal(S.view, 'grid');
  assert.equal(d.querySelectorAll('.rk-cell').length, 4, 'every picture on the sheet');
  assert.match(d.querySelector('.rk-sheet h3').textContent, /late/, 'a subfolder is a group');
  assert.ok(d.querySelector('.rk-cell img').src.startsWith('data:image/png'), 'a name with a space is in the page');
  assert.ok(d.querySelector('.rk-tabs').hidden && d.querySelector('.rk-views').hidden && d.querySelector('[data-panel="tweak"]').hidden, 'nothing to compare, nothing to tweak: those controls are away');
  key('y');
  assert.equal(S.setv[S.screens[0]], 'keep');
  assert.equal(S.screen, S.screens[1], 'on to the next one');
  assert.match(d.querySelector('.rk-screens').textContent, /1 of 1 kept/);
  d.querySelector(`.rk-cell[data-cell="${S.screens[1]}"] .rk-cpic`).click();
  assert.equal(S.view, 'single', 'a press opens it');
  assert.match(d.querySelector('.rk-setname').textContent, /DSC 2.*2 of 4/);
  key('y');
  assert.match(d.querySelector('.rk-toast').textContent, /2 kept, and 1 are asked for/);
  assert.equal(S.screen, S.screens[2]);
  key('n');
  assert.equal(S.screen, S.screens[3]);
  const note = d.querySelector('textarea[data-note^="item:"]');
  note.value = 'Crop the left side'; note.dispatchEvent(new w.Event('input', { bubbles: true }));
  key('ArrowLeft');
  assert.equal(S.screen, S.screens[2]);
  key('Escape');
  assert.equal(S.view, 'grid', 'Escape goes back to the sheet');
  d.querySelector('[data-setf="keep"]').click();
  assert.equal(d.querySelectorAll('.rk-cell').length, 2, 'only the kept ones');
  key('z'); // not a verdict
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  assert.equal(S.setv[S.screens[2]], undefined, 'undo takes the last verdict back');
  const fb = w.ReviewKit.feedback(), dg = w.ReviewKit.digest();
  assert.deepEqual(JSON.parse(JSON.stringify(fb.set.items.map((x) => [x.file, x.verdict || '', x.note || '']))), [['DSC 1.png', 'keep', ''], ['DSC 2.png', 'keep', ''], ['late/DSC 4.png', '', 'Crop the left side']]);
  assert.match(dg, /SET 4 pictures: 2 kept, 0 maybe, 0 no, 2 not decided; up to 1 asked for \(they kept more: ask which to drop\)/);
  assert.match(dg, /KEPT DSC 1\.png, DSC 2\.png/);
  assert.match(dg, /note on late\/DSC 4\.png: "Crop the left side"/);
  assert.match(w.ReviewKit.summary(), /Keep \(2\)/);
});

test('choose: two to four beside each other before deciding between them', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const dir = folder(Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`${n}.png`, flat(60, 40, [n, n, n])]))), out = join(dir, 'page');
  assert.equal(tool('choose', dir, '--out', out).status, 0);
  const { w, d, S, errs, key } = await open(join(out, 'index.html')), press = (n) => d.querySelector(`.rk-sheet .rk-cell[data-cell="${n}"] .rk-cpic`).click(), cells = () => [...d.querySelectorAll('.rk-beside .rk-cell')].map((c) => c.dataset.cell);
  assert.deepEqual(errs, []);
  d.querySelector('[data-act="beside"]').click();
  assert.match(d.querySelector('.rk-screens').textContent, /the pictures to compare/);
  assert.equal(d.querySelector('[data-act="beside-go"]'), null, 'nothing to compare yet');
  for (const n of [5, 2, 3, 2]) press(n); // the last press takes 2 out again
  assert.equal(S.view, 'grid', 'pressing a picture chooses it, and does not open it');
  assert.match(d.querySelector('[data-act="beside-go"]').textContent, /Compare 2/);
  press(1); press(6); press(4);
  assert.match(d.querySelector('.rk-toast').textContent, /Four at most/);
  d.querySelector('[data-act="beside-go"]').click();
  assert.deepEqual(cells(), ['5', '3', '1', '6'], 'in the order they were chosen');
  key('y');
  assert.deepEqual([S.setv['5'], S.screen], ['keep', '5'], 'a verdict stays here');
  key('Enter');
  assert.equal(S.bz.k, 3, 'Enter looks closer'); key('Enter');
  assert.equal(S.bz.k, 1);
  key('ArrowRight'); key('n');
  assert.equal(S.setv['3'], 'no');
  d.querySelector('[data-cmpout="3"]').click();
  assert.deepEqual(cells(), ['5', '1', '6']);
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  assert.equal(S.setv['3'], undefined, 'undo works here too');
  key('Escape');
  assert.equal(d.querySelectorAll('.rk-sheet .rk-cell').length, 6, 'back to all of them');
  S.setv['1'] = S.setv['2'] = 'maybe';
  d.querySelector('[data-act="set-all"]')?.click(); key('g'); key('g');
  d.querySelector('[data-setf="maybe"]').click();
  key('s');
  assert.deepEqual(cells(), ['1', '2'], 'the filter shows two: those');
  d.querySelector('[data-cmpout="2"]').click();
  assert.equal(S.beside, null, 'one alone is no comparison');
});

test('changes: before and after, accept and reject, a mark in the picture\'s own pixels, sizes per picture', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const dir = folder({ 'old/login.png': flat(400, 300), 'new/login.png': flat(400, 300, [1, 2, 3]), 'old/home.png': flat(1000, 4000), 'new/home.png': flat(1000, 4400, [1, 2, 3]), 'new/list.png': flat(500, 500) }), out = join(dir, 'page');
  assert.equal(tool('compare', join(dir, 'old'), join(dir, 'new'), '--out', out).status, 0);
  const { w, d, S, errs, key } = await open(join(out, 'index.html'));
  assert.deepEqual(errs, []);
  assert.deepEqual([...S.screens], ['home', 'list', 'login']);
  key('Enter');
  assert.equal(S.view, 'side', 'before beside after');
  assert.equal(d.querySelectorAll('.rk-frame .rk-setpic').length, 2);
  assert.match(d.querySelector('.rk-setname').textContent, /1000×4000 → 1000×4400 px/);
  assert.equal(d.querySelector('.rk-stage').style.height, '4400px', 'the stage takes the picture\'s size');
  S.marks.push({ id: 'm1', opt: 'a', kind: 'pin', x: 500, y: 2200, color: '#ff3b30', label: 'gap', screen: 'home', t: null });
  key('ArrowRight');
  assert.match(d.querySelector('.rk-setnone').textContent, /list is not in Before/);
  key('ArrowRight');
  assert.equal(d.querySelector('.rk-stage').style.width, '800px', 'a small picture is drawn on a stage big enough for notes');
  key('y');
  assert.equal(S.setv.login, 'accept');
  assert.equal(S.screen, 'home', 'round to the first one not decided');
  key('n');
  assert.equal(S.screen, 'list');
  d.querySelector('[data-act="set-rest"]').click();
  assert.equal(S.setv.list, 'accept', 'Accept the others');
  const dg = w.ReviewKit.digest();
  assert.match(dg, /SET 3 changed pictures: 2 accepted, 1 rejected, 0 not decided/);
  assert.match(dg, /REJECTED home\.png/);
  assert.match(dg, /pin center, at 500,2200 px "gap" \[on home\.png\]/, 'worked out on its own picture, whichever one is shown');
  assert.match(w.ReviewKit.summary(), /<h2>home <small>After<\/small><\/h2>/);
  // a colleague's file: their verdicts on the sheet, and in a merge
  const mine = JSON.parse(JSON.stringify(w.ReviewKit.feedback())), theirs = { ...mine, reviewer: 'Sam', set: { ...mine.set, items: mine.set.items.map((x) => (x.id === 'home' ? { ...x, verdict: 'accept', note: 'fine by me' } : x)) } };
  w.ReviewKit.open(theirs);
  d.querySelector('[data-act="set-all"]').click();
  assert.equal(d.querySelectorAll('.rk-csaid').length, 3);
  const m = mergeFeedback([{ ...mine, reviewer: 'Ana' }, theirs]);
  assert.deepEqual(m.set.items.find((x) => x.id === 'home').by, { reject: ['Ana'], accept: ['Sam'] });
  assert.match(m.digest, /EVERYONE SAYS ACCEPT 2 of 3: list\.png, login\.png/);
  assert.match(m.digest, /NOT AGREED home\.png: reject \(Ana\), accept \(Sam\)/);
});

test('document: a folder or a .pdf becomes the pages of a document, with the tool that is on the computer', { skip: process.platform === 'win32' && 'the stand-in is a script' }, () => {
  const dir = folder({ 'Brochure v1.pdf': '2', 'Brochure v2.pdf': '3', 'bad.pdf': 'x', 'deck/2.png': flat(40, 30), 'deck/10.png': flat(40, 30), 'deck/1.png': flat(40, 30), 'one.png': flat(30, 40), 'none/x.txt': 'x' }), bin = join(dir, 'bin'), nothing = join(dir, 'nothing');
  mkdirSync(bin); mkdirSync(nothing);
  // stands in for Poppler's: as many pages as the "document" says
  writeFileSync(join(bin, 'pdftoppm'), `#!${process.execPath}\nconst fs = require('fs'), a = process.argv.slice(2);\nif (a[0] === '-v') process.exit(0);\nconst n = +fs.readFileSync(a[3], 'utf8');\nif (!n) { console.error('Syntax Error: not a PDF'); process.exit(1); }\nfor (let i = 1; i <= n; i++) fs.copyFileSync(${JSON.stringify(join(dir, 'one.png'))}, a[4] + '-' + String(i).padStart(2, '0') + '.png');\nfs.writeFileSync(${JSON.stringify(join(dir, 'args'))}, a.slice(0, 3).join(' '));\n`, { mode: 0o755 });
  const run = (path, ...a) => spawnSync(process.execPath, [join(root, 'tools/set.mjs'), 'document', ...a], { encoding: 'utf8', cwd: dir, env: { ...process.env, PATH: path } });
  const r = run(bin, 'Brochure v1.pdf', 'Brochure v2.pdf', '--out', 'two', '--dpi', '200');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(dir, 'args'), 'utf8'), '-r 200 -png');
  const rv = JSON.parse(readFileSync(join(dir, 'two/review.json'), 'utf8'));
  assert.deepEqual([rv.title, rv.question, rv.set.ask], ['Brochure v2', 'Is Brochure v2 ready?', 'pages']);
  assert.deepEqual(rv.options, [{ id: 'today', label: 'Brochure v1', summary: '2 pages' }, { id: 'a', label: 'Brochure v2', summary: '3 pages' }]);
  assert.deepEqual(rv.set.items[2], { id: 'p3', file: 'page 3', label: 'Page 3', images: { a: 'v2/page-3.png' } }, 'a page only the second version has');
  assert.deepEqual(readdirSync(join(dir, 'two/v2')).sort(), ['page-1.png', 'page-2.png', 'page-3.png']);
  const none = run(nothing, 'Brochure v1.pdf', '--out', 'no');
  assert.equal(none.status, 1);
  assert.match(none.stderr, /no tool here turns a \.pdf into pictures\. Install one[^]*Poppler[^]*MuPDF/);
  assert.equal(existsSync(join(dir, 'no')), false);
  assert.match(run(bin, 'bad.pdf', '--out', 'no').stderr, /bad\.pdf could not be turned into pictures\. pdftoppm: Syntax Error/);
  assert.match(run(nothing, 'one.png', '--out', 'no').stderr, /name a \.pdf, or a folder/);
  assert.match(run(nothing, 'none', '--out', 'no').stderr, /no pictures of pages there/);
  assert.equal(run(nothing, 'deck', '--out', 'one').status, 0, 'a folder needs no tool');
  const one = JSON.parse(readFileSync(join(dir, 'one/review.json'), 'utf8'));
  assert.deepEqual([one.options, one.set.label, one.set.items.length, one.set.items[2].image], [undefined, 'deck', 3, 'v1/page-3.png']);
  assert.match(at(dir, 'accept', 'one/review.json', fbOf(dir, {}, { review: 'one', set: { ask: 'pages', total: 3, items: [] } })).stderr, /no files to put in place/);
});

test('a document of one version: pages to read and mark, facing pages, nothing to compare', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const dir = folder(Object.fromEntries([1, 2, 3, 4].map((n) => [`deck/${n}.png`, flat(300, 400, [n, n, n])])));
  assert.equal(tool('document', join(dir, 'deck'), '--out', join(dir, 'out')).status, 0);
  const { w, d, S, errs } = await open(join(dir, 'out/index.html'));
  assert.deepEqual(errs, []);
  assert.equal(S.view, 'grid');
  assert.ok(d.querySelector('.rk-views').hidden && d.querySelector('[data-act="diffs"]').hidden, 'nothing to compare');
  assert.equal(d.querySelectorAll('[data-pick], .rk-cbar').length, 0);
  d.querySelector('[data-act="spreads"]').click();
  assert.deepEqual([...d.querySelectorAll('.rk-facing')].map((x) => [...x.querySelectorAll('.rk-cell')].map((c) => c.dataset.cell)), [['p1'], ['p2', 'p3'], ['p4']], 'the cover alone, then two by two');
  d.querySelector('.rk-cell[data-cell="p3"] .rk-cpic').click();
  assert.match(d.querySelector('.rk-setname').textContent.replace(/\s+/g, ' '), /Page 3 of 4/);
  S.marks.push({ id: 'm1', opt: 'set', kind: 'pin', x: 400, y: 100, color: '#ff3b30', label: 'typo', screen: 'p3', t: null });
  const note = d.querySelector('textarea[data-note="item:p3"]');
  note.value = 'Too much text'; note.dispatchEvent(new w.Event('input', { bubbles: true }));
  const dg = w.ReviewKit.digest();
  assert.match(dg, /"typo" \[on page 3\]/);
  assert.match(dg, /note on page 3: "Too much text"/);
});

test('pages of a document in two versions: no verdicts, the usual pick', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const dir = folder({ 'v1/1.png': flat(300, 400), 'v1/2.png': flat(300, 400), 'v2/1.png': flat(300, 400), 'v2/2.png': flat(300, 400, [9, 9, 9]) });
  writeFileSync(join(dir, 'review.json'), JSON.stringify({ review: 'brochure', title: 'Brochure', question: 'Which one?', options: [{ id: 'today', label: 'First' }, { id: 'a', label: 'Second' }],
    set: { items: [1, 2].map((n) => ({ id: `p${n}`, label: `Page ${n}`, images: { today: `v1/${n}.png`, a: `v2/${n}.png` }, changed: { places: n === 1 ? [] : [{ before: [0, 0, 300, 90], after: [0, 0, 300, 90] }], share: 0.2 } })) } }));
  execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(dir, 'review.json'), join(dir, 'out')], { stdio: 'pipe' });
  const { w, d, S, errs } = await open(join(dir, 'out/index.html'));
  assert.deepEqual(errs, []);
  assert.equal(d.querySelectorAll('.rk-cbar button').length, 0);
  assert.equal(d.querySelectorAll('[data-pick]').length, 2);
  assert.match(d.querySelector('.rk-cell[data-cell="p1"] .rk-cname').textContent, /no change/);
  d.querySelector('[data-setf="diff"]').click();
  assert.deepEqual([...d.querySelectorAll('.rk-cell')].map((c) => c.dataset.cell), ['p2'], 'only the changed page');
  d.querySelector('.rk-cell[data-cell="p2"] .rk-cpic').click();
  assert.equal(S.view, 'side', 'one version beside the other');
  d.querySelector('[data-pick="a"]').click();
  assert.match(w.ReviewKit.digest(), /PICK a "Second"/);
  assert.equal(S.screens.length, 2);
});
