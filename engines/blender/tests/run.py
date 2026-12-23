"""The add-on in a real Blender: takes versions, makes pages, opens feedback and reads back what is in the scene.
    node tools/blender-addon.mjs /tmp/addon --no-zip
    blender -b --factory-startup --python-exit-code 1 -P engines/blender/tests/run.py -- /tmp/addon/blender
With a display (xvfb-run -a blender --factory-startup ...) it also takes pictures and playblasts of the 3D view."""
import base64
import json
import math
import os
import re
import sys
import tempfile
import traceback

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
sys.path.insert(0, args[0])
import betterartifacts as addon  # noqa: E402
from betterartifacts import notes, page, review_notes  # noqa: E402

page.show = lambda path: None  # no browser here

tmp = args[1] if len(args) > 1 else tempfile.mkdtemp(prefix="ba-blender-")
os.makedirs(tmp, exist_ok=True)
done = []


def test(f):
    print("..", f.__name__)
    f()
    done.append(f.__name__)
    return f


def close(a, b, by=0.004):
    return all(abs(x - y) <= by for x, y in zip(a, b))


def in_window():
    """A script starts outside any window: from here on it acts in the first one, as an artist does."""
    if not bpy.app.background:
        bpy.context.temp_override(window=bpy.context.window_manager.windows[0]).__enter__()


