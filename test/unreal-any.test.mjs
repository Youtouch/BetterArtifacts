// Projects that aren't shaped like ours: classes of the studio's own, content in plugins, actors and values from C++. Whatever is
// selected, there is something to review about it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skip, Editor, slide } from './py/window/editor.mjs';

const STUDIO = `
class SurfaceKind(unreal.Asset):
    """
    - \`\`friction\`\` (float):  [Read-Write] How much a foot slips
    - \`\`loudness\`\` (float):  [Read-Write]
    """
class Tag(unreal.StructBase): pass
class ScaleDamage(unreal.Object):
    """
    - \`\`scale\`\` (float):  [Read-Write] Of what the weapon does
    """
class ItemDefinition(unreal.DataAsset):
    """
    - \`\`damage_by_type\`\` (Map[GameplayTag, float]):  [Read-Write] By what it hits
    - \`\`fragments\`\` (Array[ItemFragment]):  [Read-Write]
    - \`\`also\`\` (SurfaceKind):  [Read-Write]
    """
SURFACE = SurfaceKind("/Combat/Surfaces/Ice"); SURFACE.props.update(friction=0.1, loudness=0.5)
ITEM = ItemDefinition("/Combat/Items/ID_Rifle"); part = ScaleDamage(ITEM, "ScaleDamage_0"); part.props.update(scale=1.5)
part.get_path_name = lambda: "/Combat/Items/ID_Rifle.ID_Rifle:ScaleDamage_0"
ITEM.props.update(damage_by_type=unreal.Map({Tag(tag_name=unreal.Name("Damage.Fire")): 10.0, Tag(tag_name=unreal.Name("Damage.Ice")): 4.0}), fragments=unreal.Array([part]), also=SURFACE)
`;
async function open(e, python, name) {
  await e.py(`${STUDIO}\n${python}\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}`, 'what is selected on the first page');
  e.click('#sel');
  await e.until(() => e.w.ReviewKit?.config && e.bar, 'the review page'); assert.deepEqual(e.pageErrors, []);
}
const setup = (e, what) => e.py(`out = W.session.setup.get(${JSON.stringify(what)})`);
const names = (e) => e.py('out = [[v["name"], v["value"]] for v in W.session.setup["values"]]');

test('an asset of a class that only the project has: what it is, its values, and an approval', { skip, timeout: 60000 }, async () => {
  const e = new Editor('any class');
  await open(e, 'S["selected_assets"] = [SURFACE]', 'Ice');
  assert.equal(await setup(e, 'source'), 'data'); assert.equal(await setup(e, 'about'), 'Surface kind');
  assert.deepEqual(await names(e), [['/Combat/Surfaces/Ice.Friction', 0.1], ['/Combat/Surfaces/Ice.Loudness', 0.5]]);
  assert.match(e.d.querySelector('.rk').textContent, /Surface kind/);
  slide(e, 'friction', 0.3); await e.until(async () => await e.py('out = SURFACE.props["friction"]') === 0.3, 'the value in it');
  assert.deepEqual(await e.py('out = sorted(S["dirty"])'), []);
  e.click('[data-ue="openit"]'); await e.until(async () => JSON.stringify(await e.py('out = S.get("editors", [])[-1:]')) === '[["open","/Combat/Surfaces/Ice"]]', 'its own editor');
  await e.end();
});

test('the small picture that Unreal keeps of an asset is one to note on', { skip, timeout: 60000 }, async () => {
  const e = new Editor('small picture');
  await open(e, `import struct, zlib
def png(size, color):
    part = lambda name, body: struct.pack(">I", len(body)) + name + body + struct.pack(">I", zlib.crc32(name + body))
    return b"\\x89PNG\\r\\n\\x1a\\n" + part(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress((b"\\0" + bytes(color) * size) * size)) + part(b"IEND", b"")
file = unreal.SystemLibrary.get_system_path(SURFACE); other, small = png(64, (9, 9, 9)), png(64, (10, 200, 30))
open(file, "ab").write(b"art" * 9 + other + struct.pack("<iii", 64, 64, len(small)) + small + b"the rest")
S["selected_assets"] = [SURFACE]`, 'Ice');
  assert.deepEqual(await e.py('out = [[c["name"], c["on"]] for c in W.session.setup["cameras"]]'), [['The asset', true], ['Your view', false]]);
  const file = await e.until(() => e.said.find((m) => m.is === 'shot' && m.camera === 'itself'), 'its picture', 15000);
  assert.equal(await e.py(`import os; out = open(os.path.join(W.session.dir, ${JSON.stringify(file.src)}), "rb").read() == small`), true); await e.end();
});

