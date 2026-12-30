"""A stand-in for Unreal's `unreal` module, enough for the review window (engines/unreal/ReviewWindow).

It keeps a level, a running game with a server and clients, Niagara effects that move by the frame, and a browser that is a
real page in the test (test/unreal-window.test.mjs). Pictures are files that say in words what a camera saw, so a test can
read which frame, camera, world and values a picture shows. Names and order of arguments follow Epic's Python reference.
"""
import json

import os
import sys

LOG, WORLDS, OBJECTS, TICKS, ASSETS = [], [], [], [], {}
STATE = {"answers": [], "asked": [], "transactions": [], "checked_out": [], "others": {}, "selected_actors": [], "selected_assets": [], "pilot": None, "play": None, "opened": [], "dirty": set(), "t3d": True, "modified": [], "refused": [], "held": [], "no_viewport": False}
PROJECT = os.environ.get("RK_PROJECT", "/tmp/rk-project")


class EnumBase:
    pass


def enum(name, *values):
    cls = type(name, (EnumBase,), {})
    for v in values:
        one = cls()
        one.name = v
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
    count = 0

    def __init__(self, outer=None, name=None):
        Object.count += 1
        self.outer, self.name_, self.dead, self.props = outer, name or "%s_%d" % (type(self).__name__, Object.count), False, {}
        OBJECTS.append(self)

    def get_name(self):
        return self.name_

    def get_path_name(self):
        return "%s.%s" % (self.outer.get_path_name(), self.name_) if self.outer else "/Temp/%s.%s" % (self.name_, self.name_)

    def get_outer(self):
        return self.outer

    def get_class(self):
        return self

    def get_world(self):
        o = self
        while o and not isinstance(o, World):
            o = o.outer
        return o

    def get_editor_property(self, name):
        if name not in self.props:
            raise Exception("%s: no property %s" % (type(self).__name__, name))
        return self.props[name]

    def set_editor_property(self, name, value, notify_mode=None):
        self.props[name] = value
        if notify_mode is not PropertyAccessChangeNotifyMode.NEVER and isinstance(self, Asset):
            STATE["dirty"].add(self.path)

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

class SubobjectDataSubsystem:
    def k2_gather_subobject_data_for_instance(self, actor):
        return [actor]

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


class NiagaraSystem(Asset):
    def __init__(self, path, users):
        super().__init__(path)
        self.users = users  # { "User.Width": 3.0 }


class Blueprint(Asset):
    pass


class StaticMesh(Asset):
    def __init__(self, path, lods=1, verts=24, nanite=False, middle=(0, 0, 50), reach=(50, 50, 50)):
        super().__init__(path)
        self.lods, self.verts, self.nanite, self.middle, self.reach = lods, verts, nanite, middle, reach


class SkeletalMesh(StaticMesh):
    pass


class AnimationAsset(Asset):
    pass


class AnimSequenceBase(AnimationAsset):
    def __init__(self, path, mesh, frames=30, seconds=1.0):
        super().__init__(path)
        self.mesh, self.frames, self.seconds = mesh, frames, seconds

    def get_play_length(self):
        return self.seconds


class AnimSequence(AnimSequenceBase):
    pass


class AnimationLibrary:
    @staticmethod
    def get_num_frames(a):
        return a.frames

    @staticmethod
    def get_num_keys(a):
        return a.frames + 1


class MaterialInterface(Asset):
    def get_base_material(self):
        m = self
        while isinstance(m, MaterialInstanceConstant):
            m = m.props["parent"]
        return m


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

    def set_scalar_parameter_value(self, name, value):
        assert isinstance(value, float)
        self.users[name] = value

    def set_vector_parameter_value(self, name, value):
        assert isinstance(value, LinearColor)
        self.users[name] = value


