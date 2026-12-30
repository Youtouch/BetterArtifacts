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
with open(os.path.join(here, "home.html"), encoding="utf-8") as f:
    home = f.read()
with open(os.path.join(here, "link.js"), encoding="utf-8") as f:
    home = home.replace("/*RK-LINK*/", f.read(), 1)
with open(os.path.join(here, "join.html"), encoding="utf-8") as f, open(os.path.join(here, "join.js"), encoding="utf-8") as j:
    join = f.read().replace("/*RK-JOIN*/", j.read(), 1)
sys.stdout.reconfigure(encoding="utf-8")
json.dump({"home": home, "join": join, "effect": S.page(effect, {"live": True}), "game": S.page(game, {"live": True, "shots": {}, "versions": []}),
           "setups": {"effect": effect, "game": game}}, sys.stdout)
