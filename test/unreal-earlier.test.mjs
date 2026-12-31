// An earlier version of an asset, from the project's source control, beside today's (engines/window/review_kit_core/earlier.py and kept.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { skip, Editor, openEffect, stopAt } from './py/window/editor.mjs';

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
  await e.py('W.session.on_stop({})');
  await e.until(async () => await e.py('out = W.session.guest is None and W.session.stage.source.path == "/Game/FX/NS_Trail" and len(W.session.setup["shots"]) == 1'), 'today\'s again');
  await e.end();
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
os.remove(os.environ["P4_KEPT"])
out = [got, ok, it, bad, os.path.exists(to + "2"), earlier.history(file, folder, "Perforce"), earlier.history(file, folder, "None"), earlier.fetch(file, "1; rm", to, folder, "Git")]`);
  assert.deepEqual(out[0].map((x) => [x.id, x.name, x.by, x.when, x.words]), [['3', '#3', 'sam', '2026-12-30T10:00:00Z', 'user0 nobody'], ['1', '#1', 'kim', '2026-12-30T10:00:00Z', 'user0 nobody']], 'without the one where it was deleted');
  assert.deepEqual(out.slice(1), ['', 'NS_Trail.uasset#1', 'no such revision', false, null, null, 'it isn\'t there']);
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
source.go(30, 60, {"User.Width": 8.0}, {"User.Width": "float"}); source.go(4, 60, {"User.Width": 8.0}, {"User.Width": "float"}); out.append(now())`);
  assert.deepEqual(seen.map((x) => x[0]), [6, 20, 6, 1, 20, 21, 12, 30, 30, 4], 'each frame asked for');
  assert.equal(new Set(seen.slice(0, 8).map((x) => x[1])).size, 1, 'one throw of the dice for all of them');
  assert.notEqual(seen[8][1], seen[0][1], 'other values are another run');
  assert.notEqual(seen[9][1], seen[8][1], 'where Unreal remembers nothing, it starts again');
  await e.end();
});