class MaterialEditingLibrary:
    @staticmethod
    def _all(m):
        out = {}
        while m:
            out = {**m.users, **out}
            m = m.props.get("parent")
        return out

    @classmethod
    def get_scalar_parameter_names(cls, m):
        return [Name(n) for n, v in cls._all(m).items() if isinstance(v, float)]

    @classmethod
    def get_vector_parameter_names(cls, m):
        return [Name(n) for n, v in cls._all(m).items() if isinstance(v, LinearColor)]

    @classmethod
    def get_material_default_scalar_parameter_value(cls, m, name):
        assert isinstance(m, Material)
        return m.users[name]

    get_material_default_vector_parameter_value = get_material_default_scalar_parameter_value

    @classmethod
    def get_material_instance_scalar_parameter_value(cls, m, name):
        assert isinstance(m, MaterialInstanceConstant)
        return cls._all(m)[name]

    get_material_instance_vector_parameter_value = get_material_instance_scalar_parameter_value

    @classmethod
    def set_material_instance_scalar_parameter_value(cls, m, name, value):
        if name not in STATE["refused"]:
            m.users[name] = value
            STATE["dirty"].add(m.path)
        return False  # whatever happened, as in some versions of Unreal

    set_material_instance_vector_parameter_value = set_material_instance_scalar_parameter_value

    @staticmethod
    def update_material_instance(m):
        STATE["updated"] = m.get_name()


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


class Texture2D(Asset):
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
    def get_type(x):
        t = MetasoundFrontendLiteralType
        return t.NONE if x.value is None else t.BOOLEAN if isinstance(x.value, bool) else t.INTEGER if isinstance(x.value, int) else t.FLOAT

    get_meta_sound_literal_as_float = get_meta_sound_literal_as_integer = get_meta_sound_literal_as_bool = staticmethod(lambda x: x.value)
    create_float_meta_sound_literal = create_int_meta_sound_literal = create_bool_meta_sound_literal = staticmethod(Literal)


class MetaSoundBuilder:
    def __init__(self, sound):
        self.sound = sound

    def get_graph_input_names(self):
        return ["UE.Source.OnPlay"] + list(self.sound.inputs), "Succeeded"

    def get_graph_input_default(self, name, page_name="None"):
        return Literal(self.sound.inputs.get(name)), "Succeeded"

    def set_graph_input_default(self, name, literal, page_name="None"):
        self.sound.inputs[name] = literal.value
        STATE["dirty"].add(self.sound.path)
        return "Succeeded"


class MetaSoundEditorSubsystem:
    def find_or_begin_building(self, sound):
        return MetaSoundBuilder(sound), "Succeeded"


class LevelEditorMiscSettings(Object):
    pass


MISC = LevelEditorMiscSettings()
MISC.props["enable_real_time_audio"] = False


class AudioRecordingExportType:
    WAV_FILE = "wav"


class AudioComponent(Object):
    """Heard only with real time audio on, and as loud as the sound's own volume makes it."""

    def __init__(self, sound):
        super().__init__(None, "audio")
        self.sound, self.inputs, self.left, self.ui = sound, dict(getattr(sound, "inputs", {})), None, False

    def set_ui_sound(self, on):
        self.ui = on

    def put(self, name, value):
        assert name in self.inputs, name
        self.inputs[name] = value

    set_float_parameter = set_int_parameter = set_bool_parameter = put

    def play(self, start=0.0):
        self.left = self.sound.seconds
        loud = self.sound.props.get("volume", self.sound.props.get("volume_multiplier"))
        on = self.ui and get_default_object(LevelEditorMiscSettings).props.get("enable_real_time_audio")
        STATE["heard"] = (self.sound, dict(self.inputs), self.sound.tone * loud * (self.inputs.get("Level") if isinstance(self.inputs.get("Level"), float) else 1.0) if on else 0.0)
        STATE["sounding"] = self

    def stop(self):
        self.left = None

    def is_playing(self):
        return self.left is not None


class AudioMixerLibrary:
    @staticmethod
    def start_recording_output(world, expected_duration, submix_to_record=None):
        assert STATE.get("recording") is None, "one recording at a time"
        STATE["recording"], STATE["heard"] = True, None

    @staticmethod
    def stop_recording_output(world, kind, name, path, submix_to_record=None, existing_sound_wave_to_overwrite=None):
        STATE["recording"] = None
        sound, inputs, tone = STATE["heard"] or (None, {}, 0.0)
        with open(os.path.join(path, name + ".wav"), "wb") as f:
            f.write(wave(sound.seconds if sound else 0.1, tone, 2, before=0.1))


class LevelSequence(Asset):
    first, last, rate = 100, 220, 60


class DataAsset(Asset):
    pass


class EditorAssetLibrary:
    @staticmethod
    def does_asset_exist(path):
        return path in ASSETS

    @staticmethod
    def load_asset(path):
        return ASSETS.get(path.split(".")[0])


def find_asset(path):
    return ASSETS.get(path)


