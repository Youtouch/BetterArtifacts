"""Takes the versions: pictures of the view, playblasts, renders the artist already has, and models."""
import json
import os
import re
import shutil

import bpy
from bpy.props import BoolProperty, CollectionProperty, StringProperty
from bpy.types import Operator, OperatorFileListElement
from bpy_extras.io_utils import ImportHelper

from . import common, place, props
from .common import Problem, TAG, settings
from .review_page import MOST_PICTURES

PICTURE_FILES = {".png", ".jpg", ".jpeg", ".webp"}  # what a page shows as it is
OTHER_FILES = {".exr", ".tif", ".tiff", ".tga", ".bmp", ".hdr", ".dpx", ".cin", ".jp2", ".avif", ".rgb"}


def picture_size(path):
    image = bpy.data.images.load(path, check_existing=False)
    try:
        return [image.size[0], image.size[1]]
    finally:
        bpy.data.images.remove(image)


def add_version(scene, name, path, detail, data, kind):
    s = settings(scene)
    s.kind = kind
    items, _, at = props.versions(scene)
    v = items.add()
    v.name = name or ("Today" if len(items) == 1 else free_name(items))
    v.path, v.detail, v.data = common.keep_path(path), detail, json.dumps(data)
    setattr(s, at, len(items) - 1)
    return v


def free_name(items):
    used, n = {v.name for v in items}, len(items)
    while "Version %d" % n in used:
        n += 1
    return "Version %d" % n


def view_data(scene, rv3d, space, through_camera, frame):
    """What is needed to stand here again: the camera, or the free view."""
    if through_camera:
        camera = common.camera_at(scene, frame)
        return {"camera": camera.name if camera else ""}
    rv3d.update()
    return {"view": {"matrix": [list(r) for r in rv3d.view_matrix.inverted()], "ortho": rv3d.view_perspective == "ORTHO", "lens": space.lens,
                     "distance": rv3d.view_distance, "location": list(rv3d.view_location), "rotation": list(rv3d.view_rotation)}}


class Shot:
    """The 3D view made ready for pictures: through the camera or as it is, without overlays and without our own notes."""

    def __init__(self, context, source, overlays):
        self.context, self.scene, self.overlays, self.source = context, context.scene, overlays, source
        self.found = common.view3d(context) if not bpy.app.background else None
        self.camera = source == "CAMERA" or not self.found or self.found[4].view_perspective == "CAMERA"
        if self.camera and not common.camera_at(self.scene, self.scene.frame_current):
            if self.found and source != "CAMERA":
                self.camera = False
            else:
                raise Problem("The scene has no camera. Add one, or choose From: This view")

    def __enter__(self):
        self.hidden = [c for c in bpy.data.collections if c.get(TAG) and not c.library and not c.hide_viewport]
        for c in self.hidden:
            c.hide_viewport = True
        if self.found:
            _, _, _, space, rv3d = self.found
            self.was = (space.overlay.show_overlays, space.show_gizmo, rv3d.view_perspective)
            space.overlay.show_overlays, space.show_gizmo = self.overlays, False
            if self.camera:
                rv3d.view_perspective = "CAMERA"
        return self

    def __exit__(self, *_):
        for c in self.hidden:
            try:
                c.hide_viewport = False
            except ReferenceError:
                pass
        if self.found:
            _, _, _, space, rv3d = self.found
            space.overlay.show_overlays, space.show_gizmo, rv3d.view_perspective = self.was

    def take(self, path, percentage, quality):
        with common.render_to(self.scene, path, percentage, quality):
            if self.found:
                window, area, region, _, _ = self.found
                with self.context.temp_override(window=window, area=area, region=region):
                    bpy.ops.render.opengl(write_still=True, view_context=True)
            else:  # no window (blender -b): there is no view to look through, so the camera renders
                bpy.ops.render.render(write_still=True)
        if not os.path.exists(path):
            raise Problem("Blender didn't write %s. Is the folder writable?" % path)


def percentage_for(scene, width):
    r = scene.render
    full = max(1, r.resolution_x * r.resolution_percentage / 100)
    return max(1, int(r.resolution_percentage * min(1.0, width / full) + 0.5))


