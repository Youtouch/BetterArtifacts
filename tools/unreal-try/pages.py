"""The review window's own pages for the version to try in a browser (tools/unreal-try.mjs): python3 pages.py <Content/Python>.

They come from the same code as in Unreal (engines/window/review_kit_core/setup.py), so what people try is the real window.
"""
import importlib.util
import json
import os
import sys

here = os.path.join(sys.argv[1], "review_kit_core")
spec = importlib.util.spec_from_file_location("setup", os.path.join(here, "setup.py"))
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)
S.ENGINE["name"] = "Unreal"

NAME = "NS_BulletTrail"
BESIDES = {  # what else can be reviewed here (things.js draws them): its name, frames, frames a second, cameras, what is said about it
    "animation": ("/Game/Characters/A_SoldierRun", 23, 30, ("front", "side", "angle", "above"), "0.73 s, 23 frames at 30 a second"),
    "model": ("/Game/Props/SM_AmmoCrate", 36, 12, ("front", "side", "above", "close"), "3 levels of detail, 2 materials"),
    "material": ("/Game/Materials/MI_PaintedMetal", 36, 12, ("ball", "box", "flat", "close"), "An instance of M_Painted"),
}
VALUES = [  # what Unreal would answer: the kind of each value and what it is today
    ("User.Speed", "float", 400.0, 100, 700), ("User.Length", "float", 2.5, 0.5, 14), ("User.Lead", "float", 0.0, 0, 14),
    ("User.Width", "float", 3.0, 1, 12), ("User.Fade", "float", 1.6, 0.4, 4), ("User.Bright", "float", 1.0, 0.2, 3),
    ("User.Color", "color", "#ffc46b", None, None), ("User.Smoke", "float", 0.0, 0, 1), ("User.SmokeLife", "float", 0.3, 0.05, 0.45),
]


def cam(id_, name, where):
    return {"id": id_, "name": name, "from": where, "on": True}


def setup(source, cameras):
    s = S.new_setup(source, "/Game/FX/" + NAME, NAME)
    s["values"] = [S.clean_value({"name": n, "kind": k, "value": v, "min": lo, "max": hi}) for n, k, v, lo, hi in VALUES]
    s.update(frames=33, fps=60, cameras=cameras)
    return s


effect = setup("effect", [cam("shooter", "Shooter", "placed for you"), cam("side", "Side", "placed for you"), cam("target", "Target", "placed for you"), cam("muzzle", "Muzzle", "placed for you")])
game = setup("game", [cam("client-1", "Client 1 (fires)", "what this player sees"), cam("client-2", "Client 2", "what this player sees"), cam("side", "Side", "placed for you"), cam("muzzle", "Muzzle", "placed for you")])
game["review"] += "-in-game"
game["shots"] = [{"id": "shot-1", "label": "Shot 1", "summary": "Caught in the game, 2 players.", "tokens": {}}]
# a stretch of the running game: the soldier runs and jumps (things.js draws it)
moment = S.new_setup("game", "/Game/Maps/L_Yard", "L_Yard")
moment.update(review="l-yard-in-game", moment=1, frames=60, fps=60, cameras=[cam("player", "Player", "what this player sees"), cam("side", "Side", "goes with Player"), cam("front", "Front", "goes with Player")])
moment["shots"] = [dict(game["shots"][0], summary="Caught in the game.")]
setups = {"effect": effect, "game": game, "moment": moment}
for source, (path, frames, fps, cams, about) in BESIDES.items():
    s = setups[source] = S.new_setup(source, path, path.rsplit("/", 1)[-1])
    s.update(frames=frames, fps=fps, about=about, cameras=[cam(c, c.capitalize(), "placed for you") for c in cams])
setups["model"]["lods"] = 3
setups["material"]["values"] = [S.clean_value(v) for v in (
    {"name": "Material.Tint", "kind": "color", "value": "#b8531f"}, {"name": "Material.Roughness", "kind": "float", "value": 0.35, "min": 0.05, "max": 1}, {"name": "Material.Wear", "kind": "float", "value": 0.4, "min": 0, "max": 1})]
# a second paint, alone and beside the first one
other = setups["material-b"] = json.loads(json.dumps(setups["material"]))
other.update(asset="/Game/Materials/MI_PaintedMetal_B", name="MI_PaintedMetal_B", review="mi-painted-metal-b")
for v, new in zip(other["values"], ("#27658c", 0.12, 0.7)):
    v["value"] = new
both = setups["pair"] = json.loads(json.dumps(setups["material"]))
both.update(name="MI_PaintedMetal and MI_PaintedMetal_B", review="mi-painted-metal-pair", compare=[
    {"id": id_, "label": s["name"], "asset": s["asset"], "about": s["about"], "values": {v["name"]: v["value"] for v in s["values"]}} for id_, s in (("first", setups["material"]), ("second", other))])