def fresh(saved=True):
    """A box that slides past a camera for 24 frames, two markers, in a file with a name that isn't plain ASCII."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon.register() if not hasattr(bpy.types.Scene, "betterartifacts") else None
    in_window()
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 101, 124
    scene.render.fps, scene.render.fps_base = 24, 1.0
    scene.render.resolution_x, scene.render.resolution_y = 640, 360
    scene.render.engine = "BLENDER_WORKBENCH"
    mesh = bpy.data.meshes.new("Box")
    v = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    mesh.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    box = bpy.data.objects.new("Box é", mesh)
    scene.collection.objects.link(box)
    for f, x in ((101, -3), (124, 3)):
        box.location.x = x
        box.keyframe_insert("location", frame=f)
    cam = bpy.data.objects.new("Cam 主", bpy.data.cameras.new("Cam"))
    cam.location, cam.rotation_euler = (0, -14, 4), (math.radians(75), 0, 0)
    scene.collection.objects.link(cam)
    for f, z in ((101, 4), (124, 6)):
        cam.location.z = z
        cam.keyframe_insert("location", frame=f)
    scene.camera = cam
    scene.timeline_markers.new("Contact", frame=106)
    scene.timeline_markers.new("着地", frame=118)
    scene.frame_set(101)
    if saved:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(tmp, "Hüpf 跳.blend"))
    return scene, box, cam


def spec_of(page):
    html = open(bpy.path.abspath(page), encoding="utf-8").read()
    return tuple(json.loads(re.search(r'id="%s">\n(.*?)\n</script>' % i, html, re.S).group(1)) for i in ("rk-config", "rk-files"))


def feedback(name, spec, reviewer, options, marks, **more):
    """A file as the page saves it: the marks people read, and the page's own session with the drawings."""
    size = [spec["stage"]["width"], spec["stage"]["height"]]
    out, state = {}, []
    for i, (oid, m) in enumerate(marks):
        f = out.setdefault(oid, dict({"label": next(o["label"] for o in spec["options"] if o["id"] == oid), "marks": []}, **options.get(oid, {})))
        read = {k: v for k, v in m.items() if k in ("kind", "label", "meaning", "t", "span", "model", "also", "tags", "priority")}
        read.update(n=len(f["marks"]) + 1, id="m%d" % i, on=["picture"])
        f["marks"].append(read)
        state.append(dict({k: v for k, v in m.items() if k != "meaning"}, id="m%d" % i, opt=oid))
    for oid, f in options.items():
        out.setdefault(oid, dict({"label": next(o["label"] for o in spec["options"] if o["id"] == oid)}, **f))
    doc = dict({"format": "betterartifacts.feedback/1.3", "review": spec["review"], "round": spec["round"], "status": "sent", "stage": size,
                "options": out, "state": {"marks": state}}, **({"reviewer": reviewer} if reviewer else {}), **more)
    path = os.path.join(tmp, name + ".feedback.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False)
    return path


def strokes(obj, layer, frame):
    """The points of what this layer shows at a frame, in the world."""
    lay = next(x for x in obj.data.layers if getattr(x, "name", None) == layer or getattr(x, "info", None) == layer)
    keys = [f for f in lay.frames if f.frame_number <= frame]
    if not keys:
        return []
    key = max(keys, key=lambda f: f.frame_number)
    if hasattr(key, "drawing"):
        return [[obj.matrix_world @ Vector(p.position) for p in s.points] for s in key.drawing.strokes]
    return [[obj.matrix_world @ p.co for p in s.points] for s in key.strokes]


def drawings(scene):
    return [o for o in scene.objects if o.type in ("GPENCIL", "GREASEPENCIL")]


def fails(call, words, **kw):
    try:
        got = call(**kw)
    except RuntimeError as e:
        assert re.search(words, str(e)), "said %r, not %r" % (str(e), words)
        return
    raise AssertionError("went through: %s" % got)


ops = None


@test
def says_what_is_missing():
    global ops
    scene, box, cam = fresh(saved=False)
    ops = bpy.ops.betterartifacts
    fails(ops.make_page, "nothing to send yet")
    scene.camera = None
    if bpy.app.background:
        fails(ops.take_picture, "no camera")
    bpy.context.view_layer.objects.active = None
    for o in bpy.context.view_layer.objects.selected:
        o.select_set(False)
    fails(ops.add_model, "Select the objects")
    fails(ops.write_replies, "Tick a note")
    bad = os.path.join(tmp, "bad.json")
    for text, words in (("not json", "not a feedback file"), ("[]", "not a feedback file"), ('{"review":"x","panels":[],"options":[]}', "is the review itself"),
                        ('{"review":"x","round":1,"options":{}}', "no notes")):
        with open(bad, "w") as f:
            f.write(text)
        fails(ops.open_notes, words, filepath=bad)
    fails(ops.open_notes, "can't be read", filepath=os.path.join(tmp, "nowhere.json"))


@test
def a_clip_goes_out_and_its_notes_come_back():
    scene, box, cam = fresh()
    was = {k: getattr(scene.render, k) for k in ("filepath", "resolution_percentage")}
    scene.render.image_settings.file_format = "PNG"
    s = scene.betterartifacts
    s.kind, s.clip_width = "CLIP", 320
    assert ops.take_clip() == {"FINISHED"}
    box.scale = (1, 1, 2)
    assert ops.take_clip() == {"FINISHED"}
    s.clips[1].name = 'Taller "x" </script>'
    assert scene.frame_current == 101 and scene.render.image_settings.file_format == "PNG"
    assert was == {k: getattr(scene.render, k) for k in was}, "the render settings are as they were"
    assert s.clips[0].path.startswith("//review"), s.clips[0].path
    s.title, s.question = "Jump 跳 & <run>", "Too floaty?"
    assert ops.make_page() == {"FINISHED"}
    spec, files = spec_of(s.page)
    assert [o["label"] for o in spec["options"]] == ["Today", 'Taller "x" </script>']
    assert spec["loop"] == 1 and spec["stage"] == {"width": 320, "height": 180}, spec["stage"]
    assert len(spec["data"]["frames"]["a"]) == 24 and files["a/0023.webp"].startswith("data:image/webp;base64,")
    assert [m["label"] for m in spec["options"][0]["moments"]] == ["Contact", "着地"]
    assert [math.floor(m["t"] * 24 + 1e-6) + 101 for m in spec["options"][0]["moments"]] == [106, 118], "moments land on their frame"

    # a pin on the box as the camera sees it at frame 113, a loop around it, an arrow, and notes with a stretch and with no time
    scene.frame_set(113)
    u, v, _ = world_to_camera_view(scene, cam, box.matrix_world.translation)
    x, y = u * 320, (1 - v) * 180
    t = round(12 / 24, 2)
    pen = [[x + 20 * math.cos(a / 3), y + 15 * math.sin(a / 3)] for a in range(19)]
    sam = feedback("sam", spec, "Sam", {"a": {"note": "Lighter now.\nMore?"}}, [
        ("a", {"kind": "pin", "x": x, "y": y, "label": "too slow", "meaning": "change", "t": t}),
        ("a", {"kind": "pen", "pts": pen, "cuts": [10], "label": "", "meaning": "dislike", "t": t}),
        ("a", {"kind": "arrow", "x1": 10, "y1": 10, "x2": x, "y2": y, "label": "to here", "meaning": "idea", "t": 0.04}),
        ("a", {"kind": "circle", "x": 10, "y": 10, "w": 40, "h": 30, "label": "回り" * 40, "meaning": "like", "t": 0.5}),
        ("a", {"kind": "text", "x": 30, "y": 60, "label": "WOW", "meaning": "like", "t": 0.5}),
        ("a", {"kind": "span", "span": [0.25, 0.5], "label": "floaty", "meaning": "dislike", "t": 0.25, "also": {"times": [0.75]}}),
        ("today", {"kind": "cross", "x": 100, "y": 50, "w": 30, "h": 30, "label": "gone", "meaning": "dislike", "t": 0.96}),
    ], pick="a", overall="Go with the tall one")
    lee = feedback("lee", spec, "Lee", {"a": {"tokens": {"shot-fps": [24, 12]}}}, [
        ("a", {"kind": "box", "x": 5, "y": 5, "w": 50, "h": 20, "label": "at half speed", "meaning": "change", "t": 1.0})],
        team=[{"on": "Sam:a#1", "id": "m0", "replies": [{"text": "agree", "at": "2026"}]}, {"on": "Sam:a#3", "resolved": {"done": True, "at": "2026"}}])
    own = scene.timeline_markers.new("Sam: too slow (a#1)", frame=103)  # the artist's own, with the name one of ours wants
    scene.frame_set(101)
    assert ops.open_notes(filepath=sam, directory=tmp, files=[{"name": os.path.basename(sam)}, {"name": os.path.basename(lee)}]) == {"FINISHED"}
    assert s.round == 2 and s.show == "a", (s.round, s.show)
    m = sorted((m.frame, m.name) for m in scene.timeline_markers)
    assert (103, "Sam: too slow (a#1)") in m and (113, "Sam: too slow (a#1) ·") in m, m
    assert (107, "Sam: floaty (a#6)") in m and (113, "Sam: floaty (a#6 ends)") in m and (119, "Sam: floaty (a#6)") in m, m
    assert (113, "Lee: at half speed (a#1)") in m, "the frame rate they looked at counts: %s" % m
    assert not any("to here" in n or "gone" in n for _, n in m), "settled notes and other versions stay out"
    assert all(len(n.encode()) <= 63 for _, n in m)
    long = next(n for _, n in m if "回" in n)
    assert long.endswith("… (a#4)"), long
    assert next(n for n in s.notes if n.ref == "a#1" and n.who == "Sam").done is False
    gp, = drawings(scene)
    assert gp.parent == cam and gp.hide_render
    scene.frame_set(113)
    bpy.context.view_layer.update()
    seen = [[world_to_camera_view(scene, cam, p) for p in line] for line in strokes(gp, "Sam", 113)]
    ring = seen[0]
    mid = [sum(p[k] for p in ring[:-1]) / (len(ring) - 1) for k in range(2)]
    assert close(mid, (u, v)), "the pin is on the box: %s, not %s" % (mid, (u, v))
    want = [(p[0] / 320, 1 - p[1] / 180) for p in pen]
    assert len(seen[2]) == 10 and len(seen[3]) == 9 and all(close(a, b) for a, b in zip(seen[2] + seen[3], want)), "the pen stroke is where it was drawn, in its two pieces"
    assert strokes(gp, "Sam", 112) == [] and len(strokes(gp, "Sam", 113 + s.hold)) == 0, "drawings show from their frame on, and go"
    assert strokes(gp, "Lee", 113)

    s.show = "today"
    m = sorted((m.frame, m.name) for m in scene.timeline_markers)
    assert (124, "Sam: gone (today#1)") in m and not any("floaty" in n for _, n in m), m
    s.show = "*"
    n = next(n for n in s.notes if n.name == "too slow")
    n.answer = "Two frames shorter"
    n.done = True
    assert not any("too slow" in x.name for x in scene.timeline_markers if x.name != own.name), "a done note leaves the timeline"
    next(n for n in s.notes if n.name == "at half speed").answer = "Even slower?"
    assert ops.write_replies() == {"FINISHED"}
    replies = {f: json.load(open(os.path.join(tmp, "review", "replies", f), encoding="utf-8")) for f in s.replies.split(", ")}
    assert len(replies) == 2, replies
    by = {k.rsplit("-", 1)[1]: r for k, r in replies.items()}
    assert by["sam.reply.json"]["replies"]["a#1"] == {"status": "done", "text": "Two frames shorter"}, by
    assert by["lee.reply.json"]["replies"] == {"a#1": {"status": "question", "text": "Even slower?"}}
    assert by["sam.reply.json"]["review"] == spec["review"] and by["sam.reply.json"]["round"] == 1

    bpy.ops.wm.save_mainfile()
    bpy.ops.wm.open_mainfile(filepath=bpy.data.filepath)
    in_window()
    scene = bpy.context.scene
    assert len(scene.betterartifacts.notes) and ops.go(index=1) == {"FINISHED"}
    mine = bpy.data.objects.new("Mine", None)  # something of the artist's in our collection
    next(c for c in scene.collection.children if c.get("betterartifacts")).objects.link(mine)
    assert ops.remove_notes() == {"FINISHED"}
    assert sorted(m.name for m in scene.timeline_markers) == sorted(["Contact", "Sam: too slow (a#1)", "着地"])
    assert not drawings(scene) and "Mine" in scene.objects and len(scene.betterartifacts.notes) == 0
    assert not [x for x in bpy.data.materials if x.get("betterartifacts")]


@test
def cameras_that_cut_zoom_shift_and_are_flat():
    scene, box, cam = fresh()
    from betterartifacts.place import CameraPlane
    c = cam.data
    for size in ((640, 360), (360, 640), (500, 500)):
        scene.render.resolution_x, scene.render.resolution_y = size
        for kind in ("PERSP", "ORTHO"):
            for f in ("AUTO", "HORIZONTAL", "VERTICAL"):
                c.type, c.sensor_fit, c.shift_x, c.shift_y, c.lens, c.ortho_scale = kind, f, 0.1, -0.2, 35, 9
                bpy.context.view_layer.update()
                plane = CameraPlane(cam, size)
                for u, v in ((0, 0), (1, 1), (0.3, 0.8)):
                    got = world_to_camera_view(scene, cam, cam.matrix_world @ plane.point(u, v))
                    assert close(got[:2], (u, 1 - v)), (size, kind, f, (u, v), tuple(got))
    c.type, c.sensor_fit, c.shift_x, c.shift_y = "PERSP", "AUTO", 0, 0
    scene.render.resolution_x, scene.render.resolution_y = 640, 360
    for f, lens in ((101, 35), (124, 80)):
        c.lens = lens
        c.keyframe_insert("lens", frame=f)
    second = bpy.data.objects.new("Second", bpy.data.cameras.new("Second"))
    second.location, second.rotation_euler, second.scale = (0, -20, 0), (math.radians(90), 0, 0), (2, 2, 2)
    scene.collection.objects.link(second)
    for f, camera in ((101, cam), (115, second)):
        scene.timeline_markers.new("cut", frame=f).camera = camera
    s = scene.betterartifacts
    s.kind, s.clip_width = "CLIP", 160
    ops.take_clip()
    ops.make_page()
    spec, _ = spec_of(s.page)
    path = feedback("cut", spec, "", {}, [("today", {"kind": "pin", "x": 40, "y": 30, "label": "", "meaning": "like", "t": 0.42}),
                                         ("today", {"kind": "pin", "x": 120, "y": 60, "label": "here", "meaning": "like", "t": 0.83})])
    now = scene.frame_current
    ops.open_notes(filepath=path)
    assert scene.frame_current == now
    by = {o.parent.name: o for o in drawings(scene)}
    assert set(by) == {"Cam 主", "Second"}, by
    for name, frame, want in (("Cam 主", 111, (0.25, 1 - 30 / 90)), ("Second", 121, (0.75, 1 - 60 / 90))):
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        ring = strokes(by[name], "Reviewer", frame)[0][:-1]
        got = [world_to_camera_view(scene, scene.objects[name], p) for p in ring]
        assert close([sum(p[k] for p in got) / len(got) for k in range(2)], want), (name, got[0])
    bpy.data.objects.remove(second, do_unlink=True)  # the camera is gone: the notes go to the one there is
    s.show = "*"
    notes.sync(scene)
    assert all(o.parent == cam for o in drawings(scene))
    bpy.data.objects.remove(cam, do_unlink=True)
    notes.sync(scene)
    assert not drawings(scene) and len(s.notes) == 2, "no camera at all: the list still has the notes"
    ops.go(index=0)


@test
def pictures_and_files():
    scene, box, cam = fresh()
    s = scene.betterartifacts
    scene.frame_set(110)
    if bpy.app.background:
        assert ops.take_picture() == {"FINISHED"}
    else:
        s.source = "CAMERA"
        assert ops.take_picture() == {"FINISHED"}
    scene.render.filepath = os.path.join(tmp, "f12.exr")
    scene.render.image_settings.file_format = "OPEN_EXR"
    bpy.ops.render.render(write_still=True)
    assert ops.take_render() == {"FINISHED"}
    assert scene.render.image_settings.file_format == "OPEN_EXR"
    scene.render.image_settings.file_format = "PNG"
    other = os.path.join(tmp, "Bild 1.png")
    scene.render.filepath, scene.render.resolution_x = other, 320
    bpy.ops.render.render(write_still=True)
    scene.render.resolution_x = 640
    assert ops.add_pictures(filepath=other, directory=tmp, files=[{"name": "Bild 1.png"}, {"name": "f12.exr"}]) == {"FINISHED"}
    assert [v.name for v in s.pictures] == ["Today", "Version 2", "Bild 1", "f12"], [v.name for v in s.pictures]
    s.pictures_at = 2
    ops.version(act="UP")
    ops.version(act="UP")
    assert s.pictures[0].name == "Bild 1" and s.pictures_at == 0
    ops.make_page()
    spec, files = spec_of(s.page)
    assert [o["id"] for o in spec["options"]] == ["today", "a", "b", "c"] and len(files) == 4
    assert spec["title"] == "Hüpf 跳", spec["title"]
    stage = spec["stage"]
    assert stage == {"width": 640, "height": 360}
    path = feedback("pic", spec, "Mia", {}, [("today", {"kind": "pin", "x": 320, "y": 180, "label": "mid", "meaning": "change"}),
                                             ("b", {"kind": "pin", "x": 64, "y": 36, "label": "corner", "meaning": "change"})])
    ops.open_notes(filepath=path)
    assert s.show == "*" and not [m for m in scene.timeline_markers if "Mia" in m.name]
    gp, = drawings(scene)
    scene.frame_set(110)
    bpy.context.view_layer.update()
    rings = [strokes(gp, "Mia", 110)[i][:-1] for i in (0, 2)]
    at = [[sum(world_to_camera_view(scene, cam, p)[k] for p in r) / len(r) for k in range(2)] for r in rings]
    assert close(at[1], (0.1, 0.9)), at
    ops.version(act="REMOVE")
    assert len(s.pictures) == 3
    # a file without the drawings, as a database keeps it: a pin where the note was
    doc = json.load(open(path, encoding="utf-8"))
    del doc["state"]
    doc["options"]["b"]["marks"][0].update(kind="circle", at=[0.1, 0.1], region="top-left")
    json.dump(doc, open(path, "w", encoding="utf-8"))
    docs = review_notes.read_files([path])
    assert "came without its shape" in notes.load(scene, [path]), docs
    # opening it again with a colleague's file keeps the ticks and the answers
    s.notes[0].done, s.notes[1].answer = True, "on it"
    said = {n.ref: (n.done, n.answer) for n in s.notes}
    json.dump(dict(doc, reviewer="Someone else", options={}, overall="Lovely"), open(path + "2.json", "w", encoding="utf-8"))
    notes.load(scene, [path, path + "2.json"])
    assert {n.ref: (n.done, n.answer) for n in s.notes if n.ref in said and n.ref != "overall"} == {k: v for k, v in said.items() if k != "overall"} and any(n.who == "Someone else" for n in s.notes)


@test
def rendered_frames():
    scene, box, cam = fresh()
    s = scene.betterartifacts
    scene.frame_start, scene.frame_end, scene.frame_step = 101, 109, 2
    scene.render.filepath = os.path.join(tmp, "shot 010", "v2.")
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(animation=True)
    folder = os.path.join(tmp, "shot 010")
    names = sorted(os.listdir(folder))
    assert len(names) == 5, names
    ops.add_frames(filepath=os.path.join(folder, names[0]), directory=folder, files=[{"name": n} for n in reversed(names)])
    if not bpy.app.background:
        return  # with a window it works on in the background, a frame at a time
    d = json.loads(s.clips[0].data)
    assert (d["start"], d["step"], d["count"], d["fps"]) == (101, 2, 5, 12), d
    assert s.kind == "CLIP" and s.clips[0].name == "shot 010"


@test
def long_clips_are_thinned():
    from betterartifacts.capture import thin
    assert thin(300, 1) == (1, 1) and thin(301, 1) == (2, 2) and thin(700, 2) == (3, 6)


@test
def a_model_goes_out_and_its_notes_come_back():
    scene, box, cam = fresh()
    s = scene.betterartifacts
    box.animation_data_clear()
    box.location, box.rotation_euler, box.scale = (2, 1, 3), (0.3, 0.2, 1), (1, 2, 0.5)
    box.modifiers.new("Bevel", "BEVEL")
    mat = bpy.data.materials.new("Skin")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.8, 0.1, 0.1, 1)
    box.data.materials.append(mat)
    shader = mat.node_tree.nodes["Principled BSDF"]
    box.data.uv_layers.new()
    for name, socket in (("Color", "Base Color"), ("Rough", "Roughness")):  # the page draws the first only
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.new(name, 256, 256)
        node.image.pixels = [0.2, 0.6, 0.9, 1] * (256 * 256)
        node.image.pack()
        mat.node_tree.links.new(node.outputs["Color"], shader.inputs[socket])
    key = bpy.data.objects.new("Keyed", bpy.data.meshes.new_from_object(box))
    key.location = (0, 0, 0)
    key.shape_key_add(name="Basis")
    k = key.shape_key_add(name="Up")
    for p in k.data:
        p.co.z += 4
    k.value = 0.5
    scene.collection.objects.link(key)
    bpy.context.view_layer.update()
    box.select_set(True)
    key.select_set(True)
    bpy.context.view_layer.objects.active = box
    bpy.ops.object.mode_set(mode="EDIT")
    assert ops.add_model() == {"FINISHED"}
    assert bpy.context.mode == "EDIT_MESH"
    bpy.ops.object.mode_set(mode="OBJECT")
    ops.make_page()
    spec, _ = spec_of(s.page)
    assert spec["data"]["models"]["today"].startswith("data:model/gltf-binary;base64,")
    glb = base64.b64decode(spec["data"]["models"]["today"].split(",")[1])
    gltf = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    assert sorted(n["name"] for n in gltf["nodes"] if "mesh" in n) == ["Box é", "Keyed"]
    assert [i["mimeType"] for i in gltf["images"]] == ["image/webp"] and gltf["textures"][0]["source"] == 0, gltf.get("images")
    assert {m["name"]: "baseColorTexture" in m["pbrMetallicRoughness"] for m in gltf["materials"]} == {"Skin": True}
    beveled = next(m for m in gltf["meshes"] if m["name"].startswith("Box"))
    assert gltf["accessors"][beveled["primitives"][0]["attributes"]["POSITION"]]["count"] > 24, "modifiers are applied"
    # a corner of the box as the page would say it: glTF, y up
    p = box.matrix_world @ Vector((1, 0, 0))
    model = {"mesh": "today", "part": "Box é", "material": "Skin", "point": [p.x, p.z, -p.y], "tri": [0, 0.2, 0.2], "view": {"yaw": -40, "pitch": 18, "zoom": 1}}
    path = feedback("model", spec, "Ana", {}, [
        ("today", {"kind": "circle", "x": 600, "y": 400, "w": 80, "h": 80, "label": "too round", "meaning": "dislike", "model": model, "spot": [640, 440]}),
        ("today", {"kind": "pin", "x": 5, "y": 5, "label": "beside it", "meaning": "idea", "t": 2.5, "model": {"mesh": "today", "view": model["view"]}})])
    local = Vector((1, 0, 0))
    box.location, box.rotation_euler = (-5, 0, 0), (0, 0, 0)  # it moved since
    ops.open_notes(filepath=path)
    bpy.context.view_layer.update()
    beside, empty = sorted((o for o in scene.objects if o.type == "EMPTY" and o.get("betterartifacts")), key=lambda o: o.name)
    assert empty.name == "Ana: too round (today#1)" and empty.parent == box
    assert (empty.matrix_world.translation - box.matrix_world @ local).length < 1e-4, "the spot follows the object"
    assert not beside.parent and beside.name == "Ana: beside it (today#2)" and len(scene.timeline_markers) == 2, "a still model has no time"
    gp = next(o for o in drawings(scene) if o.parent == box)
    ring = strokes(gp, "Ana", 50)[0][:-1]
    mid = sum((Vector(q) for q in ring), Vector()) / len(ring)
    assert (mid - box.matrix_world @ local).length < 0.1, "the loop is around the spot"
    n = s.notes[0]
    assert n.placed and s.notes[1].placed
    assert ops.go(index=0) == {"FINISHED"} and bpy.context.view_layer.objects.active == box
    # the view the page turns to: right, up and toward the viewer keep a right-handed frame, and yaw 0 looks along +Y
    from betterartifacts.place import view_axes, view_rotation
    r, up, to = view_axes(0, 0)
    assert close(r, (1, 0, 0)) and close(up, (0, 0, 1)) and close(to, (0, -1, 0))
    r, up, to = view_axes(30, 20)
    assert close(r.cross(up), to) and close(view_rotation(30, 20) @ Vector((0, 0, 1)), to)
    ops.remove_notes()
    assert not [o for o in scene.objects if o.get("betterartifacts")]


