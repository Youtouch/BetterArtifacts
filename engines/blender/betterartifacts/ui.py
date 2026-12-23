"""The Review tab in the 3D view's sidebar."""
import json
import os
import textwrap

import bpy
from bpy.types import Panel, UIList

from . import common, notes, page, props
from .common import icon, settings

DOTS = {"dislike": "01", "change": "03", "like": "04", "idea": "05", "note": "09"}


def dot(meaning):
    n = DOTS.get(meaning, "09")
    return icon("STRIP_COLOR_" + n, "SEQUENCE_COLOR_" + n, "DOT")


def wrap(layout, context, text, indent=0):
    """A long text as lines that fit the sidebar."""
    width = max(16, int((context.region.width / context.preferences.system.ui_scale - 40 - indent * 20) / 6.6))
    col = layout.column(align=True)
    col.scale_y = 0.8
    for line in textwrap.wrap(text, width)[:20]:
        col.label(text=line)


class BA_UL_versions(UIList):
    def draw_item(self, _context, layout, _data, item, _icon, _active, _name, index):
        layout.prop(item, "name", text="", emboss=False, icon="HOME" if index == 0 else "BLANK1")

    def draw_filter(self, _context, _layout):
        pass


class BA_UL_notes(UIList):
    def draw_item(self, context, layout, data, item, _icon, _active, _name, _index):
        row = layout.row(align=True)
        row.active = not item.done
        alone = len({n.who for n in data.notes if n.who}) < 2  # with one reviewer, the room goes to the words
        row.label(text="%s · %s" % (item.name, item.who) if item.who and not alone else item.name, icon=dot(item.meaning))  # the words first: the sidebar is narrow
        side = row.row()
        side.alignment = "RIGHT"
        if item.timed:
            side.label(text=str(item.frame) if item.end <= item.frame else "%d-%d" % (item.frame, item.end))
        side.prop(item, "done", text="")

    def filter_items(self, _context, data, _name):
        items = data.notes
        words = self.filter_name.lower()
        flags = []
        for n in items:
            on = data.show == "*" or not n.option or n.option == data.show or data.show in notes.data_of(n).get("also", [])
            flags.append(self.bitflag_filter_item if on and (not words or words in ("%s %s %s" % (n.who, n.name, n.ref)).lower()) else 0)
        return flags, []


class Side:
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Review"


class BA_PT_send(Side, Panel):
    bl_label = "Send to review"
    bl_idname = "BA_PT_send"

    def draw(self, context):
        layout, scene = self.layout, context.scene
        s = settings(scene)
        items, name, at = props.versions(scene)
        layout.row(align=True).prop(s, "kind", expand=True)
        if s.kind == "PICTURES":
            layout.row(align=True).prop(s, "source", expand=True)
            col = layout.column(align=True)
            col.operator("betterartifacts.take_picture", icon="RESTRICT_RENDER_OFF")
            row = col.row(align=True)
            row.operator("betterartifacts.take_render", text="Last render", icon="RENDER_RESULT")
            row.operator("betterartifacts.add_pictures", text="Files…", icon="FILE_FOLDER")
        elif s.kind == "CLIP":
            layout.row(align=True).prop(s, "clip_source", expand=True)
            col = layout.column(align=True)
            col.operator("betterartifacts.take_clip", icon="FILE_MOVIE")
            col.operator("betterartifacts.add_frames", text="Rendered frames…", icon="FILE_FOLDER")
        else:
            layout.operator("betterartifacts.add_model", icon="MESH_DATA")
        if items:
            row = layout.row()
            row.template_list("BA_UL_versions", "", s, name, s, at, rows=3)
            col = row.column(align=True)
            col.operator("betterartifacts.version", text="", icon="REMOVE").act = "REMOVE"
            if len(items) > 1:
                col.separator()
                col.operator("betterartifacts.version", text="", icon="TRIA_UP").act = "UP"
                col.operator("betterartifacts.version", text="", icon="TRIA_DOWN").act = "DOWN"
            i = getattr(s, at)
            if 0 <= i < len(items):
                row = layout.row()
                row.active = False
                row.label(text=items[i].detail)
        else:
            wrap(layout, context, {"PICTURES": "Take one picture, change the scene, take another. The page shows them side by side.",
                                   "CLIP": "Take a playblast of each version. They play side by side, frame for frame, with your timeline markers as key moments.",
                                   "MODEL": "Select objects and add them. The reviewer turns the model and pins notes on its surface."}[s.kind])
        col = layout.column()
        col.use_property_split, col.use_property_decorate = True, False
        col.prop(s, "title", text="Title", **({"placeholder": page.title_of(scene)} if bpy.app.version >= (4, 1, 0) else {}))
        col.prop(s, "question", text="Question", **({"placeholder": "Which one, and why?"} if bpy.app.version >= (4, 1, 0) else {}))
        col.prop(s, "round")
        row = layout.row()
        row.scale_y = 1.4
        row.enabled = bool(items)
        row.operator("betterartifacts.make_page", icon="URL")
        if s.page:
            row = layout.row(align=True)
            row.operator("betterartifacts.open_page", text=os.path.basename(s.page), icon="FILE_TICK")
            row.operator("betterartifacts.open_folder", text="", icon="FILE_FOLDER")


