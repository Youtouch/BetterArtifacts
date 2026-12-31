// A look that is kept while the work goes on (engines/window/review_kit_core/kept.py): before and after of the same asset, and
// a review that shows a colleague what nobody submitted yet. Whole editors, with the stand-in for the `unreal` module under them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, EFFECT, Editor, Browser, openEffect, slide, stopAt, frameNow } from './py/window/editor.mjs';

const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e, form = e.d.querySelector('.ue-sheet form')) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const said = (e, re) => e.said.some((m) => m.is === 'say' && re.test(m.text));
const pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
const row = (e, list, re) => [...e.d.querySelectorAll(`#${list} button`)].find((b) => re.test(b.textContent));
const labels = (e) => [...e.w.ReviewKit.versions().map((v) => v.label)];
const quick = 'W_ = None\nfrom review_kit_core import team, session\nteam.EVERY = session.SAME_EVERY = 0.2\n';
const short = 'W.session.on_setup({"frames": 4, "fps": 60, "path": None, "cameras": [dict(c, on=c["id"] in ("side", "shooter")) for c in W.session.setup["cameras"]], "values": W.session.setup["values"]})';
const again = async (e, f, what) => { const n = e.loads; await f(); await e.until(() => e.loads > n && e.bar && !/Connecting/.test(e.bar), what, 20000); };
async function approve(e) {
  e.click('[data-ue="answer"]'); const says = e.d.querySelector('.ue-sheet form'); says.querySelector('input[value="approved"]').checked = true; submit(e, says);
  await e.until(() => /^You approved/.test(pill(e)), 'the answer');
}
async function start(name) {
  const e = new Editor(name); await e.py(quick); await openEffect(e);
  await again(e, () => e.py(short), 'a short one, so the test is');
  return e;
}

test('before and after: a look is kept as pictures, the asset changes, and both are there on the same frame', { skip, timeout: 90000 }, async () => {
  const e = await start('keep');
  await stopAt(e, 2); e.click('[data-screenpick="side"]');
  await again(e, () => e.click('[data-ue="look"]'), 'the page with the kept one');
  assert.deepEqual([frameNow(e), e.w.ReviewKit.playing(), e.d.querySelector('[data-screenpick="side"]').getAttribute('aria-pressed')], [2, false, 'true'], 'on the same frame and camera as before');
  assert.match(labels(e).join(), /^Today,Kept \d\d:\d\d$/);
  await e.until(() => said(e, /^Kept \d\d:\d\d stays as it is\. Go on working/), 'what to do next');
  assert.deepEqual(await e.py('x = W.session.setup["shots"][0]; out = [x["id"], x["frames"], len(x["files"]), x["tokens"]["width"]]'), ['kept-1', 4, 8, 3]);
  // somebody works on it, and saves
  await again(e, () => e.py('unreal.TRAIL.users["User.Width"] = 9.0; unreal.save(unreal.TRAIL)'), 'the one of now');
  await e.until(() => said(e, /NS_Trail was changed in the project: Width is 9 now\./), 'what changed');
  assert.deepEqual([...e.w.ReviewKit.versions().map((v) => v.tokens.width)], [9, 3]);
  assert.equal(frameNow(e), 2);
  const now = await e.until(() => e.shows('side'), 'how it is now'); assert.equal(now.effects[0].values['User.Width'], 9);
  e.w.ReviewKit.show('kept-1');
  const was = await e.until(() => { const s = e.shows('side'); return s?.effects[0].values['User.Width'] === 3 && s; }, 'how it was');
  assert.equal(was.effects[0].frame, now.effects[0].frame, 'on the same frame');
  assert.match(e.bar, /Kept as it was: only pictures/);
  await e.until(async () => await e.py('out = W.session.now["values"]["width"] if not W.session.job else None') === 9, 'that the viewport stays with the one of now');
  // its values don't change
  slide(e, 'width', 5);
  await e.until(() => /kept as it was: try values on another version/.test(e.d.body.textContent), 'that it is a picture');
  e.w.ReviewKit.reset('kept-1');
  // the values of then can go back into the asset, and the question says what doesn't
  await e.py('S["asked"].clear()');
  e.w.ReviewKit.show('kept-1'); e.click('[data-ue="apply"]');
  const asked = (await e.until(async () => { const x = await e.py('out = S["asked"]'); return x.length && x; }, 'the question'))[0];
  assert.match(asked, /Width: 3, was 9/); assert.match(asked, /Only its values: anything else that changed since stays as it is now\./);
  // a page for others has both, and only the one of now is drawn again
  e.click('[data-ue="share"]');
  await e.until(() => e.said.some((m) => m.is === 'capture' && m.done), 'the page', 20000);
  const page = readFileSync(join(e.project, 'ReviewKit/ns-trail-r1.html'), 'utf8'), data = JSON.parse(/window\.RK_WINDOW=(.*?);<\/script>/.exec(page)[1]);
  assert.equal(Object.keys(data.shots).filter((k) => /-kept-1-/.test(k)).length, 8); assert.equal(Object.keys(data.shots).filter((k) => /-today-/.test(k)).length, 8);
  assert.equal(data.versions.find((v) => v.id === 'kept-1').kept, true);
  // and it can go
  e.click('[data-ue="settings"]'); const form = await e.until(() => e.d.querySelector('.ue-looks'), 'the form');
  assert.match(form.textContent, /How it was on \d+ \w+ \d{4} at/); form.querySelector('input[type=checkbox]').checked = false;
  await again(e, () => submit(e), 'the page without it');
  assert.deepEqual(labels(e), ['Today']); assert.deepEqual(e.pageErrors, []);
  await e.end();
});

