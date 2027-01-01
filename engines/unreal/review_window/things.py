# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What the window reviews besides effects: an animation frame by frame, a model, and a material with its parameters.

Each is a copy in the level that is never saved with it, and a material is tried on a copy of its own, so nothing in the
project changes before Apply. They answer to the same calls as an effect does (editor.Effect): spawn, go, read, remove.
Written from Epic's Python API reference and tested against a stand-in for the unreal module, and
in Unreal 5.8.4 without a graphics card.
"""
import math

import unreal

import review_kit_bridge as rk

from .editor import M, destroy, forward, load, look_at, playing, put_in_level, quiet, rotator, subsystem, unseen, vector
from . import fired
from review_kit_core import extend, setup as S
from review_kit_core.setup import FLAT, OWN, Problem

TURN = (36, 12)          # a model turns once in 36 frames, ten degrees each
MOST_SHOWN = 24          # parameters of a material that are ready to change; the others wait under Set up
SHAPES = (("ball", "Ball", "/Engine/BasicShapes/Sphere"), ("box", "Box", "/Engine/BasicShapes/Cube"), ("flat", "Flat", "/Engine/BasicShapes/Plane"))
APART = 1.7 * M          # between them
FROM = "placed for you"


def right_of(yaw):
    a = math.radians(yaw + 90)
    return (math.cos(a), math.sin(a), 0.0)


def view_from(center, away, side, up, front, fov):
    """A camera at a distance from something, some degrees to the side of its front and some above it, that looks at it."""
    s, u = math.radians(front + side), math.radians(up)
    eye = [center[0] + math.cos(s) * math.cos(u) * away, center[1] + math.sin(s) * math.cos(u) * away, center[2] + math.sin(u) * away]
    pitch, yaw = look_at(eye, center)
    return {"at": eye, "turn": [pitch, yaw, 0.0], "fov": fov}


def camera(id_, name, view):
    return {"id": id_, "name": name, "from": FROM, "on": True, "view": view}


class Thing:
    """One asset, by itself in the level. `more` is what was selected with it: the actor it stands in for, its size and mesh."""

    turns = True

    def __init__(self, asset_path, at, turn, more):
        self.path, self.at, self.turn, self.more = asset_path, list(at), list(turn), more
        self.asset, self.actors, self.hidden, self.middle, self.size, self.frame = None, [], None, None, 0.0, None

    # ---------- in and out of the level ----------
    def spawn(self):
        self.remove()
        self.asset = load(self.path)
        if not self.asset:
            raise Problem(f"{self.path} is not in this project any more")
        original = quiet(unreal.find_object, None, self.more["instead"]) if self.more.get("instead") else None
        try:
            self.make(original)
        except Exception:
            self.remove()
            raise
        if original and not quiet(original.is_temporarily_hidden_in_editor):
            quiet(original.set_is_temporarily_hidden_in_editor, True)  # or two of them would stand in one place
            self.hidden = original
        self.measure()

    def put(self, asset, at, turn):
        actor = put_in_level(asset, at, turn)
        if not actor:
            raise Problem(f"Unreal could not put {asset.get_name()} in the level")
        self.actors.append(actor)
        quiet(actor.set_actor_label, "Review: %s" % self.asset.get_name(), False)
        return actor

    def show(self, on):
        for a in self.actors:
            quiet(a.set_is_temporarily_hidden_in_editor, not on)

    def remove(self):
        for a in self.actors:
            destroy(a)
        if self.hidden:
            quiet(self.hidden.set_is_temporarily_hidden_in_editor, False)
        self.actors, self.hidden, self.frame = [], None, None

    def measure(self):
        """Its middle and how far it reaches from there, in centimetres."""
        middle, reach = self.actors[0].get_actor_bounds(False)
        self.middle = [middle.x, middle.y, middle.z]
        self.size = max(1.0, math.sqrt(reach.x ** 2 + reach.y ** 2 + reach.z ** 2))

    def stand_before(self, view):
        """In front of the person, all of it in sight, facing them. Returns where that is, for the setup."""
        d = forward(rotator(view["turn"][0], view["turn"][1]))
        far = max(3 * M, self.size * 3)
        self.at = [self.at[i] + view["at"][i] + d[i] * far - self.middle[i] for i in range(3)]
        self.spawn()
        return list(self.at)

    # ---------- a moment of it ----------
    def go(self, frame, fps, values, kinds, extra=None):
        if not self.actors or not all(quiet(unreal.SystemLibrary.is_valid, a) for a in self.actors):
            self.spawn()
        self.pose(frame, fps, values, kinds, extra or {})
        self.frame = frame

    def turned(self, angle):
        """Turned about the middle of it, wherever its own pivot is."""
        a = math.radians(angle)
        x, y = self.at[0] - self.middle[0], self.at[1] - self.middle[1]
        at = [self.middle[0] + x * math.cos(a) - y * math.sin(a), self.middle[1] + x * math.sin(a) + y * math.cos(a), self.at[2]]
        self.actors[0].set_actor_location_and_rotation(vector(at), rotator(self.turn[0], self.turn[1] + angle, self.turn[2]), False, True)

    # ---------- what there is to know about it ----------
    def length(self):
        return TURN

    def about(self):
        """One line for the page, and what else the setup keeps."""
        return "", {}

    def names(self, folder):
        return []

    def limits(self, name):
        """{ min, max } of a value, where the thing itself knows them."""
        return {}

    def ready(self, name, count):
        """Whether a value may be changed from the start. count: how many there are before it."""
        return True

    def read(self, name):
        return None

    def write(self, values, kinds):
        """Puts its own values into the asset, for Apply. Returns the ones that did not get in."""
        return list(values)

    def can_write(self):
        return False


class Model(Thing):
    """A static mesh, a skeletal mesh, or a Blueprint with some."""

    def make(self, original):
        actor = self.put(self.asset, self.at, self.turn)
        self.parts = list(actor.get_components_by_class(unreal.MeshComponent))
        if not self.parts:
            raise Problem(f"{self.asset.get_name()} has no model in it to look at")
        if self.more.get("scale"):
            quiet(actor.set_actor_scale3d, vector(self.more["scale"]))
        theirs = quiet(original.get_component_by_class, unreal.MeshComponent) if original else None
        for i in range(quiet(theirs.get_num_materials) or 0 if theirs else 0):  # the one in the level can wear other materials
            quiet(self.parts[0].set_material, i, theirs.get_material(i))

    def pose(self, frame, fps, values, kinds, extra):
        self.turned(360.0 * frame / max(1, self.more.get("frames") or TURN[0]))
        for c in self.parts:
            force = getattr(c, "set_forced_lod_model", None) or getattr(c, "set_forced_lod", None)
            if force:
                quiet(force, int(extra.get("lod") or 0))

    def about(self):
        lods, words = 1, []
        if isinstance(self.asset, unreal.StaticMesh):
            lib = subsystem("StaticMeshEditorSubsystem")
            nanite = quiet(lib.get_nanite_settings, self.asset)
            lods = max(1, quiet(lib.get_lod_count, self.asset) or 1)
            count = quiet(lib.get_number_verts, self.asset, 0) or 0
            words = ["{:,} vertices".format(count)] if count > 0 else []
            if nanite and quiet(nanite.get_editor_property, "enabled"):
                words, lods = words + ["Nanite"], 1  # it has no levels to choose from
        elif isinstance(self.asset, unreal.SkeletalMesh):
            lods = max(1, quiet(self.parts[0].get_num_lo_ds) or 1)
        slots = quiet(self.parts[0].get_num_materials) or 0
        words += ["%d levels of detail" % lods] if lods > 1 else []
        words += ["%d material%s" % (slots, "" if slots == 1 else "s")] if slots else []
        return ", ".join(words), {"lods": min(lods, 8)}

    def cameras(self):
        front, far = self.turn[1] + (90 if isinstance(self.asset, unreal.SkeletalMesh) else 0), self.size * 3.6
        return [
            camera("front", "Front", view_from(self.middle, far, 25, 10, front, 40.0)),
            camera("side", "Side", view_from(self.middle, far, 90, 5, front, 40.0)),
            camera("above", "Above", view_from(self.middle, far, 35, 55, front, 40.0)),
            camera("close", "Close", view_from(self.middle, self.size * 1.7, 25, 10, front, 40.0)),
        ]


class Animation(Thing):
    """An animation, montage or composite, on the character that Unreal shows it with, held on one frame."""

    turns = False

    def make(self, original):
        actor = self.put(self.asset, self.at, self.turn)  # Unreal makes the character: the animation's own preview mesh
        self.body = actor.get_component_by_class(unreal.SkeletalMeshComponent)
        if not self.body:
            raise Problem(f"{self.asset.get_name()} has no character to show it on. Open it in Unreal and choose one under Preview Mesh")
        mesh = load(self.more["mesh"]) if self.more.get("mesh") else None
        if mesh:
            quiet(self.body.set_skinned_asset_and_update, mesh, True)  # not as a property: that crashes Unreal at the next pose
        if self.more.get("scale"):
            quiet(actor.set_actor_scale3d, vector(self.more["scale"]))
        quiet(self.body.set_update_animation_in_editor, True)  # or the pose stays as it was made
        tick = getattr(unreal, "VisibilityBasedAnimTickOption", None)
        if tick:
            quiet(self.body.set_editor_property, "visibility_based_anim_tick_option", tick.ALWAYS_TICK_POSE_AND_REFRESH_BONES)
        self.body.override_animation_data(self.asset, False, False, 0.0, 0.0)
        self.hold()
        self.events, self.poses = fired.events_of(self.asset), {}
        self.effects = [fired.Fired(x, self.where, i + 1) for i, x in enumerate([x for x in self.events if x.effect][:fired.MOST])]

    # ---------- what it sets off on its way ----------
    def where(self, event, frame):
        """The place of an effect with the bones as they are on this frame, whichever frame stands in the level."""
        frame = max(0, frame)
        if frame not in self.poses:
            self.poses[frame] = fired.pose_of(self.asset, min(self.seconds(), frame / float(self.length()[1])), quiet(self.body.get_skeletal_mesh_asset))
        return fired.transform_of(event, self.poses[frame], self.body)

    def first(self, event, values=None):
        """The frame on which it comes: the first one that isn't before it."""
        now = (values or {}).get(event.name)
        return int(now) if now is not None else max(0, int(math.ceil(event.at * self.length()[1] - 0.01)))

    def remove(self):
        for x in getattr(self, "effects", []):
            x.remove()
        for x in getattr(self, "noises", []):
            quiet(x.stop)
        self.noises = []
        Thing.remove(self)

    def show(self, on):
        Thing.show(self, on)
        for x in self.effects if self.actors else []:
            x.show(on and self.frame is not None and self.frame >= x.first)

    @property
    def asleep(self):
        return next((x.asleep for x in getattr(self, "effects", []) if x.asleep), None)

    @property
    def counted(self):
        """What its effects are made of on each frame of the animation."""
        out = {}
        for x in getattr(self, "effects", []):
            for f, parts in x.counted.items():
                out.setdefault(str(int(f) + x.first), {}).update({"%s: %s" % (x.event.name[len(fired.NAME):], name): n for name, n in parts.items()})
        return out

    def passes(self, before, frame, values):
        """Its sounds between two frames, as it plays."""
        for x in self.events:
            if x.sound and before < self.first(x, values) <= frame:
                fired.hear(x, self.noises)

    def names(self, folder):
        return [x.name for x in self.events if x.whole]

    def read(self, name):
        event = next((x for x in self.events if x.whole and x.name == name), None)
        return ("int", self.first(event)) if event else None

    def limits(self, name):
        return {"min": 0, "max": self.length()[0] - 1, "help": "The frame that it comes on"}

    def ready(self, name, count):
        return count < 8 and any(x.name == name and (x.effect or x.sound) for x in self.events)

    def can_write(self):
        return bool(self.events)

    def write(self, values, kinds):
        changed = {x: int(values[x.name]) for x in self.events if x.whole and x.name in values and int(values[x.name]) != self.first(x)}
        left = fired.move(self.asset, {x: frame / float(self.length()[1]) for x, frame in changed.items()}) if changed else []
        self.events = fired.events_of(self.asset)
        self.remove()  # made again from the asset as it is now
        return left

    def seconds(self):
        return max(0.001, float(self.asset.get_play_length()))

    def length(self):
        """Every frame it was made with, the last one included."""
        inside = fired.parts_of(self.asset)
        if inside and isinstance(inside[0][0], unreal.AnimSequence):  # a montage goes by the frames of what is in it
            fps = Animation.frames_of(inside[0][0])[1]
            return max(1, int(round(self.seconds() * fps))) + 1, fps
        return Animation.frames_of(self.asset)

    @staticmethod
    def frames_of(asset):
        seconds = max(0.001, float(asset.get_play_length()))
        lib = getattr(unreal, "AnimationLibrary", None)
        count, keys = (quiet(lib.get_num_frames, asset), quiet(lib.get_num_keys, asset)) if lib else (None, None)
        if count and count == keys:  # older ones counted the poses, one more than the steps between them
            count -= 1
        count = max(1, int(count or round(seconds * 30)))
        return count + 1, max(1, min(240, int(round(count / seconds))))

    def hold(self):
        """It plays on in the editor, whatever override_animation_data() is told: a slow one would be frames further by the picture."""
        quiet(self.body.set_play_rate, 0.0)
        quiet(self.body.stop)

    def pose(self, frame, fps, values, kinds, extra):
        self.hold()
        self.body.set_position(min(self.seconds(), frame / float(fps)), False)  # Unreal sets off nothing by it
        for x in self.effects:
            quiet(x.on_frame, frame, fps, self.first(x.event, values))

    def about(self):
        frames, fps = self.length()
        effects, sounds = sum(bool(x.effect) for x in self.events), sum(x.sound for x in self.events)
        words = ["%d %s%s" % (n, what, "" if n == 1 else "s") for n, what in ((effects, "effect"), (sounds, "sound"), (len(self.events) - effects - sounds, "other moment")) if n]
        return ", ".join(["%.2f s, %d frames at %d a second" % (self.seconds(), frames, fps)] + words), {"sounds": bool(sounds), "moments": [{"t": round((self.first(x) + 0.5) / fps, 4), "label": x.label} for x in self.events]}

    def cameras(self):
        front, far = self.turn[1] + 90, self.size * 3.4  # Unreal's characters look along their own right
        return [
            camera("front", "Front", view_from(self.middle, far, 0, 4, front, 45.0)),
            camera("side", "Side", view_from(self.middle, far, 90, 4, front, 45.0)),
            camera("angle", "Angle", view_from(self.middle, far, 40, 15, front, 45.0)),
            camera("above", "Above", view_from(self.middle, far, 0, 70, front, 45.0)),
        ]


