# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What is under review in Unreal: stepping it, looking at it from the cameras, trying values and taking pictures.

Nothing in the project changes here. The effect is a copy that is never saved with the level, and so are the cameras;
values of other assets that a review tries are set without marking them changed, and put back when it closes (Stage.close).
Written from Epic's Python API reference and tested against a stand-in for the unreal module, and
in Unreal 5.8.4 without a graphics card.
"""
import contextlib
import glob
import math
import os
import re
import time

import unreal

import review_kit_bridge as rk

from . import toolset
from review_kit_core.files import quiet
from review_kit_core import setup as S
from review_kit_core.setup import Problem, effect_name, names_in_text

M = 100.0  # Unreal's units are centimetres
MOST_PICKED = 300  # of what is selected, looked at


def settings_of(name):
    """One page of the editor's own settings. Unreal's Python has no name for these classes: they are found by their path, and their properties by the name they have in C++."""
    kind = quiet(unreal.load_class, None, "/Script/UnrealEd." + name)
    return kind and quiet(unreal.get_default_object, kind)


# While a game runs, Unreal's editor libraries give nothing for assets, the level and its actors, and write an error in the
# log for each try. So what may be asked for then is asked in another way.

def playing():
    return bool(quiet(subsystem("LevelEditorSubsystem").is_in_play_in_editor))


def load(asset_path):
    """The asset at this path, or None."""
    return rk._loaded(asset_path.split(".")[0])


def exists(asset_path):
    registry = unreal.AssetRegistryHelpers.get_asset_registry()
    return bool(quiet(registry.get_assets_by_package_name, asset_path.split(".")[0]) or load(asset_path))


APPLIES = []  # what is being written into the project right now, as one step for undo


@contextlib.contextmanager
def step(title):
    """What is written into the project in here is one undo step."""
    APPLIES.append(title)
    try:
        with unreal.ScopedEditorTransaction(title):
            yield
    finally:
        APPLIES.pop()


@contextlib.contextmanager
def unseen():
    """What happens to our own actors is no step for Undo: Ctrl+Z goes on taking back what the person did."""
    if APPLIES:  # Unreal would throw the whole step away, and with it the way back
        yield
        return
    with unreal.ScopedEditorTransaction("Review") as steps:
        try:
            yield
        finally:
            steps.cancel()


def hear(event, do):
    """Calls do whenever this event of Unreal's happens, and returns what remove_callable() wants. Unreal takes only a function
    with exactly as many arguments as the event has, which is not the same in every version."""
    calls = (lambda: do(), lambda a: do(a), lambda a, b: do(a, b), lambda a, b, c: do(a, b, c), lambda a, b, c, d: do(a, b, c, d))
    for f in calls[:-1]:
        try:
            event.add_callable(f)
            return f
        except Exception:  # not kept: it would hold on to everything here
            pass
    event.add_callable(calls[-1])
    return calls[-1]


def destroy(actor):
    """Takes one of our own actors out of the level."""
    if playing():
        quiet(actor.destroy_actor)
        return
    with unseen():
        quiet(subsystem("EditorActorSubsystem").destroy_actor, actor)


_apart = [False]  # whether what comes into the level now stands in a room with a light of its own


def lit_apart(on):
    _apart[0] = bool(on)


REMEMBERED = "fx.Niagara.SystemSimulation.AllowASyncSimCache"  # whether frames of an effect that Unreal remembers play on its other threads
in_turn = None  # whether we switched that off: None before anybody asked


def one_after_another(on):
    """Remembered frames of effects play on Unreal's own thread while this is on. On the others a real 5.8.4 lost one when a level went in the
    same moment, once in about 600 effects, and crashed. It didn't in 30,000 this way. What a studio set itself stays."""
    global in_turn
    if on and in_turn is None:
        in_turn = quiet(unreal.SystemLibrary.get_console_variable_int_value, REMEMBERED) == 1
        if in_turn:
            unreal.SystemLibrary.execute_console_command(subsystem("UnrealEditorSubsystem").get_editor_world(), REMEMBERED + " 0")
    elif not on:
        if in_turn:
            quiet(unreal.SystemLibrary.execute_console_command, subsystem("UnrealEditorSubsystem").get_editor_world(), REMEMBERED + " 1")
        in_turn = None


def own_light(actor):
    """In Unreal's second lighting channel, which the lights of a level aren't in: a sun whose shadows nobody has built shines through any wall."""
    for c in list(quiet(actor.get_components_by_class, unreal.PrimitiveComponent) or []) + list(quiet(actor.get_components_by_class, unreal.LightComponent) or []):
        quiet(c.set_lighting_channels, False, True, False)
    return actor


def put_in_level(what, at, turn):
    """A copy of an asset, or an actor of a class, that is never saved with the level."""
    actor = _put_in_level(what, at, turn)
    return own_light(actor) if _apart[0] and actor else actor


def _put_in_level(what, at, turn):
    if playing():
        raise Problem("Unreal puts nothing in the level while the game runs. Stop the game first")
    actors = subsystem("EditorActorSubsystem")
    make = actors.spawn_actor_from_class if isinstance(what, type) else actors.spawn_actor_from_object
    kind = quiet(unreal.BlueprintEditorLibrary.generated_class, what) if isinstance(what, unreal.Blueprint) else None
    there = lambda: {a.get_path_name(): a for a in quiet(unreal.GameplayStatics.get_all_actors_of_class, any_world(), kind) or []} if kind else {}
    before = there()
    with unseen():
        try:
            return make(what, vector(at), rotator(*turn), transient=True)
        except Exception as error:  # its construction script complained, as some do without the rest of their level. It may stand there all the same
            new = [a for name, a in there().items() if name not in before]
            if not new:
                raise Problem("Unreal could not put %s in the level: %s" % (what.get_name() if hasattr(what, "get_name") else what, " ".join(str(error).split())[:160]))
            return new[0]


