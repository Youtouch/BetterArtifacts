# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What is under review in Unreal: stepping it, looking at it from the cameras, trying values and taking pictures.

Nothing in the project changes here. The effect is a copy that is never saved with the level, and so are the cameras;
values of other assets that a review tries are set without marking them changed, and put back when it closes (Stage.close).
Written from Epic's Python API reference and tested against a stand-in for the unreal module, not inside Unreal.
"""
import math
import os

import unreal

import review_kit_bridge as rk

from . import toolset
from review_kit_core import setup as S
from review_kit_core.setup import Problem, effect_name, names_in_text

M = 100.0  # Unreal's units are centimetres


def settings_of(name):
    """One page of the editor's own settings. Unreal's Python has no name for these classes: they are found by their path, and their properties by the name they have in C++."""
    kind = quiet(unreal.load_class, None, "/Script/UnrealEd." + name)
    return kind and quiet(unreal.get_default_object, kind)


def subsystem(name):
    return unreal.get_editor_subsystem(getattr(unreal, name))


def quiet(f, *args, **kw):
    """f(...), or None where this Unreal can't: for what is nice to have."""
    try:
        return f(*args, **kw)
    except Exception as error:  # Unreal's Python raises plain exceptions for anything
        unreal.log(f"Review: {getattr(f, '__name__', f)}: {error}")
        return None


def forward(rot):
    p, y = math.radians(rot.pitch), math.radians(rot.yaw)
    return (math.cos(p) * math.cos(y), math.cos(p) * math.sin(y), math.sin(p))


def look_at(a, b):
    """The rotation (pitch, yaw) that looks from a to b."""
    d = [b[i] - a[i] for i in range(3)]
    return (math.degrees(math.atan2(d[2], math.hypot(d[0], d[1]))), math.degrees(math.atan2(d[1], d[0])))


def vector(v):
    return unreal.Vector(float(v[0]), float(v[1]), float(v[2]))


def rotator(pitch, yaw, roll=0.0):
    return unreal.Rotator(roll=float(roll), pitch=float(pitch), yaw=float(yaw))


# ---------- values of an effect ----------

_SET = {  # the names since 5.3, and the ones before
    "float": ("set_variable_float", "set_niagara_variable_float"), "int": ("set_variable_int", "set_niagara_variable_int"),
    "bool": ("set_variable_bool", "set_niagara_variable_bool"), "color": ("set_variable_linear_color", "set_niagara_variable_linear_color"),
    "vec3": ("set_variable_vec3", "set_niagara_variable_vec3"),
}


def native(kind, value, alpha=1.0):
    if kind == "color":
        r, g, b = (int(value[i:i + 2], 16) / 255.0 for i in (1, 3, 5))
        return unreal.LinearColor(rk._to_linear(r), rk._to_linear(g), rk._to_linear(b), alpha)
    if kind == "vec3":
        return vector(value)
    return {"int": int, "bool": bool}.get(kind, float)(value)


def set_effect_value(component, name, kind, value):
    new, old = _SET[kind]
    f = getattr(component, new, None) or getattr(component, old)
    alpha = 1.0
    if kind == "color" and hasattr(component, "get_variable_color"):  # the page has no word for it: it stays what it is
        now = quiet(component.get_variable_color, name)
        now = (now[0] if now[-1] else None) if isinstance(now, tuple) else now
        alpha = now.a if now else 1.0
    f(name, native(kind, value, alpha))
    if kind == "vec3" and hasattr(component, "set_variable_position"):  # a position is another type with the same three numbers
        quiet(component.set_variable_position, name, native(kind, value))


_GET = (("float", "get_variable_float"), ("int", "get_variable_int"), ("bool", "get_variable_bool"), ("color", "get_variable_color"),
        ("vec3", "get_variable_vec3"), ("vec3", "get_variable_position"))


def effect_value(component, name):
    """(kind, value) of one of the effect's own values as it is now, or None. Unreal 5.8 answers for the right kind only."""
    for kind, method in _GET:
        ask = getattr(component, method, None)
        got = quiet(ask, name) if ask else None
        if isinstance(got, tuple):  # (value, whether there is one of this kind)
            got = got[0] if got[-1] else None
        if got is None:
            continue
        if kind == "color":
            return kind, rk._hex(got)
        if kind == "vec3":
            return kind, [got.x, got.y, got.z]
        return kind, got
    return None


