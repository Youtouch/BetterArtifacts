# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""One review as it stands in Unreal: the Stage of the contract (review_kit_core/engine.py)."""
import os

import unreal

import review_kit_bridge as rk

from review_kit_core import engine, extend
from review_kit_core import setup as S
from review_kit_core.files import quiet
from review_kit_core.setup import Problem, effect_name, file_of

from . import data, flats, screens, things, toolset
from .editor import After, Effect, Eye, load, Level, Moved, Sequence, actor_view, as_text, file_of_package, kind_of, level_cameras, lit_apart, one_after_another, playing, property_value, rotator, set_quietly, step, subsystem, unsaved, usual_cameras, vector, viewport_view
from .game import Lens, OwnEyes
from .room import Room, places


SURFACES = ("model", "material", "animation", "level")
WAYS = (  # of Unreal's own view modes, the ones that Epic's guide to the cost of effects looks at, and the two that a model is looked at in
    ("overdraw", "Overdraw", "How often each spot is drawn over itself", "VMI_QUAD_OVERDRAW", (("ShaderComplexity", True), ("QuadOverdraw", True))),
    ("complexity", "Shader complexity", "What each spot costs to draw: green is cheap, red and white are expensive", "VMI_SHADER_COMPLEXITY", (("ShaderComplexity", True),)),
    ("wireframe", "Wireframe", "Its triangles", "VMI_BRUSH_WIREFRAME", (("Wireframe", True), ("PostProcessing", False))),
    ("unlit", "Unlit", "Its colors without any light", "VMI_UNLIT", (("Lighting", False), ("PostProcessing", False))),
    ("form", "Form only", "Gray in the level's light, with its normal maps", "VMI_LIT_DETAIL_LIGHTING", (("OverrideDiffuseAndSpecular", True),), SURFACES),
    ("surface", "Surface by part", "Its color, roughness, metal, normals and more, beside each other", "VMI_VISUALIZE_BUFFER", (("VisualizeBuffer", True),), SURFACES),
    ("shots", "Collision for shots", "What shots and sight hit", "VMI_COLLISION_VISIBILITY", (("CollisionVisibility", True), ("PostProcessing", False)), ("model", "level")),
    ("steps", "Collision for characters", "What characters bump into and stand on", "VMI_COLLISION_PAWN", (("CollisionPawn", True), ("PostProcessing", False)), ("model", "level")),
)

QUALITY = "sg.EffectsQuality"  # Unreal's setting for it, 0 to 4. Each emitter can say what it leaves out on which
LEVELS = (("low", "Low", 0), ("medium", "Medium", 1), ("high", "High", 2), ("epic", "Epic", 3))


