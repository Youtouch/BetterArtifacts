// Review pages that agents made, and texts, in the review window for Unreal: the real pages and the real Python, with a
// stand-in for the `unreal` module under them (test/py/window/unreal.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { skip, root, Editor, Browser } from './py/window/editor.mjs';
import { execFileSync } from 'node:child_process';

const TEXT = '\ufeff# Dash\r\n\r\nThe dash goes four metres.\r\n\r\n- It has no cooldown.\r\n- It stops at walls.\r\n';
const first = async (e, setup = '') => { await e.py(setup + '\nreview_window.open_window()'); await e.until(() => e.d.getElementById('text'), 'the first page'); await e.until(() => e.d.getElementById('me')?.value, 'what is there'); };
const ask = (e, path) => { e.d.getElementById('path').value = path; e.d.getElementById('text').dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true })); };
const strike = async (e, words) => { // select the words and press X, as a person does
  const d = e.d, walk = d.createTreeWalker(d.querySelector('.rk-doc'), 4); let t, at = -1;
  while ((t = walk.nextNode()) && (at = t.data.indexOf(words)) < 0);
  const r = d.createRange(); r.setStart(t, at); r.setEnd(t, at + words.length); r.getBoundingClientRect = () => ({ left: 0, top: 0, right: 9, bottom: 9, width: 9, height: 9 }); r.getClientRects = () => [r.getBoundingClientRect()];
  const s = e.w.getSelection(); s.removeAllRanges(); s.addRange(r); d.dispatchEvent(new e.w.Event('selectionchange'));
  await new Promise((ok) => setTimeout(ok, 120));
  d.body.dispatchEvent(new e.w.KeyboardEvent('keydown', { key: 'x', bubbles: true }));
};

test('a text: found in the project, marked, and the edits written back letter for letter', { skip, timeout: 60000 }, async () => {
  const e = new Editor('text');
  mkdirSync(join(e.project, 'Docs')); mkdirSync(join(e.project, 'Saved/Logs'), { recursive: true });
  writeFileSync(join(e.project, 'Docs/dash.md'), TEXT); writeFileSync(join(e.project, 'Saved/Logs/log.txt'), 'x'); writeFileSync(join(e.project, 'README.md'), 'Hello');
  await first(e);
  e.d.getElementById('path').onfocus();
  await e.until(() => e.d.querySelectorAll('#texts button').length === 2, 'the texts of the project');
  assert.deepEqual([...e.d.querySelectorAll('#texts button')].map((b) => b.textContent), ['README.md', 'Docs/dash.md']);
  e.d.querySelectorAll('#texts button')[1].click();
  await e.until(() => /From the project/.test(e.bar), 'the text as a review');
  assert.deepEqual(e.pageErrors, []);
  assert.match(e.d.querySelector('.rk-doc').textContent, /The dash goes four metres/);
  assert.equal(e.d.querySelector('.rk-transport').hidden, true, 'nothing to play in a text');
  assert.equal(e.d.querySelector('[data-ue="settings"]'), null);
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /There is no edit to write yet/.test(m.text)), 'that there is nothing to write');
  await strike(e, 'It has no cooldown.');
  assert.equal(e.w.ReviewKit.texts()[0].edits, 1);
  await e.py('S["answers"] += [unreal.AppReturnType.YES]');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /Your 1 edit is in dash\.md/.test(m.text)), 'the edit in the file');
  assert.equal(readFileSync(join(e.project, 'Docs/dash.md'), 'utf8'), TEXT.replace('- It has no cooldown.\r\n', ''));
  assert.match(await e.py('out = str(S["asked"][-1])'), /Write your 1 edit into Docs\/dash\.md/);
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /Your edits are in dash\.md already/.test(m.text)), 'that they are there');
  // sent, changed by the writer, and opened again: the next round, with what is new marked
  e.click('[data-ue="share"]');
  await e.until(() => e.files().includes('docs-dash-r1.html'), 'a page for others');
  e.w.ReviewKit.host.sent(e.w.ReviewKit.feedback());
  await e.until(() => e.files().includes('docs-dash-r1.feedback.json') && e.said.some((m) => /Apply writes your edits into the file/.test(m.text)), 'the feedback in the project');
  writeFileSync(join(e.project, 'Docs/dash.md'), '# Dash\n\nThe dash goes six metres.\n');
  e.click('[data-ue="home"]');
  await e.until(() => /Text/.test(e.d.getElementById('list')?.textContent), 'it is in the list');
  e.d.querySelector('#list button').click();
  await e.until(() => /From the project/.test(e.bar), 'the text again');
  const cfg = JSON.parse(e.d.getElementById('rk-config').textContent);
  assert.equal(cfg.round, 2); assert.match(cfg.text.files[0].was, /four metres/); assert.match(cfg.text.files[0].body, /six metres/);
  // what can't be opened says why
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('text'), 'the first page');
  for (const [path, why] of [['Docs/none.md', /There is no file Docs\/none\.md/], ['Config.uasset', /There is no file/]]) { ask(e, path); await e.until(() => e.said.some((m) => why.test(m.text)), String(why)); }
  await e.end();
});

