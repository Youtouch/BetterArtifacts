// "approval" for a folder: nothing in it is submitted without one (engines/window/review_kit_core/gate.py, and guard.py for Unreal's
// own question before a submit). A review from the window, an answer as a colleague's window writes it, and the program a build machine runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { skip, py, root, EFFECT, Editor, openEffect } from './py/window/editor.mjs';

const GATE = join(root, 'engines/window/review_kit_core/gate.py');
const gate = (e, args = [], input = '') => {
  const r = spawnSync(py, [GATE, e.project, ...args], { input, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.doesNotMatch(r.stderr, /Traceback/, r.stderr); return [r.status, r.stdout.trim().split(/\r?\n/)];
};
const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const settings = (e, folders) => { mkdirSync(join(e.project, 'ReviewKit'), { recursive: true }); writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ folders })); };
const file = (e) => join(e.project, 'Content/FX/NS_Trail.uasset');
/** What a colleague's window writes when they answer. */
function answers(e, who, verdict, n, more = {}) {
  const team = join(e.project, 'ReviewKit/team'), id = readdirSync(team)[0], at = join(team, id);
  const last = readdirSync(at).filter((f) => /-handed\.json$/.test(f)).sort().pop(), handed = JSON.parse(readFileSync(join(at, last), 'utf8'));
  const stamp = String(n).padStart(3, '0');
  writeFileSync(join(at, `20990101T000000${stamp}Z-${who.toLowerCase()}-answer.json`), JSON.stringify({ v: 1, kind: 'answer', who, account: who.toLowerCase() + '.lee', at: '2099-01-01T00:00:00Z', round: handed.round, verdict, notes: 0, mark: handed.mark, seen: handed.seen, ...more }));
  return handed;
}

test('a folder that needs an approval: what a build machine is told, from nobody asked to approved and changed again', { skip, timeout: 60000 }, async () => {
  const e = new Editor('gate'); settings(e, { '/Game': { approval: 'warn' }, '/Game/FX': { approval: 'must' }, '/Game/Free': { approval: false } });
  await openEffect(e);
  mkdirSync(join(e.project, 'Content/Free'), { recursive: true }); writeFileSync(join(e.project, 'Content/Free/T_Any.uasset'), 'x'); writeFileSync(join(e.project, 'Content/M_Loose.uasset'), 'x');
  const all = '//depot/main/Game/Content/FX/NS_Trail.uasset#4 - edit default change (binary+l)\nContent\\Free\\T_Any.uasset\nContent/M_Loose.uasset\nContent/FX/Gone.uasset\nSource/Game.cpp\n';
  assert.deepEqual(gate(e, ['-'], all), [1, ['NO   Content/FX/NS_Trail.uasset: nobody was asked to review it', 'note Content/M_Loose.uasset: nobody was asked to review it', "1 of 2 files needs an approval and doesn't have it."]]);
  // the same question from Unreal, before it submits
  const ask = async (use) => e.py(`import unreal
from review_window import guard; guard.start(); guard._read[1] = -99.0
got = unreal.EditorValidatorSubsystem().is_object_valid(unreal.TRAIL, unreal.DataValidationUsecase.${use}); out = [got[0].name, [str(x) for x in got[1]], [str(x) for x in got[2]]]`);
  assert.deepEqual(await ask('SAVE'), ['NOT_VALIDATED', [], []], 'saving is nobody\'s business');
  assert.deepEqual(await ask('PRE_SUBMIT'), ['INVALID', ['NS_Trail needs an approval before it is submitted: nobody was asked to review it. Press Review to see it'], []]);
  // handed over
  e.click('[data-ue="hand"]'); const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form');
  assert.equal(form.querySelector('.ue-state').textContent, 'Nothing in this folder is submitted without an approval.');
  type(e, form.elements.to, 'Kim'); if (form.elements.me) type(e, form.elements.me, 'Ada');
  const loads = e.loads; form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
  await e.until(() => e.loads > loads && /Waiting for Kim/.test(e.d.querySelector('.ue-team')?.textContent), 'that it is handed over');
  const only = (args = ['Content/FX/NS_Trail.uasset']) => gate(e, args)[1][0];
  assert.equal(only(), 'NO   Content/FX/NS_Trail.uasset: waiting for Kim');
  assert.deepEqual(Object.keys(answers(e, "Kim", "changes-required", 1).seen), ['Content/FX/NS_Trail.uasset']);
  assert.equal(only(), 'NO   Content/FX/NS_Trail.uasset: kim asks for changes'.replace('kim', 'kim'));
  // approved: by path, by a list in a file as Epic's Submit Tool gives it, and in Unreal
  answers(e, 'Kim', 'approved', 2);
  assert.deepEqual(gate(e, [file(e)]), [0, ['ok   Content/FX/NS_Trail.uasset: approved by Kim', 'Nothing here lacks an approval.']]);
  writeFileSync(join(e.project, 'list.txt'), file(e) + '\r\n'); assert.equal(gate(e, ['--files=' + join(e.project, 'list.txt')])[0], 0);
  assert.deepEqual(await ask('PRE_SUBMIT'), ['VALID', [], []]);
  // another file than the one that was approved
  appendFileSync(file(e), 'more');
  assert.equal(only(), 'NO   Content/FX/NS_Trail.uasset: changed since Kim approved it');
  assert.match((await ask('PRE_SUBMIT'))[1][0], /changed since Kim approved it/);
  // with changes: the notes go in, and nobody has to show it again
  answers(e, 'Kim', 'approved-with-changes', 3); assert.equal(only(), 'ok   Content/FX/NS_Trail.uasset: approved with changes by Kim');
  answers(e, 'Kim', 'approved', 4);
  settings(e, { '/Game': { approval: 'warn' } });
  assert.deepEqual(gate(e, [file(e)]), [0, ['note Content/FX/NS_Trail.uasset: changed since Kim approved it', 'Nothing here lacks an approval.']]);
  await e.until(async () => (await ask('PRE_SUBMIT'))[0] === 'VALID' && (await ask('PRE_SUBMIT'))[2].length === 1, 'only a warning');
  // rules that can't be read are not the same as none, and a mistake in one is said in the window
  writeFileSync(join(e.project, 'ReviewKit/settings.json'), '{ "folders": '); assert.equal(gate(e, [file(e)])[0], 1);
  settings(e, { '/Game': { approval: 'yes' } }); assert.match(await e.py('from review_kit_core import studio; out = studio.wrong()'), /approval should be "must", "warn" or false/);
  assert.equal(gate(e, ['Source/Game.cpp'])[1][0], 'Nothing here waits for an approval.');
  await e.end();
});

