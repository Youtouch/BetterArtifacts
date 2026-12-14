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


class EditorAssetLibrary:
    @staticmethod
    def load_asset(path):
        return ASSETS.get(path)

    @staticmethod
    def save_asset(path, only_if_is_dirty=True):
        SAVED.append(path)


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
    def project_dir():
        return Paths.ROOT + "/"

    @staticmethod
    def convert_relative_path_to_full(p):
        return p


class SystemLibrary:
    @staticmethod
    def get_engine_version():
        return "5.4.0-stand-in"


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
