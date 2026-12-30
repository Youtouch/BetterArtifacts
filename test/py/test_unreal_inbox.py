"""The Unreal bridge's inbox, captures, command line and digest parsing, against the stand-in module."""
import json, os, sys, tempfile, time
here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, os.path.join(here, "..", "..", "engines", "unreal")]
import unreal
import review_kit_bridge as rk

flame = unreal.Obj(rate=60.0, size_end=4, glow=True)
asset = unreal.Obj(_name="DA_Campfire", flame=flame, label="Camp fire")
unreal.ASSETS["/Game/FX/Campfire/DA_Campfire"] = asset
P = "/Game/FX/Campfire/DA_Campfire"

# The digest's APPLY line: later entries of the same asset start with "."
digest = f"""REVIEW campfire r1: Campfire
PICK b "Bigger"
APPLY b: {P}.Flame.Rate=120; .Flame.SizeEnd=7; .Flame.Glow=false; loose=3"""
review, option, values, loose = rk.parse_apply_line(digest)
assert (review, option) == ("campfire", "b"), (review, option)
assert values == {f"{P}.Flame.Rate": "120", f"{P}.Flame.SizeEnd": "7", f"{P}.Flame.Glow": "false"}, values
assert loose == ["loose=3"], loose
# Unity's form parses the same way, and a color value's # is not a path.
_, _, v2, l2 = rk.parse_apply_line("APPLY a: Assets/UI/T.asset#accent=#2ee6c5; #grid.columns=8; tint=#ffffff")
assert v2 == {"Assets/UI/T.asset#accent": "#2ee6c5", "Assets/UI/T.asset#grid.columns": "8"}, v2
assert l2 == ["tint=#ffffff"], l2

root = tempfile.mkdtemp()
unreal.Paths.ROOT = root
rk.start_inbox()
tick = [t for t in unreal.TICKS if t][-1]


def send(name, cmd, frames=20):
    path = os.path.join(root, "ReviewKit", "inbox", name + ".json")
    with open(path, "w") as f:
        json.dump(cmd, f)
    out = os.path.join(root, "ReviewKit", "outbox", name + ".json")
    for _ in range(frames):
        rk._INBOX["polled"] = 0
        tick(0.016)
        unreal.land_shots()
        if os.path.exists(out):
            with open(out) as f:
                return json.load(f)
    raise AssertionError(f"no answer to {name}")


r = send("ping", {"cmd": "ping"})
assert r["ok"] and r["summary"] == "pong", r

r = send("export", {"cmd": "export", "target": P, "fields": {"Flame.Rate": [0, 400], "Label": None}, "group": "Fire"})
assert r["ok"] and r["tokens"]["flame-rate"] == f"0..400 =60.0 @Fire ~{P}.Flame.Rate", r

r = send("shots", {"cmd": "capture", "out": "ReviewKit/fire/captures",
                   "options": {"today": {}, "b": {f"{P}.Flame.Rate": "200"}}})
assert r["ok"], r
assert [os.path.basename(f) for f in r["files"]] == ["today.png", "b.png"], r
assert asset.props["flame"].props["rate"] == 60.0, "values are put back after the capture"

unreal.DIALOG["answer"] = "NO"
r = send("no", {"cmd": "apply", "feedback": digest})
assert not r["ok"] and "cancelled" in r["error"], r
assert asset.props["flame"].props["rate"] == 60.0

unreal.DIALOG["answer"] = "YES"
r = send("yes", {"cmd": "apply", "feedback": digest})
assert r["ok"] and len(r["applied"]) == 3, r
assert {"src": f"{P}.Flame.Rate", "was": "60.0", "now": "120"} in r["applied"], r
assert r["skipped"] == [{"token": "loose=3", "why": "no ~path"}], r
assert asset.props["flame"].props["rate"] == 120.0 and asset.props["flame"].props["glow"] is False

r = send("bad", {"cmd": "warp"})
assert not r["ok"] and "unknown cmd" in r["error"], r

# Command line (editor closed): no dialog, the answer goes to the result file.
asked = len(unreal.DIALOG["asked"])
with open(os.path.join(root, "cmd.json"), "w") as f:
    json.dump({"cmd": "apply", "feedback": {"review": "campfire", "apply": {"option": "c", "set": [
        {"token": "flame-rate", "value": "90", "src": f"{P}.Flame.Rate"}]}}}, f)
