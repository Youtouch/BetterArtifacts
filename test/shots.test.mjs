// What visual test runners leave behind, as one review, and the accepted pictures back in their places; the GitHub Action's two
// steps; a review as a pull request comment. test/fixtures/visual/README.md says where the runners' files come from.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, rmSync, readdirSync, symlinkSync, utimesSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { readRunner, relocate, slash, RUNNERS } from '../tools/runners.mjs';
import { readPng, writePng, pngDiff, cropPng } from '../tools/png.mjs';
import { reportText, md } from '../tools/shots-ci.mjs';
import { prText } from '../tools/pr.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), real = join(root, 'test/fixtures/visual');
const sets = existsSync(join(root, 'tools/set.mjs')), noSets = !sets && 'tools/set.mjs (many pictures in one review) is not here yet';
const { findShots, settle, buildReview, openReview, applyShots, readGit, verdicts } = await import('../tools/shots.mjs');
const made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const folder = (files = {}) => { const d = mkdtempSync(join(tmpdir(), 'ba-shots-')); made.push(d); for (const [p, b] of Object.entries(files)) put(d, p, b); return d; };
const put = (d, p, b) => { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), b); };
const flat = (w, h, [r, g, b] = [90, 120, 200], box = null) => { const data = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) { const x = i % w, y = (i / w) | 0, c = box && x >= box[0] && x < box[0] + box[2] && y >= box[1] && y < box[1] + box[3] ? [250, 0, 0] : [r, g, b]; data.set([...c, 255], i * 4); } return writePng({ w, h, data }); };
const git = (d, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const here = (d, r) => r.pairs.map((p) => [p.name, p.who, p.isNew ? 'new' : p.after ? 'changed' : 'gone', p.ref && slash(relative(d, p.ref))]);
const run = (cwd, tool, args, env = {}) => spawnSync(process.execPath, [join(root, 'tools', tool), ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
const fb = (spec, say, more = {}) => ({ format: 'betterartifacts.feedback/1.3', review: spec.review, round: 1, status: 'sent', title: spec.title, question: spec.question, ...more, options: more.options || {}, set: { ask: 'changes', total: spec.set.items.length, items: spec.set.items.map((x) => ({ id: x.file.replace(/\.\w+$/, '').replace(/[^\w.-]+/g, '-'), file: x.file, ...say(x) })).filter((x) => x.verdict || x.note) } });

test('png: reads what it writes, and says how much differs and where', () => {
  const a = readPng(flat(20, 10)), b = readPng(flat(20, 10, undefined, [3, 2, 5, 4]));
  assert.deepEqual([a.w, a.h], [20, 10]);
  assert.equal(pngDiff(a, a), null);
  assert.deepEqual(pngDiff(a, b), { share: 0.1, box: [3, 2, 5, 4] });
  assert.deepEqual(pngDiff(a, readPng(flat(20, 12))), { share: 40 / 240, box: [0, 10, 20, 2] }, 'a longer picture differs where the other ends');
  assert.equal(readPng(writePng(cropPng(b, 3, 2, 5, 4))).data.readUInt32LE(0), b.data.readUInt32LE((2 * 20 + 3) * 4));
  assert.equal(readPng(Buffer.from('not a picture')), null);
  assert.equal(readPng(flat(20, 10).subarray(0, 60)), null, 'cut short');
});

const HOME = [ // what changed in the fixture, whichever of Playwright's files it is read from
  ['Home page no name quotes b 1', 'desktop', 'changed', 'tests/home.spec.js-snapshots/Home-page-no-name-quotes-b-1-desktop-linux.png'],
  ['Home page no name quotes b 1', 'phone', 'changed', 'tests/home.spec.js-snapshots/Home-page-no-name-quotes-b-1-phone-linux.png'],
  ['hero', 'desktop', 'changed', 'tests/home.spec.js-snapshots/hero-desktop-linux.png'],
  ['hero', 'phone', 'changed', 'tests/home.spec.js-snapshots/hero-phone-linux.png'],
  ['menu/open', 'desktop', 'changed', 'tests/home.spec.js-snapshots/menu/open-desktop-linux.png'],
  ['menu/open', 'phone', 'changed', 'tests/home.spec.js-snapshots/menu/open-phone-linux.png'],
  ['new banner', 'desktop', 'new', 'tests/home.spec.js-snapshots/new-banner-desktop-linux.png'],
  ['new banner', 'phone', 'new', 'tests/home.spec.js-snapshots/new-banner-phone-linux.png'],
];
for (const [what, keep] of [['its JSON report', ['results.json', 'test-results']], ['its HTML report', ['playwright-report']], ['the test-results folder', ['test-results']], ['a blob report', ['blob-report']]]) test(`Playwright, from ${what}: every changed screen with the file it belongs to`, () => {
  const d = folder();
  for (const k of ['tests', ...keep]) cpSync(join(real, 'playwright', k), join(d, k), { recursive: true });
  const r = readRunner(d, { root: d, cwd: d }), got = here(d, r).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
  assert.equal(r.name, 'Playwright');
  const names = got.filter((x) => x[0] !== 'late'); // only a report says that one matched on a second try
  // the picture with no name is the same on both: nothing but the JSON report and the project's name tells them apart
  assert.deepEqual(names, HOME);
  if (what !== 'the test-results folder') { assert.equal(got.length, names.length); assert.match(r.say.join(), /2 screenshots matched on a later try/); }
  for (const p of r.pairs) { assert.ok(p.after?.length, p.name); assert.equal(!p.before, p.isNew, p.name); }
  assert.match(r.pairs.find((p) => p.name === 'hero').note, /Home page › looks right/);
});
test('Playwright: a report older than the results beside it is not used', () => {
  const d = folder();
  cpSync(join(real, 'playwright'), d, { recursive: true });
  for (const n of ['results.json', 'playwright-report/index.html']) utimesSync(join(d, n), 1000, 1000);
  rmSync(join(d, 'test-results/home-Home-page-looks-right-phone'), { recursive: true });
  assert.equal(readRunner(d, { root: d }).pairs.filter((p) => p.name === 'hero').length, 1);
});
test('Playwright: two references with the same bytes and nothing to tell them apart are not guessed at', () => {
  const pic = flat(9, 9), d = folder({ 'a/one.png': pic, 'b/one.png': pic, 'test-results/x-desktop/error-context.md': '- Name: x.spec.ts >> x\n- Location: x.spec.ts:1:1', 'test-results/x-desktop/shot-expected.png': pic, 'test-results/x-desktop/shot-actual.png': flat(9, 9, [1, 1, 1]) });
  assert.equal(readRunner(d, { root: d }).pairs[0].ref, '');
});
test('a path from a CI run is found here by its end', () => {
  const d = folder({ 'web/tests/a.png': 'x' });
  assert.equal(relocate('/home/runner/work/app/app/web/tests/a.png', d), join(d, 'web/tests/a.png'));
  assert.equal(relocate('D:\\a\\app\\app\\web\\tests\\new.png', d), join(d, 'web/tests/new.png'), 'a new one, on Windows');
  assert.equal(relocate('/nowhere/else.png', d), '');
});

test('Playwright: a name it cut in the middle is read whole from the reference', () => {
  const pic = flat(9, 9), long = 'Réglages-du-compte-très-très-long-nom-de-l’écran-avec-plusieurs-étapes';
  const d = folder({ [`t/x.spec.ts-snapshots/${long}-phone-linux.png`]: pic, 'test-results/x-phone/error-context.md': '- Name: x.spec.ts >> x\n- Location: t/x.spec.ts:1:1', 'test-results/x-phone/Réglages-du-compte-très-tr-37bb2-n-avec-plusieurs-étapes-expected.png': pic, 'test-results/x-phone/Réglages-du-compte-très-tr-37bb2-n-avec-plusieurs-étapes-actual.png': flat(9, 9, [1, 1, 1]) });
  const [p] = readRunner(d, { root: d }).pairs;
  assert.deepEqual([p.name, p.who], [long.replace(/-/g, ' '), 'phone']);
});

test('BackstopJS, jest-image-snapshot and reg-cli, from what they really wrote', () => {
  const d = folder();
  cpSync(real, d, { recursive: true });
  const of = (k, runner) => { const r = readRunner(join(d, k), { root: join(d, k), cwd: join(d, k), runner }); return [r.name, ...here(join(d, k), r)]; };
  assert.deepEqual(of('backstop'), ['BackstopJS', ['Home page', 'phone', 'changed', 'backstop_data/bitmaps_reference/shop_Home_page_0_document_0_phone.png'], ['Cart / empty', 'desktop', 'new', 'backstop_data/bitmaps_reference/shop_Cart___empty_0_document_1_desktop.png']]);
  assert.deepEqual(of('reg'), ['reg-cli', ['b', '', 'changed', 'expected/b.png'], ['new', '', 'new', 'expected/sub/new.png'], ['c', '', 'gone', 'expected/c.png']]);
  const jest = readRunner(join(d, 'jest'), { root: d });
  assert.equal(jest.name, 'jest-image-snapshot');
  assert.deepEqual(here(d, jest), [['card default', '', 'changed', 'jest/src/__image_snapshots__/card-test-js-card-default-1-snap.png'], ['components card large', '', 'changed', 'jest/src/__image_snapshots__/components-card--large.png']]);
  assert.equal(jest.pairs[0].group, 'card.test.js');
  // the new picture is cut out of the three in one, to the pixel, also when its size changed
  assert.equal(pngDiff(readPng(jest.pairs[0].after), readPng(flat(24, 16, [250, 0, 0]))), null);
  assert.equal(pngDiff(readPng(jest.pairs[1].after), readPng(flat(24, 20, [90, 90, 90]))), null);
});

test('Storybook, the three Cypress plugins, Loki and reg-suit keep them in their own folders', () => {
  const three = readFileSync(join(real, 'jest/src/__image_snapshots__/__diff_output__/components-card--large-diff.png')), was = readFileSync(join(real, 'jest/src/__image_snapshots__/components-card--large.png')), now = flat(9, 9, [1, 2, 3]), old = flat(9, 9);
  const look = (files, more = {}) => { const d = folder(files), r = readRunner(d, { root: d, cwd: d, ...more }); return [r.name, ...here(d, r)]; };
  assert.deepEqual(look({ '.storybook/test-runner.ts': '', '__snapshots__/button--primary.png': was, '__snapshots__/__diff_output__/button--primary-diff.png': three }), ['Storybook test runner', ['button primary', '', 'changed', '__snapshots__/button--primary.png']]);
  assert.deepEqual(look({ 'cypress/snapshots/login.cy.ts/login page.snap.png': was, 'cypress/snapshots/login.cy.ts/__diff_output__/login page.diff.png': three }), ['Cypress Image Snapshot', ['login page', '', 'changed', 'cypress/snapshots/login.cy.ts/login page.snap.png']]);
  assert.deepEqual(look({ 'cypress-image-diff-screenshots/baseline/home.png': old, 'cypress-image-diff-screenshots/comparison/home.png': now, 'cypress-image-diff-screenshots/diff/home.png': now }), ['cypress-image-diff', ['home', '', 'changed', 'cypress-image-diff-screenshots/baseline/home.png']]);
  assert.deepEqual(look({ 'cypress/snapshots/base/cypress/e2e/a.cy.ts/home.png': old, 'cypress/snapshots/base/cypress/e2e/a.cy.ts/ok.png': old, 'cypress/snapshots/actual/a.cy.ts/home.png': now, 'cypress/snapshots/actual/a.cy.ts/ok.png': now, 'cypress/snapshots/diff/cypress/e2e/a.cy.ts/home.png': now }), ['cypress-visual-regression', ['home', '', 'changed', 'cypress/snapshots/base/cypress/e2e/a.cy.ts/home.png']], 'one that passed stays out');
  assert.deepEqual(look({ '.loki/reference/x.png': old, '.loki/current/x.png': now, '.loki/current/y.png': now, '.loki/difference/x.png': now }), ['Loki', ['x', '', 'changed', '.loki/reference/x.png'], ['y', '', 'new', '.loki/reference/y.png']]);
  assert.deepEqual(look({ '.reg/expected/x.png': old, '.reg/actual/x.png': now, '.reg/out.json': JSON.stringify({ failedItems: ['x.png'], newItems: [], deletedItems: [], passedItems: [], actualDir: './actual', expectedDir: './expected' }) }), ['reg-cli', ['x', '', 'changed', '']], 'reg-suit has no file to put it in');
  // only the difference was kept: there is no new picture to show, and it says what to turn on
  const d = folder({ '__image_snapshots__/a.png': old, '__image_snapshots__/__diff_output__/a-diff.png': now }), r = readRunner(d, { root: d });
  assert.equal(r.pairs.length, 0);
  assert.match(r.say.join(), /storeReceivedOnFailure: true/);
});

test('Unity: a failed test, a new one and one that used the shared reference go to ReferenceImages, as Accept Result puts them', () => {
  const p = 'Linear/WindowsEditor/Direct3D12/None', old = flat(9, 9), now = flat(9, 9, [1, 2, 3]);
  for (const actual of ['ActualImages', 'ActualImages~']) {
    const d = folder({ [`Assets/ReferenceImages/${p}/Water.png`]: old, [`Assets/ReferenceImages/${p}/Sky.png`]: old, 'Assets/ReferenceImagesBase/Fog.png': old,
      [`Assets/${actual}/${p}/Water.png`]: now, [`Assets/${actual}/${p}/Water.expected.png`]: old, [`Assets/${actual}/${p}/Water.diff.png`]: now,
      [`Assets/${actual}/${p}/Fog.png`]: now, [`Assets/${actual}/${p}/Fog.expected.png`]: old, [`Assets/${actual}/${p}/Fog.diff.png`]: now,
      [`Assets/${actual}/${p}/Sky.png`]: old, [`Assets/${actual}/${p}/Fire.png`]: now, 'Library/ActualImages/x.png': now });
    const r = readRunner(d, { root: d });
    assert.equal(r.name, 'Unity Graphics Test Framework');
    assert.deepEqual(here(d, r), [['Fire', '', 'new', `Assets/ReferenceImages/${p}/Fire.png`], ['Fog', '', 'changed', `Assets/ReferenceImages/${p}/Fog.png`], ['Water', '', 'changed', `Assets/ReferenceImages/${p}/Water.png`]]);
    assert.equal(r.pairs[0].group, 'Linear, WindowsEditor, Direct3D12, None');
  }
});

test('Unreal: from the report\'s documented fields, either way they are spelled, or the pictures alone', () => {
  const old = flat(9, 9), now = flat(9, 9, [1, 2, 3]), at = 'Saved/Automation/Comparisons/Maps/Campfire/Windows_D3D12_SM6', truth = 'Test/Screenshots/Maps/Campfire/Windows_D3D12_SM6/abc.png';
  const said = { ApprovedFilePath: truth, IncomingFilePath: 'Saved/Automation/Incoming/Campfire.png', IdealApprovedFolderPath: 'Test/Screenshots/Maps/Campfire/Windows_D3D12_SM6', ReportApprovedFilePath: 'Approved.png', ReportIncomingFilePath: 'Incoming.png', ReportComparisonFilePath: 'Delta.png', SourcePlatform: 'Windows', SourceRHI: 'D3D12_SM6', ScreenshotPath: 'Maps/Campfire', GlobalDifference: 0.4, MaxLocalDifference: 0.9, Tolerance: { MaximumLocalError: 0.1, MaximumGlobalError: 0.02 } };
  const small = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k[0].toLowerCase() + k.slice(1), v && typeof v === 'object' ? small(v) : v]));
  const pics = { [`${at}/Approved.png`]: old, [`${at}/Incoming.png`]: now, [`${at}/Delta.png`]: now, [truth]: old };
  for (const o of [said, small(said)]) {
    const d = folder({ ...pics, [`${at}/Report.json`]: `\ufeff${JSON.stringify(o)}` }), r = readRunner(d, { root: d });
    assert.deepEqual(here(d, r), [['Campfire', 'Windows D3D12_SM6', 'changed', truth]]);
  }
  const fresh = folder({ [`${at}/Incoming.png`]: now, [`${at}/Report.json`]: JSON.stringify({ ...said, ApprovedFilePath: '', ReportApprovedFilePath: '' }) });
  assert.deepEqual(here(fresh, readRunner(fresh, { root: fresh })), [['Campfire', 'Windows D3D12_SM6', 'new', 'Test/Screenshots/Maps/Campfire/Windows_D3D12_SM6/Campfire.png']]);
  const fine = folder({ ...pics, [`${at}/Report.json`]: JSON.stringify({ ...said, GlobalDifference: 0.001, MaxLocalDifference: 0.01 }) });
  assert.deepEqual(readRunner(fine, { root: fine }).pairs, [], 'inside its own tolerance');
  const bare = folder(pics);
  assert.deepEqual(here(bare, readRunner(bare, { root: bare })), [['Campfire', 'Windows_D3D12_SM6', 'changed', truth]]);
});

