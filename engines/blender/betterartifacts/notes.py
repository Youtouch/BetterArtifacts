"""Brings the notes back: markers on the timeline, drawings on the camera view, spots on the model, and the list."""
import json
import math
import os

import blf
import bpy
from bpy.props import CollectionProperty, IntProperty, StringProperty
from bpy.types import Operator, OperatorFileListElement
from bpy_extras.io_utils import ImportHelper
from bpy_extras.view3d_utils import location_3d_to_region_2d
from mathutils import Matrix, Quaternion, Vector

from . import common, place
from .common import Problem, settings
from .review_notes import RGB, answer_of, notes_of, read_files, reply_docs

_busy = False  # while the add-on itself changes a value that has an update


def data_of(note):
    return json.loads(note.data) if note.data else {}


def made_markers(scene):
    return set(json.loads(settings(scene).markers or "[]"))


def option_items(s):
    # Blender keeps no copy of these strings, so they have to live somewhere
    key = s.options
    if _items.get("key") != key:
        _items["key"] = key
        _items["list"] = [("*", "All versions", "The notes of every version at once")] + [
            (oid, label, "Only the notes on %s" % label) for oid, label in json.loads(key or "[]")]
    return _items["list"]


_items = {}


# ---------- opening ----------

def page_for(scene, docs):
    """What was kept when the page was made. The newest one with these versions, since a page can be made again."""
    d, want = docs[0], {(oid, f.get("label")) for doc in docs for oid, f in doc["options"].items() if isinstance(f, dict) and not f.get("from")}
    pages = [json.loads(p.data) for p in reversed(settings(scene).pages) if p.review == d["review"] and p.round == d.get("round", 1)]
    for p in pages:
        if want <= {(oid, name) for oid, name, _ in p["options"]}:
            return p
    return pages[0] if pages else None


def frames_of(note, take, scene, tokens):
    """The note's moments as [first frame, last frame] in the scene. Page times have two decimals, so half of one is forgiven."""
    fps = take["fps"] if take and "fps" in take else common.fps_of(scene)
    if tokens.get("fps"):  # they changed the speed on the page while they looked
        fps = tokens["fps"]
    start, step = (take["start"], take["step"]) if take and "fps" in take else (scene.frame_start, 1)
    order, count = tokens.get("order"), take.get("count") if take else None

    def frame(t):
        i = math.floor(t * fps + 0.005 * fps + 1e-6)
        if order:
            i = order[max(0, min(len(order) - 1, i))]
        if count:
            i = max(0, min(count - 1, i))
        return start + i * step
    return [[frame(a), frame(b) if b is not None else frame(a)] for a, b in note["times"]]


def tokens_of(docs, note):
    """The clip's frame rate and frame order as the reviewer set them on that version, where they changed them."""
    f = docs[note["doc"]]["options"].get(note["option"]) or {}
    changed = {k: v[1] for k, v in (f.get("tokens") or {}).items() if isinstance(v, list) and len(v) == 2} if isinstance(f.get("tokens"), dict) else {}
    changed.update(f.get("values") or {} if isinstance(f.get("values"), dict) else {})
    out = {}
    fps, order = changed.get("shot-fps"), str(changed.get("shot-order") or "").replace(",", " ").replace("_", " ").split()
    if isinstance(fps, (int, float)) and fps > 0:
        out["fps"] = fps
    if order and all(x.isdigit() for x in order):
        out["order"] = [int(x) for x in order]
    return out