class BA_PT_settings(Side, Panel):
    bl_label = "Settings"
    bl_idname = "BA_PT_settings"
    bl_parent_id = "BA_PT_send"
    bl_options = {"DEFAULT_CLOSED"}

    def draw(self, context):
        layout, s = self.layout, settings(context.scene)
        layout.use_property_split, layout.use_property_decorate = True, False
        layout.prop(s, "folder")
        layout.prop(s, "clip_width")
        layout.prop(s, "quality")
        layout.prop(s, "overlays")


class BA_PT_notes(Side, Panel):
    bl_label = "Notes"
    bl_idname = "BA_PT_notes"

    def draw(self, context):
        layout, s = self.layout, settings(context.scene)
        layout.operator("betterartifacts.open_notes", text="Open feedback…", icon="IMPORT")
        if not s.notes:
            wrap(layout, context, "Open the .feedback.json files your reviewers sent back.")
            return
        if len(json.loads(s.options or "[]")) > 1:
            layout.prop(s, "show", text="")
        layout.template_list("BA_UL_notes", "", s, "notes", s, "notes_at", rows=5)
        if 0 <= s.notes_at < len(s.notes):
            self.one(context, layout.box(), s.notes[s.notes_at])
        col = layout.column(align=True)
        col.operator("betterartifacts.write_replies", icon="EXPORT")
        if s.replies:
            row = col.row(align=True)
            row.operator("betterartifacts.open_folder", text=s.replies, icon="FILE_TICK")
        layout.operator("betterartifacts.remove_notes", icon="TRASH")

    def one(self, context, box, note):
        data = notes.data_of(note)
        row = box.row()
        about = "%s (%s)" % (data["label"], note.ref) if note.option else "The whole round" if note.ref == "overall" else "Last round"
        row.label(text=about, icon=dot(note.meaning))
        if note.timed or note.placed:
            row.operator("betterartifacts.go", text="", icon="VIEWZOOM", emboss=False)
        wrap(box, context, "%s: %s" % (note.who, note.name) if note.who else note.name)
        more = ([data["priority"].capitalize() + " priority"] if data.get("priority") else []) + data.get("tags", [])
        if more:
            box.label(text=", ".join(more), icon="BOOKMARKS")
        for who, text in data.get("replies", [])[:6]:
            wrap(box, context, "↳ %s: %s" % (who or "Someone", text))
        if not note.ref.startswith("last:"):
            box.prop(note, "answer", text="", icon=icon("GREASEPENCIL"), **({"placeholder": "Answer"} if bpy.app.version >= (4, 1, 0) else {}))
            box.prop(note, "done")


class BA_PT_view(Side, Panel):
    bl_label = "In the view"
    bl_idname = "BA_PT_view"
    bl_parent_id = "BA_PT_notes"
    bl_options = {"DEFAULT_CLOSED"}

    @classmethod
    def poll(cls, context):
        return bool(settings(context.scene).notes)

    def draw(self, context):
        layout, s = self.layout, settings(context.scene)
        layout.use_property_split, layout.use_property_decorate = True, False
        layout.prop(s, "words")
        layout.prop(s, "hold", text="Hold for frames")


CLASSES = (BA_UL_versions, BA_UL_notes, BA_PT_send, BA_PT_settings, BA_PT_notes, BA_PT_view)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)


def unregister():
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