def find_object(outer, name):
    return next((o for o in OBJECTS if not o.dead and o.get_path_name() == name), None)


class LevelEditorPlaySettings(Object):
    """Not a name in Unreal's Python: it is found by its path."""


PLAY = LevelEditorPlaySettings()
PLAY.props = {"RunUnderOneProcess": True}


CDOS = {}


def load_class(outer, name):
    return LevelEditorPlaySettings if name == "/Script/UnrealEd.LevelEditorPlaySettings" else None


def get_default_object(cls):
    if isinstance(cls, WidgetClass):
        return CDOS.setdefault(cls, Defaults(cls))
    return MISC if cls is LevelEditorMiscSettings else PLAY


def new_object(type, outer=None, name=""):
    return type(outer)


def ObjectIterator(type):
    return iter([o for o in OBJECTS if isinstance(o, type) and not o.dead])


# ---------- interface screens ----------

class Transform:
    pass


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

    def set_text(self, t):
        self.props["text"] = t

    def set_font(self, f):
        self.props["font"] = f

    def set_color_and_opacity(self, c):
        assert isinstance(c, SlateColor)
        self.props["color_and_opacity"] = c


class ProgressBar(Widget):
    own = {"percent": float, "fill_color_and_opacity": LinearColor}

    def set_percent(self, x):
        self.props["percent"] = x

    def set_fill_color_and_opacity(self, c):
        self.props["fill_color_and_opacity"] = c


class Image(Widget):
    own = {"color_and_opacity": LinearColor}

    def set_color_and_opacity(self, c):
        self.props["color_and_opacity"] = c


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
        self.props[name] = value
        STATE["dirty"].add(self.cls.blueprint.path)


class WidgetBlueprint(Blueprint):
    """tree: { name: widget }. variables with the name of a part in lower case go into its text before it is drawn."""
    def __init__(self, path, tree=(), variables=None, animations=None):
        super().__init__(path)
        self.tree, self.variables = {w.name_: w for w in tree}, dict(variables or {})
        self.cls = WidgetClass(self)
        for name, seconds in (animations or {}).items():
            WidgetAnimation(self.cls, name, seconds)


class WidgetBlueprintFactory:
    pass


class UserWidget(Widget):
    def __init__(self, outer, cls):
        super().__init__(outer)
        self.cls, self.props, self.playing, self.moment = cls, dict(cls.blueprint.variables), None, None
        self.tree = Object(self, "WidgetTree")
        self.inside = [w.copy(self.tree) for w in cls.blueprint.tree.values()]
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

    def pause_animation(self, a):
        assert self.playing[0] is a
        self.moment = [a.name_.replace("_INST", ""), round(self.playing[1], 4)]


class WidgetComponent(Object):
    def __init__(self, outer=None, name=None):
        super().__init__(outer, name)
        self.widget, self.target, self.size, self.behind, self.asked = None, None, Vector2D(500, 500), None, False

    def set_editor_property(self, name, value, notify_mode=None):
        self.props[name] = value
        if name == "widget_class":
            self.widget = UserWidget(self, value)

    def get_user_widget_object(self):
        return self.widget

    def set_widget(self, w):
        self.widget = w

    def set_draw_size(self, v):
        self.size = v

    def set_background_color(self, c):
        self.behind = c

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

class Component(Object):
    def __init__(self, outer=None, name=None):
        super().__init__(outer, name)
        self.at, self.turn = Vector(), Rotator()

    def get_world_location(self):
        return self.outer.at if isinstance(self.outer, Actor) else self.at

    def get_world_rotation(self):
        return self.outer.turn if isinstance(self.outer, Actor) else self.turn

    def set_world_location_and_rotation(self, at, turn, sweep, teleport):
        self.at, self.turn = at, turn


class CameraComponent(Component):
    field_of_view = 90.0

    def set_field_of_view(self, value):
        self.field_of_view = value

    def set_constraint_aspect_ratio(self, value):
        pass


class PrimitiveComponent(Component):
    def __init__(self, outer=None, name=None, **props):
        super().__init__(outer, name)
        self.props = {"only_owner_see": False, "owner_no_see": False, "first_person_primitive_type": 0, **props}

    def set_only_owner_see(self, on):
        self.props["only_owner_see"] = on


