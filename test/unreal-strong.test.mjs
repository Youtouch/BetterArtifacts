// What a big team does to the review window: hundreds of reviews, a server that is slow or away, a mistake somewhere in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, EFFECT, Editor, openEffect, sleep, slide, stopAt } from './py/window/editor.mjs';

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
  await e.py('S["slow"] = 0.15; team.SHELF.times.clear()');
  assert.ok(await longest() < 0.1, 'no turn waits for the server'); // one answer takes longer than that; a slow machine doesn't
  // it hangs
  await e.py('S["slow"] = 2.5; team.SLOW = 0.4; team.SHELF.times.clear()');
  await e.until(() => !e.d.getElementById('away').hidden, 'a word about it');
  assert.equal(rows(e).length, 40, 'they are still there');
  assert.ok(await longest() < 0.1);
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

test('somebody saves an asset while a review tries values in it: it is noticed, and what was there is put back on their word', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-save');
  await e.py(EFFECT + 'unreal.save(unreal.DATA)'); await openEffect(e);
  await e.py('s = W.session; s.on_setup({"frames": 30, "fps": 60, "path": None, "cameras": s.setup["cameras"], "values": s.setup["values"] + [{"name": "/Game/Weapons/DA_Trail.Speed", "min": 100, "max": 900}]})');
  await e.until(() => /Live/.test(e.bar) && e.w.ReviewKit.versions()[0].tokens.speed === 400, 'the speed on the page');
  const file = () => e.py('out = open(unreal.SystemLibrary.get_system_path(unreal.DATA)).read()'), now = () => e.py('out = unreal.DATA.props["speed"]');
  slide(e, 'speed', 250); await e.until(async () => (await now()) === 250, 'the value tried');
  // their own change, not saved yet
  await e.py('unreal.DATA.set_editor_property("brightness", 5)');
  await e.until(() => e.said.some((m) => /DA_Trail has changes that nobody saved.*Speed: 250, was 400/.test(m.text || '')), 'a word before it is too late');
  await e.py('S["answers"].append(unreal.AppReturnType.YES); unreal.save(unreal.DATA)');
  assert.match(await file(), /'speed', '250/, 'the save took it along');
  await e.until(() => e.said.some((m) => /DA_Trail is as it was, and saved/.test(m.text || '')), 'it back');
  assert.match(await e.py('out = S["asked"][-1]'), /DA_Trail was saved while this review tries values in it[^]*Speed: 250, was 400/);
  assert.match(await file(), /'brightness', '5'\), \('speed', '400/); assert.deepEqual(await e.py('out = sorted(S["dirty"])'), []);
  assert.equal(await now(), 250, 'the review goes on with it');
  // and with a no they stay, also after the review
  await e.py('S["answers"].append(unreal.AppReturnType.NO)\nunreal.save(unreal.DATA)');
  await e.until(() => e.said.some((m) => /They stay in DA_Trail/.test(m.text || '')), 'a no');
  await e.py('review_window.close_review()');
  assert.equal(await now(), 250, 'the project has it now, so closing takes nothing back');
  await e.end();
});

test('sixty reviews on one computer: found by name, removed with an undo, and no pictures left behind', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-many'), at = (...p) => join(e.project, 'Saved/ReviewKit/window', ...p);
  await openEffect(e); await stopAt(e, 4);
  await e.until(() => existsSync(at()) && readdirSync(at()).some((d) => existsSync(at(d, 'shots')) && readdirSync(at(d, 'shots')).length), 'its pictures');
  const id = readdirSync(at()).find((d) => existsSync(at(d, 'shots')));
  await e.py(`
import json, os
from review_kit_core import setup as ST
for n in range(60):
    s = ST.new_setup("effect", "/Game/FX/NS_%d" % n, "Trail %d" % n); d = os.path.join(${JSON.stringify(at())}, "trail-%d" % n); os.makedirs(d); json.dump(s, open(os.path.join(d, "setup.json"), "w"))`);
  e.click('[data-ue="home"]');
  const list = () => [...e.d.querySelectorAll('#list li b')].map((b) => b.textContent);
  await e.until(() => e.d.getElementById('list') && list().length === 12, 'the newest twelve');
  await e.until(() => !readdirSync(at(id, 'shots')).length, 'closing a review takes away the pictures that are drawn again anyway');
  assert.match(e.d.getElementById('all').textContent, /Show all 61/);
  const find = e.d.getElementById('findown'); find.value = 'trail 41'; find.dispatchEvent(new e.w.Event('input'));
  assert.deepEqual(list(), ['Trail 41']);
  e.click('#list .x');
  await e.until(() => /Trail 41 is off this computer/.test(e.d.getElementById('say').textContent) && !list().length, 'it gone');
  assert.ok(!existsSync(at('trail-41')));
  e.click('#say button');
  await e.until(() => list().join() === 'Trail 41', 'it back');
  e.click('#list .x'); await e.until(() => existsSync(at('removed', 'trail-41')), 'gone again');
  await e.py('W.tidied = False; W.home()');
  await e.until(() => !existsSync(at('removed')), 'gone for good with the next start');
  await e.end();
});