@test
def the_panel_uses_names_this_blender_has():
    prop = bpy.types.UILayout.bl_rna.functions["prop"].parameters
    icons = set(prop["icon"].enum_items.keys())
    folder = os.path.dirname(addon.__file__)
    used = {n for f in ("ui.py", "props.py") for n in re.findall(r'icon="(\w+)"', open(os.path.join(folder, f), encoding="utf-8").read())}
    assert len(used) > 10 and used <= icons, used - icons
    assert all(addon.ui.dot(m) not in ("NONE", "DOT") for m in review_notes.RGB)
    assert ("placeholder" in prop) == (bpy.app.version >= (4, 1, 0))


@test
def undo_and_unsaved():
    scene, box, cam = fresh(saved=False)
    s = scene.betterartifacts
    s.kind, s.clip_width = "CLIP", 64
    scene.frame_end = 103
    ops.take_clip()
    assert os.path.isabs(s.clips[0].path) and os.path.isdir(s.clips[0].path), s.clips[0].path
    ops.make_page()
    import shutil
    shutil.rmtree(s.clips[0].path)
    fails(ops.make_page, "are gone")
    path = os.path.join(tmp, "other.json")  # a file from a page this scene knows nothing of
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"review": "other", "round": 3, "options": {"b": {"label": "B", "marks": [{"n": 1, "kind": "pin", "t": 1, "at": [0.5, 0.5], "label": "x"}, {"n": 2}]}}}, f)
    ops.open_notes(filepath=path)
    assert [(m.frame, m.name) for m in scene.timeline_markers][-1] == (125, "x (b#1)") and len(drawings(scene)) == 1
    scene.betterartifacts.notes[0].done = True


