// What changed in an asset, in words: everything that is set in it, out of Unreal's own text, compared with what was submitted last
// (engines/unreal/review_window/facts.py, engines/window/review_kit_core/graphs.py and graph.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