class MeshComponent(PrimitiveComponent):
    def __init__(self, outer, mesh):
        super().__init__(outer)
        self.mesh, self.lod, self.materials = mesh, 0, [None]
        self.props["static_mesh"] = mesh

    def get_num_materials(self):
        return len(self.materials)

    def get_material(self, i):
        return self.materials[i]

    def set_material(self, i, m):
        self.materials[i] = m

    def create_dynamic_material_instance(self, i, source_material=None, optional_name="None"):
        self.materials[i] = MaterialInstanceDynamic(self, source_material)
        return self.materials[i]

    def seen(self):
        m = self.materials[0]
        worn = {k: v if isinstance(v, float) else [round(v.r, 3), round(v.g, 3), round(v.b, 3), v.a] for k, v in m.users.items()} if isinstance(m, MaterialInstanceDynamic) else m.get_name() if m else None
        return {"asset": self.mesh.path, "at": self.outer.at.list(), "yaw": round(self.outer.turn.yaw, 2), "lod": self.lod, "wears": worn, "hidden": self.outer.hidden}


class StaticMeshComponent(MeshComponent):
    def set_forced_lod_model(self, n):
        assert 0 <= n <= self.mesh.lods
        self.lod = n


class SkeletalMeshComponent(MeshComponent):
    """Moves only when it is told to in the editor, and shows a new pose one turn after it was asked for."""
    asked = posed = 0.0
    lives = False
    anim = None

    def set_forced_lod(self, n):
        self.lod = n

    def get_num_lo_ds(self):
        return self.mesh.lods

    def get_skeletal_mesh_asset(self):
        return self.mesh

    def set_skinned_asset_and_update(self, mesh, reinit_pose=True):
        self.mesh = mesh

    def set_update_animation_in_editor(self, on):
        self.lives = on

    def override_animation_data(self, anim_to_play, is_looping=True, is_playing=True, position=0.0, play_rate=1.0):
        assert not is_playing
        self.anim, self.asked = anim_to_play, position

    def set_position(self, in_pos, fire_notifies=True):
        assert not fire_notifies and 0 <= in_pos <= self.anim.seconds
        self.asked = in_pos

    def world_tick(self, step):
        if self.lives:
            self.posed = self.asked

    def get_num_bones(self):
        return 12

    def get_bone_name(self, i):
        return Name("bone_%d" % i)

    def get_socket_location(self, name):
        return Vector(self.posed * 10, 0, 0)

    def seen(self):
        return dict(super().seen(), anim=self.anim and self.anim.path, seconds=round(self.posed, 4))


class FirstPersonPrimitiveType:
    NONE, FIRST_PERSON, WORLD_SPACE_REPRESENTATION = 0, 1, 2


class NiagaraComponent(Component):
    """Its age is counted in steps of the length it was told: what a picture shows is exact."""

    def __init__(self, outer, asset, world):
        super().__init__(outer)
        self.asset, self.values, self.age, self.paused, self.active, self.trail, self.life = asset, dict(asset.users), 0.0, False, True, [], 0.4
        world.effects.append(self)

    def get_asset(self):
        return self.asset

    def is_active(self):
        return self.active

    def set_paused(self, on):
        self.paused = on

    def set_force_solo(self, on):
        pass

    def set_auto_destroy(self, on):
        pass

    def set_random_seed_offset(self, n):
        pass

    def reinitialize_system(self):
        self.age, self.trail = 0.0, []

    def advance_simulation(self, ticks, seconds):
        if self.paused:
            return  # as in Unreal: a paused effect does not move
        for _ in range(ticks):
            self.age += seconds
            self.trail.append(self.get_world_location().list())

    def world_tick(self, step):
        if not self.paused and self.active:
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

    def set_variable_float(self, name, value):
        self._set("float", name, value)

    def set_variable_int(self, name, value):
        self._set("int", name, value)

    def set_variable_bool(self, name, value):
        self._set("bool", name, value)

    def set_variable_linear_color(self, name, value):
        self._set("color", name, value)

    def set_variable_vec3(self, name, value):
        self._set("vec3", name, value)

    def get_variable_float(self, name):
        return self._get(float, name)

    def get_variable_int(self, name):
        return self._get(int, name)

    def get_variable_bool(self, name):
        v, ok = self._get(bool, name)
        return v if ok else None

    def get_variable_color(self, name):
        return self._get(LinearColor, name)

    def get_variable_vec3(self, name):
        return self._get(Vector, name)


