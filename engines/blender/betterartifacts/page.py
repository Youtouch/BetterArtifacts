"""Makes the page: one HTML file with every version in it, opened in the browser. Nothing is sent anywhere."""
import json
import os
import webbrowser
from pathlib import Path

import bpy
from bpy.types import Operator

from . import common, props
from .common import Problem, settings
from .review_page import image_review, model_review, option_ids, sequence_review, slug, write_page

TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "template.html")
KEEP_PAGES = 30


def title_of(scene):
    file = os.path.splitext(os.path.basename(bpy.data.filepath))[0]
    return settings(scene).title.strip() or file.replace("_", " ") or scene.name


def build(scene):
    """(the page's path, how many versions)"""
    s = settings(scene)
    items = props.versions(scene)[0]
    if not items:
        raise Problem("There is nothing to send yet")
    versions = []
    for v in items:
        path = bpy.path.abspath(v.path)
        if not os.path.exists(path):
            raise Problem("The files of \"%s\" are gone (%s). Take it off the list and take it again" % (v.name, path))
        versions.append((v.name or "Untitled", path, json.loads(v.data or "{}"), v.detail))
    title, question = title_of(scene), s.question.strip()
    review = slug(title)
    if s.kind == "CLIP":
        size = max((d["size"] for _, _, d, _ in versions), key=lambda x: x[0] * x[1])
        shots = [{"label": name, "pictures": [os.path.join(path, "%04d.webp" % i) for i in range(d["count"])], "fps": d["fps"], "summary": detail,
                  "moments": [((f - d["start"]) / d["step"] / d["fps"], label) for f, label in d.get("moments", [])]} for name, path, d, detail in versions]
        spec, files = sequence_review(review, title, shots, size, question, s.round)
    elif s.kind == "MODEL":
        size = (1280, 960)
        spec, files = model_review(review, title, [(name, path) for name, path, _, _ in versions], question, size=size, round=s.round)
    else:
        size = max((d["size"] for _, _, d, _ in versions), key=lambda x: x[0] * x[1])
        spec, files = image_review(review, title, [(name, path) for name, path, _, _ in versions], question, size=size, round=s.round, fill=True)
    for option, (_, _, _, detail) in zip(spec["options"], versions):
        option["summary"] = detail
    out = os.path.join(common.folder(scene), "%s-r%d.html" % (common.safe_name(review), s.round))
    try:
        write_page(TEMPLATE, out, spec, files)
    except OSError as e:
        raise Problem("The page can't be saved: %s" % (e.strerror or e))
    page = s.pages.add()
    page.review, page.round = review, s.round
    page.data = json.dumps({"kind": s.kind, "stage": list(size), "options": [[oid, name, d] for oid, (name, _, d, _) in zip(option_ids(len(versions)), versions)]})
    while len(s.pages) > KEEP_PAGES:
        s.pages.remove(0)
    s.page = common.keep_path(out)
    return out, len(versions)


def show(path):
    if not bpy.app.background:
        webbrowser.open(Path(path).as_uri())


class BA_OT_make_page(Operator):
    bl_idname = "betterartifacts.make_page"
    bl_label = "Make the page"
    bl_description = "Put these versions in one HTML file and open it in your browser. Send that file to whoever reviews it"
    bl_options = {"UNDO"}

    def execute(self, context):
        try:
            path, n = build(context.scene)
        except (Problem, ValueError) as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        show(path)
        self.report({"INFO"}, "%s: %d version%s, %.1f MB, one file to send" % (os.path.basename(path), n, "" if n == 1 else "s", os.path.getsize(path) / 1e6))
        return {"FINISHED"}


class BA_OT_open_page(Operator):
    bl_idname = "betterartifacts.open_page"
    bl_label = "Open the page again"
    bl_description = "Open the last page you made in your browser"

    def execute(self, context):
        path = bpy.path.abspath(settings(context.scene).page)
        if not os.path.isfile(path):
            self.report({"ERROR"}, "The page isn't there any more. Make it again")
            return {"CANCELLED"}
        show(path)
        return {"FINISHED"}


class BA_OT_open_folder(Operator):
    bl_idname = "betterartifacts.open_folder"
    bl_label = "Show the folder"
    bl_description = "Open the folder with your pages, pictures and replies"

    def execute(self, context):
        try:
            path = common.folder(context.scene)
        except Problem as e:
            self.report({"ERROR"}, str(e))
            return {"CANCELLED"}
        if not bpy.app.background:
            bpy.ops.wm.path_open(filepath=path)
        return {"FINISHED"}


CLASSES = (BA_OT_make_page, BA_OT_open_page, BA_OT_open_folder)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)


def unregister():
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
