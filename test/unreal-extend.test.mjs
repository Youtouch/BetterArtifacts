// What a studio adds from its own project (engines/window/review_kit_core/extend.py), with the examples that we ship: kinds of asset, values,
// checks, reviewers and rules. And what happens when one of them has a mistake: the window goes on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { skip, py, root, Editor, slide, stopAt } from './py/window/editor.mjs';

const WEAPONS = `
class WeaponDefinition(unreal.DataAsset):
    """
    - \`\`Damage\`\` (float):  [Read-Write] For each hit
    - \`\`Spread\`\` (float):  [Read-Write]
    - \`\`Mesh\`\` (StaticMesh):  [Read-Write]
    """
RIFLE_MESH = unreal.StaticMesh("/Game/Weapons/Art/SM_Rifle")
def weapon(name, **more):
    a = WeaponDefinition("/Game/Weapons/" + name); a.props.update(dict(dict(Damage=24.0, Spread=1.5, Mesh=RIFLE_MESH), **more)); return a
RIFLE, FLASH = weapon("WD_Rifle"), weapon("MF_Rifle")
`;
const said = (e, re) => e.said.some((m) => m.is === 'say' && re.test(m.text));
const at = (e) => join(e.project, 'Content/Python/review_extensions');
function extensions(e, files = {}) {
  mkdirSync(at(e), { recursive: true });
  cpSync(join(root, 'engines/unreal/examples/review_extensions'), at(e), { recursive: true });
  for (const [name, text] of Object.entries(files)) write(e, name, text);
}
let clock = Date.now() / 1000;
function write(e, name, text) { writeFileSync(join(at(e), name), text); clock += 2; utimesSync(join(at(e), name), clock, clock); }
async function open(e, python, title, ready = () => e.w.ReviewKit?.config && e.bar) {
  await e.py(`${WEAPONS}\n${python}\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === `Review ${title}`, 'what is selected on the first page');
  e.click('#sel'); await e.until(ready, 'the review page', 20000);
}
const setup = (e, what) => e.py(`out = W.session.setup.get(${JSON.stringify(what)})`);

test('a weapon of the studio: its model, with its own numbers, a value from elsewhere, a check and who is asked', { skip, timeout: 90000 }, async () => {
  const e = new Editor('extend weapon'); extensions(e);
  await open(e, 'S["selected_assets"] = [RIFLE]', 'WD_Rifle');
  assert.deepEqual([await setup(e, 'source'), await setup(e, 'asset'), await setup(e, 'question')], ['model', '/Game/Weapons/Art/SM_Rifle', 'Does this weapon look and feel right?']);
  assert.match(await setup(e, 'about'), /^Weapon\. /); assert.match(e.d.querySelector('.rk').textContent, /Does this weapon look and feel right\?/);
  const values = await e.py('out = {v["name"].rsplit("/", 1)[-1]: v["value"] for v in W.session.setup["values"]}');
  assert.deepEqual(values, { 'Game_Weapons_WD_Rifle.Price': 1200, 'Game_Weapons_WD_Rifle.Rarity': 'Common', 'WD_Rifle.Damage': 24, 'WD_Rifle.Spread': 1.5 });
  const price = `import sys; X = next(m for n, m in sys.modules.items() if n.startswith("review_extension_weapons")) if 0 else None
from review_kit_core import extend; X = extend.items("values")[0].do; out = X.put.__globals__["BALANCE"]["/Game/Weapons/WD_Rifle"]["Price"]`;
  slide(e, 'price', 900); await e.until(async () => await e.py(price) === 900, 'the studio\'s own value, tried');
  slide(e, 'damage', 60); await e.until(async () => await e.py('out = RIFLE.props["Damage"]') === 60, 'the number of the weapon');
  await e.py('from review_kit_core import studio, team; RIFLE.props["Damage"] = 140.0; out = studio.look_over(team.shown(W.session.setup))').then((got) => assert.deepEqual(got.warn, ['WD_Rifle: it does 140 damage, more than any other weapon'])); await e.py('RIFLE.props["Damage"] = 60.0');
  e.click('[data-ue="hand"]'); const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form');
  assert.equal(form.elements.to.value, 'Kim', 'who the studio\'s own rule asks');
  assert.deepEqual(await e.py('out = sorted(team.files_of(W.session.setup))'), ['Content/Weapons/Art/SM_Rifle.uasset', 'Content/Weapons/WD_Rifle.uasset']);
  e.click('.ue-cancel'); e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel-name'), 'the first page');
  assert.equal(await e.py(price), 1200, 'put back when it closes'); assert.equal(await e.py('out = RIFLE.props["Damage"]'), 24);
  await e.py('W.session.on_open({"id": next(r["id"] for r in W.session.reviews())})'); await e.until(() => e.w.ReviewKit?.config && e.bar, 'the same review, opened again');
  assert.deepEqual([(await setup(e, 'type')).name, await e.py('import os; at = os.path.dirname(W.session.dir); out = len([n for n in os.listdir(at) if os.path.isdir(os.path.join(at, n))])')], ['Weapon', 1]);
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('two weapons picked together: their models side by side, each with its own numbers; what can\'t stand together opens alone and says so', { skip, timeout: 60000 }, async () => {
  let e = new Editor('extend two'); extensions(e);
  const pistol = 'PISTOL = weapon("WD_Pistol", Damage=12.0, Mesh=unreal.StaticMesh("/Game/Weapons/Art/SM_Pistol"))';
  await open(e, `${pistol}\nS["selected_assets"] = [RIFLE, PISTOL]`, 'WD_Rifle and WD_Pistol');
  assert.deepEqual(await e.py('out = [[c["label"], c["asset"]] for c in W.session.setup["compare"]]'), [['WD_Rifle', '/Game/Weapons/Art/SM_Rifle'], ['WD_Pistol', '/Game/Weapons/Art/SM_Pistol']]);
  const damage = await e.py('out = {v["name"].rsplit("/", 1)[-1]: v["value"] for v in W.session.setup["values"]}');
  assert.deepEqual([damage['WD_Rifle.Damage'], damage['WD_Pistol.Damage'], damage['Game_Weapons_WD_Pistol.Price']], [24, 12, 1200]);
  assert.deepEqual(await e.py('out = sorted(team.files_of(W.session.setup))', await e.py('from review_kit_core import team')), ['Art/SM_Pistol', 'Art/SM_Rifle', 'WD_Pistol', 'WD_Rifle'].map((n) => `Content/Weapons/${n}.uasset`));
  const sent = 'import json\nfrom review_kit_core import setup as RS\nout = RS.from_other(json.loads(json.dumps(RS.for_others(W.session.setup, W.session.stage.view_of))))["type"]';
  assert.deepEqual((await e.py(sent)).others, ['/Game/Weapons/WD_Pistol']); assert.deepEqual(e.pageErrors, []); await e.end();
  e = new Editor('extend alone'); extensions(e);
  await open(e, 'S["selected_assets"] = [RIFLE, FLASH]', 'WD_Rifle and MF_Rifle'); assert.equal(await setup(e, 'name'), 'WD_Rifle');
  await e.until(() => said(e, /^This is WD_Rifle alone\. What you selected with it can't stand beside it in one review\.$/), 'that the other one isn\'t in it'); await e.end();
});

test('something only the extension can show, by the frame; and it goes to a colleague, who needs the extension too', { skip, timeout: 90000 }, async () => {
  const e = new Editor('extend flash'); extensions(e);
  await open(e, 'S["selected_assets"] = [FLASH]', 'MF_Rifle');
  assert.equal(await setup(e, 'frames'), 30);
  const pitch = 'a = [x for x in unreal.EDITOR.actors if x.parts and getattr(x.parts[0], "mesh", None) is RIFLE_MESH]; out = [len(a), round(a[0].turn.pitch, 2)]';
  await stopAt(e, 0); await e.until(async () => (await e.py(pitch)).join() === '1,6', 'the kick at the first frame');
  await stopAt(e, 20); await e.until(async () => (await e.py(pitch)).join() === '1,0', 'and it is over');
  await stopAt(e, 0); await e.until(async () => (await e.py(pitch)).join() === '1,6', 'back to the first one');
  const sent = 'import json\nfrom review_kit_core import setup as RS\nsent = json.loads(json.dumps(RS.for_others(W.session.setup, W.session.stage.view_of)))';
  assert.equal(await e.py(`${sent}\nout = RS.from_other(sent)["type"]["own"]`), 'muzzle-flash');
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel-name'), 'the first page');
  assert.deepEqual((await e.py(pitch.replace(', round(a[0].turn.pitch, 2)', ''))), [0], 'nothing of it stays in the level');
  assert.match(await e.py(`from review_kit_core import extend
extend._all[:] = []
try:
    extend.builder(sent); out = ""
except RS.Problem as p:
    out = str(p)`), /This needs your studio's extension for Muzzle flash, which isn't here/); await e.end();
});

test('a colleague who has no extension yet is told which values can\'t be tried, and can review the rest', { skip, timeout: 60000 }, async () => {
  const a = new Editor('extend author'), b = new Editor('extend colleague'); extensions(a);
  for (const [e, who] of [[a, 'Ada'], [b, 'Kim']]) await e.py(`from review_kit_core import team, session; team.EVERY = session.SAME_EVERY = 0.2\nfrom review_kit_core.together import LIVE; LIVE.called("${who}"); S["user"] = "${who}"`);
  await open(a, 'S["selected_assets"] = [RIFLE]', 'WD_Rifle', () => /Live/.test(a.bar));
  a.click('[data-ue="menu"]'); a.click('[data-ue="hand"]');
  const form = await a.until(() => a.d.querySelector('.ue-sheet form'), 'the form'), loads = a.loads; form.elements.to.value = 'Kim';
  form.elements.to.dispatchEvent(new a.w.Event('input', { bubbles: true })); form.dispatchEvent(new a.w.Event('submit', { bubbles: true, cancelable: true }));
  await a.until(() => a.loads > loads && /Waiting for Kim/.test(a.d.querySelector('.ue-team')?.textContent), 'that it is handed over');
  cpSync(join(a.project, 'ReviewKit/team'), join(b.project, 'ReviewKit/team'), { recursive: true });
  await b.py(`${WEAPONS}\nS["selected_assets"] = []\nreview_window.open_window()`);
  (await b.until(() => [...b.d.querySelectorAll('#todo button')].find((x) => /WD_Rifle/.test(x.textContent)), 'the review in Kim\'s list')).click();
  await b.until(() => /Live/.test(b.bar) && said(b, /^Price and 1 more can't be tried here\. That needs your studio's extension, which isn't here or has a mistake\./), 'what can\'t be tried');
  slide(b, 'price', 1500); slide(b, 'damage', 30);
  await b.until(() => b.py('out = RIFLE.props["Damage"] == 30'), 'the model\'s own number in the editor');
  assert.ok(!said(b, /There is nothing at/)); assert.deepEqual(b.pageErrors, []); await a.end(); await b.end();
});

test('a mistake in an extension: said with its line, the window goes on, and the file is taken again once it is right', { skip, timeout: 90000 }, async () => {
  const e = new Editor('extend wrong'); e.mayFail = /review_extensions\/(broken|late)\.py/;
  extensions(e, { 'broken.py': 'from review_kit_core import extend\n\n@extend.check("Oops"\ndef oops(asset): return 1\n',
    'late.py': 'from review_kit_core import extend\n\n@extend.check("Late")\ndef late(asset):\n    return {}["x"]\n\n@extend.asset("Level", folder="/Game/Weapons", match=lambda a: a.endswith("Deagle"))\ndef show(asset):\n    return {"show": "/Game/Nothing/Here"}\n' });
  await e.py(`${WEAPONS}\nS["selected_assets"] = [RIFLE]\nreview_window.open_window()`);
  await e.until(() => /review_extensions\/broken\.py was left out, line 3/.test(e.d.body.textContent), 'the mistake, on the first page');
  const look = 'from review_kit_core import studio, extend; out = studio.look_over(["/Game/Weapons/WD_Rifle"])["warn"]';
  assert.deepEqual(await e.py(look), ['Your studio\'s extension Late has a mistake in review_extensions/late.py, line 5: KeyError: \'x\'.']);
  await e.py(look); await e.py(look); assert.deepEqual(await e.py(look), [], 'after three times it is left out');
  assert.match(await e.py('out = extend.wrong()'), /and 1 more/);
  await e.py('S["selected_assets"] = [weapon("WD_Deagle")]'); await e.until(() => /Review WD_Deagle/.test(e.d.getElementById('sel-name').textContent), 'the other one'); e.click('#sel');
  await e.until(() => said(e, /extension Level wants to show \/Game\/Nothing\/Here, which isn't there/), 'why it can\'t be shown');
  write(e, 'broken.py', '# nothing\n'); write(e, 'late.py', 'from review_kit_core import extend\n@extend.check("Late")\ndef late(asset):\n    return ["no"]\n');
  await e.until(() => said(e, /extensions were loaded again/), 'that they are loaded again', 15000);
  assert.deepEqual(await e.py('out = [extend.wrong(), studio.look_over(["/Game/Weapons/WD_Rifle"])["bad"]]'), ['', ['WD_Rifle: no']]);
  await e.py('from review_kit_core import engine; e2 = [l for l in S.get("log", []) if "Late" in str(l)]'); await e.end();
});

test('the studio\'s own rule for an approval, without the editor: asked, and never taken for a yes when it can\'t be read', { skip, timeout: 60000 }, async () => {
  const e = new Editor('extend gate'); extensions(e);
  mkdirSync(join(e.project, 'ReviewKit'), { recursive: true }); mkdirSync(join(e.project, 'Content/Weapons'), { recursive: true });
  writeFileSync(join(e.project, 'ReviewKit/settings.json'), JSON.stringify({ folders: { '/Game/Weapons': { approval: 'must' } } }));
  const file = join(e.project, 'Content/Weapons/WD_Rifle.uasset'); writeFileSync(file, 'rifle');
  const gate = () => { const r = spawnSync(py, [join(root, 'engines/window/review_kit_core/gate.py'), e.project, 'Content/Weapons/WD_Rifle.uasset'], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }); return [r.status, r.stdout, r.stderr]; };
  const put = (id, task) => e.py(`import os
from review_kit_core import gate, team
seen = {"Content/Weapons/WD_Rifle.uasset": gate.letters(${JSON.stringify(file)})}
team.SHELF.add("${id}", "handed", "Ada", {}, to=["Kim"], round=1, note="", name="WD_Rifle", source="data", asset="/Game/Weapons/WD_Rifle", mark="1", seen=seen, task="${task}"); S["user"] = "kim.lee"
team.SHELF.add("${id}", "answer", "Kim", {}, round=1, verdict="approved", mark="1", seen=seen); S["user"] = "ada.b"; out = os.listdir(team.place())`);
  await put('rifle-1', ''); let got = gate();
  assert.equal(got[0], 1); assert.match(got[1], /^NO {3}Content\/Weapons\/WD_Rifle\.uasset: approved by Kim.*, but weapons need a task from the tracker/); assert.equal(got[2], '');
  await put('rifle-2', 'GUN-7'); got = gate(); assert.equal(got[0], 0, got[1]); assert.match(got[1], /^ok /);
  writeFileSync(join(at(e), '_shared.py'), 'WORDS = "say why"\n');
  writeFileSync(join(at(e), 'more.py'), 'from dataclasses import dataclass\nfrom review_kit_core import extend\nfrom review_extensions import _shared\n@dataclass\nclass Rule:\n    words: str\nRULE = Rule(_shared.WORDS)\n@extend.approval("Why", folder="/Game/Weapons")\ndef why(asset, review):\n    return RULE.words\n');
  got = gate(); assert.match(got[1], /approved by Kim.*, but say why/); assert.equal(got[2], ''); writeFileSync(join(at(e), 'more.py'), '');
  writeFileSync(join(at(e), 'rules.py'), 'import unreal\n' + readFileSync(join(at(e), 'rules.py'), 'utf8')); got = gate();
  assert.equal(got[0], 1); assert.match(got[1], /^NO {3}review_extensions\/rules\.py has a rule for approvals and can't be read: it needs the engine, so keep the rule in a file of its own/);
  await e.end();
});

// Another studio, with nothing like the examples: dialogue in a plugin of its own, a sound to show for it, and enemies whose numbers are in a table
const STORY = `
class Recoil(unreal.StructBase):
    """
    - \`\`up\`\` (float):  [Read-Write]
    """
class DialogueLine(unreal.DataAsset):
    """
    - \`\`pause\`\` (float):  [Read-Write] Before it is said
    - \`\`skippable\`\` (bool):  [Read-Write]
    - \`\`curve\`\` (Recoil):  [Read-Write]
    """
class ShoutedLine(DialogueLine): pass
LINE = ShoutedLine("/Story/Act1/DL_Hello"); LINE.props.update(pause=0.5, skippable=True, curve=Recoil(up=1.0))
LONG = DialogueLine("/Story/Act1/DL_Long"); LONG.props.update(pause=2.5, skippable=True, curve=Recoil(up=2.0))
VOICE = unreal.SoundWave("/Story/Voice/SW_Hello")
DT = unreal.DataTable("/Game/Data/DT_Enemies", {"Wolf": {"Health": 40.0, "Speed": 6.0}, "Bear": {"Health": 160.0, "Speed": 3.0}})
WOLF = unreal.Blueprint("/Game/Enemies/BP_Wolf").has({"Aggro": 12.0}, {})
`;
const LINES = `
from review_kit_core import extend
NEEDS = 1

@extend.asset("Line of dialogue", classes=["DialogueLine"], folder=["/Story", "/Game/Story"])
def line(asset):
    if asset.endswith("_Long"):
        raise extend.Problem("Nobody has recorded this line yet.")
    return {"show": "/Story/Voice/SW_Hello", "values": [asset + ".Pause", asset + ".Skippable", asset + ".Curve.Up"], "question": "Does it sound like her?", "about": "Act 1, said by the innkeeper"}

@extend.asset("Enemy", folder="/Game/Enemies")
def enemy(asset):
    return {"group": ["/Game/Data/DT_Enemies"], "values": ["/Game/Data/DT_Enemies.Wolf.Health"]}

@extend.values("Loc", folder="/Story")
class Loc:
    kept = {"Loud": True, "Color": "#ff8800", "Words": "Hello", "Takes": 3}
    def find(self, asset): return [extend.Value(k, v) for k, v in self.kept.items()]
    def put(self, asset, name, value): self.kept[name] = value
    def write(self, asset, values): self.kept.update(values)

@extend.check("Length", folder="/Story")
def length(asset): return ["too long", extend.warn("no subtitles")]
`;
async function story(e, python) {
  extensions(e, { 'story.py': LINES }); await e.py(`${STORY}\nS["selected_assets"] = [${python}]\nreview_window.open_window()`);
  await e.until(() => /^Review /.test(e.d.getElementById('sel-name')?.textContent || ''), 'what is selected'); e.click('#sel');
}
const kept = (e, k) => e.py(`from review_kit_core import extend; out = next(i for i in extend.items("values") if i.title == "Loc").do.kept["${k}"]`);

test('a line of dialogue opens as its sound: values of its own and from elsewhere are tried there too, and nobody has to record it again', { skip, timeout: 60000 }, async () => {
  const e = new Editor('extend line'); await story(e, 'LINE'); await e.until(() => e.w.ReviewKit?.config && e.bar, 'the review page', 20000);
  assert.deepEqual(await e.py('s = W.session.setup; out = [s["source"], s["asset"], s["question"], s["about"]]'), ['sound', '/Story/Voice/SW_Hello', 'Does it sound like her?', 'Act 1, said by the innkeeper']);
  const values = await e.py('out = {v["name"].rsplit("/", 1)[-1].split(".", 1)[1]: [v["kind"], v["value"]] for v in W.session.setup["values"]}');
  assert.deepEqual(values, { Volume: ['float', 1], Pitch: ['float', 1], Loud: ['bool', true], Color: ['color', '#ff8800'], Words: ['text', 'Hello'], Takes: ['int', 3], Pause: ['float', 0.5], Skippable: ['bool', true], 'Curve.Up': ['float', 1] });
  slide(e, 'takes', 5); await e.until(async () => await kept(e, 'Takes') === 5, 'the studio\'s own value');
  slide(e, 'pause', 0.8); await e.until(async () => await e.py('out = LINE.props["pause"]') === 0.8, 'the value of the line');
  assert.equal(await e.py('out = [W.session.toplay, W.session.recorder]').then((x) => JSON.stringify(x)), '[[],null]', 'no new recording for what nobody hears');
  assert.deepEqual(await e.py('from review_kit_core import studio, team; out = studio.look_over(["/Story/Act1/DL_Hello"])'), { bad: ['DL_Hello: too long'], warn: ['DL_Hello: no subtitles'], count: 1 });
  e.click('[data-ue="home"]'); await e.until(() => e.d.getElementById('sel-name'), 'the first page');
  assert.deepEqual([await kept(e, 'Takes'), await e.py('out = LINE.props["pause"]')], [3, 0.5], 'put back');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('a kind that says why it can\'t be reviewed, one with numbers behind it, and one whose numbers are in another asset', { skip, timeout: 60000 }, async () => {
  let e = new Editor('extend long'); await story(e, 'LONG'); await e.until(() => said(e, /^Nobody has recorded this line yet\.$/), 'the reason, in the studio\'s words'); await e.end();
  e = new Editor('extend shout'); extensions(e, { 'more.py': 'from review_kit_core import extend\n@extend.asset("Shout", match=lambda a: a.endswith("Hello"))\ndef shout(asset):\n    return {"show": "/Story/Voice/SW_Hello", "values": [asset + ".Pause"], "group": ["/Game/Data/DT_Enemies"]}\n' });
  await story(e, 'LINE'); await e.until(() => e.w.ReviewKit?.config && e.bar, 'the review page', 20000);
  assert.deepEqual(await e.py('out = [[v["name"].rsplit("/", 1)[-1], v["on"]] for v in W.session.setup["values"]][6:]'), [['DL_Hello.Pause', true], ['DT_Enemies.Wolf.Health', true], ['DT_Enemies.Wolf.Speed', true], ['DT_Enemies.Bear.Health', true], ['DT_Enemies.Bear.Speed', true]], 'the numbers behind what is heard');
  slide(e, 'wolf-health', 55); await e.until(async () => JSON.stringify(await e.py('out = [r.get("Health") for r in DT.rows.values()]')) === '[55,160]', 'tried in the table');
  assert.equal(await e.py('from review_kit_core import team; out = "Content/Data/DT_Enemies.uasset" in team.files_of(W.session.setup)'), true, 'an approval is for the table too'); await e.end();
  e = new Editor('extend enemy'); await story(e, 'WOLF'); await e.until(() => e.w.ReviewKit?.config && e.bar, 'the review page', 20000);
  assert.deepEqual(await e.py('out = [v["name"].rsplit("/", 1)[-1] for v in W.session.setup["values"]]'), ['BP_Wolf.Aggro', 'DT_Enemies.Wolf.Health', 'DT_Enemies.Wolf.Speed', 'DT_Enemies.Bear.Health', 'DT_Enemies.Bear.Speed']);
  assert.deepEqual(await e.py('from review_kit_core import team; out = sorted(team.files_of(W.session.setup))'), ['Content/Data/DT_Enemies.uasset', 'Content/Enemies/BP_Wolf.uasset'], 'an approval is for both');
  await e.end();
});
