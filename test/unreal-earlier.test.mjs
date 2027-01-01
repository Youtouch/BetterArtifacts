// An earlier version of an asset, from the project's source control, beside today's (engines/window/review_kit_core/earlier.py and kept.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { skip, EFFECT, Editor, openEffect, stopAt } from './py/window/editor.mjs';

const said = (e, re) => e.said.some((m) => re.test(m.text || ''));
const again = async (e, f, what) => { const n = e.loads; await f(); await e.until(() => e.loads > n && e.bar && !/Connecting/.test(e.bar), what, 20000); };
const short = 'W.session.on_setup({"frames": 3, "fps": 60, "path": None, "cameras": [dict(c, on=c["id"] == "side") for c in W.session.setup["cameras"]], "values": W.session.setup["values"]})';

async function withGit(name) {
  const e = new Editor(name), git = (...a) => execFileSync('git', ['-c', 'user.name=Kim', '-c', 'user.email=kim@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: e.project, encoding: 'utf8' });
  git('init', '-q');
  await e.py('S["provider"] = "Git LFS 2"');
  const submit = async (width, words) => { await e.py(`unreal.TRAIL.users["User.Width"] = ${width}; unreal.save(unreal.TRAIL)`); git('add', 'Content'); git('commit', '-q', '-m', words); };
  return { e, git, submit };
}

test('an earlier one comes beside today\'s, on the same frame, and today\'s stays as it is', { skip, timeout: 60000 }, async () => {
  const { e, submit } = await withGit('earlier');
  await openEffect(e);
  await again(e, () => e.py(short), 'a short one');
  await stopAt(e, 1);
  // never submitted: said, and nothing happens
  e.click('[data-ue="earlier"]');
  await e.until(() => said(e, /(was never saved, so there is no earlier one|It was never submitted)/), 'that there is none');
  await submit(2, 'First try\n\nmore words'); await submit(6, 'Wider, as Sam asked');
  await e.py('unreal.TRAIL.users["User.Width"] = 9.0; unreal.save(unreal.TRAIL)');
  const file = join(e.project, 'Content/FX/NS_Trail.uasset'), today = readFileSync(file, 'utf8');
  // Unreal's own window with what is different, which needs no pictures
  await e.until(() => e.w.ReviewKit.versions()[0].tokens.width === 9, 'the values of now', 20000);
  e.click('[data-ue="earlier"]'); await e.until(() => e.d.querySelectorAll('.ue-sheet .ue-two').length === 2, 'the list, with two buttons on each');
  e.d.querySelectorAll('.ue-sheet .ue-differ')[1].click();
  const [old, now, was] = await e.until(async () => (await e.py('out = S.get("compared", [])'))[0], 'Unreal\'s own window');
  assert.match(old, /^\/Temp\/ReviewKit\/earlier\/[0-9a-f]{12}\/NS_Trail$/); assert.equal(now, '/Game/FX/NS_Trail'); assert.match(was, /^[0-9a-f]{7,} by Kim$/);
  assert.equal(e.w.ReviewKit.versions().length, 1, 'and nothing was kept');
  await e.until(() => e.w.ReviewKit.versions()[0].tokens.width === 9, 'the one of now', 20000);
  e.click('[data-ue="earlier"]');
  await e.until(() => e.d.querySelectorAll('.ue-sheet .ue-file').length === 2, 'what Git has');
  assert.match(e.d.querySelector('.ue-sheet').textContent, /What Git LFS 2 has of it.*Wider, as Sam asked.*the last one submitted, [0-9a-f]{7,}, Kim.*First try/s);
  await again(e, () => e.d.querySelectorAll('.ue-sheet .ue-file')[1].click(), 'the page with the earlier one');
  const v = e.w.ReviewKit.versions();
  assert.deepEqual([...v].map((x) => x.tokens.width).join(), '9,2', 'with the values of then');
  assert.match(v[1].label, /^[0-9a-f]{7,} by Kim$/);
  await e.until(() => said(e, /by Kim is beside today's now, on the same frame and camera/), 'that it is there');
  e.w.ReviewKit.show(v[1].id);
  await e.until(() => e.shows('side')?.effects[0].values['User.Width'] === 2, 'a picture of the one of then');
  assert.equal(readFileSync(file, 'utf8'), today, 'the file in the project is the same');
  e.w.ReviewKit.show(v[0].id);
  await e.until(() => e.shows('side')?.effects[0].values['User.Width'] === 9, 'and of the one of now');
  assert.deepEqual(await e.py('out = [W.session.stage.source.path, W.session.guest is None]'), ['/Game/FX/NS_Trail', true], 'today\'s stands in the level again');
  // stopped halfway, or a file that Git can't give: today's is there all the same
  await e.until(() => e.bar && e.d.querySelector('[data-ue="earlier"]'), 'the bar');
  e.click('[data-ue="earlier"]');
  await e.until(() => e.d.querySelectorAll('.ue-sheet .ue-file').length === 2, 'the list again');
  e.d.querySelectorAll('.ue-sheet .ue-file')[0].click();
  await e.until(async () => await e.py('out = bool(W.session.guest and W.session.run)'), 'that it is being drawn');
  await assert.rejects(e.py('W.session.on_look({"versions": [{"id": "today2"}]})'), /Pictures are still being taken/);
  assert.deepEqual(await e.py('from review_kit_core.engine import ENGINE; out = ENGINE.control().not_submitted(["/Game/FX/NS_Trail"])'), [], 'what is in Git as it is here is nobody\'s change');
  await e.py('W.session.on_stop({})');
  await e.until(async () => await e.py('out = W.session.guest is None and W.session.stage.source.path == "/Game/FX/NS_Trail" and len(W.session.setup["shots"]) == 1'), 'today\'s again');
  await e.end();
});

test('values: an earlier one can\'t come beside today\'s, so each opens what is different; and who only looks can do that too', { skip, timeout: 60000 }, async () => {
  const { e, git } = await withGit('earlier-values');
  await e.py(EFFECT + 'unreal.save(unreal.DATA); S["selected_assets"] = [unreal.DATA]\nreview_window.open_review()'); git('add', 'Content'); git('commit', '-q', '-m', 'Slower trail');
  await e.until(() => e.d.querySelector('[data-ue="earlier"]'), 'the button', 20000);
  assert.match(e.d.querySelector('[data-ue="earlier"]').textContent, /what is different today/);
  e.click('[data-ue="earlier"]'); await e.until(() => e.d.querySelector('.ue-sheet .ue-file'), 'what Git has');
  assert.match(e.d.querySelector('.ue-sheet p').textContent, /Press one to see in Unreal what is different today/); assert.equal(e.d.querySelector('.ue-differ'), null);
  e.click('.ue-sheet .ue-file');
  assert.equal((await e.until(async () => (await e.py('out = S.get("compared", [])'))[0], 'Unreal\'s own window'))[1], '/Game/Weapons/DA_Trail');
  await e.until(() => said(e, /shows what is different, in a window of its own/), 'that it is there');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('Perforce is asked in its own words, and says why where it can\'t', { skip, timeout: 60000 }, async () => {
  const e = new Editor('earlier-p4');
  const out = await e.py(`import os, json
from review_kit_core import earlier
folder = unreal.PROJECT; file = os.path.join(folder, "Content", "FX", "NS_Trail.uasset"); os.makedirs(os.path.dirname(file), exist_ok=True); open(file, "w").write("x")
os.environ["P4_KEPT"] = os.path.join(folder, "kept.json"); os.environ["PATH"] = ${JSON.stringify(fileURLToPath(new URL('py/window/bin', import.meta.url)))} + os.pathsep + os.environ["PATH"]
json.dump({"FX/NS_Trail.uasset": [[812, "sam", "edit"], [700, "kim", "delete"], [640, "kim", "add"]]}, open(os.environ["P4_KEPT"], "w"))
got = earlier.history(file, folder, "Perforce", ["-p", "ssl:p4:1666"])
to = os.path.join(folder, "Saved", "ReviewKit", "earlier", "1", "NS_Trail.uasset")
ok = earlier.fetch(file, "1", to, folder, "Perforce", ["-p", "ssl:p4:1666"]); it = open(to).read()
bad = earlier.fetch(file, "77", to + "2", folder, "Perforce")
old = "//Game/main/FX/NS_Trail.uasset"; name = "//Game/main/FX/NS_Old%40.uasset"
json.dump({"FX/NS_Trail.uasset": [[812, "sam", "edit"], [640, "robot", "branch"]], "from": {"FX/NS_Trail.uasset": [[old, [[900, "robot", "integrate"], [630, "kim", "edit"], [620, "robot", "move/add"]]], [name, [[620, "robot", "move/delete"], [610, "ada", "add"]]]]}}, open(os.environ["P4_KEPT"], "w"))
streams = [[x["id"], x["name"], x["by"]] for x in earlier.history(file, folder, "Perforce")]
then = earlier.place("/Game/FX/NS_Trail.NS_Trail", name + "#1"); then_ok = earlier.fetch(file, name + "#1", to + "3", folder, "Perforce"); wild = [earlier.fetch(file, x, to + "4", folder, "Perforce") for x in ("//...#1", "//Game/main/FX/NS_Gone.uasset#1", "-x")]
os.remove(os.environ["P4_KEPT"])
more = [streams, then[0], len(then[1]), then_ok, wild]
out = [more, got, ok, it, bad, os.path.exists(to + "2"), earlier.history(file, folder, "Perforce"), earlier.history(file, folder, "None"), earlier.fetch(file, "1; rm", to, folder, "Git")]`);
  assert.deepEqual(out.shift(), [[['2', '#2', 'sam'], ['1', '#1', 'robot'], ['//Game/main/FX/NS_Trail.uasset#2', '#2, //Game/main', 'kim'], ['//Game/main/FX/NS_Old%40.uasset#1', '#1, NS_Old@', 'ada']],
    '/Game/FX/NS_Old@.NS_Old@', 12, '', ["it isn't there", "it isn't there any more", "it isn't there"]], 'what was made in another stream or under another name, without the copies');
  assert.deepEqual(out[0].map((x) => [x.id, x.name, x.by, x.when, x.words]), [['3', '#3', 'sam', '2026-12-30T10:00:00Z', 'user0 nobody'], ['1', '#1', 'kim', '2026-12-30T10:00:00Z', 'user0 nobody']], 'without the one where it was deleted');
  assert.deepEqual(out.slice(1), ['', 'NS_Trail.uasset#1', "it isn't there any more", false, null, null, 'it isn\'t there']);
  assert.ok(!existsSync(join(e.project, 'Saved/ReviewKit/earlier/1/NS_Trail.uasset.half')));
  await e.end();
});

test('going back to a frame of an effect shows the sparks where they were, and it goes on from there', { skip, timeout: 60000 }, async () => {
  const e = new Editor('dice');
  await openEffect(e);
  const seen = await e.py(`import json
source, out = W.session.stage.source, []
def now():
    seen = [a for a in (source.actor, source.twin) if a and not a.is_temporarily_hidden_in_editor()]
    part = (source.echo if source.recalled else source.parts)[0]
    assert len(seen) == 1 and part.active and part.outer is seen[0], [len(seen), part.active]
    return [int(round(part.age * 60)), part.dice]
for frame in (6, 20, 6, 1, 20, 21, 12, 30):
    source.go(frame, 60, {}, {}); out.append(now())
source.go(30, 60, {"User.Width": 7.0}, {"User.Width": "float"}); out.append(now())
S["no_cache"] = True
from review_window import editor; editor.SLOW = 0
source.go(30, 60, {"User.Width": 8.0}, {"User.Width": "float"}); source.go(4, 60, {"User.Width": 8.0}, {"User.Width": "float"}); out.append(now())`);
  assert.deepEqual(seen.map((x) => x[0]), [6, 20, 6, 1, 20, 21, 12, 30, 30, 4], 'each frame asked for');
  assert.equal(new Set(seen.slice(0, 8).map((x) => x[1])).size, 1, 'one throw of the dice for all of them');
  assert.notEqual(seen[8][1], seen[0][1], 'other values are another run');
  assert.notEqual(seen[9][1], seen[8][1], 'where Unreal remembers nothing, it starts again');
  await e.end();
});

test('an effect that runs before its programs are there is started again until they are, so that each frame is the right one', { skip, timeout: 60000 }, async () => {
  const e = new Editor('slow');
  await e.py('S["slow"] = {"/Game/FX/NS_Trail": 3}');
  await openEffect(e, /getting this effect ready|Live in the viewport/);
  await e.until(async () => await e.py('out = W.session.stage.source.keeps'), 'that it is remembered', 20000);
  await stopAt(e, 9);
  await e.until(() => e.shows('shooter')?.effects[0]?.frame === 9, 'a picture of frame 9, not of an earlier one');
  assert.ok(said(e, /Unreal is getting this effect ready/), 'and it is said meanwhile');
  assert.equal(await e.py('from review_window import editor; out = len(editor._slow)'), 0);
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('an effect that Unreal has not made ready: its own editor is opened for a moment, and closed again', { skip, timeout: 60000 }, async () => {
  const e = new Editor('asleep');
  await e.py('from review_window import editor; editor.SOON = 0.5\nS["asleep"] = ["/Game/FX/NS_Trail"]');
  await openEffect(e, /getting this effect ready|Live in the viewport/);
  await e.until(() => /Live in the viewport/.test(e.bar), 'that it plays', 20000);
  await stopAt(e, 6);
  await e.until(() => e.shows('shooter')?.effects[0]?.frame === 6, 'a picture of it');
  assert.deepEqual(await e.py('out = S["editors"]'), [['open', '/Game/FX/NS_Trail'], ['close', '/Game/FX/NS_Trail']], 'once');
  assert.ok(said(e, /Unreal is getting this effect ready/), 'and it is said meanwhile');
  assert.deepEqual(e.pageErrors, []); await e.end();
});