# an interface screen, with the sizes and the scale that Unreal starts a project with (screens.js draws it)
s = setups["screen"] = S.new_setup("screen", "/Game/UI/WBP_CombatHUD", "WBP_CombatHUD")
s.update(frames=45, fps=60, about="9 parts, 2 animations", animations=["BossIntro", "TakeDamage"], cameras=[
    dict(cam(id_, name, "%d \u00d7 %d%s" % (w, h, more)), screen=[w, h], laid=laid) for id_, name, w, h, more, laid in (
        ("Full-HD", "Full HD", 1920, 1080, "", [1920, 1080]), ("ultrawide", "Ultrawide", 3440, 1440, ", interface at 133%", [2578, 1079]), ("handheld", "Handheld", 1280, 800, ", interface at 74%", [1729, 1081]))])
s["values"] = [S.clean_value(v) for v in (
    {"name": "Screen.Ammo", "kind": "int", "value": 24, "min": 0, "max": 40}, {"name": "Screen.BossName.Text", "kind": "text", "value": "THE WARDEN"},
    {"name": "Screen.Objective.Text", "kind": "text", "value": "Hold the yard until the crane arrives"}, {"name": "Screen.BossHealth.Percent", "kind": "float", "value": 0.82, "min": 0, "max": 1},
    {"name": "Screen.Health.Percent", "kind": "float", "value": 0.64, "min": 0, "max": 1}, {"name": "Screen.BossHealth.FillColor", "kind": "color", "value": "#d8432f"})]
# and a sound that is made from numbers: the page gets the recording when it is opened (screens.js makes it)
s = setups["sound"] = S.new_setup("sound", "/Game/Audio/MS_RifleShot", "MS_RifleShot")
s.update(media={"today": {"file": "today.wav", "about": "0.81 s, mono"}})
s["values"] = [S.clean_value(v) for v in ({"name": S.VOLUME, "kind": "float", "value": 1.0, "min": 0, "max": 2}, {"name": S.PITCH, "kind": "float", "value": 1.0, "min": 0.4, "max": 2},
                                          {"name": "Sound.Punch", "kind": "float", "value": 0.6, "min": 0, "max": 1}, {"name": "Sound.Tail", "kind": "float", "value": 0.35, "min": 0, "max": 1})]
# gameplay values: the soldier runs and jumps with them (things.js draws it)
s = setups["data"] = S.new_setup("data", "/Game/Characters/BP_SoldierMovement", "BP_SoldierMovement")
s.update(frames=1, review=s["review"] + "-values", cameras=[cam("view", "Your view", "the game, or the viewport")])
s["values"] = [S.clean_value(dict(v, name="%s.%s" % (s["asset"], v["name"]))) for v in (
    {"name": "Run.Speed", "kind": "float", "value": 520.0, "min": 150, "max": 900, "help": "How fast it runs, in centimetres a second"},
    {"name": "Run.Acceleration", "kind": "float", "value": 1800.0, "min": 200, "max": 4000, "help": "How soon it is at full speed after it lands or turns"},
    {"name": "Jump.Speed", "kind": "float", "value": 420.0, "min": 0, "max": 900, "help": "How hard it leaves the ground"},
    {"name": "Jump.Gravity", "kind": "float", "value": 1.0, "min": 0.3, "max": 3, "help": "1 is as on Earth. More is snappier"},
    {"name": "Jump.Double", "kind": "bool", "value": False, "help": "A second jump at the top of the first one"})]