def property_value(src):
    """(kind, value) of a property of another asset (/Game/FX/DA_Trail.Width), or None."""
    asset_path, path = rk._split_src(src)
    value = unreal.EditorAssetLibrary.load_asset(asset_path)
    if not value or not path:
        return None
    for p in path:
        value = quiet(value.get_editor_property, p)
        if value is None:
            return None
    return kind_of(value)


def kind_of(value):
    if isinstance(value, bool):
        return "bool", value
    if isinstance(value, int):
        return "int", value
    if isinstance(value, float):
        return "float", value
    if isinstance(value, (unreal.LinearColor, unreal.Color)):
        return "color", rk._hex(value)
    return None


def as_text(kind, value):
    """How the bridge takes a value for a property."""
    if kind == "bool":
        return "true" if value else "false"
    return str(value)


def set_quietly(src, value, ready=False):
    """Sets one property of an asset without marking it changed, so nobody is asked to save or check it out. Returns the old value."""
    asset_path, path = rk._split_src(src)
    asset = unreal.EditorAssetLibrary.load_asset(asset_path)
    if not asset or not path:
        raise Problem(f"There is nothing at {src}")
    never = unreal.PropertyAccessChangeNotifyMode.NEVER

    def put(obj, names):
        now = obj.get_editor_property(names[0])
        if len(names) == 1:
            obj.set_editor_property(names[0], value if ready else rk._convert(value, now), never)
            return now
        old = put(now, names[1:])  # a struct comes back as a copy: written back on the way out
        obj.set_editor_property(names[0], now, never)
        return old
    try:
        return put(asset, path)
    except Exception as error:
        raise Problem(f"{src} can't be set to {value}: {error}")


# ---------- the effect ----------

class Effect:
    """One Niagara effect, by itself in the level: a Niagara system, or a Blueprint that has some."""

    def __init__(self, asset_path, at, turn, seed=1):
        self.path, self.at, self.turn, self.seed = asset_path, at, turn, seed
        self.actor, self.parts, self.frame, self.applied, self.flight = None, [], None, None, None

    def spawn(self):
        self.remove()
        asset = unreal.EditorAssetLibrary.load_asset(self.path)
        if not asset:
            raise Problem(f"{self.path} is not in this project any more")
        actors = subsystem("EditorActorSubsystem")
        self.actor = actors.spawn_actor_from_object(asset, vector(self.at), rotator(*self.turn), transient=True)
        if not self.actor:
            raise Problem(f"Unreal could not put {asset.get_name()} in the level")
        quiet(self.actor.set_actor_label, "Review: %s" % asset.get_name(), False)
        self.parts = list(self.actor.get_components_by_class(unreal.NiagaraComponent))
        if not self.parts:
            self.remove()
            raise Problem(f"{asset.get_name()} has no Niagara effect to step through")
        for c in self.parts:
            quiet(c.set_auto_destroy, False) if hasattr(c, "set_auto_destroy") else None
            quiet(c.set_force_solo, True)
            quiet(c.set_random_seed_offset, self.seed)
        self.frame = None

    def names(self, folder):
        return effect_names(self.path, folder)

    def read(self, name):
        return next((got for got in (effect_value(c, name) for c in self.parts) if got), None)

    def remove(self):
        if self.actor:
            quiet(subsystem("EditorActorSubsystem").destroy_actor, self.actor)
        self.actor, self.parts, self.frame = None, [], None

    def show(self, on):
        if self.actor:
            quiet(self.actor.set_is_temporarily_hidden_in_editor, not on)

    def place(self, frame, fps):
        """Along the line at this frame, the way a bullet flies."""
        far = 0.0
        if self.flight:
            far = min(self.flight["distance"], self.flight["speed"] * frame / float(fps)) * M
        d = forward(rotator(*self.turn))
        self.actor.set_actor_location(vector([self.at[i] + d[i] * far for i in range(3)]), False, True)

    def restart(self, values, kinds, fps):
        self.place(0, fps)
        for c in self.parts:
            c.set_paused(False)
            for name, value in values.items():
                if effect_name(name):
                    set_effect_value(c, name, kinds[name], value)
            c.reinitialize_system()
            c.set_paused(True)
        self.frame = 0

    def go(self, frame, fps, values, kinds, flight=None):
        """The effect exactly `frame` frames after it starts. Going back starts it again and steps up to there."""
        if not self.actor or not quiet(unreal.SystemLibrary.is_valid, self.actor):
            self.spawn()
        same = (values, flight, fps)
        if self.frame is None or frame < self.frame or same != self.applied:
            self.flight = flight
            self.restart(values, kinds, fps)
            self.applied = (dict(values), dict(flight) if flight else None, fps)
        while self.frame < frame:
            steps = 1 if self.flight else frame - self.frame
            self.frame += steps
            if self.flight:
                self.place(self.frame, fps)
            for c in self.parts:
                c.set_paused(False)  # a paused effect ignores the step
                c.advance_simulation(steps, 1.0 / fps)
                c.set_paused(True)