test('git: changed, new and gone pictures of a branch, in odd names too, against where it left the other one', async () => {
  const oddName = process.platform === 'win32' ? 'ünï “x”' : 'ünï "x"', oddFile = 'ui/' + oddName + '.png';
  const d = folder({ 'ui/a.png': flat(9, 9), 'ui/gone.png': flat(5, 5), [oddFile]: flat(7, 7), 'readme.txt': 'x' });
  git(d, 'init', '-q', '-b', 'main'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'one'); git(d, 'checkout', '-qb', 'new');
  put(d, 'ui/a.png', flat(9, 9, [1, 1, 1])); put(d, oddFile, flat(7, 7, [2, 2, 2])); rmSync(join(d, 'ui/gone.png')); put(d, 'readme.txt', 'y');
  git(d, 'add', '-A'); git(d, 'commit', '-qm', 'two');
  git(d, 'checkout', '-q', 'main'); put(d, 'ui/later.png', flat(3, 3)); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'after'); git(d, 'checkout', '-q', 'new');
  put(d, 'ui/unsaved.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
  const r = readGit(d, 'main'), list = here(d, r);
  assert.deepEqual(list, [['a', '', 'changed', 'ui/a.png'], ['gone', '', 'gone', 'ui/gone.png'], [oddName, '', 'changed', oddFile], ['unsaved', '', 'new', 'ui/unsaved.svg']]);
  assert.ok(r.pairs[0].before.equals(flat(9, 9)));
  assert.equal(readGit(d, 'main', { committed: true }).pairs.length, 3, 'only what is committed');
  assert.equal(readGit(d, 'main', { inside: 'readme.txt' }).pairs.length, 0);
  assert.throws(() => readGit(d, 'nope'), /no branch or commit "nope"/);
  assert.throws(() => readGit(d, '--output=/tmp/x'), /no branch or commit/);
  await assert.rejects(findShots({ at: [], cwd: folder(), base: '' }), /needs a git repository/);
  // Git LFS keeps a pointer in git: one that can't be fetched is said, not shown as a broken picture
  put(d, 'ui/a.png', `version https://git-lfs.github.com/spec/v1\noid sha256:${'0'.repeat(64)}\nsize 12\n`);
  const l = readGit(d, 'main');
  assert.ok(!l.pairs.some((p) => p.name === 'a'));
  assert.match(l.say.join(), /Git LFS/);
});