def place(what, at, turn=None):
    """For a studio's extension: puts an asset, or an actor of a class, in the level for as long as the review is open. It is never saved with it."""
    spot = at if isinstance(at, unreal.Vector) else vector(at)
    turn = turn if isinstance(turn, unreal.Rotator) else rotator(*(turn or (0.0, 0.0, 0.0)))
    actor = put_in_level(what, [spot.x, spot.y, spot.z], [turn.pitch, turn.yaw, turn.roll])
    if not actor:
        raise Problem("Unreal could not put %s in the level" % (what.get_name() if hasattr(what, "get_name") else what))
    return actor


def any_world():
    """The level in the editor, or the running game: for what only wants to know which one it is for."""
    if playing():
        return next(iter(unreal.EditorLevelLibrary.get_pie_worlds(True) or []), None)
    return subsystem("UnrealEditorSubsystem").get_editor_world()


class Moved:
    """Whether the level has gone on since something in it was changed: a pose, an effect or a screen shows it only then. A turn of
    the window isn't one of the level: Unreal draws the window too while it compiles shaders, and the level stands still."""
    ENOUGH = 2

    def __init__(self):
        self.world, self.count, self.turns, self.began = any_world(), 0, 0, time.monotonic()
        self.last = self.now()

    def now(self):
        return quiet(unreal.GameplayStatics.get_time_seconds, self.world) if self.world else None

    def done(self):
        """Ask it once a turn. A level that never moves (nobody looks at it live) isn't waited for."""
        self.turns += 1
        now = self.now()
        if now is None or now != self.last:
            self.last = now
            self.count += 1
        return self.count >= self.ENOUGH or self.turns >= 40 and time.monotonic() - self.began > 1.5


class After:
    """A picture that starts once the level has moved on. Asked like Unreal's own screenshot task."""

    def __init__(self, moved, start):
        self.moved, self.start, self.task = moved, start, None

    def is_task_done(self):
        if self.start and self.moved.done():
            start, self.start = self.start, None  # it knows the stage, which knows this
            self.task = start()
        return bool(self.task) and self.task.is_task_done()


def subsystem(name):
    return unreal.get_editor_subsystem(getattr(unreal, name))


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
    asset_path, path = parts_of(src)
    value = load(asset_path)
    if not value or not path:
        return None
    if isinstance(value, unreal.DataTable):
        cell = quiet(rk._cell, value, path)
        return data_kind(cell[2]) if cell else None
    value, path = rk._starts(value, path)
    for p in path:
        value = quiet(rk._get, value, p)
        if value is None:
            return None
    return kind_of(value)


def parts_of(src):
    """/Game/Data/DT_Weapons.Rifle.Damage -> the asset, and the names after it as they are written"""
    asset_path = rk._split_src(src)[0]
    return asset_path, [p for p in src[len(asset_path) + 1:].split(".") if p]


def kind_of(value):
    if isinstance(value, bool):
        return "bool", value
    if isinstance(value, int):
        return "int", value
    if isinstance(value, float):
        return "float", value
    if isinstance(value, (unreal.LinearColor, unreal.Color)):
        return "color", rk._hex(value)
    if rk._is_enum(value):
        return "choice", value.name, rk._enum_members(value)
    if isinstance(value, rk.Choice):
        return "choice", str(value), list(value.options)
    if isinstance(value, str):
        return "text", value
    return None


def data_kind(value):
    """The same for a cell of a data table. Other texts than the ones people read are left out: one can be the address of an asset, and nothing says so."""
    return None if isinstance(value, str) and not isinstance(value, (rk.Choice, rk.Words)) else kind_of(value)


def as_text(kind, value):
    """How the bridge takes a value for a property."""
    if kind == "bool":
        return "true" if value else "false"
    return str(value)


def set_quietly(src, value, ready=False):
    """Sets one property of an asset without marking it changed, so nobody is asked to save or check it out. Returns the old value."""
    asset_path, path = parts_of(src)
    asset = load(asset_path)
    if not asset or not path:
        raise Problem(f"There is nothing at {src}")
    never = unreal.PropertyAccessChangeNotifyMode.NEVER

    def put(obj, names):
        name = names[0]
        now = rk._get(obj, name)
        if len(names) == 1:
            new = value if ready else rk._convert(value, now)
            rk._put(obj, name, new, never)
            return now, new
        got = put(now, names[1:])  # a struct comes back as a copy: written back on the way out
        if not isinstance(now, unreal.Object):
            rk._put(obj, name, now, never)
        return got
    try:
        if isinstance(asset, unreal.DataTable):
            row, column, now = rk._cell(asset, path)
            rk.set_cells(asset, {(row, column): value if ready else rk._convert(value, now)})
            return now
        old, new = put(*rk._starts(asset, path))
        if isinstance(asset, unreal.Blueprint):
            from . import data
            data.reach(asset, path, old, new)
        return old
    except Exception as error:
        raise Problem(f"{src} can't be set to {value}: {error}")


# ---------- the effect ----------

TRIES = 4  # frames: some effects take a moment to start


SOON, LATE = 2.0, 60.0  # seconds that an effect gets to start by itself, and after its editor was opened
SLOW = 30.0  # seconds that one gets which runs, but has nothing to show yet: its programs for the graphics chip are still being made
_slow = {}  # an effect -> since when that is so
_woken = {}  # an effect -> when its own editor was opened to get it ready