# ---------- materials ----------

def _library():
    return unreal.MaterialEditingLibrary


def weight_of(asset):
    """{ instructions, samplers } of the program that draws each of its pixels, as the material's own editor says it."""
    got = quiet(_library().get_statistics, asset)
    return {k: quiet(got.get_editor_property, name) or 0 for k, name in (("instructions", "num_pixel_shader_instructions"), ("samplers", "num_samplers"))} if got else {}


def largest_texture(material):
    """(wide, high, name) of the largest picture that a material uses: what the others lie on as well, as most of them share their places."""
    lib = _library()
    ask = getattr(lib, "get_material_used_textures", None) or getattr(lib, "get_used_textures", None)
    all_ = [(quiet(t.blueprint_get_size_x) or 0, quiet(t.blueprint_get_size_y) or 0, t.get_name()) for t in (quiet(ask, material) or [] if ask and material else []) if isinstance(t, unreal.Texture2D)]
    got = max(all_, key=lambda x: x[0] * x[1], default=(0, 0, ""))
    return list(got) if min(got[:2]) > 0 else None


def _is_instance(asset):
    return isinstance(asset, unreal.MaterialInstanceConstant)


def material_value(asset, name, kind=None):
    """What a parameter holds in a material or an instance of one: a number, or a LinearColor."""
    lib, one = _library(), "instance" if _is_instance(asset) else "default"
    for k in [kind] if kind else ["scalar", "vector"]:
        if name in [str(n) for n in quiet(getattr(lib, "get_%s_parameter_names" % k), asset) or []]:
            return k, quiet(getattr(lib, "get_material_%s_%s_parameter_value" % (one, k)), asset, name)
    return None, None


