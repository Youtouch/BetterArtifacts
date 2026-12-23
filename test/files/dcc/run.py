"""Runs the Nuke or Maya add-on against the stand-in beside this file and prints what happened as JSON, for test/dcc.test.mjs.
    python run.py nuke|maya <staged add-on> <an empty folder>             without the window, so without Qt
    python run.py nuke|maya <staged add-on> <an empty folder> --window    with it, where PySide6 or PySide2 is installed"""
import json
import os
import sys
import types

here = os.path.dirname(os.path.abspath(__file__))
app, stage, out = sys.argv[1:4]
pack = "betterartifacts_" + app
sys.path[:0] = [here, os.path.join(stage, "betterartifacts") if app == "nuke" else stage]
if "--window" not in sys.argv:  # the package without its __init__, which brings the window
    package = types.ModuleType(pack)
    package.__path__ = [os.path.join(sys.path[1], pack)]
    sys.modules[pack] = package
made = {}


def feedback(page, who, extra=None):
    """What a reviewer of the page would send: a stretch, a drawing at a moment, a remark, odd words."""
    d = {"format": "betterartifacts.feedback/1.3", "review": page["review"], "round": page["round"], "reviewer": who, "stage": page["stage"], "pick": "a", "options": {}, "state": {"marks": []}}
    w, h = page["stage"]
    oid, v = page["options"][-1]
    clip = "step" in v["data"]
    d["options"][oid] = {"label": v["name"], "note": "Better, but [exec evil] $5 \\ <b>bold</b>\nsecond line", "marks": [
        {"n": 1, "id": "m1", "kind": "arrow", "at": [0.2, 0.2], "meaning": "dislike", "label": "", **({"t": 0.5} if clip else {})},
        {"n": 2, "id": "m2", "kind": "circle", "at": [0.5, 0.5], "meaning": "change", "label": "遅い 🎬, \"heavier\"", **({"span": [1.0, 1.5]} if clip else {})},
        {"n": 3, "id": "m3", "kind": "pin", "at": [0.9, 0.9], "meaning": "like", "label": "x" * 400, "resolved": {"by": "Lee"}}]}
    d["state"]["marks"] = [{"id": "m1", "opt": oid, "kind": "arrow", "x1": w * 0.2, "y1": h * 0.2, "x2": w * 0.5, "y2": h * 0.5},
                           {"id": "m2", "opt": oid, "kind": "circle", "x": w * 0.4, "y": h * 0.4, "w": w * 0.2, "h": h * 0.3}]
    d.update(extra or {})
    path = os.path.join(out, "%s-%s.feedback.json" % (page["review"], who or "nobody"))
    with open(path, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False)
    return path


def fails(do, *args):
    try:
        do(*args)
    except ValueError as e:
        return str(e)
    except Exception as e:  # noqa: BLE001
        return "%s: %s" % (type(e).__name__, e)


if app == "nuke":
    import nuke
    shot = os.path.join(out, "Shot 010_v003.nk")
    plate = nuke.nodes.Grade()
    seen = nuke.nodes.Viewer()
    seen.setInput(0, plate)
    nuke.root()["last_frame"].setValue(48)
    nuke.root().setModified(False)

    def saved(path):
        nuke.root()["name"].setValue(path.replace("\\", "/"))

    def scene():
        return {"nodes": [n.name() for n in nuke.root()._children], "modified": nuke.root().modified(), "undo": nuke._undo[0], "groups": len(nuke._groups), "log": list(nuke.log),
                "stickies": [[n["label"].value(), n.xpos(), n.ypos()] for n in nuke.allNodes("StickyNote")], "frame": nuke.root()._frame}

    def view(on):
        nuke._viewer[0] = nuke.ViewerWindow(seen) if on else None

    from betterartifacts_nuke.script import Script as Host
    log, broken = nuke.log, nuke.fail
else:
    from maya import cmds
    shot = os.path.join(out, "Shot 010_v003.ma")

    def saved(path):
        cmds._file[0] = path.replace("\\", "/")

    def scene():
        return {"bookmarks": [[cmds.getAttr(n + "." + k) for k in ("name", "timeRangeStart", "timeRangeStop", "color")] for n in cmds.ls(type="timeSliderBookmark")], "log": list(cmds.log),
                "frame": cmds.currentTime(query=True)}

    def view(on):
        cmds._panels.pop("modelPanel4", None)
        if on:
            cmds._panels["modelPanel4"] = "modelPanel"

    from betterartifacts_maya.scene import Scene as Host
    mine = cmds.createNode("timeSliderBookmark", name="mine")
    for k, value in (("timeRangeStart", 25), ("timeRangeStop", 30)):
        cmds.setAttr("mine." + k, value)
    cmds.setAttr("mine.name", "Contact", type="string")
    log, broken = cmds.log, cmds.fail