class Sequence:
    """A level sequence: its own frames, cameras and effects."""

    def __init__(self, asset_path):
        self.path, self.asset, self.frame, self.first = asset_path, None, None, 0

    def spawn(self):
        self.asset = unreal.EditorAssetLibrary.load_asset(self.path)
        if not self.asset:
            raise Problem(f"{self.path} is not in this project any more")
        lib = unreal.LevelSequenceEditorBlueprintLibrary
        if lib.get_current_level_sequence() != self.asset:
            lib.open_level_sequence(self.asset)
        quiet(lib.pause)
        self.first = unreal.MovieSceneSequenceExtensions.get_playback_start(self.asset)

    def length(self):
        ext = unreal.MovieSceneSequenceExtensions
        rate = ext.get_display_rate(self.asset)
        fps = max(1, int(round(rate.numerator / float(rate.denominator or 1))))
        return max(1, ext.get_playback_end(self.asset) - self.first), fps

    def remove(self):
        self.frame = None

    def names(self, folder):
        return []

    def read(self, name):
        return None

    def go(self, frame, fps, values, kinds, flight=None):
        if not self.asset:
            self.spawn()
        lib = unreal.LevelSequenceEditorBlueprintLibrary
        at = self.first + frame
        if hasattr(lib, "set_global_position"):
            p = unreal.MovieSceneSequencePlaybackParams()
            p.frame = unreal.FrameTime(unreal.FrameNumber(at))
            p.position_type = unreal.MovieScenePositionType.FRAME
            p.update_method = unreal.UpdatePositionMethod.SCRUB
            lib.set_global_position(p)
        else:
            lib.set_current_time(at)
        self.frame = frame


class Level:
    """The level that is open, as it is: nothing is put in it, and only the cameras change."""

    def __init__(self, path):
        self.path, self.frame = path, None

    def spawn(self):
        if open_level()[0] != self.path:
            raise Problem("Open %s first, then review it" % self.path.rsplit("/", 1)[-1])

    def names(self, folder):
        return []

    def read(self, name):
        return None

    def show(self, on):
        pass

    def remove(self):
        pass

    def go(self, frame, fps, values, kinds, flight=None):
        self.frame = frame


def open_level():
    """(path, name) of the level in the editor."""
    path = subsystem("UnrealEditorSubsystem").get_editor_world().get_path_name().split(".")[0]
    return path, path.rsplit("/", 1)[-1]


# ---------- cameras and pictures ----------

class Eye:
    """A camera of the review's own. It takes the place and lens of a camera in the level, so that one is never touched."""

    def __init__(self, label):
        self.label, self.actor = label, None

    def at(self, view):
        if not self.actor or not quiet(unreal.SystemLibrary.is_valid, self.actor):
            self.actor = subsystem("EditorActorSubsystem").spawn_actor_from_class(unreal.CameraActor, vector(view["at"]), rotator(*view["turn"]), transient=True)
            quiet(self.actor.set_actor_label, self.label, False)
        self.actor.set_actor_location_and_rotation(vector(view["at"]), rotator(*view["turn"]), False, True)
        lens = self.actor.camera_component
        quiet(lens.set_constraint_aspect_ratio, False)
        lens.set_field_of_view(float(view.get("fov") or 90.0))
        return self.actor

    def remove(self):
        if self.actor:
            quiet(subsystem("EditorActorSubsystem").destroy_actor, self.actor)
            self.actor = None


