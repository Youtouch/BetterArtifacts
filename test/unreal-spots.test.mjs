// Notes that know their spot in the level: somebody notes from where they stand, and whoever reads it jumps there, with what the
// note is on selected (on_spot and on_under in engines/window/review_kit_core/session.py). Two whole editors, as in unreal-team.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, Editor, openEffect } from './py/window/editor.mjs';

const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e, form = e.d.querySelector('.ue-sheet form')) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
const said = (e, re) => e.said.some((m) => m.is === 'say' && re.test(m.text));
const row = (e, re) => [...e.d.querySelectorAll('#todo button, #handed button')].find((b) => re.test(b.textContent));
const again = async (e, f, what) => { const n = e.loads; await f(); await e.until(() => e.loads > n && e.bar && !/Connecting/.test(e.bar), what, 20000); };
const LEVEL = `S["selected_assets"] = []
def put(name, label, at):
    a = unreal.StaticMeshActor(unreal.EDITOR, label); a.name_, a.at = name, unreal.Vector(*at)
    a.parts.append(unreal.StaticMeshComponent(a, unreal.ASSETS.get("/Game/Props/SM_Crate") or unreal.StaticMesh("/Game/Props/SM_Crate")))
    return a
put("Crate_1", "Crate", (0, 0, 0)); put("Lamp_1", "Lamp", (0, 900, 0))
`;
const stand = (e, at, turn) => e.py(`unreal.UnrealEditorSubsystem.view = (unreal.Vector(*${JSON.stringify(at)}), unreal.Rotator(pitch=${turn[0]}, yaw=${turn[1]}, roll=0))`);