class Actor(Object):
    def __init__(self, world, label=""):
        super().__init__(world)
        self.at, self.turn, self.label, self.parts, self.scale, self.hidden = Vector(), Rotator(), label or self.name_, [], Vector(1, 1, 1), False
        world.actors.append(self)

    def get_actor_scale3d(self):
        return self.scale

    def set_actor_scale3d(self, scale):
        self.scale = scale

    def is_temporarily_hidden_in_editor(self, include_parent=False):
        return self.hidden

    def set_is_temporarily_hidden_in_editor(self, on):
        self.hidden = on

    def get_actor_bounds(self, only_colliding_components, include_from_child_actors=False):
        import math
        m, a = self.get_component_by_class(MeshComponent).mesh, math.radians(self.turn.yaw)
        x, y = m.middle[0], m.middle[1]
        return Vector(self.at.x + x * math.cos(a) - y * math.sin(a), self.at.y + x * math.sin(a) + y * math.cos(a), self.at.z + m.middle[2]), Vector(*m.reach)

    def get_actor_label(self):
        return self.label

    def set_actor_label(self, label, mark_dirty=True):
        self.label = label

    def get_actor_location(self):
        return self.at

    def get_actor_rotation(self):
        return self.turn

    def set_actor_location(self, at, sweep, teleport):
        self.at = at

    def set_actor_location_and_rotation(self, at, turn, sweep, teleport):
        self.at, self.turn = at, turn

    def call_method(self, name, args=(), kwargs={}):
        assert name == "AddComponentByClass" and args[0] is WidgetComponent
        if STATE.get("no_add"):
            raise Exception("no such function")
        self.parts.append(WidgetComponent(self))

    def get_components_by_class(self, cls):
        return [c for c in self.parts if isinstance(c, cls)]

    def get_component_by_class(self, cls):
        return next(iter(self.get_components_by_class(cls)), None)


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

    def get_attached_actors(self, reset=True, deep=False):
        return [self.gun]


class PlayerController(Object):
    def get_view_target(self):
        return self.pawn


class CameraActor(Actor):
    def __init__(self, world, label=""):
        super().__init__(world, label)
        self.camera_component = CameraComponent(self)
        self.parts.append(self.camera_component)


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
            "effects": [{"asset": c.asset.path, "frame": int(round(c.age * 60)), "at": c.get_world_location().list(),
                         "values": {k: (v if isinstance(v, (int, float, bool)) else v.list() if isinstance(v, Vector) else [round(v.r, 3), round(v.g, 3), round(v.b, 3)]) for k, v in c.values.items()}} for c in world.effects if not c.dead and c.active]}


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
        return start + text
    import struct
    import zlib
    n = seen["effects"][0]["frame"] if seen["effects"] else sum(json.dumps(seen["things"]).encode()) % 64 if seen["things"] else 0
    row = b"\0" + b"".join(bytes((40, 60, 90)) if x > n % 64 else bytes((255, 190, 90)) for x in range(64))
    part = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", 64, 36, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(row * 36)) + part(b"IEND", b"") + text


class AutomationLibrary:
    @staticmethod
    def take_high_res_screenshot(res_x, res_y, filename, camera=None, mask_enabled=False, capture_hdr=False, comparison_tolerance=None, comparison_notes="", delay=0.0, force_game_view=True):
        def do():
            if STATE["no_viewport"]:
                return
            with open(filename, "wb") as f:
                f.write(picture(b"\x89PNG", see(EDITOR, camera.at, camera.camera_component.field_of_view, camera.label)))
        STATE["pilot"] = None  # it takes the viewport's camera and doesn't give it back
        TASKS.append(Task(2, do))
        return TASKS[-1]


class RenderTarget(Object):
    seen = None


class SceneCaptureComponent2D(Component):
    def hide_component(self, c):
        self.props.setdefault("hidden", []).append(c)

    def clear_hidden_components(self):
        self.props["hidden"] = []

    def capture_scene(self):
        self.props["texture_target"].seen = see(self.get_world(), self.at, self.props["fov_angle"], "capture", self.props.get("hidden") or ())


class ImageWriteOptions:
    def __init__(self, format=None, on_complete=None, compression_quality=0, overwrite_file=True, async_=True):
        self.format = format