def load(scene, paths):
    """Fills the list from feedback files. Returns a line that says what came."""
    global _busy
    docs = read_files(paths)
    notes = notes_of(docs)
    if not notes:
        raise Problem("There are no notes in %s" % ("this file" if len(docs) == 1 else "these files"))
    s, page = settings(scene), page_for(scene, docs)
    takes = {oid: d for oid, _, d in page["options"]} if page else {}
    source = {oid: f.get("from") for d in docs for oid, f in d["options"].items() if isinstance(f, dict) and f.get("from")}
    # opening the files again, or with a colleague's this time, keeps what was ticked and answered
    whose = lambda d: (d["review"], d.get("round", 1), " ".join((d.get("reviewer") or "").lower().split()))
    was = [whose(d) for d in json.loads(s.docs or "[]")]
    kept = {(was[n.doc], n.ref, n.name): (n.done, n.answer) for n in s.notes if n.doc < len(was) and (n.done or n.answer)}
    place.clear(scene)
    remove_markers(scene)
    _busy = True
    try:
        s.notes.clear()
        labels = {}
        order = sorted(notes, key=lambda n: (n["times"][0][0] if n["times"] else math.inf))
        for n in order:
            of = source.get(n["option"], n["option"])  # their own version of an option shows that option's pictures
            take = takes.get(of)
            # a still model turns on the page's clock, which has nothing to do with the scene's
            still = page and page["kind"] == "MODEL" or n["model"] and not n["model"].get("clip")
            spans = [] if still else frames_of(n, take, scene, tokens_of(docs, n))
            item = s.notes.add()
            item.name, item.who, item.ref, item.meaning, item.option, item.doc = n["title"], n["who"], n["ref"], n["meaning"], n["option"], n["doc"]
            item.timed = bool(spans)
            item.frame = spans[0][0] if spans else take["frame"] if take and "frame" in take else scene.frame_current
            item.end = spans[0][1] if spans else item.frame
            item.done, item.answer = kept.get((whose(docs[n["doc"]]), n["ref"], n["title"]), (n["resolved"], ""))
            item.data = json.dumps({k: n[k] for k in ("shape", "model", "replies", "also", "tags", "priority", "label", "kind")}
                                   | {"spans": spans, "spot": n.get("spot"), "stage": docs[n["doc"]].get("stage"), "take": of})
            if n["option"]:
                labels.setdefault(n["option"], n["label"])
        s.docs = json.dumps([{"review": d["review"], "round": d.get("round", 1), "reviewer": d.get("reviewer") or ""} for d in docs])
        s.options = json.dumps([[k, v] for k, v in sorted(labels.items(), key=lambda x: (x[0] != "today", len(x[0]), x[0]))])
        picks = {d.get("pick") for d in docs if d.get("pick")}
        pick = next(iter(picks)) if len(picks) == 1 else None
        s.show = pick if pick in labels else next(iter(labels)) if len(labels) == 1 else "*"
        s.notes_at, s.replies = 0, ""
        if page and s.round == docs[0].get("round", 1):
            s.round += 1
    finally:
        _busy = False
    sync(scene)
    shown = sum(1 for n in s.notes if n.placed)
    rough = sum(1 for n in notes if n["shape"] and not n["shape"]["exact"])
    who = sorted({n["who"] for n in notes if n["who"]})
    words = ["%d note%s%s" % (len(notes), "" if len(notes) == 1 else "s", " from " + ", ".join(who) if who else "")]
    if not page:
        words.append("this file doesn't know the page, so times count from the scene's first frame")
    if rough:
        words.append("%d drawing%s came without %s shape and %s a pin where %s made" % (
            (rough, "", "its", "is", "it was") if rough == 1 else (rough, "s", "their", "are", "they were")))
    if len(labels) > 1 and s.show != "*" and not shown:
        words.append("choose another version to see its notes in the scene")
    return ". ".join(w[0].upper() + w[1:] for w in words)


# ---------- the scene ----------

def remove_markers(scene):
    ours = made_markers(scene)
    for m in [m for m in scene.timeline_markers if m.name in ours]:
        scene.timeline_markers.remove(m)
    settings(scene).markers = "[]"


def short(text, limit):
    """Cut to so many bytes: Blender's names hold 63, and fewer letters in other alphabets."""
    raw = text.encode("utf-8")
    return text if len(raw) <= limit else raw[:limit - 3].decode("utf-8", "ignore").rstrip() + "…"


def marker_name(note, taken, extra=""):
    ref = " (%s%s)" % (note.ref, extra)
    who = short(note.who, 20) + ": " if note.who else ""
    name = who + short(note.name, 63 - len((who + ref).encode("utf-8"))) + ref
    while name in taken:  # never the same as a marker of the artist's, since ours are found again by name
        name = short(name, 61) + " ·"
    return name


def shown_on(note, s, data):
    """The versions this note is shown on now."""
    on = [note.option] + [o for o in data.get("also", []) if o != note.option]
    return on if s.show == "*" else [o for o in on if o == s.show]