test('values by a gameplay tag, and in an object that was made inside the asset', { skip, timeout: 60000 }, async () => {
  const e = new Editor('nested');
  await open(e, 'S["selected_assets"] = [ITEM]', 'ID_Rifle');
  assert.deepEqual(await names(e), [['/Combat/Items/ID_Rifle.DamageByType.Damage_Fire', 10], ['/Combat/Items/ID_Rifle.DamageByType.Damage_Ice', 4], ['/Combat/Items/ID_Rifle.Fragments.0.Scale', 1.5]], 'and nothing of the other asset that it names');
  const look = 'out = [list(ITEM.props["damage_by_type"].values()), part.props["scale"]]';
  await e.py('from review_kit_core.engine import ENGINE; ENGINE.write({"/Combat/Items/ID_Rifle.DamageByType.Damage_Ice": 6.5, "/Combat/Items/ID_Rifle.Fragments.0.Scale": 2.0}, "Try")');
  assert.deepEqual(await e.py(look), [[10, 6.5], 2]); await e.end();
});

test('the values in a struct that was made in the editor, which Python only knows as a struct', { skip, timeout: 60000 }, async () => {
  const e = new Editor('made structs');
  await e.py(`${STUDIO}
ID = "_01A2CE4E51F17166A078914FC2DF9F51"
row = unreal.StructBase(); row.props = {"Damage_2" + ID: 12.0, "MemberVar_0" + ID: True, "Level_2_4" + ID: 3, "Says_7" + ID: 'a, "b"=(c', "Damage_11" + ID: 4.0}  # Unreal finds such a value by all of its name only
unreal.StructBase.export_text = lambda s: '(Damage_2%s=12.000000,MemberVar_0%s=True,Level_2_4%s=3,Says_7%s="a, \\"b\\"=(c",Kick_9%s=(X=1.0,Y=2.0),Damage_11%s=4.000000)' % (ID, ID, ID, ID, ID, ID)
class Squad(unreal.DataAsset): pass
SQUAD = Squad("/Combat/DA_Squad")
Squad.__doc__ = "\\n- \`\`row\`\` (S_Row):  [Read-Write] The first one"
SQUAD.props["row"] = row
from review_window import data
import tempfile`);
  const values = 'out = [[a, v] for a, v, _ in data.values_of("/Combat/DA_Squad", tempfile.mkdtemp())]';
  assert.deepEqual(await e.py(values), [['/Combat/DA_Squad.Row.Damage', 12], ['/Combat/DA_Squad.Row.MemberVar_0', true], ['/Combat/DA_Squad.Row.Level_2', 3], ['/Combat/DA_Squad.Row.Says', 'a, "b"=(c'], ['/Combat/DA_Squad.Row.Damage_11_01A2CE4E51F17166A078914FC2DF9F51', 4]]);
  await e.py('import review_kit_bridge as rk; rk.apply_values({"/Combat/DA_Squad.Row.Damage": "30"})');
  assert.equal((await e.py(values))[0][1], 30);
  await e.py('import review_kit_bridge as rk; rk.apply_values({"/Combat/DA_Squad.Row.Damage_2_01A2CE4E51F17166A078914FC2DF9F51": "40"})'); // as reviews before this had it
  assert.equal((await e.py(values))[0][1], 40);
  await e.end();
});

test('a Blueprint that comes from others has their values too, and one with nothing to look at opens with its values', { skip, timeout: 60000 }, async () => {
  const e = new Editor('heirs');
  await e.py(`${STUDIO}
BASE = unreal.Blueprint("/Combat/BP_Enemy").has({"Health": 60.0}); BASE.parent_class = "/Script/Engine.Character"
MID = unreal.Blueprint("/Combat/BP_Brute").has({"Health": 90.0, "Rage": 5.0}); MID.parent_class, MID.own = "/Combat/BP_Enemy", ["Rage"]
BOSS = unreal.Blueprint("/Combat/BP_Boss").has({"Health": 900.0, "Rage": 9.0, "Phases": 3}); BOSS.parent_class, BOSS.own = "/Combat/BP_Brute", ["Phases"]
S["selected_assets"] = [BOSS]
from review_window import editor, data`);
  assert.equal(await e.py('out = editor.chosen()["source"]'), 'data');
  assert.deepEqual(await e.py('import tempfile; out = [[a, v] for a, v, _ in data.values_of("/Combat/BP_Boss", tempfile.mkdtemp())]'), [['/Combat/BP_Boss.Phases', 3], ['/Combat/BP_Boss.Rage', 9], ['/Combat/BP_Boss.Health', 900]]);
  await e.end();
});