class ImageWriteBlueprintLibrary:
    @staticmethod
    def export_to_disk(texture, filename, options):
        with open(filename, "wb") as f:
            f.write(picture(b"\x89PNG" if options.format == DesiredImageFormat.PNG else b"\xff\xd8", texture.seen) + b" " * 5000)


class RenderingLibrary:
    @staticmethod
    def create_render_target2d(world, width=256, height=256, format=None):
        return RenderTarget(world)

    @staticmethod
    def release_render_target2d(target):
        target.dead = True

    @staticmethod
    def import_file_as_texture2d(world, filename):
        t = RenderTarget(world)
        with open(filename, "rb") as f:
            raw = f.read()
            t.seen = json.loads(raw[raw.index(b'{"'):].decode())
        return t


# ---------- the editor ----------

class EditorActorSubsystem:
    def spawn_actor_from_object(self, asset, at, turn=None, transient=False):
        assert transient, "a review must never leave an actor in the level"
        a = {StaticMesh: StaticMeshActor, SkeletalMesh: SkeletalMeshActor, AnimSequence: SkeletalMeshActor}.get(type(asset), NiagaraActor)(EDITOR)
        a.at, a.turn = at, turn
        if isinstance(asset, SkeletalMesh):
            a.parts.append(SkeletalMeshComponent(a, asset))
        elif isinstance(asset, StaticMesh):
            a.parts.append(StaticMeshComponent(a, asset))
        elif isinstance(asset, AnimSequenceBase) and asset.mesh:
            a.parts.append(SkeletalMeshComponent(a, asset.mesh))
        elif isinstance(asset, Blueprint) and getattr(asset, "mesh", None):
            a.parts.append(StaticMeshComponent(a, asset.mesh))
        if isinstance(asset, NiagaraSystem):
            a.parts.append(NiagaraComponent(a, asset, EDITOR))
        return a

    def spawn_actor_from_class(self, cls, at, turn=None, transient=False):
        assert transient
        a = cls(EDITOR)
        a.at, a.turn = at, turn
        return a

    def destroy_actor(self, a):
        a.dead = True
        EDITOR.actors.remove(a)
        for c in a.parts:
            c.dead = True
            if c in EDITOR.effects:
                EDITOR.effects.remove(c)
        return True

    def get_all_level_actors(self):
        return list(EDITOR.actors)

    def get_selected_level_actors(self):
        return [] if WORLDS else list(STATE["selected_actors"])


class UnrealEditorSubsystem:
    view = (Vector(0, 0, 150), Rotator())

    def get_level_viewport_camera_info(self):
        return UnrealEditorSubsystem.view

    def set_level_viewport_camera_info(self, at, turn):
        UnrealEditorSubsystem.view = (at, turn)

    def get_editor_world(self):
        return EDITOR


class StaticMeshEditorSubsystem:
    def get_lod_count(self, mesh):
        return mesh.lods

    def get_number_verts(self, mesh, lod):
        return mesh.verts

    def get_nanite_settings(self, mesh):
        o = Object()
        o.props["enabled"] = mesh.nanite
        return o


class LevelEditorSubsystem:
    def pilot_level_actor(self, actor, key="None"):
        STATE["pilot"] = actor

    def eject_pilot_level_actor(self, key="None"):
        STATE["pilot"] = None

    def set_exact_camera_view(self, on, key="None"):
        pass

    def editor_set_viewport_realtime(self, on, key="None"):
        pass

    def editor_invalidate_viewports(self):
        pass

    def get_pilot_level_actor(self, key="None"):
        return STATE["pilot"]

    def __init__(self):
        self.on_map_opened = STATE["on_map_opened"]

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

    def does_tab_exist(self, tab):
        return STATE.get("tab") == tab

    def close_tab_by_id(self, tab):
        STATE["tab"] = None
        return True


_SUBSYSTEMS = {}


def get_editor_subsystem(cls):
    return _SUBSYSTEMS.setdefault(cls, cls())


class EditorLevelLibrary:
    @staticmethod
    def get_pie_worlds(include_dedicated_server):
        return [w for w in WORLDS if include_dedicated_server or w.kind != "server"]


