// What a build machine or a test says about files (engines/window/review_kit_core/results.py): it stands in the review of the author and of the
// reviewer, holds the approval where the folder waits for it, and gate.py says what is still missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { skip, py, root, EFFECT, Editor, openEffect } from './py/window/editor.mjs';

const CORE = join(root, 'engines/window/review_kit_core'), TRAIL = 'Content/FX/NS_Trail.uasset';
const run = (program, args, input = '') => { const r = spawnSync(py, [join(CORE, program), ...args], { input, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }); assert.doesNotMatch(r.stderr, /Traceback/, r.stderr); return [r.status, r.stdout.trim().split(/\r?\n/)[0]]; };
const gate = (e) => run('gate.py', [e.project, TRAIL]);
const build = (e, state, more = []) => run('results.py', [e.project, '--name=Automation tests', `--state=${state}`, ...more, '-'], `//depot/main/Game/${TRAIL}#4\nReviewKit/settings.json\nContent/Gone.uasset\n`);
const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e) => e.d.querySelector('.ue-sheet form').dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const badge = (e) => { const b = e.d.querySelector('.ue-checks'); return b && !b.hidden ? b.textContent : ''; };
async function editor(name, who) {
  const e = new Editor(name); mkdirSync(join(e.project, 'ReviewKit'), { recursive: true });
  writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ team: '../results-shared', folders: { '/Game/FX': { approval: 'must', results: ['Automation tests'] } } }));
  writeFileSync(join(e.project, 'Shooter.uproject'), '{}'); await e.py(`from review_kit_core import team, session, pages\nfrom review_kit_core.together import LIVE\nteam.EVERY = team.RESULTS_EVERY = 0.2; LIVE.called("${who}"); S["user"] = "${who.toLowerCase()}.lee"`); return e;
}

test('a build that failed: the author and the reviewer see it, nobody can approve, and the gate waits until it passed', { skip, timeout: 90000 }, async () => {
  const a = await editor('results-a', 'Ada'), b = await editor('results-b', 'Kim');
  await openEffect(a); a.click('[data-ue="hand"]'); const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form');
  assert.match(form.querySelector('.ue-found').textContent, /NS_Trail: Automation tests has no result for this version/);
  type(a, form.elements.to, 'Kim'); const loads = a.loads; submit(a); await a.until(() => a.loads > loads && /Waiting for Kim/.test(a.d.querySelector('.ue-team')?.textContent), 'that it is handed over');
  // the build machine, while the author has it open: only files that are there count, and only assets
  assert.deepEqual(build(a, 'failed', ['--words=3 of 412 failed', '--link=https://build.example.com/812?a=1']), [0, 'Automation tests: failed, for 1 file.']);
  await a.until(() => badge(a) === '1 problem', 'that it failed, without opening it again', 15000);
  assert.equal(readdirSync(join(a.project, '../results-shared')).filter((n) => n === '_results').length + readdirSync(join(a.project, '../results-shared', readdirSync(join(a.project, '../results-shared'))[0])).filter((n) => n === '_results').length, 1);
  assert.deepEqual(build(a, 'broken'), [2, 'What a build machine or a test says about files, so that a review shows it and an approval can wait for it.']);
  // the reviewer
  await b.py(EFFECT + 'S["selected_assets"] = []\nreview_window.open_window()');
  (await b.until(() => [...b.d.querySelectorAll('#todo button')].find((x) => /NS_Trail/.test(x.textContent)), 'what waits for Kim', 15000)).click();
  await b.until(() => badge(b) === '1 problem', 'the failed build in the review', 15000);
  b.click('[data-ue="checks"]'); const line = b.d.querySelector('.ue-checked li'); assert.match(line.textContent, /^NS_Trail: Automation tests failed \(3 of 412 failed\) Show the run$/);
  line.querySelector('button').click(); await b.until(async () => (await b.py('out = S["opened"]')).includes('https://build.example.com/812?a=1'), 'the page of the run'); b.click('.ue-cancel');
  b.click('[data-ue="answer"]'); let first = b.d.querySelector('.ue-say input'); assert.equal(first.disabled, true); assert.match(first.closest('label').textContent, /NS_Trail: Automation tests failed/); b.click('.ue-cancel');
  await assert.rejects(b.py('W.session.answer({"approval": "approved", "options": {}})'), /Automation tests failed \(3 of 412 failed\), and this folder waits for it/);
  // it runs again and passes, and Kim approves
  build(a, 'running'); assert.equal(await b.py('out = W.session.team_words()["checks"]["warn"]').then((w) => w[0]), 'NS_Trail: Automation tests is still running');
  await b.py('W.session.answer({"approval": "approved", "options": {}})'); assert.deepEqual(gate(a), [1, `NO   ${TRAIL}: approved by Kim, but Automation tests is still running`]);
  build(a, 'passed', ['--words=412 of 412']); assert.deepEqual(gate(a), [0, `ok   ${TRAIL}: approved by Kim`]);
  assert.deepEqual(await b.py('out = W.session.team_words()["checks"]["good"]'), ['NS_Trail: Automation tests passed (412 of 412)']);
  // another file than the one that was built: an answer with changes stays, its result doesn't
  await b.py('W.session.answer({"approval": "approved-with-changes", "options": {}})'); appendFileSync(join(a.project, TRAIL), 'more');
  assert.deepEqual(gate(a), [1, `NO   ${TRAIL}: approved with changes by Kim, but Automation tests has no result for this version`]);
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]); await a.end(); await b.end();
});