def particles_in(caches):
    """{ a part of the effect: how many particles it has } in what Niagara remembers of one frame. Every particle has a place."""
    out = {}
    for cache in caches:
        for name in (quiet(cache.get_emitter_names) or []) if cache else []:
            there = quiet(cache.read_position_attribute, "Position", name, False, 0)
            out[str(name)] = out.get(str(name), 0) + len(there or [])
    return out


class Effect:
    """One Niagara effect, by itself in the level: a Niagara system, or a Blueprint that has some.

    An effect rolls dice, and rolls them anew each time it starts. So going back can't be starting again and stepping up to there: the
    sparks would be somewhere else than where somebody made a note. What the particles were on each frame is remembered as it goes by
    (Niagara's own simulation cache), and a twin of the effect shows it. The effect itself waits where it was, to go on from there."""

    def __init__(self, asset_path, at, turn, seed=1):
        self.path, self.at, self.turn, self.seed = asset_path, at, turn, seed
        self.actor, self.parts, self.frame, self.applied, self.flight = None, [], None, None, None
        self.twin, self.echo = None, []  # the actor that shows a frame from before, and its parts
        self.past, self.far = {}, None   # { frame: what the particles were, for each part }, and the frame that the effect waits on
        self.keeps = None                # whether Unreal can remember its frames. None: it isn't known yet
        self.counted = {}                # { "frame": { a part of it: how many particles it has } }, of the frames that were seen since it was started
        self.recalled, self.on = False, True
        self.asleep, self.opened = None, []  # since when Unreal hasn't it ready, and whose own editor was opened for that

    def spawn(self):
        self.remove()
        self.actor, self.parts = self.another()
        self.frame = self.far = None

    def another(self):
        asset = load(self.path)
        if not asset:
            raise Problem(f"{self.path} is not in this project any more")
        actor = put_in_level(asset, self.at, self.turn)
        if not actor:
            raise Problem(f"Unreal could not put {asset.get_name()} in the level")
        quiet(actor.set_actor_label, "Review: %s" % asset.get_name(), False)
        parts = list(actor.get_components_by_class(unreal.NiagaraComponent))
        if not parts:
            destroy(actor)
            raise Problem(f"{asset.get_name()} has no Niagara effect to step through")
        for c in parts:
            quiet(c.set_auto_destroy, False) if hasattr(c, "set_auto_destroy") else None
            quiet(c.set_force_solo, True)
            quiet(c.set_random_seed_offset, self.seed)
        return actor, parts

    def names(self, folder):
        return effect_names(self.path, folder)

    def read(self, name):
        return next((got for got in (effect_value(c, name) for c in self.parts) if got), None)

    def remove(self):
        for actor in (self.actor, self.twin):
            if actor:
                destroy(actor)
        self.actor, self.parts, self.twin, self.echo, self.frame, self.far, self.past, self.recalled = None, [], None, [], None, None, {}, False
        self.tidy()

    def wake(self):
        """Since 5.6 Unreal compiles an effect only when it is needed. One that is new, or was just synced, can stay off then, however often
        it is started, until its own editor was open once. So that is opened for a moment."""
        now, assets = time.monotonic(), {str(a.get_path_name()): a for a in (quiet(c.get_asset) for c in self.parts) if a}
        if all(now - _woken.get(path, now) > LATE for path in assets):
            self.asleep = None  # nothing in it starts, and that is how it was made
            return
        self.asleep = self.asleep or now
        if now - self.asleep < SOON:  # most are ready by themselves
            return
        for path, asset in assets.items():
            if path not in _woken:
                _woken[path] = now
                self.opened.append(asset)
                quiet(subsystem("AssetEditorSubsystem").open_editor_for_assets, [asset])

    def tidy(self):
        opened, self.opened, self.asleep = self.opened, [], None
        for asset in opened:
            quiet(subsystem("AssetEditorSubsystem").close_all_editors_for_asset, asset)

    def show(self, on):
        self.on = on
        for actor, seen in ((self.actor, not self.recalled), (self.twin, self.recalled)):
            if actor:
                quiet(actor.set_is_temporarily_hidden_in_editor, not (on and seen))

    def place(self, actor, frame, fps):
        """Along the line at this frame, the way a bullet flies."""
        far = 0.0
        if self.flight:
            far = min(self.flight["distance"], self.flight["speed"] * frame / float(fps)) * M
        d = forward(rotator(*self.turn))
        actor.set_actor_location(vector([self.at[i] + d[i] * far for i in range(3)]), False, True)

    def set(self, parts, values, kinds):
        for c in parts:
            for name, value in values.items():
                if effect_name(name):
                    set_effect_value(c, name, kinds[name], value)

    def restart(self, values, kinds, fps):
        self.place(self.actor, 0, fps)
        for c in self.parts:
            c.set_paused(False)
        self.set(self.parts, values, kinds)
        for c in self.parts:
            c.reinitialize_system()
        awake = any(quiet(c.is_active) for c in self.parts)
        for c in self.parts:
            c.set_paused(True)
        self.far, self.past, self.keeps, self.counted = 0, {}, None, {}
        if not awake:
            self.wake()
        elif self.asleep:
            self.tidy()
        if self.twin:  # it has the values of before
            self.set(self.echo, values, kinds)
        self.remember()

    def remember(self):
        got = []
        for c in self.parts:
            c.set_paused(False)
            lib, how = unreal.NiagaraSimCacheFunctionLibrary, unreal.NiagaraSimCacheCreateParameters()
            cache = quiet(lib.create_niagara_sim_cache, c)
            kept = cache and quiet(lib.capture_niagara_sim_cache_immediate, cache, how, c, False, 0.0)
            c.set_paused(True)
            got.append(cache if kept else None)  # none of it has started yet, or it is over
        self.past[self.far] = got
        if any(got):
            self.keeps = True
            for f in self.past:  # before it started it had none
                self.counted.setdefault(str(f), {})
            self.counted[str(self.far)] = particles_in(got)
            _slow.pop(self.path, None)
        elif self.keeps:
            self.counted[str(self.far)] = {}  # it is over
        elif self.keeps is None and self.far >= TRIES:
            since = _slow.setdefault(self.path, time.monotonic())
            if time.monotonic() - since < SLOW:
                self.asleep = self.asleep or time.monotonic()  # it is started again in a moment: counted on from here, each frame would show too early a one
            else:
                self.keeps, self.past = False, {}

    def recall(self, frame, fps, values, kinds):
        """As it was on a frame that has been seen."""
        one_after_another(True)
        if not self.twin or not quiet(unreal.SystemLibrary.is_valid, self.twin):
            self.twin, self.echo = self.another()
            self.set(self.echo, values, kinds)
        self.place(self.twin, frame, fps)
        for c, cache in zip(self.echo, self.past[frame]):
            c.set_visibility(bool(cache))
            if cache:  # it holds one moment, and ends the effect when it is asked for a later one
                c.set_age_update_mode(unreal.NiagaraAgeUpdateMode.DESIRED_AGE)
                c.set_desired_age(max(0.0, (frame - 0.25) / fps))
                c.set_sim_cache(cache, True)
                c.set_paused(False)
                c.advance_simulation(1, 1.0 / fps)  # Unreal 5.7 draws nothing of it otherwise. The moment stays the one that it holds

    def go(self, frame, fps, values, kinds, flight=None):
        """The effect exactly `frame` frames after it starts. Where Unreal can't remember a frame, going back starts it again."""
        if not self.actor or not quiet(unreal.SystemLibrary.is_valid, self.actor):
            self.spawn()
        same = (values, flight, fps)
        if self.far is None or self.asleep or same != self.applied or (frame < self.far and frame not in self.past):
            self.flight = flight
            self.restart(values, kinds, fps)
            self.applied = (dict(values), dict(flight) if flight else None, fps)
            if self.asleep:
                self.frame = frame
                return
        back = frame < self.far
        if back and not (self.recalled and frame == self.frame):
            self.recall(frame, fps, values, kinds)
        while self.far < frame:
            steps = 1 if self.flight or self.keeps is not False else frame - self.far
            self.far += steps
            if self.flight:
                self.place(self.actor, self.far, fps)
            for c in self.parts:
                c.set_paused(False)  # a paused effect ignores the step
                c.advance_simulation(steps, 1.0 / fps)
                c.set_paused(True)
            if self.keeps is not False:
                self.remember()
                if self.asleep:
                    self.frame = frame
                    return
        self.frame = frame
        if back != self.recalled:
            self.recalled = back
            self.show(self.on)


