"""The Review menu for Unreal, against the stand-in module: test_unreal_panel.py <the Content/Python folder as it ships>."""
import json, os, re, sys, tempfile
here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, sys.argv[1]]
sys.dont_write_bytecode = True
import unreal
import review_kit_panel as r
import review_kit_bridge as rk
assert os.path.dirname(os.path.dirname(os.path.abspath(r.__file__))) == os.path.abspath(sys.argv[1]), "the one that ships"

shared = os.path.join(here, "..", "files", "engine-notes")
root = tempfile.mkdtemp()
os.environ["HOME"] = os.environ["USERPROFILE"] = root
unreal.Paths.ROOT = root
rk._INBOX.pop("root", None)
kit = os.path.join(root, "ReviewKit")

# every reader gives the same notes; when this fails after a change in connect/apps/review_notes.py: python3 test/py/engine_notes.py
from review_kit_panel import review_notes, review_page
import engine_notes
want, got = json.load(open(os.path.join(shared, "expected.json"), encoding="utf-8")), engine_notes.make(review_notes, review_page)
for part in want:
    for name in want[part]:
        assert got[part][name] == want[part][name], (part, name, got[part][name])
assert got == want
for text, one in want["ids"].items():
    assert r.slug(text) == one, text


def walk(menu, path=()):
    for section, (label, entries) in menu.sections.items():
        for e in entries:
            if isinstance(e, tuple):
                yield from walk(e[2], path + (e[0],))
            else:
                yield path + (e.label,), e


def menu():
    return list(walk(unreal.ToolMenus.get().menus["LevelEditor.MainMenu.Tools"]))


def choose(*path):
    """Chooses the entry whose path has these words, and gives what the dialogs said."""
    found = [e for p, e in menu() if len(p) - 1 == len(path) and all(w in x for w, x in zip(path, p[1:]))]
    assert len(found) == 1, (path, [p for p, _ in menu()])
    before = len(unreal.DIALOG["asked"])
    exec(found[0].command, {})
    return "\n".join(unreal.DIALOG["asked"][before:])


def has(*words):
    return any(all(w in " > ".join(p) for w in words) for p, _ in menu())


r.start()
assert {p[0] for p, _ in menu()} == {"Feedback and Pages"}
assert not os.path.exists(kit), "opening the editor makes no folder"
assert has("Let programs use this editor") and not has("Stop programs"), "nobody said yes to that"
assert "There is no .feedback.json file" in choose("Open feedback", "Look in my Downloads")

# feedback about this project's things
P = "/Game/FX/DA_Fire"
fire = unreal.ASSETS[P] = unreal.Obj(_name="DA_Fire", flame=unreal.Obj(rate=60.0), label="Camp")
hud = "addons/betterartifacts/demo/hud.tscn#"
sam = open(os.path.join(shared, "hud-sam.feedback.json"), encoding="utf-8").read()
for a, b in {hud + ".:warn_below": P + ".Flame.Rate", hud + "StyleBoxFlat_frame:border_color": P + ".Label", hud + "Mana:value": P + ".Mana", hud + "Health/Bar:color": P + ".Flame.Rate",
             hud + "Health/Label": "/Game/Maps/Town#BP_Door", hud + "Mana/Bar": "/Game/Maps/Cave.Cave:PersistentLevel.Rock_2"}.items():
    sam = sam.replace(a, b)
os.makedirs(os.path.join(root, "Downloads"))
os.makedirs(os.path.join(root, "Content", "Maps"))
for level in ("Town", "Cave"):
    open(os.path.join(root, "Content", "Maps", level + ".umap"), "w").close()
with open(os.path.join(root, "Downloads", "hud-sam.feedback.json"), "w", encoding="utf-8") as f:
    f.write(sam)
assert "1 review with feedback" in choose("Open feedback", "Look in my Downloads")
assert "7 notes" in choose("Open feedback", "Low health warning, round 1: Sam")
os.makedirs(os.path.join(kit, "in"))
with open(os.path.join(kit, "in", "hud-lee.feedback.json"), "w", encoding="utf-8") as f:
    f.write(open(os.path.join(shared, "hud-lee.feedback.json"), encoding="utf-8").read())
r.panel.looked = 0
r.panel.tick()
assert "7 notes" in choose("Open feedback", "Low health warning, round 1: Lee")
assert len(r.panel.docs) == 2, "another reviewer of the same round joins the first"
section = unreal.ToolMenus.get().menus["LevelEditor.MainMenu.Tools.BetterArtifactsFeedback"].sections["Notes"][0]
assert section == "Low health warning, round 1, from Lee, Sam", section
assert has("On Calm until it matters (2 to do)", "Sam: I never saw it blink (high priority)", "Show it"), menu()
assert has("On Loud and early (3 to do)", "✓ Sam: empty here"), "a colleague resolved it"
assert has("Sam: Keep on frame")

choose("On Calm", "I never saw", "Show it")
assert unreal.BROWSED == [P], unreal.BROWSED
unreal.EditorActorSubsystem.actors = [unreal.Actor("BP_Door_C_1", "BP_Door"), unreal.Actor("Rock_2", "Big rock")]
assert choose("On Loud", "bigger numbers", "Show it") == ""
assert unreal.EditorActorSubsystem.selected == ["BP_Door_C_1"]
unreal.DIALOG["answer"] = "NO"
choose("On Loud", "枠をもう", "Show it")
assert unreal.UnrealEditorSubsystem.level == "/Game/Maps/Town", "it asks before it opens another level"
unreal.DIALOG["answer"], unreal.EditorLoadingAndSavingUtils.saved = "YES", False
choose("On Loud", "枠をもう", "Show it")
assert unreal.UnrealEditorSubsystem.level == "/Game/Maps/Town", "and never drops unsaved changes"
unreal.EditorLoadingAndSavingUtils.saved = True
choose("On Loud", "枠をもう", "Show it")
assert unreal.UnrealEditorSubsystem.level == "/Game/Maps/Cave" and unreal.EditorActorSubsystem.selected == ["Rock_2"]
for place, why in {"/Game/Maps/Cave#Gone": "/Game/Maps/Cave is open, but it has no Gone any more", "/Game/Gone.X": "/Game/Gone isn't in this project", "Assets/A.prefab": "not something in this project"}.items():
    try:
        r.show(place)
        raise AssertionError(place)
    except r.Problem as e:
        assert why in str(e), e
