// The review window for Unreal with what is not in the level: sounds as waveforms and textures as pictures. The real pages
// and the real Python, with a stand-in for the `unreal` module under them (test/py/window/unreal.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skip, Editor, slide } from './py/window/editor.mjs';

const open = async (e, name, python) => {
  await e.py(python + '\nreview_window.open_window()');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'what is selected on the first page');
  e.click('#sel');
  await e.until(() => /From the project/.test(e.bar), 'the review page');
};
const config = (e) => JSON.parse(e.d.getElementById('rk-config').textContent);
/** What is in a .wav of the page: [seconds, loudest sample from 0 to 1]. */
function heard(src) {
  const b = Buffer.from(src.split(',')[1], 'base64'), channels = b.readUInt16LE(22), rate = b.readUInt32LE(24);
  let most = 0; for (let i = 44; i + 1 < b.length; i += 2) most = Math.max(most, Math.abs(b.readInt16LE(i)));
  return [(b.length - 44) / 2 / channels / rate, most / 32767];
}
const near = (a, b, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const plain = (x) => JSON.parse(JSON.stringify(x));

test('a sound: its own recording, with the volume and pitch it has in the project', { skip, timeout: 60000 }, async () => {
  const e = new Editor('sound');
  await open(e, 'S_Shot', 'S["selected_assets"] = [unreal.SoundWave("/Game/Audio/S_Shot", volume=0.5, seconds=0.8, tone=0.9)]');
  const c = config(e), v = e.w.ReviewKit.versions()[0];
  assert.deepEqual([c.title, c.panels[0].sound, Object.keys(c.data.sounds), c.fps], ['S_Shot', 'snd', ['today'], undefined]);
  const [long, loud] = heard(c.data.sounds.today); near(long, 0.8); near(loud, 0.9);
  assert.deepEqual([v.tokens['snd-sound'], v.tokens['snd-gain'], v.tokens['snd-rate']], ['today', -6, 1]);
  assert.match(v.summary, /0\.80 s, mono, 8 kHz/);
  assert.ok(e.d.querySelector('.rk-sound canvas'), 'a waveform');
  assert.equal(e.d.querySelector('.ue-cam'), null);
  assert.deepEqual(await e.py('out = [len(unreal.EDITOR.actors), sorted(unreal.STATE["dirty"])]'), [0, []]); // nothing in the level, nothing to save
  // louder and higher, into the asset
  slide(e, 'snd-gain', -12); slide(e, 'snd-rate', 1.5);
  await e.py('S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => /is in the project/.test(JSON.stringify(e.said)), 'it is written');
  const [asked, volume, pitch] = await e.py('a = unreal.ASSETS["/Game/Audio/S_Shot"]; out = [S["asked"][-1], a.props["volume"], a.props["pitch"]]');
  near(volume, 0.2512, 0.001); assert.equal(pitch, 1.5); assert.match(JSON.stringify(asked), /Volume.*Pitch/s);
  // one page for others, with the sound in it
  e.click('[data-ue="share"]');
  const name = await e.until(() => e.files().find((f) => /^s-shot-r1\.html$/.test(f)), 'the page for others');
  const html = readFileSync(join(e.project, 'ReviewKit', name), 'utf8');
  assert.match(html, /"today": ?"data:audio\/wav;base64,/); assert.match(html, /window\.RK_WINDOW=\{[^<]*"live": ?false/);
  // changed in the project while the review was closed: opened again, it starts with what the project has
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel'), 'the first page');
  await e.py('unreal.ASSETS["/Game/Audio/S_Shot"].props["volume"] = 1.0'); e.click('#list button');
  await e.until(() => /From the project/.test(e.bar), 'the review again'); assert.equal(e.w.ReviewKit.versions()[0].tokens['snd-gain'], 0);
  assert.deepEqual(e.pageErrors, []);
  await e.end();
});

test('a MetaSound: it is played once to record it, and again with other values', { skip, timeout: 60000 }, async () => {
  const e = new Editor('metasound');
  await open(e, 'MS_Hum', 'S["selected_assets"] = [unreal.MetaSoundSource("/Game/Audio/MS_Hum", {"Level": 0.8, "Steps": 3, "Fire": None}, volume=0.7, seconds=0.4, tone=0.5)]');
  await e.until(() => e.d.getElementById('rk-config') && heard(config(e).data.sounds.today)[1] > 0.1, 'the recording is in the page');
  const [long, loud] = heard(config(e).data.sounds.today);
  near(long, 0.4, 0.08); near(loud, 0.4); // not with the asset's own volume in it: the page adds that
  assert.deepEqual(await e.py('a = unreal.ASSETS["/Game/Audio/MS_Hum"]; out = [a.props["volume"], unreal.MISC.props["bEnableRealTimeAudio"], [v["name"] for v in W.session.setup["values"]]]'), [0.7, false, ['Sound.Volume', 'Sound.Pitch', 'Sound.Level', 'Sound.Steps']]);
  // Unreal before 5.8 has the same values under other names, and gives them back with whether it worked
  assert.deepEqual(await e.py('A = unreal.MetasoundFrontendLiteralBlueprintAccess; new = [(n, A.__dict__[n]) for n in list(vars(A)) if n.startswith("get_meta_sound_literal_as_")]; [delattr(A, n) for n, f in new]; sound = W.session.stage.source; unreal.ASSETS["/Game/Audio/MS_Hum"].inputs.update(On=True, Off=False); out = [sound.read("Sound." + n) for n in ("Level", "Steps", "On", "Off", "Fire")]; [setattr(A, n, f) for n, f in new]; [unreal.ASSETS["/Game/Audio/MS_Hum"].inputs.pop(n) for n in ("On", "Off")]'),
    [['float', 0.8], ['int', 3], ['bool', true], ['bool', false], null]);
  const names = []; e.w.ReviewKit.sound = ((was) => (name, src) => { if (src) names.push([name, src]); was(name, src); })(e.w.ReviewKit.sound);
  slide(e, 'level', 0.2);
  await e.until(() => /Not recorded with these values|Playing MS_Hum/.test(e.bar), 'the page says so');
  const m = await e.until(() => e.said.find((x) => x.is === 'heard'), 'a new recording');
  await e.w.eval(readFileSync(join(e.file, '..', m.src), 'utf8')); // jsdom loads no scripts
  near(heard(names[0][1])[1], 0.1);
  assert.deepEqual(await e.py('out = unreal.ASSETS["/Game/Audio/MS_Hum"].inputs'), { Level: 0.8, Steps: 3, Fire: null }); // nothing before Apply
  await e.py('S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => /is in the project/.test(JSON.stringify(e.said)), 'it is written');
  assert.deepEqual(await e.py('out = unreal.ASSETS["/Game/Audio/MS_Hum"].inputs'), { Level: 0.2, Steps: 3, Fire: null });
  await e.end();
});

test('two sounds side by side, one of them a cue, and a sound that is silent says so', { skip, timeout: 60000 }, async () => {
  const e = new Editor('sounds');
  await open(e, 'S_Shot_A and SC_Shot', 'S["selected_assets"] = [unreal.SoundWave("/Game/Audio/S_Shot_A", tone=0.9), unreal.SoundCue("/Game/Audio/SC_Shot", volume=0.5, seconds=0.3, tone=0.6)]');
  await e.until(() => e.d.getElementById('rk-config') && heard(config(e).data.sounds['sc-shot'])[1] > 0.1, 'the cue is recorded');
  assert.deepEqual(plain(e.w.ReviewKit.versions().map((v) => [v.label, v.tokens['snd-sound'], v.tokens['snd-gain']])), [['S_Shot_A', 's-shot-a', 0], ['SC_Shot', 'sc-shot', -6]]);
  assert.match(e.d.body.textContent, /Which of these sounds fits best/);
  assert.equal(await e.py('out = unreal.ASSETS["/Game/Audio/SC_Shot"].props["volume_multiplier"]'), 0.5);
  await e.py('S["selected_assets"] = [unreal.SoundCue("/Game/Audio/SC_Nothing", seconds=0.2, tone=0.0)]');
  e.click('[data-ue="home"]');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review SC_Nothing', 'the first page');
  e.click('#sel');
  await e.until(() => /nothing was heard/.test(JSON.stringify(e.said)), 'the page says it was silent');
  await e.end();
});

test('textures: one, two compared, and many on one sheet', { skip, timeout: 60000 }, async () => {
  const e = new Editor('textures');
  await open(e, 'T_Rust', 'S["selected_assets"] = [unreal.Texture2D("/Game/Tex/T_Rust", 64, 32)]');
  let c = config(e);
  assert.deepEqual([c.stage.width, c.stage.height, c.options[0].tokens.shot], [1600, 800, 'media/today.png']);
  assert.match(c.options[0].summary, /64 by 32, default compression/);
  assert.equal(e.d.querySelector('[data-ue="apply"]'), null); assert.equal(e.d.querySelector('.rk-transport').hidden, true, 'nothing to play in a picture');
  // it was brought in again while it is under review
  await e.py('unreal.EditorAssetLibrary.save_loaded_assets if False else unreal.save(unreal.ASSETS["/Game/Tex/T_Rust"]); W.session.marked = 0');
  await e.until(() => e.py('out = W.session.mark is not None'), 'the file is known');
  const loads = e.loads;
  await e.py('import os, time\na = unreal.ASSETS["/Game/Tex/T_Rust"]; a.size = (128, 128); a.props["srgb"] = False; unreal.save(a)\np = os.path.join(unreal.PROJECT, "Content/Tex/T_Rust.uasset"); os.utime(p, (time.time() + 5,) * 2); W.session.marked = 0');
  await e.until(() => e.loads > loads && config(e).stage.height === 1600, 'the new one is on the page');
  e.click('[data-ue="home"]');
  await e.py('S["selected_assets"] = [unreal.Texture2D("/Game/Tex/T_%s" % n, 32, 32) for n in "AB"]');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review T_A and T_B', 'two of them');
  e.click('#sel');
  await e.until(() => /From the project/.test(e.bar) && config(e).options.length === 2, 'both on the page');
  assert.deepEqual(plain(config(e).options.map((o) => o.tokens.shot)), ['media/t-a.png', 'media/t-b.png']);
  e.click('[data-ue="home"]');
  await e.py('S["selected_assets"] = [unreal.Texture2D("/Game/Icons/T_Icon%d" % n, 32, 32) for n in range(9)]');
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review 9 textures', 'nine of them');
  assert.equal(e.d.getElementById('sel').textContent, 'Review them');
  e.click('#sel');
  await e.until(() => /From the project/.test(e.bar) && config(e).set, 'one sheet');
  c = config(e);
  assert.deepEqual([c.set.items.length, c.set.items[3].label, c.set.items[3].file, c.set.items[3].size], [9, 'T_Icon3', '/Game/Icons/T_Icon3', [32, 32]]);
  e.click('[data-ue="share"]');
  const name = await e.until(() => e.files().find((f) => /textures-r1\.html$/.test(f)), 'the page for others');
  assert.equal(readFileSync(join(e.project, 'ReviewKit', name), 'utf8').match(/data:image\/png;base64/g).length, 9);
  assert.deepEqual(e.pageErrors, []);
  await e.end();
});
