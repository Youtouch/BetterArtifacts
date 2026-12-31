// Everything of one changelist handed over at once (engines/window/review_kit_core/several.py): each asset stays a review by
// itself, the reader goes from one to the next, and the author gets one line for the changelist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { skip, root, Editor, stopAt } from './py/window/editor.mjs';

const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e, form) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const said = (e, re) => e.said.some((m) => m.is === 'say' && re.test(m.text));
const pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
const place = (e) => { const b = e.d.querySelector('.ue-beside'); return b && !b.hidden ? b.children[1].textContent : ''; };
const rows = (e, list) => [...e.d.querySelectorAll(`#${list} > li`)];
const HARBOUR = `
unreal.CRATE = unreal.StaticMesh("/Game/Harbour/SM_Crate"); unreal.WET = unreal.Material("/Game/Harbour/M_Wet", {"Roughness": 0.4})
unreal.RUST = unreal.Texture2D("/Game/Harbour/T_Rust", 64, 32); unreal.GULL = unreal.DataAsset("/Game/Harbour/DA_Gull"); unreal.GULL.props.update(speed=400.0)
unreal.ALL = [unreal.CRATE, unreal.WET, unreal.RUST, unreal.GULL]
`;
async function editor(name) {
  const e = new Editor(name);
  await e.py('from review_kit_core import team, session, pages\nteam.EVERY = 0.2; session.SAME_EVERY = pages.SAME_EVERY = 0.2\n' + HARBOUR);
  return e;
}
const called = (e, n) => e.py(`from review_kit_core.together import LIVE; LIVE.called("${n}"); S["user"] = "${n.toLowerCase()}.lee"`);
const latest = (e) => e.py('from review_kit_core import team; team.get_latest()');
const form = (e) => e.d.getElementById('several');
async function offered(e, sel = '#every') {
  e.click(sel);
  await e.until(() => !form(e).hidden, 'the list to choose from');
  return [...e.d.querySelectorAll('#s-list label')].map((l) => l.textContent);
}
async function answer(e, say, all) {
  e.click('[data-ue="answer"]');
  const f = e.d.querySelector('.ue-sheet form'); f.querySelector(`input[value="${say}"]`).click();
  if (all) { assert.match(f.querySelector('.ue-all').textContent, all); f.elements.all.click(); }
  submit(e, f);
  await e.until(() => /^You /.test(pill(e)), 'that the answer is out');
}

