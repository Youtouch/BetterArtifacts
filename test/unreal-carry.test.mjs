// The asset itself goes along with a review that is handed over before it is submitted (engines/window/review_kit_core/carry.py): a
// colleague sees it live, under another name, and their own project stays as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { skip, py, root, EFFECT, Editor, openEffect, stopAt } from './py/window/editor.mjs';

const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e, form) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const said = (e, re) => e.said.some((m) => m.is === 'say' && re.test(m.text));
const pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
const row = (e, re) => [...e.d.querySelectorAll('#todo button, #handed button')].find((b) => re.test(b.textContent));
const LOOKS = 'from review_kit_core import team, session\nteam.EVERY = 0.2; session.SAME_EVERY = 0.2\n';
const gate = (e, file) => spawnSync(py, [join(root, 'engines/window/review_kit_core/gate.py'), e.project, file], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).stdout;

async function hand(e, note = '') {
  e.click('[data-ue="hand"]'); const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form');
  type(e, form.elements.to, 'Kim'); type(e, form.elements.note, note); type(e, form.elements.me, 'Ada');
  const loads = e.loads, box = [form.elements.carry.checked, form.elements.along.checked]; submit(e, form);
  await e.until(() => e.loads > loads && pill(e), 'that it is handed over'); return box;
}