if "--window" in sys.argv:
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    saved(shot)
    view(True)
    addon = __import__(pack)
    window_of = addon.review_window
    qt = window_of.QtWidgets.QApplication([])
    said = []
    window_of.Window.tell = lambda self, words: said.append(words)
    window_of.Window.open_path = lambda self, path: made.setdefault("opened", []).append(os.path.basename(path))
    if app == "nuke":
        exec(compile(open(os.path.join(sys.path[1], "menu.py"), encoding="utf-8").read(), "menu.py", "exec"), {})
        review = nuke.menu("Nuke").items["Review"].items
        made["menu"] = list(review)
        review["Add this frame as a version"]()
        nuke.getInput = lambda prompt, default: "1 to 48"
        review["Add a range as a version…"]()
        review["Add a range as a version…"]()
        nuke.getInput = lambda prompt, default: "all"
        review["Add a range as a version…"]()
        review["Make the review page"]()
        w = window_of._open
    else:
        w = addon.show()
        for act in (w.add_frame, w.add_range, w.add_range, w.make_page):
            w.run(act)
    w.versions.item(1).setText("Heavier")  # as typing a name does
    w.title.setText("Ball hop")
    w.run(w.make_page)
    files = [feedback(w.desk.state["pages"][-1], who) for who in ("Sam", "Léa")]
    window_of.QtWidgets.QFileDialog.getOpenFileNames = staticmethod(lambda *a: (files, ""))
    w.tabs.setCurrentIndex(1)
    w.run(w.bring_notes)
    made["rows"] = [[w.table.item(i, k).text() for k in range(3)] for i in range(w.table.rowCount())]
    w.table.selectRow(2)
    w.table.cellClicked.emit(2, 0)
    made["frame"] = scene()["frame"]
    w.done.click()
    w.reply.setText("Slower now")
    w.reply.editingFinished.emit()
    qt.processEvents()
    w.grab().save(os.path.join(out, "window-notes.png"))
    w.run(w.write_replies)
    w.tabs.setCurrentIndex(0)
    qt.processEvents()
    w.grab().save(os.path.join(out, "window-send.png"))
    saved(os.path.join(out, "Other_v1.nk"))  # the artist opens another file: its own list, and not the fields of the last one
    w.title.setText("typed before")
    w.run(w._keep_fields)
    made["other"] = [w.title.text(), len(w.desk.versions), w.table.rowCount()]
    saved(shot)
    w.refresh()
    made["back"] = [w.title.text(), len(w.desk.versions), w.table.rowCount()]
    made.update(said=said, words=w.said.text(), scene=scene(), replies=sorted(os.listdir(os.path.join(out, "review", "replies"))))
    print(json.dumps(made))
    sys.exit()

from importlib import import_module  # noqa: E402
review_desk = import_module(pack + ".review_desk")
desk = review_desk.Desk(Host())
errors = made["errors"] = {}
errors["unsaved"] = fails(desk.open)
saved(shot)
desk.open()
view(False)
errors["no view"] = fails(desk.take_picture)
view(True)
broken[0] = "cancelled"
errors["stopped"] = fails(desk.take_clip, 1, 48)
broken[0] = None
errors["order"] = fails(desk.take_clip, 9, 1)
errors["empty"] = fails(desk.make_page)
made["nothing left"] = os.listdir(os.path.join(out, "review", "versions"))
before = scene()

desk.app.go(12, None)
desk.take_picture()
desk.app.go(30, None)
desk.take_picture()
made["pictures"] = desk.make_page()
kept = desk.state["pages"][-1]
one = feedback(kept, "")
desk.bring_notes([one])
made["picture notes"] = [[n["ref"], n["frames"]] for n in desk.notes]

for _ in range(2):
    desk.take_clip(1, 48)
desk.state["title"], desk.state["round"] = "Ball hop", 1
desk.versions[1]["name"] = "Heavier </script>"
made["clips"] = desk.make_page()
page = desk.state["pages"][-1]
sam, lee = feedback(page, "Sam"), feedback(page, "Léa", {"overall": "Nearly there", "lastRound": {"b#1": {"ok": False}}})
again = review_desk.Desk(Host()).open()  # Nuke and Maya were closed in between
made["said"] = again.bring_notes([sam, lee])
made["notes"] = [[n["ref"], n["who"], n["frames"], again.done(n), n["take"] and n["take"]["name"]] for n in again.notes]
made["round"], made["after"] = again.state["round"], scene()
again.answer(next(n for n in again.notes if n["ref"] == "a#1" and n["who"] == "Sam"), True, "")
again.answer(next(n for n in again.notes if n["ref"] == "a#2" and n["who"] == "Léa"), None, "Really?")
again.put_notes()
made["fewer"] = scene()
made["replies"] = again.write_replies()
again.remove_notes()
made["gone"] = scene()
errors["not feedback"] = fails(again.bring_notes, [made["clips"]])
errors["no answers"] = fails(again.write_replies)
long = again.take_clip(1, 1000)
made["long"] = [long["detail"], long["data"]["step"], long["data"]["fps"], long["data"]["count"]]
view(True)
if app == "maya":
    cmds._types.remove("timeSliderBookmark")
    made["no plug-in"] = again.bring_notes([sam])
    cmds.lose[0] = 2
    errors["lost"] = fails(again.take_clip, 1, 4)
else:
    group = nuke.nodes.Group()  # what is viewed can be inside a group
    group.begin()
    inside = nuke.nodes.Grade()
    group.end()
    nuke.activeViewer().node().setInput = None
    seen._inputs[0] = inside
    inside._size, inside._aspect = (1828, 1556), 2
    v = again.take_picture()
    made["in a group"] = [v["detail"], v["data"]["node"], v["data"]["size"], len(group._children)]
made["before"] = before
print(json.dumps(made))