test('one review of what changed, and the accepted ones back where the runner keeps them', { skip: noSets }, async () => {
  const d = folder();
  cpSync(join(real, 'playwright'), d, { recursive: true });
  git(d, 'init', '-q');
  const at = join(d, 'tests/home.spec.js-snapshots'), bytes = (n) => readFileSync(join(at, n)), old = bytes('hero-phone-linux.png');
  const out = run(d, 'shots.mjs', []);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Found: Playwright/);
  assert.match(out.stdout, /hero-desktop-linux\.png: \d.*% differs, in 20×7 px at 4,4/);
  assert.match(out.stdout, /8 pictures to look at: open review\/shots\/index\.html \(one file/);
  const { spec } = openReview(join(d, 'review/shots'));
  assert.deepEqual(spec.set.items.map((x) => x.replaces).sort(), HOME.map((x) => x[3]).sort());
  assert.match(spec.set.items.find((x) => x.label === 'menu/open, desktop').note, /^Size 80×40 to 80×50/);
  assert.match(run(root, 'format.mjs', ['validate', join(d, 'review/shots/review.json')]).stdout, /ok|valid/i);
  const f = join(d, 'x.feedback.json');
  writeFileSync(f, JSON.stringify(fb(spec, (x) => ({ verdict: /phone/.test(x.file) ? 'reject' : 'accept', ...(x.label === 'hero, phone' ? { note: 'the bar moved' } : {}) }))));
  const dry = run(d, 'shots.mjs', ['apply', f, '--dry']);
  assert.match(dry.stdout, /would be written/);
  assert.ok(bytes('hero-phone-linux.png').equals(old));
  // from the page alone, as someone who only got that one file has it
  const page = join(folder(), 'saved.html');
  cpSync(join(d, 'review/shots/index.html'), page);
  const done = run(d, 'shots.mjs', ['apply', f, '--review', page]);
  assert.equal(done.status, 0, done.stdout + done.stderr);
  assert.match(done.stdout, /4 pictures taken over, 4 rejected, 0 not decided/);
  assert.match(done.stdout, /hero-phone-linux\.png: rejected, "the bar moved"/);
  assert.ok(bytes('hero-desktop-linux.png').equals(readFileSync(join(d, 'test-results/home-Home-page-looks-right-desktop/hero-actual.png'))));
  assert.ok(bytes('hero-phone-linux.png').equals(old), 'a rejected one stays');
  assert.ok(existsSync(join(at, 'new-banner-phone-linux.png')));
  run(d, 'shots.mjs', ['apply', f, '--restore']);
  assert.ok(!existsSync(join(at, 'new-banner-phone-linux.png')), 'Playwright had already written the new one: restore takes a rejected one out');
  const again = run(d, 'shots.mjs', ['test-results']); // the same results once more: what was taken over still differs from what was expected then
  assert.equal(again.status, 0, again.stderr);
});