test('a level: the reader notes from where they stand, and the author jumps there', { skip, timeout: 90000 }, async () => {
  const a = new Editor('spots-author'), b = new Editor('spots-reader'), depot = join(a.project, '..', 'depot-spots');
  for (const [e, who] of [[a, 'Ada'], [b, 'Kim']]) await e.py(`from review_kit_core import team, session\nteam.EVERY = session.SAME_EVERY = 0.2\nS["depot"] = ${JSON.stringify(depot)}\n${LEVEL}from review_kit_core.together import LIVE; LIVE.called("${who}")\nreview_window.open_window()`);
  await a.until(() => a.d.getElementById('sel') && !a.d.getElementById('sel').disabled, 'the first page'); a.click('#sel');
  await a.until(() => a.d.querySelector('[data-ue="hand"]') && /viewport/i.test(a.bar), 'the review of the level');
  a.click('[data-ue="hand"]'); const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form'); type(a, form.elements.to, 'Kim'); type(a, form.elements.note, 'Does the yard read?');
  await again(a, () => submit(a, form), 'that it is handed over');

  // Kim walks to the lamp, and notes from there
  await b.py('team.get_latest(); review_window.open_window()'); (await b.until(() => row(b, /Your turn/), 'the review in the list', 15000)).click();
  await b.until(() => /viewport/i.test(b.bar) && pill(b), 'the review');
  await stand(b, [-600, 900, 50], [0, 0]);
  await again(b, () => b.click('[data-ue="spot"]'), 'the page with that place');
  assert.deepEqual([...b.d.querySelectorAll('[data-screenpick]')].filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.textContent), ['Kim 1'], 'the page is there');
  assert.equal(b.w.ReviewKit.state.tool, 'pin', 'Note is in hand');
  await again(b, () => b.click('[data-ue="spot"]'), 'the same page'); // pressed twice from one place: still one
  assert.deepEqual(await b.py('out = [[c["id"], c["name"], c["view"]["at"]] for c in W.session.setup["cameras"] if c.get("spot")]'), [['kim-1', 'Kim 1', [-600, 900, 50]]]);
  await b.until(() => b.shows('kim-1'), 'the picture from there');
  // a note in the middle of it, as the page would write it, and the answer
  b.w.ReviewKit.open({ format: 'betterartifacts.feedback/1.3', review: b.w.ReviewKit.config.review, round: 1, reviewer: 'Kim', status: 'draft', options: { [b.w.ReviewKit.state.cur]: { marks: [{ n: 1, id: 'k1', kind: 'pin', at: [0.5, 0.55], meaning: 'change', label: 'Too dark here', screen: 'kim-1' }] } } });
  const doc = JSON.stringify({ format: 'betterartifacts.feedback/1.3', review: b.w.ReviewKit.config.review, round: 1, reviewer: 'Kim', status: 'sent', approval: 'changes-required', options: { [b.w.ReviewKit.state.cur]: { marks: [{ n: 1, id: 'k1', kind: 'pin', at: [0.5, 0.55], meaning: 'change', label: 'Too dark here', screen: 'kim-1' }] } } });
  await b.py(`import json; W.session.answer(json.loads(${JSON.stringify(doc)}))`);
  const sent = JSON.parse(readFileSync(join(b.project, (await b.py('out = [p for p in S["submitted"][-1][1] if p.endswith(".feedback.json")]'))[0]), 'utf8'));
  const seen = Object.values(sent.options)[0].marks[0].images || [];
  assert.deepEqual(seen.map((x) => [x.name, x.type, x.width, x.height]), [['As Kim saw it', 'image/jpeg', 1280, 720]], 'the note brings the picture it was made on');
  const spots = (await b.py('out = [p for p in S["submitted"][-1][1] if p.endswith(".spots.json")]'))[0];
  assert.deepEqual(JSON.parse(readFileSync(join(b.project, spots), 'utf8')).cameras.map((c) => [c.id, c.name, c.from]), [['kim-1', 'Kim 1', 'where Kim stood']]);

  // Ada has the review open: Kim's place comes with the answer, and the note leads there
  await again(a, () => a.py('team.get_latest()'), 'the page with Kim\'s place');
  await a.until(() => [...a.d.querySelectorAll('[data-screenpick]')].some((x) => x.textContent === 'Kim 1') && a.w.ReviewKit.others().some((o) => o.marks === 1), 'the note and its place', 15000);
  a.w.ReviewKit.goNote('Kim', 'k1') ; const show = await a.until(() => a.d.querySelector('[data-hostplace]'), 'the way there');
  assert.ok([...a.d.querySelectorAll('.rk-thumb img')].some((x) => x.alt === 'As Kim saw it'), 'the picture is under the note');
  assert.equal(show.textContent, 'Show it in the level'); show.click();
  await a.until(async () => (await a.py('out = [x.label for x in S["selected_actors"]]'))[0] === 'Lamp', 'the lamp is selected');
  assert.deepEqual(await a.py('v = unreal.UnrealEditorSubsystem.view; out = [v[0].x, v[0].y, v[0].z, v[1].yaw]'), [-600, 900, 50, 0]);
  await a.until(() => said(a, /^Lamp is selected, and you stand where the note was made/), 'what happened');
  // next to it there is nothing: the viewport goes there all the same
  await a.py('S["selected_actors"] = []; W.session.got({"is": "under", "camera": "kim-1", "at": [0.02, 0.05]})');
  await a.until(() => said(a, /Nothing solid is under it/), 'that nothing is there'); assert.deepEqual(await a.py('out = [x.label for x in S["selected_actors"]]'), []);
  for (const e of [a, b]) { assert.deepEqual(e.pageErrors, []); await e.end(); }
});

test('where a line through a spot of the picture goes, and what is not offered', { skip, timeout: 60000 }, async () => {
  const e = new Editor('spots-line');
  const got = await e.py(`${LEVEL}from review_window import editor as E
at = lambda view, x, y: (E.under(dict(view, fov=90.0), x, y, 16 / 9.0) or {}).get("name")
front = {"at": [-1000, 0, 0], "turn": [0, 0, 0]}
out = [at(front, 0.5, 0.5), at(front, 0.95, 0.5), at(front, 0.05, 0.5), at(front, 0.5, 0.05), at({"at": [0, 0, 1000], "turn": [-90, 0, 0]}, 0.5, 0.5), at({"at": [0, 0, 1000], "turn": [-90, 0, 0]}, 0.95, 0.5), at({"at": [-1000, 0, 0], "turn": [0, 0, 90]}, 0.5, 0.95), sorted(E.under(dict(front, fov=90.0), 0.5, 0.5, 16 / 9.0))]`);
  assert.deepEqual(got, ['Crate', 'Lamp', null, null, 'Crate', 'Lamp', null, ['at', 'id', 'name']]);
  await openEffect(e); assert.ok(e.d.querySelector('[data-ue="spot"]'), 'an effect stands in the level too');
  await e.end();
});