class Material(Thing):
    """A material on a ball, a box and a flat sheet. Its values are tried on a copy that is in memory only."""

    def make(self, original):
        base = quiet(self.asset.get_base_material)
        domain = quiet(base.get_editor_property, "material_domain") if base else None
        if domain is not None and domain != unreal.MaterialDomain.MD_SURFACE:
            raise Problem(f"{self.asset.get_name()} is not made for surfaces, so it can't be shown on a ball. Review it where it is used")
        across, self.copies = right_of(self.turn[1]), []
        for i, (_, _, shape) in enumerate(SHAPES):
            mesh = load(shape)
            if not mesh:
                raise Problem("Unreal's own basic shapes are not here to show it on")
            at = [self.at[k] + across[k] * APART * i for k in range(3)]
            actor = self.put(mesh, at, self.standing(i, 0))
            part = actor.get_component_by_class(unreal.StaticMeshComponent)
            self.copies.append(part.create_dynamic_material_instance(0, self.asset))

    def standing(self, i, angle):
        yaw = self.turn[1] + angle
        return [-90.0, self.turn[1] + 25 * math.sin(math.radians(angle)), 0.0] if SHAPES[i][0] == "flat" else [0.0, yaw, 0.0]

    def pose(self, frame, fps, values, kinds, extra):
        angle = 360.0 * frame / max(1, self.more.get("frames") or TURN[0])
        for i, a in enumerate(self.actors):
            a.set_actor_location_and_rotation(a.get_actor_location(), rotator(*self.standing(i, angle)), False, True)
        for name, value in values.items():
            if name.startswith(OWN["material"]):
                self.set_on_copies(name[len(OWN["material"]):], kinds[name], value)

    def ready(self, name, count):
        return count < MOST_SHOWN

    def set_on_copies(self, name, kind, value):
        for c in self.copies:
            if kind == "float":
                c.set_scalar_parameter_value(name, float(value))
            else:
                c.set_vector_parameter_value(name, self.color(name, kind, value))

    def color(self, name, kind, value):
        """With the fourth number it has today: the page shows three, and some materials use it."""
        was = material_value(self.asset, name, "vector")[1]
        if kind == "color":
            r, g, b = (rk._to_linear(int(value[i:i + 2], 16) / 255.0) for i in (1, 3, 5))
        else:
            r, g, b = (float(x) for x in value)
        return unreal.LinearColor(r, g, b, was.a if was else 1.0)

    def names(self, folder):
        """The parameters this instance changes itself first: those are the ones somebody works with."""
        lib, own, rest = _library(), [], []
        mine = set()
        for prop in ("scalar_parameter_values", "vector_parameter_values") if _is_instance(self.asset) else ():
            for p in quiet(self.asset.get_editor_property, prop) or []:
                info = quiet(p.get_editor_property, "parameter_info")
                mine.add(str(quiet(info.get_editor_property, "name")) if info else "")
        for f in (lib.get_scalar_parameter_names, lib.get_vector_parameter_names):
            for n in quiet(f, self.asset) or []:
                (own if str(n) in mine else rest).append(OWN["material"] + str(n))
        return own + rest

    def read(self, name):
        kind, v = material_value(self.asset, name[len(OWN["material"]):])
        if v is None:
            return None
        if kind == "scalar":
            return "float", float(v)
        if all(0.0 <= x <= 1.0 for x in (v.r, v.g, v.b)):
            return "color", rk._hex(v)
        return "vec3", [v.r, v.g, v.b]  # brighter than a color on a page can be

    def can_write(self):
        return _is_instance(self.asset)

    def write(self, values, kinds):
        """Into the instance. Asked again afterwards, because Unreal's own answer to these calls can't be trusted."""
        lib, left = _library(), []
        quiet(self.asset.modify, True)  # so that undo takes them back
        for full, value in values.items():
            name, kind = full[len(OWN["material"]):], kinds[full]
            k, new = ("scalar", float(value)) if kind == "float" else ("vector", self.color(name, kind, value))
            quiet(getattr(lib, "set_material_instance_%s_parameter_value" % k), self.asset, name, new)
            now = material_value(self.asset, name, k)[1]
            same = now is not None and (abs(now - new) < 1e-4 * max(1.0, abs(new)) if k == "scalar" else all(abs(getattr(now, x) - getattr(new, x)) < 1e-3 * max(1.0, abs(getattr(new, x))) for x in "rgb"))
            if not same:
                left.append(full)
        quiet(lib.update_material_instance, self.asset)
        return left

    def about(self):
        parent = quiet(self.asset.get_editor_property, "parent") if _is_instance(self.asset) else None
        w = weight_of(self.asset)
        words = ["An instance of %s" % parent.get_name()] if parent else []
        words += ["{:,} shader instructions, {} texture samplers".format(w["instructions"], w["samplers"])] if w.get("instructions") else []
        return ", ".join(words), {}

    def measure(self):
        self.middle, self.size = list(self.at), 87.0

    def cameras(self):
        across, out = right_of(self.turn[1]), []
        for i, (id_, name, _) in enumerate(SHAPES):
            out.append(camera(id_, name, view_from([self.at[k] + across[k] * APART * i for k in range(3)], 3.4 * M, 0, 8 if id_ != "box" else 22, self.turn[1], 32.0)))
        return out + [camera("close", "Close", view_from(self.at, 1.1 * M, 30, 12, self.turn[1], 40.0))]


