# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Gameplay data under review: a data asset, a data table, or what every new one of a Blueprint starts with.

Its values are found, and tried in memory. A game that runs in the editor reads the same assets, so it has them at once, in
every player's game and on the server: whatever reads a data asset while it plays, and every actor of a Blueprint that is
there already. Two things only change with the next one: what a game copied for itself when it began, and a data table,
which stays as it is while a game runs, because the game may hold on to one of its rows.

Written from Epic's Python API reference (5.8) and tested against a stand-in for the unreal module, not inside Unreal.
"""
import re

import unreal

import review_kit_bridge as rk

from review_kit_core.files import quiet
from review_kit_core.setup import slug

from . import editor
from .editor import data_kind, kind_of, load, playing, viewport_view

READY = 12     # how many values are on from the start, when there are more than ALL
ALL = 24
MOST = 400
DEEP = 3       # structs and lists in one another
LONGEST = 32   # items of a list
SEEN = ("what this player sees", "the game, or the viewport")  # where our own cameras are from: they are wherever the person looks
LINE = re.compile(r"^\s*- ``(\w+)`` \(([^)\n]*)\):\s+\[Read-Write\] ?(.*)$", re.M)
MOVES = ("max_walk_speed", "jump_z_velocity", "gravity_scale", "air_control", "max_acceleration", "braking_deceleration_walking", "ground_friction", "max_walk_speed_crouched")  # what is tuned of a character


KINDS = (unreal.DataAsset, unreal.DataTable)


def is_data(asset):
    return isinstance(asset, KINDS)


def listed(obj):
    """{ name: what its tooltip says } of the properties that may be changed. Unreal writes them in the description of the object's Python class."""
    return {m.group(1): m.group(3).strip() for m in LINE.finditer(type(obj).__doc__ or "")}


def of_engine(obj):
    """The names that every asset or actor has, whatever the project adds."""
    out = set()
    for name in ("Character", "Pawn", "Actor", "PrimaryDataAsset", "DataAsset", "ActorComponent", "Object"):
        kind = getattr(unreal, name, None)
        if kind and isinstance(obj, kind):
            out.update(m.group(1) for m in LINE.finditer(kind.__doc__ or ""))
    return out


def variables(blueprint, folder):
    """The variables that a Blueprint adds, from Unreal's own text of it."""
    text = quiet(editor.object_text, blueprint, folder) or ""
    return [m.group(1).strip('"') for m in re.finditer(r'NewVariables\(\d+\)=\(VarName=("[^"]+"|\w+)', text)]


def camel(name):
    """max_walk_speed -> MaxWalkSpeed, as the editor and C++ have it, where the way back gives the same name."""
    out = "".join(p[:1].upper() + p[1:] for p in name.split("_"))
    return out if rk._snake(out) == name else name


def walk(obj, names, at, deep=0):
    """[(address, value, tooltip)] of the plain values among these, and of the ones in structs."""
    out = []

    def one(value, address, says, deep):
        if kind_of(value):
            out.append((address, value, says))
        elif deep < DEEP and isinstance(value, unreal.StructBase):
            out.extend(walk(value, listed(value), address, deep + 1))
        elif deep < DEEP and rk._is_list(value):  # its items by their number, as the Details panel counts them
            for i, item in enumerate(list(value)[:LONGEST]):
                one(item, "%s.%d" % (address, i), says, deep + 1)
    for name, says in names.items():
        one(quiet(obj.get_editor_property, rk._own_name(obj, name)), "%s.%s" % (at, camel(re.sub(r"\s", "_", name))), says, deep)
    return out


def values_of(path, folder):
    """All that may be changed in this asset."""
    asset = load(path)
    if isinstance(asset, unreal.DataTable):
        name = lambda x: re.sub(r"[^\w\-]+", "_", x)
        return [("%s.%s.%s" % (path, name(row), name(column)), value, "") for row, column, text in rk.table_cells(asset) for value in [rk._cell_value(text)] if data_kind(value)]
    if not asset:
        return []
    holder = rk._holder(asset)
    names, usual = listed(holder), of_engine(holder)
    made_by = asset if holder is not asset else load(asset.get_class().get_path_name())  # a data asset can be of a class that is a Blueprint
    if isinstance(made_by, unreal.Blueprint):
        names = dict({v: "" for v in variables(made_by, folder)}, **names)
    out = walk(holder, {n: t for n, t in names.items() if n not in usual}, path)
    feet = quiet(holder.get_editor_property, "character_movement") if holder is not asset else None
    if feet:
        says = listed(feet)
        out += walk(feet, {n: says.get(n, "") for n in MOVES}, path + ".CharacterMovement")
    seen = set()
    return [x for x in out if x[0].lower() not in seen and not seen.add(x[0].lower())]


