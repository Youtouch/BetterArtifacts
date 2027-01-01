// What changed since the round somebody has seen (engines/window/review_kit_core/since.py): values, files, and what stands in a level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, openEffect } from './py/window/editor.mjs';

const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e, form = e.d.querySelector('.ue-sheet form')) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
const changed = (e) => { const b = e.d.querySelector('.ue-since'); return b && !b.hidden ? b.textContent : ''; };
const called = (e, n) => e.py(`from review_kit_core.together import LIVE; LIVE.called("${n}")`);
async function hand(e, to) {
  e.click('[data-ue="hand"]');
  const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form'), loads = e.loads;
  type(e, form.elements.to, to); submit(e, form);
  await e.until(() => e.loads > loads && /^Waiting/.test(pill(e)), 'the review after it was handed over');
}
async function answer(e, say) {
  e.click('[data-ue="answer"]'); e.d.querySelector(`.ue-sheet input[value="${say}"]`).click(); submit(e);
  await e.until(() => /^You /.test(pill(e)), 'that the answer is out');
}
const list = (e) => { e.click('[data-ue="since"]'); const out = [...e.d.querySelectorAll('.ue-changed li:not(.ue-kind)')].map((l) => l.querySelector('b').textContent + ' ' + l.querySelector('span').textContent); return out; };
/** The person who made it and the one who looks take turns at one computer: what matters is in the files. */
async function open(e, who) {
  await called(e, who); if (e.d.querySelector('[data-ue="home"]')) e.click('[data-ue="home"]');
  const row = await e.until(() => e.d.querySelector('#todo button, #handed button'), 'the list'); await e.until(() => new RegExp(who === 'Kim' ? 'Your turn|for you' : '.').test(row.textContent), 'the row');
  e.d.querySelector('#todo button, #handed button').click(); await e.until(() => pill(e), 'the review');
}
async function editor(name) {
  const e = new Editor(name);
  await e.py('from review_kit_core import team, session\nteam.EVERY = 0.2; session.SAME_EVERY = 0.2');
  return e;
}