test('an editor that is slow to answer: the page goes back to the quick way of talking once it does', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-slow');
  await e.py('S["selected_assets"] = []\nreview_window.open_window()');
  await sleep(2800); // the editor is busy opening the project; the page tries its address meanwhile
  assert.match(e.w.location.hash, /^#rkw=/);
  await e.until(() => /None yet/.test(e.d.getElementById('none')?.textContent), 'the first page');
  assert.equal(e.w.RKLink.slow(), false);
  e.w.RKLink.tell('name', { name: 'Kim' });
  await e.until(() => /You are Kim/.test(e.d.getElementById('who').textContent) || e.d.getElementById('me').value === 'Kim' || e.said.some((m) => m.me === 'Kim'), 'what the page says after that');
  await e.end();
});

test('who approved: an answer has the account it came from, and an approval from the author\'s own account says so', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-who');
  await e.py(HANDED + `
S["user"] = "ada.ng"
hand("mine", "Trail", to="Sam")
def says(who, user):
    S["user"] = user
    team.SHELF.add("mine", "answer", who, {}, round=1, verdict="approved", notes=0, mark="a")
    from review_kit_core.rounds import signed
    i = team.SHELF.items["mine"]; return [i["words"], signed(i)]
`);
  assert.deepEqual(await e.py('out = [says("Sam", "ada.ng"), says("Sam", "srivera")]'), [['Approved by Sam, on Kim\'s own account', 'Sam (ada.ng)'], ['Approved by Sam', 'Sam (srivera)']]);
  await e.end();
});

test('the words are for colleagues: no agent where people review with people, and what waits for you comes first', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-words');
  await openEffect(e);
  const said = () => e.d.querySelector('.rk-panel, [role="tabpanel"]')?.textContent || e.d.body.textContent;
  await e.until(() => /Send asks who it is for/.test(said()), 'who it goes to');
  assert.doesNotMatch(said(), /Your decision/, 'nobody decides about their own work');
  assert.match(said(), /Send asks who it is for: a colleague, or nobody yet/);
  assert.doesNotMatch(said().replace(/See the text that is sent[^]*/, ''), /agent|Send my setup|paste in a chat/i);
  assert.equal(e.w.ReviewKit.feedback().setup, undefined);
  const words = e.d.querySelector('.rk-pbody textarea'); words.value = 'Too thin'; words.dispatchEvent(new e.w.Event('input', { bubbles: true })); words.dispatchEvent(new e.w.Event('change', { bubbles: true }));
  e.click('[data-act="send"]'); (await e.until(() => e.d.querySelector('.ue-sheet .ue-file'), 'who it is for')).click();
  await e.until(() => /Hand it over/.test(e.d.querySelector('.ue-sheet h2')?.textContent), 'the form for a colleague');
  e.click('.ue-sheet .ue-cancel');
  await e.py(HANDED + 'hand("one", "A trail", to="Sam Rivera")');
  e.click('[data-ue="home"]');
  await e.until(() => e.d.getElementById('todo')?.children.length && rows(e).includes('A trail'), 'what waits');
  assert.equal(e.d.getElementById('start').previousElementSibling.id, 'team');
  await e.end();
});

test('a long day: a picture that is not on the disk any more is taken again', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-long');
  await openEffect(e); await stopAt(e, 2); await e.until(() => e.shows('shooter')?.effects[0]?.frame === 2, 'frame 2');
  const lost = [];
  e.w.Image = class { set src(v) { this._s = v; if (lost.length < 1) { lost.push(v); this.gone = true; setTimeout(() => this.onerror(), 0); } } get src() { return this._s; } get complete() { return true; } get naturalWidth() { return this.gone ? 0 : 1280; } get naturalHeight() { return 720; } };
  await stopAt(e, 5);
  await e.until(() => e.shows('shooter')?.effects[0]?.frame === 5, 'frame 5, from a new picture');
  assert.equal(lost.length, 1);
  await e.end();
});

test('the first page beside a running game: thousands of effects in the level take a small part of its time', { skip, timeout: 60000 }, async () => {
  const e = new Editor('strong-game');
  const [busy, all, n] = await e.py(`
import time
from review_window import game
class One:
    def is_active(self):
        end = time.perf_counter() + 0.00002
        while time.perf_counter() < end: pass
        return False
unreal.ObjectIterator, was = (lambda kind: [One()] * 200), unreal.ObjectIterator
w, looks, spent, start = game.Heard([]), 0, 0.0, time.perf_counter()
while time.perf_counter() - start < 1.0:
    t = time.perf_counter(); w.new(); took = time.perf_counter() - t; spent += took; looks += took > 0.001; time.sleep(0.002)
unreal.ObjectIterator = was
out = [spent, time.perf_counter() - start, looks]`);
  assert.ok(busy / all < 0.12 && n >= 2, `${busy} of ${all}, ${n} looks`);
  await e.end();
});