class Own(Thing):
    """What an extension of the studio puts in the level by itself (review_kit_core/extend.py): this only looks after it."""

    def __init__(self, item, path, at, turn, more):
        super().__init__(path, at, turn, more)
        self.item, self.do = item, item.do

    def make(self, original):
        with unseen():
            got = extend.call(self.item, self.do.build, self.path, vector(self.at), rotator(*self.turn))
        self.actors = [a for a in (got if isinstance(got, (list, tuple, unreal.Array)) else [got]) if isinstance(a, unreal.Actor)]
        if not self.actors:
            raise Problem("Your studio's extension %s put nothing in the level." % self.item.title)

    def measure(self):
        """The middle of all of them."""
        low, high = [1e30] * 3, [-1e30] * 3
        for a in self.actors:
            middle, reach = a.get_actor_bounds(False)
            for i, (m, r) in enumerate(((middle.x, reach.x), (middle.y, reach.y), (middle.z, reach.z))):
                low[i], high[i] = min(low[i], m - r), max(high[i], m + r)
        self.middle = [(a + b) / 2 for a, b in zip(low, high)]
        self.size = max(1.0, math.sqrt(sum(((b - a) / 2) ** 2 for a, b in zip(low, high))))

    def length(self):
        whole = lambda name, usual: max(1, min(600, int(getattr(self.do, name, usual))))
        return whole("frames", 60), min(240, whole("fps", 60))

    def pose(self, frame, fps, values, kinds, extra):
        if hasattr(self.do, "step") and not self.item.off:
            extend.call(self.item, self.do.step, self.actors, frame, frame / float(fps), {S.short(n): v for n, v in values.items()})

    def cameras(self):
        far = self.size * 3.6
        return [camera(id_, name, view_from(self.middle, away, side, up, self.turn[1], 40.0)) for id_, name, away, side, up in
                (("front", "Front", far, 25, 10), ("side", "Side", far, 90, 5), ("above", "Above", far, 35, 55), ("close", "Close", self.size * 1.7, 25, 10))]