test('round 2 says which values and files changed since the round that Kim answered', { skip, timeout: 90000 }, async () => {
  const e = await editor('since');
  await e.py('S["uses"] = {"/Game/FX/NS_Trail": ["/Game/FX/M_Glow"]}\nunreal.save(unreal.Material("/Game/FX/M_Glow", {"Glow": 1.0}))'); await called(e, 'Ada');
  await openEffect(e); await hand(e, 'Kim'); assert.equal(changed(e), '', 'nothing to compare with yet');
  await open(e, 'Kim'); assert.equal(changed(e), ''); await answer(e, 'changes-required');
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel'), 'the first page');
  await e.py('unreal.TRAIL.users["User.Width"] = 2.0; unreal.save(unreal.TRAIL); unreal.save(unreal.Material("/Game/FX/M_Glow", {"Glow": 2.0}))');
  await open(e, 'Ada'); await e.until(() => e.said.some((m) => m.is === 'say' && /Width is 2 now/.test(m.text)), 'the new value on the page'); await hand(e, 'Kim');
  assert.deepEqual(list(e), ['Width 2, was 3', 'NS_Trail was changed', 'M_Glow was changed'], 'the author sees what the reader will');
  e.click('.ue-cancel');
  await open(e, 'Kim'); await e.until(() => changed(e) === '3 changed', 'how much changed');
  assert.match(e.d.querySelector('.ue-since').title, /since round 1/);
  await answer(e, 'approved');
  // and once more after it was approved
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel'), 'the first page');
  await e.py('unreal.TRAIL.users["User.Width"] = 5.0; unreal.save(unreal.TRAIL)');
  await open(e, 'Ada'); await e.until(() => changed(e) === '2 changed', 'what changed since');
  assert.deepEqual(list(e), ['Width 5, was 2', 'NS_Trail was changed']);
  assert.match(e.d.querySelector('.ue-sheet').textContent, /What changed since it was approved/); e.click('.ue-cancel');
  // wider, it has more sparks: the next round says what that costs
  await hand(e, 'Kim'); await open(e, 'Kim'); await e.until(() => changed(e) === '3 changed', 'what changed since round 2');
  assert.deepEqual(list(e), ['Width 5, was 2', 'NS_Trail was changed', 'NS_Trail 92 particles on one frame, was 52']);
  assert.deepEqual([...e.d.querySelectorAll('.ue-changed .ue-kind')].map((x) => x.textContent), ['Values', 'Files', 'What it costs']);
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('a note marked High holds the approval back, and the author hears of one that has no answer', { skip, timeout: 90000 }, async () => {
  const e = await editor('high'); await called(e, 'Ada'); await openEffect(e); await hand(e, 'Kim'); await open(e, 'Kim');
  const mark = (priority) => e.w.ReviewKit.open({ format: 'betterartifacts.feedback/1.3', review: 'ns-trail', round: 1, reviewer: 'Kim', state: { v: 1, marks: [{ id: 'm1', kind: 'pin', opt: 'today', x: 300, y: 200, label: 'Too long here', t: 0.15, screen: 'side', color: '#ffb020', priority }] }, options: {} });
  await mark('high'); e.click('[data-ue="answer"]');
  const first = e.d.querySelector('.ue-say'); assert.equal(first.querySelector('input').disabled, true); assert.match(first.textContent, /Not while a note of yours is marked High/);
  e.click('.ue-cancel');
  await answer(e, 'changes-required');
  e.click('[data-ue="home"]'); await called(e, 'Ada');
  await e.until(() => /1 High note/.test(e.d.getElementById('todo')?.textContent), 'that one of them is High');
  await open(e, 'Ada'); e.click('[data-ue="hand"]');
  const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form'); assert.match(form.querySelector('.ue-warn').textContent, /A note marked High has no answer from you yet\. Kim: Too long here/);
  e.click('.ue-cancel');
  const doc = e.w.ReviewKit.feedback(); doc.team = [{ on: 'Kim:today#1', id: 'm1', replies: [{ text: 'Half as long now', at: '2026-12-31T10:00:00Z' }] }]; e.w.ReviewKit.feedback = () => doc;
  e.click('[data-ue="hand"]'); await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form again'); assert.ok(!/marked High/.test(e.d.querySelector('.ue-warn').textContent));
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('a level: what is new, gone, moved or something else, and the way to it', { skip, timeout: 90000 }, async () => {
  const e = await editor('since-level');
  await e.py(`S["selected_assets"] = []
from review_window import editor as E
def put(name, label, at, mesh="/Game/Props/SM_Crate"):
    a = unreal.StaticMeshActor(unreal.EDITOR, label); a.name_, a.at = name, unreal.Vector(*at)
    a.parts.append(unreal.StaticMeshComponent(a, unreal.ASSETS.get(mesh) or unreal.StaticMesh(mesh)))
    return a
unreal.PUT = {n: put(n, l, at) for n, l, at in (("Crate_1", "Crate", (0, 0, 0)), ("Lamp_1", "Lamp", (100, 0, 0)), ("Rock_1", "Rock", (300, 0, 0)), ("Still_1", "Still", (400, 0, 0)))}
review_window.open_window()`); await called(e, 'Ada');
  await e.until(() => e.d.getElementById('sel') && !e.d.getElementById('sel').disabled, 'the first page'); e.click('#sel');
  await e.until(() => e.d.querySelector('[data-ue="hand"]') && /viewport/i.test(e.bar), 'the review of the level'); await hand(e, 'Kim');
  await open(e, 'Kim'); await answer(e, 'changes-required');
  await e.py(`unreal.PUT["Crate_1"].at = unreal.Vector(0, 50, 0); unreal.PUT["Crate_1"].turn = unreal.Rotator(yaw=90)
unreal.EDITOR.actors.remove(unreal.PUT["Lamp_1"]); put("Barrel_1", "Barrel", (7, 0, 0))
unreal.PUT["Rock_1"].parts[0].props["static_mesh"] = unreal.StaticMesh("/Game/Props/SM_Boulder")`);
  await open(e, 'Ada'); await hand(e, 'Kim');
  await open(e, 'Kim'); await e.until(() => changed(e) === '4 changed', 'how much changed');
  assert.deepEqual(list(e).sort(), ['Barrel is new', 'Crate moved, turned', 'Lamp is gone', 'Rock is SM_Boulder, was SM_Crate']);
  const rows = [...e.d.querySelectorAll('.ue-changed li')]; assert.equal(rows.find((r) => /Lamp/.test(r.textContent)).querySelector('button'), null, 'there is nothing to go to');
  rows.find((r) => /Barrel/.test(r.textContent)).querySelector('button').click();
  await e.until(async () => (await e.py('out = [a.label for a in S["selected_actors"]]'))[0] === 'Barrel', 'the barrel is selected');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('a world that is loaded in parts: Unreal\'s own list says it, also for what is not loaded', { skip, timeout: 30000 }, async () => {
  const e = await editor('since-parts');
  const out = await e.py(`from review_window import editor as E
from review_kit_core import since
D = unreal.ActorDesc
S["parts"] = [D("Tree_1", "Tree", unreal.StaticMeshActor, (0, 0, 0), (10, 10, 40), "/Game/None"), D("Hut_1", "Hut", unreal.Actor, (0, 0, 0), (100, 100, 40), "/Game/None")]
was = since.clean({"level": E.standing()})
S["parts"] = [D("Tree_1", "Tree", unreal.StaticMeshActor, (5, 0, 0), (15, 10, 40), "/Game/None"), D("Hut_1", "Hut", unreal.Actor, (0, 0, 0), (100, 100, 40), "/Game/None")]
out = [[c["what"], c["text"]] for c in since.between(was, since.clean({"level": E.standing()}))]`);
  assert.deepEqual(out, [['Tree', 'moved']]);
  // what was placed and not saved yet isn't in that list
  assert.deepEqual(await e.py(`now = E.standing()
a = unreal.StaticMeshActor(unreal.EDITOR); a.set_actor_label("Bench"); a.parts.append(unreal.StaticMeshComponent(a, unreal.StaticMesh("/Game/SM_Bench")))
unreal.EDITOR.actors.append(a) if a not in unreal.EDITOR.actors else None
out = [[c["what"], c["text"]] for c in since.between(since.clean({"level": now}), since.clean({"level": E.standing()}))]`), [['Bench', 'is new']]);
  // nor where one stands that was moved and not saved yet
  assert.deepEqual(await e.py(`now = E.standing()
S["parts"].append(D(E.in_level(a).split(".")[-1], "Bench", unreal.StaticMeshActor, (-50, -50, 0), (50, 50, 100), "/Game/None"))
kept = E.standing(); a.at = unreal.Vector(300, 0, 0); S["dirty_maps"] = [a.get_outermost().get_path_name()]
out = [[c["what"], c["text"]] for c in since.between(since.clean({"level": kept}), since.clean({"level": E.standing()}))]`), [['Bench', 'moved']]);
  await e.end();
});

test('a level with more things than can be written down: what changed is told all the same, and nothing else', { skip, timeout: 90000 }, async () => {
  const e = await editor('since-crowd');
  await e.py(`S["selected_assets"] = []
mesh = unreal.StaticMesh("/Game/Props/SM_Rock")
def put(name, at):
    a = unreal.StaticMeshActor(unreal.EDITOR, name.replace("_", " ")); a.name_, a.at = name, unreal.Vector(*at); a.parts.append(unreal.StaticMeshComponent(a, mesh)); return a
unreal.PUT = [put("Rock_%d" % n, (n, 0, 0)) for n in range(6000)]
review_window.open_window()`); await called(e, 'Ada');
  await e.until(() => e.d.getElementById('sel') && !e.d.getElementById('sel').disabled, 'the first page'); e.click('#sel');
  await e.until(() => e.d.querySelector('[data-ue="hand"]') && /viewport/i.test(e.bar), 'the review of the level'); await hand(e, 'Kim');
  const facts = async () => e.py(`import glob, json, os
at = sorted(glob.glob(os.path.join(team.place(), "*", "*.facts.json")))[-1]; x = json.load(open(at)); out = [len(x["crowd"]), len(x["level"]), os.path.getsize(at) < 200000]`);
  assert.deepEqual(await facts(), [6000 * 32, 0, true], 'some letters for each');
  await open(e, 'Kim'); await answer(e, 'changes-required');
  await e.py('unreal.EDITOR.actors.remove(unreal.PUT[5]); unreal.PUT[7].at = unreal.Vector(7, 50, 0); put("Barrel_1", (7, 0, 0))');
  await open(e, 'Ada'); await hand(e, 'Kim');
  await open(e, 'Kim'); await e.until(() => changed(e) === '3 changed', 'how much changed');
  assert.deepEqual(list(e), ['Rock 7 moved', 'Barrel 1 is new', '1 thing is gone']);
  assert.deepEqual(e.pageErrors, []); await e.end();
});