def sync(scene):
    """Puts the open notes of the chosen version in the scene, in place of what was there from the add-on."""
    s = settings(scene)
    docs = json.loads(s.docs or "[]")
    page = page_for_docs(scene, docs)
    takes = {oid: d for oid, _, d in page["options"]} if page else {}
    place.clear(scene)
    remove_markers(scene)
    taken, made, drawings, coll = {m.name for m in scene.timeline_markers}, [], {}, None
    now, sub, moved = scene.frame_current, scene.frame_subframe, False

    def drawing(key, name):
        nonlocal coll
        coll = coll or place.collection(scene)
        if key not in drawings:
            drawings[key] = place.Drawing(name, coll)
        return drawings[key]

    for note in s.notes:
        note.placed, note.anchor = False, None
        data = data_of(note)
        on = shown_on(note, s, data) if note.option else []
        if note.done or not on:
            continue
        for a, b in data["spans"]:
            names = [(marker_name(note, taken), a)]
            if b > a:
                names.append((marker_name(note, taken, " ends"), b))
            for name, frame in names:
                scene.timeline_markers.new(name, frame=frame)
                made.append(name)
        spans = data["spans"] or [[note.frame, note.frame]]
        for oid in on:
            take = takes.get(oid) or takes.get(data["take"]) or {}
            if data.get("model"):
                put_on_model(scene, note, data, take, page, drawing)
                break  # one spot on the model, whichever version
            if not data.get("shape"):
                break
            stage = data["stage"] or [1280, 720]
            size = take.get("size") or stage
            for a, b in spans:
                if "view" in take:
                    key, plane, camera = ("view", oid), place.ViewPlane(take["view"], size), None
                else:
                    camera = camera_of(scene, take, a)
                    if not camera:
                        continue
                    if camera.data.animation_data and scene.frame_current != a:  # its lens may be animated
                        scene.frame_set(a)
                        moved = True
                    key, plane = ("camera", camera.name), place.CameraPlane(camera, size)
                d = drawing(key, "Review notes, " + (camera.name if camera else "a free view"))
                obj = d.object()
                if camera and not obj.parent:
                    obj.parent = camera
                    k = camera.matrix_world.to_scale()  # a camera's own scale doesn't change what it sees
                    obj.scale = [1 / x if abs(x) > 1e-6 else 1 for x in k]
                elif not camera:
                    obj.matrix_world = Matrix(take["view"]["matrix"])
                shape = data["shape"]
                lines = [[plane.point(*place.on_picture(p, size, stage)) for p in line] for line in place.lines(shape, stage[0] / stage[1])]
                d.add(note.who, note.meaning, lines, a, max(b + 1, a + s.hold), plane.w * 0.0045)
                if not note.placed:
                    note.anchor, note.spot, note.placed = obj, plane.point(*place.on_picture(place.words_at(shape), size, stage)), True
    for d in drawings.values():
        d.close()
    s.markers = json.dumps(made)
    if moved:
        scene.frame_set(now, subframe=sub)


def page_for_docs(scene, docs):
    if not docs:
        return None
    s = settings(scene)
    want = {(oid, label) for oid, label in json.loads(s.options or "[]") if not oid.startswith("mine-")}
    pages = [json.loads(p.data) for p in reversed(s.pages) if p.review == docs[0]["review"] and p.round == docs[0]["round"]]
    return next((p for p in pages if want <= {(oid, name) for oid, name, _ in p["options"]}), pages[0] if pages else None)


def camera_of(scene, take, frame):
    """The camera the picture was taken through, or the one the scene has now when that one is gone."""
    name = take.get("camera", "")
    for f, cut in take.get("cuts") or []:
        if f <= frame:
            name = cut
    camera = scene.objects.get(name) if name else None
    return camera if camera and camera.type == "CAMERA" else common.camera_at(scene, frame)


def put_on_model(scene, note, data, take, page, drawing):
    model, shape = data["model"], data.get("shape")
    start, stage = min(0, scene.frame_start, scene.frame_preview_start), data["stage"] or [1280, 960]
    scale = max([t.get("scale", 1.0) for _, _, t in page["options"]] or [1.0]) if page else 1.0
    point = model.get("point")
    if isinstance(point, list) and len(point) == 3:
        at, spot, name = place.from_gltf(point), data.get("spot"), str(model.get("part") or "")
        if shape and shape["kind"] in ("pin", "text"):
            spot = spot or shape["points"][0]
    elif shape and "center" in take:  # drawn beside the model: on a plane through its middle, facing the way it was seen
        at, spot, name = Vector(take["center"]), [0.5, 0.5], ""
    else:
        return
    part, was = scene.objects.get(name) if name else None, (take.get("parts") or {}).get(name)
    # where the object stood when the model was sent, so the note stays on it wherever it is now
    home = Matrix(was).inverted_safe() if part and was else part.matrix_world.inverted_safe() if part else Matrix()
    if shape and spot and isinstance(model.get("view"), dict):
        d = drawing(("part", part.name if part else ""), "Review notes, " + (part.name if part else "model"))
        obj = d.object()
        if part and not obj.parent:
            obj.parent = part
        plane = place.ModelPlane(model, at, spot, stage, scale)
        d.add(note.who, note.meaning, [[home @ plane.point(*p) for p in line] for line in place.lines(shape, stage[0] / stage[1])], start, None, scale * 0.008)
        if not point:
            at = plane.point(*place.words_at(shape))
    e = bpy.data.objects.new(short(marker_name(note, set()), 60), None)
    e.empty_display_type, e.empty_display_size = "SPHERE", scale * 0.02
    place.finish(e, place.collection(scene))
    e.location = home @ at
    e.parent = part
    note.anchor, note.spot, note.placed = e, (0, 0, 0), True


