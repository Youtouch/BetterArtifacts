"""A stand-in for maya.cmds, for test/dcc.test.mjs. It has the commands engines/maya uses, with the flags of Autodesk's reference (Maya Tech Docs >
CommandsPython) by their long names and nothing else, so a flag that isn't documented fails here. It shows that the calls are the documented
ones, not that Maya does what is expected of them."""
import os

from picture import png

log, _file, _time, _range, _panels, _nodes, fail = [], [""], [1.0], [1.0, 48.0], {"modelPanel4": "modelPanel", "outlinerPanel1": "outlinerPanel"}, {}, [None]
_focus, _types, _attrs, lose = ["outlinerPanel1"], ["transform", "timeSliderBookmark"], {"defaultResolution.width": 1920, "defaultResolution.height": 1080}, [0]


def file(query=False, sceneName=False):
    assert query and sceneName
    return _file[0]


def currentTime(time=None, query=False, edit=False, update=True):
    if query:
        return _time[0]
    _time[0] = float(time)
    return _time[0]


def playbackOptions(query=False, minTime=None, maxTime=None):
    assert query
    return _range[0] if minTime else _range[1]


def getPanel(visiblePanels=False, withFocus=False, typeOf=None, type=None):
    if visiblePanels:
        return list(_panels)
    if withFocus:
        return _focus[0]
    return _panels[typeOf]


def modelPanel(panel, query=False, camera=False):
    assert _panels[panel] == "modelPanel" and query and camera
    return "|shotCam|shotCamShape"


def playblast(filename=None, format="movie", compression=None, frame=None, startTime=None, endTime=None, editorPanelName=None, widthHeight=(0, 0), percent=50, quality=None,
              framePadding=4, indexFromZero=False, rawFrameNumbers=False, offScreen=False, showOrnaments=True, viewer=True, forceOverwrite=False, clearCache=False, completeFilename=None):
    assert format == "image" and compression == "png" and _panels[editorPanelName] == "modelPanel" and 10 <= percent <= 100
    assert not viewer and all(isinstance(x, int) and x % 4 == 0 for x in widthHeight)
    if fail[0]:
        raise RuntimeError(fail[0])
    log.append("playblast %d-%d of %d, %dx%d" % (frame[0], frame[-1], len(frame), widthHeight[0], widthHeight[1]))
    for i, f in enumerate(sorted(frame)[:len(frame) - lose[0]]):
        _time[0] = float(f)
        png("%s.%0*d.png" % (filename, framePadding, f if rawFrameNumbers else i), widthHeight[0], widthHeight[1], f, _range[0], _range[1])
    return filename + ".####.png"


def allNodeTypes(includeAbstract=False):
    return _types


def ls(*names, type=None):
    return [n for n, t in _nodes.items() if t == type]


def createNode(type, name=None, parent=None, shared=False, skipSelect=False):
    assert type in _types
    n, k = name or type + "1", 1
    while n in _nodes:
        n, k = "%s%d" % (name, k), k + 1
    _nodes[n] = type
    if type == "timeSliderBookmark":
        for a in ("name", "color", "timeRangeStart", "timeRangeStop"):
            _attrs["%s.%s" % (n, a)] = None
    return n


def addAttr(node, longName=None, attributeType=None, defaultValue=None):
    _attrs["%s.%s" % (node, longName)] = defaultValue


def attributeQuery(attribute, node=None, exists=False):
    assert exists
    return "%s.%s" % (node, attribute) in _attrs


def getAttr(plug):
    return _attrs[plug]


def setAttr(plug, *value, type=None):
    if plug not in _attrs:
        raise RuntimeError("no attribute " + plug)
    assert (type == "string") == isinstance(value[0], str) and (type == "double3") == (len(value) == 3)
    _attrs[plug] = value[0] if len(value) == 1 else value


def delete(nodes):
    for n in nodes:
        del _nodes[n]
        for a in [a for a in _attrs if a.startswith(n + ".")]:
            del _attrs[a]


def undoInfo(openChunk=False, closeChunk=False):
    log.append("undo open" if openChunk else "undo close")
