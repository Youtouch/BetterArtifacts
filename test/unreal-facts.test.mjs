// What changed in an asset, in words: everything that is set in it, out of Unreal's own text, compared with what was submitted last
// (engines/unreal/review_window/facts.py, engines/window/review_kit_core/graphs.py and graph.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { skip, Editor } from './py/window/editor.mjs';

const git = (e, ...a) => spawnSync('git', ['-c', 'user.name=Kim', '-c', 'user.email=kim@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: e.project, encoding: 'utf8' });
const HIT = 'import logic\nNS = unreal.NiagaraSystem("/Game/FX/NS_Hit", {"User.Width": 3.0})\n';
const button = (e) => { const b = e.d.querySelector('[data-ue="logic"]'); return b.hidden ? '' : b.textContent; };
const list = (e) => [...e.d.querySelectorAll('.ue-changed li')].map((li) => [li.children[0].textContent, li.children[1].textContent, [...li.children[2].children].map((d) => d.textContent)]);
const sheet = (e) => e.d.querySelector('.ue-sheet')?.textContent || '';
async function open(e, name = 'NS_Hit', pick = 'NS') {
  await e.py(`S["selected_assets"] = [${pick}]\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'the first page');
  e.click('#sel');
  await e.until(() => button(e), 'the review');
}

test('an effect: what changed in it since it was submitted, module by module, asked for by a press', { skip, timeout: 60000 }, async () => {
  const e = new Editor('facts'); git(e, 'init', '-q'); await e.py('S["provider"] = "Git LFS 2"');
  await e.py(`${HIT}NS.logic = logic.sparks(); unreal.save(NS)`); git(e, 'add', 'Content'); git(e, 'commit', '-q', '-m', 'The first sparks');
  await e.py('NS.logic = logic.sparks(120.0, "M_SparkHot", 30, False)');
  await open(e);
  assert.equal(button(e), 'What changed', 'nobody waits for source control before they ask');
  e.click('[data-ue="logic"]'); assert.match(sheet(e), /Asking what was submitted before/);
  await e.until(() => list(e).length, 'the list', 20000);
  assert.deepEqual(list(e), [
    ['changed', 'Effect', ['Warmup Tick Count: 30, was as it comes']],
    ['changed', 'Sparks, Spawn Rate', ['Spawn Rate: 120, was 90']],
    ['changed', 'Sparks, Sprite Renderer', ['Material: M_SparkHot, was M_Spark']],
    ['gone', 'Sparks, Drag', []]]);
  assert.match(sheet(e), /Kim: The first sparks/); await e.until(() => button(e) === '4 differences', 'the button');
  assert.equal(e.d.querySelector('.rk-screens [data-screenpick^="graph"]'), null, 'a list is no view of its own'); assert.deepEqual(e.pageErrors, []);
  await e.end();
});

test('without anything before it, that is what it says; and what goes out has it for the next round', { skip, timeout: 60000 }, async () => {
  const e = new Editor('facts-none'); await e.py(`${HIT}NS.logic = logic.sparks(); unreal.save(NS)`);
  await open(e); e.click('[data-ue="logic"]');
  await e.until(() => /There is nothing before it to compare with\./.test(sheet(e)), 'the answer'); assert.deepEqual(e.pageErrors, []);
  await e.end();
});

test('a colleague who gets it handed over sees what changed, without having asked', { skip, timeout: 90000 }, async () => {
  const quick = 'from review_kit_core import team, session\nteam.EVERY = 0.2; session.SAME_EVERY = 0.2\nfrom review_kit_core.together import LIVE; LIVE.called("', pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
  const a = new Editor('facts-ada'), b = new Editor('facts-kim'); git(a, 'init', '-q'); await a.py(`S["provider"] = "Git LFS 2"\n${quick}Ada")`); await b.py(`${quick}Kim")`);
<<<<<<< HEAD
  await a.py(`${HIT}NS.logic = logic.sparks(); unreal.save(NS)`); git(a, 'add', 'Content'); git(a, 'commit', '-q', '-m', 'The first sparks'); await a.py('NS.logic = logic.sparks(120.0); unreal.save(NS)');
  await b.py(`${HIT}NS.logic = logic.sparks(); unreal.save(NS)`);
  await open(a); a.click('[data-ue="hand"]');
  const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form'); await a.until(() => button(a) === '1 difference', 'the answer of source control', 20000); assert.ok(form.isConnected, 'the form stays');
=======
  await a.py(`${HIT}NS.logic = logic.sparks(drag=False); unreal.save(NS)`); git(a, 'add', 'Content'); git(a, 'commit', '-q', '-m', 'The first sparks'); await a.py('NS.logic = logic.sparks(120.0); unreal.save(NS)');
  await b.py(`${HIT}NS.logic = logic.sparks(); unreal.save(NS)`);
  await open(a); a.click('[data-ue="hand"]');
  const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form'); await a.until(() => button(a) === '2 differences', 'the answer of source control', 20000); assert.ok(form.isConnected, 'the form stays');
>>>>>>> origin/main
  for (const [k, v] of [['to', 'Kim'], ['note', 'More of them']]) { form.elements[k].value = v; for (const t of ['input', 'change']) form.elements[k].dispatchEvent(new a.w.Event(t, { bubbles: true })); }
  const n = a.loads; form.dispatchEvent(new a.w.Event('submit', { bubbles: true, cancelable: true })); await a.until(() => a.loads > n && /Waiting for Kim/.test(pill(a)), 'that it is out', 20000);
  cpSync(a.project + '/ReviewKit/team', b.project + '/ReviewKit/team', { recursive: true });
  await b.py('S["selected_assets"] = []\nreview_window.open_window()');
  const row = () => [...b.d.querySelectorAll('#todo button')].find((x) => /NS_Hit/.test(x.textContent));
  (await b.until(row, 'it in the list', 15000)).click(); await b.until(() => pill(b) === 'From Ada' && button(b), 'the review');
<<<<<<< HEAD
  assert.equal(button(b), '1 difference'); b.click('[data-ue="logic"]');
  assert.deepEqual(list(b), [['changed', 'Sparks, Spawn Rate', ['Spawn Rate: 120, was 90']]]); assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
=======
  assert.equal(button(b), '2 differences'); b.click('[data-ue="logic"]');
  assert.deepEqual(list(b), [['changed', 'Sparks, Spawn Rate', ['Spawn Rate: 120, was 90']], ['new', 'Sparks, Drag', ['Amount: 0.5']]]); assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
>>>>>>> origin/main
  await a.end(); await b.end();
});