if not bpy.app.background:
    @test
    def the_view():
        """With a window: the free view and the camera, by the pictures themselves."""
        scene, box, cam = fresh()
        s = scene.betterartifacts
        area = next(a for a in bpy.context.window.screen.areas if a.type == "VIEW_3D")
        space, rv3d = area.spaces.active, area.spaces.active.region_3d
        box.animation_data_clear()
        box.location, box.scale = (1.5, 0, 0.8), (0.2, 0.2, 0.2)
        box.color = (1, 0, 0, 1)
        space.shading.type, space.shading.light, space.shading.color_type = "SOLID", "FLAT", "OBJECT"
        space.shading.background_type, space.shading.background_color = "VIEWPORT", (0, 0, 0)

        def red(path):
            """The middle of the red box in a picture, as fractions with v down."""
            image = bpy.data.images.load(bpy.path.abspath(path))
            w, h = image.size
            px = list(image.pixels)
            at = [(i % w, i // w) for i in range(w * h) if px[i * 4] > 0.4 and px[i * 4 + 1] < 0.35]
            assert at, "the box isn't in %s" % path
            return sum(p[0] + 0.5 for p in at) / len(at) / w, 1 - sum(p[1] + 0.5 for p in at) / len(at) / h
        from betterartifacts.place import ViewPlane
        for persp, lens in (("PERSP", 50), ("PERSP", 30), ("ORTHO", 50)):
            for size in ((640, 360), (360, 640)):
                scene.render.resolution_x, scene.render.resolution_y = size
                rv3d.view_perspective, space.lens = persp, lens
                rv3d.view_location, rv3d.view_distance = (0.5, 0, 0.5), 9
                rv3d.view_rotation = Matrix.Rotation(1.2, 4, "X").to_quaternion()
                s.source = "VIEW"
                bpy.ops.wm.redraw_timer(type="DRAW_WIN_SWAP", iterations=2)
                assert ops.take_picture() == {"FINISHED"}
                v = s.pictures[-1]
                d = json.loads(v.data)
                assert "view" in d and d["size"] == list(size), d
                u, w = red(v.path)
                plane, m = ViewPlane(d["view"], size), Matrix(d["view"]["matrix"])
                p = m @ plane.point(u, w)
                eye = m.translation
                ray = (p - eye).normalized() if persp == "PERSP" else -(m.to_3x3() @ Vector((0, 0, 1)))
                start = eye if persp == "PERSP" else p
                off = (box.location - start).cross(ray).length
                assert off < 0.06, (persp, lens, size, off)
        assert space.overlay.show_overlays and space.show_gizmo
        # looking through the camera
        scene.render.resolution_x, scene.render.resolution_y = 640, 360
        s.source = "CAMERA"
        ops.take_picture()
        assert rv3d.view_perspective == persp, "the view is back as it was"
        u, v, _ = world_to_camera_view(scene, cam, box.location)
        assert close(red(s.pictures[-1].path), (u, 1 - v), 0.01)
        assert "camera" in json.loads(s.pictures[-1].data)

    @test
    def undo_takes_it_back():
        scene, box, cam = fresh()
        path = os.path.join(tmp, "undo.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"review": "u", "round": 1, "options": {"b": {"label": "B", "marks": [{"n": 1, "kind": "pin", "t": 0.5, "at": [0.5, 0.5], "label": "x"}]}}}, f)
        bpy.ops.ed.undo_push(message="before")
        ops.open_notes("EXEC_DEFAULT", True, filepath=path)
        assert len(bpy.context.scene.timeline_markers) == 3 and drawings(bpy.context.scene)
        bpy.ops.ed.undo()
        in_window()
        scene = bpy.context.scene
        assert len(scene.timeline_markers) == 2 and not drawings(scene) and not scene.betterartifacts.notes
        bpy.ops.ed.redo()
        in_window()
        scene = bpy.context.scene
        assert len(scene.timeline_markers) == 3 and scene.betterartifacts.notes[0].anchor == drawings(scene)[0]
        bpy.ops.wm.redraw_timer(type="DRAW_WIN_SWAP", iterations=2)

print("%d checks ok in Blender %s%s" % (len(done), bpy.app.version_string, "" if bpy.app.background else " with a window"))
sys.stdout.flush()
if not bpy.app.background:
    bpy.ops.wm.quit_blender()
elif not bpy.app.binary_path:  # the bpy module from PyPI can crash as Python exits once any add-on class was registered
    os._exit(0)
