// What an animation sets off: its effects stand on the bones, as old as they are on that frame, and everything is a mark on the timeline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, slide, stopAt } from './py/window/editor.mjs';

const MADE = `
M = unreal.SkeletalMesh("/Game/Chars/SK_Soldier", middle=(0, 0, 90), reach=(40, 40, 90))
A = unreal.AnimSequence("/Game/Chars/A_Fire", M, 45, 1.5)
T = unreal.NiagaraSystem("/Game/FX/NS_BulletTrail", {"User.Width": 3.0})
F = unreal.AnimNotify_PlayNiagaraEffect(A); F.props.update(template=T, socket_name="hand_rSocket", attached=False)
G = unreal.AnimNotifyState_TimedNiagaraEffect(A); G.props.update(template=T, socket_name="foot_l")
H = unreal.AnimNotify_PlaySound(A); H.props.update(sound=M)
E = unreal.AnimNotifyEvent
A.tracks = {"1": [E(F, 0.3, chance=0.5), E(H, 0.5)], "Feet": [E(G, 0.2, 0.4), E(unreal.AnimNotify(A), 1.0)]}
`;
const open = async (e, name, asset) => {
  await e.py(`${MADE}S["selected_assets"] = [${asset}]\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'what is selected on the first page');
  e.click('#sel'); await e.until(() => /Live in the viewport/.test(e.bar), 'the review page');
};
// [name, first frame, age in frames or null where it isn't seen, x in the body's own line, whether it ends: one that is remembered, as after a slow computer went past the frame, is only shown]
const effects = (e) => e.py(`
g = W.session.stage.source; out = []
for x in g.effects:
    on = x.actor and not (x.actor.hidden and (not x.twin or x.twin.hidden))
    c = (x.echo if x.recalled else x.parts)[0] if on else None
    a = x.twin if x.recalled else x.actor
    out.append([x.event.name, x.first, round(c.age * 30) if on else None, [round(p - q, 2) for p, q in zip(a.at.to_tuple(), g.at)] if on else None, bool(c and (x.recalled or c.fades is not None))])`);

test('an animation with a shot, a trail on a foot and a sound: each on its frame, on its bone', { skip, timeout: 60000 }, async () => {
  const e = new Editor('fired'); await open(e, 'A_Fire', 'A');
  const cfg = e.w.ReviewKit.config; assert.deepEqual([...cfg.moments].map((m) => m.label), ['NS_BulletTrail', 'NS_BulletTrail', 'SK_Soldier', 'AnimNotify']);
  assert.match(await e.py('out = W.session.setup["about"]'), /1\.50 s, 45 frames|46 frames/); assert.match(await e.py('out = W.session.setup["about"]'), /2 effects, 1 sound, 1 other moment$/);
  await stopAt(e, 3); await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 3, 'frame 3');
  assert.deepEqual((await effects(e)).map((x) => x[2]), [null, null], 'neither has come yet');
  await stopAt(e, 20); await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 20, 'frame 20');
  let [foot, shot] = await effects(e);
  assert.deepEqual(foot.slice(0, 3), ['Moment.NS_BulletTrail', 6, 14]); assert.equal(foot[4], true, 'it lasted 12 frames and makes nothing new');
  assert.deepEqual(shot.slice(0, 3), ['Moment.NS_BulletTrail 2', 9, 11]);
  const turn = await e.py('import math; t = math.radians(W.session.stage.source.turn[1]); out = [math.cos(t), math.sin(t)]');
  const along = (x) => Math.round((x[3][0] * turn[0] + x[3][1] * turn[1]) * 100) / 100, high = (x) => x[3][2];
  assert.equal(along(foot), 6.67, 'on the foot, where it is on frame 20'); assert.equal(along(shot), 3, 'where the hand was on frame 9'); assert.equal(high(shot), 100);
  // back to an earlier frame: as it was there, and Unreal plays what it remembers on its own thread until the review closes
  const threads = () => e.py('out = unreal.SystemLibrary.get_console_variable_int_value("fx.Niagara.SystemSimulation.AllowASyncSimCache")'); assert.equal(await threads(), 1);
  await stopAt(e, 10); await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 10, 'frame 10');
  [foot, shot] = await effects(e); assert.deepEqual([shot[2], along(foot)], [1, 3.33]); assert.equal(await threads(), 0);
  await e.until(() => /particle/.test(e.d.querySelector('.ue-cost')?.textContent), 'how many particles there are');
  assert.deepEqual(e.pageErrors, []);
  await e.py('review_window.close_review()'); assert.deepEqual(await e.py('out = [a.label for a in unreal.EDITOR.actors]'), []); assert.deepEqual(await e.py('out = sorted(S["dirty"])'), []);
  assert.equal(await threads(), 1, 'as it was');
  await e.py('unreal.SystemLibrary.execute_console_command(None, "fx.Niagara.SystemSimulation.AllowASyncSimCache 0"); review_window.open_review()'); // a studio that has it off keeps it off
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review again'); await stopAt(e, 20); await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 20, 'frame 20'); await stopAt(e, 10);
  await e.until(async () => (await e.py('out = W.session.stage.source.frame')) === 10, 'frame 10'); await e.py('review_window.close_review()'); assert.equal(await threads(), 0);
  await e.end();
});

test('the shot comes later: tried in the review, then put into the animation with everything beside it as it was', { skip, timeout: 60000 }, async () => {
  const e = new Editor('fired later'); await open(e, 'A_Fire', 'A');
  const values = await e.py('out = [[v["name"], v["value"], v["min"], v["max"], v["on"]] for v in W.session.setup["values"]]');
  assert.deepEqual(values.map((v) => v.slice(0, 4)), [['Moment.NS_BulletTrail', 6, 0, 45], ['Moment.NS_BulletTrail 2', 9, 0, 45], ['Moment.SK_Soldier', 15, 0, 45], ['Moment.AnimNotify', 30, 0, 45]]);
  assert.deepEqual(values.map((v) => v[4]), [true, true, true, false], 'what is seen or heard is ready to change');
  await stopAt(e, 20); slide(e, 'ns-bullet-trail-2', 15); await e.until(async () => (await effects(e))[1][1] === 15, 'it starts on frame 15'); assert.equal((await effects(e))[1][2], 5);
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), [], 'only in the review');
  await e.py('S["answers"] += [unreal.AppReturnType.YES] * 2; S["undone"] = (A.path,)'); const loads = e.loads; e.click('[data-ue="apply"]'); await e.until(async () => (await e.py('out = sorted(S["dirty"])')).length, 'the animation has it');
  assert.deepEqual(await e.py('out = {k: [[type(x.does).__name__, round(x.at, 3), x.long, x.chance] for x in v] for k, v in A.tracks.items()}'), {
    1: [['AnimNotify_PlayNiagaraEffect', 0.5, 0, 0.5], ['AnimNotify_PlaySound', 0.5, 0, 1]], Feet: [['AnimNotifyState_TimedNiagaraEffect', 0.2, 0.4, 1], ['AnimNotify', 1, 0, 1]] });
  await e.until(() => e.loads > loads && e.w.ReviewKit?.config?.moments?.[1].t > 0.5, 'the mark where it is now');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text)), 'that it is in'); assert.deepEqual(e.pageErrors, []); await e.end();
});

test('a montage: what the animation inside it sets off, when it does there, and Unreal is never asked for a montage\'s bones', { skip, timeout: 60000 }, async () => {
  const e = new Editor('fired montage'); await open(e, 'AM_Fire', 'unreal.AnimMontage("/Game/Chars/AM_Fire", M, [(A, 0.0, 0.0, 0.25, 1.0), (A, 0.25, 0.25, 1.5, 2.0)], 60, 2.0)');
  const at = await e.py('out = [[x.label, round(x.at, 3), x.whole] for x in W.session.stage.source.events]');
  assert.deepEqual(at, [['NS_BulletTrail', 0.2, false], ['NS_BulletTrail', 0.275, false], ['SK_Soldier', 0.375, false], ['AnimNotify', 0.625, false]]);
  assert.deepEqual(await e.py('out = [v["name"] for v in W.session.setup["values"]]'), [], 'it is changed in the animation it belongs to');
  await stopAt(e, 20); await e.until(async () => (await effects(e)).every((x) => x[2] !== null), 'both effects'); assert.deepEqual(e.pageErrors, []); await e.end();
});

test('its sound is heard when it plays past it, and not once the page is muted', { skip, timeout: 60000 }, async () => {
  const e = new Editor('fired sound'); await open(e, 'A_Fire', 'A');
  await e.py('H.props["sound"] = unreal.SoundWave("/Game/Sounds/SW_Shot"); S.pop("heard", None); unreal.MISC.props["bEnableRealTimeAudio"] = False\nreview_window.close_review(); review_window.open_window()');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review A_Fire', 'the first page'); e.click('#sel'); await e.until(() => /Live in the viewport/.test(e.bar), 'the review page');
  const mute = e.d.querySelector('[data-act="mute"]'); assert.ok(mute && !mute.hidden, 'a button that mutes it');
  if (!e.w.ReviewKit.playing()) e.click('[data-act="play"]');
  await e.until(async () => (await e.py('out = S["heard"][0].get_name() if S.get("heard") else None')) === 'SW_Shot', 'the sound'); assert.ok(await e.py('out = S["heard"][2]') > 0, 'the editor lets it be heard');
  mute.click(); await e.py('S.pop("heard")'); await e.py('S["passed"] = W.session.stage.source.frame'); await new Promise((r) => setTimeout(r, 2200));
  assert.equal(await e.py('out = bool(S.get("heard"))'), false, 'muted, though it came by again');
  await e.py('review_window.close_review()'); assert.equal(await e.py('out = unreal.MISC.props["bEnableRealTimeAudio"]'), false, 'the editor is silent again, as it was');
  assert.deepEqual(e.pageErrors, []); await e.end();
});