assert "Lee: Same here, on a phone" in choose("On Calm", "I never saw", "Read it")

assert "Mark a note as done or answer one first." in choose("Write replies")
choose("On Calm", "I never saw", "Mark as done")
unreal.FORMS[:] = [{"answer": "Really,\nhow big?"}, None]
choose("On Loud", "bigger numbers", "Answer...")
choose("On Loud", "Keep on frame", "Answer...")  # Cancel
assert has("✓ Sam: I never saw") and has("bigger numbers", "Change your answer...")
assert "godot-hud-r1-sam.reply.json is in ReviewKit/replies" in choose("Write replies")
reply = json.load(open(os.path.join(kit, "replies", "godot-hud-r1-sam.reply.json"), encoding="utf-8"))
assert reply["replies"] == {"a#1": {"status": "done", "text": "Done."}, "b#1": {"status": "question", "text": "Really, how big?"}}, reply

unreal.DIALOG["answer"] = "NO"
said = choose("Apply Sam's pick: Loud and early")
assert "DA_Fire.Flame.Rate: 60.0 → 0.5" in said and "DA_Fire.Label: Camp → #ff4d4d" in said and "DA_Fire.Mana: left as it is" in said and "loose=4: left for you" in said, said
assert fire.props["flame"].props["rate"] == 60.0, "nothing is written before the yes"
unreal.DIALOG["answer"] = "YES"
said = choose("Apply Sam's pick: Loud and early")
assert fire.props["flame"].props["rate"] == 0.5 and "2 values written" in said and unreal.SAVED[-1] == P, said
assert not has("Apply Lee's pick"), "a pick with nothing to write has no entry"

# a merged file joins no file it doesn't have: the one opened last takes its place
merged = r.Panel()
merged.keep = merged.look = lambda *a: None
for f, n in (("door-merged", 12), ("door-lee", 1), ("door-ana", 8), ("door-merged", 12)):
    merged.open([os.path.join(shared, f + ".feedback.json")])
    assert len(merged.notes) == n, (f, len(merged.notes))
assert merged.facts(merged.notes[0]) == "Change, at 0.40 s, 1.25 s, also on Fast. From Ana.", merged.facts(merged.notes[0])

# the state survives the editor closing
r.stop()
r.panel = r.Panel()
r.panel.added = True
r.start()
assert has("✓ Sam: I never saw") and has("bigger numbers", "Change your answer...")


def frames(n=5):
    for _ in range(n):
        r.panel.tick()


# send to review
assert not has("Make the page")
png = open(os.path.join(here, "..", "..", "engines", "godot", "icon.png"), "rb").read()
for _ in range(2):
    choose("Take a picture of the viewport")
    frames(2)
    with open(unreal.PENDING_SHOTS.pop(), "wb") as f:
        f.write(png)
    frames()
assert has("Versions (2)", "Today", "Rename...") and has("Versions (2)", "Version 2", "Move up")
unreal.FORMS[:] = [{"version_name": "Bigger </script>"}, None, {"page_title": "Bar <test> & 体力", "question": "", "round_number": "x"}]
choose("Versions", "Version 2", "Rename...")
assert choose("Make the page") == "The review page", "Cancel makes no page"
assert not os.path.exists(os.path.join(kit, "pages"))
said = choose("Make the page")
assert "bar-test-601c60-r1.html is in ReviewKit/pages" in said, said
assert unreal.OPENED[-1].startswith("file://") and unreal.OPENED[-1].endswith("bar-test-601c60-r1.html")
html = open(os.path.join(kit, "pages", "bar-test-601c60-r1.html"), encoding="utf-8").read()
spec = json.loads(re.search(r'id="rk-config">\n(.*?)\n</script>', html, re.S).group(1))
assert [o["label"] for o in spec["options"]] == ["Today", "Bigger </script>"] and spec["title"] == "Bar <test> & 体力", spec
json.dump(spec, open(sys.argv[2], "w")) if len(sys.argv) > 2 else None

# its notes lead back to the level the picture is of
with open(os.path.join(kit, "in", "back.feedback.json"), "w") as f:
    json.dump({"review": "bar-test-601c60", "round": 1, "options": {"mine-1": {"from": "today", "marks": [{"n": 1, "kind": "pin", "on": [], "at": [0.1, 0.1], "meaning": "idea"}]}}}, f)
r.panel.looked = 0
r.panel.tick()
choose("Open feedback", "bar-test-601c60, round 1")
assert r.panel.notes[0]["place"] == "/Game/Maps/Cave" and r.panel.state["round"] == 2
assert choose("On mine-1", "Idea", "Show it") == ""

choose("Take a picture of the viewport")
frames(700)
assert "No picture came" in unreal.DIALOG["asked"][-1]
choose("Versions", "Bigger", "Take it off the list")
assert has("Versions (1)")
assert not [x for x in unreal.LOG if str(x).startswith("WARN") and "DA_Fire.Mana" not in x], unreal.LOG
r.stop()
print("unreal panel ok")