class Sequence:
    """A level sequence: its own frames, cameras and effects."""

    def __init__(self, asset_path):
        self.path, self.asset, self.frame, self.first = asset_path, None, None, 0

    def spawn(self):
        self.asset = load(self.path)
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
        if playing():
            raise Problem("Stop the game first, then review the level")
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
    path = any_world().get_path_name().split(".")[0]
    path = re.sub(r"/UEDPIE_\d+_(?=[^/]*$)", "/", path)  # what a running game calls its copy of the level
    return path, path.rsplit("/", 1)[-1]


# ---------- cameras and pictures ----------

def at_once(lens):
    """The eye gets used to the light at once and not over a second, or two pictures of one moment are not as bright."""
    look = lens.get_editor_property("post_process_settings")
    for name in ("auto_exposure_speed_up", "auto_exposure_speed_down"):
        look.set_editor_property("override_" + name, True)
        look.set_editor_property(name, 100.0)
    lens.set_editor_property("post_process_settings", look)


class Eye:
    """A camera of the review's own. It takes the place and lens of a camera in the level, so that one is never touched."""

    def __init__(self, label):
        self.label, self.actor, self.put = label, None, None
        self.room = self.has = None  # where it is, if that has a light of its own, and what it was set up for last

    def at(self, view):
        if not self.actor or not quiet(unreal.SystemLibrary.is_valid, self.actor):
            self.actor = put_in_level(unreal.CameraActor, view["at"], view["turn"])
            quiet(self.actor.set_actor_label, self.label, False)
            self.has = self
        self.actor.set_actor_location_and_rotation(vector(view["at"]), rotator(*view["turn"]), False, True)
        self.put = view["at"], view["turn"]
        lens = self.actor.camera_component
        if self.has is not self.room:
            look = unreal.PostProcessSettings()
            lens.set_editor_property("post_process_settings", self.room.seen(look) if self.room else look)
            quiet(at_once, lens)
            self.has = self.room
        quiet(lens.set_constraint_aspect_ratio, False)
        lens.set_field_of_view(float(view.get("fov") or 90.0))
        return self.actor

    def flown(self):
        """Whether the person flew on from where it was put: a viewport takes the camera along that it looks through."""
        if not self.actor or not quiet(unreal.SystemLibrary.is_valid, self.actor):
            return False
        now, (at, turn) = actor_view(self.actor), self.put
        return any(abs(a - b) > 0.5 for a, b in zip(now["at"], at)) or any(abs((a - b + 180) % 360 - 180) > 0.1 for a, b in zip(now["turn"], turn))

    def remove(self):
        if self.actor:
            destroy(self.actor)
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
    for a in [] if playing() else subsystem("EditorActorSubsystem").get_all_level_actors():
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


# ---------- is it the same effect on two computers? ----------

_seen = {}  # file -> (its time and size, its letters)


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
    return unreal.SystemLibrary.get_system_path(load(name))


