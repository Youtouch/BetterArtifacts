"""A tiny stand-in for Unreal's Python module, enough to run review_kit_bridge's logic outside the editor."""
import contextlib


class EnumBase:
    def __init__(self, name):
        self.name = name


class LinearColor:
    def __init__(self, r=0.0, g=0.0, b=0.0, a=1.0):
        self.r, self.g, self.b, self.a = r, g, b, a


class Color:
    def __init__(self, r=0, g=0, b=0, a=255):
        self.r, self.g, self.b, self.a = r, g, b, a


class Name(str):
    pass


class Text(str):
    pass


class Obj:
    def __init__(self, **props):
        self.__dict__["props"] = props

    def get_editor_property(self, name):
        import copy
        v = self.props[name]
        return copy.deepcopy(v) if isinstance(v, Obj) else v  # structs come back as copies

    def set_editor_property(self, name, value):
        if name not in self.props:
            raise AttributeError(name)
        self.props[name] = value

    def modify(self):
        pass

    def get_name(self):
        return self.props.get("_name", "Asset")


ASSETS = {}
LOG = []
SAVED = []


class StructBase:
    """What a struct that was made in the editor is, to Python."""


class EditorAssetLibrary:
    @staticmethod
    def load_asset(path):
        return ASSETS.get(path)

    @staticmethod
    def save_asset(path, only_if_is_dirty=True):
        SAVED.append(path)


def load_asset(name):
    return EditorAssetLibrary.load_asset(name)


@contextlib.contextmanager
def ScopedEditorTransaction(name):
    yield


class AutomationLibrary:
    @staticmethod
    def take_high_res_screenshot(w, h, f):
        LOG.append(("shot", f))
        PENDING_SHOTS.append(f)  # the real one lands a frame or two later


PENDING_SHOTS = []
TICKS = []
DIALOG = {"answer": "YES", "asked": []}


def land_shots():
    while PENDING_SHOTS:
        with open(PENDING_SHOTS.pop(0), "wb") as f:
            f.write(b"\x89PNG")


class Paths:
    ROOT = "/tmp"

    @staticmethod
    def project_saved_dir():
        return Paths.ROOT + "/Saved"

    @staticmethod
    def project_dir():
        return Paths.ROOT + "/"

    @staticmethod
    def convert_relative_path_to_full(p):
        return p


class SystemLibrary:
    @staticmethod
    def get_engine_version():
        return "5.4.0-stand-in"

    @staticmethod
    def is_unattended():
        return False


class AppMsgType:
    YES_NO = "YES_NO"
    OK = "OK"


class AppReturnType:
    YES = "YES"
    NO = "NO"


class EditorDialog:
    @staticmethod
    def show_message(title, text, kind):
        DIALOG["asked"].append(text)
        return DIALOG["answer"]


def register_slate_post_tick_callback(fn):
    TICKS.append(fn)
    return len(TICKS)


def unregister_slate_post_tick_callback(handle):
    TICKS[handle - 1] = None


def log(m):
    LOG.append(m)


def log_warning(m):
    LOG.append("WARN " + m)


# ---------- what review_kit_panel uses. Names and signatures from Epic's Python API reference
# (dev.epicgames.com/documentation/en-us/unreal-engine/python-api): ToolMenus, ToolMenu, ToolMenuEntry, EditorDialog, ... ----------

class Object:
    """A class made in Python, with its uproperties."""

    def get_editor_property(self, name):
        return self.__dict__.get(name, "")

    def set_editor_property(self, name, value):
        assert isinstance(getattr(type(self), name), uproperty), name
        self.__dict__[name] = value


class uproperty:
    def __init__(self, type, meta=None, getter=None, setter=None):
        self.type, self.meta = type, meta


def uclass():
    return lambda cls: cls


def new_object(type, outer=None, name="None"):
    return type()


class EditorDialogLibraryObjectDetailsViewOptions:
    def __init__(self, show_object_name=False, allow_search=False, allow_resizing=False, min_width=0, min_height=0, value_column_width_ratio=0.0):
        pass


FORMS = []  # what the next forms get filled in with: {property: text}, or None for Cancel


def _show_object_details_view(title, out_object, options=None):
    DIALOG["asked"].append(title)
    put = FORMS.pop(0)
    for k, v in (put or {}).items():
        out_object.set_editor_property(k, v)
    return put is not None


EditorDialog.show_object_details_view = staticmethod(_show_object_details_view)


class MultiBlockType:
    MENU_ENTRY = "MENU_ENTRY"


class ToolMenuStringCommandType:
    COMMAND, PYTHON, CUSTOM = "COMMAND", "PYTHON", "CUSTOM"


class ToolMenuEntry:
    def __init__(self, name="None", type=None):
        self.name, self.type, self.label, self.tip, self.command = name, type, "", "", None

    def set_label(self, label):
        self.label = label

    def set_tool_tip(self, tool_tip):
        self.tip = tool_tip

    def set_string_command(self, type, custom_type, string):
        assert type == ToolMenuStringCommandType.PYTHON
        self.command = string


class ToolMenu:
    def __init__(self, name):
        self.menu_name, self.sections = name, {}  # {section: [label, [entries and (label, tip, ToolMenu)]]}

    def add_section(self, section_name, label="", insert_name="None", insert_type=None, alignment=None):
        self.sections.setdefault(section_name, ["", []])[0] = label

    def add_menu_entry(self, section_name, args):
        self.sections.setdefault(section_name, ["", []])[1].append(args)

    def add_sub_menu(self, owner, section_name, name, label, tool_tip=""):
        menu = ToolMenus.get().extend_menu(f"{self.menu_name}.{name}")
        self.sections.setdefault(section_name, ["", []])[1].append((label, tool_tip, menu))
        return menu


class ToolMenus:
    one = None

    def __init__(self):
        self.menus = {}

    @classmethod
    def get(cls):
        cls.one = cls.one or cls()
        return cls.one

    def extend_menu(self, name):
        return self.menus.setdefault(name, ToolMenu(name))

    def remove_section(self, menu_name, section):
        self.menus[menu_name].sections.pop(section, None)

    def refresh_all_widgets(self):
        pass


class UnrealEditorSubsystem:
    level = "/Game/Maps/Town"

    def get_editor_world(self):
        name = self.level

        class World:
            def get_path_name(self):
                return f"{name}.{name.rsplit('/', 1)[-1]}"
        return World()


class LevelEditorSubsystem:
    def load_level(self, asset_path):
        UnrealEditorSubsystem.level = asset_path
        return True


class Actor:
    def __init__(self, name, label):
        self.name, self.label = name, label

    def get_name(self):
        return self.name

    def get_actor_label(self):
        return self.label


class EditorActorSubsystem:
    actors, selected = [], []

    def get_all_level_actors(self):
        return self.actors

    def set_selected_level_actors(self, actors_to_select):
        EditorActorSubsystem.selected = [a.name for a in actors_to_select]


def get_editor_subsystem(subsystem):
    return subsystem()


class EditorLoadingAndSavingUtils:
    saved = True  # False when they press Cancel

    @classmethod
    def save_dirty_packages_with_dialog(cls, save_map_packages, save_content_packages):
        return cls.saved


BROWSED, OPENED = [], []
EditorAssetLibrary.does_asset_exist = staticmethod(lambda asset_path: asset_path in ASSETS)
EditorAssetLibrary.sync_browser_to_objects = staticmethod(lambda asset_paths: BROWSED.extend(asset_paths))
SystemLibrary.launch_url = staticmethod(lambda url: OPENED.append(url))