class Stage(engine.Stage):
    """Everything the review has in the level. go() for a moment, look() for a camera, picture() for a file, close() to leave no trace."""

    def __init__(self, setup):
        super().__init__(setup)
        self.level, self.renew, self.since = None, 0, 0  # the quality of effects that the editor had before see(); how often an effect has to start until it has the new one; the editor's turn when it did last
        self.silent = None       # where the editor's own sound was off before the first one was heard
        self.moved, self.way = None, None  # since the last go(); how it is shown, where that isn't as the game shows it
        self.task, self.sheet = None, {}  # the picture on its way; the textures of a sheet by their id
        self.source, self.each = None, {}  # each: more than one asset, by the version that shows it
        self.rooms = {}  # the ones with a light of their own
        self.was_exact = None  # how the person had the viewport, while it is as a review needs it
        self.place, self.spots = None, {}  # where it stands, if not in the review's own place; what stands ready in the others
        self.eye, self.lens = Eye("Review: eye"), Eye("Review: lens")
        self.looking, self.home, self.props, self.late = None, None, {}, False
        self.usually = None  # the pane, and the view mode that the person had in it before see()
        self.files = {}  # asset -> (whether it has changes nobody saved, when its file was written)
        self.kinds = {v["name"]: v["kind"] for v in setup["values"]}

    STANDS = ("effect", "model", "animation", "material")

    def open(self):
        self.home = quiet(viewport_view) if self.setup["source"] not in ("screen", "data") else None  # a screen is drawn elsewhere, and while data is tuned the person moves about
        self.put_up(self.setup["at"], self.setup["turn"])

    def put_up(self, at, turn):
        s, self.source, self.each = self.setup, None, {}
        own = extend.builder(s)

        def make(asset):
            if own:
                return things.Own(own, asset, at, turn, s)
            if s["source"] == "sequence":
                return Sequence(asset)
            if s["source"] == "level":
                return Level(asset)
            if s["source"] == "data":
                return data.Data(asset, s)
            return things.KINDS[s["source"]](asset, at, turn, s) if s["source"] in things.KINDS else Effect(asset, at, turn, s.get("seed", 1))
        for x in S.compared(s):  # all of them in one place, and all but one out of sight
            self.each[x["id"]] = self.source = make(x["asset"])
            self.source.spawn()
            self.source.show(False)
        if not self.each:
            self.source = make(s["asset"])
            self.source.spawn()
        self.turn_to(next(iter(self.each), None))

    def stand(self, place):
        """Each place has a copy of its own, and one of them is in sight: an effect keeps the moments it was stepped through."""
        light = place and place.get("light")
        place = place and (tuple(place["at"]), tuple(place["turn"])) + ((tuple(sorted(light.items())),) if light else ())
        if place == self.place or not self.source:
            return
        here = self.source, self.each
        self.source.show(False)
        lit_apart(light)
        try:
            if place in self.spots:
                self.source, self.each = self.spots.pop(place)
                self.source.show(True)
            else:
                if light and place not in self.rooms:
                    self.rooms[place] = Room(list(place[0]), light)
                self.put_up(list(place[0]), list(place[1]))
        except Exception:
            self.source, self.each = here
            self.source.show(True)
            lit_apart(self.rooms.get(self.place))
            raise
        self.spots[self.place], self.place = here, place
        self.eye.room = self.lens.room = self.rooms.get(place)

    def even(self, view, was):
        """[{ id, name, view, stand }]: places with a light that is the same on every computer, from where a camera with this view would see it."""
        return places(view, was)

    def all_of_it(self, spots=False):
        """Every copy in this place, or in all of them."""
        return [x for source, each in [(self.source, self.each)] + (list(self.spots.values()) if spots else []) for x in (each.values() or [source])]

    def know(self, setup):
        self.setup = setup
        self.kinds = {v["name"]: v["kind"] for v in setup["values"]}
        for thing in self.all_of_it(True):
            if isinstance(thing, things.Thing):
                thing.more = setup
            if hasattr(thing, "applied"):
                thing.applied = None
        self.looking = None if self.looking is None else ""  # its place may be another now

    def settle(self, fresh):
        """An animation, model or material that came from the Content Browser finds its place, and says what it is."""
        s, thing = self.setup, self.source
        if s["source"] not in things.KINDS:
            out = dict(zip(("frames", "fps"), thing.length())) if fresh and s["source"] == "sequence" else {"frames": 1} if fresh and s["source"] in ("level", "data") else {}
            if s["source"] == "data":
                out["about"] = quiet(thing.about) or ""
            return dict(out, **({"frames": min(600, out["frames"])} if "frames" in out else {}))
        flat, out = s["source"] in S.FLAT, {}
        if s.get("new") and not flat:
            out["at"] = thing.stand_before(self.home or viewport_view())
        several = list(self.each.values()) or [thing]
        for other in several:
            if other is not thing and not flat:
                other.at = list(thing.at)
                other.spawn()
                other.show(False)
        thing.size = max(x.size for x in several)  # the cameras have to see the largest
        words, more = thing.about()
        out.update(more, about=words)
        for id_, x in self.each.items():
            words, more = x.about()
            out.setdefault("compare", {})[id_] = dict({"about": words}, **({"moments": more["moments"]} if "moments" in more else {}))
            out["lods"] = max(out.get("lods", s.get("lods", 1)), more.get("lods", 1))
        if fresh:
            frames, out["fps"] = max(x.length() for x in several)
            out["frames"] = min(600, frames)
        return out

    def usual(self):
        s = self.setup
        return self.source.cameras() if s["source"] in things.KINDS else usual_cameras(s["at"], s["turn"], (s.get("path") or {}).get("distance", 6.0))

    def cameras(self):
        source = self.setup["source"]
        if source == "screen":
            return self.usual()
        there = level_cameras()
        if source == "data":
            return self.source.cameras() + [dict(c, on=False) for c in there]
        if source in things.KINDS:  # the level's cameras look at the level: they wait under Set up
            return self.usual() + [dict(c, on=False) for c in there]
        return self.usual() if source == "effect" and not any(c["on"] for c in there) else there

    def size_words(self, wide, high):
        return screens.size_words(screens.project_rule(), wide, high)

    def values(self, version, folder):
        if version:
            self.turn_to(version)
        if self.setup["source"] == "data":
            return self.source.found(folder)
        out = []
        for name in self.source.names(folder):
            got = self.read(name)
            if got:
                out.append(dict(self.source.limits(name) if isinstance(self.source, things.Thing) else {}, **{"name": name, "kind": got[0], "value": got[1], "on": not isinstance(self.source, things.Thing) or self.source.ready(name, len(out))}))
        return out

    def turn_to(self, version):
        """The asset of this version in sight, and the others not."""
        if version in self.each and self.source is not self.each[version]:
            self.source.show(False)
            self.source = self.each[version]
        if self.each:
            self.source.show(True)

    # values that live in other assets: tried in memory only, and put back at the end
    def try_values(self, values):
        new = {n: self.property_text(n, v) for n, v in values.items() if not effect_name(n)}
        new = {n: v for n, v in new.items() if self.props.get(n, {}).get("now") != v}
        late = [n for n in new if data.is_table(n)] if playing() else []
        self.late = any(new[n] != as_text(*property_value(n)) for n in late)
        new = {n: v for n, v in new.items() if n not in late}
        for n, v in new.items():
            was = set_quietly(n, v)
            self.props.setdefault(n, {"was": was}).update({"now": v, "is": property_value(n)})
            self.files.setdefault(n.split(".")[0], (False, written(n.split(".")[0])))
        return bool(new)

    def guard(self, last=False):
        """Nothing in Unreal's Python can stop a save, so it is noticed: the file of an asset that is being tried was written, and
        what is in memory is still what is tried. A file that came from source control is loaded anew, and then it isn't."""
        out, dirty, tried = [], unsaved() if self.props else (), {}
        for n, p in self.props.items():
            tried.setdefault(n.split(".")[0], {})[n] = p
        self.files = {a: f for a, f in self.files.items() if a in tried}
        for asset, props in tried.items():
            now = (asset in dirty, written(asset))
            was = self.files.get(asset, (False, now[1]))
            if now[1] != was[1] and playing() and not last:
                self.files[asset] = was
                continue  # nothing can be saved while a game runs, so this waits for its end
            values = {n: (kind_of(p["was"])[1], p["is"][1]) for n, p in props.items() if p["is"] and kind_of(p["was"]) != p["is"] == property_value(n)}
            if values and now[1] != was[1]:
                out.append({"asset": asset, "is": "saved", "values": values})
            elif values and now[0] and not was[0]:
                out.append({"asset": asset, "is": "open", "values": values})
            self.files[asset] = now
        return out

    def take_out(self, asset):
        props = {n: p for n, p in self.props.items() if n.split(".")[0] == asset}
        for n, p in props.items():
            quiet(set_quietly, n, p["was"], True)
        thing = load(asset)
        quiet(thing.modify, True)  # Unreal saves what is marked as changed
        saved = quiet(unreal.EditorAssetLibrary.save_asset, asset, False)
        for n, p in props.items():
            quiet(set_quietly, n, p["now"])
        self.files[asset] = (not saved, written(asset))
        return bool(saved)

    def leave_in(self, asset):
        for n in [n for n in self.props if n.split(".")[0] == asset]:
            del self.props[n]
        self.files.pop(asset, None)

    def again(self):
        return self.soon or bool(getattr(self.source, "asleep", None))

    @property
    def soon(self):
        return bool(self.renew)

    def waits(self):
        if self.again() and not self.soon:
            return "Unreal is getting this effect ready. That can take a moment the first time"
        return "The game reads a data table when it starts: stop it and play again to feel these values" if self.late else ""

    def property_text(self, name, value):
        """How the bridge takes it. A color keeps how see-through it is, which the page has no word for."""
        text = as_text(self.kinds[name], value)
        if self.kinds[name] == "color":
            now = kind_of(self.props[name]["was"]) if name in self.props else property_value(name)
            text += now[1][7:] if now and now[0] == "color" else ""
        return text

    def restore(self):
        back, self.props = self.props, {}
        for n, p in back.items():
            quiet(data.give_back if data.is_table(n) else set_quietly, n, p["was"], *([] if data.is_table(n) else [True]))

    def read(self, name):
        """(kind, value) of a value as the project has it now, or None."""
        if not effect_name(name):
            return property_value(name)
        return self.source.read(name) if self.source else None

    def now(self, name, otherwise):
        """What a property holds in the project: not a value that this review is trying in it."""
        got = kind_of(self.props[name]["was"]) if name in self.props else property_value(name)
        return got[1] if got else otherwise

    def go(self, frame, values, flight, version=None):
        self.turn_to(version)
        if self.try_values(values) and not isinstance(self.source, (Sequence, Level, data.Data)):
            for other in self.all_of_it(True):
                other.remove()  # they are made again when it is their turn
            self.source.spawn()  # a Blueprint reads its assets when it is made
        turn = quiet(unreal.SystemLibrary.get_frame_count) or 0
        if self.renew:
            if turn - self.since < 2:
                return  # nothing of it may stand there until the editor has the new quality
            for other in self.all_of_it(True):
                other.remove()
            self.renew, self.since = self.renew - 1, turn
        self.source.go(frame, self.setup["fps"], values, self.kinds, flight)
        if self.setup["source"] == "data":
            return  # the game goes on by itself
        self.moved = Moved()
        quiet(subsystem("LevelEditorSubsystem").editor_invalidate_viewports)

    def ways(self):
        if self.setup["source"] in S.FLAT or self.setup["source"] in ("screen", "data"):  # not drawn by the viewport, or by the game
            return []
        now = self.quality() if self.level is None else self.level
        return [{"id": x[0], "name": x[1], "hint": x[2]} for x in WAYS if hasattr(unreal.ViewModeIndex, x[3]) and (len(x) < 6 or self.setup["source"] in x[5])] + \
            [{"id": id_, "name": "As on %s" % name, "hint": "What it is for players whose effects quality is %s" % name, "quality": True} for id_, name, level in LEVELS if self.setup["source"] == "effect" and now is not None and level != now]

    @staticmethod
    def quality():
        got = quiet(unreal.SystemLibrary.get_console_variable_int_value, QUALITY)
        return got if got in range(5) else None

    def set_quality(self, way):
        """Unreal has one setting for the whole editor. The first start of an effect after it changed, either way, falls
        short: too few particles for any quality. The second one in a later turn is right, as a real 5.8.4 showed."""
        level, now = next((x[2] for x in LEVELS if x[0] == way), None), self.quality()
        if level is None and self.level is None:
            return
        if self.level is None:
            self.level = now
        level, self.level = (self.level, None) if level is None else (level, self.level)
        for other in self.all_of_it(True):
            other.remove()  # one that stands there keeps the old one alive for the next
        unreal.SystemLibrary.execute_console_command(subsystem("UnrealEditorSubsystem").get_editor_world(), "%s %d" % (QUALITY, level))
        self.renew, self.since = 2, quiet(unreal.SystemLibrary.get_frame_count) or 0

    def see(self, way):
        self.set_quality(way)
        lib, mode = unreal.AutomationLibrary, next((getattr(unreal.ViewModeIndex, x[3]) for x in WAYS if x[0] == way), None)
        self.way = way
        pane, left = str(quiet(subsystem("LevelEditorSubsystem").get_active_viewport_config_key)), None
        if self.usually and self.usually[0] != pane:  # they work in another pane now, and Unreal changes only the one they are in
            left, self.usually = "Another of your viewports still shows it that way. Pick Lit in that one's own menu.", None
        if mode is not None and not self.usually:
            self.usually = (pane, quiet(lib.get_editor_active_viewport_view_mode) or unreal.ViewModeIndex.VMI_LIT)
        if self.usually:
            quiet(lib.set_editor_active_viewport_view_mode, self.usually[1] if mode is None else mode)
        if mode is None:
            self.usually = None
        self.moved = Moved()
        return left

    def passes(self, before, frame, values):
        if not hasattr(self.source, "passes"):
            return
        if self.silent is None:  # the editor is silent outside Play unless this is on
            self.silent, settings = [], flats.settings_of("LevelEditorMiscSettings")
            if settings and quiet(settings.get_editor_property, "bEnableRealTimeAudio") is False:
                quiet(settings.set_editor_property, "bEnableRealTimeAudio", True)
                self.silent = [settings]
        self.source.passes(before, frame, values)

    def counts(self):
        return getattr(self.source, "counted", None) or None

    def view_of(self, camera_id):
        c = next((c for c in self.setup["cameras"] if c["id"] == camera_id), None)
        if not c:
            return None
        if c.get("actor"):
            a = quiet(unreal.find_object, None, c["actor"])
            if a:
                return actor_view(a)  # where it is now: a camera in a sequence moves
        elif c.get("from") in data.SEEN:
            return data.view_from(c["name"])
        return c.get("view")

    def look(self, camera_id, again=False):
        """The viewport through one of the cameras; None gives it back to the person."""
        if self.setup["source"] == "data":
            return  # somebody plays, or is about to
        level = subsystem("LevelEditorSubsystem")
        view = self.view_of(camera_id) if camera_id else None
        if not view:
            if self.looking:
                quiet(level.eject_pilot_level_actor)
            self.looking = None
            return
        moves = self.setup["source"] == "sequence"
        if camera_id == self.looking and not again and not moves:
            return
        flown = camera_id == self.looking and not moves and self.eye.flown()  # they look at it from somewhere else meanwhile, and stay there
        actor = self.eye.actor if flown else self.eye.at(view)
        if camera_id != self.looking or again:
            level.pilot_level_actor(actor)
            self.exact(True)
        self.looking = camera_id

    def exact(self, on):
        """Whether the viewport takes a camera's own settings along, for its pictures too: without them there is no even light, and a room
        under the overcast sky is black. It stays on for a review, and then it is as the person had it."""
        level = subsystem("LevelEditorSubsystem")
        if on:
            if self.was_exact is None:
                self.was_exact = quiet(level.get_exact_camera_view) is not False
            quiet(level.set_exact_camera_view, True)
        elif self.was_exact is not None:
            quiet(level.set_exact_camera_view, self.was_exact)
            self.was_exact = None

    def picture(self, camera_id, file, size):
        if self.setup["source"] == "screen":
            self.clear(file)
            self.task = self.source.draw(self.size_of(camera_id), file)
            return
        view = self.view_of(camera_id)
        if not view:
            raise Problem("That camera is not in the level any more")
        self.clear(file)
        if next(c for c in self.setup["cameras"] if c["id"] == camera_id).get("from") == data.ITSELF:
            raw, self.task = data.small_picture(self.setup["asset"]), None
            for name in [file] + [file[:-4] + ".jpg"] * raw.startswith(b"\xff"):
                with open(name, "wb") as f:
                    f.write(raw)
            return
        world = data.player(camera_id) if self.setup["source"] == "data" else None
        if world:  # a game runs, and this is a picture of it
            self.task = None
            mine = next(c for c in self.setup["cameras"] if c["id"] == camera_id).get("from") in data.SEEN
            return self.lens_picture(world, view, file, size, OwnEyes(world) if mine else None)
        self.exact(True)
        self.task = After(self.moved or Moved(), lambda: unreal.AutomationLibrary.take_high_res_screenshot(size[0], size[1], file, self.lens.at(view), force_game_view=True))

    def drawn(self):
        return not self.task or self.task.is_task_done()

    @staticmethod
    def clear(file):
        os.makedirs(os.path.dirname(file), exist_ok=True)
        if os.path.exists(file):
            os.remove(file)

    def size_of(self, camera_id):
        c = next((c for c in self.setup["cameras"] if c["id"] == camera_id), None)
        if not c:
            raise Problem("That size of screen is not in this review any more")
        return c["screen"]

    def plain_picture(self, camera_id, file, size):
        """The same picture without the viewport, for when that gives none: a camera of its own draws it, at once."""
        if self.setup["source"] == "screen":
            raise Problem("Unreal draws nothing right now. Is a level viewport open, and is the editor not minimized?")
        view = self.view_of(camera_id)
        if not view:
            raise Problem("That camera is not in the level any more")
        self.lens_picture(subsystem("UnrealEditorSubsystem").get_editor_world(), view, file, size, flags=next((x[4] for x in WAYS if x[0] == self.way), ()), room=self.rooms.get(self.place))

    @staticmethod
    def lens_picture(world, view, file, size, eyes=None, flags=(), room=None):
        lens = Lens(world, size, flags)
        try:
            if room:
                lens.within(room)
            lens.picture(view, file, eyes)
        finally:
            lens.remove()

    def close(self):
        if not self.source or self.setup["source"] in S.FLAT:  # nothing was put in the level
            quiet(self.restore)
            return
        left = quiet(self.see, None)
        if left:
            unreal.log_warning("Review: " + left)
        self.look(None)
        self.exact(False)
        for source in self.all_of_it(True):
            quiet(source.remove)
        one_after_another(False)
        for settings in self.silent or []:
            quiet(settings.set_editor_property, "bEnableRealTimeAudio", False)
        self.silent = None
        self.eye.remove()
        self.lens.remove()
        for room in self.rooms.values():
            room.remove()
        self.rooms = {}
        lit_apart(False)
        quiet(self.restore)
        if self.home:
            quiet(subsystem("UnrealEditorSubsystem").set_level_viewport_camera_info, vector(self.home["at"]), rotator(*self.home["turn"]))
        self.source, self.each, self.place, self.spots = None, {}, None, {}

    # ---------- a sound or textures ----------
    def pieces(self):
        if self.setup.get("sheet"):
            self.sheet = {}
            for path in self.setup["sheet"]:
                id_ = S.slug(path.rsplit("/", 1)[-1], 40)
                while id_ in self.sheet:
                    id_ += "-2"
                self.sheet[id_] = flats.Picture(path, [0, 0, 0], [0, 0, 0], self.setup)
                self.sheet[id_].spawn()
        return [{"id": id_, "asset": x.path, "label": x.asset.get_name()} for id_, x in self.flat().items()]

    def flat(self):
        """{ version: the sound or texture it shows }"""
        return self.sheet or self.each or {"today": self.source}

    def media(self, piece, base):
        thing = self.flat()[piece]
        raw = thing.media(base + thing.ending)
        return {"raw": raw, "ending": thing.ending, "about": thing.about()[0]} if raw is not None else None

    def record(self, piece, values, folder, longest):
        return flats.Recorder(self.flat()[piece], values, self.kinds, folder, longest)

    # ---------- the pick, into the project ----------
    def write(self, version, values, title):
        self.turn_to(version)
        if playing() and any(data.is_table(n) for n in values if not effect_name(n)):
            raise Problem("Stop the game first: it may hold on to a row of this table. Nothing was changed.")
        self.restore()
        s, asset = self.setup, S.asset_of(self.setup, version)["asset"]
        props = {n: self.property_text(n, v) for n, v in values.items() if not effect_name(n)}
        own = {n: v for n, v in values.items() if effect_name(n)}
        thing = self.source if s["source"] in things.KINDS else None
        helper = None if thing else getattr(unreal, "ReviewKitLibrary", None)
        able = bool(own) and (thing.can_write() if thing else not helper and quiet(toolset.variables, asset) is not None)
        files = {file_of(n) for n in props} | ({asset} if own and (helper or able) else set())
        check_out(sorted(files))
        left = []
        with step(title):
            if props:
                old = rk.apply_values(props, save=False, transaction=title)
                left += [n for n in props if n not in old]
                data.reach_all(old)
            if able:
                left += thing.write(own, self.kinds) if thing else self.set_with_toolset(asset, own)
            else:
                left += [n for n, v in own.items() if not (helper and self.set_default(helper, asset, n, v))]
        flat = s["source"] in S.FLAT
        how = " A text that is there to be translated is only changed in Unreal, or it would lose its translations." if s["source"] == "screen" and any(self.kinds[n] == "text" for n in left) else "" if helper or able else " Is it open in another window of Unreal?" if flat else " Apply can write into a material instance, not into the material itself." if thing else " Turn on Niagara Toolsets under Edit > Plugins, and Apply does it for you next time."
        return {"left": left, "where": "in" if flat or s["source"] == "screen" else "in the parameters of" if thing else "under User Parameters in", "how": how}

    def set_with_toolset(self, path, own):
        """The effect's own values, through Epic's plugin. Returns the ones that did not get in."""
        asset = load(path)
        quiet(asset.modify, True)  # so that undo takes them back
        try:
            return toolset.write(path, own)
        except Exception as error:
            unreal.log_error(f"Review: {error}")
            return list(own)

    def set_default(self, helper, path, name, value):
        kind = self.kinds[name]
        text = ",".join(S.plain(x) for x in value) if kind == "vec3" else as_text(kind, value)
        asset = load(path)
        return bool(quiet(helper.set_effect_value, asset, name, kind, text))


def written(asset):
    """When the file of an asset was last written. 0 when there is none yet."""
    file = quiet(file_of_package, asset)
    try:
        return os.stat(file).st_mtime_ns if file else 0
    except OSError:
        return 0


def check_out(files):
    """Source control first: stops, and says who, before anything is changed."""
    control = getattr(unreal, "SourceControl", None)
    if not files or not control or not quiet(control.is_enabled):
        return
    for f in files:
        state = quiet(control.query_file_state, f, True)
        if state and state.is_valid and state.is_checked_out_other:
            raise Problem("%s is checked out by %s, so nothing was changed." % (f.rsplit("/", 1)[-1], state.checked_out_other or "someone else"))
        if state and state.is_valid and state.is_source_controlled and not state.is_current:
            raise Problem("There is a newer %s in source control. Get the latest first; nothing was changed." % f.rsplit("/", 1)[-1])
    for f in files:
        if not control.check_out_or_add_file(f, True):
            raise Problem("Could not check out %s: %s. Nothing was changed." % (f.rsplit("/", 1)[-1], control.last_error_msg()))