test('a Blueprint that never stands in a level, one from a plugin that does, and an actor from C++', { skip, timeout: 60000 }, async () => {
  const e = new Editor('other actors');
  await e.py(`${STUDIO}
JUMP = unreal.Blueprint("/Combat/Abilities/GA_Jump").has({"Cooldown": 2.0}); JUMP.cls.defaults = unreal.Object(None, "Default__GA_Jump"); JUMP.cls.defaults.props = {"Cooldown": 2.0}
CRATE = unreal.StaticMesh("/Game/Props/SM_Crate")
class Crate(unreal.Actor): pass
native = Crate(unreal.EDITOR); native.parts.append(unreal.StaticMeshComponent(native, CRATE))`);
  const got = (python) => e.py(`${python}\nfrom review_window import editor\nx = editor.chosen(); out = [x["source"], x["asset"], editor.selection()["also"]]`);
  assert.deepEqual(await got('S["selected_assets"] = [JUMP]'), ['data', '/Combat/Abilities/GA_Jump', ['data']]);
  assert.deepEqual(await got('S["selected_assets"] = []; S["selected_actors"] = [native]'), ['model', '/Game/Props/SM_Crate', []]);
  assert.deepEqual(await got('BP = unreal.Blueprint("/Combat/BP_Door").has({"Speed": 1.0}); BP.mesh = CRATE; door = BP.cls.in_game(unreal.EDITOR); door.parts.append(unreal.StaticMeshComponent(door, CRATE)); S["selected_actors"] = [door]'), ['model', '/Combat/BP_Door', ['data']]);
  await e.end();
});

test('a Blueprint whose construction script complains when it is put into the level: it is there, and is reviewed like any other', { skip, timeout: 60000 }, async () => {
  const e = new Editor('grumbles');
  await open(e, `SPLINE = unreal.Blueprint("/Combat/BP_Fence").has({"Posts": 4}); SPLINE.mesh, SPLINE.grumbles = unreal.StaticMesh("/Game/Props/SM_Post"), True
S["selected_assets"] = [SPLINE]`, 'BP_Fence');
  assert.equal(await e.py('out = [W.session.setup["source"], len([a for a in unreal.EDITOR.actors if getattr(a, "made", None) is SPLINE.cls])]').then(String), 'model,1');
  await e.py('W.session.close()');
  assert.equal(await e.py('out = len([a for a in unreal.EDITOR.actors if getattr(a, "made", None) is SPLINE.cls])'), 0, 'and it takes its actor away again');
  await e.end();
});

test('what was picked last counts, in the level or among the assets, and what has no review of its own says so', { skip, timeout: 60000 }, async () => {
  const e = new Editor('picked last'), is = (name, words) => e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${name}` && (!words || words.test(e.d.getElementById('sel-text').textContent)), `${name} on the first page`);
  await e.py(`${STUDIO}
CRATE = unreal.StaticMesh("/Game/Props/SM_Crate"); DOOR = unreal.Blueprint("/Combat/BP_Door").has({"Speed": 1.0}); HALL = unreal.World("L_Hall"); HALL.path = "/Game/Maps/L_Hall"
class Crate(unreal.Actor): pass
class Lamp(unreal.Actor): pass
crate, lamp = Crate(unreal.EDITOR, "Crate by the door"), Lamp(unreal.EDITOR, "Street lamp"); crate.parts.append(unreal.StaticMeshComponent(crate, CRATE))
S["selected_actors"], S["selected_assets"] = [crate], []
review_window.open_window()`);
  await is('SM_Crate', /It turns in the level/);
  await e.py('S["selected_assets"] = [SURFACE]'); await is('Ice', /notes, earlier versions and an approval/); // the crate is still selected in the level
  assert.equal(e.d.getElementById('sel').textContent, 'Review it');
  await e.py('S["selected_actors"] = [lamp]'); // and now the asset still is
  await e.until(() => /^Street lamp can't be reviewed by itself. The level that is open/.test(e.d.getElementById('sel-text').textContent), 'why it is the level');
  await e.py('S["selected_assets"] = [DOOR]'); await is('BP_Door', /^It opens as what it shows/); // not "an effect", before anybody looked
  await e.py('S["selected_actors"] = []; S["selected_assets"] = [HALL]');
  await e.until(() => /^L_Hall isn't open. Open it to review it./.test(e.d.getElementById('sel-text').textContent), 'that it has to be open');
  e.click('#sel'); await e.until(() => /L_Hall isn't open. This is the level that is open/.test(e.d.querySelector('.ue-status')?.parentNode.parentNode.textContent + e.d.body.textContent), 'the level, and why');
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel-name'), 'the first page');
  // the right click menu: for every kind of asset, and of the one that was clicked, whatever is selected in the level
  await e.py('review_window.start()'); const entry = (menu) => e.py(`m = [x for x in unreal.ToolMenus.menus[${JSON.stringify(menu)}].entries][0]; out = [str(m.label), m.command]`);
  const [label, command] = await entry('ContentBrowser.AssetContextMenu'); assert.equal(label, 'Review This');
  await e.py('S["selected_assets"], S["selected_actors"] = [SURFACE], [crate]'); await is('SM_Crate');
  await e.py(command); await e.until(() => e.w.ReviewKit?.config && e.bar, 'the review'); assert.equal(await setup(e, 'name'), 'Ice');
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel-name'), 'the first page');
  await e.py((await entry('LevelEditor.ActorContextMenu'))[1]); await e.until(() => e.w.ReviewKit?.config && e.bar, 'the other review'); assert.equal(await setup(e, 'name'), 'SM_Crate');
  await e.end();
});