def viewport_view():
    got = subsystem("UnrealEditorSubsystem").get_level_viewport_camera_info()
    if not got:
        raise Problem("Click in the level viewport first, so Unreal knows which one to use")
    p, r = got
    return {"at": [p.x, p.y, p.z], "turn": [r.pitch, r.yaw, r.roll], "fov": 90.0}


def actor_view(actor):
    p, r = actor.get_actor_location(), actor.get_actor_rotation()
    lens = actor.get_component_by_class(unreal.CameraComponent)
    return {"at": [p.x, p.y, p.z], "turn": [r.pitch, r.yaw, r.roll], "fov": float(lens.field_of_view) if lens else 90.0}


def level_cameras(most=8):
    """The cameras in the open level, as the setup keeps them."""
    out = []
    for a in subsystem("EditorActorSubsystem").get_all_level_actors():
        if isinstance(a, unreal.CameraActor) and not str(a.get_actor_label()).startswith("Review: "):
            out.append({"id": S.slug(a.get_actor_label(), 24), "name": str(a.get_actor_label())[:24], "actor": a.get_path_name(), "from": "camera in the level"})
    out.sort(key=lambda c: (c["name"].lower(), c["actor"]))
    used = set()
    for i, c in enumerate(out):
        base, n, c["on"] = c["id"], 2, i < most
        while c["id"] in used or c["id"] == "all":
            c["id"], n = "%s-%d" % (base, n), n + 1
        used.add(c["id"])
    return out


def usual_cameras(at, turn, distance_m):
    """Four views of something that flies from `at`: the shooter's, from the side, where it lands, and close to the muzzle."""
    d = forward(rotator(*turn))
    side = (-d[1], d[0], 0.0)
    norm = math.hypot(side[0], side[1])
    side = (side[0] / norm, side[1] / norm, 0.0) if norm > 1e-6 else (0.0, 1.0, 0.0)
    far = max(1.0, distance_m) * M
    spot = lambda along, right, up: [at[i] + d[i] * along + side[i] * right + (up if i == 2 else 0.0) for i in range(3)]

    def view(id_, name, eye, target, fov):
        pitch, yaw = look_at(eye, target)
        return {"id": id_, "name": name, "from": "placed for you", "on": True, "view": {"at": eye, "turn": [pitch, yaw, 0.0], "fov": fov}}
    middle = spot(far / 2, 0, 0)
    return [
        view("shooter", "Shooter", spot(-80, 12, 12), spot(far, 0, 0), 80.0),
        view("side", "Side", spot(far / 2, far * 0.55 + 100, 80), middle, 90.0),
        view("target", "Target", spot(far + 60, 90, 25), spot(0, 0, 0), 80.0),
        view("muzzle", "Muzzle", spot(60, 180, 15), spot(60, 0, 0), 60.0),
    ]