def logic(now):
    """Its jump as a graph: as it is now, or as it was submitted, before there was a second jump."""
    flow = {"!": "exec", "?": "bool", "#": "int", ".": "float", "v": "struct", "o": "object"}
    names = {"!": "exec", "?": "bool", "#": "int", ".": "float", "v": "Vector", "o": "Sound Base"}

    def node(id_, kind, x, y, title, second="", ins=(), outs=(), **more):  # a pin: what goes through it, its name, and after a | what is typed in
        pin = lambda p, side: dict({"id": side + p.split("|")[0], "n": p[1:].split("|")[0], "t": names[p[0]], "g": flow[p[0]]}, **({"v": p.split("|")[1]} if "|" in p else {}))
        return dict({"id": id_ * 4, "k": kind, "x": x, "y": y, "t": title, "s": second, "in": [pin(p, "i ") for p in ins], "out": [pin(p, "o ") for p in outs]}, **more)
    link = lambda a, out, b, into: [a * 4, "o " + out, b * 4, "i " + into]
    jump = [node("a1", "comment", -40, -90, "Jump" if not now else "Jump, and once more in the air", w=1500, h=560, color="#3f7fbf"),
            node("b2", "event", 0, 0, "EnhancedInputAction IA_Jump", outs=("!Triggered", "!Started", "!Completed", "vAction Value")),
            node("c3", "call", 860, 0, "Launch Character", "Target is Character", ("!", "oTarget", "vLaunch Velocity", "?XYOverride|false", "?ZOverride|%s" % ("true" if now else "false")), ("!",)),
            node("d4", "pure", 560, 190, "Make Vector", "", (".X|0.0", ".Y|0.0", ".Z"), ("vReturn Value",)), node("e5", "get", 360, 290, "Jump Speed", outs=(".Jump Speed",)),
            node("f6", "event", 0, 620, "Event On Landed", outs=("!", "oHit")), node("a7", "set", 380, 620, "Set Jumps Left", "", ("!", "#Jumps Left|%d" % (2 if now else 1)), ("!", "#"), c="Counted again on the ground")]
    links = [link("e5", ".Jump Speed", "d4", ".Z"), link("d4", "vReturn Value", "c3", "vLaunch Velocity"), link("f6", "!", "a7", "!")]
    if now:
        jump += [node("b8", "flow", 520, 0, "Branch", "", ("!", "?Condition"), ("!true", "!false")), node("c9", "pure", 250, 150, "Can Jump Again", "Target is Soldier Movement", ("oTarget",), ("?Yes",)),
                 node("da", "set", 1210, 0, "Set Jumps Left", "", ("!", "#Jumps Left"), ("!", "#")), node("eb", "op", 980, 300, "-", "Subtract", ("#A", "#B|1"), ("#",)), node("fc", "get", 800, 310, "Jumps Left", outs=("#Jumps Left",))]
        links += [link("b2", "!Started", "b8", "!"), link("c9", "?Yes", "b8", "?Condition"), link("b8", "!true", "c3", "!"), link("c3", "!", "da", "!"), link("eb", "#", "da", "#Jumps Left"), link("fc", "#Jumps Left", "eb", "#A")]
    else:
        jump += [node("ad", "call", 1210, 0, "Play Sound at Location", "Target is Gameplay Statics", ("!", "oSound|S_Jump", "vLocation"), ("!",))]
        links += [link("b2", "!Started", "c3", "!"), link("c3", "!", "ad", "!")]
    again = [node("be", "ends", 0, 0, "Can Jump Again", outs=("!",)), node("cf", "ends", 520, 0, "Return Node", ins=("!", "?Yes")), node("d0", "pure", 260, 110, "Greater", "", ("#A", "#B|0"), ("?",)), node("e0", "get", 60, 130, "Jumps Left", outs=("#Jumps Left",))]
    return [{"name": "Event Graph", "nodes": jump, "links": links}] + ([{"name": "Can Jump Again", "nodes": again, "links": [link("be", "!", "cf", "!"), link("e0", "#Jumps Left", "d0", "#A"), link("d0", "?", "cf", "?Yes")]}] if now else [])


sys.path.insert(0, sys.argv[1])
from review_kit_core import graphs as G, layout  # noqa: E402


def sheet(wide, high, u, v, k, n=1, turned=False):
    """A flat part of a model, in centimetres, and where it lies in the texture: from u, v with k of the texture for each centimetre. Cut into n by n."""
    points, places, corners = [], [], []
    for i in range(n + 1):
        for j in range(n + 1):
            x, y = wide * i / n, high * j / n
            points.append((x, y, 0.0))
            places.append((u + (y if turned else x) * k, v + (x if turned else y) * k))
    for i in range(n):
        for j in range(n):
            a = i * (n + 1) + j
            corners += [a, a + n + 1, a + n + 2, a, a + n + 2, a + 1]
    return points, corners, places


def part(name, texture, sheets):
    out = {"name": name, "texture": [texture, texture, "T_AmmoCrate" if texture == 2048 else "T_Stencils"], "points": [], "corners": [], "places": []}
    for points, corners, places in sheets:
        first = len(out["points"])
        out["points"] += points
        out["places"] += places
        out["corners"] += [first + c for c in corners]
    return out


