// What a studio sets once for everybody (engines/unreal/review_window/studio.py): who reviews a folder, its checklist and limits,
// the tracker, a line to the chat, and what is switched off. In a whole editor from test/py/window/editor.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, EFFECT, Editor } from './py/window/editor.mjs';

const said = (e, re) => e.said.some((m) => m.is === 'say' && re.test(m.text));
const send = (e, form = e.d.querySelector('.ue-sheet form')) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const set = (e, x) => { mkdirSync(join(e.project, 'ReviewKit'), { recursive: true }); writeFileSync(join(e.project, 'ReviewKit/settings.json'), typeof x === 'string' ? x : JSON.stringify(x)); };
const CRATE = `
unreal.CRATE = unreal.StaticMesh("/Game/Props/Crates/SM_Crate", verts=60000)
S["rules"]["/Game/Props/Crates/SM_Crate"] = (["Its name should start with SM_Prop_"], ["No collision"])
S["selected_assets"] = [unreal.CRATE]
review_window.open_window()`;
const open = async (e, py) => { await e.py(py); await e.until(() => e.d.getElementById('sel') && !e.d.getElementById('sel').disabled, 'the first page'); e.click('#sel'); await e.until(() => /Live in the viewport/.test(e.bar), 'the review'); };

test('one file for the studio: reviewers, checklist, limits and Data Validation, the tracker, and a line to the chat', { skip, timeout: 60000 }, async () => {
  const lines = [], chat = createServer((q, a) => { let t = ''; q.on('data', (x) => { t += x; }); q.on('end', () => { lines.push(JSON.parse(t)); a.end('ok'); }); });
  await new Promise((ok) => chat.listen(0, '127.0.0.1', ok));
  const e = new Editor('studio');
  set(e, { tracker: 'https://tracker.example.com/browse/{task}', notify: `http://127.0.0.1:${chat.address().port}/hook`, folders: {
    '/Game': { reviewers: ['Kim'], checklist: ['Nothing leaves the grid'] },
    '/Game/Props': { reviewers: ['Sam', 'Lee'], limits: { triangles: 20000, materials: 4 }, checklist: [{ text: 'It reads at 30 m', required: true, for: 'Sam' }, 'The pivot is at its foot'] } } });
  await open(e, CRATE);
  assert.deepEqual([...e.w.ReviewKit.config.checklist].map((x) => x.text), ['It reads at 30 m', 'The pivot is at its foot'], 'the closest folder');
  assert.ok(e.d.querySelector('.ue-checks').hidden, 'nothing is checked before somebody asks');
  e.click('[data-ue="check"]');
  await e.until(() => e.d.querySelectorAll('.ue-checked li').length === 3, 'what the project says');
  assert.deepEqual([...e.d.querySelectorAll('.ue-checked li')].map((x) => x.textContent), ['SM_Crate: Its name should start with SM_Prop_', 'SM_Crate has 30,000 triangles. The limit is 20,000.', 'SM_Crate: No collision']);
  e.click('.ue-cancel'); assert.equal(e.d.querySelector('.ue-checks').textContent, '2 problems');
  e.click('[data-ue="hand"]');
  const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form');
  assert.equal(form.elements.to.value, 'Sam, Lee'); assert.match(form.textContent, /2 problems found\. They see it too\./); assert.match(form.textContent, /Your studio's chat gets a line that names you, them and the asset/);
  form.elements.task.value = 'https://tracker.example.com/browse/PROP-41'; form.elements.me.value = 'Ada'; form.elements.note.value = 'Not a word of this goes to the chat';
  const loads = e.loads; send(e); await e.until(() => e.loads > loads && /Waiting for Sam and Lee/.test(e.d.querySelector('.ue-team')?.textContent), 'that it is handed over');
  assert.match(await e.py('out = S["submitted"][0][0]'), /^PROP-41 Review: SM_Crate, round 1, for Sam and Lee$/);
  await e.until(() => lines.length, 'the line in the chat');
  assert.deepEqual(lines, [{ text: 'Ada would like Sam and Lee to review SM_Crate (PROP-41)' }]);
  assert.equal(e.d.querySelector('.ue-checks').textContent, '2 problems', 'who opens it sees them without asking');
  e.click('[data-ue="task"]'); await e.until(async () => (await e.py('out = S["opened"]')).length, 'the tracker');
  assert.deepEqual(await e.py('out = S["opened"]'), ['https://tracker.example.com/browse/PROP-41']);
  e.click('[data-ue="line"]'); assert.equal((await e.until(() => e.d.querySelector('.ue-sheet textarea'), 'the line')).value, 'PROP-41 SM_Crate: waiting for Sam and Lee, round 1');
  assert.deepEqual(e.pageErrors, []);
  chat.close(); await e.end();
});

test('switched off for everybody: no live review, no web page, and the window says so when asked anyway', { skip, timeout: 60000 }, async () => {
  const e = new Editor('studio-off'); set(e, { off: ['live', 'web'] });
  await e.py(EFFECT + 'review_window.open_window()'); await e.until(() => e.d.getElementById('join')?.hidden, 'no way to join');
  await open(e, '');
  assert.equal(e.d.querySelector('[data-ue="share"]'), null); assert.ok(e.d.querySelector('[data-ue="live"]').hidden);
  await e.py('W.session.got({"is": "invite", "name": "Ada"}); W.session.got({"is": "share"})');
  await e.until(() => said(e, /Review together is switched off in this project/) && said(e, /Saving a web page is switched off/), 'why not');
  assert.equal(await e.py('from review_kit_core.together import LIVE; out = LIVE.on'), false);
  await e.end();
});

test('a mistake in the file is said where people see it, and what is right in it still counts', { skip, timeout: 60000 }, async () => {
  const e = new Editor('studio-wrong'); set(e, '{\n  "team": "x",\n  "off": [\n}');
  await e.py(EFFECT + 'review_window.open_window()');
  const wrong = () => (e.d.getElementById('wrong')?.hidden === false ? e.d.getElementById('wrong').textContent : '');
  await e.until(() => /ReviewKit\/settings\.json: line 4: /.test(wrong()), 'the line');
  set(e, { tracker: 'tracker', offf: [], off: ['everything', 'web'], folders: { Game: {}, '/Game/FX': { reviewers: 'Kim', values: ['/Game/Weapons/DA_Trail.speed'], limits: { polygons: 3 }, checklist: [7, { text: 'Fine' }] } } });
  await e.until(() => /"offf" is not a setting, and 5 more/.test(wrong()), 'the first of them');
  e.click('#rename'); e.d.getElementById('newname').value = 'Kim Lee'; e.d.getElementById('name').dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
  await e.until(() => /You are Kim Lee here/.test(e.d.getElementById('who').textContent), 'the name that colleagues hand reviews over to');
  await open(e, '');
  assert.deepEqual([...e.w.ReviewKit.config.checklist].map((x) => x.text), ['Fine']);
  assert.ok(Object.values(e.w.ReviewKit.config.tokens).some((t) => t.default === 400), 'a value that always belongs to this folder');
  assert.equal(e.d.querySelector('[data-ue="share"]'), null);
  for (const [at, want] of [['https://discord.com/api/webhooks/1/x', 'content'], ['https://hooks.slack.com/services/x', 'text'], ['https://prod-1.westus.logic.azure.com:443/x', 'attachments']])
    assert.ok(want in JSON.parse(await e.py(`from review_kit_core import studio; import json; out = json.dumps(studio.message("${at}", "a < b"))`)), at);
  assert.equal(await e.py('out = [studio.task(x) for x in ("ABC-1", "https://jira.example.com/browse/ABC-2/", "a b", "../../x", "")]') + '', 'ABC-1,ABC-2,,,');
  await e.end();
});