test('a page an agent made: listed, reviewed in the window, its values applied, and joined from a browser', { skip, timeout: 60000 }, async () => {
  const e = new Editor('page');
  const spec = { review: 'trail-look', round: 3, title: 'Trail look', question: 'Which one?', tokens: { width: { type: 'number', min: 0, max: 10, default: 3, src: '/Game/Weapons/DA_Trail.Brightness' } },
    options: [{ id: 'today', label: 'Today' }, { id: 'a', label: 'Wide', tokens: { width: 8 } }], panels: [{ text: '{width} wide' }] };
  mkdirSync(join(e.project, 'ReviewKit/trail'), { recursive: true });
  writeFileSync(join(e.project, 'review.json'), JSON.stringify(spec));
  execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(e.project, 'review.json'), join(e.project, 'ReviewKit/trail')], { cwd: e.project, stdio: 'pipe' });
  writeFileSync(join(e.project, 'ReviewKit/other.html'), '<p>not a review</p>');
  await first(e, 'unreal.DATA = unreal.DataAsset("/Game/Weapons/DA_Trail"); unreal.DATA.props.update(brightness=3.0)');
  await e.until(() => e.d.querySelectorAll('#pages button').length, 'the page in the list');
  assert.equal(e.d.getElementById('pages').textContent.includes('Trail lookReviewKit/trail/index.html'), true); assert.equal(e.d.querySelectorAll('#pages button').length, 1);
  e.click('#pages button');
  await e.until(() => /From the project/.test(e.bar), 'the page in the window');
  assert.deepEqual(e.pageErrors, []);
  assert.ok(existsSync(join(e.project, 'ReviewKit/trail/index.in-review-window.html')), 'beside the original, where its pictures are');
  e.w.ReviewKit.show('a'); { const p = e.d.querySelector('[data-pick="a"]'); p.click(); p.dispatchEvent(new e.w.Event('change', { bubbles: true })); }
  await e.until(() => e.w.ReviewKit.versions().find((v) => v.picked)?.id === 'a', 'the pick');
  await e.py('S["answers"] += [unreal.AppReturnType.YES]');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text)), 'its value in the asset');
  assert.deepEqual(await e.py('out = [unreal.DATA.props["brightness"], S["checked_out"]]'), [8, ['/Game/Weapons/DA_Trail']]);
  // together with someone who has no Unreal
  e.click('[data-ue="live"]');
  const form = e.d.querySelector('.ue-sheet form'); form.elements.me.value = 'Alex'; form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
  await e.until(() => e.d.querySelectorAll('.ue-sheet textarea')[1]?.value, 'the link');
  assert.equal(e.d.querySelector('.ue-withcode').hidden, true);
  const b = new Browser(); let there = false; b.open(e.d.querySelectorAll('.ue-sheet textarea')[1].value.replace(/\/\/[\d.]+/, '//127.0.0.1')).then(() => { there = true; });
  await e.until(() => there, 'the door'); b.join('Kim');
  await e.until(() => b.w?.ReviewKit?.live?.().on && e.w.ReviewKit.live().on, 'both in one review');
  assert.match(b.d.body.textContent, /Which one\?/); assert.equal(b.d.querySelector('[data-ue="apply"]'), null); assert.deepEqual(b.pageErrors, []);
  b.close();
  await e.py('review_window.close_review()');
  assert.deepEqual(readdirSync(join(e.project, 'ReviewKit/trail')), ['index.html']);
  await e.end();
});

test('a page an agent made is handed over, and answered in another project', { skip, timeout: 60000 }, async () => {
  const a = new Editor('hand-page-a'), b = new Editor('hand-page-b'), shared = join(a.project, '..', 'shared-pages');
  for (const e of [a, b]) {
    mkdirSync(join(e.project, 'ReviewKit'), { recursive: true });
    writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ team: shared }));
    writeFileSync(join(e.project, 'review.json'), JSON.stringify({ review: 'hud', title: 'HUD', options: [{ id: 'today', label: 'Today' }, { id: 'a', label: 'Wide' }], tokens: { width: { type: 'number', min: 0, max: 10, default: 3 } }, panels: [{ text: '{width} wide' }] }));
    execFileSync(process.execPath, [join(root, 'tools/review.mjs'), join(e.project, 'review.json'), join(e.project, 'ReviewKit/hud')], { cwd: e.project, stdio: 'pipe' });
    await e.py('from review_kit_core import team\nteam.EVERY = 0.2');
  }
  await b.py('from review_kit_core.together import LIVE; LIVE.called("Kim")');
  await first(a); await a.until(() => a.d.querySelector('#pages button'), 'the page in the list'); a.d.querySelector('#pages button').click();
  await a.until(() => /From the project/.test(a.bar), 'the page in the window');
  a.click('[data-ue="hand"]'); await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form');
  const f = a.d.querySelector('.ue-sheet form'), loads = a.loads; f.elements.to.value = 'Kim'; f.elements.me.value = 'Alex'; f.dispatchEvent(new a.w.Event('submit', { bubbles: true, cancelable: true }));
  await a.until(() => a.loads > loads && /Waiting for Kim/.test(a.d.querySelector('.ue-team')?.textContent), 'that it waits');
  await first(b); await b.until(() => b.d.querySelector('#todo button'), 'it waits for Kim'); b.d.querySelector('#todo button').click();
  await b.until(() => /From Alex/.test(b.d.querySelector('.ue-team')?.textContent), 'the page, as a review from Alex');
  assert.equal(b.w.ReviewKit.config.from, 'Alex');
  b.click('[data-ue="answer"]'); b.d.querySelector('.ue-say input[value="approved"]').checked = true;
  b.d.querySelector('.ue-sheet form').dispatchEvent(new b.w.Event('submit', { bubbles: true, cancelable: true }));
  await b.until(() => /You approved it/.test(b.d.querySelector('.ue-team').textContent), 'that it went out');
  await a.until(() => /Approved by Kim/.test(a.d.querySelector('.ue-team').textContent), 'the approval', 20000);
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});