def earlier(asset, id_):
    """Unreal opens a file from the project's Saved folder as /Temp/…, beside the one in Content: that is how it shows its own
    differences. The name has to stay, because the asset in the file is called that."""
    name = asset.split(".")[0].rsplit("/", 1)[-1]
    place = "ReviewKit/earlier/%s" % re.sub(r"\W", "", id_)
    return os.path.join(str(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_saved_dir())), place, name + ".uasset"), "/Temp/%s/%s" % (place, name)


def differences(old, new, was):
    """Unreal's own window for two of a kind: the nodes of two Blueprints or materials, the rows of two tables, the properties of the rest."""
    a, b = load(old), load(new)
    if not a or not b:
        raise Problem("Unreal can't open the earlier one.")
    if type(a) is not type(b):
        raise Problem("It was another kind of asset then, so Unreal can't compare the two.")
    then = unreal.RevisionInfo(revision=" by ".join(x for x in (was.get("name"), was.get("by")) if x))
    unreal.AssetToolsHelpers.get_asset_tools().diff_assets(a, b, then, unreal.RevisionInfo())


def unsaved():
    return {str(p.get_path_name()) for p in unreal.EditorLoadingAndSavingUtils.get_dirty_content_packages()}


def letters(name):
    """Some letters of one package as it is on the disk, the same on every computer that has the same file."""
    import hashlib
    file = file_of_package(name)
    about = os.stat(file)
    mark = (about.st_mtime_ns, about.st_size)
    if _seen.get(file, (None,))[0] != mark:
        with open(file, "rb") as f:
            _seen[file] = (mark, hashlib.blake2b(f.read(65536) + b"%d" % about.st_size, digest_size=12).digest())  # Unreal writes a new mark near the start with every save
    return _seen[file][1]


def marks(asset_path):
    """{ package: letters } of the asset and all it uses."""
    dirty = unsaved()
    return {name: "not saved" if name in dirty else (quiet(letters, name) or b"").hex()[:12] for name in uses(asset_path)}


def standing():
    """All that stands in the open level: { its name in the level: { name, what, at, turn, size, mark } }. In a world that is loaded in parts,
    what isn't loaded is there too, from Unreal's own list of it, which knows no turn."""
    if playing():
        return {}
    parts = quiet(unreal.WorldPartitionBlueprintLibrary.get_actor_descs)
    if parts:
        out = dict(filter(None, (quiet(described, d, len(parts) < 3000) for d in parts)))
        open_ = {str(p.get_path_name()) for p in quiet(unreal.EditorLoadingAndSavingUtils.get_dirty_map_packages) or []} | unsaved()
        for a in subsystem("EditorActorSubsystem").get_all_level_actors():  # the list has each actor as it was last saved, and lacks the new ones
            old = out.get(in_level(a))
            if (not old or quiet(lambda: a.get_outermost().get_path_name()) in open_) and not str(a.get_actor_label()).startswith("Review: "):
                middle, half = a.get_actor_bounds(False)
                out[in_level(a)] = {"name": str(a.get_actor_label()), "what": type(a).__name__, "at": rounded(middle), "turn": None, "size": [round(2 * x, 2) for x in rounded(half)]}
        return out
    out = {}
    for a in subsystem("EditorActorSubsystem").get_all_level_actors():
        label = str(a.get_actor_label())
        if not label.startswith("Review: "):
            r, s = a.get_actor_rotation(), a.get_actor_scale3d()
            out[in_level(a)] = {"name": label, "what": shows(a), "at": rounded(a.get_actor_location()), "turn": [round(r.pitch, 2), round(r.yaw, 2), round(r.roll, 2)], "size": rounded(s, 4)}
    return out


def in_level(actor):
    return str(actor.get_path_name()).split(":", 1)[-1]


def rounded(v, to=2):
    return [round(v.x, to), round(v.y, to), round(v.z, to)]


def shows(actor):
    """The model it shows, where it is one, or else its kind."""
    if isinstance(actor, unreal.StaticMeshActor):
        part = actor.get_component_by_class(unreal.StaticMeshComponent)
        mesh = part and quiet(part.get_editor_property, "static_mesh")
        if mesh:
            return str(mesh.get_path_name()).split(".")[0]
    return str(actor.get_class().get_name())


def described(d, closely):
    get = lambda k: d.get_editor_property(k)
    box = get("bounds")
    low, high = rounded(box.get_editor_property("min")), rounded(box.get_editor_property("max"))
    out = {"name": str(get("label")) or str(get("name")), "what": str(get("native_class").get_name()), "at": [round((a + b) / 2, 2) for a, b in zip(low, high)], "turn": None, "size": [round(b - a, 2) for a, b in zip(low, high)]}
    if closely:
        out["mark"] = (quiet(letters, str(get("actor_package"))) or b"").hex()[:12]
    return str(get("actor_path")).split(":", 1)[-1], out


def go_to(id_, view=None):
    """Selects it in the level and puts it in front of the person, as F does, or the person where view is."""
    if view and not playing():
        subsystem("UnrealEditorSubsystem").set_level_viewport_camera_info(vector(view["at"]), rotator(*view["turn"]))
        if not id_:
            return
    level = subsystem("EditorActorSubsystem")
    actor = next((a for a in level.get_all_level_actors() if in_level(a) == id_), None) if not playing() else None
    if not actor:
        raise Problem("Stop the game first" if playing() else "That part of the world isn't loaded here")
    level.set_selected_level_actors([actor])
    if view:
        return
    middle, half = actor.get_actor_bounds(False)
    away = max(1 * M, 2.5 * max(half.x, half.y, half.z))
    at = (middle.x - away * 0.8, middle.y - away * 0.4, middle.z + away * 0.45)
    subsystem("UnrealEditorSubsystem").set_level_viewport_camera_info(vector(at), rotator(*look_at(at, (middle.x, middle.y, middle.z))))


