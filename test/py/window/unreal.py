"""A stand-in for Unreal's `unreal` module, enough for the review window (engines/unreal/ReviewWindow).

It keeps a level, a running game with a server and clients, Niagara effects that move by the frame, and a browser that is a
real page in the test (test/unreal-window.test.mjs). Pictures are files that say in words what a camera saw, so a test can
read which frame, camera, world and values a picture shows. Names and order of arguments follow Epic's Python reference.
"""
import json

import os
import re
import shutil
import sys
import time

LOG, WORLDS, OBJECTS, TICKS, ASSETS = [], [], [], [], {}
STATE = {"answers": [], "asked": [], "transactions": [], "checked_out": [], "others": {}, "selected_actors": [], "selected_assets": [], "pilot": None, "play": None, "opened": [], "dirty": set(), "t3d": True, "modified": [], "refused": [], "held": [], "no_viewport": False,
         "provider": "Perforce", "depot": None, "added": [], "submitted": [], "mine": set(), "offline": False, "rules": {}}
PROJECT = os.environ.get("RK_PROJECT", "/tmp/rk-project")


class EnumBase:
    pass


def enum(name, *values):
    cls = type(name, (EnumBase,), {})
    for i, v in enumerate(values):
        one = cls()
        one.name, one.value = v, i
        setattr(cls, v, one)
    return cls


AppMsgType = enum("AppMsgType", "OK", "YES_NO")
AppReturnType = enum("AppReturnType", "OK", "YES", "NO")
MultiBlockType = enum("MultiBlockType", "MENU_ENTRY", "TOOL_BAR_BUTTON")
ToolMenuStringCommandType = enum("ToolMenuStringCommandType", "PYTHON")
TextureRenderTargetFormat = enum("TextureRenderTargetFormat", "RTF_RGBA8")
SceneCaptureSource = enum("SceneCaptureSource", "SCS_FINAL_COLOR_LDR")
DesiredImageFormat = enum("DesiredImageFormat", "JPG", "PNG")
PropertyAccessChangeNotifyMode = enum("PropertyAccessChangeNotifyMode", "DEFAULT", "NEVER", "ALWAYS")
MovieScenePositionType = enum("MovieScenePositionType", "FRAME")
UpdatePositionMethod = enum("UpdatePositionMethod", "SCRUB")
VisibilityBasedAnimTickOption = enum("VisibilityBasedAnimTickOption", "ALWAYS_TICK_POSE_AND_REFRESH_BONES")
MaterialDomain = enum("MaterialDomain", "MD_SURFACE", "MD_UI")


class Name(str):
    pass


class Text(str):
    pass


class LinearColor:
    def __init__(self, r=0.0, g=0.0, b=0.0, a=0.0):
        self.r, self.g, self.b, self.a = r, g, b, a


class Color(LinearColor):
    pass


class Vector:
    def __init__(self, x=0.0, y=0.0, z=0.0):
        self.x, self.y, self.z = x, y, z

    def list(self):
        return [round(self.x, 3), round(self.y, 3), round(self.z, 3)]

    def to_tuple(self):
        return (self.x, self.y, self.z)


class Rotator:
    def __init__(self, roll=0.0, pitch=0.0, yaw=0.0):
        self.roll, self.pitch, self.yaw = roll, pitch, yaw


class FrameNumber:
    def __init__(self, value=0):
        self.value = value


class FrameTime:
    def __init__(self, frame_number=None, sub_frame=0.0):
        self.frame_number = frame_number


class MovieSceneSequencePlaybackParams:
    pass


class Object:
    count, can = 0, ()  # can: properties it has besides the ones in props

    def __init__(self, outer=None, name=None):
        Object.count += 1
        self.outer, self.name_, self.dead, self.props = outer, name or "%s_%d" % (type(self).__name__, Object.count), False, {}
        OBJECTS.append(self)

    def __deepcopy__(self, memo):
        return self  # a list or a struct that is copied still names the same object

    def get_name(self):
        return self.name_

    def get_path_name(self):
        return "%s.%s" % (self.outer.get_path_name(), self.name_) if self.outer else "/Temp/%s.%s" % (self.name_, self.name_)

    def get_outer(self):
        return self.outer

    def get_class(self):
        return self

    def get_outermost(self):
        return Package("/Game/__ExternalActors__/" + self.get_name())

    def get_world(self):
        o = self
        while o and not isinstance(o, World):
            o = o.outer
        return o

    def get_editor_property(self, name):
        if name not in self.props:
            raise Exception("%s: no property %s" % (type(self).__name__, name))
        if isinstance(self.props[name], DelegateBase):
            self.props[name]._given()
        return self.props[name]

    def set_editor_property(self, name, value, notify_mode=None):
        if name not in self.props and name not in self.can:
            raise Exception("%s: Failed to find property '%s'" % (type(self).__name__, name))
        self.props[name] = value
        if notify_mode is not PropertyAccessChangeNotifyMode.NEVER and isinstance(self, Asset):
            STATE["dirty"].add(self.path)

    def call_method(self, name, args=(), kwargs=None):
        raise Exception("no such function")

    def modify(self, always_mark_dirty=True):
        STATE["modified"].append(self.get_name())
        return True


class World(Object):
    def __init__(self, name, kind="editor"):
        super().__init__(None, name)
        self.kind, self.time, self.dilation, self.effects, self.actors = kind, 0.0, 1.0, [], []
        self.sent, self.mail = 1.0, []
        self.settings = WorldSettings(self)
        self.camera = PlayerCameraManager(self)
        if kind not in ("editor", "server"):
            self.player = PlayerController(self)
            self.player.pawn = Pawn(self)

    def get_world_settings(self):
        return self.settings

    def tick(self, real):
        low, high = self.settings.props["min_undilated_frame_time"], self.settings.props["max_undilated_frame_time"]
        assert low <= high
        step = max(low * self.dilation, min(high * self.dilation, real * self.dilation))
        self.time += step
        # the speed of a server goes to its clients, two turns later
        if self.kind == "server" and self.dilation != self.sent:
            self.sent = self.dilation
            for w in WORLDS:
                w.mail.append([2, self.dilation])
        for letter in self.mail:
            letter[0] -= 1
            if letter[0] <= 0:
                self.dilation = letter[1]
        self.mail = [x for x in self.mail if x[0] > 0]
        for c in self.effects:
            c.world_tick(step)
        for a in self.actors:
            for c in a.parts:
                if isinstance(c, SkeletalMeshComponent):
                    c.world_tick(step)
        return step


class WorldSettings(Object):
    def __init__(self, world):
        super().__init__(world, "WorldSettings")
        self.props = {"min_undilated_frame_time": 0.0005, "max_undilated_frame_time": 0.4}


# ---------- assets ----------

class ActorComponent(Object):
    """
    **Editor Properties:** (see get_editor_property/set_editor_property)

    - ``auto_activate`` (bool):  [Read-Write] Whether the component is activated by default or must be explicitly activated.
    """

    def deactivate(self):
        self.fades = getattr(self, "age", 0.0)

    def is_active(self):
        return True


class SubobjectDataBlueprintFunctionLibrary:
    """Here the data of a component is ( name, the component, which Blueprint it is of: "own", "parent" or "native" )"""
    @staticmethod
    def get_data(data_handle):
        return data_handle

    @staticmethod
    def is_component(data):
        return data[1] is not None

    @staticmethod
    def is_native_component(data):
        return data[2] == "native"

    @staticmethod
    def is_inherited_component(data):
        return data[2] != "own"

    @staticmethod
    def get_variable_name(data):
        return data[0]

    @staticmethod
    def get_object_for_blueprint(data, blueprint):
        return data[1]


class SubobjectDataSubsystem:
    def k2_gather_subobject_data_for_blueprint(self, context):
        return [(context.get_name(), None, "own")] + list(context.added)

    def k2_gather_subobject_data_for_instance(self, context):
        return [context]

    def add_new_subobject(self, params):
        params.parent_handle.parts.append(params.new_class(params.parent_handle))
        return params, ""


class AddNewSubobjectParams:
    def __init__(self, parent_handle=None, new_class=None, blueprint_context=None):
        self.parent_handle, self.new_class = parent_handle, new_class


def get_engine_subsystem(cls):
    return cls()


class Asset(Object):
    def __init__(self, path):
        super().__init__(None, path.rsplit("/", 1)[-1])
        self.path = path
        ASSETS[path] = self

    def get_path_name(self):
        return "%s.%s" % (self.path, self.name_)

    def get_class(self):
        return _Kind(type(self).__name__)


class _Kind:
    """The class of an asset that no Blueprint made."""

    def __init__(self, name):
        self.name = name

    def get_name(self):
        return self.name

    def get_path_name(self):
        return "/Script/Studio." + self.name


class CollectionShareType:
    LOCAL, PRIVATE, SHARED = 1, 2, 3


class AssetTagsSubsystem:
    """Unreal's collections: STATE["collections"] has them, { name: [the kind, { the assets }] }."""

    def collection_exists(self, name):
        return name in STATE.setdefault("collections", {})

    def create_collection(self, name, share_type):
        assert not set(name) & set('\\/:*?"<>|, .&!~@#(){}[]=;^%$`'), "Unreal takes no such name"
        STATE.setdefault("collections", {})[name] = [share_type, set()]
        return True

    def get_assets_in_collection(self, name):
        return Array([AssetData(ASSETS[p]) for p in sorted(STATE["collections"][name][1])])

    def add_asset_data_to_collection(self, name, asset_data):
        STATE["collections"][name][1].add(asset_data.package_name)
        return True

    def remove_asset_data_from_collection(self, name, asset_data):
        STATE["collections"][name][1].discard(asset_data.package_name)
        return True


class AssetData:
    """What Unreal knows of an asset without loading it. get_asset() loads it: STATE["loaded"] counts that."""

    def __init__(self, asset):
        self._asset = asset
        self.package_name, self.asset_name = asset.path, asset.name_
        self.asset_class_path = TopLevelAssetPath("/Script/Engine", type(asset).__name__)

    def is_valid(self):
        return True

    def get_tag_value(self, tag_name):
        made = getattr(self._asset, "parent_class", None)  # of a Blueprint: what it was made from
        if made and tag_name == "ParentClass" and not str(made).startswith("/Script/"):  # another Blueprint, by its address
            return "/Script/Engine.BlueprintGeneratedClass'%s.%s_C'" % (made, str(made).rsplit("/", 1)[-1])
        return "/Script/CoreUObject.Class'%s'" % made if made and tag_name == "ParentClass" else None

    def get_asset(self):
        STATE["loaded"] = STATE.get("loaded", 0) + 1
        return self._asset


class TopLevelAssetPath:
    def __init__(self, package_name, asset_name):
        self.package_name, self.asset_name = package_name, asset_name


class NiagaraSystem(Asset):
    logic = ""  # its text, where a test needs more of it than its values

    def __init__(self, path, users):
        super().__init__(path)
        self.users = users  # { "User.Width": 3.0 }


class Blueprint(Asset):
    cls, added, no_actor = None, (), False  # own: which of its values it adds itself, where it comes from another Blueprint
    # no_actor: it is made from something that never stands in a level

    def generated_class(self):
        return self.cls or Class(self, {}, None)

    def has(self, props, moves=None):
        self.cls = Class(self, props, moves)
        return self


class _Mesh(Asset):
    def __init__(self, path, lods=1, verts=24, nanite=False, middle=(0, 0, 50), reach=(50, 50, 50)):
        super().__init__(path)
        self.lods, self.verts, self.nanite, self.middle, self.reach = lods, verts, nanite, middle, reach


class StaticMesh(_Mesh):
    laid = ()  # [(slot, material, [(four points, four places)])]: its parts, made of four-cornered faces

    def get_num_triangles(self, lod_index):
        return self.verts // 2

    def get_num_sections(self, lod):
        return len(self.laid)

    def get_editor_property(self, name):
        if name == "static_materials":
            out = []
            for slot, material, _ in self.laid:
                o = Object()
                o.props.update(material_slot_name=Name(slot), material_interface=material)
                out.append(o)
            return out
        return super().get_editor_property(name)


class ProceduralMeshLibrary:
    @staticmethod
    def get_section_from_static_mesh(mesh, lod_index, section_index):
        faces = mesh.laid[section_index][2]
        points, places = [Vector(*p) for f in faces for p in f[0]], [Vector2D(*uv) for f in faces for uv in f[1]]
        return points, [4 * n + i for n in range(len(faces)) for i in (0, 1, 2, 0, 2, 3)], [Vector(0, 0, 1)] * len(points), places, []


class SkeletalMesh(_Mesh):
    pass


class AnimationAsset(Asset):
    def get_play_length(self):
        return self.seconds


class AnimSequenceBase(AnimationAsset):
    def __init__(self, path, mesh, frames=30, seconds=1.0):
        super().__init__(path)
        self.mesh, self.frames, self.seconds, self.tracks = mesh, frames, seconds, {"1": []}