class Stage:
    """Everything the review has in the level. go() for a moment, look() for a camera, picture() for a file, close() to leave no trace."""

    def __init__(self, setup):
        self.setup = setup
        self.source, self.each = None, {}  # each: more than one asset, by the version that shows it
        self.eye, self.lens = Eye("Review: eye"), Eye("Review: lens")
        self.looking, self.home, self.props = None, None, {}
        self.kinds = {v["name"]: v["kind"] for v in setup["values"]}

    def open(self):
        from . import things
        self.home = quiet(viewport_view) if self.setup["source"] != "screen" else None  # a screen is drawn elsewhere
        s = self.setup

        def make(asset):
            if s["source"] == "sequence":
                return Sequence(asset)
            if s["source"] == "level":
                return Level(asset)
            return things.KINDS[s["source"]](asset, s["at"], s["turn"], s) if s["source"] in things.KINDS else Effect(asset, s["at"], s["turn"], s.get("seed", 1))
        for x in S.compared(s):  # all of them in one place, and all but one out of sight
            self.each[x["id"]] = self.source = make(x["asset"])
            self.source.spawn()
            self.source.show(False)
        if not self.each:
            self.source = make(s["asset"])
            self.source.spawn()
        self.turn_to(next(iter(self.each), None))
        if s["source"] not in S.FLAT:
            quiet(subsystem("LevelEditorSubsystem").editor_set_viewport_realtime, True)

    def turn_to(self, version):
        """The asset of this version in sight, and the others not."""
        if version in self.each and self.source is not self.each[version]:
            self.source.show(False)
            self.source = self.each[version]
        if self.each:
            self.source.show(True)

    # values that live in other assets: tried in memory only, and put back at the end
    def try_properties(self, values):
        new = {n: self.property_text(n, v) for n, v in values.items() if not effect_name(n)}
        new = {n: v for n, v in new.items() if self.props.get(n, {}).get("now") != v}
        for n, v in new.items():
            was = set_quietly(n, v)
            self.props.setdefault(n, {"was": was})["now"] = v
        return bool(new)

    def property_text(self, name, value):
        """How the bridge takes it. A color keeps how see-through it is, which the page has no word for."""
        text = as_text(self.kinds[name], value)
        if self.kinds[name] == "color":
            now = kind_of(self.props[name]["was"]) if name in self.props else property_value(name)
            text += now[1][7:] if now and now[0] == "color" else ""
        return text

    def restore_properties(self):
        back, self.props = self.props, {}
        for n, p in back.items():
            quiet(set_quietly, n, p["was"], True)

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
        if self.try_properties(values) and not isinstance(self.source, (Sequence, Level)):
            for other in self.each.values():
                other.remove()  # they are made again when it is their turn
            self.source.spawn()  # a Blueprint reads its assets when it is made
        self.source.go(frame, self.setup["fps"], values, self.kinds, flight)
        quiet(subsystem("LevelEditorSubsystem").editor_invalidate_viewports)

    def view_of(self, camera_id):
        c = next((c for c in self.setup["cameras"] if c["id"] == camera_id), None)
        if not c:
            return None
        if c.get("actor"):
            a = quiet(unreal.find_object, None, c["actor"])
            if a:
                return actor_view(a)  # where it is now: a camera in a sequence moves
        return c.get("view")

    def look(self, camera_id, again=False):
        """The viewport through one of the cameras; None gives it back to the person."""
        level = subsystem("LevelEditorSubsystem")
        view = self.view_of(camera_id) if camera_id else None
        if not view:
            if self.looking:
                quiet(level.eject_pilot_level_actor)
                quiet(level.set_exact_camera_view, False)
            self.looking = None
            return
        moves = self.setup["source"] == "sequence"
        if camera_id == self.looking and not again and not moves:
            return
        actor = self.eye.at(view)
        if camera_id != self.looking or again:
            level.pilot_level_actor(actor)
            quiet(level.set_exact_camera_view, True)
        self.looking = camera_id

    def picture(self, camera_id, file, size):
        """Starts a picture through a camera. Returns Unreal's task, to ask when it is done."""
        if self.setup["source"] == "screen":
            self.clear(file)
            return self.source.draw(self.size_of(camera_id), file)
        view = self.view_of(camera_id)
        if not view:
            raise Problem("That camera is not in the level any more")
        self.clear(file)
        return unreal.AutomationLibrary.take_high_res_screenshot(size[0], size[1], file, self.lens.at(view), force_game_view=True)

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
        from .game import Lens
        view = self.view_of(camera_id)
        if not view:
            raise Problem("That camera is not in the level any more")
        lens = Lens(subsystem("UnrealEditorSubsystem").get_editor_world(), size)
        try:
            lens.picture(view, file)
        finally:
            lens.remove()

    def close(self):
        if not self.source or self.setup["source"] in S.FLAT:  # nothing was put in the level
            quiet(self.restore_properties)
            return
        self.look(None)
        for source in list(self.each.values()) or [self.source]:
            quiet(source.remove)
        self.eye.remove()
        self.lens.remove()
        quiet(self.restore_properties)
        if self.home:
            quiet(subsystem("UnrealEditorSubsystem").set_level_viewport_camera_info, vector(self.home["at"]), rotator(*self.home["turn"]))
        self.source, self.each = None, {}


# ---------- is it the same effect on two computers? ----------

_seen = {}  # file -> (its time and size, its letters)