class Data:
    """The values have no place in the level: what there is to look at is the game, or the level as it is on screen."""

    def __init__(self, path, setup):
        self.path, self.paths, self.frame = path, [path] + list(setup.get("group") or []), None

    def spawn(self):
        pass
    remove = spawn

    def show(self, on):
        pass

    def read(self, name):
        return None

    def go(self, frame, fps, values, kinds, flight=None):
        self.frame = frame

    def found(self, folder):
        got = [x for p in self.paths for x in values_of(p, folder)][:MOST]
        out = []
        for i, (address, value, says) in enumerate(got):
            kind, now, *options = kind_of(value)
            out.append({"name": address, "kind": kind, "value": now, "on": kind != "text" and (len(got) <= ALL or i < READY)})  # a text is more often a name that other things go by
            out[-1].update({"help": says} if says else {}, **({"options": options[0]} if options else {}))
        return out

    def cameras(self):
        """What each player sees, or the viewport while no game runs."""
        from .game import MOST_PLAYERS, worlds
        there = [w for w in worlds() if w["screen"]][:MOST_PLAYERS]
        return [{"id": slug(w["name"]), "name": w["name"], "from": SEEN[0], "on": True, "view": view_from(w["name"])} for w in there] if len(there) > 1 else \
            [{"id": "view", "name": "Your view", "from": SEEN[1], "on": True, "view": view_from("")}]


def player(name):
    """The running game of this player, or of the first one. None while no game runs."""
    from .game import worlds
    there = [w for w in worlds() if w["screen"]]
    return next((w["world"] for w in there if slug(w["name"]) == slug(name)), there[0]["world"] if there else None)


def view_from(name):
    from .game import player_view
    world = player(name)
    return (player_view(world) if world else None) or viewport_view()


# ---------- the values in the running game ----------

def is_table(address):
    return isinstance(load(address.rpartition("/")[0] + "/" + address.rsplit("/", 1)[-1].split(".")[0]), unreal.DataTable)


OWED = {}  # what a table held before it was tried, for when the game ends


def give_back(name, was):
    """Puts a table's value back: at once, or after the game."""
    if not OWED:
        OWED["turn"] = unreal.register_slate_post_tick_callback(settle_up)
    OWED[name] = was
    settle_up()


def settle_up(_delta=0.0):
    if playing():
        return
    unreal.unregister_slate_post_tick_callback(OWED.pop("turn"))
    for name, was in list(OWED.items()):
        quiet(editor.set_quietly, name, was, True)
    OWED.clear()


def reach(asset, path, was, new):
    """The actors of this Blueprint that are in a running game had the old value from their class: they get the new one."""
    if not playing():
        return
    made = asset.generated_class()
    for world in unreal.EditorLevelLibrary.get_pie_worlds(True) or []:
        for actor in quiet(unreal.GameplayStatics.get_all_actors_of_class, world, made) or []:
            quiet(put, actor, path, was, new)


def reach_all(old):
    """After Apply: { address: what it was, as text } of all that was written. The actors in the running game follow."""
    for address, was in old.items() if playing() else ():
        path, names = editor.parts_of(address)
        asset, now = load(path), editor.property_value(address)
        if isinstance(asset, unreal.Blueprint) and now:
            native = quiet(value_at, rk._holder(asset), names)
            quiet(reach, asset, names, rk._convert(was, native), native)


def value_at(obj, names):
    for n in names:
        obj = rk._get(obj, n)
    return obj


def put(obj, path, was, new):
    never = unreal.PropertyAccessChangeNotifyMode.NEVER
    name = path[0]
    now = rk._get(obj, name)
    if len(path) > 1:
        put(now, path[1:], was, new)
        if not isinstance(now, unreal.Object):
            rk._put(obj, name, now, never)
    elif kind_of(now) == kind_of(was):  # one that was given another value by hand or by the game keeps it
        rk._put(obj, name, new, never)
