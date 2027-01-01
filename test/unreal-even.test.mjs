// In even light (engines/unreal/review_window/room.py, on_even in engines/window/review_kit_core/session.py): a model in a closed room of its
// own, under three skies that are the same on every computer. Each is one more camera of the review.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, stopAt } from './py/window/editor.mjs';

const ours = (e) => e.py('out = sorted(str(a.label) for a in unreal.EDITOR.actors if str(a.label).startswith("Review"))');
const tab = (e, name) => [...e.d.querySelectorAll('[data-screenpick]')].find((x) => x.textContent === name);
const again = async (e, f, what) => { const n = e.loads; await f(); await e.until(() => e.loads > n && e.bar && !/Connecting/.test(e.bar), what, 20000); };

test('a model in even light: three skies from the same side, nowhere near the level, and nothing of it is left', { skip, timeout: 120000 }, async () => {
  const e = new Editor('even'); await e.py('c = unreal.StaticMesh("/Game/Props/SM_Crate", middle=(0, 0, 50))\nS["selected_assets"] = [c]; S["exact"] = False\nreview_window.open_window()');
  await e.until(() => e.d.getElementById('sel') && !e.d.getElementById('sel').disabled, 'the first page'); e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review', 20000); await stopAt(e, 9); assert.equal((await e.until(() => e.shows('front'), 'its picture')).even, undefined, 'the level has its own light');
  const before = await ours(e), [cam, was] = await e.py('c = W.session.setup["cameras"][0]; out = [c["view"], {k: W.session.setup[k] for k in ("at", "turn")}]');
  assert.equal([...e.d.querySelectorAll('.ue-menu b')].filter((b) => b.textContent === 'In even light').length, 1);
  await again(e, () => e.click('[data-ue="even"]'), 'the page with the skies');
  for (const name of ['Clear sky', 'Cloudy', 'Overcast']) assert.ok(tab(e, name), name); assert.equal(tab(e, 'Clear sky').getAttribute('aria-pressed'), 'true');
  await e.until(() => e.shows('clear-sky')?.even === 0.27, 'a picture under the clear sky'); assert.ok(e.shows('clear-sky').things.some((t) => !t.hidden && t.at[2] < -100000), 'of the model there');
  const cams = await e.py('out = W.session.setup["cameras"][-3:]');
  for (const c of cams) { assert.ok(c.stand.at[2] < -100000, 'far below the level'); assert.ok(Math.abs(c.view.turn[1]) < 0.01, 'the camera looks north'); const far = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), round = (x) => Math.round(((x % 360) + 360) % 360);
    assert.ok(Math.abs(far(c.view.at, c.stand.at) - far(cam.at, was.at)) < 0.01, 'from as far away'); assert.equal(round(c.view.turn[1] - c.stand.turn[1]), round(cam.turn[1] - was.turn[1]), 'and from the same side'); }
  assert.deepEqual(await e.py('out = [sorted({str(getattr(c, "channels", None)) for a in unreal.EDITOR.actors if str(a.label).startswith("Review") and a.at.z < -100000 for c in a.parts if isinstance(c, (unreal.PrimitiveComponent, unreal.LightComponent))}), sorted({str(getattr(c, "channels", None)) for a in unreal.EDITOR.actors if a.at.z > -100000 for c in a.parts if isinstance(c, unreal.PrimitiveComponent)})]'), [['[False, True, False]'], ['None']], 'the lights of the level are not its');
  tab(e, 'Overcast').click(); await e.until(() => e.shows('overcast')?.even === 2.4, 'and under the overcast one');
  await e.py('W.session.stage.look(None)'); tab(e, 'All').click(); await stopAt(e, 5); await e.until(() => e.shows('overcast')?.frame !== 9 && e.shows('overcast')?.even === 2.4, 'with all in sight, where the viewport goes through none of them');
  const sky = (e) => e.py('p = W.session.stage.eye.actor.camera_component.props["post_process_settings"].props; out = p["ambient_cubemap_intensity"] if p["override_auto_exposure_method"] else None');
  tab(e, 'Clear sky').click(); await e.until(async () => await sky(e) === 0.27, 'back');
  tab(e, [...e.d.querySelectorAll('[data-screenpick]')][0].textContent).click(); await e.until(async () => await sky(e) === null, 'the level has its own light again');
  // pressed again, it goes there; in another level it is the same place
  const n = (await e.py('out = len(W.session.setup["cameras"])')); await again(e, () => e.click('[data-ue="even"]'), 'there again'); assert.equal(await e.py('out = len(W.session.setup["cameras"])'), n);
  const there = await e.py('import copy, json\nfrom review_kit_core import team, setup as S\ns = S.from_other(json.loads(json.dumps(S.for_others(W.session.setup, W.session.stage.view_of))))\nteam.here(s, "/Game/Maps/Elsewhere")\nout = s["cameras"][-3:]');
  assert.deepEqual(there.map((c) => [c.stand, c.view.at]), cams.map((c) => [c.stand, c.view.at]));
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('list'), 'the first page'); assert.deepEqual(await ours(e), []); assert.ok(before.length);
  assert.equal(await e.py('out = unreal.STATE["exact"]'), false, 'the viewport is as the person had it');
  assert.deepEqual(e.pageErrors, []); await e.end();
});
