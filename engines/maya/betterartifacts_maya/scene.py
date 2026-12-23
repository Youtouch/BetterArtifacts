"""The Maya side of review_desk.py. Only commands from Autodesk's reference (Maya Tech Docs > CommandsPython, such as
https://help.autodesk.com/cloudhelp/2025/ENU/Maya-Tech-Docs/CommandsPython/playblast.html) and OpenMaya.MTime. A time slider bookmark is a
timeSliderBookmark node with name, color, timeRangeStart and timeRangeStop, as Autodesk's forum has it:
https://forums.autodesk.com/t5/maya-programming-forum/timeslider-marker-scripting/td-p/10836230"""
import os
import re
import shutil
import tempfile

from maya import cmds
from maya.api import OpenMaya

from .review_desk import Problem, line_of
from .review_notes import RGB

TAG = "betterartifactsReview"  # an attribute on the bookmarks this makes
BOOKMARK = "timeSliderBookmark"


class Scene:
    def place(self):
        path = cmds.file(query=True, sceneName=True)
        if not path:
            raise Problem("Save the scene first: its pictures and pages go in a review folder beside it")
        folder, file = os.path.split(path)
        return folder, os.path.splitext(file)[0]

    def frame(self):
        return int(round(cmds.currentTime(query=True)))

    def go(self, frame, _take):
        cmds.currentTime(frame, edit=True)

    def range(self):
        return int(cmds.playbackOptions(query=True, minTime=True)), int(cmds.playbackOptions(query=True, maxTime=True))

    def fps(self):
        return OpenMaya.MTime(1.0, OpenMaya.MTime.kSeconds).asUnits(OpenMaya.MTime.uiUnit())

    def panel(self):
        """The 3D view the artist used last, or the first one on screen."""
        seen = cmds.getPanel(visiblePanels=True) or []
        last = cmds.getPanel(withFocus=True)
        views = [p for p in [last] + seen if p and cmds.getPanel(typeOf=p) == "modelPanel"]
        if not views:
            raise Problem("There is no 3D view on screen. Open one and try again")
        return views[0]

    def take(self, folder, frames, width):
        """A playblast of the view, with the shape of the render settings. No heads-up display, and no viewer opens."""
        panel, now = self.panel(), cmds.currentTime(query=True)
        full, high = (max(1, cmds.getAttr("defaultResolution." + k)) for k in ("width", "height"))
        size = [max(4, int(round(min(width, full) * k / 4.0)) * 4) for k in (1.0, high / float(full))]  # Windows wants sizes that divide by 4
        temp = tempfile.mkdtemp(prefix="review-")
        try:
            cmds.playblast(filename=os.path.join(temp, "f").replace("\\", "/"), format="image", compression="png", frame=frames, editorPanelName=panel,
                           widthHeight=size, percent=100, quality=100, framePadding=4, offScreen=True, showOrnaments=False, viewer=False, forceOverwrite=True)
            made = sorted((f for f in os.listdir(temp) if f.lower().endswith(".png")), key=number)
            if len(made) != len(frames):
                raise Problem("Maya made %d of %d pictures. Nothing was added" % (len(made), len(frames)))
            for i, f in enumerate(made):
                shutil.move(os.path.join(temp, f), os.path.join(folder, "%04d.png" % i))
        except RuntimeError as e:
            raise Problem("Maya couldn't make the playblast: %s" % (str(e).strip() or "no reason given"))
        finally:
            cmds.currentTime(now, edit=True)
            shutil.rmtree(temp, ignore_errors=True)
        camera = cmds.modelPanel(panel, query=True, camera=True) or ""
        return camera.split("|")[-1], {"camera": camera}

    # ---------- bookmarks ----------

    def _has_bookmarks(self):
        return BOOKMARK in (cmds.allNodeTypes() or [])

    def _bookmarks(self):
        return cmds.ls(type=BOOKMARK) or [] if self._has_bookmarks() else []

    def _ours(self, node):
        return cmds.attributeQuery(TAG, node=node, exists=True)

    def moments(self, first, last):
        """The artist's own bookmarks that start in the range."""
        out = [(int(cmds.getAttr(n + ".timeRangeStart")), cmds.getAttr(n + ".name") or "") for n in self._bookmarks() if not self._ours(n)]
        return sorted(m for m in out if first <= m[0] <= last)

    def show_notes(self, notes):
        timed = [n for n in notes if n["frames"]]
        if not self._has_bookmarks():
            return "To see them on the time slider too, load timeSliderBookmark in Windows > Settings/Preferences > Plug-in Manager." if timed else ""
        cmds.undoInfo(openChunk=True)
        try:
            self._remove()
            for n in timed:
                for first, last in n["frames"]:
                    node = cmds.createNode(BOOKMARK, name="reviewNote", skipSelect=True)
                    cmds.addAttr(node, longName=TAG, attributeType="bool", defaultValue=True)
                    cmds.setAttr(node + ".name", line_of(n, 80), type="string")
                    cmds.setAttr(node + ".color", *[c / 255.0 for c in RGB[n["meaning"]]], type="double3")
                    cmds.setAttr(node + ".timeRangeStart", first)
                    cmds.setAttr(node + ".timeRangeStop", last)
        finally:
            cmds.undoInfo(closeChunk=True)
        return "They are bookmarks on the time slider." if timed else ""

    def hide_notes(self):
        cmds.undoInfo(openChunk=True)
        try:
            self._remove()
        finally:
            cmds.undoInfo(closeChunk=True)

    def _remove(self):
        ours = [n for n in self._bookmarks() if self._ours(n)]
        if ours:
            cmds.delete(ours)


def number(file):
    """Playblast numbers from 0 or by the scene's frames, and 10000 comes after 9999 only as a number."""
    m = re.search(r"(-?\d+)\.\w+$", file)
    return int(m.group(1)) if m else 0
