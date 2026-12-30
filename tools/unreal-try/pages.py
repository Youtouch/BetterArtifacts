"""The review window's own pages for the version to try in a browser (tools/unreal-try.mjs): python3 pages.py <Content/Python>.

They come from the same code as in Unreal (engines/unreal/review_window/setup.py), so what people try is the real window.
"""
import importlib.util
import json
import os
import sys

here = os.path.join(sys.argv[1], "review_window")
spec = importlib.util.spec_from_file_location("setup", os.path.join(here, "setup.py"))
S = importlib.util.module_from_spec(spec)
spec.loader.exec_module(S)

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
setups = {"effect": effect, "game": game}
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
with open(os.path.join(here, "home.html"), encoding="utf-8") as f:
    home = f.read()
with open(os.path.join(here, "link.js"), encoding="utf-8") as f:
    home = home.replace("/*RK-LINK*/", f.read(), 1)
with open(os.path.join(here, "join.html"), encoding="utf-8") as f, open(os.path.join(here, "join.js"), encoding="utf-8") as j:
    join = f.read().replace("/*RK-JOIN*/", j.read(), 1)
sys.stdout.reconfigure(encoding="utf-8")
pages = {k: S.page(s, {"live": True, **({"shots": {}, "versions": []} if k == "game" else {})}) for k, s in setups.items()}
json.dump({"home": home, "join": join, **pages, "setups": setups}, sys.stdout)