def fingerprint_of(setup):
    """The same for all a review shows. None when one of them has none."""
    if setup["source"] == "level":
        return None  # it uses too much to tell whether two are the same: a colleague gets pictures of this one
    marks = [fingerprint(x["asset"]) for x in S.compared(setup) or [setup]]
    return "+".join(marks) if all(marks) else None


def uses(asset_path):
    """The asset and all of the project's that it uses, as packages. Not the level, and nothing of the engine's own."""
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    level, first = open_level()[0], asset_path.split(".")[0]
    options, todo, all_ = unreal.AssetRegistryDependencyOptions(include_hard_package_references=True), [first], [first]
    while todo and len(all_) < 1500:
        for name in registry.get_dependencies(todo.pop(), options) or []:
            name = str(name)
            if not name.startswith(("/Engine/", "/Script/", "/Niagara/", "/Temp/")) and name != level and name not in all_:
                all_.append(name)
                todo.append(name)
    return all_


def file_of_package(name):
    """Where an asset is on the disk. The ones in Content are found without loading them."""
    if name.startswith("/Game/"):
        base = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_content_dir()), *name.split("/")[2:])
        for end in (".uasset", ".umap"):
            if os.path.exists(base + end):
                return base + end
    return unreal.SystemLibrary.get_system_path(unreal.EditorAssetLibrary.load_asset(name))


def unsaved():
    return {str(p.get_path_name()) for p in unreal.EditorLoadingAndSavingUtils.get_dirty_content_packages()}


def fingerprint(asset_path, level=None):
    """A few letters that are the same on two computers when the effect and all it uses are the same files, in the same level.
    None when something of it is not saved yet or can't be read. level: "" where it doesn't matter."""
    import hashlib
    level, dirty = open_level()[0] if level is None else level, unsaved()
    out = hashlib.blake2b(level.encode("utf-8"), digest_size=12)  # its name has to do: a level is open and changes all the time
    for name in sorted(uses(asset_path)):
        if name in dirty:
            return None
        file = file_of_package(name)
        about = os.stat(file)
        mark = (about.st_mtime_ns, about.st_size)
        if _seen.get(file, (None,))[0] != mark:
            with open(file, "rb") as f:
                _seen[file] = (mark, hashlib.blake2b(f.read(65536) + b"%d" % about.st_size, digest_size=12).digest())  # Unreal writes a new mark near the start with every save
        out.update(name.encode("utf-8") + _seen[file][1])
    return out.hexdigest()


# ---------- what is selected ----------

def _asset_path(obj):
    return obj.get_path_name().split(".")[0].split(":")[0]


def selection():
    """(source, asset path, name, place, turn, more) of what the person has selected, or else of the level that is open.
    more goes into the setup as it is."""
    from . import things
    picked = subsystem("EditorActorSubsystem").get_selected_level_actors()
    for a in picked:
        parts = list(a.get_components_by_class(unreal.NiagaraComponent))
        if not parts:
            continue
        p, r = a.get_actor_location(), a.get_actor_rotation()
        asset = parts[0].get_asset() if isinstance(a, unreal.NiagaraActor) else None
        if not asset:
            made_by = a.get_class().get_path_name()  # /Game/BP/BP_Bullet.BP_Bullet_C
            asset = unreal.EditorAssetLibrary.load_asset(made_by.split(".")[0]) if made_by.startswith("/Game") or made_by.endswith("_C") else None
        if asset:
            return "effect", _asset_path(asset), asset.get_name(), [p.x, p.y, p.z], [r.pitch, r.yaw, r.roll], {}
    for a in picked:
        found = things.of_actor(a)
        if found:
            source, asset, more = found
            p, r = a.get_actor_location(), a.get_actor_rotation()
            return source, _asset_path(asset), asset.get_name(), [p.x, p.y, p.z], [r.pitch, r.yaw, r.roll], more
    assets = list(unreal.EditorUtilityLibrary.get_selected_assets())
    for asset in assets:
        if isinstance(asset, unreal.LevelSequence):
            return "sequence", _asset_path(asset), asset.get_name(), [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], {}
        if isinstance(asset, (unreal.NiagaraSystem, unreal.Blueprint)) and not isinstance(asset, unreal.WidgetBlueprint):
            v = viewport_view()  # in front of the person, level with the ground, flying across what they see
            d = forward(rotator(v["turn"][0], v["turn"][1]))
            return "effect", _asset_path(asset), asset.get_name(), [v["at"][i] + d[i] * 3 * M for i in range(3)], [0.0, v["turn"][1], 0.0], beside(assets, asset, "effect")
        source = things.of_asset(asset)
        if source in S.FLAT:  # not in the level: a sound, or textures. More of them than fit side by side go on one sheet
            many = [a for a in assets if things.of_asset(a) == source]
            more = {"sheet": [_asset_path(a) for a in many[:S.MOST_ON_SHEET]]} if source == "picture" and len(many) > S.MOST_COMPARED else beside(assets, asset, source)
            return source, _asset_path(asset), asset.get_name(), [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], more
        if source == "screen":
            return source, _asset_path(asset), asset.get_name(), [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], beside(assets, asset, source)
        if source:  # its place in front of the person comes once its size is known
            return source, _asset_path(asset), asset.get_name(), [0.0, 0.0, 0.0], [0.0, things.facing(source, asset, viewport_view()["turn"][1]), 0.0], dict(beside(assets, asset, source), new=True)
    path, name = open_level()  # nothing that can be reviewed by itself: then it is the level
    return "level", path, name, [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], {}


