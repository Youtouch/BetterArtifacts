# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Gameplay data under review: a data asset, a data table, or what every new one of a Blueprint starts with. And every other asset that
nothing here knows how to show, also of a class that only the project has: its values, notes on it and an approval are still a review.

Its values are found, and tried in memory. A game that runs in the editor reads the same assets, so it has them at once, in
every player's game and on the server: whatever reads a data asset while it plays, and every actor of a Blueprint that is
there already. Two things only change with the next one: what a game copied for itself when it began, and a data table,
which stays as it is while a game runs, because the game may hold on to one of its rows.

Written from Epic's Python API reference (5.8) and tested against a stand-in for the unreal module, and
in Unreal 5.8.4 without a graphics card.
"""
import glob
import json
import os
import re
import struct
from tempfile import gettempdir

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
ITSELF = "the picture that Unreal has of it"
SEEN = ("what this player sees", "the game, or the viewport")  # where our own cameras are from: they are wherever the person looks
LINE = re.compile(r"^\s*- ``(\w+)`` \(([^)\n]*)\):\s+\[Read-Write\] ?(.*)$", re.M)
MOVES = ("max_walk_speed", "jump_z_velocity", "gravity_scale", "air_control", "max_acceleration", "braking_deceleration_walking", "ground_friction", "max_walk_speed_crouched")  # what is tuned of a character

PLACE = ("relative_location", "relative_rotation", "relative_scale3d")
TUNED = ("initial_speed", "max_speed", "projectile_gravity_scale", "bounciness", "friction", "homing_acceleration_magnitude",
         "target_arm_length", "camera_lag_speed", "camera_rotation_lag_speed", "field_of_view", "intensity", "light_color",
         "attenuation_radius", "sphere_radius", "capsule_radius", "capsule_half_height", "volume_multiplier", "pitch_multiplier")  # what is tuned of Unreal's own components

def kind_words(asset):
    """What kind of asset it is, as people say it: PhysicalMaterial -> "Physical material", also for a class of the project's own."""
    words = re.findall(r"[A-Z]+(?=[A-Z][a-z])|[A-Z]?[^\W\d_A-Z]+|\d+[A-Z]?(?![a-z])|[A-Z]+|\d+", re.sub(r"_C$", "", asset.get_class().get_name()))
    return " ".join([w if i == 0 or w.isupper() and len(w) > 1 else w.lower() for i, w in enumerate(words)])


def listed(obj):
    """{ name: what its tooltip says } of the properties that may be changed. Unreal writes them in the description of the object's Python class.
    Events that others can listen to are no values, and not to be read: see editor.made_variables."""
    return {m.group(1): m.group(3).strip() for m in LINE.finditer(type(obj).__doc__ or "") if not is_event(m.group(2))}


def is_event(kind):
    it = getattr(unreal, kind.strip(), None)
    return isinstance(it, type) and issubclass(it, tuple(k for k in (getattr(unreal, "DelegateBase", None), unreal.MulticastDelegateBase) if k))


def of_engine(obj):
    """The names that every asset or actor has, whatever the project adds."""
    out = set()
    for name in ("Character", "Pawn", "Actor", "PrimaryDataAsset", "DataAsset", "MeshComponent", "PrimitiveComponent", "SceneComponent", "ActorComponent", "Object"):
        kind = getattr(unreal, name, None)
        if kind and isinstance(obj, kind):
            out.update(m.group(1) for m in LINE.finditer(kind.__doc__ or ""))
    return out


def variables(blueprint, folder):
    """The variables that a Blueprint adds, and then those of the Blueprints that it comes from, from Unreal's own text of them."""
    out = []
    for b in family(blueprint):
        out += editor.made_variables(quiet(editor.object_text, b, folder) or "")
    return list(dict.fromkeys(out))


def family(blueprint):
    """A Blueprint, and the ones that it comes from, up to the first class that is none."""
    out, registry = [], unreal.AssetRegistryHelpers.get_asset_registry()
    while isinstance(blueprint, unreal.Blueprint) and blueprint not in out and len(out) < 12:
        out.append(blueprint)
        about = next(iter(quiet(registry.get_assets_by_package_name, package_name(blueprint)) or []), None)
        said = re.search(r"'([^'.]+)", str(quiet(about.get_tag_value, "ParentClass") or "")) if about else None
        blueprint = load(said.group(1)) if said and not said.group(1).startswith("/Script/") else None
    return out


def camel(name):
    """max_walk_speed -> MaxWalkSpeed, as the editor and C++ have it, where the way back gives the same name."""
    out = "".join(p[:1].upper() + p[1:] for p in name.split("_"))
    return out if rk._snake(out) == name else name


