"""A stand-in for Nuke's Python module, for test/dcc.test.mjs. It has the calls engines/nuke uses, with the names and arguments of Foundry's
reference (learn.foundry.com/nuke/developers/latest/pythondevguide/_autosummary/nuke.<name>.html) and nothing else, so a call or a knob
that isn't documented fails here. It shows that the calls are the documented ones, not that Nuke does what is expected of them."""
import os

from picture import png

log, _undo, _groups = [], [0], []
KNOBS = {  # knob names from the node reference (learn.foundry.com/nuke/content/reference_guide/...)
    "Write": {"channels": "rgb", "file": "", "file_type": "", "colorspace": "default", "raw": False, "create_directories": False, "views": "", "use_limit": False},
    "Reformat": {"type": "to format", "format": "", "box_width": 200, "box_height": 200, "box_fixed": False, "resize": "width", "center": True, "box_pixel_aspect": 1},
    "StickyNote": {"label": "", "note_font_size": 11}, "Grade": {}, "Viewer": {}, "Group": {},
    "Root": {"name": "", "fps": 24.0, "first_frame": 1, "last_frame": 100}}


class String_Knob:
    def __init__(self, name, label=""):
        self._name, self._value, self.visible = name, "", True

    def value(self):
        return self._value

    def setValue(self, val):
        self._value = val
        return True

    def setVisible(self, visible):
        self.visible = visible


class Node:
    def __init__(self, kind, name, parent=None, **knobs):
        self._kind, self._name, self._parent, self._inputs, self._at, self._knobs = kind, name, parent, {}, (0, 0), {}
        self._size, self._aspect, self._children = (2048, 1152), 1, []
        for k, v in dict(KNOBS[kind], **knobs).items():
            if k not in KNOBS[kind]:
                raise ValueError("%s has no knob %s" % (kind, k))
            self._knobs[k] = String_Knob(k)
            self._knobs[k].setValue(v)

    def __getitem__(self, name):
        return self._knobs[name]  # a KeyError stands for Nuke's NameError

    def knob(self, p):
        return self._knobs.get(p)

    def addKnob(self, k):
        self._knobs[k._name] = k

    def Class(self):
        return self._kind

    def name(self):
        return self._name

    def fullName(self):
        return (self._parent.fullName() + "." if self._parent and self._parent._kind == "Group" else "") + self._name

    def parent(self):
        return self._parent

    def input(self, i):
        return self._inputs.get(i)

    def setInput(self, i, node):
        assert not node or node._parent is self._parent, "nodes of different groups can't be connected"
        self._inputs[i] = node
        return True

    def width(self):
        return self._size[0]

    def height(self):
        return self._size[1]

    def pixelAspect(self):
        return self._aspect

    def xpos(self):
        return self._at[0]

    def ypos(self):
        return self._at[1]

    def setXYpos(self, x, y):
        self._at = (x, y)

    def begin(self):  # Group and Root
        assert self._kind in ("Group", "Root")
        _groups.append(self)
        return self

    def end(self):
        assert _groups.pop() is self


class _Root(Node):
    _frame, _modified = 1, False

    def firstFrame(self):
        return self._knobs["first_frame"].value()

    def lastFrame(self):
        return self._knobs["last_frame"].value()

    def setFrame(self, n):
        self._frame = n

    def modified(self):
        return self._modified

    def setModified(self, b):
        self._modified = b


_root = _Root("Root", "root")


class _Nodes:
    def __getattr__(self, kind):
        if kind not in KNOBS:
            raise AttributeError(kind)

        def make(**knobs):
            group = _groups[-1] if _groups else _root
            node = Node(kind, "%s%d" % (kind, len(group._children) + 1), group, **knobs)
            group._children.append(node)
            _root._modified = True
            if not _undo[0]:
                log.append("undoable: " + kind)
            return node
        return make


nodes = _Nodes()


class Undo:
    def begin(self):
        log.append("undo begin")

    def end(self):
        log.append("undo end")

    def disable(self):
        _undo[0] += 1

    def enable(self):
        _undo[0] -= 1


class ViewerWindow:
    def __init__(self, node, view="main"):
        self._node, self._view, self._active = node, view, 0

    def activeInput(self, secondary=False):
        return self._active

    def node(self):
        return self._node

    def view(self):
        return self._view


class Menu:
    def __init__(self):
        self.items = {}

    def addMenu(self, name):
        return self.items.setdefault(name, Menu())

    def addCommand(self, name, command=None, shortcut=None, icon=None, tooltip=None, index=None, readonly=None):
        self.items[name] = command


_viewer, _selected, _menus, fail = [None], [None], {"Nuke": Menu()}, [None]


def menu(name):
    return _menus[name]


def root():
    return _root


def frame(f=None):
    if f is not None:
        _root._frame = f
    return _root._frame


def views():
    return ["main"]


def activeViewer():
    return _viewer[0]


def selectedNode():
    if not _selected[0]:
        raise ValueError("no node selected")
    return _selected[0]


def allNodes(filter=None, group=None, recurseGroups=False):
    return [n for n in (group or _root)._children if not filter or n.Class() == filter]


def toNode(s):
    return next((n for n in _root._children if n.name() == s), None)


def delete(n):
    n._parent._children.remove(n)


def getInput(prompt, default):
    return default


def execute(nameOrNode, start, end, incr, views, continueOnError=False):
    n = nameOrNode
    assert n.Class() == "Write" and n["file_type"].value() == "png" and isinstance(views, list)
    if fail[0]:
        raise RuntimeError(fail[0])
    source = n.input(0)
    w, h = source.width(), source.height()
    if source.Class() == "Reformat":
        assert source["type"].value() == "to box"
        of = source.input(0)
        w = source["box_width"].value()
        h = round(w * of.height() / (of.width() * of.pixelAspect()))
        source = of
    log.append("render %s %d-%d x%d %s" % (source.name(), start, end, incr, views[0]))
    for f in range(start, end + 1, incr):
        path = n["file"].value() % f
        assert os.path.isdir(os.path.dirname(path)), "no such folder"
        png(path, w, h, f, _root.firstFrame(), _root.lastFrame())