def beside(assets, first, source):
    """What else of its kind is selected, to compare them as versions of one review: { compare: [...] }, or nothing."""
    from . import things
    kind = lambda a: things.of_asset(a) or ("effect" if isinstance(a, (unreal.NiagaraSystem, unreal.Blueprint)) else None)
    same = [first] + [a for a in assets if a != first and kind(a) == source]
    if len(same) < 2:
        return {}
    out, used = [], set()
    for a in same[:S.MOST_COMPARED]:
        id_, n = S.slug(a.get_name(), 32), 2
        while id_ in used:
            id_, n = "%s-%d" % (S.slug(a.get_name(), 32), n), n + 1
        used.add(id_)
        out.append({"id": id_, "label": a.get_name()[:40], "asset": _asset_path(a), "about": "", "values": {}})
    return {"compare": out}


def name_of(got):
    """What to call a selection: "A", "A and B", "A and 2 more"."""
    if got[5].get("sheet"):
        return "%d textures" % len(got[5]["sheet"])
    both = got[5].get("compare") or []
    return got[2] if not both else "%s and %s" % (got[2], both[1]["label"] if len(both) == 2 else "%d more" % (len(both) - 1))


def chosen():
    """The selection when someone wants to review it: a Blueprint without an effect in it is reviewed as a model."""
    from . import things
    got = selection()
    asset = unreal.EditorAssetLibrary.load_asset(got[1]) if got[0] == "effect" else None
    if not isinstance(asset, unreal.Blueprint) or things.blueprint_source(asset) == "effect":
        return got[:2] + (name_of(got),) + got[3:]
    got[5].pop("compare", None)
    return "model", got[1], got[2], [0.0, 0.0, 0.0], [0.0, things.facing("model", asset, viewport_view()["turn"][1]), 0.0], {"new": True}


def effect_text(asset_path, folder):
    """The effect written out as Unreal's own text, to read the names of its User parameters. "" where Unreal won't."""
    asset = unreal.EditorAssetLibrary.load_asset(asset_path)
    return object_text(asset, folder) if isinstance(asset, unreal.NiagaraSystem) else ""


def object_text(asset, folder):
    """Any asset as Unreal's own text, the form it copies and exports."""
    os.makedirs(folder, exist_ok=True)
    file = os.path.join(folder, "effect.t3d")
    task = unreal.AssetExportTask()
    for k, v in {"object": asset, "exporter": unreal.ObjectExporterT3D(), "filename": file, "automated": True, "prompt": False, "replace_identical": True}.items():
        task.set_editor_property(k, v)
    if not unreal.Exporter.run_asset_export_task(task) or not os.path.exists(file):
        return ""
    with open(file, "rb") as f:
        raw = f.read()
    os.remove(file)
    return raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8", "replace")


def effect_names(asset_path, folder):
    """The names of an effect's own values: from Epic's plugin where it is on, or else out of Unreal's text of the effect."""
    os.makedirs(folder, exist_ok=True)
    return list(quiet(toolset.variables, asset_path) or names_in_text(quiet(effect_text, asset_path, folder) or ""))