class Stepper:
    """An operator that works in small steps, so Blender stays usable to look at and Esc stops it.
    steps() is a generator: it yields (done, of) after each step; stopped() cleans up after Esc or an error."""
    bl_options = {"UNDO"}
    _timer = None

    def stopped(self):
        pass

    def execute(self, context):
        try:
            for _ in self.steps(context):
                pass
        except (Problem, RuntimeError) as e:
            self.stopped()
            self.report({"ERROR"}, str(e).strip())
            return {"CANCELLED"}
        return {"FINISHED"}

    def invoke(self, context, _event):
        return self.begin(context)

    def begin(self, context):
        if bpy.app.background or not context.window:
            return self.execute(context)
        self._steps = self.steps(context)
        self._timer = context.window_manager.event_timer_add(0.001, window=context.window)
        context.window_manager.progress_begin(0, 100)
        context.window_manager.modal_handler_add(self)
        return {"RUNNING_MODAL"}

    def modal(self, context, event):
        if event.type == "ESC":
            return self.end(context, "Stopped. Nothing was added")
        if event.type != "TIMER":
            return {"RUNNING_MODAL"}
        try:
            done, of = next(self._steps)
        except StopIteration:
            self.end(context)
            return {"FINISHED"}
        except (Problem, RuntimeError) as e:
            return self.end(context, str(e).strip(), "ERROR")
        context.window_manager.progress_update(100 * done / max(1, of))
        context.workspace.status_text_set("Review: %d of %d. Esc stops" % (done, of))
        return {"RUNNING_MODAL"}

    def end(self, context, why="", level="WARNING"):
        self._steps.close()
        context.window_manager.event_timer_remove(self._timer)
        context.window_manager.progress_end()
        context.workspace.status_text_set(None)
        common.redraw(context)
        if why:
            self.stopped()
            self.report({level}, why)
        return {"CANCELLED"}

    def cancel(self, context):  # the window closes
        self.end(context, "Stopped")


class BA_OT_take_picture(Operator):
    bl_idname = "betterartifacts.take_picture"
    bl_label = "Take a picture"
    bl_description = "Keep what you see now as a version"
    bl_options = {"UNDO"}

    def execute(self, context):
        scene, s = context.scene, settings(context.scene)
        try:
            path = common.new_path(common.folder(scene, "pictures"), scene.name, ".webp")
            with Shot(context, s.source, s.overlays) as shot:
                shot.take(path, None, max(s.quality, 90))
                found = shot.found
                data = view_data(scene, found and found[4], found and found[3], shot.camera, scene.frame_current)
            data.update(frame=scene.frame_current, size=picture_size(path))
            where = data.get("camera") or "Free view"
            add_version(scene, "", path, "%s, frame %d" % (where, scene.frame_current), data, "PICTURES")
        except (Problem, RuntimeError) as e:
            self.report({"ERROR"}, str(e).strip())
            return {"CANCELLED"}
        return {"FINISHED"}


class BA_OT_take_render(Operator):
    bl_idname = "betterartifacts.take_render"
    bl_label = "Use the last render"
    bl_description = "Keep the picture you rendered last (F12) as a version"
    bl_options = {"UNDO"}

    def execute(self, context):
        scene = context.scene
        image = next((i for i in bpy.data.images if i.type == "RENDER_RESULT"), None)
        try:
            path = common.new_path(common.folder(scene, "pictures"), scene.name, ".webp")
            with common.render_to(scene, path, None, max(settings(scene).quality, 90)):
                try:
                    if image:
                        image.save_render(path, scene=scene)
                except RuntimeError:
                    pass
            if not os.path.exists(path):
                raise Problem("There is no render yet. Render the picture first (F12), then press this again")
            camera = common.camera_at(scene, scene.frame_current)
            data = {"camera": camera.name if camera else "", "frame": scene.frame_current, "size": picture_size(path)}
            add_version(scene, "", path, "Render, frame %d" % scene.frame_current, data, "PICTURES")
        except Problem as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        return {"FINISHED"}