test('an approval from the author\'s own computer account is none, and one that is closed after it stays one', { skip, timeout: 60000 }, async () => {
  const e = new Editor('gate-own'); settings(e, { '/Game/FX': { approval: 'must' } });
  await openEffect(e);
  const text = 'Content/FX/NS_Trail.uasset', now = await e.py(`from review_kit_core import gate; out = gate.letters(${JSON.stringify(file(e))})`), at = join(e.project, 'ReviewKit/team/ns-trail-20260101-abcdef'); mkdirSync(at, { recursive: true });
  const put = (n, kind, who, account, more) => writeFileSync(join(at, `20260101T00000000${n}Z-${who.toLowerCase()}-${kind}.json`), JSON.stringify({ v: 1, kind, who, account, at: '', round: 1, name: 'NS_Trail', source: 'effect', asset: '/Game/FX/NS_Trail', to: ['Kim'], seen: { [text]: now }, ...more }));
  put(1, 'handed', 'Ada', 'ada.lee'); put(2, 'answer', 'Kim', 'ada.lee', { verdict: 'approved' });
  assert.equal(gate(e, [text])[1][0], `NO   ${text}: approved only from the own account of Ada`);
  put(2, 'answer', 'Kim', 'kim.lee', { verdict: 'approved' }); put(3, 'closed', 'Ada', 'ada.lee');
  assert.equal(gate(e, [text])[1][0], `ok   ${text}: approved by Kim`);
  put(2, 'answer', 'Kim', 'kim.lee', { verdict: 'approved', seen: { [text]: 'a'.repeat(24) } });
  assert.equal(gate(e, [text])[1][0], `NO   ${text}: Kim approved another version than the one that was handed over`);
  put(1, 'handed', 'Ada', 'ada.lee', { seen: { [text]: '' }, pictures: true });
  assert.match(gate(e, [text])[1][0], /approved from pictures of work that wasn't saved yet\. Hand it over again/);
  put(1, 'handed', 'Ada', 'ada.lee');
  put(2, 'answer', 'Kim', 'kim.lee', { verdict: "approved", seen: {} });
  assert.match(gate(e, [text])[1][0], /Hand it over again/);
  await e.end();
});

test('names in any letters, as Git, PowerShell and a Windows console write them', { skip, timeout: 60000 }, async () => {
  const e = new Editor('gate-letters'); settings(e, { '/Game': { approval: 'must' } });
  mkdirSync(join(e.project, 'Content/東京'), { recursive: true }); writeFileSync(join(e.project, 'Content/東京/T_Über.uasset'), 'x');
  const name = 'Content/東京/T_Über.uasset', said = [`NO   ${name}: nobody was asked to review it`, "1 of 1 files needs an approval and doesn't have it."];
  const git = '"' + [...Buffer.from(name)].map((b) => (b > 126 ? '\\' + b.toString(8) : String.fromCharCode(b))).join('') + '"';
  const ask = (args, input) => { const r = spawnSync(py, [GATE, e.project, ...args], { input, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'cp1252', PYTHONUTF8: '0' } }); assert.equal(r.stderr, ''); return [r.status, r.stdout.trim().split(/\r?\n/)]; };
  assert.deepEqual(ask(['-'], name + '\n'), [1, said]);
  assert.deepEqual(ask(['-'], git + '\n'), [1, said], 'a name that Git wrote in numbers is not let through');
  const list = join(e.project, 'list.txt'); writeFileSync(list, Buffer.from('\ufeff' + name + '\r\n', 'utf16le'));
  assert.deepEqual(ask(['--files=' + list]), [1, said]);
  await e.end();
});

test('a Perforce server asks by itself, from a trigger: without a workspace, and by what is in the depot already', { skip, timeout: 60000 }, () => {
  assert.match(execFileSync(py, [join(root, 'test/py/trigger.py'), join(root, 'engines/window')], { encoding: 'utf8', timeout: 50000 }), /all good/);
});