test('other pictures are another review, so last run\'s answers are not on them', { skip: noSets }, () => {
  const d = folder({ 'old/a.png': flat(9, 9), 'new/a.png': flat(9, 9, [1, 1, 1]) }), made = () => { assert.equal(run(d, 'shots.mjs', ['old', 'new']).status, 0); return openReview(join(d, 'review/shots')).spec; };
  const one = made(), f = join(d, 'sent', 'x.feedback.json');
  assert.match(one.review, /^shots-[0-9a-f]{6}$/);
  assert.equal(made().review, one.review, 'the same pictures: the same review');
  put(d, 'sent/x.feedback.json', JSON.stringify(fb(one, () => ({ verdict: 'accept' }))));
  assert.match(run(d, 'shots.mjs', ['apply', f, '--dry']).stdout, /1 picture to take over/, 'found in review/ without being told');
  put(d, 'new/a.png', flat(9, 9, [2, 2, 2]));
  assert.notEqual(made().review, one.review);
  const r = run(d, 'shots.mjs', ['apply', f]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /made for an earlier run/);
  assert.match(run(folder(), 'shots.mjs', ['apply', f]).stderr, /Add --review <its folder, or its page>/);
});

test('two plain folders, nothing changed, nothing found: said in words', { skip: noSets }, () => {
  const d = folder({ 'old/a.png': flat(9, 9), 'new/a.png': flat(9, 9), 'new/b.png': flat(9, 9), 'same/a.png': flat(9, 9), 'empty/x.txt': '' });
  assert.match(run(d, 'shots.mjs', ['old', 'new', '--out', 'r']).stdout, /b\.png: New/);
  const none = run(d, 'shots.mjs', ['old', 'same', '--out', 'r2']);
  assert.equal(none.status, 0);
  assert.match(none.stdout, /Nothing changed: 1 picture compared, all the same/);
  assert.equal(existsSync(join(d, 'r2')), false);
  const lost = run(d, 'shots.mjs', ['empty']);
  assert.equal(lost.status, 1);
  assert.match(lost.stderr, /error: no visual test results in empty\. Run the tests first/);
  assert.match(run(d, 'shots.mjs', ['old', '--runner', 'chrome']).stderr, /no runner "chrome": there is playwright/);
  assert.match(run(d, 'shots.mjs', ['nope']).stderr, /no file or folder nope/);
  assert.equal(run(d, 'shots.mjs', ['--wrong']).status, 2);
});