KINDS = {"model": Model, "animation": Animation, "material": Material}  # and those in flats.py and screens.py, which add them


# ---------- what is selected ----------

def of_actor(actor):
    """(source, asset, what to know about it) for a model or an animated character in the level, or None."""
    if isinstance(actor, unreal.StaticMeshActor):
        part = actor.get_component_by_class(unreal.StaticMeshComponent)
        mesh = quiet(part.get_editor_property, "static_mesh") if part else None
        source, asset, more = "model", mesh, {}
    elif isinstance(actor, unreal.SkeletalMeshActor):
        part = actor.get_component_by_class(unreal.SkeletalMeshComponent)
        mesh = quiet(part.get_skeletal_mesh_asset) if part else None
        data = quiet(part.get_editor_property, "animation_data") if part else None
        plays = quiet(data.get_editor_property, "anim_to_play") if data else None
        source, asset, more = ("animation", plays, {"mesh": mesh.get_path_name().split(".")[0]} if mesh else {}) if plays else ("model", mesh, {})
    else:  # a Blueprint in the level with a model in it, and no effect: selection() looks for those first
        made_by = actor.get_class().get_path_name()
        has = list(actor.get_components_by_class(unreal.MeshComponent) or [])
        source, asset, more = "model", load(made_by.split(".")[0]) if has and made_by.endswith("_C") else next(filter(None, map(mesh_of, has)), None), {}
    if not asset:
        return None
    size = actor.get_actor_scale3d()
    return source, asset, dict(more, instead=actor.get_path_name(), scale=[size.x, size.y, size.z])