def convert(scene, source, path, width, quality):
    """A picture file as .webp, no wider than width, looking as it does in Blender's image editor."""
    image = bpy.data.images.load(source, check_existing=False)
    try:
        if not image.size[0]:
            raise Problem("%s can't be read as a picture" % os.path.basename(source))
        if width and image.size[0] > width:
            image.scale(width, max(1, round(image.size[1] * width / image.size[0])))
        with common.render_to(scene, path, None, quality):
            if image.is_float:  # scene light values (.exr): through the scene's view transform, as a render is saved
                image.save_render(path, scene=scene)
            else:
                image.file_format = "WEBP"
                image.save(filepath=path, quality=quality)
        return [image.size[0], image.size[1]]
    finally:
        bpy.data.images.remove(image)


class FilesOperator(ImportHelper):
    files: CollectionProperty(type=OperatorFileListElement, options={"HIDDEN", "SKIP_SAVE"})
    directory: StringProperty(subtype="DIR_PATH", options={"HIDDEN", "SKIP_SAVE"})
    filter_image: BoolProperty(default=True, options={"HIDDEN"})
    filter_folder: BoolProperty(default=True, options={"HIDDEN"})

    def paths(self):
        names = [f.name for f in self.files if f.name]
        got = [os.path.join(self.directory, n) for n in names] if names else [self.filepath] if self.filepath else []
        got = [p for p in got if os.path.splitext(p)[1].lower() in PICTURE_FILES | OTHER_FILES and os.path.isfile(p)]
        if not got:
            raise Problem("Choose picture files: .png, .jpg, .webp, .exr or .tif")
        return got


class BA_OT_add_pictures(FilesOperator, Operator):
    bl_idname = "betterartifacts.add_pictures"
    bl_label = "Add picture files"
    bl_description = "Add renders or other pictures you already have, one version for each file"
    bl_options = {"UNDO"}

    def execute(self, context):
        scene = context.scene
        try:
            for source in sorted(self.paths()):
                name, ext = os.path.splitext(os.path.basename(source))
                path = common.new_path(common.folder(scene, "pictures"), name, ext.lower() if ext.lower() in PICTURE_FILES else ".webp")
                if ext.lower() in PICTURE_FILES:
                    shutil.copyfile(source, path)
                    size = picture_size(path)
                else:
                    size = convert(scene, source, path, 0, max(settings(scene).quality, 90))
                camera = common.camera_at(scene, scene.frame_current)
                add_version(scene, name, path, "File, %d × %d" % tuple(size), {"camera": camera.name if camera else "", "frame": scene.frame_current, "size": size}, "PICTURES")
        except (Problem, RuntimeError, OSError) as e:
            self.report({"ERROR"}, str(e).strip())
            return {"CANCELLED"}
        return {"FINISHED"}


class ClipOperator(Stepper):
    dir = ""

    def stopped(self):
        if self.dir and os.path.isdir(self.dir):  # only the folder this operator made
            shutil.rmtree(self.dir, ignore_errors=True)

    def keep(self, scene, name, data):
        fps, n = data["fps"], data["count"]
        step = " (every %d frames)" % data["step"] if data["step"] > 1 else ""
        add_version(scene, name, self.dir, "Frames %d-%d%s, %.1f s" % (data["start"], data["start"] + (n - 1) * data["step"], step, n / fps), data, "CLIP")
        self.dir = ""