def walk(obj, names, at, deep=0, seen=None):
    """[(address, value, tooltip)] of the plain values, for the point of a curve with what it is called, among these, and of the ones in structs,
    lists and maps, and in the objects that were made inside this asset."""
    out, inside = [], quiet(package_name, obj) if seen is None else seen[0]
    seen = seen or (inside, set())

    def one(value, address, says, deep):
        if kind_of(value):
            out.append((address, value, says))
        elif rk._is_curve(value):  # its points by their number, from the left
            for i, p in enumerate((quiet(rk.curve_points, value) or ("", []))[1][:LONGEST]):
                at = ("%.3f" % p["Time"]).rstrip("0").rstrip(".")
                out.append(("%s.%d" % (address, i), p["Value"], says or "A point of this curve", "At " + at))
        elif deep < DEEP and isinstance(value, unreal.StructBase):
            out.extend(walk(value, fields(value), address, deep + 1, seen))
        elif deep < DEEP and rk._is_list(value):  # its items by their number, as the Details panel counts them
            for i, item in enumerate(list(value)[:LONGEST]):
                one(item, "%s.%d" % (address, i), says, deep + 1)
        elif deep < DEEP and rk._is_map(value):  # its entries by what they are called
            for key in list(value.keys())[:LONGEST]:
                one(value[key], "%s.%s" % (address, re.sub(r"[^\w\-]+", "_", rk.key_text(key))), says or rk.key_text(key), deep + 1)
        elif deep < DEEP and own_object(value, inside) and value.get_path_name() not in seen[1] and len(seen[1]) < MOST:
            seen[1].add(value.get_path_name())
            out.extend(walk(value, names_in(value), address, deep + 1, seen))
    for name, says in names.items():
        one(quiet(obj.get_editor_property, rk._own_name(obj, name)), "%s.%s" % (at, camel(re.sub(r"\s", "_", name))), says, deep)
    return out


def fields(struct):
    """The names in a struct. One that was made in the editor is only a struct to Python, so its own text is asked. Unreal adds a number
    and an id to each name there: Damage_2_01A2CE4E51F17166A078914FC2DF9F51 is Damage."""
    if type(struct) is not unreal.StructBase:
        return listed(struct)
    out = {}
    for whole in keys(quiet(struct.export_text) or ""):
        short = re.sub(r"_[0-9A-F]{32}$", "", whole)
        for name in (re.sub(r"_\d+$", "", short), short, whole):
            if name not in out and quiet(lambda: (struct.get_editor_property(name), True)):
                out[name] = ""
                break
    return out


def keys(text):
    """The names at the first level of a struct's text: (Damage=2.0,Kick=(X=1.0),Says="a, b=c") has Damage, Kick and Says."""
    flat, deep = "", 0
    for piece in re.findall(r'"(?:[^"\\]|\\.)*"|[()]|[^"()]+', text):
        deep -= piece == ")"
        flat += piece if deep == 1 and piece not in "()" and piece[0] != '"' else ""
        deep += piece == "("
    return re.findall(r"(?:^|,)\s*(\w+)=", flat)


def package_name(obj):
    return obj.get_path_name().split(".")[0]


def own_object(value, inside):
    """Whether this is an object that somebody made inside the asset, like an entry of a list that asks for its class first, and not another
    asset it only names. A Blueprint's components have their own rules."""
    return bool(inside) and isinstance(value, unreal.Object) and not isinstance(value, (unreal.ActorComponent, unreal.Actor)) and quiet(package_name, value) == inside


def names_in(obj):
    """What may be changed in an object: what its class says, and what a Blueprint class added."""
    says, usual = listed(obj), of_engine(obj)
    made_by = quiet(lambda: load(obj.get_class().get_path_name().split(".")[0])) if quiet(lambda: obj.get_class().get_name().endswith("_C")) else None
    more = variables(made_by, os.path.join(gettempdir(), "review-kit")) if isinstance(made_by, unreal.Blueprint) else []
    return {n: t for n, t in dict({v: "" for v in more}, **says).items() if n not in usual}


def own_modules():
    """The names of the project's own C++ modules, from its .uproject and its plugins."""
    out, project = set(), unreal.Paths.get_project_file_path()
    for path in [project] + glob.glob(os.path.join(os.path.dirname(project), "Plugins", "**", "*.uplugin"), recursive=True):
        try:
            with open(path, encoding="utf-8-sig") as f:
                out.update(m.get("Name") for m in json.load(f).get("Modules") or [])
        except (OSError, ValueError):
            continue
    return out


def of_part(part, at):
    """What there is to tune in a component that a Blueprint added: all of the project's own, and of Unreal's the usual ones and
    whatever was set to something else than Unreal starts with."""
    kind = part.get_class()
    if isinstance(part, unreal.CharacterMovementComponent):
        return []  # it has its own list
    says, usual = listed(part), of_engine(part) - set(PLACE)
    got = walk(part, {n: t for n, t in says.items() if n not in usual}, at)
    where = kind.get_path_name()
    if not where.startswith("/Script/") or where.split("/")[2].split(".")[0] in own_modules():
        return [x for x in got if x[0][len(at) + 1:].split(".")[0].lower() not in {camel(n).lower() for n in PLACE}]
    first = quiet(unreal.get_default_object, kind)
    begins = {x[0]: kind_of(x[1]) for x in walk(first, says, at)} if first else {}
    wanted = {camel(n).lower() for n in TUNED}
    return [x for x in got if x[0][len(at) + 1:].split(".")[0].lower() in wanted or first and begins.get(x[0]) != kind_of(x[1])]