test('apply writes pictures only, only inside the project, and only what everyone agrees on', () => {
  const now = flat(9, 9, [1, 2, 3]), d = folder({ 'ui/a.png': flat(9, 9), 'ui/gone.png': flat(9, 9), 'src/app.js': 'x' }), away = folder({ 'secret.png': 'x' });
  symlinkSync(away, join(d, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  const item = (file, replaces, more = {}) => ({ file, replaces, before: 'b', after: 'after/x.png', ...more });
  const review = { spec: { review: 'r', set: { items: [item('ok', 'ui/a.png'), item('up', '../evil.png'), item('abs', join(away, 'secret.png')), item('link', 'link/secret.png'), item('code', 'src/app.js'), item('hook', '.git/x.png'), item('gone', 'ui/gone.png', { after: undefined }), item('nowhere', undefined), item('split', 'ui/split.png'), item('open', 'ui/open.png')] } }, picture: (p) => (p === 'after/x.png' ? now : p === 'b' ? flat(9, 9) : null) };
  const all = (v) => ({ review: 'r', options: {}, reviewer: v === 'accept' ? 'Ana' : 'Sam', set: { items: review.spec.set.items.filter((x) => x.file !== 'open').map((x) => ({ id: x.file, file: x.file, verdict: x.file === 'split' ? v : 'accept' })) } });
  const r = applyShots([all('accept'), all('reject')], review, { root: d });
  assert.deepEqual(r.done, [['ui/a.png', 'written'], ['ui/gone.png', 'deleted']]);
  assert.deepEqual(r.skipped.map((x) => x[0]), ['up', 'abs', 'link', 'code', 'hook', 'nowhere']);
  assert.deepEqual(r.open, [['split', 'accept: Ana; reject: Sam'], ['open', 'not decided']]);
  assert.equal(readFileSync(join(away, 'secret.png'), 'utf8'), 'x');
  assert.ok(readFileSync(join(d, 'ui/a.png')).equals(now));
  assert.throws(() => applyShots([{ review: 'other', options: {} }], review, { root: d }), /about "other", and this review is "r"/);
  // a merged file says who said what
  assert.equal(verdicts([{ set: { items: [{ id: 'x', file: 'x.png', by: { accept: ['Ana'], reject: ['Sam'] } }, { id: 'y', file: 'y.png', by: { accept: ['Ana', 'Sam'] } }] } }]).get('x.png').verdict, '');
});

test('the action: finds the results, makes the page, and tells what changed without a picture or a command getting in', { skip: noSets }, () => {
  const d = folder(), tmp = folder(), o = join(tmp, 'out'), sum = join(tmp, 'sum');
  cpSync(join(real, 'playwright'), d, { recursive: true });
  git(d, 'init', '-q');
  const env = { RUNNER_TEMP: tmp, GITHUB_OUTPUT: o, GITHUB_STEP_SUMMARY: sum, GITHUB_REPOSITORY: 'a/shop', GITHUB_RUN_ID: '77', GITHUB_EVENT_PATH: '', IN_NAME: 'before after\nx=1; rm -rf "/"', IN_PATH: '.', IN_RUNNER: 'auto', IN_COMMENT: 'false' };
  const b = run(d, 'shots-ci.mjs', ['build'], env);
  assert.equal(b.status, 0, b.stdout + b.stderr);
  const outs = Object.fromEntries(readFileSync(o, 'utf8').trim().split('\n').map((l) => l.split(/=(.*)/s).slice(0, 2)));
  assert.equal(outs.name, 'before-after-x-1-rm--rf', 'a name GitHub takes, on one line');
  assert.equal(outs.changed, '8');
  assert.ok(existsSync(outs.page) && existsSync(join(outs.folder, 'review.json')) && existsSync(join(outs.folder, 'after/tests/home.spec.js-snapshots/hero-phone-linux.png')));
  const r = run(d, 'shots-ci.mjs', ['report'], { ...env, STATE: outs.state, REVIEW_URL: 'https://github.com/a/shop/actions/runs/77/artifacts/1', FILES_URL: 'https://github.com/a/shop/actions/runs/77/artifacts/2' });
  assert.equal(r.status, 0, r.stderr);
  const text = readFileSync(sum, 'utf8');
  assert.match(text, /### 8 screens changed/);
  assert.match(text, /\[Open the review\]\(https:\/\/github\.com\/a\/shop\/actions\/runs\/77\/artifacts\/1\)/);
  assert.match(text, /\| new banner, phone<br><sub>home\.spec\.js<\/sub> \| none \| 30×12 \| \*\*New\*\* \|/);
  assert.match(text, /gh run download 77 -n before-after-x-1-rm--rf -D review-files/);
  assert.doesNotMatch(text, /data:image|<img/);
  // no results is no failure: the tests passed
  const empty = folder({ 'x.txt': '' });
  rmSync(o);
  const e = run(empty, 'shots-ci.mjs', ['build'], { ...env, IN_NAME: 'x' });
  assert.equal(e.status, 0, e.stdout);
  assert.match(readFileSync(o, 'utf8'), /changed=0\nfolder=\npage=\n/);
  assert.equal(run(empty, 'shots-ci.mjs', ['build'], { ...env, IN_BEFORE: 'a' }).status, 1);
});

test('the action on a pull request whose tests pass: the pictures the branch changes, from GitHub\'s one-commit-deep merge', { skip: noSets }, () => {
  const origin = folder({ 'ui/a.png': flat(9, 9), 'ui/old.png': flat(9, 9) });
  git(origin, 'init', '-q', '-b', 'main'); git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true'); git(origin, 'add', '-A'); git(origin, 'commit', '-qm', 'one');
  git(origin, 'checkout', '-qb', 'feature'); put(origin, 'ui/a.png', flat(9, 9, [1, 1, 1])); git(origin, 'add', '-A'); git(origin, 'commit', '-qm', 'two'); const head = git(origin, 'rev-parse', 'HEAD');
  git(origin, 'checkout', '-q', 'main'); put(origin, 'ui/old.png', flat(9, 9, [7, 7, 7])); git(origin, 'add', '-A'); git(origin, 'commit', '-qm', 'main moved on'); const base = git(origin, 'rev-parse', 'HEAD');
  git(origin, 'checkout', '-q', '--detach'); git(origin, 'merge', '-q', '--no-ff', '-m', 'merge', 'feature'); git(origin, 'branch', 'merged');
  const d = folder(), tmp = folder(), o = join(tmp, 'out'), sum = join(tmp, 'sum'), ev = join(tmp, 'event.json');
  git(d, 'clone', '-q', '--depth', '1', '--branch', 'merged', `file://${origin}`, 'work');
  writeFileSync(ev, JSON.stringify({ pull_request: { number: 5, base: { sha: base }, head: { sha: head } } }));
  const env = { RUNNER_TEMP: tmp, GITHUB_OUTPUT: o, GITHUB_STEP_SUMMARY: sum, GITHUB_REPOSITORY: 'a/shop', GITHUB_RUN_ID: '77', GITHUB_EVENT_PATH: ev, IN_NAME: 'x', IN_PATH: '.', IN_RUNNER: 'auto' };
  const b = run(join(d, 'work'), 'shots-ci.mjs', ['build'], env);
  assert.equal(b.status, 0, b.stdout + b.stderr);
  assert.match(readFileSync(o, 'utf8'), /changed=1\n/, 'what main changed in the meantime is not this branch\'s');
  run(join(d, 'work'), 'shots-ci.mjs', ['report'], { ...env, STATE: join(tmp, 'betterartifacts/x.json'), FILES_URL: 'https://github.com/a/shop/actions/runs/77/artifacts/2' });
  const text = readFileSync(sum, 'utf8');
  assert.ok(text.includes(`<img src="https://github.com/a/shop/raw/${base}/ui/a.png"`) && text.includes(`<img src="https://github.com/a/shop/raw/${head}/ui/a.png"`), text);
  assert.match(text, /--restore/, 'here the new pictures are in the branch already');
});

test('the action: tests that pass leave nothing behind, and that is not an error', { skip: noSets }, () => {
  const d = folder({ 'ui/a.png': flat(9, 9) }), tmp = folder(), ev = join(tmp, 'e.json'), sum = join(tmp, 'sum');
  git(d, 'init', '-q', '-b', 'main'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'one');
  const go = (more, event = { before: '0'.repeat(40) }) => { writeFileSync(ev, JSON.stringify(event)); writeFileSync(sum, ''); const env = { RUNNER_TEMP: tmp, GITHUB_OUTPUT: join(tmp, 'o'), GITHUB_STEP_SUMMARY: sum, GITHUB_EVENT_PATH: ev, IN_NAME: 'x', ...more }, b = run(d, 'shots-ci.mjs', ['build'], env); if (!b.status) run(d, 'shots-ci.mjs', ['report'], { ...env, STATE: join(tmp, 'betterartifacts/x.json') }); return [b.status, b.stdout, readFileSync(sum, 'utf8')]; };
  for (const more of [{ IN_RUNNER: 'unity' }, { IN_PATH: 'test-results' }, {}]) {
    const [code, , text] = go(more);
    assert.equal(code, 0);
    assert.match(text, /### No screens compared\n\n.*name it with "base"/, 'nothing was compared, so it doesn\'t say nothing changed');
  }
  const first = git(d, 'rev-parse', 'HEAD');
  put(d, 'ui/a.png', flat(9, 9, [1, 1, 1])); git(d, 'commit', '-qam', 'two');
  assert.match(go({ IN_RUNNER: 'unity' }, { before: first })[2], /### 1 screen changed/, 'then the pictures the branch changes');
  assert.match(go({ IN_BASE: 'nope' })[1], /::error .*no branch or commit "nope"/);
  assert.equal(go({ IN_RUNNER: 'chrome' })[0], 1);
});

test('the action\'s comment: written once, updated after that, quiet when nothing changed or the token only reads', async () => {
  const seen = [], comments = [];
  let status = 200;
  const s = createServer((q, a) => { let t = ''; q.on('data', (c) => { t += c; }); q.on('end', () => { seen.push([q.method, q.url]); const j = t && JSON.parse(t); if (status !== 200 && q.method !== 'GET') { a.writeHead(status); return a.end('{}'); } if (q.method === 'POST') comments.push({ id: 9, user: { type: 'Bot' }, body: j.body }); if (q.method === 'PATCH') comments.at(-1).body = j.body; a.writeHead(200, { 'content-type': 'application/json' }); return a.end(JSON.stringify(q.method === 'GET' ? comments : {})); }); });
  await new Promise((r) => { s.listen(0, '127.0.0.1', r); });
  try {
    const tmp = folder(), state = join(tmp, 's.json'), ev = join(tmp, 'e.json'), item = { file: 'a.png', label: 'a', group: '', what: '5% differs', size: { before: [1, 1], after: [1, 1] }, was: true, is: true, replaces: 'a.png' };
    writeFileSync(ev, JSON.stringify({ pull_request: { number: 5, head: { sha: 'f'.repeat(40) } } }));
    comments.push({ id: 1, user: { type: 'User' }, body: '<!-- betterartifacts:x -->\nsomeone copied it' });
    const go = async (count) => { writeFileSync(state, JSON.stringify({ name: 'x', from: 'Playwright', count, same: 1, said: [], items: count ? [item] : [] })); const { spawn } = await import('node:child_process'); return new Promise((r) => { const p = spawn(process.execPath, [join(root, 'tools/shots-ci.mjs'), 'report'], { env: { ...process.env, STATE: state, GITHUB_STEP_SUMMARY: join(tmp, 'sum'), GITHUB_EVENT_PATH: ev, GITHUB_API_URL: `http://127.0.0.1:${s.address().port}`, GITHUB_REPOSITORY: 'a/shop', GH_TOKEN: 't', IN_COMMENT: 'true', NO_PROXY: '*' } }); let out = ''; p.stdout.on('data', (c) => { out += c; }); p.on('exit', (c) => r([c, out])); }); };
    await go(0);
    assert.equal(comments.length, 1, 'nothing changed: no first comment');
    await go(1);
    assert.equal(comments.length, 2);
    await go(0);
    assert.equal(comments.length, 2, 'the same one, brought up to date');
    assert.match(comments[1].body, /No screens changed/);
    assert.ok(seen.some(([m, u]) => m === 'PATCH' && u === '/repos/a/shop/issues/comments/9'));
    status = 403;
    comments.pop();
    const [code, out] = await go(1);
    assert.equal(code, 0, 'a fork\'s pull request does not fail for it');
    assert.match(out, /No comment written \(GitHub said 403\)/);
  } finally { s.close(); }
});

test('names from a pull request can\'t do anything in the summary', () => {
  assert.equal(md('a|b <img src=x> `c` @mia fixes #12 [x](https://e.vil)\n# h'), 'a\\|b &lt;img src=x&gt; \\`c\\` @\u200bmia fixes #\u200b12 \\[x\\](https:\u200b//e.vil) # h');
  const t = reportText({ name: 'x', from: 'git', count: 1, same: 0, said: [], items: [{ label: '</td><script>', group: 'a|b', what: '', size: {}, was: true, is: false, replaces: '' }] });
  assert.doesNotMatch(t, /<script|a\|b/);
  assert.match(t, /\*\*Gone\*\*/);
});

const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
test('a review as a pull request comment: the pick and why, each note once with its reference, the values', () => {
  const docs = readdirSync(join(root, 'examples/team-review/feedback')).map((f) => read(`examples/team-review/feedback/${f}`)), r = prText(docs, { review: openReview(join(root, 'examples/team-review')) });
  assert.match(r.text, /^## Review: Boss health bar/);
  assert.match(r.text, /Compared: Today, Wide, Chunky, Minimal\./);
  assert.match(r.text, /\*\*Picked: Chunky\*\* \(Lee, Sam\)/);
  assert.match(r.text, /- \[ \] "bigger name, more space above it" \(Chunky, boss-name\), for Mia, high priority, from Ana `b#1`/);
  assert.equal(r.text.split('phase text fights the bar').length, 3, 'once in the list and once in the text for an agent');
  assert.doesNotMatch(r.text.split('<details>')[0], /name still too small/, 'a settled note is left out');
  assert.doesNotMatch(r.text.split('<details>')[0], /[^\\]@\w/, 'nobody is mentioned');
  assert.match(r.say.join(), /Take two screenshots/);
  const own = prText(docs, { review: null, before: { ext: '.png', bytes: flat(3, 3) }, after: { ext: '.png', bytes: flat(3, 3, [0, 0, 0]) } });
  assert.deepEqual(own.files.map((f) => f.name), ['before.png', 'after.png']);
  assert.match(own.text, /!\[Before\]\(before\.png\) \| !\[After\]\(after\.png\)/);
});
test('a review as a comment: pictures an option is made of, values with where they live, and odd input', () => {
  const pic = `data:image/png;base64,${flat(3, 3).toString('base64')}`, base = { review: 'hud', round: 2, title: 'HUD', question: 'Which?', options: {} };
  const spec = { review: 'hud', tokens: { shot: 'image =captures/today.png :Shot', gap: 'px 4..20 =8 ~Assets/Hud.asset#gap' }, options: [{ id: 'today', label: 'Today' }, { id: 'a', label: 'Wide', tokens: { shot: 'captures/a.png', gap: 12 } }] };
  const r = prText([{ ...base, pick: 'a', options: { a: { label: 'Wide', note: 'Breathes\nbetter — «да» 👍', marks: [{ n: 1, kind: 'pin', meaning: 'change', label: `closer ${'x'.repeat(300)}`, on: ['bar'], images: [{ name: 'like|this.png', data: pic }] }, { n: 2, kind: 'pin', meaning: 'like', on: [] }] } }, apply: { option: 'a', set: [{ token: 'gap', value: '14', src: 'Assets/Hud.asset#gap' }] } }], { review: { spec, picture: (p) => (/^captures/.test(p) ? flat(3, 3) : null) } });
  assert.match(r.text, /\(round 2\)/);
  assert.deepEqual(r.files.map((f) => f.name), ['before.png', 'after.png', 'like-this-3.png']);
  assert.match(r.text, /"Breathes" "better — «да» 👍"/);
  assert.ok(r.text.includes('x'.repeat(300)), 'a long note is whole');
  assert.match(r.text, /\| gap \| `8` \| `14` \| `Assets\/Hud\.asset#gap` \|/);
  assert.match(prText([{ ...base }]).text, /Nothing picked yet/);
  const long = prText([{ ...base, options: { a: { marks: Array.from({ length: 900 }, (_, i) => ({ n: i + 1, kind: 'pin', meaning: 'change', label: 'y'.repeat(100) })) } } }]);
  assert.ok(long.text.length < 65536);
  assert.match(long.say.join(), /cut/);
});
test('a review of many pictures as a comment: rejected first, with before and after, and the notes on each', () => {
  const items = Array.from({ length: 14 }, (_, i) => ({ id: `s${i}`, file: `ui/s${i}.png`, label: `s${i}`, before: `before/s${i}.png`, after: `after/s${i}.png` })), spec = { review: 'r', set: { ask: 'changes', items } };
  const d = { review: 'r', round: 1, reviewer: 'Ana', options: { a: { label: 'After', marks: [{ n: 1, kind: 'pin', meaning: 'dislike', label: 'gap', on: [], region: 'top', px: [64, 8], screen: 's0' }] } }, set: { ask: 'changes', total: 14, items: items.slice(0, 13).map((x, i) => ({ id: x.id, file: x.file, verdict: i ? 'accept' : 'reject', ...(i ? {} : { note: 'the gap is back' }) })) } };
  const r = prText([d], { review: { spec, picture: () => flat(3, 3) }, pictures: 3 });
  assert.match(r.text, /14 pictures: 1 rejected, 12 accepted, 1 not decided/);
  assert.match(r.text, /- \[ \] `ui\/s0\.png`: "the gap is back"/);
  assert.equal(r.text.split('<details><summary>All of it')[0].split('the gap is back').length, 2, 'said once, not again under To do');
  assert.match(r.text, /- \[ \] "gap" \(`ui\/s0\.png` at 64, 8 px\) `a#1`/);
  assert.equal(r.files.length, 6);
  assert.match(r.say.join(), /first 3 are in/);
});
test('pr: writes the text and the pictures beside it, prints the gh command, posts nothing', () => {
  const d = folder({ 'my review/review.json': JSON.stringify({ review: 'r', title: 'R', set: { ask: 'changes', items: [{ file: 'a.png', before: 'b.png', after: 'c.png' }] } }), 'my review/b.png': flat(3, 3), 'my review/c.png': flat(3, 3), 'my review/r-r1-ana.feedback.json': JSON.stringify({ review: 'r', round: 1, options: {}, set: { ask: 'changes', items: [{ id: 'a', file: 'a.png', verdict: 'reject' }] } }) });
  const p = run(d, 'pr.mjs', ['my review']);
  assert.equal(p.status, 0, p.stderr);
  assert.match(p.stdout, /gh pr comment --body-file "my review\/pr\/review\.md" --attach "my review\/pr\/1-before\.png" --attach "my review\/pr\/1-after\.png"/);
  assert.match(readFileSync(join(d, 'my review/pr/review.md'), 'utf8'), /!\[Before\]\(1-before\.png\)/);
  assert.match(run(d, 'pr.mjs', ['nope.json']).stderr, /no file or folder nope\.json/);
  assert.match(run(folder({ 'x/readme': '' }), 'pr.mjs', ['x']).stderr, /press Send feedback on the page/);
});

test('action.yml: inputs reach the scripts through the environment only, and every runner is named', () => {
  const y = readFileSync(join(root, 'action.yml'), 'utf8');
  for (const line of y.split('\n').filter((l) => /^\s+run:/.test(l))) assert.doesNotMatch(line, /\$\{\{/);
  assert.doesNotMatch(y, /run: \|/);
  for (const id of Object.keys(RUNNERS)) assert.ok(y.includes(id), id);
  for (const f of ['docs/connect/pull-requests.md', 'docs/connect/playwright.md', 'docs/connect/visual-tests.md']) assert.ok(existsSync(join(root, f)), f);
});