class AnimSequence(AnimSequenceBase):
    pass


class AnimNotifyEvent:
    """A copy of one, as the library gives them: when it comes is asked of the library, and what it does is the object."""

    def __init__(self, does=None, at=0.0, long=0.0, chance=1.0):
        self.does, self.at, self.long, self.chance = does, at, long, chance

    def get_editor_property(self, name):
        if name in ("duration", "notifies"):
            raise Exception("Property is protected and cannot be read")
        lasts = isinstance(self.does, AnimNotifyState)
        return {"notify": None if lasts else self.does, "notify_state_class": self.does if lasts else None, "notify_name": Name(type(self.does).__name__.split("_")[-1]),
                "notify_trigger_chance": self.chance, "trigger_weight_threshold": 0.00001, "montage_tick_type": 0, "notify_filter_type": 0, "notify_filter_lod": 0,
                "trigger_on_dedicated_server": True, "trigger_on_follower": False, "can_be_filtered_via_request": True}[name]


class AnimNotify(Object):
    def get_notify_name(self):
        of = self.props.get("template") or self.props.get("sound")
        return of.get_name() if of else type(self).__name__.split("_")[-1]


class AnimNotifyState(AnimNotify):
    pass


class AnimNotify_PlayNiagaraEffect(AnimNotify):
    def __init__(self, outer=None):
        super().__init__(outer)
        self.props.update(template=None, socket_name=Name("None"), attached=True, absolute_scale=False, location_offset=Vector(0, 0, 0), rotation_offset=Rotator(), scale=Vector(1, 1, 1))


class AnimNotify_PlaySound(AnimNotify):
    def __init__(self, outer=None):
        super().__init__(outer)
        self.props.update(sound=None, volume_multiplier=1.0, pitch_multiplier=1.0)


class AnimNotifyState_TimedNiagaraEffect(AnimNotifyState):
    def __init__(self, outer=None):
        super().__init__(outer)
        self.props.update(template=None, socket_name=Name("None"), destroy_at_end=False, location_offset=Vector(0, 0, 0), rotation_offset=Rotator(), scale=Vector(1, 1, 1))


class AnimMontage(AnimSequenceBase):
    """parts: [(animation, when it starts, from which second, until which, how fast)]"""

    def __init__(self, path, mesh, parts, frames=60, seconds=2.0):
        super().__init__(path, mesh, frames, seconds)
        self.parts = parts

    def get_editor_property(self, name):
        if name != "slot_anim_tracks":
            return super().get_editor_property(name)
        keys = ("anim_reference", "start_pos", "anim_start_time", "anim_end_time", "anim_play_rate")
        return Array([StructBase(anim_track=StructBase(anim_segments=Array([StructBase(**dict(zip(keys, x))) for x in self.parts])))])


class AnimPoseEvaluationOptions(Object):
    can = ("optional_skeletal_mesh",)


class AnimPoseSpaces:
    LOCAL, WORLD = 0, 1


class RelativeTransformSpace:
    RTS_PARENT_BONE_SPACE = 3


class AnimPoseExtensions:
    """A hand goes ten centimetres a second, as the one in the level does."""

    @staticmethod
    def get_anim_pose_at_time(animation_sequence_base, time, evaluation_options):
        assert isinstance(animation_sequence_base, AnimSequence), "5.8.4 crashes on a montage"
        assert 0 <= time <= animation_sequence_base.seconds
        return time

    @staticmethod
    def get_bone_pose(pose, bone_name, space=AnimPoseSpaces.LOCAL):
        assert space == AnimPoseSpaces.WORLD
        return Transform(Vector(pose * 10, 0, 100 if "hand" in str(bone_name) else 0))


class AnimationLibrary:
    @staticmethod
    def get_animation_notify_track_names(animation_sequence_base):
        return Array([Name(n) for n in animation_sequence_base.tracks])

    @staticmethod
    def get_animation_notify_events_for_track(animation_sequence_base, notify_track_name):
        if animation_sequence_base.path in STATE.get("undone", ()):  # as in 5.8.4, until a track changes
            return Array([])
        return Array([AnimNotifyEvent(e.does, e.at, e.long, e.chance) for e in animation_sequence_base.tracks[str(notify_track_name)]])

    @staticmethod
    def get_animation_notify_events(animation_sequence_base):
        return Array(sorted((AnimNotifyEvent(e.does, e.at, e.long, e.chance) for there in animation_sequence_base.tracks.values() for e in there), key=lambda e: e.at))

    @staticmethod
    def add_animation_notify_track(animation_sequence_base, notify_track_name, track_color=None):
        assert str(notify_track_name) not in animation_sequence_base.tracks
        animation_sequence_base.tracks[str(notify_track_name)] = []
        STATE["undone"] = ()

    @staticmethod
    def remove_animation_notify_track(animation_sequence_base, notify_track_name):
        del animation_sequence_base.tracks[str(notify_track_name)]

    @staticmethod
    def get_anim_notify_event_trigger_time(notify_event):
        return notify_event.at

    @staticmethod
    def get_anim_notify_event_duration(notify_event):
        return notify_event.long

    @staticmethod
    def remove_animation_notify_events_by_track(animation_sequence_base, notify_track_name):
        STATE["dirty"].add(animation_sequence_base.path)
        there, animation_sequence_base.tracks[str(notify_track_name)] = animation_sequence_base.tracks[str(notify_track_name)], []
        return len(there)

    @staticmethod
    def add_animation_notify_event_from_source(animation_sequence_base, start_time, notify_event, notify_track_name):
        assert not isinstance(notify_event.does, AnimNotifyState)
        animation_sequence_base.tracks[str(notify_track_name)].append(AnimNotifyEvent(notify_event.does, start_time, 0.0, notify_event.chance))
        return notify_event.does

    @staticmethod
    def add_animation_notify_state_event_object(animation_sequence_base, start_time, duration, notify_state, notify_track_name):
        animation_sequence_base.tracks[str(notify_track_name)].append(AnimNotifyEvent(notify_state, start_time, duration))

    @staticmethod
    def get_num_frames(animation_sequence_base):
        return animation_sequence_base.frames

    @staticmethod
    def get_num_keys(animation_sequence_base):
        return animation_sequence_base.frames + 1


class MaterialInterface(Asset):
    def get_base_material(self):
        m = self
        while isinstance(m, MaterialInstanceConstant):
            m = m.props["parent"]
        return m


class MaterialFunction(Asset):
    pass


class Material(MaterialInterface):
    def __init__(self, path, users, domain=None):
        super().__init__(path)
        self.users, self.props = users, {"material_domain": domain or MaterialDomain.MD_SURFACE}


class ParameterValue(Object):
    def __init__(self, name):
        super().__init__()
        info = Object()
        info.props["name"] = Name(name)
        self.props["parameter_info"] = info


class MaterialInstanceConstant(MaterialInterface):
    def __init__(self, path, parent, users):
        super().__init__(path)
        self.users = users
        self.props = {"parent": parent, "scalar_parameter_values": [ParameterValue(n) for n, v in users.items() if isinstance(v, float)], "vector_parameter_values": [ParameterValue(n) for n, v in users.items() if not isinstance(v, float)]}


class MaterialInstanceDynamic(Object):
    def __init__(self, outer, parent):
        super().__init__(outer)
        self.parent, self.users = parent, {}

    def set_scalar_parameter_value(self, parameter_name, value):
        assert isinstance(value, float)
        self.users[parameter_name] = value

    def set_vector_parameter_value(self, parameter_name, value):
        assert isinstance(value, LinearColor)
        self.users[parameter_name] = value


class MaterialStatistics:
    """A program of 30 instructions, and 8 more for each value that it has."""
    def __init__(self, values):
        self.props = {"num_pixel_shader_instructions": 30 + 8 * values, "num_samplers": 2}

    def get_editor_property(self, name):
        return self.props[name]


class MaterialEditingLibrary:
    @staticmethod
    def get_material_used_textures(material):
        return list(getattr(material, "textures", ()))

    @staticmethod
    def get_statistics(material):
        return MaterialStatistics(len(MaterialEditingLibrary._all(material)))

    @staticmethod
    def _all(m):
        out = {}
        while m:
            out = {**m.users, **out}
            m = m.props.get("parent")
        return out

    @classmethod
    def get_scalar_parameter_names(cls, material):
        return [Name(n) for n, v in cls._all(material).items() if isinstance(v, float)]

    @classmethod
    def get_vector_parameter_names(cls, material):
        return [Name(n) for n, v in cls._all(material).items() if isinstance(v, LinearColor)]

    @classmethod
    def get_material_default_scalar_parameter_value(cls, material, parameter_name):
        assert isinstance(material, Material)
        return material.users[parameter_name]

    get_material_default_vector_parameter_value = get_material_default_scalar_parameter_value

    @classmethod
    def get_material_instance_scalar_parameter_value(cls, instance, parameter_name):
        assert isinstance(instance, MaterialInstanceConstant)
        return cls._all(instance)[parameter_name]

    get_material_instance_vector_parameter_value = get_material_instance_scalar_parameter_value

    @classmethod
    def set_material_instance_scalar_parameter_value(cls, instance, parameter_name, value):
        if parameter_name not in STATE["refused"]:
            instance.users[parameter_name] = value
            STATE["dirty"].add(instance.path)
        return False  # whatever happened, as in some versions of Unreal

    set_material_instance_vector_parameter_value = set_material_instance_scalar_parameter_value

    @staticmethod
    def update_material_instance(instance):
        STATE["updated"] = instance.get_name()


class SoundBase(Asset):
    """props hold what the details panel shows. tone: how loud it is made, 0 to 1."""

    def __init__(self, path, props=None, seconds=0.5, tone=0.5, channels=1):
        super().__init__(path)
        self.props.update(props or {})
        self.seconds, self.tone, self.channels = seconds, tone, channels


class SoundWave(SoundBase):
    def __init__(self, path, volume=1.0, pitch=1.0, **kw):
        super().__init__(path, {"volume": volume, "pitch": pitch}, **kw)


class SoundCue(SoundBase):
    def __init__(self, path, volume=0.75, pitch=1.0, **kw):
        super().__init__(path, {"volume_multiplier": volume, "pitch_multiplier": pitch}, **kw)


class MetaSoundSource(SoundWave):
    def __init__(self, path, inputs, **kw):
        super().__init__(path, **kw)
        self.inputs = inputs  # { "Cutoff": 0.5 }; None for a trigger


def wave(seconds, tone, channels=1, rate=8000, before=0.0):
    import math
    import struct
    n = [0] * int(before * rate) + [int(32767 * tone * math.sin(i * 0.5)) for i in range(int(seconds * rate))] + [0] * int(before * rate)
    data = struct.pack("<%dh" % (len(n) * channels), *[x for x in n for _ in range(channels)])
    return b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, channels, rate, rate * channels * 2, channels * 2, 16) + b"data" + struct.pack("<I", len(data)) + data


class SoundExporterWAV:
    pass


class TextureExporterPNG:
    pass


TextureCompressionSettings = enum("TextureCompressionSettings", "TC_DEFAULT", "TC_NORMALMAP", "TC_HDR")


class Texture(Asset):
    def blueprint_get_memory_size(self):
        return self.size[0] * self.size[1] * 4


class TextureCube(Asset):
    pass


class Texture2D(Texture):
    def __init__(self, path, width=64, height=32, color=(200, 80, 20), compression_settings=None):
        super().__init__(path)
        self.size, self.color = (width, height), color
        self.props.update(srgb=True, compression_settings=compression_settings or TextureCompressionSettings.TC_DEFAULT)

    def blueprint_get_size_x(self):
        return self.size[0]

    def blueprint_get_size_y(self):
        return self.size[1]

    def png(self):
        import struct
        import zlib
        w, h = self.size
        part = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
        return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress((b"\0" + bytes(self.color) * w) * h)) + part(b"IEND", b"")


class Literal:
    def __init__(self, value):
        self.value = value


MetasoundFrontendLiteralType = enum("MetasoundFrontendLiteralType", "NONE", "BOOLEAN", "INTEGER", "FLOAT")


class MetasoundFrontendLiteralBlueprintAccess:
    @staticmethod
    def get_type(literal):
        t = MetasoundFrontendLiteralType
        return t.NONE if literal.value is None else t.BOOLEAN if isinstance(literal.value, bool) else t.INTEGER if isinstance(literal.value, int) else t.FLOAT

    get_float_value_from_literal = get_int_value_from_literal = staticmethod(lambda x: (x.value, "Succeeded"))
    get_bool_value_from_literal = staticmethod(lambda x: "Succeeded" if x.value else None)  # what a yes or no with one more result becomes in Python
    get_meta_sound_literal_as_float = get_meta_sound_literal_as_integer = get_meta_sound_literal_as_bool = staticmethod(lambda x: x.value)
    create_float_meta_sound_literal = create_int_meta_sound_literal = create_bool_meta_sound_literal = staticmethod(Literal)