test('asking about work that nobody has yet: the colleague sees its pictures, and approves those', { skip, timeout: 90000 }, async () => {
  const a = await start('keep-ask'), b = new Editor('keep-ask-lead'), depot = `\nS["depot"] = ${JSON.stringify(join(a.project, '..', 'depot-keep'))}\n`;
  await b.py(quick + depot + 'from review_kit_core.together import LIVE; LIVE.called("Kim"); S["user"] = "kim.lee"'); await a.py(depot + 'S["dirty"].add("/Game/FX/NS_Trail")');
  await a.until(() => a.d.documentElement.classList.contains('ue-dirty'), 'that it has changes nobody saved');
  assert.ok(said(a, /NS_Trail has changes that nobody saved\. New picture shows them\./));
  a.click('[data-ue="hand"]');
  const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form');
  assert.match(form.textContent, /NS_Trail has changes that nobody saved\. Send pictures along, or save first/);
  assert.match(form.textContent, /Send 8 pictures along, so they see yours, also where they don't have it yet/);
  const f = form.elements; assert.ok(f.along.checked); f.along.click(); assert.ok(form.querySelector('.ue-main').disabled); f.along.click(); assert.ok(!form.querySelector('.ue-main').disabled);
  type(a, f.to, 'Kim, Sam'); type(a, f.note, 'Too bright?'); type(a, f.me, 'Ada');
  await again(a, () => submit(a, form), 'the review after it was handed over');
  await a.until(() => pill(a) === 'Waiting for Kim and Sam', 'where it stands');
  assert.deepEqual(labels(a), ['Today', 'Round 1']);
  // the lead has nothing of it in the project
  await b.py('team.get_latest(); review_window.open_window()');
  (await b.until(() => row(b, 'todo', /NS_Trail/), 'it in the list')).click();
  await b.until(() => pill(b) === 'From Ada', 'the review');
  await b.until(() => said(b, /These are the pictures that Ada sent along: NS_Trail isn't in your project\./), 'whose pictures');
  assert.deepEqual(labels(b), ['Round 1']);
  await stopAt(b, 3); b.click('[data-screenpick="side"]');
  assert.equal((await b.until(() => b.shows('side'), 'the picture')).effects[0].frame, 3);
  assert.deepEqual(await b.py('out = [a.label for a in unreal.EDITOR.actors]'), [], 'nothing stands in the level');
  for (const no of ['look', 'fresh', 'apply', 'catch', 'settings']) assert.equal(b.d.querySelector(`[data-ue="${no}"]`), null, no);
  await approve(b);
  // with another version of it, theirs comes first and yours is there to compare
  const c = new Editor('keep-ask-sam'); await c.py(quick + depot + EFFECT + 'S["selected_assets"] = []\nunreal.TRAIL.users["User.Width"] = 8.0\nLIVE = __import__("review_kit_core.together").together.LIVE; LIVE.called("Sam"); S["user"] = "srivera"; team.get_latest(); review_window.open_window()');
  (await c.until(() => row(c, 'todo', /NS_Trail/), 'it in the list')).click();
  await c.until(() => pill(c), 'the review');
  assert.equal(c.w.ReviewKit.versions().find((v) => v.shown).label, 'Round 1');
  assert.deepEqual(labels(c), ['Today', 'Round 1']);
  await approve(c);
  await a.py('team.get_latest()'); await a.until(() => pill(a) === 'Approved by Kim and Sam', 'the approval', 15000);
  a.click('[data-ue="line"]'); assert.match((await a.until(() => a.d.querySelector('.ue-sheet textarea'), 'the line')).value, /approved by Kim and Sam on .*, round 1, from pictures of unsaved work$/);
  assert.deepEqual([a.pageErrors, b.pageErrors, c.pageErrors], [[], [], []]);
  await a.end(); await b.end(); await c.end();
});

const config = (e) => JSON.parse(e.d.getElementById('rk-config').textContent);
const select = async (e, python, name) => { await e.py(quick + python + '\nreview_window.open_window()'); await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'it on the first page'); e.click('#sel'); };

test('a texture and a sound: the file from before is kept, also a recording with values you tried', { skip, timeout: 90000 }, async () => {
  const e = new Editor('keep-files'); await select(e, 'T = unreal.Texture2D("/Game/Tex/T_Rust", 64, 32); unreal.save(T); S["selected_assets"] = [T]', 'T_Rust');
  await e.until(() => /From the project/.test(e.bar), 'the texture'); await e.until(() => e.py('out = W.session.mark is not None'), 'the file is known');
  await again(e, () => e.click('[data-ue="look"]'), 'the kept one');
  await again(e, () => e.py('import os, time\nT.size = (128, 128); T.props["srgb"] = False; unreal.save(T)\np = os.path.join(unreal.PROJECT, "Content/Tex/T_Rust.uasset"); os.utime(p, (time.time() + 5,) * 2)'), 'the new one');
  const shots = [...config(e).options.map((o) => o.tokens.shot)]; assert.deepEqual(shots, ['media/today.png', 'kept-1/media-000.png']);
  const bytes = (f) => readFileSync(join(e.file, '..', f)).toString('base64'); assert.notEqual(bytes(shots[0]), bytes(shots[1]));
  assert.equal(config(e).stage.height, 1600, 'the page has the form of the new one');
  e.click('[data-ue="home"]');
  await select(e, 'S["selected_assets"] = [unreal.MetaSoundSource("/Game/Audio/MS_Hum", {"Level": 0.8}, volume=0.7, seconds=0.4, tone=0.5)]', 'MS_Hum');
  await e.until(() => /From the project/.test(e.bar) && config(e).data && config(e).data.sounds.today.length > 3000, 'the recording');
  slide(e, 'level', 0.2); const m = await e.until(() => e.said.find((x) => x.is === 'heard'), 'the one with other values');
  await e.w.eval(readFileSync(join(e.file, '..', m.src), 'utf8')); // jsdom loads no scripts
  e.d.querySelector('script[src*="values-"]')?.onload(); await e.until(() => !/Not recorded/.test(e.bar), 'it on the page');
  await again(e, () => e.click('[data-ue="look"]'), 'the kept sound');
  const c = config(e); assert.deepEqual([...c.options.map((o) => [o.tokens['snd-sound'], o.tokens.level])], [['today', undefined], ['kept-1', 0.2]]);
  assert.ok(c.data.sounds['kept-1'].startsWith('data:audio/wav')); assert.notEqual(c.data.sounds['kept-1'], c.data.sounds.today);
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('a look of one of two assets, kept, and a guest in a browser sees it too', { skip, timeout: 90000 }, async () => {
  const e = new Editor('keep-two');
  await select(e, `BASE = unreal.Material("/Game/M/M_Master", {"Roughness": 0.4})
OLD = unreal.MaterialInstanceConstant("/Game/M/MI_Old", BASE, {"Roughness": 0.2}); NEW = unreal.MaterialInstanceConstant("/Game/M/MI_New", BASE, {"Roughness": 0.8})
for a in (BASE, OLD, NEW): unreal.save(a)
S["selected_assets"] = [NEW, OLD]`, 'MI_New and MI_Old');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
  await again(e, () => e.py(short.replace('("side", "shooter")', '("ball",)').replace('"frames": 4', '"frames": 1')), 'one camera, one frame');
  e.w.ReviewKit.show('mi-old');
  await again(e, () => e.click('[data-ue="look"]'), 'the kept one');
  assert.match(labels(e).join(), /^MI_New,MI_Old,Kept \d\d:\d\d · MI_Old$/); assert.equal(e.w.ReviewKit.versions().find((v) => v.shown).id, 'mi-old');
  assert.equal(await e.py('out = W.session.setup["shots"][0]["of"]'), 'mi-old');
  await e.until(async () => (await e.py('out = W.session.seen_once')) === true, 'a look at the files');
  await again(e, () => e.py('OLD.users["Roughness"] = 0.6; unreal.save(OLD)'), 'the new values');
  assert.deepEqual([...e.w.ReviewKit.versions().map((v) => v.tokens.roughness)], [0.8, 0.6, 0.2]);
  const rough = (x) => x.shows('ball')?.things.filter((t) => !t.hidden)[0].wears.Roughness;
  e.w.ReviewKit.show('mi-old'); await e.until(() => rough(e) === 0.6, 'the one of now');
  e.w.ReviewKit.show('kept-1'); await e.until(() => rough(e) === 0.2, 'the one of then');
  // someone without Unreal
  e.click('[data-ue="live"]'); const form = e.d.querySelector('.ue-sheet form'); type(e, form.elements.me, 'Ada'); submit(e, form);
  await e.until(() => e.d.querySelectorAll('.ue-sheet textarea').length === 2, 'a link'); const g = new Browser();
  let there = false; g.open(e.d.querySelectorAll('.ue-sheet textarea')[1].value.replace(/\/\/[\d.]+/, '//127.0.0.1')).then(() => { there = true; });
  await e.until(() => there, 'the door'); g.join('Kim');
  await e.until(() => g.w?.ReviewKit?.live?.().on, 'the guest is in', 15000);
  await e.until(() => g.w.ReviewKit.versions().find((v) => v.shown).id === 'kept-1' && rough(g) === 0.2, 'the same kept one', 15000);
  assert.deepEqual([e.pageErrors, g.pageErrors], [[], []]);
  g.close(); await e.end();
});