# ---------- going to a note ----------

def go(context, note):
    """To the note's frame, and to the camera, the view or the side of the model it was made on."""
    scene, data = context.scene, data_of(note)
    if note.timed or note.placed:
        scene.frame_set(note.frame)
    found = common.view3d(context)
    s = settings(scene)
    page = page_for_docs(scene, json.loads(s.docs or "[]"))
    take = {oid: d for oid, _, d in page["options"]}.get(data.get("take"), {}) if page else {}
    model = data.get("model")
    if model and model.get("part"):
        obj = scene.objects.get(model["part"])
        if obj and context.mode == "OBJECT" and obj.visible_get():
            for o in list(context.view_layer.objects.selected):
                o.select_set(False)
            obj.select_set(True)
            context.view_layer.objects.active = obj
    if not found or not (data.get("shape") or model or note.timed):
        return
    _, _, _, space, rv3d = found
    if model:
        if note.anchor and isinstance(model.get("view"), dict):
            context.view_layer.update()
            now = note.anchor.parent.matrix_world.to_quaternion() if note.anchor.parent else Quaternion()
            was = (take.get("parts") or {}).get(model.get("part"))
            turned = now @ Matrix(was).to_quaternion().inverted() if was else Quaternion()
            rv3d.view_perspective = "PERSP"
            rv3d.view_rotation = turned @ place.view_rotation(float(model["view"]["yaw"]), float(model["view"]["pitch"]))
            rv3d.view_location = note.anchor.matrix_world.translation
            rv3d.view_distance = max((t.get("scale", 1.0) for _, _, t in page["options"]), default=1.0) * 3 if page else rv3d.view_distance
        return
    if "view" in take:
        v = take["view"]
        rv3d.view_perspective = "ORTHO" if v["ortho"] else "PERSP"
        space.lens = v["lens"]
        rv3d.view_rotation, rv3d.view_location, rv3d.view_distance = Quaternion(v["rotation"]), Vector(v["location"]), v["distance"]
        return
    camera = camera_of(scene, take, note.frame)
    if camera:
        # another camera than the scene's: only this view looks through it, the scene keeps its own
        if camera != scene.camera:
            space.use_local_camera, space.camera = True, camera
        elif space.use_local_camera:
            space.camera = camera
        rv3d.view_perspective = "CAMERA"


def on_select(self, context):
    if not _busy and 0 <= self.notes_at < len(self.notes):
        go(context, self.notes[self.notes_at])


def on_show(self, context):
    if not _busy:
        sync(self.id_data)
        common.redraw(context)


def on_done(self, context):
    if not _busy:
        sync(self.id_data)
        common.redraw(context)


def on_words(_self, context):
    common.redraw(context)


# ---------- the words in the view ----------

_handle = None


def visible(note, s, frame):
    if not note.placed or note.done or not note.anchor:
        return False
    data = data_of(note)
    return bool(data.get("model")) or any(a <= frame < max(b + 1, a + s.hold) for a, b in data["spans"] or [[note.frame, note.frame]])


def draw_words():
    context = bpy.context
    scene, region, rv3d = context.scene, context.region, context.region_data
    s = getattr(scene, "betterartifacts", None)
    if not s or not s.words or not s.notes or not region or not rv3d or not context.space_data.overlay.show_overlays:
        return
    scale = context.preferences.system.ui_scale
    size, last = 13 * scale, []
    blf.size(0, size)
    blf.enable(0, blf.SHADOW)
    blf.shadow(0, 3, 0, 0, 0, 1)
    for i, note in enumerate(s.notes):
        try:
            if not visible(note, s, scene.frame_current) or not note.anchor.visible_get():
                continue
            at = location_3d_to_region_2d(region, rv3d, note.anchor.matrix_world @ Vector(note.spot))
        except ReferenceError:
            continue
        if at is None:
            continue
        text = "%s: %s" % (note.who, note.name) if note.who else note.name
        text = text if len(text) < 70 else text[:68].rstrip() + "…"
        x, y = at.x + 10 * scale, at.y
        while any(abs(y - b) < size * 1.3 and abs(x - a) < 220 * scale for a, b in last):
            y -= size * 1.3
        last.append((x, y))
        r, g, b = (c / 255 for c in RGB[note.meaning if note.meaning in RGB else "note"])
        blf.color(0, r + (1 - r) * 0.35, g + (1 - g) * 0.35, b + (1 - b) * 0.35, 1)
        blf.position(0, x, y, 0)
        blf.draw(0, text)
    blf.disable(0, blf.SHADOW)