test('four things handed over at once, answered one after the other, and one line for the changelist', { skip, timeout: 88000 }, async () => {
  const a = await editor('several-artist'), b = await editor('several-lead'), depot = join(a.project, '..', 'depot-1');
  const perforce = `\nimport os\nS["depot"] = ${JSON.stringify(depot)}\nos.environ["P4_KEPT"] = ${JSON.stringify(depot + '.json')}\nos.environ["PATH"] = ${JSON.stringify(join(root, 'test/py/window/bin'))} + os.pathsep + os.environ["PATH"]\n`;
  await a.py(perforce); await b.py(perforce); await called(a, 'Ada'); await called(b, 'Kim');
  await a.py('S["selected_assets"] = [unreal.CRATE]\nreview_window.open_window()');
  await a.until(() => /SM_Crate/.test(a.d.getElementById('sel-name')?.textContent), 'the first page');
  assert.ok(a.d.getElementById('every').hidden, 'one thing has a review of its own');
  await a.py('S["selected_assets"] = list(unreal.ALL)');
  await a.until(() => a.d.getElementById('every').textContent === 'Hand over all 4', 'the way to hand all over');
  assert.deepEqual(await offered(a), ['SM_CrateModel', 'M_WetMaterial', 'T_RustTexture', 'DA_GullGameplay values']);
  a.d.querySelectorAll('#s-list input')[1].click();
  assert.equal(a.d.getElementById('s-go').textContent, 'Hand over 3');
  a.d.querySelectorAll('#s-list input')[1].click();
  assert.match(form(a).textContent, /Submit the reviews to Perforce now/);
  for (const [k, v] of [['s-to', 'Kim'], ['s-note', 'Do they belong together?'], ['s-name', 'Harbour props']]) type(a, a.d.getElementById(k), v);
  submit(a, form(a));
  await a.until(() => said(a, /^4 handed over to Kim\. It's submitted to Perforce\.$/), 'all of them out', 40000);
  await a.until(() => form(a).hidden, 'the form gone');
  const all = await a.py('out = S["submitted"]');
  assert.equal(all.length, 1, 'one submit for all of them');
  assert.match(all[0][0], /^Review: Harbour props, 4 assets, for Kim$/);
  assert.equal(all[0][1].filter((f) => /-handed\.json$/.test(f)).length, 4);
  // the author's own list: one line, and the four under it
  const mine = await a.until(() => rows(a, 'handed')[0]?.className === 'batch' && rows(a, 'handed')[0], 'one line for them');
  assert.equal(rows(a, 'handed').length, 1);
  assert.match(mine.textContent, /Harbour props.*4 together.*0 of 4 approved/);
  mine.querySelector('.open').click();
  assert.deepEqual([...mine.querySelectorAll(':scope > ul b')].map((x) => x.textContent), ['SM_Crate', 'M_Wet', 'T_Rust', 'DA_Gull']);

  // the reader
  await latest(b);
  await b.py('S["selected_assets"] = []\nreview_window.open_window()');
  const one = await b.until(() => rows(b, 'todo')[0]?.className === 'batch' && rows(b, 'todo')[0], 'what waits for Kim', 15000);
  assert.match(one.textContent, /Harbour props.*4 together · from Ada.*Do they belong together\?.*4 for you/);
  one.querySelector('button').click();
  await b.until(() => pill(b) === 'From Ada' && place(b), 'the first of them');
  assert.equal(place(b), '1 of 4');
  assert.ok(b.d.querySelector('[data-ue="before"]').disabled);
  await answer(b, 'approved');
  const go = await b.until(() => /Next: M_Wet/.test(b.d.querySelector('.ue-sheet .ue-main')?.textContent) && b.d.querySelector('.ue-sheet form'), 'the way to the next one');
  assert.match(go.textContent, /3 more of Harbour props wait for you\./);
  let loads = b.loads; submit(b, go);
  await b.until(() => b.loads > loads && place(b) === '2 of 4' && pill(b) === 'From Ada', 'the second one', 15000);
  await answer(b, 'changes-required');
  await b.until(() => /Next: T_Rust/.test(b.d.querySelector('.ue-sheet .ue-main')?.textContent), 'the third one is next');
  b.click('.ue-cancel');
  loads = b.loads; b.click('[data-ue="after"]');
  await b.until(() => b.loads > loads && place(b) === '3 of 4' && pill(b) === 'From Ada', 'the third one, with the arrow', 15000);
  await answer(b, 'approved', /The same answer for the other one of Harbour props/);
  assert.ok(said(b, /Sent/));
  loads = b.loads; b.click('[data-ue="after"]');
  await b.until(() => b.loads > loads && place(b) === '4 of 4' && pill(b) === 'You approved it', 'the last one, answered with the third', 15000);

  // the author again: which one came back, and the line
  await latest(a);
  const now = await a.until(() => /1 to change/.test(rows(a, 'todo')[0]?.textContent) && rows(a, 'todo')[0], 'what Kim said', 15000);
  assert.equal(rows(a, 'todo').length, 1); assert.equal(rows(a, 'handed').length, 0, 'they stay together');
  now.querySelector('button').click();
  await a.until(() => /Kim asks for changes/.test(pill(a)), 'the one that came back', 15000);
  a.click('[data-ue="menu"]'); a.click('[data-ue="line"]');
  const line = (await a.until(() => a.d.querySelector('.ue-sheet textarea'), 'the line')).value.split('\n');
  assert.match(line[0], /^Harbour props: 4 assets, 3 approved, 1 to change$/);
  assert.match(line[1], /^ {2}SM_Crate: approved by Kim on \d{4}-\d\d-\d\d, round 1/);
  assert.match(line[2], /^ {2}M_Wet: Kim asks for changes, round 1$/i);
  assert.equal(line.length, 5);
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]);
  await a.end(); await b.end();
});

test('what this person changed is asked of source control, and what can\'t be reviewed is counted', { skip, timeout: 60000 }, async () => {
  const e = await editor('several-changed'), at = (f) => join(e.project, 'Content', f);
  const open = [[at('Harbour/SM_Crate.uasset'), '812', 'edit'], [at('Harbour/M_Wet.uasset'), '812', 'add'], [at('Harbour/M_Old.uasset'), '812', 'delete'], [join(e.project, 'Source/Gun.cpp'), '812', 'edit']];
  await e.py(`import os\nos.environ["P4_OPEN"] = ${JSON.stringify(JSON.stringify(open))}\nos.environ["P4_KEPT"] = ${JSON.stringify(join(e.project, 'kept.json'))}\nopen(os.environ["P4_KEPT"], "w").write("{}")\nS["depot"] = ${JSON.stringify(join(e.project, '..', 'depot-2'))}\nos.environ["PATH"] = ${JSON.stringify(join(root, 'test/py/window/bin'))} + os.pathsep + os.environ["PATH"]\nS["selected_assets"] = []\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('changed') && !e.d.getElementById('changed').hidden, 'the way to what was changed');
  assert.deepEqual(await offered(e, '#changed'), ['SM_CrateModel', 'M_WetMaterial']);
  assert.match(e.d.getElementById('s-text').textContent, /1 other file you changed can't be reviewed here\./);
  assert.equal(e.d.getElementById('s-name').value, 'Changelist 812');
  // nobody to ask
  e.d.getElementById('s-no').click();
  await e.py('os.environ["P4_KEPT"] = ""');
  e.click('#changed');
  await e.until(() => said(e, /^Perforce could not be asked what you changed\./), 'why there is no list');
  assert.deepEqual(e.pageErrors, []);
  await e.end();
});