class MetaSoundBuilderBase:
    def __init__(self, sound):
        self.sound = sound

    def get_graph_input_names(self):
        return ["UE.Source.OnPlay"] + list(self.sound.inputs), "Succeeded"

    def get_graph_input_default(self, input_name):
        return Literal(self.sound.inputs.get(input_name)), "Succeeded"

    def set_graph_input_default(self, input_name, literal):
        self.sound.inputs[input_name] = literal.value
        STATE["dirty"].add(self.sound.path)
        return "Succeeded"


class MetaSoundEditorSubsystem:
    def find_or_begin_building(self, meta_sound):
        return MetaSoundBuilderBase(meta_sound), "Succeeded"


class _MiscSettings(Object):
    """Not a name in Unreal's Python: it is found by its path."""


MISC = _MiscSettings()
MISC.props["bEnableRealTimeAudio"] = False


class AudioRecordingExportType:
    WAV_FILE = "wav"


class AudioComponent(Object):
    """Heard only with real time audio on, and as loud as the sound's own volume makes it."""

    def __init__(self, sound):
        super().__init__(None, "audio")
        self.sound, self.inputs, self.left, self.ui = sound, dict(getattr(sound, "inputs", {})), None, False

    def set_ui_sound(self, ui_sound):
        self.ui = ui_sound

    def put(self, name, value):
        assert name in self.inputs, name
        self.inputs[name] = value

    set_float_parameter = set_int_parameter = set_bool_parameter = put

    def play(self, start_time=0.0):
        self.left = self.sound.seconds
        loud = self.sound.props.get("volume", self.sound.props.get("volume_multiplier"))
        on = self.ui and MISC.props["bEnableRealTimeAudio"]
        STATE["heard"] = (self.sound, dict(self.inputs), self.sound.tone * loud * (self.inputs.get("Level") if isinstance(self.inputs.get("Level"), float) else 1.0) if on else 0.0)
        STATE["sounding"] = self

    def stop(self):
        self.left = None

    def is_playing(self):
        return self.left is not None


class AudioMixerLibrary:
    @staticmethod
    def start_recording_output(world_context_object, expected_duration, submix_to_record=None):
        assert STATE.get("recording") is None, "one recording at a time"
        STATE["recording"], STATE["heard"] = True, None

    @staticmethod
    def stop_recording_output(world_context_object, export_type, name, path, submix_to_record=None, existing_sound_wave_to_overwrite=None):
        STATE["recording"] = None
        sound, inputs, tone = STATE["heard"] or (None, {}, 0.0)
        with open(os.path.join(path, name + ".wav"), "wb") as f:
            f.write(wave(sound.seconds if sound else 0.1, tone, 2, before=0.1))


class LevelSequence(Asset):
    first, last, rate = 100, 220, 60


class Array(list):
    """A list of Unreal's. Like a struct it comes back as a copy: nothing changes before it is set again."""
    def __getitem__(self, index):
        import copy
        return copy.deepcopy(super().__getitem__(index))


class Map(dict):
    """Entries by a key. It comes back as a copy too."""
    def __getitem__(self, key):
        import copy
        return copy.deepcopy(super().__getitem__(key))


class StructBase:
    """A struct comes out of a property as a copy."""

    def __init__(self, **props):
        self.props = props

    def get_editor_property(self, name):
        import copy
        v = self.props[name]
        return copy.deepcopy(v) if isinstance(v, (StructBase, Array, Map)) else v

    def set_editor_property(self, name, value, notify_mode=None):
        if name not in self.props:
            raise Exception("%s: no property %s" % (type(self).__name__, name))
        self.props[name] = value

    def to_tuple(self):
        return tuple(self.props.values())

    def export_text(self):
        raise NotImplementedError

    def import_text(self, content):
        raise NotImplementedError


class RuntimeFloatCurve(StructBase):
    """Its points are only in its text, as in Unreal: Python has no name for them."""

    def __init__(self, text="(EditorCurveData=(Keys=,DefaultValue=340282346638528859811704183484516925440.000000,PreInfinityExtrap=RCCE_Constant,PostInfinityExtrap=RCCE_Constant),ExternalCurve=None)"):
        super().__init__(external_curve=None)
        self.text = text

    def export_text(self):
        return self.text

    def import_text(self, content):
        self.text = content
        return True


class DataAsset(Asset):
    def get_editor_property(self, name):
        import copy
        v = super().get_editor_property(name)
        return copy.deepcopy(v) if isinstance(v, (StructBase, Array, Map)) else v


class DataTable(Asset):
    """rows: { row: { column: value } }. asked: how often it was filled again, which throws away the rows a game may hold on to."""

    def __init__(self, path, rows, struct=None):
        super().__init__(path)
        self.rows, self.filled, self.struct = rows, 0, struct and Object(None, struct)


def as_text(v):
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, float):
        return "%f" % v
    if isinstance(v, LinearColor):
        return "(R=%f,G=%f,B=%f,A=%f)" % (v.r, v.g, v.b, v.a)
    return str(v)


class DataTableFunctionLibrary:
    @staticmethod
    def get_data_table_row_struct(table):
        return table.struct

    @staticmethod
    def get_data_table_row_names(table):
        return [Name(r) for r in table.rows]

    @staticmethod
    def get_data_table_column_export_names(table):
        return list(next(iter(table.rows.values())))

    @staticmethod
    def get_data_table_column_name_from_export_name(table, column_export_name):
        return Name(column_export_name + "_2_0A1B")  # what it is called inside, for a struct that was made in the editor

    @staticmethod
    def get_data_table_column_as_string(data_table, property_name):
        return [as_text(r[property_name[:-7]]) for r in data_table.rows.values()]

    @staticmethod
    def export_data_table_to_json_string(data_table):
        return json.dumps([dict({"Name": n}, **{k: as_text(v) if isinstance(v, LinearColor) else v for k, v in r.items()}) for n, r in data_table.rows.items()])

    @staticmethod
    def fill_data_table_from_json_string(data_table, json_string, import_row_struct=None):
        assert not WORLDS, "a game may hold on to a row"
        for r in json.loads(json_string):
            row = data_table.rows[r.pop("Name")]
            for k, v in r.items():
                was = row[k]
                if isinstance(was, LinearColor):
                    import re
                    v = LinearColor(*[float(x) for x in re.findall(r"=([-\d.]+)", v)])
                row[k] = v if isinstance(was, (LinearColor, str, bool)) else type(was)(v)
        data_table.filled += 1
        return True


class Class:
    """What a Blueprint makes: its defaults, and a new actor that starts with a copy of them."""

    def __init__(self, blueprint, props, moves):
        self.blueprint, self.defaults = blueprint, (Object if blueprint.no_actor else _Default)(None, "Default__" + blueprint.get_name())
        self.defaults.props = dict(props)
        if moves:
            self.defaults.props["character_movement"] = Movement(self.defaults)
            self.defaults.props["character_movement"].props.update(moves)
        self.fixed = ()

    def get_path_name(self):
        return self.blueprint.get_path_name() + "_C"

    def in_game(self, world):
        a = Actor(world)
        a.made, a.props = self, dict(self.defaults.props)
        for name, part, _ in self.blueprint.added:
            mine = type(part)(a, name)
            mine.props = dict(part.props)
            a.parts.append(mine)
        if "character_movement" in a.props:
            a.props["character_movement"] = Movement(a)
            a.props["character_movement"].props.update(self.defaults.props["character_movement"].props)
        return a


class ComponentClass:
    def __init__(self, path, first):
        self.path, self.first = path, first

    def get_path_name(self):
        return self.path


class Movement(ActorComponent):
    """
    **Editor Properties:** (see get_editor_property/set_editor_property)

    - ``max_walk_speed`` (float):  [Read-Write] The maximum ground speed when walking.
      Also determines maximum lateral speed when falling.
    - ``jump_z_velocity`` (float):  [Read-Write] Initial velocity (instantaneous vertical acceleration) when jumping.
    - ``velocity`` (Vector):  [Read-Only] Current velocity.
    """


def not_in_play(f):
    """Unreal's editor libraries answer nothing while a game runs, and write an error for each try."""
    def asked(*args, **kwargs):
        if WORLDS:
            log_error("%s: The Editor is currently in a play mode." % f.__name__)
            return None
        return f(*args, **kwargs)
    return asked


class EditorAssetLibrary:
    @staticmethod
    def find_asset_data(asset_path):
        return AssetData(ASSETS[asset_path])

    @staticmethod
    @not_in_play
    def does_asset_exist(asset_path):
        return asset_path in ASSETS

    @staticmethod
    @not_in_play
    def load_asset(asset_path):
        return ASSETS.get(asset_path.split(".")[0])

    @staticmethod
    @not_in_play
    def save_asset(asset_to_save, only_if_is_dirty=True):
        path = asset_to_save.split(".")[0]
        if path in ASSETS and os.path.exists(os.path.join(PROJECT, "Content", *path.split("/")[2:]) + ".uasset"):
            save(ASSETS[path])
        STATE["dirty"].discard(path)
        return True


def load_asset(name):
    path = name.split(".")[0]
    return ASSETS.get(path) or _from_saved(path)


def _from_saved(path):
    """/Temp/ is the project's Saved folder: a file there is another asset, with the numbers that the file says (see save())."""
    file = os.path.join(PROJECT, "Saved", *path.split("/")[2:]) + ".uasset"
    today = next((a for p, a in ASSETS.items() if p.startswith("/Game/") and p.endswith("/" + path.rsplit("/", 1)[-1])), None)
    if not path.startswith("/Temp/") or not today or not os.path.exists(file):
        return None
    import copy
    it = copy.copy(today)
    it.path, it.dead = path, False
    if hasattr(it, "users"):
        with open(file, encoding="utf-8") as f:
            said = dict(re.findall(r"\('([^']+)', '([^']*)'\)", f.read()))
        it.users = {k: type(v)(float(said[k])) if k in said and isinstance(v, (int, float)) and not isinstance(v, bool) else v for k, v in today.users.items()}
    if hasattr(it, "logic"):
        with open(file, encoding="utf-8") as f:
            it.logic = bytes.fromhex((f.read().split("\nLOGIC ") + [""])[1]).decode("utf-8")
    ASSETS[path] = it
    return it


def find_asset(path):
    return ASSETS.get(path)


def find_object(outer, name):
    return next((o for o in OBJECTS if not o.dead and o.get_path_name() == name), None)


class _PlaySettings(Object):
    """Not a name in Unreal's Python: it is found by its path."""


PLAY = _PlaySettings()
PLAY.props = {"RunUnderOneProcess": True}


CDOS = {}


def load_class(outer, name):
    return {"/Script/UnrealEd.LevelEditorPlaySettings": _PlaySettings, "/Script/UnrealEd.LevelEditorMiscSettings": _MiscSettings}.get(name)


def get_default_object(cls):
    if isinstance(cls, Class):
        return cls.defaults
    if isinstance(cls, ComponentClass):
        return cls.first
    if isinstance(cls, WidgetClass):
        return CDOS.setdefault(cls, Defaults(cls))
    return MISC if cls is _MiscSettings else PLAY


def new_object(type, outer=None, name=""):
    return type(outer)


def ObjectIterator(type):
    return iter([o for o in OBJECTS if isinstance(o, type) and not o.dead])


# ---------- interface screens ----------

class Transform:
    def __init__(self, location=None, rotation=None, scale=None):
        self.translation, self.turn, self.scale3d = location or Vector(0, 0, 0), rotation or Rotator(), scale or Vector(1, 1, 1)

    @property
    def rotation(self):
        turn = self.turn
        return type("Quat", (), {"rotator": lambda self: turn})()


class MathLibrary:
    @staticmethod
    def compose_transforms(a, b):
        """First a, then b. Turned about the vertical alone here."""
        import math
        r, p = math.radians(b.turn.yaw), a.translation
        return Transform(Vector(b.translation.x + p.x * math.cos(r) - p.y * math.sin(r), b.translation.y + p.x * math.sin(r) + p.y * math.cos(r), b.translation.z + p.z),
                         Rotator(a.turn.roll + b.turn.roll, a.turn.pitch + b.turn.pitch, a.turn.yaw + b.turn.yaw), Vector(a.scale3d.x * b.scale3d.x, a.scale3d.y * b.scale3d.y, a.scale3d.z * b.scale3d.z))


class Vector2D:
    def __init__(self, x=0.0, y=0.0):
        self.x, self.y = x, y


class SlateColor(Object):
    def __init__(self, specified_color=None, color_use_rule=None):
        super().__init__()
        self.props["specified_color"] = specified_color or LinearColor(1, 1, 1, 1)


class Font(Object):
    def __init__(self, size=24.0):
        super().__init__()
        self.props["size"] = size