def values_of(path, folder):
    """All that may be changed in this asset."""
    asset = load(path)
    if isinstance(asset, unreal.DataTable):
        name = lambda x: re.sub(r"[^\w\-]+", "_", x)
        return [("%s.%s.%s" % (path, name(row), name(column)), value, "") for row, column, value in rk.table_values(asset) if data_kind(value)]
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
    for name, part in (quiet(rk.added_parts, asset) or {}).items() if holder is not asset else ():
        out += of_part(part, "%s.%s" % (path, re.sub(r"[^\w\-]+", "_", name)))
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

    def about(self):
        """What it is, for whoever opens the review: "Physical material", or "Weapon definition" of the project's own."""
        kinds = list(dict.fromkeys(kind_words(a) for a in map(load, self.paths) if a and not isinstance(a, unreal.Blueprint)))
        return kinds[0] if len(kinds) == 1 else ""

    def read(self, name):
        return None

    def go(self, frame, fps, values, kinds, flight=None):
        self.frame = frame

    def found(self, folder):
        got = [x for p in self.paths for x in values_of(p, folder)][:MOST]
        out = []
        for i, (address, value, says, *called) in enumerate(got):
            kind, now, *options = kind_of(value)
            out.append({"name": address, "kind": kind, "value": now, "on": kind != "text" and (len(got) <= ALL or i < READY)})  # a text is more often a name that other things go by
            out[-1].update({"help": says} if says else {}, **({"called": called[0]} if called else {}), **({"options": options[0]} if options else {}))
        return out

    def cameras(self):
        """What each player sees, or the viewport while no game runs."""
        from .game import MOST_PLAYERS, worlds
        there = [w for w in worlds() if w["screen"]][:MOST_PLAYERS]
        if len(there) > 1:
            return [{"id": slug(w["name"]), "name": w["name"], "from": SEEN[0], "on": True, "view": view_from(w["name"])} for w in there]
        asset = load(self.path)
        own = not there and not isinstance(asset, (unreal.DataAsset, unreal.DataTable, unreal.Blueprint)) and bool(quiet(small_picture, self.path))
        return ([{"id": "itself", "name": "The asset", "from": ITSELF, "on": True, "view": view_from("")}] if own else []) + [{"id": "view", "name": "Your view", "from": SEEN[1], "on": not own, "view": view_from("")}]


def small_picture(path):
    """The picture that the Content Browser shows of an asset, as Unreal keeps it in the asset's own file: b"" where it has none. Before each
    one stand its width, its height (less than 0 for a .jpg) and its length, which tells it from a texture that is a picture too."""
    file = quiet(editor.file_of_package, path)
    if not file or os.path.getsize(file) > 64 * 1024 * 1024:
        return b""
    with open(file, "rb") as f:
        raw = f.read()
    for m in re.finditer(rb"\x89PNG\r\n\x1a\n|\xff\xd8\xff", raw):
        if m.start() >= 12:
            wide, high, long = struct.unpack("<iii", raw[m.start() - 12:m.start()])
            if 0 < wide <= 2048 and 0 < abs(high) <= 2048 and 100 < long <= len(raw) - m.start():
                return raw[m.start():m.start() + long]
    return b""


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
            native = quiet(value_at, *rk._starts(asset, names))
            quiet(reach, asset, names, rk._convert(was, native), native)


def value_at(obj, names):
    for n in names:
        obj = rk._get(obj, n)
    return obj


def part_of(actor, name):
    """A property of an actor in the game, or its component with this name."""
    try:
        got = rk._get(actor, name)
    except Exception:
        got = None
    if got is not None:
        return got
    return next((c for c in actor.get_components_by_class(unreal.ActorComponent) if rk._bare(c.get_name()) == rk._bare(name)), None)


def give(obj, name, value):
    """Sets it in the game. A component may have to do something with it, like a light: its own function does that, or the word that it changed."""
    never = (unreal.PropertyAccessChangeNotifyMode.NEVER,)
    if isinstance(obj, unreal.ActorComponent):
        own = rk._own_name(obj, name)
        tell = getattr(obj, "set_" + own, None)
        try:
            tell(value)
            if kind_of(obj.get_editor_property(own)) == kind_of(value) is not None:
                return
        except Exception:  # it has none, or one that wants more
            pass
        if isinstance(obj, unreal.SceneComponent):
            never = ()
    rk._put(obj, name, value, *never)


def put(obj, path, was, new):
    name = path[0]
    now = part_of(obj, name) if isinstance(obj, unreal.Actor) else rk._get(obj, name)
    if len(path) > 1:
        put(now, path[1:], was, new)
        if not isinstance(now, unreal.Object):
            give(obj, name, now)
    elif kind_of(now) == kind_of(was):  # one that was given another value by hand or by the game keeps it
        give(obj, name, new)