def thin(count, step):
    """A page takes 300 pictures of one clip: a longer one gives every 2nd, 3rd... frame."""
    every = -(-count // MOST_PICTURES)
    return every, step * every


def cuts_of(scene, start, end):
    """[[first frame, camera], ...]: the cameras the clip is seen through."""
    out = []
    frames = {start} | {m.frame for m in scene.timeline_markers if m.camera and start < m.frame <= end}
    for f in sorted(frames):
        camera = common.camera_at(scene, f)
        if camera and (not out or out[-1][1] != camera.name):
            out.append([f, camera.name])
    return out


def moments_of(scene, start, end):
    from .notes import made_markers
    ours = made_markers(scene)
    return [[m.frame, m.name] for m in sorted(scene.timeline_markers, key=lambda m: m.frame) if start <= m.frame <= end and m.name and m.name not in ours]


class BA_OT_take_clip(ClipOperator, Operator):
    bl_idname = "betterartifacts.take_clip"
    bl_label = "Take a playblast"
    bl_description = "Keep the scene's frame range, as the view shows it, as a version. Esc stops it"

    def steps(self, context):
        scene, s = context.scene, settings(context.scene)
        start, end = (scene.frame_preview_start, scene.frame_preview_end) if scene.use_preview_range else (scene.frame_start, scene.frame_end)
        every, step = thin(len(range(start, end + 1, scene.frame_step)), scene.frame_step)
        frames, now, sub = list(range(start, end + 1, step)), scene.frame_current, scene.frame_subframe
        if every > 1:
            self.report({"WARNING"}, "%d frames is more than a page takes, so every %d%s one is in the clip" % (end - start + 1, step, {2: "nd", 3: "rd"}.get(step, "th")))
        parent = common.folder(scene, "clips")
        self.dir = common.new_path(parent, scene.name)
        os.makedirs(self.dir)
        percentage, size = percentage_for(scene, s.clip_width), None
        try:
            with Shot(context, s.clip_source, s.overlays) as shot:
                found = shot.found
                data = view_data(scene, found and found[4], found and found[3], shot.camera, start)
                for i, f in enumerate(frames):
                    scene.frame_set(f)
                    path = os.path.join(self.dir, "%04d.webp" % i)
                    shot.take(path, percentage, s.quality)
                    size = size or picture_size(path)
                    yield i + 1, len(frames)
        finally:
            scene.frame_set(now, subframe=sub)
        if shot.camera:
            data["cuts"] = cuts_of(scene, start, end)
        data.update(start=start, step=step, count=len(frames), fps=common.fps_of(scene) / step, size=size, moments=moments_of(scene, start, end))
        self.keep(scene, "", data)


class BA_OT_add_frames(ClipOperator, FilesOperator, Operator):
    bl_idname = "betterartifacts.add_frames"
    bl_label = "Add rendered frames"
    bl_description = "Add an animation you already rendered: select its numbered pictures (A selects all of them)"

    def execute(self, context):
        return self.begin(context)

    def begin(self, context):
        if bpy.app.background:
            return Stepper.execute(self, context)
        return Stepper.begin(self, context)

    def invoke(self, context, event):
        return ImportHelper.invoke(self, context, event)

    def steps(self, context):
        scene, s = context.scene, settings(context.scene)
        numbered = []
        for p in self.paths():
            m = re.search(r"(-?\d+)\D*$", os.path.splitext(os.path.basename(p))[0])
            numbered.append((int(m.group(1)) if m else 0, p))
        numbered.sort()
        step = numbered[1][0] - numbered[0][0] if len(numbered) > 1 else 1
        every, step = thin(len(numbered), max(1, step))
        numbered = numbered[::every]
        parent = common.folder(scene, "clips")
        self.dir = common.new_path(parent, os.path.basename(os.path.dirname(numbered[0][1])) or scene.name)
        os.makedirs(self.dir)
        size = None
        for i, (_, source) in enumerate(numbered):
            got = convert(scene, source, os.path.join(self.dir, "%04d.webp" % i), s.clip_width, s.quality)
            size = size or got
            yield i + 1, len(numbered)
        start = numbered[0][0]
        end = start + (len(numbered) - 1) * step
        camera = common.camera_at(scene, start)
        self.keep(scene, os.path.basename(os.path.dirname(numbered[0][1])), {
            "camera": camera.name if camera else "", "cuts": cuts_of(scene, start, end), "start": start, "step": step, "count": len(numbered),
            "fps": common.fps_of(scene) / step, "size": size, "moments": moments_of(scene, start, end)})


def bounds(context, objects):
    """The size and center the page gives these objects (glbParse in the kit): the farthest point from the middle of the box around them, and that middle."""
    graph = context.evaluated_depsgraph_get()
    points = []
    for o in objects:
        e = o.evaluated_get(graph)
        try:
            mesh = e.to_mesh()
        except RuntimeError:
            continue
        if mesh:
            points += [e.matrix_world @ v.co for v in mesh.vertices]
            e.to_mesh_clear()
    if not points:
        return 1.0, [0, 0, 0]
    lo, hi = [min(p[k] for p in points) for k in range(3)], [max(p[k] for p in points) for k in range(3)]
    mid = [(a + b) / 2 for a, b in zip(lo, hi)]
    return max(sum((p[k] - mid[k]) ** 2 for k in range(3)) ** 0.5 for p in points) or 1.0, mid


def reason(e):
    """An exporter's error without its traceback."""
    said = [x for x in str(e).strip().split("\n") if x.strip() and not x.startswith("Location:")]
    if "No module named 'numpy'" in str(e):  # Blender from a Linux distribution's own packages can come without it
        return "Blender's glTF exporter needs numpy. Install python3-numpy, or use the Blender from blender.org"
    return said[-1].replace("Error: ", "", 1) if said else "The glTF exporter stopped"


class BA_OT_add_model(Operator):
    bl_idname = "betterartifacts.add_model"
    bl_label = "Add the selected objects"
    bl_description = "Keep the selected objects, posed as they are now, as a 3D model"
    bl_options = {"UNDO"}

    def execute(self, context):
        scene = context.scene
        objects = [o for o in list(context.view_layer.objects.selected) if o.type in {"MESH", "CURVE", "SURFACE", "FONT", "META"} and not o.get(TAG)]
        try:
            if not objects:
                raise Problem("Select the objects to send first")
            if not hasattr(bpy.types, "EXPORT_SCENE_OT_gltf"):
                raise Problem("Turn on the add-on \"glTF 2.0 format\" in the preferences: it writes the model")
            mode = context.object.mode if context.object else "OBJECT"
            if mode != "OBJECT":
                bpy.ops.object.mode_set(mode="OBJECT")  # what is being edited isn't in the export until then
            path = common.new_path(common.folder(scene, "models"), objects[0].name, ".glb")
            want = {
                "filepath": path, "export_format": "GLB", "use_selection": True, "export_apply": True, "export_animations": False, "export_skins": False,
                "export_morph": True, "export_try_sparse_sk": False, "export_cameras": False, "export_lights": False, "export_yup": True, "export_extras": False,
                "export_tangents": False, "export_image_format": "WEBP", "export_image_quality": 85, "export_image_webp_fallback": False, "export_draco_mesh_compression_enable": False, "export_current_frame": True, "will_save_settings": False}
            has = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
            try:
                bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in has})
            finally:
                if mode != "OBJECT":
                    bpy.ops.object.mode_set(mode=mode)
            if not os.path.exists(path):
                raise Problem("Blender's glTF exporter didn't write the model")
            scale, center = bounds(context, objects)
            data = {"frame": scene.frame_current, "scale": scale, "center": center, "parts": {o.name: [list(r) for r in o.matrix_world] for o in objects}}
            what = objects[0].name if len(objects) == 1 else "%d objects" % len(objects)
            add_version(scene, "", path, what, data, "MODEL")
        except (Problem, RuntimeError) as e:
            self.report({"ERROR"}, reason(e))
            return {"CANCELLED"}
        return {"FINISHED"}


class BA_OT_version(Operator):
    bl_idname = "betterartifacts.version"
    bl_label = "Change the list"
    bl_options = {"UNDO"}
    act: StringProperty()

    @classmethod
    def description(cls, _context, properties):
        return {"REMOVE": "Take this version off the list. Its files stay in the folder", "UP": "Move it up. The first one is Today",
                "DOWN": "Move it down"}.get(properties.act, "")

    def execute(self, context):
        s = settings(context.scene)
        items, _, name = props.versions(context.scene)
        at = getattr(s, name)
        if not 0 <= at < len(items):
            return {"CANCELLED"}
        if self.act == "REMOVE":
            items.remove(at)
            to = min(at, len(items) - 1)
        else:
            to = at + (-1 if self.act == "UP" else 1)
            if not 0 <= to < len(items):
                return {"CANCELLED"}
            items.move(at, to)
        setattr(s, name, max(0, to))
        return {"FINISHED"}


CLASSES = (BA_OT_take_picture, BA_OT_take_render, BA_OT_add_pictures, BA_OT_take_clip, BA_OT_add_frames, BA_OT_add_model, BA_OT_version)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)


def unregister():
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