class SystemLibrary:
    @staticmethod
    def get_engine_version():
        return "5.8.1-12345678+++UE5+Release-5.8"

    @staticmethod
    def is_valid(o):
        return bool(o) and not o.dead

    @staticmethod
    def is_dedicated_server(w):
        return w.kind == "server"

    @staticmethod
    def is_server(w):
        return w.kind in ("server", "host", "alone")

    @staticmethod
    def is_standalone(w):
        return w.kind == "alone"

    @staticmethod
    def launch_url(url):
        STATE["opened"].append(url)

    @staticmethod
    def get_platform_user_name():
        return "sam.rivera"

    @staticmethod
    def get_system_path(o):
        """The asset's file on disk; it is there from the moment someone asks, as saved the last time."""
        path = os.path.join(PROJECT, "Content", *o.path.split("/")[2:]) + ".uasset"
        if not os.path.exists(path):
            save(o)
        return path


def save(asset):
    path = os.path.join(PROJECT, "Content", *asset.path.split("/")[2:]) + ".uasset"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write("%s %s" % (asset.path, sorted((k, str(v) if isinstance(v, (int, float, bool)) else str(vars(v))) for k, v in getattr(asset, "users", asset.props).items())))
    STATE["dirty"].discard(asset.path)


class EditorLoadingAndSavingUtils:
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


class AssetRegistryHelpers:
    @staticmethod
    def get_asset_registry():
        return AssetRegistryHelpers

    @staticmethod
    def get_dependencies(name, options):
        assert options.hard
        return STATE.get("uses", {}).get(name)


class GameplayStatics:
    @staticmethod
    def get_time_seconds(w):
        return w.time

    @staticmethod
    def get_global_time_dilation(w):
        return w.dilation

    @staticmethod
    def set_global_time_dilation(w, by):
        w.dilation = max(0.0001, min(20.0, by))

    @staticmethod
    def get_player_controller(w, index):
        return getattr(w, "player", None)

    @staticmethod
    def get_player_camera_manager(w, index):
        return w.camera

    @staticmethod
    def create_sound2d(world, sound, volume_multiplier=1.0, pitch_multiplier=1.0, start_time=0.0, concurrency_settings=None, persist_across_level_transition=False, auto_destroy=True):
        return AudioComponent(sound)

    @staticmethod
    def get_all_actors_of_class(w, cls):
        return [a for a in w.actors if isinstance(a, cls)]


class LevelSequenceEditorBlueprintLibrary:
    current, frame = None, 0

    @classmethod
    def get_current_level_sequence(cls):
        return cls.current

    @classmethod
    def open_level_sequence(cls, s):
        cls.current = s
        return True

    @classmethod
    def pause(cls):
        pass

    @classmethod
    def set_global_position(cls, p):
        cls.frame = p.frame.frame_number.value


class MovieSceneSequenceExtensions:
    @staticmethod
    def get_playback_start(s):
        return s.first

    @staticmethod
    def get_playback_end(s):
        return s.last

    @staticmethod
    def get_display_rate(s):
        r = Object()
        r.numerator, r.denominator = s.rate, 1
        return r


class EditorDialog:
    @staticmethod
    def show_message(title, text, kind, default=None):
        STATE["asked"].append(str(text))
        return STATE["answers"].pop(0) if STATE["answers"] else (AppReturnType.OK if kind is AppMsgType.OK else AppReturnType.NO)


class SourceControlState:
    def __init__(self, other):
        self.is_valid = self.is_source_controlled = self.is_current = True
        self.is_checked_out_other, self.checked_out_other = bool(other), other or ""


class SourceControl:
    @staticmethod
    def is_enabled():
        return True

    @staticmethod
    def query_file_state(file, silent=False):
        return SourceControlState(STATE["others"].get(file))

    @staticmethod
    def check_out_or_add_file(file, silent=False):
        STATE["checked_out"].append(file)
        return True

    @staticmethod
    def last_error_msg():
        return ""


class ScopedEditorTransaction:
    def __init__(self, name):
        self.name = name

    def __enter__(self):
        STATE["transactions"].append(self.name)

    def __exit__(self, *_):
        return False


class ObjectExporterT3D:
    pass


class AssetExportTask(Object):
    pass