# ---------- operators ----------

class BA_OT_open_notes(ImportHelper, Operator):
    bl_idname = "betterartifacts.open_notes"
    bl_label = "Open feedback"
    bl_description = "Open the feedback files your reviewers sent back. Select several at once to see everyone's notes"
    bl_options = {"UNDO"}
    filename_ext = ".json"
    filter_glob: StringProperty(default="*.json", options={"HIDDEN"})
    files: CollectionProperty(type=OperatorFileListElement, options={"HIDDEN", "SKIP_SAVE"})
    directory: StringProperty(subtype="DIR_PATH", options={"HIDDEN", "SKIP_SAVE"})

    def execute(self, context):
        names = [f.name for f in self.files if f.name]
        paths = [os.path.join(self.directory, n) for n in names] if names and self.directory else [self.filepath]
        try:
            said = load(context.scene, paths)
        except (Problem, ValueError) as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        common.redraw(context)
        self.report({"INFO"}, said)
        return {"FINISHED"}


class BA_OT_go(Operator):
    bl_idname = "betterartifacts.go"
    bl_label = "Go to this note"
    bl_description = "Go to the frame, and the camera, view or side of the model, this note was made on"
    bl_options = {"INTERNAL"}
    index: IntProperty(default=-1)

    def execute(self, context):
        global _busy
        s = settings(context.scene)
        i = self.index if self.index >= 0 else s.notes_at
        if not 0 <= i < len(s.notes):
            return {"CANCELLED"}
        _busy = True
        try:
            s.notes_at = i
        finally:
            _busy = False
        go(context, s.notes[i])
        return {"FINISHED"}


class BA_OT_write_replies(Operator):
    bl_idname = "betterartifacts.write_replies"
    bl_label = "Write replies"
    bl_description = "Save your ticks and answers as reply files. A reviewer opens theirs on the page with Open file and sees them under their notes"

    def execute(self, context):
        scene = context.scene
        s, answers = settings(scene), {}
        for n in s.notes:
            a = answer_of(n.done and not (n.ref == "overall" and not n.answer), n.answer)
            if not a:
                continue
            key = (n.doc, n.ref)
            if key in answers and answers[key]["text"] != a["text"]:  # several lines under one reference
                a = {"status": a["status"], "text": answers[key]["text"] + " " + a["text"]}
            answers[key] = a
        out = reply_docs(json.loads(s.docs or "[]"), answers)
        try:
            if not out:
                raise Problem("Tick a note as done, or write an answer, first")
            folder = common.folder(scene, "replies")
            for name, doc in out:
                with open(os.path.join(folder, name), "w", encoding="utf-8", newline="\n") as f:
                    json.dump(doc, f, ensure_ascii=False, indent=1)
        except (Problem, OSError) as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        s.replies = ", ".join(name for name, _ in out)
        self.report({"INFO"}, "Saved %s" % s.replies)
        return {"FINISHED"}


class BA_OT_remove_notes(Operator):
    bl_idname = "betterartifacts.remove_notes"
    bl_label = "Remove all notes"
    bl_description = "Take out the markers, drawings and spots the add-on made. Yours stay"
    bl_options = {"UNDO"}

    def execute(self, context):
        global _busy
        scene = context.scene
        s = settings(scene)
        place.clear(scene)
        remove_markers(scene)
        _busy = True
        try:
            s.show = "*"
            s.notes.clear()
            s.docs = s.options = s.replies = ""
        finally:
            _busy = False
        common.redraw(context)
        return {"FINISHED"}


CLASSES = (BA_OT_open_notes, BA_OT_go, BA_OT_write_replies, BA_OT_remove_notes)


def register():
    global _handle
    for c in CLASSES:
        bpy.utils.register_class(c)
    if not bpy.app.background:
        _handle = bpy.types.SpaceView3D.draw_handler_add(draw_words, (), "WINDOW", "POST_PIXEL")


def unregister():
    global _handle
    if _handle:
        bpy.types.SpaceView3D.draw_handler_remove(_handle, "WINDOW")
        _handle = None
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
