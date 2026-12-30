// What a big team does to the review window: hundreds of reviews, a server that is slow or away, a mistake somewhere in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { skip, EFFECT, Editor, openEffect } from './py/window/editor.mjs';

const HANDED = `
import json, os, time
from review_kit_core import setup as ST, team
def hand(id_, name, to="Sam"):
    team.SHELF.add(id_, "handed", "Kim", {".setup.json": json.dumps(ST.new_setup("effect", "/Game/FX/NS_Trail", name))}, to=[to], round=1, note="", name=name, source="effect", asset="/Game/FX/NS_Trail", level="", mark="a")
`;
const rows = (e) => [...e.d.querySelectorAll('#todo b, #handed b')].map((b) => b.textContent);
const shared = (e, name) => { const to = join(e.project, '..', name); mkdirSync(join(e.project, 'ReviewKit'), { recursive: true }); writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ team: to })); mkdirSync(to, { recursive: true }); return to; };

test('what is selected is told without loading it, however much it is', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-pick');
  await e.py('S["selected_assets"] = [unreal.Texture2D("/Game/Icons/T_Icon%d" % n, 32, 32) for n in range(400)]\nreview_window.open_window()');
  await e.until(() => /textures/.test(e.d.getElementById('sel-name')?.textContent), 'them on the first page');
  assert.equal(await e.py('out = S.get("loaded", 0)'), 0, 'none was loaded');
  // a class that only the project has is met by loading one of its kind, once
  await e.py('class WeaponData(unreal.DataAsset): pass\nS["selected_assets"] = [WeaponData("/Game/Data/DA_%d" % n) for n in range(50)]');
  await e.until(() => /DA_0 and 49 more/.test(e.d.getElementById('sel-name')?.textContent), 'the data assets');
  assert.equal(await e.py('out = S["loaded"]'), 1);
  await e.end();
});

test('a server that is slow, then hangs, then is away: the editor never waits, and what was there stays', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-server'), to = shared(e, 'reviews');
  await e.py(HANDED + `
from review_kit_core.together import LIVE
LIVE.called("Sam"); team.EVERY = 0.2
for n in range(40): hand("r-%d" % n, "Trail %d" % n)
team.SHELF.__init__()
real = os.listdir
def slow(at):
    if "reviews" in str(at): time.sleep(S.get("slow", 0.02))
    return real(at)
team.os.listdir = slow
review_window.open_window()`);
  await e.until(() => rows(e).length === 40, 'all of them');
  const longest = () => e.py(`
most = 0
for _ in range(60):
    began = time.monotonic(); W.tick(); most = max(most, time.monotonic() - began); time.sleep(0.002)
out = most`);
  await e.py('team.SHELF.times.clear()');
  assert.ok(await longest() < 0.02, 'no turn waits for the server');
  // it hangs
  await e.py('S["slow"] = 2.5; team.SLOW = 0.4; team.SHELF.times.clear()');
  await e.until(() => !e.d.getElementById('away').hidden, 'a word about it');
  assert.equal(rows(e).length, 40, 'they are still there');
  assert.ok(await longest() < 0.02);
  await e.py('S["slow"] = 0');
  await e.until(() => e.d.getElementById('away').hidden, 'it answers again');
  // it is away, and comes back with one more
  renameSync(to, to + ' away');
  await e.until(() => !e.d.getElementById('away').hidden, 'a word about it');
  assert.equal(rows(e).length, 40);
  renameSync(to + ' away', to);
  await e.until(() => e.d.getElementById('away').hidden, 'it is back');
  await e.py('team.os.listdir = real; hand("new", "New one")');
  await e.until(() => rows(e).includes('New one'), 'the new one');
  await e.end();
});

test('a mistake somewhere: it is said, the review goes on, and only what keeps failing is closed', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-error');
  await openEffect(e);
  // the stand-in's log is emptied of the errors that belong here
  const fails = (n) => e.py(`
t = W.session.tick; left = [${n}]
def bad():
    if left[0]:
        left[0] -= 1
        raise RuntimeError("no such thing")
    t()
W.session.tick = bad
for _ in range(400):
    unreal.engine_tick(); __import__("time").sleep(0.01)
unreal.LOG[:] = [m for m in unreal.LOG if "no such thing" not in m]`);
  await fails(2);
  await e.until(() => e.said.some((m) => /Something went wrong here: no such thing\. The review goes on/.test(m.text || '')), 'a word about it');
  assert.match(e.bar, /Live/);
  await fails(100);
  await e.until(() => e.d.getElementById('sel') && e.said.some((m) => /closed because this kept going wrong: no such thing/.test(m.text || '')), 'the first page, and why');
  assert.ok(/NS_Trail/.test(e.d.getElementById('list').textContent), 'the review is in the list');
  await e.end();
});
