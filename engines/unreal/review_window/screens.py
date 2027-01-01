# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""An interface screen (a Widget Blueprint) under review: its texts, bars and variables, its animations frame by frame, on several screen sizes.

Unreal draws it the way its designer does, with a widget component that stands far away from everything and is never saved.
The game's own code does not run for it, only what the screen does in Pre Construct. Each "camera" is a size of screen, with
the project's own rule for how large the interface is on it. Written from Epic's Python API reference and tested against a
stand-in for the unreal module; and in Unreal 5.8.4, drawn in software.
"""
import os
import re
import time

import unreal

import review_kit_bridge as rk

from . import editor as E
from review_kit_core import setup as S, studio
from .editor import load, quiet
from review_kit_core.setup import OWN, Problem
from .things import KINDS, Thing

FAR = (0.0, 0.0, -500000.0)  # five kilometres down, where no level is
BEHIND = {"dark": (0.012, 0.014, 0.02), "gray": (0.216, 0.216, 0.216), "light": (0.8, 0.8, 0.8)}
SIZES = (("Full-HD", "Full HD", 1920, 1080, True), ("ultrawide", "Ultrawide", 3440, 1440, True), ("handheld", "Handheld", 1280, 800, True),
         ("tablet", "Tablet", 2048, 1536, False), ("phone", "Phone", 2400, 1080, False), ("Old-4-3", "Old 4:3", 1024, 768, False))
AGAIN = 1.0              # seconds after which it is made anew, in case someone changed it in the designer
MOST_SHOWN = 24          # values that are ready to change; the others wait under Set up
CURVE = ((480.0, 0.444), (720.0, 0.666), (1080.0, 1.0), (8640.0, 8.0))  # what Unreal starts a project with
# What a part of a screen lets a person try: (classes, name of the value, kind, how to read it, how to set it, the property to write)
PARTS = (
    (("TextBlock", "RichTextBlock", "EditableText", "EditableTextBox", "MultiLineEditableText", "MultiLineEditableTextBox"), "Text", "text", "get_text", "set_text", "text"),
    (("ProgressBar",), "Percent", "float", "percent", "set_percent", "percent"),
    (("TextBlock",), "Size", "float", None, None, "font"),
    (("TextBlock", "Image"), "Color", "color", "color_and_opacity", "set_color_and_opacity", "color_and_opacity"),
    (("ProgressBar",), "FillColor", "color", "fill_color_and_opacity", "set_fill_color_and_opacity", "fill_color_and_opacity"),
)


# ---------- how large an interface is on a screen ----------

def scale_rule(ini):
    """(rule, [(pixels, scale)], (width, height) it was designed for) out of the project's DefaultEngine.ini."""
    at = re.search(r"^\[/Script/Engine\.UserInterfaceSettings\]\s*$(.*?)(?=^\[|\Z)", ini or "", re.M | re.S | re.I)
    text = at.group(1) if at else ""
    rule = re.search(r"^UIScaleRule=(\w+)", text, re.M)
    curve = re.search(r"^UIScaleCurve=.*$", text, re.M)
    keys = [(float(a), float(b)) for a, b in re.findall(r"Time=([\d.]+),\s*Value=([\d.]+)", curve.group(0))] if curve else []
    made = re.search(r"^DesignScreenSize=\(X=(\d+),Y=(\d+)\)", text, re.M)
    return (rule.group(1) if rule else "ShortestSide"), sorted(keys) or list(CURVE), (int(made.group(1)), int(made.group(2))) if made else (1920, 1080)


def scale_on(rule, wide, high):
    how, keys, made = rule
    if how == "ScaleToFit":
        return max(0.1, min(wide / float(made[0] or 1), high / float(made[1] or 1)))
    side = {"Horizontal": wide, "Vertical": high, "LongestSide": max(wide, high)}.get(how, min(wide, high))
    if side <= keys[0][0]:
        return max(0.1, keys[0][1])
    for (a, x), (b, y) in zip(keys, keys[1:]):
        if side <= b:
            return max(0.1, x + (y - x) * (side - a) / ((b - a) or 1.0))
    return max(0.1, keys[-1][1])