class TextLibrary:
    @staticmethod
    def text_is_culture_invariant(text):
        return not getattr(text, "translated", False)


def translated(words):
    t = Text(words)
    t.translated = True
    return t


class Widget(Object):
    own = {}

    def __init__(self, outer=None, name=None, **props):
        super().__init__(outer, name)
        self.props = {**{k: v() for k, v in self.own.items()}, **props}

    def copy(self, outer):
        import copy
        return type(self)(outer, self.name_, **{k: copy.copy(v) for k, v in self.props.items()})

    def seen(self):
        say = lambda v: round(v, 4) if isinstance(v, float) else say(v.props["specified_color"]) if isinstance(v, SlateColor) else say(v.props["size"]) if isinstance(v, Font) else [round(x, 3) for x in (v.r, v.g, v.b, v.a)] if isinstance(v, LinearColor) else v
        return {k: say(v) for k, v in self.props.items()}


class TextBlock(Widget):
    own = {"text": Text, "font": Font, "color_and_opacity": SlateColor}

    def get_text(self):
        return self.props["text"]

    def set_text(self, text):
        self.props["text"] = text

    def set_font(self, font_info):
        self.props["font"] = font_info

    def set_color_and_opacity(self, color_and_opacity):
        assert isinstance(color_and_opacity, SlateColor)
        self.props["color_and_opacity"] = color_and_opacity


class ProgressBar(Widget):
    own = {"percent": float, "fill_color_and_opacity": LinearColor}

    def set_percent(self, percent):
        self.props["percent"] = percent

    def set_fill_color_and_opacity(self, color):
        self.props["fill_color_and_opacity"] = color


class Image(Widget):
    own = {"color_and_opacity": LinearColor}

    def set_color_and_opacity(self, color_and_opacity):
        self.props["color_and_opacity"] = color_and_opacity


class CanvasPanel(Widget):
    pass


class WidgetAnimation(Object):
    def __init__(self, cls, name, seconds):
        super().__init__(cls, name + "_INST")
        self.seconds = seconds

    def get_path_name(self):
        return "%s:%s" % (self.outer.get_path_name(), self.name_)

    def get_start_time(self):
        return 0.0

    def get_end_time(self):
        return self.seconds


class WidgetClass(Object):
    def __init__(self, blueprint):
        super().__init__(None, blueprint.get_name() + "_C")
        self.blueprint = blueprint

    def get_path_name(self):
        return "%s.%s" % (self.blueprint.path, self.name_)

    def __call__(self, outer=None):
        return UserWidget(outer, self)


class Defaults(Object):
    """What a screen starts with. Written to, it is the project that changed."""
    def __init__(self, cls):
        super().__init__()
        self.cls, self.props = cls, cls.blueprint.variables

    def set_editor_property(self, name, value, notify_mode=None):
        if name not in self.props and name not in self.can:
            raise Exception("%s: Failed to find property '%s'" % (type(self).__name__, name))
        self.props[name] = value
        STATE["dirty"].add(self.cls.blueprint.path)


class WidgetBlueprint(Blueprint):
    """tree: { name: widget }. variables with the name of a part in lower case go into its text before it is drawn."""
    def __init__(self, path, tree=(), variables=None, animations=None):
        super().__init__(path)
        self.tree, self.variables = {w.name_: w for w in tree}, dict(variables or {})
        self.compiled = None  # its parts as the last compile found them: a widget is made from these, not from what the designer shows
        self.cls = WidgetClass(self)
        for name, seconds in (animations or {}).items():
            WidgetAnimation(self.cls, name, seconds)


    def _compile(self):
        self.compiled = [w.copy(self) for w in self.tree.values()]


class WidgetBlueprintFactory:
    pass


class UserWidget(Widget):
    def __init__(self, outer, cls):
        super().__init__(outer)
        self.cls, self.props, self.playing, self.moment = cls, dict(cls.blueprint.variables), None, None
        self.tree = Object(self, "WidgetTree")
        if cls.blueprint.compiled is None:
            cls.blueprint._compile()
        self.inside = [w.copy(self.tree) for w in cls.blueprint.compiled]
        self.pre_construct(True)

    def set_editor_property(self, name, value, notify_mode=None):
        if name in STATE.get("fixed", ()):
            raise Exception("cannot be edited on instances")
        self.props[name] = value

    def pre_construct(self, is_design_time):
        for w in self.inside:
            if isinstance(w, TextBlock) and w.name_.lower() in self.props:
                w.props["text"] = Text(self.props[w.name_.lower()])

    def play_animation(self, a, start_at_time=0.0, *_):
        self.playing = [a, start_at_time]

    def flush_animations(self):
        pass

    def pause_animation(self, animation):
        assert self.playing[0] is animation
        self.moment = [animation.name_.replace("_INST", ""), round(self.playing[1], 4)]


class WidgetComponent(Object):
    can = ("widget_class", "manually_redraw", "tick_when_offscreen")
    by_class = False

    def __init__(self, outer=None, name=None):
        super().__init__(outer, name)
        self.widget, self.target, self.size, self.behind, self.asked = None, None, Vector2D(500, 500), None, False

    def set_editor_property(self, name, value, notify_mode=None):
        if name not in self.props and name not in self.can:
            raise Exception("%s: Failed to find property '%s'" % (type(self).__name__, name))
        self.props[name] = value
        if name == "widget_class":
            self.widget = UserWidget(self, value)
        if self.by_class and notify_mode is None:  # Unreal builds the actor anew, and what AddComponentByClass made isn't there any more
            self.outer.parts.remove(self)
            self.widget = None

    def get_user_widget_object(self):
        return self.widget

    def set_widget(self, widget):
        self.widget = widget

    def set_draw_size(self, size):
        self.size = size

    def set_background_color(self, new_background_color):
        self.behind = new_background_color

    def request_render_update(self):
        self.asked = True

    def get_render_target(self):
        return self.target

    def draw(self):
        if not self.asked or STATE["no_viewport"]:
            return
        self.asked, self.target = False, RenderTarget(self)
        w = self.widget
        self.target.seen = {"screen": w.cls.blueprint.path, "size": [self.size.x, self.size.y], "behind": round(self.behind.r, 3), "moment": w.moment,
                            "own": {k: str(v) if not isinstance(v, (int, float)) else v for k, v in w.props.items()}, "parts": {x.name_: x.seen() for x in w.inside}, "effects": [], "things": [], "camera": "screen"}


# ---------- actors ----------

class SceneComponent(ActorComponent):
    def get_socket_transform(self, socket_name, transform_space=None):
        return Transform(Vector(0, 5, 0)) if transform_space == RelativeTransformSpace.RTS_PARENT_BONE_SPACE else Transform(self.get_socket_location(socket_name))

    def get_world_transform(self):
        return Transform(self.get_world_location(), self.get_world_rotation(), getattr(self.outer, "scale", None))

    def __init__(self, outer=None, name=None):
        super().__init__(outer, name)
        self.at, self.turn = Vector(), Rotator()

    def set_visibility(self, new_visibility, propagate_to_children=False):
        self.hidden = not new_visibility

    def get_world_location(self):
        return self.outer.at if isinstance(self.outer, Actor) else self.at

    def get_world_rotation(self):
        return self.outer.turn if isinstance(self.outer, Actor) else self.turn

    def set_world_location_and_rotation(self, new_location, new_rotation, sweep, teleport):
        self.at, self.turn = new_location, new_rotation

    def set_mobility(self, new_mobility):
        self.mobility = new_mobility

    def get_socket_location(self, socket_name):
        return self.get_world_location()


Component = SceneComponent


class ComponentMobility:
    STATIC, STATIONARY, MOVABLE = 0, 1, 2


class LightUnits:
    UNITLESS, CANDELAS = 0, 1


class AutoExposureMethod:
    AEM_HISTOGRAM, AEM_BASIC, AEM_MANUAL = 0, 1, 2


class PostProcessSettings(StructBase):
    HAS = {"auto_exposure_speed_up": 3.0, "auto_exposure_speed_down": 1.0, "auto_exposure_method": AutoExposureMethod.AEM_HISTOGRAM, "auto_exposure_apply_physical_camera_exposure": True, "auto_exposure_bias": 1.0,
           "bloom_intensity": 0.675, "vignette_intensity": 0.4, "ambient_occlusion_intensity": 0.5, "ambient_cubemap": None, "ambient_cubemap_intensity": 1.0, "ambient_cubemap_tint": None}

    def __init__(self, **props):
        super().__init__(**{**{"override_" + k: False for k in self.HAS}, **self.HAS, **props})

    def _light(self):
        """What a picture tells of it: nothing, unless the exposure is fixed."""
        p = self.props
        return {"even": round(p["ambient_cubemap_intensity"], 2)} if p["override_auto_exposure_method"] and p["auto_exposure_method"] == AutoExposureMethod.AEM_MANUAL and p["ambient_cubemap"] else {}


class CameraComponent(Component):
    can = ("post_process_settings",)
    field_of_view = 90.0

    def __init__(self, outer=None, name=None):
        super().__init__(outer, name)
        self.props = {**(self.props or {}), "post_process_settings": PostProcessSettings()}

    def set_field_of_view(self, field_of_view):
        self.field_of_view = field_of_view

    def set_constraint_aspect_ratio(self, constrain_aspect_ratio):
        pass


class PrimitiveComponent(Component):
    def __init__(self, outer=None, name=None, **props):
        super().__init__(outer, name)
        self.props = {"only_owner_see": False, "owner_no_see": False, "first_person_primitive_type": 0, **props}

    def set_lighting_channels(self, channel0, channel1, channel2):
        self.channels = [channel0, channel1, channel2]

    def set_only_owner_see(self, new_only_owner_see):
        self.props["only_owner_see"] = new_only_owner_see

    def get_num_materials(self):
        return len(self.materials)

    def get_material(self, element_index):
        return self.materials[element_index]

    def set_material(self, element_index, material):
        self.materials[element_index] = material

    def create_dynamic_material_instance(self, element_index, source_material=None, optional_name="None"):
        self.materials[element_index] = MaterialInstanceDynamic(self, source_material)
        return self.materials[element_index]


class MeshComponent(PrimitiveComponent):
    def __init__(self, outer, mesh):
        super().__init__(outer)
        self.mesh, self.lod, self.materials = mesh, 0, [None]
        self.props["static_mesh"] = mesh

    def seen(self):
        m = self.materials[0]
        worn = {k: v if isinstance(v, float) else [round(v.r, 3), round(v.g, 3), round(v.b, 3), v.a] for k, v in m.users.items()} if isinstance(m, MaterialInstanceDynamic) else m.get_name() if m else None
        return {"asset": self.mesh.path, "at": self.outer.at.list(), "yaw": round(self.outer.turn.yaw, 2), "lod": self.lod, "wears": worn, "hidden": self.outer.hidden}


class StaticMeshComponent(MeshComponent):
    def set_forced_lod_model(self, new_forced_lod_model):
        assert 0 <= new_forced_lod_model <= self.mesh.lods
        self.lod = new_forced_lod_model


class SkeletalMeshComponent(MeshComponent):
    can = ("visibility_based_anim_tick_option",)
    """Moves only when it is told to in the editor, and shows a new pose one turn after it was asked for."""
    asked = posed = 0.0
    lives = False
    anim, rate = None, 1.0

    def set_forced_lod(self, new_forced_lod):
        self.lod = new_forced_lod

    def get_num_lo_ds(self):
        return self.mesh.lods

    def get_skeletal_mesh_asset(self):
        return self.mesh

    def set_skinned_asset_and_update(self, new_mesh, reinit_pose=True):
        self.mesh = new_mesh

    def set_update_animation_in_editor(self, new_update_state):
        self.lives = new_update_state

    def override_animation_data(self, anim_to_play, is_looping=True, is_playing=True, position=0.0, play_rate=1.0):
        assert not is_playing
        self.anim, self.asked, self.rate = anim_to_play, position, 1.0  # it plays all the same, as a real one did

    def set_play_rate(self, rate):
        self.rate = rate

    def stop(self):
        self.rate = 0.0

    def set_position(self, pos, fire_notifies=True):
        assert not fire_notifies and 0 <= pos <= self.anim.seconds
        self.asked = pos

    def world_tick(self, step):
        if self.lives:
            self.asked = min(self.anim.seconds, self.asked + step * self.rate) if self.anim else self.asked
            self.posed = self.asked

    def get_num_bones(self):
        return 12

    def get_bone_name(self, bone_index):
        return Name("bone_%d" % bone_index)

    def get_socket_location(self, socket_name):
        return Vector(self.posed * 10, 0, 0)

    def get_socket_bone_name(self, socket_name):
        return Name(str(socket_name).replace("Socket", ""))

    def seen(self):
        return dict(super().seen(), anim=self.anim and self.anim.path, seconds=round(self.posed, 4))


class FirstPersonPrimitiveType:
    NONE, FIRST_PERSON, WORLD_SPACE_REPRESENTATION = 0, 1, 2