def under(view, x, y, shape):
    """The first solid thing that a line from the camera through this spot of its picture meets."""
    turn, wide = view["turn"], math.tan(math.radians(view.get("fov") or 90.0) / 2.0)
    p, w, r = (math.radians(a) for a in turn)
    ahead = (math.cos(p) * math.cos(w), math.cos(p) * math.sin(w), math.sin(p))
    right = (-math.sin(w), math.cos(w), 0.0)
    up = (-math.sin(p) * math.cos(w), -math.sin(p) * math.sin(w), math.cos(p))
    right, up = [a * math.cos(r) - b * math.sin(r) for a, b in zip(right, up)], [a * math.sin(r) + b * math.cos(r) for a, b in zip(right, up)]
    to = [a + b * (2 * x - 1) * wide + c * (1 - 2 * y) * wide / shape for a, b, c in zip(ahead, right, up)]
    hit = unreal.SystemLibrary.line_trace_single(subsystem("UnrealEditorSubsystem").get_editor_world(), vector(view["at"]), vector([a + b * 20000 * M for a, b in zip(view["at"], to)]),
                                                 unreal.TraceTypeQuery.TRACE_TYPE_QUERY1, True, [], unreal.DrawDebugTrace.NONE, True)
    parts = hit.to_tuple() if hit else None  # Python has no name for the actor of a hit: it is the tenth of what Break Hit Result gives
    actor = parts[9] if parts else None
    return {"id": in_level(actor), "name": str(actor.get_actor_label()), "at": rounded(parts[5])} if actor else None


def fingerprint(asset_path, level=None):
    """A few letters that are the same on two computers when the effect and all it uses are the same files, in the same level.
    None when something of it is not saved yet or can't be read. level: "" where it doesn't matter."""
    import hashlib
    level, dirty = open_level()[0] if level is None else level, unsaved()
    out = hashlib.blake2b(level.encode("utf-8"), digest_size=12)  # its name has to do: a level is open and changes all the time
    for name in sorted(uses(asset_path)):
        if name in dirty:
            return None
        out.update(name.encode("utf-8") + letters(name))
    return out.hexdigest()


# ---------- what is selected ----------

class Picked:
    """One asset that is selected in the Content Browser, without loading it. Only its name and kind are known."""

    def __init__(self, about):
        self.path, self.name, self.about = str(about.package_name), str(about.asset_name), about
        self.kind = class_of(about)

    def get(self):
        return self.about.get_asset()


_kinds = {}  # a class's path -> its class in Python


def class_of(about):
    """The class of an asset, told from the project's list of assets. A class that only the project has is met by loading one of its kind."""
    named = about.asset_class_path
    key = "%s.%s" % (named.package_name, named.asset_name)
    if key not in _kinds:
        found = getattr(unreal, str(named.asset_name), None) if str(named.package_name).startswith("/Script/") else None
        if not isinstance(found, type):
            asset = about.get_asset()
            if not asset:
                return type(None)
            found = type(asset)
        _kinds[key] = found
    return _kinds[key]


def picked_assets():
    """Asking Unreal for the assets themselves would load every one of them, at every click."""
    return [Picked(a) for a in list(unreal.EditorUtilityLibrary.get_selected_asset_data())[:MOST_PICKED]]


def picked_actors():
    return [] if playing() else list(subsystem("EditorActorSubsystem").get_selected_level_actors())[:MOST_PICKED]


_picked = {"was": None, "later": None}  # what was selected when somebody asked before, and which of the two changed since


def later(which):
    """Somebody pressed Review on one of the two: "actors" in the level, or "assets" in the Content Browser."""
    _picked.update(later=which, was=_selected_now(picked_actors(), picked_assets()))


def _selected_now(actors, assets):
    return [a.get_path_name() for a in actors], [a.path for a in assets]


def picks():
    """(things in the level, assets). Unreal keeps both selected, so what was picked last counts. Both, where nobody can tell which that was."""
    actors, assets = picked_actors(), picked_assets()
    if playing():
        return actors, assets
    was, now = _picked["was"], _selected_now(actors, assets)
    if was != now:
        if was:
            _picked["later"] = "assets" if was[0] == now[0] else "actors" if was[1] == now[1] else None
        _picked["was"] = now
    if actors and assets and _picked["later"]:
        return (actors, []) if _picked["later"] == "actors" else ([], assets)
    return actors, assets


def _asset_path(obj):
    return obj.get_path_name().split(".")[0].split(":")[0]


def selection():
    """{ source, asset, name, title, at, turn, more } of what the person has selected, or else of the level that is open.
    several: how many assets that could each be a review by themselves. opens: True where only opening it tells what it shows.
    passed: { name, closed } of what is selected and can't be reviewed by itself, where the level is offered instead."""
    from . import things
    got = _selection()
    also = ["data"] if got[0] != "data" and data_selected() else []
    extra = {}
    if got[0] == "level":
        actors, assets = picks()
        if actors:
            extra["passed"] = {"name": actors[0].get_actor_label(), "closed": False}
        elif assets and assets[0].path != got[1]:
            extra["passed"] = {"name": assets[0].name, "closed": issubclass(assets[0].kind, unreal.World)}
    elif got[0] == "effect":
        extra["opens"] = any(a.path == got[1] and issubclass(a.kind, unreal.Blueprint) for a in picks()[1])
    alone = sum(1 for a in picked_assets() if things.of_kind(a.kind))
    return dict(zip(("source", "asset", "name", "at", "turn", "more"), got), title=name_of(got), also=also, several=alone, kinds=class_names(got[1], picked_assets()), **extra)