# the ammo crate: its walls and the lid, the hinges, two handles on the same place of the texture, and a stencil that has far more of it than the rest
CRATE = layout.for_page([
    part("Walls", 2048, [sheet(90, 45, 0.02, 0.02, 0.0052, 6), sheet(90, 45, 0.02, 0.27, 0.0052, 6), sheet(50, 45, 0.5, 0.02, 0.0052, 5), sheet(50, 45, 0.5, 0.27, 0.0052, 5), sheet(90, 50, 0.02, 0.52, 0.0052, 6)]),
    part("Lid", 2048, [sheet(92, 52, 0.5, 0.52, 0.0051, 8), sheet(92, 5, 0.02, 0.8, 0.0051, 4), sheet(92, 5, 0.02, 0.84, 0.0051, 4), sheet(52, 5, 0.02, 0.88, 0.0051, 3), sheet(52, 5, 0.3, 0.88, 0.0051, 3)]),
    part("Handles", 2048, [sheet(14, 4, 0.8, 0.02, 0.011, 5), sheet(14, 4, 0.8, 0.02, 0.011, 5), sheet(4, 4, 0.8, 0.08, 0.011, 2), sheet(4, 4, 0.8, 0.08, 0.011, 2)]),
    part("Hinges", 2048, [sheet(8, 6, 0.8, 0.15, 0.0026, 3), sheet(8, 6, 0.83, 0.15, 0.0026, 3), sheet(8, 6, 0.86, 0.15, 0.0026, 3)]),
    part("Stencil", 1024, [sheet(30, 12, 0.02, 0.02, 0.032, 2)])])

# what is set in each of them beside the values to try, as it is now and as it was submitted: the window says what differs
FACTS = {
    "data": ("change 48213, Kim", "The soldier can jump", [("Blueprint", [("Jump Max Hold Time", "0.15", "0"), ("Air Control", "0.35", "0.05")])]),
    "effect": ("change 48207, Sam", "Trails for the new rifle", [
        ("Trail", [("Sim Target", "GPU", "CPU"), ("Fixed Bounds", "yes", "yes")]), ("Trail, Spawn Per Unit", [("Spawn Spacing", "12", "20")]), ("Trail, Initialize Ribbon", [("Ribbon Width", "3", "4.5")]),
        ("Embers", [("Local Space", "no", "no")]), ("Embers, Spawn Rate", [("Spawn Rate", "120", "90")]), ("Embers, Drag", [("Drag", "1.5", None)]), ("Embers, Gravity Force", [("Gravity", None, "0, 0, -980")])]),
    "material": ("change 48190, Ines", "Paint for the crane", [("Material Instance", [("Parent", "M_Painted", "M_Painted"), ("Clear Coat", "0.6", "0"), ("Use Flakes", "yes", None), ("Two Sided", "no", "yes")])]),
}


def set_in(source, at):
    """[(part, [(name, value)])], now (1) or as submitted (2)."""
    got = [(part, [(v[0], v[at]) for v in values if v[at] is not None]) for part, values in FACTS[source][2]] if source in FACTS else []
    return G.listed([x for x in got if x[1]])


told = {}
for source, (change, why, _) in FACTS.items():
    has = G.Graphs()
    has.setup, has.tells, has.asked_for = setups[source], True, change
    has.graphs = G.clean((logic(True) if source == "data" else []) + set_in(source, 1))
    has.bases = {"submitted": ({"id": "submitted", "name": change, "words": why}, G.clean((logic(False) if source == "data" else []) + set_in(source, 2)))}
    has.compare_graphs()
    told[source] = has.graphs_for_page()
# a text to read and mark
TEXT = """# The bullet trail

The trail tells a player where a shot came from, in the time it takes to look up.

## What it has to do

- Be there on the first frame after the shot.
- Start at the muzzle, also for the other players.
- Be gone before the next shot, which is 100 ms later.

## How it looks

| Part | Today | Why |
|---|---|---|
| Width | 3 cm | Readable at 40 m on a handheld |
| Color | #ffc46b | The color of our side |
| Smoke | none | It hid the target in the last test |

A trail is brightest at its head. It must not glow through walls, and it should probably never be longer than the distance the bullet flew.

## Open

Do we want another color for armor piercing rounds?
"""
s = setups["text"] = S.new_setup("text", "Docs/bullet-trail.md", "bullet-trail.md")
text_page = S.dress(S.empty_page("The bullet trail", {"format": S.FORMAT, "review": "docs-bullet-trail", "round": 1, "title": "The bullet trail", "question": "Is this right? Mark what should change.",
                                                      "theme": {"accent": "#58a6ff"}, "text": {"files": [{"file": "Docs/bullet-trail.md", "id": "bullet-trail", "body": TEXT}]}}),
                    {"source": "text", "flat": True, "name": "bullet-trail.md", "frames": 1, "fps": 60, "cameras": [], "live": True, "writes": True, "share": True})
home = S.file("home.html").replace("/*RK-LINK*/", S.file("link.js"), 1)
join = S.file("join.html").replace("/*RK-JOIN*/", S.file("join.js"), 1)
sys.stdout.reconfigure(encoding="utf-8")
pages = {k: S.page(s, {"live": True, "graphs": told.get(k), "layout": CRATE if k == "model" else None, "media": {"today": "RK-SOUND"}, **({"shots": {}, "versions": []} if k in ("game", "moment") else {})}) for k, s in setups.items() if k != "text"}
pages["text"] = text_page
json.dump({"home": home, "join": join, **pages, "setups": setups}, sys.stdout)
