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
