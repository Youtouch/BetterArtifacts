// Any moment of the running game as a review, not only an effect that starts (engines/window/review_kit_core/moment.py): a whole
// editor with a server and two clients, with the stand-in for the `unreal` module under it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, stopAt } from './py/window/editor.mjs';

const said = (e, re) => e.said.some((m) => re.test(m.text || ''));
const GAME = 'unreal.WORLDS[:] = [unreal.World("/Game/Maps/UEDPIE_0_L_Arena", "server"), unreal.World("/Game/Maps/UEDPIE_1_L_Arena", "client"), unreal.World("/Game/Maps/UEDPIE_2_L_Arena", "client")]\nfor w in unreal.WORLDS[1:]: w.player.pawn.at = unreal.Vector(1000, 0, 90)';

test('a moment of the game: the person goes back in, and three seconds later every screen is caught, and a camera that goes along', { skip, timeout: 90000 }, async () => {
  const e = new Editor('moment'); await e.py('S["selected_assets"] = []\nfrom review_kit_core import moment; moment.BEFORE = 0.6\nreview_window.open_window()');
  await e.until(() => /None yet/.test(e.d.getElementById('none')?.textContent), 'the first page');
  assert.equal(e.d.getElementById('moment').textContent, 'Play and catch a moment');
  e.click('#moment'); await e.until(async () => (await e.py('out = S["play"]')) === 'asked', 'the game asked to start');
  await e.py(GAME); await e.until(() => e.d.getElementById('moment').textContent === 'Catch it now', 'that the person says when');
  assert.match(e.d.getElementById('game-text').textContent, /Go to the moment you want to show, then press Catch it now/);
  assert.equal(await e.py('out = W.session.catcher'), null, 'nothing is caught before that');
  e.click('#moment'); await e.until(() => /Go back into the game: it is caught in 1/.test(e.d.getElementById('game-text').textContent), 'how long it takes');
  await e.until(() => e.py('c = W.session.catcher; out = bool(c and c.frame > 5)'), 'the first frames'); await e.py('for w in unreal.WORLDS[1:]: w.player.pawn.at = unreal.Vector(1200, 0, 190)'); // it jumps
  await e.until(() => /Shots from the game/.test(e.bar), 'the review', 30000);
  assert.deepEqual(await e.py('s = W.session.setup; out = [s["source"], s["name"], s["frames"], s["moment"], [c["name"] for c in s["cameras"]], s["values"]]'), ['game', 'L_Arena', 60, 1, ['Client 1', 'Client 2', 'Side', 'Front'], []]);
  assert.match(e.d.body.textContent, /Is this how the game should play here\?/);
  e.click('[data-screenpick="side"]'); await stopAt(e, 1); const a = await e.until(() => e.shows('side'), 'the first moments'); await stopAt(e, 40);
  const b = await e.until(() => { const s = e.shows('side'); return s && JSON.stringify(s.at) !== JSON.stringify(a.at) && s; }, 'the same camera, further on');
  assert.deepEqual(b.at.map((x, i) => Math.round(x - a.at[i])), [200, 0, 100], 'it went along');
  assert.equal(await e.py('out = len([o for o in unreal.OBJECTS if isinstance(o, unreal.RenderTarget) and not o.dead])'), 0);
  // the same moment again, after somebody changed something
  await e.py('W.session.on_setup({"frames": 60, "fps": 60, "path": None, "cameras": W.session.setup["cameras"], "values": []})'); await e.until(() => /Shots from the game/.test(e.bar), 'the page again');
  assert.equal(e.d.querySelector('[data-ue="catch"]').textContent, 'Catch it again'); e.click('[data-ue="catch"]');
  await e.until(() => e.said.some((m) => m.is === 'count' && m.left === 1), 'the count'); await e.until(async () => (await e.py('out = len(W.session.setup["shots"])')) === 2 && /Shots from the game/.test(e.bar), 'the second one', 30000);
  assert.deepEqual(await e.py('out = [s["label"] for s in W.session.setup["shots"]]'), ['Shot 1', 'Shot 2']);
  assert.deepEqual(e.pageErrors, []); assert.ok(!said(e, /could not/)); await e.end();
});

test('a player who joins the server late gets another world for it: the shot is caught there', { skip, timeout: 30000 }, async () => {
  const e = new Editor('late'); await e.py(`${GAME}
import os
from review_window import game
CLOCK = game.Catch(game.worlds(), None, os.path.join(unreal.Paths.project_saved_dir(), "late"), 3, 60, (64, 36))
CLOCK.tick()
gone = unreal.WORLDS[1]; gone.dead = True
unreal.WORLDS[1] = unreal.World("/Game/Maps/UEDPIE_1_L_Arena2", "client")
CLOCK.tick()
unreal.fire(unreal.WORLDS[1], unreal.NiagaraSystem("/Game/FX/NS_Late", {"User.Width": 2.0}))`);
  await e.py('for _ in range(200):\n    if CLOCK.done: break\n    CLOCK.tick(); unreal.world_tick(0.01) if hasattr(unreal, "world_tick") else unreal.engine_tick()\nout = 1');
  assert.deepEqual(await e.py('out = [CLOCK.state, CLOCK.found, CLOCK.frame, all(v["world"] is not gone for v in CLOCK.views)]'), ['done', '/Game/FX/NS_Late', 3, true]);
  // and one who gets it while the pictures are taken: half a shot is none, the next one is whole
  await e.py(`CLOCK.forget()
CLOCK = game.Catch(game.worlds(), None, os.path.join(unreal.Paths.project_saved_dir(), "late2"), 3, 60, (64, 36))
CLOCK.tick()
unreal.fire(unreal.WORLDS[1], unreal.NiagaraSystem("/Game/FX/NS_Half", {"User.Width": 2.0}))
for _ in range(60):
    CLOCK.tick(); unreal.engine_tick()
    if CLOCK.frame: break
HALF = [CLOCK.frame, CLOCK.found]
gone = unreal.WORLDS[2]; gone.dead = True
unreal.WORLDS[2] = unreal.World("/Game/Maps/UEDPIE_2_L_Arena2", "client")
CLOCK.tick(); HALF += [CLOCK.state, CLOCK.lost, len(CLOCK.files), unreal.WORLDS[0].settings.props["max_undilated_frame_time"]]
unreal.fire(unreal.WORLDS[1], unreal.NiagaraSystem("/Game/FX/NS_Whole", {"User.Width": 2.0}))
for _ in range(200):
    if CLOCK.done: break
    CLOCK.tick(); unreal.engine_tick()`);
  assert.deepEqual(await e.py('out = HALF'), [1, '/Game/FX/NS_Half', 'waiting', 1, 0, 0.4], 'the games go on, and it waits');
  assert.deepEqual(await e.py('out = [CLOCK.state, CLOCK.found, CLOCK.frame, len({k.rsplit("-", 1)[0] for k in CLOCK.files}) * 3 == len(CLOCK.files)]'), ['done', '/Game/FX/NS_Whole', 3, true]);
  await e.py('CLOCK.forget()'); await e.end();
});
