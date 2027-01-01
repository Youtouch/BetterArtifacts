// The review window for Unreal with gameplay data: a data asset, a data table and what a Blueprint starts with, changed while
// a server and clients run. The real pages and the real Python, with a stand-in for the `unreal` module under them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, slide } from './py/window/editor.mjs';

const PROJECT = `
class Rifle(unreal.DataAsset):
    """
    What a weapon does.

    **Editor Properties:** (see get_editor_property/set_editor_property)

    - \`\`damage\`\` (float):  [Read-Write] Taken from the target for each bullet that hits.
      More for the head.
    - \`\`magazine_size\`\` (int32):  [Read-Write]
    - \`\`automatic\`\` (bool):  [Read-Write] Fires for as long as the button is down
    - \`\`tracer_color\`\` (LinearColor):  [Read-Write]
    - \`\`recoil\`\` (Recoil):  [Read-Write]
    - \`\`mesh\`\` (StaticMesh):  [Read-Write]
    - \`\`shots_fired\`\` (int32):  [Read-Only]
    """
FireMode = unreal.enum("FireMode", "SEMI_AUTO", "BURST", "FULL_AUTO", "FIRE_MODE_MAX")
class Recoil(unreal.StructBase):
    """
    - \`\`up\`\` (float):  [Read-Write] Degrees for each shot
    - \`\`sideways\`\` (float):  [Read-Write]
    """
DA = Rifle("/Game/Weapons/DA_Rifle"); DA.props.update(damage=24.0, magazine_size=30, automatic=True, tracer_color=unreal.LinearColor(1, .5, 0, 1), recoil=Recoil(up=1.5, sideways=0.25), mesh=None, shots_fired=0)
DT = unreal.DataTable("/Game/Data/DT_Weapons", {"Rifle": {"Damage": 24.0, "Range": 80.0, "Ammo": 30, "Silent": False, "Sound": "/Game/S/Rifle"}, "Side arm": {"Damage": 12.0, "Range": 30.0, "Ammo": 12, "Silent": True, "Sound": "/Game/S/Pistol"}})
BP = unreal.Blueprint("/Game/Characters/BP_Hero").has({"Health": 100.0, "DashCount": 2, "OnDied": unreal.DelegateBase(), "Title": "Hero"}, {"max_walk_speed": 600.0, "jump_z_velocity": 420.0})
def play(*kinds):
    for i, k in enumerate(kinds): unreal.WORLDS.append(unreal.World("Game_%d" % i, k))
    return unreal.WORLDS
`;
async function open(e, python, name, button = '#sel') {
  await e.py(`${PROJECT}\n${python}\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'what is selected on the first page');
  e.click(button);
  await e.until(() => /The game has these values at once/.test(e.bar), 'the review page');
  assert.deepEqual(e.pageErrors, []);
}
const names = (e) => e.py('out = [[v["name"], v["kind"], v["value"], v["on"]] for v in W.session.setup["values"]]');

test('a data asset: its numbers found, changed in the running game, as versions, and put into the project', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data asset');
  await open(e, 'S["selected_assets"] = [DA]; play("server", "client", "client")', 'DA_Rifle');
  assert.deepEqual(await names(e), [['/Game/Weapons/DA_Rifle.Damage', 'float', 24, true], ['/Game/Weapons/DA_Rifle.MagazineSize', 'int', 30, true], ['/Game/Weapons/DA_Rifle.Automatic', 'bool', true, true],
    ['/Game/Weapons/DA_Rifle.TracerColor', 'color', '#ffbc00', true], ['/Game/Weapons/DA_Rifle.Recoil.Up', 'float', 1.5, true], ['/Game/Weapons/DA_Rifle.Recoil.Sideways', 'float', 0.25, true]]);
  // every player's game and the server read the same asset
  slide(e, 'damage', 40);
  assert.match(e.d.querySelector('.rk-panel, .rk').innerHTML, /Taken from the target for each bullet that hits/, 'what the project says about it');
  await e.until(async () => await e.py('out = DA.props["damage"]') === 40, 'the value in the game');
  slide(e, 'recoil-up', 3);
  await e.until(async () => await e.py('out = DA.props["recoil"].props["up"]') === 3, 'a value in a struct');
  assert.equal(await e.py('out = DA.props["recoil"].props["sideways"]'), 0.25);
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), [], 'nothing of the project counts as changed');
  assert.equal(await e.py('out = S["pilot"] is None'), true, 'the viewport stays the player\'s');
  // a picture of what each player sees
  assert.deepEqual(await e.py('out = [c["name"] for c in W.session.setup["cameras"]]'), ['Client 1', 'Client 2']);
  const seen = await e.until(() => e.shows('client-1'), 'a picture of the game');
  assert.equal(seen.world, 'Game_1');
  // into the project: one undo step, the same in the game
  await e.py('S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text)), 'the values in the project');
  assert.deepEqual(await e.py('out = [DA.props["damage"], DA.props["recoil"].props["up"], sorted(S["dirty"])]'), [40, 3, ['/Game/Weapons/DA_Rifle']]);
  await e.py('review_window.close_review()');
  assert.equal(await e.py('out = DA.props["damage"]'), 40);
  await e.end();
});

test('closing a review of values puts back what the project has', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data put back');
  await open(e, 'S["selected_assets"] = [DA, DT]', 'DA_Rifle and DT_Weapons');
  slide(e, 'damage', 40);
  await e.until(async () => await e.py('out = DA.props["damage"]') === 40, 'the value');
  slide(e, 'side-arm-damage', 20);
  await e.until(async () => await e.py('out = DT.rows["Side arm"]["Damage"]') === 20, 'a cell of the table');
  assert.deepEqual(await e.py('out = [DT.rows["Rifle"]["Damage"], DT.rows["Side arm"]["Ammo"], DT.rows["Side arm"]["Sound"]]'), [24, 12, '/Game/S/Pistol']);
  await e.py('review_window.close_review()');
  assert.deepEqual(await e.py('out = [DA.props["damage"], DT.rows["Side arm"]["Damage"]]'), [24, 12]);
  await e.end();
});

test('a data table waits for the game to end: a game may hold on to its rows', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data table');
  await open(e, 'S["selected_assets"] = [DT]; play("standalone")', 'DT_Weapons');
  assert.deepEqual((await names(e)).map((v) => v[0].split('/').pop()), ['DT_Weapons.Rifle.Damage', 'DT_Weapons.Rifle.Range', 'DT_Weapons.Rifle.Ammo', 'DT_Weapons.Rifle.Silent', 'DT_Weapons.Side_arm.Damage', 'DT_Weapons.Side_arm.Range', 'DT_Weapons.Side_arm.Ammo', 'DT_Weapons.Side_arm.Silent']);
  slide(e, 'side-arm-damage', 20);
  assert.match(e.d.querySelector('.rk')?.textContent, /Side arm/, 'a group for each row');
  await e.until(() => /stop it and play again/.test(e.bar), 'why the game doesn\'t have it yet');
  assert.equal(await e.py('out = DT.filled'), 0);
  await e.py('S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /Stop the game first/.test(m.text)), 'that Apply has to wait too');
  await e.py('out = unreal.end_play()');
  await e.until(async () => await e.py('out = DT.rows["Side arm"]["Damage"]') === 20, 'the value once the game is over');
  await e.until(() => !/stop it/.test(e.bar), 'that nothing waits');
  // closed while the next game runs: the project's own value comes back after it
  await e.py('play("standalone"); review_window.close_review()');
  assert.equal(await e.py('out = DT.rows["Side arm"]["Damage"]'), 20);
  await e.py('unreal.end_play()');
  await e.until(async () => await e.py('out = DT.rows["Side arm"]["Damage"]') === 12, 'the project\'s own value');
  await e.end();
});

test('a Blueprint: what is in the game already changes with its class, but not what somebody set by hand', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data blueprint');
  await open(e, `S["selected_assets"] = [BP]
play("server", "client")
HEROES = [BP.cls.in_game(w) for w in unreal.WORLDS]; ODD = BP.cls.in_game(unreal.WORLDS[0]); ODD.props["character_movement"].props["max_walk_speed"] = 50.0`, 'BP_Hero');
  assert.deepEqual((await names(e)).map((v) => v.slice(0, 3)), [['/Game/Characters/BP_Hero.Health', 'float', 100], ['/Game/Characters/BP_Hero.DashCount', 'int', 2],
    ['/Game/Characters/BP_Hero.Title', 'text', 'Hero'], ['/Game/Characters/BP_Hero.CharacterMovement.MaxWalkSpeed', 'float', 600], ['/Game/Characters/BP_Hero.CharacterMovement.jump_z_velocity', 'float', 420]]);
  slide(e, 'character-movement-max-walk-speed', 900);
  const speeds = 'out = [a.props["character_movement"].props["max_walk_speed"] for a in HEROES + [ODD, BP.cls.defaults]]';
  await e.until(async () => (await e.py(speeds)).join() === '900,900,50,900', 'the speed on the server and the client');
  slide(e, 'health', 150);
  await e.until(async () => await e.py('out = HEROES[1].props["Health"]') === 150, 'a variable that the Blueprint adds');
  e.click('[data-ue="home"]');
  await e.until(() => e.d.getElementById('sel-name'), 'the first page');
  assert.deepEqual(await e.py(speeds), [600, 600, 50, 600]);
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), []);
  await e.py('del HEROES, ODD');
  assert.deepEqual(await e.py('import gc; gc.collect(); out = unreal.end_play()'), [], 'no game is held on to');
  // with no game, a Blueprint has two buttons: how it looks, and its values
  await e.until(() => e.d.getElementById('also')?.hidden === false, 'the second button');
  e.click('#also');
  await e.until(() => /values at once/.test(e.bar), 'the review of its values');
  await e.end();
});

test('a table with many rows: twelve values are on, and Set up finds the others', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data many');
  await open(e, 'S["selected_assets"] = [unreal.DataTable("/Game/Data/DT_Enemies", {"Enemy_%02d" % i: {"Health": 10.0 * i, "Speed": 100.0} for i in range(1, 41)})]', 'DT_Enemies');
  await e.until(() => e.said.some((m) => /68 more are under Set up/.test(m.text)), 'how many there are');
  e.click('[data-ue="settings"]');
  const find = await e.until(() => e.d.querySelector('.ue-find:not([hidden]) input'), 'the search');
  find.value = 'enemy_33'; find.dispatchEvent(new e.w.Event('input', { bubbles: true }));
  const left = [...e.d.querySelectorAll('.ue-val')].filter((r) => !r.hidden).map((r) => r.children[1].value);
  assert.deepEqual(left, ['Enemy_33.Health', 'Enemy_33.Speed']);
  e.click('.ue-find button');
  e.d.querySelector('.ue-sheet form').dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
  await e.until(async () => (await e.py('from review_kit_core import setup as X; out = len(X.values_on(W.session.setup))')) === 14, 'the two of them on');
  await e.until(() => e.d.querySelector('.rk-range[data-k="enemy-33-health"]') || (/values at once/.test(e.bar) && e.click('[data-panel="tweak"]')), 'their sliders');
  await e.end();
});

test('a choice and a text of a data asset: picked from what there is, in the running game, and put into the project', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data choice');
  await open(e, `
Rifle.__doc__ += "\\n    - \`\`fire_mode\`\` (FireMode):  [Read-Write] How it fires\\n    - \`\`shown_name\`\` (str):  [Read-Write]\\n"
DA.props.update(fire_mode=FireMode.BURST, shown_name="Rifle")
S["selected_assets"] = [DA]; play("server", "client")`, 'DA_Rifle');
  const mode = await e.py('out = next(v for v in W.session.setup["values"] if v["name"].endswith("FireMode"))');
  assert.deepEqual([mode.kind, mode.value, mode.options, mode.on], ['choice', 'BURST', ['SEMI_AUTO', 'BURST', 'FULL_AUTO'], true], 'in the order that the project has them, without the number of them');
  assert.deepEqual((await names(e)).at(-1), ['/Game/Weapons/DA_Rifle.ShownName', 'text', 'Rifle', false], 'a text is there, and off');
  e.click('[data-panel="tweak"]');
  const pick = e.d.querySelector('[data-k="fire-mode"]');
  assert.deepEqual([...pick.querySelectorAll('option')].map((o) => o.textContent.trim()), ['Semi auto', 'Burst', 'Full auto']);
  pick.value = 'FULL_AUTO'; for (const t of ['input', 'change']) pick.dispatchEvent(new e.w.Event(t, { bubbles: true }));
  await e.until(async () => await e.py('out = DA.props["fire_mode"].name') === 'FULL_AUTO', 'the choice in the game');
  await e.py('S["answers"].append(unreal.AppReturnType.YES)'); e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text)), 'the choice in the project');
  assert.deepEqual(await e.py('out = [DA.props["fire_mode"].name, sorted(S["dirty"])]'), ['FULL_AUTO', ['/Game/Weapons/DA_Rifle']]);
  assert.deepEqual(e.pageErrors, []);
});

test('a list: each of its numbers by its place, tried in the running game, and put into the project', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data list');
  await open(e, `
class Gun(unreal.DataAsset):
    """
    - \`\`falloff\`\` (Array[float]):  [Read-Write] What is left of the damage every ten meters
    - \`\`pattern\`\` (Array[Recoil]):  [Read-Write]
    """
G = Gun("/Game/Weapons/DA_Gun"); G.props.update(falloff=unreal.Array([24.0, 18.0, 9.0]), pattern=unreal.Array([Recoil(up=1.0, sideways=0.0), Recoil(up=2.0, sideways=0.5)]))
S["selected_assets"] = [G]; play("client")`, 'DA_Gun');
  const G = '/Game/Weapons/DA_Gun.';
  assert.deepEqual((await names(e)).map((x) => [x[0].replace(G, ''), x[2]]), [['Falloff.0', 24], ['Falloff.1', 18], ['Falloff.2', 9], ['Pattern.0.Up', 1], ['Pattern.0.Sideways', 0], ['Pattern.1.Up', 2], ['Pattern.1.Sideways', 0.5]]);
  const v = () => e.py('out = [list(G.props["falloff"]), [x.props["up"] for x in list.__iter__(G.props["pattern"])]]');
  const token = Object.keys(e.w.ReviewKit.versions()[0].tokens);
  slide(e, token.find((t) => /falloff.*1/.test(t)), 15); slide(e, token.find((t) => /pattern.*1.*up/.test(t)), 3);
  await e.until(async () => JSON.stringify(await v()) === '[[24,15,9],[1,3]]', 'both in the game at once');
  await e.py('S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text || '')), 'the values in the project');
  assert.match(await e.py('out = S["asked"][-1]'), /Falloff\.1: 15, was 18/);
  await e.py('review_window.close_review()');
  assert.deepEqual(await v(), [[24, 15, 9], [1, 3]]);
  await e.end();
});

test('a curve: each of its points by its place, with the slopes that Unreal would give it', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data curve');
  await open(e, `
class Gun(unreal.DataAsset):
    """
    - \`\`falloff\`\` (RuntimeFloatCurve):  [Read-Write] What is left of the damage
    - \`\`spread\`\` (RuntimeFloatCurve):  [Read-Write]
    """
key = lambda t, v, mode="RCTM_Auto", way="RCIM_Cubic": "(InterpMode=%s,TangentMode=%s,TangentWeightMode=RCTWM_WeightedNone,Time=%f,Value=%f,ArriveTangent=-0.010000,ArriveTangentWeight=0.000000,LeaveTangent=-0.010000,LeaveTangentWeight=0.000000)" % (way, mode, t, v)
curve = lambda *k, own="None": unreal.RuntimeFloatCurve("(EditorCurveData=(Keys=(%s),DefaultValue=340282346638528859811704183484516925440.000000,PreInfinityExtrap=RCCE_Constant,PostInfinityExtrap=RCCE_Constant),ExternalCurve=%s)" % (",".join(k), own))
G = Gun("/Game/Weapons/DA_Gun"); G.props.update(falloff=curve(key(0, 1), key(10, .8), key(20, .5, "RCTM_User"), key(50, .2)), spread=curve(key(0, 1), own="\\"/Script/Engine.CurveFloat'/Game/C/C_Spread.C_Spread'\\""))
S["selected_assets"] = [G]; play("client")`, 'DA_Gun');
  assert.deepEqual((await names(e)).map((x) => [x[0].split('.').slice(1).join('.'), x[2], x[3]]), [['Falloff.0', 1, true], ['Falloff.1', 0.8, true], ['Falloff.2', 0.5, true], ['Falloff.3', 0.2, true]], 'and none of one that comes from an asset of its own');
  e.click('[data-ue="settings"]'); await e.until(() => e.d.querySelector('.ue-sheet form'), 'Set up');
  assert.ok([...e.d.querySelectorAll('.ue-sheet input')].some((i) => i.value === 'Falloff at 10'), 'called by where it stands'); e.click('.ue-cancel');
  const spec = e.w.ReviewKit.config.tokens, token = Object.keys(spec);
  assert.match(JSON.stringify(spec[token[1]]), /At[_ ]10/); assert.match(JSON.stringify(spec[token[1]]), /Falloff/);
  const points = () => e.py('import review_kit_bridge as rk\nout = [[p["Value"], float(p["ArriveTangent"]), float(p["LeaveTangent"])] for p in rk.curve_points(G.props["falloff"])[1]]');
  slide(e, token[1], 0.6);
  await e.until(async () => (await points())[1][0] === 0.6, 'the point in the game at once');
  assert.deepEqual(await points(), [[1, 0, 0], [0.6, -0.025, -0.025], [0.5, -0.01, -0.01], [0.2, 0, 0]], 'the slope a person set stays');
  await e.py('S["answers"].append(unreal.AppReturnType.YES)'); e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text || '')), 'the curve in the project');
  await e.py('review_window.close_review()');
  assert.equal((await points())[1][0], 0.6); assert.match(await e.py('out = G.props["falloff"].text'), /^\(EditorCurveData=\(Keys=\(\(InterpMode=RCIM_Cubic,.*\)\),DefaultValue=3.*ExternalCurve=None\)$/);
  await e.end();
});

test('texts in a table: what people read, and never the key it is translated by', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data words');
  await open(e, `
class GunRow:
    def get_editor_property(self, name): return {"title": unreal.Text(""), "note": "", "sound": unreal.Name("")}[name]
unreal.GunRow = GunRow
T = unreal.DataTable("/Game/Data/DT_Guns", {"Rifle": {"Title": 'NSLOCTEXT("Guns", "Rifle_Title", "The \\\\"Long\\\\" one")', "Note": "12", "Sound": "Bang"}}, "GunRow")
S["selected_assets"] = [T]`, 'DT_Guns');
  assert.deepEqual((await names(e)).map((x) => [x[0].split('.').pop(), x[1], x[2], x[3]]), [['Title', 'text', 'The "Long" one', false], ['Note', 'text', '12', false]], 'and not the name of a sound');
  const put = (v) => e.py(`from review_window import editor\nout = [str(editor.set_quietly("/Game/Data/DT_Guns.Rifle.Title", ${JSON.stringify(v)})), T.rows["Rifle"]["Title"]]`);
  assert.deepEqual(await put('A "short"\none'), ['The "Long" one', 'NSLOCTEXT("Guns", "Rifle_Title", "A \\"short\\"\\none")']);
  assert.deepEqual(await put('The "Long" one'), ['A "short"\none', 'NSLOCTEXT("Guns", "Rifle_Title", "The \\"Long\\" one")']);
  await e.end();
});

test('the components that a Blueprint added: what is usually tuned, what somebody set, and all of the project\'s own', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data components');
  await open(e, `
import json
open(unreal.Paths.get_project_file_path(), "w").write(json.dumps({"Modules": [{"Name": "Shooter"}]}))
class Arm(unreal.SceneComponent):
    """
    - \`\`auto_activate\`\` (bool):  [Read-Write]
    - \`\`target_arm_length\`\` (float):  [Read-Write] Natural length of the spring arm when there are no collisions
    - \`\`probe_size\`\` (float):  [Read-Write] How big should the query probe sphere be (in unreal units)
    - \`\`draw_debug_lag_markers\`\` (bool):  [Read-Write]
    """
    def get_class(self): return unreal.ComponentClass("/Script/Engine.SpringArmComponent", ARM)
class Glow(unreal.SceneComponent):
    """
    - \`\`intensity\`\` (float):  [Read-Write] Total energy that the light emits
    """
    told = []
    def set_intensity(self, new_intensity): self.told.append(new_intensity); self.props["intensity"] = new_intensity
    def get_class(self): return unreal.ComponentClass("/Script/Engine.PointLightComponent", GLOW)
class Kick(unreal.ActorComponent):
    """
    - \`\`auto_activate\`\` (bool):  [Read-Write]
    - \`\`strength\`\` (float):  [Read-Write] Degrees for each shot
    """
    def get_class(self): return unreal.ComponentClass("/Script/Shooter.KickComponent", None)
def part(kind, **props):
    p = kind(None, "GEN_VARIABLE"); p.props = props; return p
ARM = part(Arm, auto_activate=True, target_arm_length=300.0, probe_size=12.0, draw_debug_lag_markers=False)
GLOW = part(Glow, intensity=5000.0)
MINE = [part(Arm, auto_activate=False, target_arm_length=400.0, probe_size=20.0, draw_debug_lag_markers=False), part(Kick, auto_activate=True, strength=2.0), part(Glow, intensity=5000.0), part(Glow, intensity=9.0)]
BP.added = [("CameraArm", MINE[0], "own"), ("Kick", MINE[1], "native"), ("Muzzle Light", MINE[2], "own"), ("FromTheParent", MINE[3], "parent")]
S["selected_assets"] = [BP]; play("server", "client"); HEROES = [BP.cls.in_game(w) for w in unreal.WORLDS]`, 'BP_Hero');
  const at = '/Game/Characters/BP_Hero.';
  assert.deepEqual((await names(e)).slice(5).map((v) => [v[0].replace(at, ''), v[2]]), [['CameraArm.TargetArmLength', 400], ['CameraArm.ProbeSize', 20], ['Kick.Strength', 2], ['Muzzle_Light.Intensity', 5000], ['FromTheParent.Intensity', 9]]);
  const now = () => e.py('out = [[MINE[0].props["target_arm_length"], MINE[1].props["strength"], MINE[2].props["intensity"]]] + [[a.parts[0].props["target_arm_length"], a.parts[1].props["strength"], a.parts[2].props["intensity"]] for a in HEROES]');
  slide(e, 'camera-arm-target-arm-length', 700); slide(e, 'kick-strength', 3); slide(e, 'muzzle-light-intensity', 8000);
  await e.until(async () => JSON.stringify(await now()) === '[[700,3,8000],[700,3,8000],[700,3,8000]]', 'on the server and the client');
  assert.deepEqual(await e.py('out = Glow.told[-2:]'), [8000, 8000], 'a light is told by its own function');
  await e.py('S["answers"].append(unreal.AppReturnType.YES)');
  e.click('[data-ue="apply"]');
  await e.until(() => e.said.some((m) => /is in the project, as one undo step/.test(m.text || '')), 'the values in the project');
  await e.py('review_window.close_review()');
  assert.deepEqual(await now(), [[700, 3, 8000], [700, 3, 8000], [700, 3, 8000]]);
  assert.equal(await e.py('out = MINE[3].props["intensity"]'), 9, 'what the parent added, which nobody moved');
  await e.end();
});

test('a choice in a table whose rows are made in C++: picked from what the other rows have', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data table choice');
  await open(e, `
class WeaponRow(unreal.StructBase):
    def __init__(self): self.props = dict(damage=0.0, fire_mode=FireMode.BURST, sound="")
unreal.WeaponRow = WeaponRow
T = unreal.DataTable("/Game/Data/DT_Guns", {"Rifle": {"Damage": 24.0, "FireMode": "FullAuto", "Sound": "/Game/S/Rifle"}, "Pistol": {"Damage": 12.0, "FireMode": "SemiAuto", "Sound": "/Game/S/Pistol"}}, "WeaponRow")
S["selected_assets"] = [T]`, 'DT_Guns');
  assert.deepEqual((await names(e)).map((v) => v.slice(0, 3)), [['/Game/Data/DT_Guns.Rifle.Damage', 'float', 24], ['/Game/Data/DT_Guns.Rifle.FireMode', 'choice', 'FullAuto'],
    ['/Game/Data/DT_Guns.Pistol.Damage', 'float', 12], ['/Game/Data/DT_Guns.Pistol.FireMode', 'choice', 'SemiAuto']]);
  assert.deepEqual(await e.py('out = W.session.setup["values"][1]["options"]'), ['FullAuto', 'SemiAuto']);
  await e.py('import review_kit_bridge as rk; rk.apply_values({"/Game/Data/DT_Guns.Rifle.FireMode": "SemiAuto", "/Game/Data/DT_Guns.Pistol.FireMode": "Laser"})');
  assert.deepEqual(await e.py('out = [r["FireMode"] for r in T.rows.values()]'), ['SemiAuto', 'SemiAuto'], 'one that no row has is refused');
  await e.end();
});

test('a table with thousands of rows: read once for many of its values, and again after a change', { skip, timeout: 60000 }, async () => {
  const e = new Editor('data big');
  await e.py(`
import time
import review_kit_bridge as rk
from review_window import editor as ED
T = unreal.DataTable("/Game/Data/DT_Items", {"Item_%04d" % i: {"C%d" % k: float(k) for k in range(8)} for i in range(1000)})
N = [0]; read = rk.table_cells
def counted(t): N[0] += 1; return read(t)
rk.table_cells = counted
FIRST = [ED.property_value("/Game/Data/DT_Items.Item_%04d.C3" % i) for i in range(20)]
ONCE = N[0]; ED.set_quietly("/Game/Data/DT_Items.Item_0002.C3", "7")
AFTER = ED.property_value("/Game/Data/DT_Items.Item_0002.C3")
rk.table_cells = read`);
  assert.deepEqual(await e.py('out = [ONCE <= 2, FIRST[2][1], AFTER[1], T.rows["Item_0002"]["C3"]]'), [true, 3, 7, 7]);
  await e.end();
});