def mesh_of(part):
    """The model that a component shows, for an actor whose class is written in C++."""
    return quiet(part.get_skeletal_mesh_asset) if isinstance(part, unreal.SkeletalMeshComponent) else quiet(part.get_editor_property, "static_mesh") if isinstance(part, unreal.StaticMeshComponent) else None


def seen(part):
    """Whether there is something to look at in this component. A character's is empty until a Blueprint gives it a model."""
    return bool(mesh_of(part)) or not isinstance(part, (unreal.StaticMeshComponent, unreal.SkeletalMeshComponent))


def of_kind(kind):
    """The source for a class of assets, or None."""
    is_ = lambda *names: issubclass(kind, names)
    if is_(unreal.StaticMesh, unreal.SkeletalMesh):
        return "model"
    if is_(unreal.AnimSequenceBase):
        return "animation"
    if is_(unreal.MaterialInterface):
        return "material"
    if is_(unreal.SoundBase):
        return "sound"
    if is_(unreal.Texture2D):
        return "picture"
    if is_(unreal.WidgetBlueprint):
        return "screen"
    if is_(unreal.NiagaraSystem, unreal.Blueprint):
        return "effect"
    if is_(unreal.LevelSequence):
        return "sequence"
    if is_(unreal.World):
        return None  # the level is reviewed when it is open
    return "data" if is_(unreal.Object) else None  # data assets and tables, and whatever else there is, also of a class that only the project has


def facing(source, kind, yaw):
    """How it has to be turned to look at a person who looks along `yaw`."""
    if source in FLAT + ("screen",):
        return 0.0
    towards = yaw + 180
    return towards - 90 if source == "animation" or issubclass(kind, unreal.SkeletalMesh) else towards


def blueprint_source(asset):
    """A Blueprint is reviewed for its effects, or as a model when it has none, or for its values when there is nothing to see. Only a copy in the level can tell."""
    if not quiet(lambda: isinstance(unreal.get_default_object(asset.generated_class()), unreal.Actor)):
        return "data"  # an ability, an effect on a character, an animation's logic: there is nothing to put in a level
    actor = put_in_level(asset, (0, 0, 0), (0, 0)) if playing() else quiet(put_in_level, asset, (0, 0, 0), (0, 0))
    if not actor:
        return "data"
    try:
        return "effect" if actor.get_components_by_class(unreal.NiagaraComponent) else "model" if any(map(seen, actor.get_components_by_class(unreal.MeshComponent))) else "data"
    finally:
        destroy(actor)
