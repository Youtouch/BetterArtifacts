// See it here too (on_place in engines/window/review_kit_core/session.py): the same effect in several places of the level, in the light there.
// Each place is one more camera of the review, so notes, pictures and a hand over have it like any other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, openEffect, slide, stopAt } from './py/window/editor.mjs';

const stand = (e, at, yaw) => e.py(`unreal.UnrealEditorSubsystem.view = (unreal.Vector(*${JSON.stringify(at)}), unreal.Rotator(pitch=0, yaw=${yaw}, roll=0))`);
const again = async (e, f, what) => { const n = e.loads; await f(); await e.until(() => e.loads > n && e.bar && !/Connecting/.test(e.bar), what, 20000); };
const last = (e) => e.py('import glob, json, os\nall_ = sorted(glob.glob(os.path.join(W.session.dir, "shots", "*.png")))\nraw = open(all_[-1], "rb").read() if all_ else b"{}"\nout = json.loads(raw[raw.index(b"{"):])');
const shown = (e) => e.py('out = [[round(x) for x in c.get_world_location().list()] + [int(round(c.age * 60))] for c in unreal.EDITOR.effects if not c.dead and c.active and not getattr(c, "hidden", False) and not getattr(c.outer, "hidden", False)]');
const pick = (e, name) => [...e.d.querySelectorAll('[data-screenpick]')].find((x) => x.textContent === name).click();
const tabs = (e) => [...e.d.querySelectorAll('[data-screenpick]')].map((x) => x.textContent);

test('an effect in two places: the same frame from the same side in each, with notes of its own, and none is left in the level', { skip, timeout: 120000 }, async () => {
  const e = new Editor('places'); await openEffect(e); await stopAt(e, 20);
  const first = (await e.until(async () => { const s = await shown(e); return s.length && s[0][3] === 20 && s; }, 'the first place'))[0], side = tabs(e)[0];
  const cam = await e.py('c = W.session.setup["cameras"][0]; out = {"id": c["id"], "at": c["view"]["at"], "turn": c["view"]["turn"]}'), was = await e.py('out = {k: W.session.setup[k] for k in ("at", "turn")}');
  await stand(e, [5000, 0, 200], 90); await again(e, () => e.click('[data-ue="place"]'), 'the page with that place');
  assert.ok(tabs(e).includes(`${side} place 2`), tabs(e).join()); assert.equal([...e.d.querySelectorAll('[data-screenpick]')].find((x) => x.getAttribute('aria-pressed') === 'true').textContent, `${side} place 2`);
  const there = await e.until(async () => { const s = await shown(e); return s.length === first.length - 3 && s[0][0] !== first[0] && s[0][3] === 20 && s[0]; }, 'the second place, and only that, on the same frame');
  const far = Math.hypot(...cam.at.map((x, i) => x - was.at[i])); assert.deepEqual(there.slice(0, 3).map((x, i) => Math.abs(x - [5000, Math.max(300, far), 200][i]) < 1), [true, true, true], there.join());
  const now = await e.py('c = W.session.setup["cameras"][-1]; out = [c["view"], c["stand"]]');
  assert.ok(Math.abs(Math.hypot(...now[0].at.map((x, i) => x - now[1].at[i])) - far) < 0.01, 'from as far away');
  const round = (x) => Math.round(((x % 360) + 360) % 360); assert.equal(round(now[0].turn[1] - now[1].turn[1]), round(cam.turn[1] - was.turn[1]), 'and from the same side');
  await e.until(async () => (await last(e)).effects?.length === 1 && Math.abs((await last(e)).effects[0].at[0] - 5000) < 1, 'a picture of it there'); assert.equal((await last(e)).effects[0].frame, 20);
  // back and forth, stepping on between: each place shows the frame the page is on
  pick(e, side); await e.until(async () => JSON.stringify(await shown(e)) === JSON.stringify([first]), 'the first place again');
  await stopAt(e, 25); pick(e, `${side} place 2`); await e.until(async () => JSON.stringify(await shown(e)) === JSON.stringify([[...there.slice(0, 3), 25]]), 'frame 25 in the second');
  // all of them at once: each camera has the picture of its own place
  pick(e, 'All'); const at = async () => e.py('import json\nout = {}\nfor k, f in W.session.have.items():\n    raw = open(f, "rb").read(); got = json.loads(raw[raw.index(b"{"):]); out[str(k)] = [round(x["at"][0]) for x in got["effects"]] + [got["effects"][0]["frame"]]');
  await e.until(async () => { const got = Object.entries(await at()).filter(([, v]) => v.at(-1) === 25); return got.some(([, v]) => v[0] === there[0] && v.length === 2) && got.some(([, v]) => v[0] === first[0] && v.length === 2); }, 'frame 25 of both');
  assert.ok(Object.entries(await at()).every(([k, v]) => (v[0] === there[0]) === k.includes('place-2')), JSON.stringify(await at()));
  // a value that is tried is tried everywhere
  pick(e, side); slide(e, Object.keys(e.w.ReviewKit.versions()[0].tokens).find((k) => /width/i.test(k)), 9);
  const width = (x) => async () => { const s = await e.py('out = [[round(c.get_world_location().list()[0]), c.values.get("User.Width")] for c in unreal.EDITOR.effects if not c.dead and c.active and not getattr(c, "hidden", False) and not getattr(c.outer, "hidden", False)]'); return s.length === 1 && s[0][0] === x && s[0][1] === 9; };
  await e.until(width(first[0]), 'the value in the first place'); pick(e, `${side} place 2`); await e.until(width(there[0]), 'and in the second');
  // it goes along to somebody else, and there are so many places at most
  const sent = await e.py('from review_kit_core import setup as S\nimport json\ns = S.from_other(json.loads(json.dumps(S.for_others(W.session.setup, W.session.stage.view_of))))\nout = [c.get("stand") for c in s["cameras"]]');
  assert.deepEqual(sent.at(-1), now[1]); assert.equal(sent[0], null);
  // in a level that hasn't these places it is in one, and each camera still looks at it from where it did
  const [spot, cams] = await e.py('import copy\nfrom review_kit_core import team\ns = copy.deepcopy(W.session.setup)\nteam.here(s, "/Game/Maps/Elsewhere")\nout = [s["at"], [c for c in s["cameras"]]]');
  assert.ok(cams.every((c) => !c.stand)); assert.deepEqual(cams.map((c) => c.id), (await e.py('out = [c["id"] for c in W.session.setup["cameras"]]')));
  assert.ok(Math.hypot(...cams.at(-1).view.at.map((x, i) => x - cams[0].view.at[i])) < 0.1, 'the two that were alike are alike'); assert.ok(Math.abs(Math.hypot(...cams[0].view.at.map((x, i) => x - spot[i])) - far) < 0.01);
  for (let i = 2; i < 6; i++) { await stand(e, [5000 * i, 0, 200], 90); await again(e, () => e.click('[data-ue="place"]'), `place ${i + 1}`); }
  await stand(e, [90000, 0, 200], 90); e.click('[data-ue="place"]'); await e.until(() => e.said.some((m) => /^It stands in 6 places already\./.test(m.text || '')), 'that it is enough');
  // closing leaves nothing
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('list'), 'the first page'); assert.deepEqual(await e.py('out = [a.label for a in unreal.EDITOR.actors if str(a.label).startswith("Review")]'), []);
  assert.deepEqual(e.pageErrors, []); await e.end();
});