def _roll():
    STATE["rolls"] = STATE.get("rolls", 0) + 1
    return STATE["rolls"]


class NiagaraAgeUpdateMode(EnumBase):
    TICK_DELTA_TIME, DESIRED_AGE, DESIRED_AGE_NO_SEEK = 0, 1, 2


class NiagaraSimCacheCreateParameters:
    pass


class NiagaraSimCache(Object):
    """Its particles: of "Sparks" one more on each frame up to 40 and then one less, and 12 of "Smoke" from frame 10 on. An effect whose
    "User.Width" is more has as many times the sparks."""
    kept = None

    def _count(self, emitter_name):
        n = int(round(self.kept[0] * 60)) if self.kept else 0
        return {"Sparks": max(0, min(n, 80 - n)) * self.times // (3 if self.short else 1), "Smoke": 12 if n >= 10 and self.level > 1 else 0}[str(emitter_name)]

    def get_emitter_names(self):
        return Array([Name("Sparks"), Name("Smoke")] if self.kept else [])

    def read_position_attribute(self, attribute_name="Position", emitter_name="None", local_space_to_world=True, frame_index=0):
        assert attribute_name == "Position" and frame_index == 0, "it holds one frame"
        return Array([Vector(0, 0, 0)] * self._count(emitter_name))


class NiagaraSimCacheFunctionLibrary:
    @staticmethod
    def create_niagara_sim_cache(world_context_object):
        return NiagaraSimCache()

    @staticmethod
    def capture_niagara_sim_cache_immediate(sim_cache, create_parameters, niagara_component, advance_simulation=False, advance_delta_time=0.01666):
        if not niagara_component.active or STATE.get("no_cache") or STATE.get("slow", {}).get(niagara_component.asset.path):
            return None
        sim_cache.kept = (niagara_component.age, list(niagara_component.trail), niagara_component.dice)
        sim_cache.level, sim_cache.short = niagara_component.level, niagara_component.short
        sim_cache.times = int(round(niagara_component.values.get("User.Width", 3.0) / 3.0))
        return sim_cache


class NiagaraComponent(Component):
    """Its age is counted in steps of the length it was told: what a picture shows is exact."""

    def __init__(self, outer, asset, world):
        super().__init__(outer)
        self.asset, self.values, self.age, self.paused, self.active, self.trail, self.life = asset, dict(asset.users), 0.0, False, True, [], 0.4
        self.cache, self.dice, self.fades = None, _roll(), None
        self.level = SystemLibrary.get_console_variable_int_value("sg.EffectsQuality")
        self.short = STATE.get("quality of the last", self.level) != self.level  # as in 5.8.4: the first one after any change has too few of them
        STATE["quality of the last"] = self.level
        world.effects.append(self)

    def get_asset(self):
        return self.asset

    def is_active(self):
        return self.active

    def set_paused(self, paused):
        self.paused = paused

    def set_force_solo(self, force_solo):
        pass

    def set_auto_destroy(self, auto_destroy):
        pass

    def set_random_seed_offset(self, new_random_seed_offset):
        pass

    def reinitialize_system(self):
        self.fades = None
        self.active = self.asset.path not in STATE.get("asleep", ())  # one that Unreal has not compiled doesn't start
        slow = STATE.setdefault("slow", {})  # { one whose programs are still being made: after how many starts they are there }
        slow[self.asset.path] = max(0, slow.get(self.asset.path, 0) - 1)
        self.age, self.trail, self.dice = 0.0, [], _roll()  # the seed makes no difference to the particles, as in Unreal

    def set_age_update_mode(self, age_update_mode):
        self.by_age = age_update_mode == NiagaraAgeUpdateMode.DESIRED_AGE

    def set_desired_age(self, desired_age):
        self.wanted = desired_age

    def set_sim_cache(self, sim_cache, reset_system=False):
        """It holds one moment: asked for a later one, the effect is over, as in Unreal."""
        assert sim_cache.kept and self.by_age, "an empty cache shows nothing, and one moment needs its age"
        self.cache = sim_cache
        self.active = self.wanted <= sim_cache.kept[0] + 1e-6
        self.age, self.trail, self.dice = 0.0, [], None  # Unreal 5.7 draws nothing of it until it is moved on by hand once

    def advance_simulation(self, tick_count, tick_delta_seconds):
        if self.paused or STATE.get("slow", {}).get(self.asset.path):
            return  # as in Unreal: a paused effect does not move, and neither does one that isn't ready
        if self.cache:  # shows the moment it holds, whatever step it is given
            kept = self.cache.kept
            self.age, self.trail, self.dice = kept[0], list(kept[1]), kept[2]
            return
        for _ in range(tick_count):
            self.age += tick_delta_seconds
            self.trail.append(self.get_world_location().list())

    def world_tick(self, step):
        if not self.paused and self.active and not self.cache:
            self.age += step
            if self.get_world().kind != "editor" and self.age > self.life:
                self.active = False

    def _set(self, kind, name, value):
        if name in self.asset.users:
            self.values[name] = value

    def _get(self, kinds, name):
        v = self.values.get(name)
        ok = isinstance(v, kinds) and not (isinstance(v, bool) and bool not in (kinds if isinstance(kinds, tuple) else (kinds,)))
        return (v if ok else None, ok)

    def set_variable_float(self, variable_name, value):
        self._set("float", variable_name, value)

    def set_variable_int(self, variable_name, value):
        self._set("int", variable_name, value)

    def set_variable_bool(self, variable_name, value):
        self._set("bool", variable_name, value)

    def set_variable_linear_color(self, variable_name, value):
        self._set("color", variable_name, value)

    def set_variable_position(self, variable_name, value):
        self._set("vec3", variable_name, value)

    def set_variable_vec3(self, variable_name, value):
        self._set("vec3", variable_name, value)

    def get_variable_float(self, variable_name):
        return self._get(float, variable_name)

    def get_variable_int(self, variable_name):
        return self._get(int, variable_name)

    def get_variable_bool(self, variable_name):
        v, ok = self._get(bool, variable_name)
        return v if ok else None

    def get_variable_color(self, variable_name):
        return self._get(LinearColor, variable_name)

    def get_variable_vec3(self, variable_name):
        return self._get(Vector, variable_name)


class Actor(Object):
    made = None  # the class, where a Blueprint made it

    def get_class(self):
        return self.made or self

    def __init__(self, world, label=""):
        super().__init__(world)
        self.at, self.turn, self.label, self.parts, self.scale, self.hidden = Vector(), Rotator(), label or self.name_, [], Vector(1, 1, 1), False
        world.actors.append(self)

    def get_actor_scale3d(self):
        return self.scale

    def get_attached_actors(self, reset_array=True, recursively_include_attached_actors=False):
        return [self.gun] if hasattr(self, "gun") else []

    def set_actor_scale3d(self, new_scale3d):
        self.scale = new_scale3d

    def is_temporarily_hidden_in_editor(self, include_parent=False):
        return self.hidden

    def set_is_temporarily_hidden_in_editor(self, is_hidden):
        self.hidden = is_hidden

    def get_actor_bounds(self, only_colliding_components, include_from_child_actors=False):
        import math
        m, a = self.get_component_by_class(MeshComponent).mesh, math.radians(self.turn.yaw)
        x, y = m.middle[0], m.middle[1]
        return Vector(self.at.x + x * math.cos(a) - y * math.sin(a), self.at.y + x * math.sin(a) + y * math.cos(a), self.at.z + m.middle[2]), Vector(*m.reach)

    def get_actor_label(self):
        return self.label

    def destroy_actor(self):
        take_out(self)

    def set_actor_label(self, new_actor_label, mark_dirty=True):
        self.label = new_actor_label

    def get_actor_location(self):
        return self.at

    def get_actor_rotation(self):
        return self.turn

    def set_actor_location(self, new_location, sweep, teleport):
        self.at = new_location

    def set_actor_rotation(self, new_rotation, teleport_physics):
        self.turn = new_rotation
        return True

    def set_actor_location_and_rotation(self, new_location, new_rotation, sweep, teleport):
        self.at, self.turn = new_location, new_rotation

    def set_actor_transform(self, new_transform, sweep, teleport):
        self.at, self.turn, self.scale = new_transform.translation, new_transform.rotation.rotator(), new_transform.scale3d

    def get_actor_transform(self):
        return Transform(self.at, self.turn, getattr(self, "scale", None))

    def call_method(self, name, args=(), kwargs={}):
        assert name == "AddComponentByClass" and args[0] is WidgetComponent
        if STATE.get("no_add"):
            raise Exception("no such function")
        self.parts.append(WidgetComponent(self))
        self.parts[-1].by_class = True

    def get_components_by_class(self, component_class=object):
        return [c for c in self.parts if isinstance(c, component_class)]

    def get_component_by_class(self, component_class=object):
        return next(iter(self.get_components_by_class(component_class)), None)


class _Default(Actor):
    """What every actor of a Blueprint starts with. It stands in no level."""

    def __init__(self, outer, name):
        Object.__init__(self, outer, name)


class NiagaraActor(Actor):
    pass


class StaticMeshActor(Actor):
    pass


class SkeletalMeshActor(Actor):
    pass


class Pawn(Actor):
    """A player: a body the player doesn't see, arms and a gun nobody else sees."""

    def __init__(self, world):
        super().__init__(world)
        self.parts = [PrimitiveComponent(self, "body", owner_no_see=True), PrimitiveComponent(self, "arms", only_owner_see=True)]
        self.gun = Actor(world)
        self.gun.parts = [PrimitiveComponent(self.gun, "gun", only_owner_see=True), PrimitiveComponent(self.gun, "gun for others", first_person_primitive_type=2)]



class PlayerController(Object):
    def get_view_target(self):
        return self.pawn


class CameraActor(Actor):
    def __init__(self, world, label=""):
        super().__init__(world, label)
        self.camera_component = CameraComponent(self)
        self.parts.append(self.camera_component)


class LightComponent(Component):
    def set_lighting_channels(self, channel0, channel1, channel2):
        self.channels = [channel0, channel1, channel2]


class SpotLightComponent(LightComponent):
    can = ("intensity_units", "intensity", "attenuation_radius", "cast_shadows", "indirect_lighting_intensity", "use_inverse_squared_falloff", "light_falloff_exponent", "outer_cone_angle", "inner_cone_angle", "use_temperature")


class SpotLight(Actor):
    def __init__(self, world, label=""):
        super().__init__(world, label)
        self.parts.append(SpotLightComponent(self))


class PlayerCameraManager(Actor):
    def __init__(self, world):
        Object.__init__(self, world)
        self.at, self.turn = Vector(-80, 12, 160), Rotator()

    def get_camera_location(self):
        return self.at

    def get_camera_rotation(self):
        return self.turn

    def get_fov_angle(self):
        return 100.0


EDITOR = None  # the level that is open


def see(world, at, fov, camera, hidden=()):
    """What a camera sees, in words."""
    pawn = getattr(getattr(world, "player", None), "pawn", None)
    parts = pawn.parts + pawn.gun.parts if pawn else []
    return {"parts": [c.name_ for c in parts if c not in hidden and not c.props["only_owner_see"]],
            "world": world.name_, "camera": camera, "at": at.list(), "fov": fov, "time": round(world.time, 5) if world.kind != "editor" else 0,
            "things": [c.seen() for a in world.actors for c in a.parts if isinstance(c, MeshComponent)],
            "effects": [{"asset": c.asset.path, "frame": int(round(c.age * 60)), "dice": c.dice, "at": c.get_world_location().list(),
                         "values": {k: (v if isinstance(v, (int, float, bool)) else v.list() if isinstance(v, Vector) else [round(v.r, 3), round(v.g, 3), round(v.b, 3)]) for k, v in c.values.items()}, **reads(c.asset.path)} for c in world.effects if not c.dead and c.active and not getattr(c, "hidden", False) and not getattr(c.outer, "hidden", False)]}


def reads(path):
    """What a thing takes from the data assets it uses, as a Blueprint does."""
    used = [ASSETS[p] for p in STATE.get("uses", {}).get(path) or [] if isinstance(ASSETS.get(p), DataAsset)]
    return {"reads": {a.get_name(): {k: v for k, v in a.props.items() if isinstance(v, (int, float))} for a in used}} if used else {}


# ---------- pictures ----------

class Task:
    def __init__(self, after, do):
        self.after, self.do, self.over = after, do, False

    def tick(self):
        self.after -= 1
        if self.after <= 0 and not self.over:
            self.do()
            self.over = True

    def is_task_done(self):
        return self.over


TASKS = []


def picture(start, seen):
    """What a camera saw, in words. For a test in a real browser it is a small real picture with the words behind it."""
    text = json.dumps(seen).encode()
    if not os.environ.get("RK_PICTURES"):
        return (start if start != b"\x89PNG" else start + b"\r\n\x1a\n\0\0\0\rIHDR" + bytes((0, 0, 5, 0, 0, 0, 2, 208))) + text  # as large as the viewport
    import struct
    import zlib
    n = seen["effects"][0]["frame"] if seen["effects"] else sum(json.dumps(seen["things"]).encode()) % 64 if seen["things"] else 0
    row = b"\0" + b"".join(bytes((40, 60, 90)) if x > n % 64 else bytes((255, 190, 90)) for x in range(64))
    part = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", 64, 36, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(row * 36)) + part(b"IEND", b"") + text


class ViewModeIndex(EnumBase):
    VMI_BRUSH_WIREFRAME, VMI_UNLIT, VMI_LIT, VMI_LIT_DETAIL_LIGHTING, VMI_SHADER_COMPLEXITY, VMI_QUAD_OVERDRAW, VMI_VISUALIZE_BUFFER, VMI_COLLISION_PAWN, VMI_COLLISION_VISIBILITY = 0, 2, 3, 4, 8, 9, 14, 20, 21


class AutomationLibrary:
    @staticmethod
    def get_editor_active_viewport_view_mode():
        return STATE.setdefault("view modes", {}).get(STATE.get("pane", "1"), STATE.get("view mode", ViewModeIndex.VMI_LIT))

    @staticmethod
    def set_editor_active_viewport_view_mode(view_mode):
        STATE["view mode"] = STATE.setdefault("view modes", {})[STATE.get("pane", "1")] = view_mode

    @staticmethod
    def take_high_res_screenshot(res_x, res_y, filename, camera=None, mask_enabled=False, capture_hdr=False, comparison_tolerance=None, comparison_notes="", delay=0.0, force_game_view=True):
        def do():
            if STATE["no_viewport"]:
                return
            with open(filename, "wb") as f:
                f.write(picture(b"\x89PNG", dict(see(EDITOR, camera.at, camera.camera_component.field_of_view, camera.label), **(camera.camera_component.props["post_process_settings"]._light() if STATE.get("exact", True) else {}), **({"mode": STATE["view mode"]} if STATE.get("view mode", 3) != 3 else {}))))
        STATE["pilot"] = None  # it takes the viewport's camera and doesn't give it back
        TASKS.append(Task(2, do))
        return TASKS[-1]


class RenderTarget(Object):
    can = ("target_gamma",)
    seen = None


class EngineShowFlagsSetting:
    def __init__(self, show_flag_name="", enabled=False):
        self.show_flag_name, self.enabled = show_flag_name, enabled


class SceneCaptureComponent2D(Component):
    can = ("show_flag_settings", "fov_angle", "texture_target", "capture_source", "capture_every_frame", "capture_on_movement", "always_persist_rendering_state", "post_process_settings", "post_process_blend_weight",
           "first_person_field_of_view", "enable_first_person_field_of_view", "first_person_scale", "enable_first_person_scale")
    def set_editor_property(self, name, value, notify_mode=None):
        super().set_editor_property(name, value, notify_mode)
        if name == "show_flag_settings" and notify_mode is not PropertyAccessChangeNotifyMode.NEVER:  # Unreal goes by them only when it hears of them
            self.flags = {x.show_flag_name: x.enabled for x in value}
        if self.props.get("texture_target") and notify_mode is not PropertyAccessChangeNotifyMode.NEVER:  # Unreal takes one more picture at its next turn, and 5.7 crashes if the target is gone by then
            STATE["late captures"] = STATE.get("late captures", 0) + 1

    def hide_component(self, component):
        self.props.setdefault("hidden", []).append(component)

    def clear_hidden_components(self):
        self.props["hidden"] = []

    def capture_scene(self):
        self.props["texture_target"].seen = see(self.get_world(), self.at, self.props["fov_angle"], "capture", self.props.get("hidden") or ())
        if self.props.get("post_process_settings"):
            self.props["texture_target"].seen.update(self.props["post_process_settings"]._light())
        if getattr(self, "flags", None):
            self.props["texture_target"].seen["flags"] = self.flags


class ImageWriteOptions:
    def __init__(self, format=None, on_complete=None, compression_quality=0, overwrite_file=True, async_=True):
        self.format = format


class ImageWriteBlueprintLibrary:
    @staticmethod
    def export_to_disk(texture, filename, options):
        if time.monotonic() < getattr(texture, "late", 0):
            raise RuntimeError("ImageWriteBlueprintLibrary: Invalid texture supplied.")
        with open(filename, "wb") as f:
            f.write(picture(b"\x89PNG" if options.format == DesiredImageFormat.PNG else b"\xff\xd8\xff\xc0\x00\x0b\x08\x02\xd0\x05\x00\x01\x01\x11\x00\xff\xd9", texture.seen) + b" " * 5000)


class RenderingLibrary:
    @staticmethod
    def create_render_target2d(world_context_object, width=256, height=256, format=None):
        t = RenderTarget(world_context_object)
        t.late = time.monotonic() + 0.02  # as below
        return t

    @staticmethod
    def release_render_target2d(texture_render_target):
        texture_render_target.dead = True

    @staticmethod
    def import_file_as_texture2d(world_context_object, filename):
        t = RenderTarget(world_context_object)
        with open(filename, "rb") as f:
            raw = f.read()
            t.seen = json.loads(raw[raw.index(b'{"'):].decode())
        t.late = time.monotonic() + 0.02  # Unreal's drawing thread comes to it a moment later
        return t


# ---------- the editor ----------

def take_out(actor):
    actor.dead = True
    actor.outer.actors.remove(actor)
    for c in actor.parts:
        c.dead = True
        if c in actor.outer.effects:
            actor.outer.effects.remove(c)


class WorldPartitionBlueprintLibrary:
    """S["parts"]: what Unreal's list of a world that is loaded in parts has, as [ActorDesc], or None in a level of the old kind."""
    @staticmethod
    def get_actor_descs():
        return STATE.get("parts")


class Box:
    def __init__(self, min=None, max=None):
        self.props = {"min": min or Vector(), "max": max or Vector()}

    def get_editor_property(self, name):
        return self.props[name]


class ActorDesc(Object):
    def __init__(self, name, label, native_class, low, high, actor_package):
        super().__init__(None, name)
        self.props.update(name=name, label=label, native_class=_Kind(native_class.__name__), bounds=Box(Vector(*low), Vector(*high)), actor_package=actor_package, actor_path="/Game/Maps/Big.Big:PersistentLevel." + name)


class EditorActorSubsystem:
    @not_in_play
    def spawn_actor_from_object(self, object_to_use, location, rotation=None, transient=False):
        assert transient, "a review must never leave an actor in the level"
        a = {StaticMesh: StaticMeshActor, SkeletalMesh: SkeletalMeshActor, AnimSequence: SkeletalMeshActor}.get(type(object_to_use), NiagaraActor)(EDITOR)
        a.at, a.turn = location, rotation
        if isinstance(object_to_use, SkeletalMesh):
            a.parts.append(SkeletalMeshComponent(a, object_to_use))
        elif isinstance(object_to_use, StaticMesh):
            a.parts.append(StaticMeshComponent(a, object_to_use))
        elif isinstance(object_to_use, AnimSequenceBase) and object_to_use.mesh:
            a.parts.append(SkeletalMeshComponent(a, object_to_use.mesh))
        elif isinstance(object_to_use, Blueprint) and getattr(object_to_use, "mesh", None):
            a.parts.append(StaticMeshComponent(a, object_to_use.mesh))
        if isinstance(object_to_use, NiagaraSystem):
            a.parts.append(NiagaraComponent(a, object_to_use, EDITOR))
        if getattr(object_to_use, "grumbles", False):  # the actor is there, and its construction script had something to say
            a.made = object_to_use.cls
            raise RuntimeError("EditorActorSubsystem: Accessed None trying to read property Manager")
        return a

    @not_in_play
    def spawn_actor_from_class(self, actor_class, location, rotation=None, transient=False):
        assert transient
        a = actor_class(EDITOR)
        a.at, a.turn = location, rotation
        return a

    @not_in_play
    def destroy_actor(self, actor_to_destroy):
        take_out(actor_to_destroy)
        return True

    @not_in_play
    def get_all_level_actors(self):
        return list(EDITOR.actors)

    @not_in_play
    def set_selected_level_actors(self, actors_to_select):
        STATE["selected_actors"] = list(actors_to_select)

    @not_in_play
    def get_selected_level_actors(self):
        return list(STATE["selected_actors"])


class UnrealEditorSubsystem:
    view = (Vector(0, 0, 150), Rotator())

    def get_level_viewport_camera_info(self):
        return UnrealEditorSubsystem.view

    def set_level_viewport_camera_info(self, camera_location, camera_rotation):
        UnrealEditorSubsystem.view = (camera_location, camera_rotation)

    @not_in_play
    def get_editor_world(self):
        return EDITOR


DataValidationResult = enum("DataValidationResult", "INVALID", "VALID", "NOT_VALIDATED")
DataValidationUsecase = enum("DataValidationUsecase", "NONE", "MANUAL", "SAVE", "PRE_SUBMIT", "SCRIPT")


def uclass():
    return lambda type_: type_


def ufunction(meta=None, ret=None, params=None, override=None, static=None, pure=None, getter=None, setter=None):
    def made(f):
        f.over = override
        return f
    return made


class EditorValidatorBase(Object):
    def k2_can_validate(self, usecase):
        return True

    def k2_can_validate_asset(self, asset):
        return False

    def k2_validate_loaded_asset(self, asset):
        return DataValidationResult.NOT_VALIDATED

    def asset_fails(self, asset, message):
        assert isinstance(message, Text)
        self.said = ([message], [])

    def asset_warning(self, asset, message):
        assert isinstance(message, Text)
        self.said = ([], [message])

    def asset_passes(self, asset):
        self.said = ([], [])


class EditorValidatorSubsystem:
    """The project's own rules: S["rules"][asset] = ([errors], [warnings]), and the ones that Python added. An asset that no rule is about is
    not validated."""
    added = []

    def add_validator(self, validator):
        for name in ("k2_can_validate", "k2_can_validate_asset", "k2_validate_loaded_asset"):
            assert getattr(type(validator), name).over, "Unreal only calls what is marked as an override"
        self.added.append(validator)

    def is_object_valid(self, object, validation_usecase):
        errors, warnings = STATE["rules"].get(object.path, (None, []))
        for v in self.added:
            if v.k2_can_validate(validation_usecase) and v.k2_can_validate_asset(object):
                got = v.k2_validate_loaded_asset(object)
                assert (got == DataValidationResult.INVALID) == bool(v.said[0]), "it says one thing and answers another"
                errors, warnings = (errors or []) + v.said[0], warnings + v.said[1]
        if errors is None:
            return DataValidationResult.NOT_VALIDATED, [], []
        return DataValidationResult.INVALID if errors else DataValidationResult.VALID, [Text(e) for e in errors], [Text(w) for w in warnings]


class SkeletalMeshEditorSubsystem:
    def get_num_verts(self, mesh, lod_index):
        return mesh.verts


class StaticMeshEditorSubsystem:
    def get_lod_material_slot(self, mesh, lod_index, section_index):
        return section_index

    def get_number_materials(self, static_mesh):
        return 2

    def get_lod_count(self, static_mesh):
        return static_mesh.lods

    def get_number_verts(self, static_mesh, lod_index):
        return static_mesh.verts

    def get_nanite_settings(self, static_mesh):
        o = Object()
        o.props["enabled"] = static_mesh.nanite
        return o


class LevelEditorSubsystem:
    def get_active_viewport_config_key(self):
        return Name("FourPanes2x2.Viewport " + STATE.get("pane", "1"))

    def pilot_level_actor(self, actor_to_pilot, viewport_config_key="None"):
        STATE["pilot"] = actor_to_pilot

    def eject_pilot_level_actor(self, viewport_config_key="None"):
        STATE["pilot"] = None

    def set_exact_camera_view(self, exact_camera_view, viewport_config_key="None"):
        STATE["exact"] = exact_camera_view

    def get_exact_camera_view(self, viewport_config_key="None"):
        return STATE.get("exact", True)

    def editor_invalidate_viewports(self):
        pass

    def get_pilot_level_actor(self, viewport_config_key="None"):
        return STATE["pilot"]

    def __init__(self):
        self.on_map_opened = STATE["on_map_opened"]

    def is_in_play_in_editor(self):
        return bool(WORLDS)

    def editor_request_end_play(self):
        end_play()

    def editor_request_begin_play(self):
        STATE["play"] = "asked"


class EditorUtilitySubsystem:
    def __init__(self):
        self.on_end_pie = STATE["on_end_pie"]

    def spawn_and_register_tab_and_get_id(self, blueprint):
        w = STATE["widget"] = Object(None, "ReviewWidget")
        for name, cls in blueprint.widgets.items():
            BROWSERS.append(cls(w, name))
        STATE["tab"] = "ReviewTab"
        return w, "ReviewTab"

    def find_utility_widget_from_blueprint(self, blueprint):
        return STATE.get("widget")

    def does_tab_exist(self, new_tab_id):
        return STATE.get("tab") == new_tab_id

    def close_tab_by_id(self, new_tab_id):
        STATE["tab"] = None
        return True


_SUBSYSTEMS = {}


def get_editor_subsystem(cls):
    return _SUBSYSTEMS.setdefault(cls, cls())


class EditorLevelLibrary:
    @staticmethod
    def get_pie_worlds(include_dedicated_server):
        return [w for w in WORLDS if include_dedicated_server or w.kind != "server"]


class InternationalizationLibrary:
    @staticmethod
    def get_current_language():
        return STATE.get("language", "en")


DrawDebugTrace = enum("DrawDebugTrace", "NONE", "FOR_ONE_FRAME")
TraceTypeQuery = enum("TraceTypeQuery", "TRACE_TYPE_QUERY1", "TRACE_TYPE_QUERY2")


class HitResult(StructBase):
    def __init__(self, at, actor):
        self.parts = (True, False, 0.0, 0.0, at, at, Vector(), Vector(), None, actor, None, "None", "None", 0, 0, 0, Vector(), Vector())

    def to_tuple(self):
        return self.parts


class SystemLibrary:
    @staticmethod
    def get_frame_count():
        return STATE.get("turns", 0)

    @staticmethod
    def get_console_variable_int_value(variable_name):
        return STATE.setdefault("console", {"sg.EffectsQuality": 3, "fx.Niagara.SystemSimulation.AllowASyncSimCache": 1}).get(variable_name, 0)

    @staticmethod
    def execute_console_command(world_context_object, command, specific_player=None):
        name, value = command.split()
        STATE.setdefault("console", {})[name] = int(value)
        if name == "sg.EffectsQuality":
            STATE["console at"] = STATE.get("turns", 0)  # effects have it from a later turn on

    @staticmethod
    def line_trace_single(world_context_object, start, end, trace_channel, trace_complex, actors_to_ignore, draw_debug_type, ignore_self=True, trace_color=None, trace_hit_color=None, draw_time=5.0):
        """Everything with a mesh is a ball here, as large as the longest side of it."""
        import math
        a, b = (start.x, start.y, start.z), (end.x, end.y, end.z)
        long = math.dist(a, b)
        way, best = [(q - p) / long for p, q in zip(a, b)], None
        for actor in world_context_object.actors:
            part = actor.get_component_by_class(MeshComponent)
            if not part or not getattr(part, "mesh", None):
                continue
            middle, reach = actor.get_actor_bounds(False)
            c = (middle.x, middle.y, middle.z)
            far = sum((q - p) * w for p, q, w in zip(a, c, way))
            off = math.dist(c, [p + w * far for p, w in zip(a, way)])
            if far > 0 and off <= max(reach.x, reach.y, reach.z) and (best is None or far < best[0]):
                best = (far, actor)
        return HitResult(Vector(*[p + w * best[0] for p, w in zip(a, way)]), best[1]) if best else None

    @staticmethod
    def get_engine_version():
        return "5.8.1-12345678+++UE5+Release-5.8"

    @staticmethod
    def is_unattended():
        return bool(STATE.get("unattended"))

    @staticmethod
    def is_valid(object):
        return bool(object) and not object.dead

    @staticmethod
    def is_dedicated_server(world_context_object):
        return world_context_object.kind == "server"

    @staticmethod
    def is_server(world_context_object):
        return world_context_object.kind in ("server", "host", "alone")

    @staticmethod
    def is_standalone(world_context_object):
        return world_context_object.kind == "alone"

    @staticmethod
    def launch_url(url):
        STATE["opened"].append(url)

    @staticmethod
    def get_platform_user_name():
        return STATE.get("user", "sam.rivera")

    @staticmethod
    def get_system_path(object):
        """The asset's file on disk; it is there from the moment someone asks, as saved the last time."""
        path = os.path.join(PROJECT, "Content", *object.path.split("/")[2:]) + ".uasset"
        if not os.path.exists(path):
            save(object)
        return path


def save(asset):
    path = os.path.join(PROJECT, "Content", *asset.path.split("/")[2:]) + ".uasset"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write("%s %s" % (asset.path, sorted((k, str(v) if isinstance(v, (int, float, bool)) else str(vars(v))) for k, v in getattr(asset, "users", asset.props).items())))
        if getattr(asset, "logic", ""):
            f.write("\nLOGIC " + asset.logic.encode("utf-8").hex())
    STATE["dirty"].discard(asset.path)


class EditorLoadingAndSavingUtils:
    @staticmethod
    def get_dirty_map_packages():
        return [Package(p) for p in STATE.get("dirty_maps", ())]

    @staticmethod
    def get_dirty_content_packages():
        return [ASSETS[p] and Package(p) for p in STATE["dirty"]]


class Package:
    def __init__(self, path):
        self.path = path

    def get_path_name(self):
        return self.path


class AssetRegistryDependencyOptions:
    def __init__(self, include_soft_package_references=False, include_hard_package_references=False):
        self.hard = include_hard_package_references


class AssetRegistry:
    def get_assets_by_package_name(self, package_name, include_only_on_disk_assets=False, skip_ar_filtered_assets=True):
        return [AssetData(ASSETS[package_name])] if package_name in ASSETS else []

    def get_dependencies(self, package_name, dependency_options):
        assert dependency_options.hard
        return STATE.get("uses", {}).get(package_name)


class AssetRegistryHelpers:
    @staticmethod
    def get_asset_registry():
        return AssetRegistry()


class GameplayStatics:
    @staticmethod
    def get_time_seconds(world_context_object):
        return world_context_object.time

    @staticmethod
    def get_global_time_dilation(world_context_object):
        return world_context_object.dilation

    @staticmethod
    def set_global_time_dilation(world_context_object, time_dilation):
        world_context_object.dilation = max(0.0001, min(20.0, time_dilation))

    @staticmethod
    def get_player_controller(world_context_object, player_index):
        return getattr(world_context_object, "player", None)

    @staticmethod
    def get_player_camera_manager(world_context_object, player_index):
        return world_context_object.camera

    @staticmethod
    def create_sound2d(world_context_object, sound, volume_multiplier=1.0, pitch_multiplier=1.0, start_time=0.0, concurrency_settings=None, persist_across_level_transition=False, auto_destroy=True):
        return AudioComponent(sound)

    @staticmethod
    def get_all_actors_of_class(world_context_object, actor_class):
        return [a for a in world_context_object.actors if (getattr(a, "made", None) is actor_class if isinstance(actor_class, Class) else isinstance(a, actor_class))]


class LevelSequenceEditorBlueprintLibrary:
    current, frame = None, 0

    @classmethod
    def get_current_level_sequence(cls):
        return cls.current

    @classmethod
    def open_level_sequence(cls, level_sequence):
        cls.current = level_sequence
        return True

    @classmethod
    def pause(cls):
        pass

    @classmethod
    def set_current_time(cls, new_frame):
        cls.frame = new_frame

    @classmethod
    def set_global_position(cls, playback_params, time_unit=None):
        cls.frame = playback_params.frame.frame_number.value


class MovieSceneSequenceExtensions:
    @staticmethod
    def get_playback_start(sequence):
        return sequence.first

    @staticmethod
    def get_playback_end(sequence):
        return sequence.last

    @staticmethod
    def get_display_rate(sequence):
        r = Object()
        r.numerator, r.denominator = sequence.rate, 1
        return r


class EditorDialog:
    @staticmethod
    def show_message(title, message, message_type, default_value=None):
        STATE["asked"].append(str(message))
        return STATE["answers"].pop(0) if STATE["answers"] else (AppReturnType.OK if message_type is AppMsgType.OK else AppReturnType.NO)


class SourceControlState:
    def __init__(self, other):
        self.is_valid = self.is_source_controlled = self.is_current = True
        self.is_checked_out_other, self.checked_out_other = bool(other), other or ""
        self.is_checked_out = self.is_modified = self.is_added = False


class SourceControl:
    @staticmethod
    def is_enabled():
        return True

    @staticmethod
    def query_file_state(file, silent=False):
        return SourceControlState(STATE["others"].get(file))

    @staticmethod
    def query_file_states(files, silent=False):
        out = [SourceControlState(STATE["others"].get(f)) for f in files]
        for f, state in zip(files, out):
            state.is_modified = f in STATE["mine"]
            state.is_checked_out = state.is_modified or STATE["provider"].startswith("Git")  # as Unreal says it of every file in Git
        return out

    @staticmethod
    def is_available():
        return True

    @staticmethod
    def current_provider():
        return STATE["provider"]

    @staticmethod
    def mark_files_for_add(files, silent=False):
        assert all(os.path.isfile(f) and "\\" not in f for f in files), files
        STATE["added"] += files
        return True

    @staticmethod
    def check_in_files(files, description, silent=False, keep_checked_out=False):
        """Into the depot: a folder that several editors of a test have in common."""
        if STATE["offline"]:
            return False
        STATE["submitted"].append([description, [os.path.relpath(f, PROJECT).replace(os.sep, "/") for f in files]])
        for f in files if STATE["depot"] else []:
            to = os.path.join(STATE["depot"], os.path.relpath(f, PROJECT))
            os.makedirs(os.path.dirname(to), exist_ok=True)
            assert not os.path.exists(to), to  # nobody ever writes over what is there
            shutil.copyfile(f, to)
        if STATE["depot"] and os.environ.get("P4_KEPT"):  # what bin/p4 answers from
            kept = {}
            if os.path.exists(os.environ["P4_KEPT"]):
                with open(os.environ["P4_KEPT"], encoding="utf-8") as at:
                    kept = json.load(at)
            for f in files:
                kept.setdefault("/".join(f.split("/")[-2:]), []).insert(0, [len(STATE["submitted"]), STATE.get("user", "ada.b"), "add"])
            with open(os.environ["P4_KEPT"], "w", encoding="utf-8") as at:
                json.dump(kept, at)
        return True

    @staticmethod
    def sync_file(file, silent=False):
        if STATE["offline"]:
            return False
        at = os.path.join(STATE["depot"] or "", os.path.relpath(file, PROJECT))
        if STATE["depot"] and os.path.isdir(at):
            for d, _, names in os.walk(file):  # source control may, whatever a file says of itself
                for n in names:
                    os.chmod(os.path.join(d, n), 0o644)
            shutil.copytree(at, file, dirs_exist_ok=True, copy_function=shutil.copyfile)
        return True

    @staticmethod
    def check_out_or_add_file(file, silent=False):
        STATE["checked_out"].append(file)
        if os.environ.get("RK_READONLY") and os.path.isfile(file):
            os.chmod(file, 0o644)
        return True

    @staticmethod
    def last_error_msg():
        return "the server is not there" if STATE["offline"] else ""


class ScopedEditorTransaction:
    def __init__(self, name):
        self.name = name

    def __enter__(self):
        self.at = len(STATE["transactions"])
        STATE["transactions"].append(self.name)
        return self

    def __exit__(self, *_):
        return False

    def cancel(self):
        """None of it is a step for undo."""
        del STATE["transactions"][self.at:]


class ObjectExporterT3D:
    pass


class AssetExportTask(Object):
    can = ("object", "exporter", "filename", "automated", "prompt", "replace_identical")


class Exporter:
    @staticmethod
    def run_asset_export_task(task):
        asset, how = task.props["object"], task.props["exporter"]
        if asset is None:
            os._exit(139)  # as Unreal 5.8.4 does
        if isinstance(how, (SoundExporterWAV, TextureExporterPNG)):
            if type(asset) not in (SoundWave, Texture2D) or getattr(asset, "channels", 1) > 2 or asset.props.get("compression_settings") == TextureCompressionSettings.TC_HDR:
                return False
            with open(task.props["filename"], "wb") as f:
                f.write(wave(asset.seconds, asset.tone, asset.channels) if isinstance(asset, SoundWave) else asset.png())
            return True
        if not STATE["t3d"]:
            return False
        if isinstance(asset, (Material, NiagaraSystem)) and getattr(asset, "logic", ""):
            with open(task.props["filename"], "wb") as f:
                f.write(asset.logic.encode("utf-16"))
            return True
        if isinstance(asset, WidgetBlueprint) or getattr(asset, "cls", None):
            held = asset.variables if isinstance(asset, WidgetBlueprint) else asset.cls.defaults.props
            names = held if isinstance(asset, WidgetBlueprint) else [n for n in getattr(asset, "own", held) if n != "character_movement"]
            pin = lambda n: 'VarType=(PinCategory="%s")' % ("mcdelegate" if isinstance(held.get(n), DelegateBase) else "real")
            with open(task.props["filename"], "wb") as f:
                f.write((getattr(asset, "logic", "") + "".join('NewVariables(%d)=(VarName="%s",VarGuid=00,%s)\r\n' % (i, n, pin(n)) for i, n in enumerate(names))).encode("utf-16"))
            return True
        if not hasattr(asset, "users"):  # anything else: its plain numbers and words
            own = {"".join(x.capitalize() for x in k.split("_")): v for k, v in sorted((getattr(asset, "props", None) or {}).items()) if isinstance(v, (bool, int, float, str))}
            with open(task.props["filename"], "wb") as f:
                f.write(("Begin Object Class=/Script/Engine.%s Name=\"%s\"\r\n%sEnd Object\r\n" % (type(asset).__name__, asset.get_name(), "".join("   %s=%s\r\n" % (k, '"%s"' % v if isinstance(v, str) else v) for k, v in own.items()))).encode("utf-16"))
            return True
        names = "".join('SortedParameterOffsets(%d)=(Name="%s",Offset=%d)\r\n' % (i, n, i * 4) for i, n in enumerate(task.props["object"].users))
        with open(task.props["filename"], "wb") as f:
            f.write(("Begin Object Class=/Script/Niagara.NiagaraSystem\r\n" + names + "End Object\r\n").encode("utf-16"))
        return True


class Paths:
    @staticmethod
    def get_project_file_path():
        return PROJECT + "/Shooter.uproject"

    @staticmethod
    def project_dir():
        return PROJECT

    @staticmethod
    def project_content_dir():
        return PROJECT + "/Content"

    @staticmethod
    def project_saved_dir():
        return PROJECT + "/Saved"

    @staticmethod
    def convert_relative_path_to_full(path):
        return path


# ---------- the window ----------

class DelegateBase:
    """An event dispatcher of a Blueprint. Unreal 5.8.4 crashes when its Python is given the same one a second time."""
    times = 0

    def _given(self):
        self.times += 1
        if self.times > 1:
            os._exit(139)


class Delegate:
    def __init__(self, takes=1):
        self.calls, self.takes = [], takes

    def add_callable(self, f):
        """As Unreal counts them: the arguments with a name, and neither self nor *more."""
        has = getattr(f, "__func__", f).__code__.co_argcount - hasattr(f, "__self__")
        if has != self.takes:
            raise Exception("Callable has the incorrect number of arguments (expected %d, got %d)" % (self.takes, has))
        self.calls.append(f)

    def remove_callable(self, f):
        self.calls.remove(f)

    def fire(self, *a):
        for f in list(self.calls):
            f(*a)


STATE["on_end_pie"], STATE["on_map_opened"] = Delegate(), Delegate(2)
BROWSERS = []


class WebBrowser(Component):
    def __init__(self, outer=None, name=None):
        super().__init__(outer, name)
        self.on_console_message, self.on_url_changed, self.url, self.out = Delegate(3), Delegate(), "", []

    def load_url(self, new_url):
        assert not self.dead, "a browser that is gone"
        self.url = new_url
        if STATE.get("lost"):  # a browser that only just came up loses what it is given
            STATE["lost"] -= 1
            return
        self.title = "Reviews"
        self.out.append({"load": new_url})

    def get_title_text(self):
        return Text(getattr(self, "title", ""))

    def get_url(self):
        return self.url

    def execute_javascript(self, script_text):
        assert not self.dead, "a browser that is gone"
        self.out.append({"run": script_text})


class EditorUtilityWidgetBlueprint(Asset):
    def __init__(self, path):
        super().__init__(path)
        self.widgets = {}


if len(sys.argv) > 1 and os.path.exists(os.path.join(sys.argv[1], "..", "ReviewWindow.uasset")):  # the window's own tab, as the plugin has it
    EditorUtilityWidgetBlueprint("/BetterArtifacts/ReviewWindow").widgets["Page"] = WebBrowser


class EditorUtilityWidgetBlueprintFactory:
    pass


class AssetEditorSubsystem:
    def open_editor_for_assets(self, assets):
        for a in assets:
            STATE.setdefault("editors", []).append(["open", a.path])
            STATE["asleep"] = [x for x in STATE.get("asleep", ()) if x != a.path]
        return True

    def close_all_editors_for_asset(self, asset):
        STATE.setdefault("editors", []).append(["close", asset.path])
        return 1


class AssetTools:
    def create_asset(self, asset_name, package_path, asset_class, factory):
        if package_path.startswith("/Temp"):
            return None  # as in Unreal: nothing can be made there
        made = asset_class("%s/%s" % (package_path, asset_name))
        STATE["dirty"].add(made.path)
        return made

    def diff_assets(self, old_asset, new_asset, old_revision, new_revision):
        assert isinstance(old_revision, RevisionInfo) and isinstance(new_revision, RevisionInfo)
        if type(old_asset) is type(new_asset):  # Unreal does nothing, and says nothing, for two kinds
            STATE.setdefault("compared", []).append([old_asset.path, new_asset.path, old_revision.revision])


class RevisionInfo:
    def __init__(self, revision="", changelist=0, date=None):
        self.revision, self.changelist = revision, changelist


class AssetToolsHelpers:
    @staticmethod
    def get_asset_tools():
        return AssetTools()


class EditorUtilityLibrary:
    @staticmethod
    def find_source_widget_by_name(widget_blueprint, widget_name):
        return widget_blueprint.tree.get(widget_name) if isinstance(widget_blueprint, WidgetBlueprint) else widget_blueprint.widgets.get(widget_name)

    @staticmethod
    def add_source_widget(widget_blueprint, widget_class, widget_name, widget_parent_name):
        if isinstance(widget_blueprint, WidgetBlueprint):
            widget_blueprint.tree[widget_name] = widget_class(widget_blueprint, widget_name)
            return widget_blueprint.tree[widget_name]
        widget_blueprint.widgets[widget_name] = widget_class
        return widget_class

    @staticmethod
    def get_selected_asset_data():
        return [AssetData(a) for a in STATE["selected_assets"]]


class BlueprintEditorLibrary:
    @staticmethod
    def generated_class(blueprint_obj):
        return blueprint_obj.cls

    @staticmethod
    def compile_blueprint(blueprint):
        STATE["compiled"] = STATE.get("compiled", []) + [blueprint.get_name()]
        if isinstance(blueprint, WidgetBlueprint):
            blueprint._compile()


class ToolMenuEntry:
    def __init__(self, name="", type=None):
        self.name = name

    def set_label(self, label):
        self.label = label

    def set_tool_tip(self, tool_tip):
        pass

    def set_string_command(self, type, custom_type, string):
        self.command = string


class ToolMenu:
    def __init__(self):
        self.entries = []

    def add_section(self, section_name, label=""):
        pass

    def add_menu_entry(self, section_name, args):
        self.entries.append(args)


class ToolMenus:
    menus = {}

    @classmethod
    def get(cls):
        return cls()

    def extend_menu(self, name):
        return self.menus.setdefault(name, ToolMenu())

    def refresh_all_widgets(self):
        pass


def register_slate_post_tick_callback(f):
    TICKS.append(f)
    return f


def unregister_slate_post_tick_callback(handle):
    TICKS.remove(handle)


def log(m):
    LOG.append(str(m))


def log_warning(m):
    LOG.append("WARNING " + str(m))


def log_error(m):
    LOG.append("ERROR " + str(m))
    print("ERROR " + str(m), file=sys.stderr)


def engine_tick(real=1 / 30.0):
    """One turn of the engine: every game moves on, the level draws, pictures land, then the callbacks."""
    if STATE.get("compiling"):
        STATE["compiling"] -= 1  # shaders: the window is drawn meanwhile, and the level stands still
    else:
        for w in [EDITOR] + WORLDS:
            w.tick(real)
        for a in EDITOR.actors:
            for c in a.parts:
                if isinstance(c, WidgetComponent):
                    c.draw()
    if STATE.get("sounding") and STATE["sounding"].left is not None:
        STATE["sounding"].left -= real
        if STATE["sounding"].left <= 0:
            STATE["sounding"].left = None
    for t in TASKS:
        t.tick()
    TASKS[:] = [t for t in TASKS if not t.over]
    STATE["turns"] = STATE.get("turns", 0) + 1
    for f in list(TICKS):
        f(real)


def fire(world, asset, at=(100, 0, 150), life=0.4):
    """A shot in one of the games."""
    a = Actor(world)
    a.at = Vector(*at)
    c = NiagaraComponent(a, asset, world)
    c.life = life
    a.parts.append(c)
    return c



def open_level():
    """Another level: Unreal throws away what is inside the tab, and puts new things in a moment later."""
    for o in OBJECTS:
        if isinstance(o, WebBrowser) or o is STATE["widget"] or (isinstance(o, Actor) and o.get_world() is EDITOR):
            o.dead = True
    EDITOR.actors[:], EDITOR.effects[:] = [], []
    STATE["widget"], STATE["pilot"] = None, None
    STATE["on_map_opened"].fire("Other", False)


def tab_again():
    w = STATE["widget"] = Object(None, "ReviewWidgetAgain")
    BROWSERS.append(WebBrowser(w, "Page"))


def end_play():
    """The game ends. Returns the games that something still holds on to: in Unreal that is a crash."""
    import gc
    import weakref
    STATE["on_end_pie"].fire(False)
    watched = [(w.name_, weakref.ref(w)) for w in WORLDS]
    OBJECTS[:] = [o for o in OBJECTS if o.get_world() not in WORLDS]
    WORLDS[:] = []
    gc.collect()
    STATE["held"] = [name for name, ref in watched if ref()]
    return STATE["held"]


# ---------- Epic's Niagara Toolsets plugin, where a test turns it on ----------

class ToolCall(Object):
    pass


class Toolset:
    """The answers have the shape Unreal 5.8's own description of the plugin gives."""
    asked = []

    @classmethod
    def execute_tool(cls, toolset, tool, text, parent=None):
        assert toolset == "NiagaraToolsets.NiagaraToolset_System"
        asked, out, error = json.loads(text), None, ""
        cls.asked.append(tool)
        system = ASSETS.get(asked["system"]["refPath"].split(".")[0])
        if not isinstance(system, NiagaraSystem):
            error = "no such system"
        elif tool == "GetUserVariables":
            out = {"returnValue": {"userVariables": [cls.of(n, v) for n, v in system.users.items()]}}
        elif tool == "AddUserVariables":
            for v in asked["variablesToAdd"]:
                x = v["defaultValue"]["value"]
                if v["name"].replace("User.", "") in STATE["refused"]:
                    continue
                system.users["User." + v["name"].replace("User.", "")] = LinearColor(*[x[k] for k in "rgba"]) if "r" in x else Vector(x["x"], x["y"], x["z"]) if "x" in x else x["value"] != 0 if "Bool" in v["type"]["classStructOrEnum"]["refPath"] else x["value"]
                STATE["dirty"].add(system.path)
        r = ToolCall()
        r.props = {"error": error, "is_complete": True, "value": json.dumps(out)}
        return r

    @staticmethod
    def of(name, v):
        if isinstance(v, bool):
            path, x = "/Script/Niagara.NiagaraBool", {"value": -1 if v else 0}
        elif isinstance(v, int):
            path, x = "/Script/Niagara.NiagaraInt32", {"value": v}
        elif isinstance(v, float):
            path, x = "/Script/Niagara.NiagaraFloat", {"value": v}
        elif isinstance(v, LinearColor):
            path, x = "/Script/CoreUObject.LinearColor", {"r": v.r, "g": v.g, "b": v.b, "a": v.a}
        else:
            path, x = "/Script/CoreUObject.Vector", {"x": v.x, "y": v.y, "z": v.z}
        return {"name": name.replace("User.", ""), "type": {"classStructOrEnum": {"refPath": path}}, "defaultValue": {"struct": {"refPath": path}, "value": x}, "description": ""}


for shape in ("Sphere", "Cube", "Plane"):
    StaticMesh("/Engine/BasicShapes/" + shape, middle=(0, 0, 0))
TextureCube("/Engine/EditorMaterials/AssetViewer/EpicQuadPanorama_CC+EV1")
Material("/Engine/BasicShapes/BasicShapeMaterial", {"Color": LinearColor(1, 1, 1, 1)})
AnimSequence("/Engine/Tutorial/SubEditors/TutorialAssets/Character/Tutorial_Walk_Fwd", SkeletalMesh("/Engine/Tutorial/SubEditors/TutorialAssets/Character/TutorialTPP"), 32, 1.0667)
Texture2D("/Engine/EngineResources/DefaultTexture")
SoundWave("/Engine/EditorSounds/Notifications/CompileSuccess")
SoundCue("/Engine/EditorSounds/Notifications/CompileSuccess_Cue", seconds=0.3)


EDITOR = World("Level")

# the classes Unreal has these methods from
SkinnedMeshComponent, SceneCaptureComponent = SkeletalMeshComponent, SceneCaptureComponent2D
CharacterMovementComponent = Movement
MulticastDelegateBase, Controller = Delegate, PlayerController