def data_selected():
    """The paths of what has gameplay values among the selected: data assets, tables, and Blueprints, also of an actor in the level."""
    from . import things
    actors, assets = picks()
    out = [a.path for a in assets if things.of_kind(a.kind) == "data" or issubclass(a.kind, unreal.Blueprint) and not issubclass(a.kind, unreal.WidgetBlueprint)]
    if not out:
        made_by = [a.get_class().get_path_name() for a in actors]
        out = [m.split(".")[0] for m in made_by if m.endswith("_C") and not m.startswith("/Engine/")]
    return list(dict.fromkeys(out))


def _data():
    paths = data_selected()
    return "data", paths[0], paths[0].rsplit("/", 1)[-1], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], {"group": paths[1:]} if paths[1:] else {}


def _selection():
    from . import things
    picked, assets = picks()
    for a in picked:
        parts = list(a.get_components_by_class(unreal.NiagaraComponent))
        if not parts:
            continue
        p, r = a.get_actor_location(), a.get_actor_rotation()
        asset = parts[0].get_asset() if isinstance(a, unreal.NiagaraActor) else None
        if not asset:
            made_by = a.get_class().get_path_name()  # /Game/BP/BP_Bullet.BP_Bullet_C
            asset = load(made_by.split(".")[0]) if made_by.endswith("_C") else parts[0].get_asset()
        if asset:
            return "effect", _asset_path(asset), asset.get_name(), [p.x, p.y, p.z], [r.pitch, r.yaw, r.roll], {}
    for a in picked:
        found = things.of_actor(a)
        if found:
            source, asset, more = found
            p, r = a.get_actor_location(), a.get_actor_rotation()
            return source, _asset_path(asset), asset.get_name(), [p.x, p.y, p.z], [r.pitch, r.yaw, r.roll], more
    for asset in assets:
        got = of_asset(asset, assets)
        if got:
            return got
    path, name = open_level()  # nothing that can be reviewed by itself: then it is the level
    return "level", path, name, [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], {}


def of_asset(asset, assets):
    """The same of one asset. assets: the others that were selected with it, which are compared with it where they are alike."""
    from . import things
    flat, source = [0.0, 0.0, 0.0], things.of_kind(asset.kind)
    if source == "data":
        return _data() if len(assets) > 1 and data_selected() else ("data", asset.path, asset.name, flat, flat, {})
    if source == "sequence":
        return source, asset.path, asset.name, flat, flat, {}
    if source == "effect":
        v = viewport_view()  # in front of the person, level with the ground, flying across what they see
        d = forward(rotator(v["turn"][0], v["turn"][1]))
        return "effect", asset.path, asset.name, [v["at"][i] + d[i] * 3 * M for i in range(3)], [0.0, v["turn"][1], 0.0], beside(assets, asset, "effect")
    if source in S.FLAT:  # not in the level: a sound, or textures. More of them than fit side by side go on one sheet
        many = [a for a in assets if things.of_kind(a.kind) == source]
        more = {"sheet": [a.path for a in many[:S.MOST_ON_SHEET]]} if source == "picture" and len(many) > S.MOST_COMPARED else beside(assets, asset, source)
        return source, asset.path, asset.name, flat, flat, more
    if source == "screen":
        return source, asset.path, asset.name, flat, flat, beside(assets, asset, source)
    if source:  # its place in front of the person comes once its size is known
        return source, asset.path, asset.name, flat, [0.0, things.facing(source, asset.kind, viewport_view()["turn"][1]), 0.0], dict(beside(assets, asset, source), new=True)


def package_of(file):
    """/Game/FX/NS_Trail for a file of the project or of one of its plugins, or None. An actor that a level keeps in a file of its own is none."""
    file, end = os.path.splitext(os.path.normpath(file).replace("\\", "/"))
    if end.lower() != ".uasset" or "/__External" in file:
        return None
    content = os.path.normpath(str(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_content_dir()))).replace("\\", "/") + "/"
    if os.path.normcase(file).startswith(os.path.normcase(content)):
        return "/Game/" + file[len(content):]
    before, _, after = file.rpartition("/Content/")
    return "/%s/%s" % (os.path.basename(before), after) if before and glob.glob(os.path.join(glob.escape(before), "*.uplugin")) else None


def several(files=None):
    """What is selected in the Content Browser, or the assets in these files, each to be a review by itself."""
    if files is None:
        picks = picked_assets()
    else:
        registry, names = unreal.AssetRegistryHelpers.get_asset_registry(), [p for p in map(package_of, files) if p]
        picks = [Picked(a) for n in names[:MOST_PICKED] for a in list(quiet(registry.get_assets_by_package_name, n) or [])[:1]]
    out = [(p, closer(of_asset(p, [p]))) for p in picks if p.kind is not type(None)]
    return [dict(x, kinds=class_names(p.path, [p])) for p, x in out if x]


def thing(path, source=None):
    """The same of one asset by its address. source "animation": where something new that faces the person would stand."""
    found = list(quiet(unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_package_name, path.split(".")[0]) or [])
    pick = Picked(found[0]) if found else None
    if source:
        yaw = viewport_view()["turn"][1]
        return {"source": source, "asset": path, "name": path.rsplit("/", 1)[-1], "title": path.rsplit("/", 1)[-1], "at": [0.0, 0.0, 0.0], "turn": [0.0, yaw + 180, 0.0], "more": {"new": True}}
    got = closer(of_asset(pick, [pick])) if pick and pick.kind is not type(None) else None
    return got and dict(got, kinds=class_names(pick.path, [pick]))


