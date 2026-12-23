"""Folders, the render settings while a picture is taken, and small things every part uses."""
import os
import re
import time

import bpy

TAG = "betterartifacts"  # a custom property on everything the add-on puts in the scene


class Problem(Exception):
    """Something the artist can act on: the words are shown as they are."""


def settings(scene):
    return scene.betterartifacts


def safe_name(text, fallback="review"):
    return re.sub(r"[^\w-]+", "-", text or "").strip("-")[:60] or fallback


def folder(scene, *below):
    """The folder pictures and pages go in: beside the .blend, or in Blender's own user folder while it isn't saved."""
    path = settings(scene).folder or "//review"
    if path.startswith("//") and not bpy.data.filepath:
        if __package__.startswith("bl_ext."):
            base = bpy.utils.extension_path_user(__package__, path="", create=True)
        else:
            base = bpy.utils.user_resource("DATAFILES", path=TAG, create=True)
        path = os.path.join(base, "unsaved")
    path = os.path.join(bpy.path.abspath(path), *below)
    try:
        os.makedirs(path, exist_ok=True)
    except OSError as e:
        raise Problem("The folder %s can't be made (%s). Choose another one under Settings" % (path, e.strerror or e))
    return os.path.normpath(path)


def new_path(directory, name, ext=""):
    """A path nothing is at yet."""
    base = "%s-%s" % (safe_name(name, "version"), time.strftime("%Y%m%d-%H%M%S"))
    path, n = os.path.join(directory, base + ext), 2
    while os.path.exists(path):
        path, n = os.path.join(directory, "%s-%d%s" % (base, n, ext)), n + 1
    return path


def keep_path(path):
    """Relative to the .blend when that is saved, so the project can move."""
    if bpy.data.filepath:
        try:
            return bpy.path.relpath(path)
        except ValueError:  # another drive on Windows
            pass
    return path


def fps_of(scene):
    return scene.render.fps / scene.render.fps_base


def camera_at(scene, frame):
    """The camera the scene is seen through at a frame: markers bound to cameras switch it."""
    bound = sorted(((m.frame, m.camera) for m in scene.timeline_markers if m.camera), key=lambda x: x[0])
    before = [cam for at, cam in bound if at <= frame]
    return before[-1] if before else bound[0][1] if bound else scene.camera


def view3d(context):
    """(window, area, region, space, region data) of the 3D view the artist is in, or of the first one; None without one."""
    window = context.window
    areas = [context.area] if context.area and context.area.type == "VIEW_3D" else []
    if window and window.screen:
        areas += [a for a in window.screen.areas if a.type == "VIEW_3D"]
    for area in areas:
        region = next((r for r in area.regions if r.type == "WINDOW"), None)
        if region:
            space = area.spaces.active
            return window, area, region, space, space.region_3d
    return None


class render_to:
    """Sets the scene to write one .webp picture at a path, and puts every setting back after."""

    def __init__(self, scene, path, percentage=None, quality=90):
        self.scene, self.path, self.percentage, self.quality = scene, path, percentage, quality

    def __enter__(self):
        r = self.scene.render
        im = r.image_settings
        self.was = [(r, k, getattr(r, k)) for k in ("filepath", "resolution_percentage", "use_file_extension", "use_overwrite", "use_placeholder")]
        # the kind of file goes back first: which colors and depths there are depends on it (5.0 also splits pictures from movies)
        self.was += [(im, k, getattr(im, k)) for k in ("media_type", "file_format", "color_mode", "color_depth", "quality") if hasattr(im, k)]
        if hasattr(im, "media_type"):
            im.media_type = "IMAGE"
        im.file_format, im.color_mode, im.quality = "WEBP", "RGB", self.quality
        r.filepath, r.use_file_extension, r.use_overwrite, r.use_placeholder = self.path, False, True, False
        if self.percentage:
            r.resolution_percentage = self.percentage
        return self

    def __exit__(self, *_):
        for thing, k, v in self.was:
            try:
                setattr(thing, k, v)
            except TypeError:  # a depth the format has by itself
                pass


_icons = None


def icon(*names):
    """The first of these icons this Blender has."""
    global _icons
    if _icons is None:
        _icons = set(bpy.types.UILayout.bl_rna.functions["prop"].parameters["icon"].enum_items.keys())
    return next((n for n in names if n in _icons), "NONE")


def redraw(context):
    for window in context.window_manager.windows if context.window_manager else []:
        for area in window.screen.areas:
            if area.type in {"VIEW_3D", "DOPESHEET_EDITOR", "TIMELINE"}:
                area.tag_redraw()