test('an effect that isn\'t submitted: the colleague steps through the author\'s, answers, and has theirs as before', { skip, timeout: 90000 }, async () => {
  const a = new Editor('carry-author'), b = new Editor('carry-lead'), depot = join(a.project, '..', 'depot-carry');
  for (const e of [a, b]) await e.py(`${LOOKS}S["depot"] = ${JSON.stringify(depot)}`);
  await b.py('from review_kit_core.together import LIVE; LIVE.called("Kim"); S["user"] = "kim.lee"');
  await openEffect(a);
  await a.py('unreal.TRAIL.users["User.Width"] = 9.0; unreal.save(unreal.TRAIL); S["mine"] = {"/Game/FX/NS_Trail"}');
  await a.until(() => a.w.ReviewKit.versions()[0].tokens.width === 9, 'how it is now', 20000);
  await b.py(EFFECT + 'unreal.save(unreal.TRAIL); S["selected_assets"] = []\nreview_window.open_window()');
  const mine = join(b.project, 'Content/FX/NS_Trail.uasset'), before = readFileSync(mine, 'utf8');
  assert.deepEqual(await hand(a, 'Is it too wide?'), [true, false], 'the asset goes along, and no pictures');
  const id = a.files('team')[0], kept = readdirSync(join(a.project, 'ReviewKit/team', id, 'assets'));
  assert.equal(kept.length, 1); assert.deepEqual(readdirSync(join(a.project, 'ReviewKit/team', id, 'assets', kept[0])), ['NS_Trail.uasset']);
  await b.until(() => b.d.getElementById('latest') && !b.d.getElementById('latest').hidden, 'a way to get the latest'); b.click('#latest');
  (await b.until(() => row(b, /NS_Trail/), 'what waits for Kim', 15000)).click();
  await b.until(() => /Live in the viewport/.test(b.bar) && pill(b), 'the author\'s, in the lead\'s own viewport');
  assert.ok(said(b, /This is the one that Ada handed over, which isn't in your project yet\. Yours stays as it is\./)); assert.ok(!said(b, /another version/));
  await stopAt(b, 9);
  const seen = await b.until(() => { const x = b.shows('shooter'); return x?.effects[0]?.frame === 9 && x; }, 'a picture of it');
  assert.equal(seen.effects[0].values['User.Width'], 9); assert.match(seen.effects[0].asset, /^\/Temp\/ReviewKit\/earlier\/[0-9a-f]{12}\/NS_Trail$/);
  assert.equal(readFileSync(mine, 'utf8'), before);
  // approved: that is for the author's file, and not for the one the lead has
  b.click('[data-ue="answer"]'); const form = b.d.querySelector('.ue-sheet form'); form.querySelector('input[value="approved"]').click(); submit(b, form);
  await b.until(() => /^You approved it/.test(pill(b)), 'that the answer is out');
  a.click('[data-ue="home"]'); await a.until(() => a.d.getElementById('latest') && !a.d.getElementById('latest').hidden, 'the first page'); a.click('#latest');
  const tab = await a.until(() => [...a.d.querySelectorAll('button')].find((x) => /^Approved 1$/.test(x.textContent)), 'the answer', 9000); tab.click();
  (await a.until(() => row(a, /NS_Trail/), 'it in the list')).click();
  await a.until(() => /Approved by Kim/.test(pill(a)), 'that it is approved, as it is now');
  const settings = await a.py('import json, os\nfrom review_kit_core.files import results_folder\nopen(os.path.join(results_folder(), "settings.json"), "w").write(json.dumps({"folders": {"/Game/FX": {"approval": "must"}}})); out = 1');
  assert.equal(settings, 1); assert.match(gate(a, 'Content/FX/NS_Trail.uasset'), /^ok {3}Content\/FX\/NS_Trail\.uasset: approved by Kim/);
  // once it is submitted and synced, the lead has the same file: nothing is opened under another name
  await b.py('S["selected_assets"] = []'); b.click('[data-ue="home"]'); await b.until(() => row(b, /NS_Trail/) || b.d.querySelector('#list'), 'the first page');
  await b.py('unreal.TRAIL.users["User.Width"] = 9.0; unreal.save(unreal.TRAIL)');
  assert.deepEqual(await b.py(`from review_kit_core import carry, team; item = team.SHELF.read(${JSON.stringify(id)}); out = carry.unpack(os.path.join(team.place(), item["id"]), item["handed"])`.replace('from review', 'import os\nfrom review')), {});
  assert.deepEqual([a.pageErrors, b.pageErrors], [[], []]); await a.end(); await b.end();
});

test('a new asset that the colleague has never had, and one that was changed on its way', { skip, timeout: 60000 }, async () => {
  const e = new Editor('carry-new');
  const out = await e.py(`${EFFECT}
import os
from review_kit_core import carry, gate
unreal.save(unreal.TRAIL); folder = os.path.join(unreal.PROJECT, "there")
more, carried = carry.pack(["/Game/FX/NS_Trail"], "effect", None)
letters = gate.letters(os.path.join(unreal.PROJECT, "Content/FX/NS_Trail.uasset"))
for name, raw in more.items():
    at = os.path.join(folder, *name.split("/")); os.makedirs(os.path.dirname(at)); open(at, "wb").write(raw)
handed = {"carried": carried, "seen": {"Content/FX/NS_Trail.uasset": letters}}
same = carry.unpack(folder, handed)
os.remove(os.path.join(unreal.PROJECT, "Content/FX/NS_Trail.uasset")); new = carry.unpack(folder, handed)
open(at, "ab").write(b"x"); wrong = carry.unpack(folder, handed)
out = [list(more), carried, same, new, wrong, carry.pack(["/Game/FX/NS_Trail"], "level", None)[1], carry.under({"/Game/A": ["/Game/A.Speed", "/Game/AB", {"n": 1}]}, {"/Game/A": "/Temp/x/A"})]`);
  const at = Object.values(out[3])[0]; assert.match(at, /^\/Temp\/ReviewKit\/earlier\/[0-9a-f]{12}\/NS_Trail$/);
  assert.match(out[0][0], /^assets\/[0-9a-f]{24}\/NS_Trail\.uasset$/); assert.deepEqual(out.slice(1, 3), [{ '/Game/FX/NS_Trail': 'Content/FX/NS_Trail.uasset' }, {}]);
  assert.deepEqual(out.slice(4), [{}, {}, { '/Temp/x/A': ['/Temp/x/A.Speed', '/Game/AB', { n: 1 }] }]);
  assert.ok(existsSync(join(e.project, 'Saved/ReviewKit/earlier'))); await e.end();
});