def class_names(path, picked=()):
    """The names of an asset's class and of all that it comes from, for the kinds that a studio adds. Of a Blueprint, also the class it was made from. Nothing is loaded."""
    pick = next((a for a in picked if a.path == path), None)
    if not pick:
        found = list(quiet(unreal.AssetRegistryHelpers.get_asset_registry().get_assets_by_package_name, path) or [])
        pick = Picked(found[0]) if found else None
    if not pick:
        return []
    out = [str(pick.about.asset_class_path.asset_name)] + [k.__name__ for k in pick.kind.__mro__ if k.__name__ not in ("object", "_ObjectBase", "_WrapperBase")]
    for tag in ("ParentClass", "NativeParentClass"):
        got = quiet(pick.about.get_tag_value, tag)
        if got:
            out.append(str(got).rstrip("'").rsplit(".", 1)[-1])
    return list(dict.fromkeys(out + [n[:-2] for n in out if n.endswith("_C")]))


def beside(assets, first, source):
    """What else of its kind is selected, to compare them as versions of one review: { compare: [...] }, or nothing."""
    from . import things
    same = [first] + [a for a in assets if a is not first and things.of_kind(a.kind) == source]
    if len(same) < 2:
        return {}
    out, used = [], set()
    for a in same[:S.MOST_COMPARED]:
        id_, n = S.slug(a.name, 32), 2
        while id_ in used:
            id_, n = "%s-%d" % (S.slug(a.name, 32), n), n + 1
        used.add(id_)
        out.append({"id": id_, "label": a.name[:40], "asset": a.path, "about": "", "values": {}})
    return {"compare": out}


def name_of(got):
    """What to call a selection: "A", "A and B", "A and 2 more"."""
    if got[5].get("sheet"):
        return "%d textures" % len(got[5]["sheet"])
    if got[5].get("group"):
        n = len(got[5]["group"])
        return "%s and %s" % (got[2], got[5]["group"][0].rsplit("/", 1)[-1] if n == 1 else "%d more" % n)
    both = got[5].get("compare") or []
    return got[2] if not both else "%s and %s" % (got[2], both[1]["label"] if len(both) == 2 else "%d more" % (len(both) - 1))


def chosen(source=None):
    """The selection when someone wants to review it: a Blueprint without an effect in it is reviewed as a model, or for its values."""
    got = _data() if (source == "data" or playing()) and data_selected() else _selection()
    out = closer(got)
    return out and dict(out, kinds=class_names(got[1], picked_assets()))


def closer(got):
    """{ source, asset, name, title, at, turn, more } of a selection, now that it may be loaded."""
    from . import things
    if not got:
        return None
    out = lambda x, title: dict(zip(("source", "asset", "name", "at", "turn", "more"), x), title=title)
    asset = load(got[1]) if got[0] == "effect" else None
    kind = things.blueprint_source(asset) if isinstance(asset, unreal.Blueprint) else "effect"
    if kind == "effect":
        return out(got, name_of(got))
    if kind == "data":
        return out(("data", got[1], got[2], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], {}), got[2])
    got[5].pop("compare", None)
    return out(("model", got[1], got[2], [0.0, 0.0, 0.0], [0.0, things.facing("model", type(asset), viewport_view()["turn"][1]), 0.0], {"new": True}), got[2])


def effect_text(asset_path, folder):
    """The effect written out as Unreal's own text, to read the names of its User parameters. "" where Unreal won't."""
    asset = load(asset_path)
    return object_text(asset, folder) if isinstance(asset, unreal.NiagaraSystem) else ""


def object_text(asset, folder):
    """Any asset as Unreal's own text, the form it copies and exports. None: Unreal 5.8 crashes when it is asked for the text of nothing."""
    if not asset or not quiet(unreal.SystemLibrary.is_valid, asset):
        return ""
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


def set_in(asset):
    """[(name, value)] of all that can be read of an asset, without its text."""
    out = []
    for name in dir(type(asset)):
        if name.startswith("_") or callable(getattr(type(asset), name, None)) or re.search("guid|hash|thumbnail|source_data|import_data|lighting", name):
            continue
        value = quiet(asset.get_editor_property, name)
        if value is None or type(value).__name__ in ("Array", "Map", "Set", "FixedArray", "list", "dict"):
            continue
        text = str(value.get_name()) if isinstance(value, unreal.Object) else str(value.name) if isinstance(value, unreal.EnumBase) else ("yes" if value else "no") if isinstance(value, bool) else \
            "%.6g" % value if isinstance(value, float) else str(value) if isinstance(value, (int, str, unreal.Name, unreal.Text)) else re.sub(r"^<Struct '\w+' \(0x[0-9A-F]+\) (.*)>$", r"\1", str(value))
        if "0x" not in text:
            out.append((name.replace("_", " ").capitalize(), text[:200]))
    return out


def made_variables(text):
    """The variables that a Blueprint or a screen adds, from Unreal's own text of it. Its event dispatchers are none to look at, and must not
    be read: Unreal 5.8 throws the thing away that it gave to Python for one, and crashes when it is asked for it again."""
    out = []
    for name, rest in re.findall(r'NewVariables\(\d+\)=\(VarName=("[^"\r\n]+"|\w+)([^\r\n]*)', text):
        kind = re.search(r'PinCategory="?(\w+)', rest)
        if not kind or kind.group(1) not in ("mcdelegate", "delegate"):
            out.append(name.strip('"'))
    return list(dict.fromkeys(out))


def effect_names(asset_path, folder):
    """The names of an effect's own values: from Epic's plugin where it is on, or else out of Unreal's text of the effect."""
    os.makedirs(folder, exist_ok=True)
    return list(quiet(toolset.variables, asset_path) or names_in_text(quiet(effect_text, asset_path, folder) or ""))