r = rk.main(["--command", "cmd.json", "--result", "ReviewKit/result.json"])
with open(os.path.join(root, "ReviewKit", "result.json")) as f:
    assert json.load(f) == r
assert r["ok"] and asset.props["flame"].props["rate"] == 90.0, r
assert len(unreal.DIALOG["asked"]) == asked, "the command line never opens a dialog"
# Two values for one field: the later one is written, and the result names both.
r = rk.run_command({"cmd": "apply", "confirm": False, "feedback": {"review": "campfire", "apply": {"option": "d", "set": [
    {"token": "rate-old", "value": "80", "src": f"{P}.Flame.Rate"}, {"token": "flame-rate", "value": "95", "src": f"{P}.Flame.Rate"}]}}})
assert r["ok"] and asset.props["flame"].props["rate"] == 95.0, r
assert r["twice"] == ["DA_Campfire.Flame.Rate (80 then 95)"] and "Two values for one field" in r["summary"], r
assert rk.parse_apply_line(f"APPLY e: {P}.Flame.Rate=1; .Flame.Rate=1")[2].twice == [], "the same value twice is not a clash"
r = rk.run_command({"cmd": "capture"})
assert not r["ok"] and "editor running" in r["error"]

# The plugin's menu: yes/no first, then a dialog with the result.
unreal.DIALOG["answer"] = "YES"
r = rk.apply_from_menu(f"APPLY a: {P}.Flame.Rate=75; .Flame.Missing=1")
assert r["ok"] and asset.props["flame"].props["rate"] == 75.0, r
assert "applied option a" in unreal.DIALOG["asked"][-1] and "skipped" in unreal.DIALOG["asked"][-1], unreal.DIALOG
r = rk.apply_from_menu("no apply line here")
assert not r["ok"] and "pick an option" in unreal.DIALOG["asked"][-1], r

# The folder can come with source control, so the plugin's own start asks once on each computer before anything runs.
rk.stop_inbox()
root = unreal.Paths.ROOT = tempfile.mkdtemp()
rk._INBOX.pop("root", None)
rk.start_inbox(create=False)
tick = [t for t in unreal.TICKS if t][-1]
os.makedirs(os.path.join(root, "ReviewKit", "inbox"))
asked = len(unreal.DIALOG["asked"])
unreal.DIALOG["answer"] = "NO"
r = send("first", {"cmd": "ping"})
assert not r["ok"] and "hasn't allowed" in r["error"] and len(unreal.DIALOG["asked"]) == asked + 1, r
r = send("second", {"cmd": "apply", "confirm": False, "feedback": digest})
assert not r["ok"] and len(unreal.DIALOG["asked"]) == asked + 1, "asked once"
os.remove(os.path.join(root, "Saved", "ReviewKit", "agents.json"))
unreal.DIALOG["answer"] = "YES"
assert send("third", {"cmd": "ping"})["ok"]
unreal.DIALOG["answer"] = "NO"
r = send("quiet", {"cmd": "apply", "confirm": False, "feedback": digest})
assert not r["ok"] and "cancelled" in r["error"], "a command can't leave out the question"
unreal.DIALOG["answer"] = "YES"
for bad in ({"cmd": "capture", "out": "/tmp/elsewhere"}, {"cmd": "capture", "out": "../elsewhere"}, {"cmd": "capture", "options": {"../../x": {}}}):
    assert not send("bad", bad)["ok"], bad
with open(os.path.join(root, "ReviewKit", "settings.json"), "w") as f:
    json.dump({"off": ["agents"]}, f)
assert not send("off", {"cmd": "ping"})["ok"], "the studio's settings end it"

# The plugin starts the inbox at editor start without making the folder.
rk.stop_inbox()
empty = tempfile.mkdtemp()
rk.start_inbox(empty, create=False)
assert not os.path.exists(os.path.join(empty, "ReviewKit")), "create=False leaves the project alone"
[t for t in unreal.TICKS if t][-1](0.016)
rk.stop_inbox()
rk._INBOX.pop("root", None)
print("unreal inbox ok")