class Exporter:
    @staticmethod
    def run_asset_export_task(task):
        asset, how = task.props["object"], task.props["exporter"]
        if isinstance(how, (SoundExporterWAV, TextureExporterPNG)):
            if type(asset) not in (SoundWave, Texture2D) or getattr(asset, "channels", 1) > 2 or asset.props.get("compression_settings") == TextureCompressionSettings.TC_HDR:
                return False
            with open(task.props["filename"], "wb") as f:
                f.write(wave(asset.seconds, asset.tone, asset.channels) if isinstance(asset, SoundWave) else asset.png())
            return True
        if not STATE["t3d"]:
            return False
        if isinstance(asset, WidgetBlueprint):
            with open(task.props["filename"], "wb") as f:
                f.write("".join('NewVariables(%d)=(VarName="%s",VarGuid=00)\r\n' % (i, n) for i, n in enumerate(asset.variables)).encode("utf-16"))
            return True
        names = "".join('SortedParameterOffsets(%d)=(Name="%s",Offset=%d)\r\n' % (i, n, i * 4) for i, n in enumerate(task.props["object"].users))
        with open(task.props["filename"], "wb") as f:
            f.write(("Begin Object Class=/Script/Niagara.NiagaraSystem\r\n" + names + "End Object\r\n").encode("utf-16"))
        return True


class Paths:
    @staticmethod
    def project_dir():
        return PROJECT

    @staticmethod
    def project_saved_dir():
        return PROJECT + "/Saved"

    @staticmethod
    def convert_relative_path_to_full(p):
        return p


# ---------- the window ----------

class Delegate:
    def __init__(self):
        self.calls = []

    def add_callable(self, f):
        self.calls.append(f)

    def remove_callable(self, f):
        self.calls.remove(f)

    def fire(self, *a):
        for f in list(self.calls):
            f(*a)


STATE["on_end_pie"], STATE["on_map_opened"] = Delegate(), Delegate()
BROWSERS = []


class WebBrowser(Component):
    def __init__(self, outer=None, name=None):
        super().__init__(outer, name)
        self.on_console_message, self.on_url_changed, self.url, self.out = Delegate(), Delegate(), "", []

    def load_url(self, url):
        assert not self.dead, "a browser that is gone"
        self.url = url
        self.out.append({"load": url})

    def get_url(self):
        return self.url

    def execute_javascript(self, script):
        assert not self.dead, "a browser that is gone"
        self.out.append({"run": script})


class EditorUtilityWidgetBlueprint(Asset):
    def __init__(self, path):
        super().__init__(path)
        self.widgets = {}


class EditorUtilityWidgetBlueprintFactory:
    pass


class AssetTools:
    def create_asset(self, name, place, cls, factory):
        return cls("%s/%s" % (place, name))


class AssetToolsHelpers:
    @staticmethod
    def get_asset_tools():
        return AssetTools()


class EditorUtilityLibrary:
    @staticmethod
    def find_source_widget_by_name(blueprint, name):
        return blueprint.tree.get(name) if isinstance(blueprint, WidgetBlueprint) else blueprint.widgets.get(name)

    @staticmethod
    def add_source_widget(blueprint, cls, name, parent):
        if isinstance(blueprint, WidgetBlueprint):
            blueprint.tree[name] = cls(blueprint, name)
            return blueprint.tree[name]
        blueprint.widgets[name] = cls
        return cls

    @staticmethod
    def get_selected_assets():
        return list(STATE["selected_assets"])


class BlueprintEditorLibrary:
    @staticmethod
    def generated_class(b):
        return b.cls

    @staticmethod
    def compile_blueprint(b):
        STATE["compiled"] = STATE.get("compiled", []) + [b.get_name()]


class ToolMenuEntry:
    def __init__(self, name="", type=None):
        self.name = name

    def set_label(self, t):
        self.label = t

    def set_tool_tip(self, t):
        pass

    def set_string_command(self, kind, custom, text):
        self.command = text


class ToolMenu:
    def __init__(self):
        self.entries = []

    def add_section(self, name, label=""):
        pass

    def add_menu_entry(self, section, entry):
        self.entries.append(entry)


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
Material("/Engine/BasicShapes/BasicShapeMaterial", {"Color": LinearColor(1, 1, 1, 1)})
AnimSequence("/Engine/Tutorial/SubEditors/TutorialAssets/Character/Tutorial_Walk_Fwd", SkeletalMesh("/Engine/Tutorial/SubEditors/TutorialAssets/Character/TutorialTPP"), 32, 1.0667)
Texture2D("/Engine/EngineResources/DefaultTexture")
SoundWave("/Engine/EditorSounds/Notifications/CompileSuccess")
SoundCue("/Engine/EditorSounds/Notifications/CompileSuccess_Cue", seconds=0.3)


EDITOR = World("Level")