def project_rule():
    try:
        with open(os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), "Config", "DefaultEngine.ini"), "rb") as f:
            raw = f.read()
        return scale_rule(raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig", "replace"))
    except OSError:
        return scale_rule("")


# ---------- one screen ----------

WROTE = {}  # path of a screen: { (part, property): what was written into it from here, in letters }


def as_word(value):
    return value.export_text() if hasattr(value, "export_text") else str(value)


class Drawing:
    """A picture that Unreal draws in its next turns. Asked like Unreal's own screenshot task."""

    def __init__(self, screen, file):
        self.screen, self.file, self.moved, self.over = screen, file, E.Moved(), False

    def is_task_done(self):
        if not self.over and self.moved.done():
            if self.screen.fresh:  # a new screen's first drawing can be its ground alone, on a computer that is busy
                self.screen.fresh = False
                self.screen.panel.request_render_update()
                self.moved = E.Moved()
                return False
            self.over = self.screen.save(self.file)
        return self.over


def _is(widget, names):
    return any(isinstance(widget, getattr(unreal, n)) for n in names if hasattr(unreal, n))


def _color(v):
    """A SlateColor or LinearColor as a LinearColor."""
    return quiet(v.get_editor_property, "specified_color") if hasattr(unreal, "SlateColor") and isinstance(v, unreal.SlateColor) else v


class Screen(Thing):
    turns, fresh = False, False

    def spawn(self):
        self.remove()
        self.asset = load(self.path) or quiet(unreal.find_asset, self.path)
        if self.asset and self.taken_back():
            quiet(unreal.BlueprintEditorLibrary.compile_blueprint, self.asset)
        self.cls = quiet(unreal.BlueprintEditorLibrary.generated_class, self.asset) if self.asset else None
        if not self.asset or not self.cls:
            raise Problem(f"{self.path} is not in this project any more, or it has an error. Compile it in Unreal first")
        actor = E.put_in_level(unreal.Actor, FAR, (0, 0))
        if not actor:
            raise Problem("Unreal could not make room to draw %s" % self.asset.get_name())
        self.actors.append(actor)
        quiet(actor.set_actor_label, "Review: %s" % self.asset.get_name(), False)
        self.panel = self.component(actor)
        if not self.panel:
            self.remove()
            raise Problem("Unreal could not make a widget component to draw %s with" % self.asset.get_name())
        for k, v in {"tick_when_offscreen": True, "manually_redraw": True}.items():
            quiet(self.panel.set_editor_property, k, v)
        self.panel.set_editor_property("widget_class", self.cls)  # as if a person chose it in the details: Unreal makes the widget the way its designer does
        self.panel = quiet(actor.get_component_by_class, unreal.WidgetComponent) or self.panel  # setting it can make another one
        self.widget = quiet(self.panel.get_user_widget_object)
        if not self.widget:
            self.widget = unreal.new_object(self.cls, actor)
            self.panel.set_widget(self.widget)
        self.size, self.middle, self.animation, self.last = 1.0, list(FAR), None, time.monotonic()
        self.parts_, self.fresh = None, True

    def taken_back(self):
        """Whether somebody pressed undo on what was written here. Unreal gives the designer its old values back then, and goes on
        making the screen from the last compile, which has the new ones."""
        wrote = WROTE.get(self.path) or {}
        for short, value in list(wrote.items()):
            holder = quiet(unreal.EditorUtilityLibrary.find_source_widget_by_name, self.asset, short[0])
            if not holder or as_word(quiet(holder.get_editor_property, short[1])) != value:
                del WROTE[self.path]
                return True
        return False

    def component(self, actor):
        """A new widget component on the actor, as Add in the level editor's details makes one. Unreal's Python has no plain call for it.
        AddComponentByClass has one, but what it makes is thrown away with the next property that is set on it."""
        get = lambda: quiet(actor.get_component_by_class, unreal.WidgetComponent)

        def add():
            data = unreal.get_engine_subsystem(unreal.SubobjectDataSubsystem)
            root = data.k2_gather_subobject_data_for_instance(actor)[0]
            with E.unseen():
                data.add_new_subobject(unreal.AddNewSubobjectParams(parent_handle=root, new_class=unreal.WidgetComponent))
        quiet(add)
        if not get():
            quiet(actor.call_method, "AddComponentByClass", (unreal.WidgetComponent, False, unreal.Transform(), False))
        return get()

    def remove(self):
        super().remove()
        self.panel = self.widget = None

    def measure(self):
        pass

    # ---------- what is in it ----------
    def children(self):
        """{ name: widget } of the parts that belong to this screen itself, not to a screen inside it."""
        if self.parts_ is None:
            inside = lambda o: quiet(o.get_outer) and quiet(o.get_outer().get_outer) == self.widget
            self.parts_ = {o.get_name(): o for o in unreal.ObjectIterator(unreal.Widget) if inside(o)}
        return self.parts_

    def animations(self):
        """{ name: animation } as the designer lists them."""
        found = {}
        for a in unreal.ObjectIterator(unreal.WidgetAnimation):
            path = a.get_path_name()  # /Game/UI/WBP_HUD.WBP_HUD_C:Intro_INST is the one that plays, WBP_HUD:Intro the one its designer edits
            if path.startswith(self.path + ".") and path.split(":")[0].endswith("_C"):
                found[re.sub(r"_INST$", "", a.get_name())] = a
        return found

    def part(self, name):
        """(the widget, its line in PARTS) of Screen.Title.Text, or (None, None) of a variable."""
        child, _, what = name[len(OWN["screen"]):].rpartition(".")
        widget = self.children().get(child) if child else None
        return widget, next((p for p in PARTS if widget and p[1] == what and _is(widget, p[0])), None)

    def names(self, folder):
        out, more = [], []
        for name in re.findall(r'VarName="([^"\r\n]{1,100})"', quiet(E.object_text, self.asset, folder) or ""):
            if OWN["screen"] + name not in out:
                out.append(OWN["screen"] + name)
        for child, widget in self.children().items():
            for p in PARTS:
                if _is(widget, p[0]):
                    (out if p[1] in ("Text", "Percent") else more).append("%s%s.%s" % (OWN["screen"], child, p[1]))
        return out + more

    def ready(self, name, count):
        return count < MOST_SHOWN and not name.endswith((".Color", ".FillColor", ".Size"))

    def raw(self, name):
        """What it holds now, in Unreal's own kind."""
        widget, p = self.part(name)
        if not p:
            return quiet(self.widget.get_editor_property, name[len(OWN["screen"]):]) if "." not in name[len(OWN["screen"]):] else None
        if p[1] == "Size":
            return float(quiet(quiet(widget.get_editor_property, "font").get_editor_property, "size") or 0)
        return quiet(getattr(widget, p[3])) if p[3].startswith("get_") else _color(quiet(widget.get_editor_property, p[3]))

    def read(self, name):
        now = self.raw(name)
        if now is None:
            return None
        if isinstance(now, (unreal.Text, str)) and not isinstance(now, unreal.Name):
            return "text", str(now)
        got = E.kind_of(now)
        if got and "." not in name[len(OWN["screen"]):] and not self.try_variable(name, now):
            return None  # it can't be changed for one screen, so there is nothing to try
        return got

    def try_variable(self, name, value):
        try:
            self.widget.set_editor_property(name[len(OWN["screen"]):], value, unreal.PropertyAccessChangeNotifyMode.NEVER)
            return True
        except Exception:
            return False

    def native(self, name, kind, value, now):
        """The page's value in Unreal's own kind. A color keeps how see-through it is, which the page has no word for."""
        text = E.as_text(kind, value)
        if kind == "color":
            text += rk._hex(now)[7:]
        return rk._convert(text, now)

    # ---------- a moment of it ----------
    def go(self, frame, fps, values, kinds, extra=None):
        extra = extra or {}
        which = extra.get("animation")
        valid = self.actors and all(quiet(unreal.SystemLibrary.is_valid, x) for x in (self.actors[0], self.panel, self.widget))
        if not valid or which != self.animation or time.monotonic() - self.last > AGAIN:
            self.spawn()  # an animation leaves what it moved where it was, so another one starts from a new screen
        self.last, self.animation, self.frame = time.monotonic(), which, frame
        own = {n: v for n, v in values.items() if n.startswith(OWN["screen"])}
        variables = {n: v for n, v in own.items() if "." not in n[len(OWN["screen"]):]}
        for n, v in variables.items():
            now = self.raw(n)
            if now is not None:
                self.try_variable(n, self.native(n, kinds[n], v, now))
        if variables:
            quiet(self.widget.pre_construct, True)  # where a screen puts its variables into its parts
        for n, v in own.items():
            if n not in variables:
                self.put_part(n, kinds[n], v)
        self.panel.set_background_color(unreal.LinearColor(*(BEHIND.get(extra.get("behind")) or BEHIND["dark"]), 1.0))
        a = self.animations().get(which) if which else None
        if a:
            at = quiet(a.get_start_time) or 0.0
            self.widget.play_animation(a, min(self.seconds(a), frame / float(fps)) + at)
            self.widget.flush_animations()
            self.widget.pause_animation(a)  # holds it there, and draws that moment

    def put_part(self, name, kind, value):
        widget, p = self.part(name)
        if not p:
            return
        now = self.raw(name)
        if p[1] == "Size":
            font = widget.get_editor_property("font")
            font.set_editor_property("size", type(font.get_editor_property("size"))(value))
            widget.set_font(font)
            return
        new = self.native(name, kind, value, now)
        if p[1] == "Color" and _is(widget, ("TextBlock",)):
            new = unreal.SlateColor(specified_color=new)
        getattr(widget, p[4])(new)

    def draw(self, size, file):
        """Starts a picture on a screen of this size. Returns the task to ask when it is done."""
        wide, high = size
        k = scale_on(project_rule(), wide, high)
        self.panel.set_draw_size(unreal.Vector2D(round(wide / k), round(high / k)))
        self.panel.request_render_update()
        return Drawing(self, file)

    def save(self, file):
        target = quiet(self.panel.get_render_target)
        if not target:
            return False
        kind = unreal.DesiredImageFormat.PNG if file.endswith(".png") else unreal.DesiredImageFormat.JPG
        try:
            unreal.ImageWriteBlueprintLibrary.export_to_disk(target, file, unreal.ImageWriteOptions(format=kind, compression_quality=92, overwrite_file=True, async_=False))
        except Exception:
            return False  # it is there, and nothing is drawn in it yet: asked again the next turn
        return os.path.exists(file) and os.path.getsize(file) > 0

    # ---------- what there is to know about it ----------
    def seconds(self, a):
        return max(0.0, float((quiet(a.get_end_time) or 0.0) - (quiet(a.get_start_time) or 0.0)))

    def length(self):
        """As long as its longest animation, at 60 frames a second. A screen without one is a single picture."""
        longest = max([self.seconds(a) for a in self.animations().values()] or [0.0])
        return (int(round(longest * 60)) + 1 if longest else 1), 60

    def about(self):
        names = [n for n in self.animations() if re.fullmatch(r"\w{1,60}", n)][:24]
        count = len(self.children())
        words = ["%d part%s" % (count, "" if count == 1 else "s")] + (["%d animation%s" % (len(names), "" if len(names) == 1 else "s")] if names else [])
        return ", ".join(words), {"animations": names}

    def cameras(self):
        rule = project_rule()
        own = studio.screens(self.path)
        sizes = [(S.slug(n, 24), n, w, h, True) for n, w, h in own] if own else SIZES
        return [{"id": id_, "name": name, "from": size_words(rule, w, h), "on": on, "screen": [w, h]} for i, (id_, name, w, h, on) in enumerate(sizes) if id_ not in [x[0] for x in sizes[:i]]]

    # ---------- into the project ----------
    def can_write(self):
        return True

    def write(self, values, kinds):
        """Into the Widget Blueprint: a variable's default, or the part as its designer shows it. A text that is there to be
        translated stays: written from here it would lose its place in the translations."""
        left = []
        quiet(self.asset.modify, True)  # so that undo takes them back
        for name, value in values.items():
            try:
                done = self.write_one(name, kinds[name], value)
            except Exception as error:
                unreal.log_error(f"Review: {error}")
                done = False
            if not done:
                left.append(name)
        if len(left) < len(values):
            quiet(unreal.BlueprintEditorLibrary.compile_blueprint, self.asset)
            self.spawn()
        return left

    def write_one(self, name, kind, value):
        _, p = self.part(name)
        short = name[len(OWN["screen"]):]
        if p:
            holder, prop = unreal.EditorUtilityLibrary.find_source_widget_by_name(self.asset, short.rpartition(".")[0]), p[5]
        else:
            holder, prop = unreal.get_default_object(self.cls), short
        if not holder:
            return False
        now = holder.get_editor_property(prop)
        if p and p[1] == "Size":
            now.set_editor_property("size", type(now.get_editor_property("size"))(value))
            holder.set_editor_property(prop, now)
            WROTE.setdefault(self.path, {})[(short.rpartition(".")[0], prop)] = as_word(holder.get_editor_property(prop))
            return abs(float(holder.get_editor_property(prop).get_editor_property("size")) - value) < 0.01
        if isinstance(now, unreal.Text) and not quiet(unreal.TextLibrary.text_is_culture_invariant, now):
            return False
        new = self.native(name, kind, value, _color(now))
        holder.set_editor_property(prop, unreal.SlateColor(specified_color=new) if _color(now) is not now else new)
        got, want = _color(holder.get_editor_property(prop)), new
        if p:
            WROTE.setdefault(self.path, {})[(short.rpartition(".")[0], prop)] = as_word(holder.get_editor_property(prop))
        return rk._hex(got) == rk._hex(want) if kind == "color" else abs(got - want) < 1e-4 * max(1.0, abs(want)) if kind == "float" else got == want


def size_words(rule, wide, high):
    k = scale_on(rule, wide, high)
    return "%d × %d%s" % (wide, high, "" if abs(k - 1) < 0.005 else ", interface at %d%%" % round(k * 100))


KINDS["screen"] = Screen
