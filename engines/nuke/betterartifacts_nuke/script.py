"""The Nuke side of review_desk.py. Only calls from Foundry's Python reference, https://learn.foundry.com/nuke/developers/latest/pythondevguide/ ,
and knobs from its node reference: Write (https://learn.foundry.com/nuke/content/reference_guide/image_nodes/write.html) and
Reformat (https://learn.foundry.com/nuke/content/reference_guide/transform_nodes/reformat.html)."""
import os
import shutil
import tempfile

import nuke

from .review_desk import Problem, line_of

TAG = "betterartifacts_review"  # a hidden knob on the sticky notes this puts in the script
MOST_LINES = 40


class Script:
    def place(self):
        path = nuke.root()["name"].value()
        if not path:
            raise Problem("Save the script first: its pictures and pages go in a review folder beside it")
        folder, file = os.path.split(path)
        return folder or os.getcwd(), os.path.splitext(file)[0]

    def frame(self):
        return int(nuke.frame())

    def go(self, frame, _take):
        nuke.root().setFrame(frame)

    def range(self):
        root = nuke.root()
        return int(root.firstFrame()), int(root.lastFrame())

    def fps(self):
        return float(nuke.root()["fps"].value())  # Root.fps() is rounded

    def moments(self, _first, _last):
        return []

    def node(self):
        """What the Viewer shows, or the selected node when it shows nothing."""
        viewer = nuke.activeViewer()
        at = viewer.activeInput() if viewer else None
        node = viewer.node().input(at) if at is not None else None
        if node is None:
            try:
                node = nuke.selectedNode()
            except ValueError:  # "No node selected"
                node = None
        if node is None or node.Class() in ("Viewer", "BackdropNode", "StickyNote"):
            raise Problem("View the node to send (select it and press 1), or select it")
        return node

    def view(self):
        viewer = nuke.activeViewer()
        return viewer.view() if viewer else nuke.views()[0]

    def take(self, folder, frames, width):
        """Through a Write of our own that is gone again after, so the script stays as it was. The Write has its own color settings, which for
        an 8-bit .png are the sRGB output of the script's color management."""
        node, view, root, made = self.node(), self.view(), nuke.root(), []
        # in the computer's own folder for this: a file knob would read a [ or a % in the project's path as an expression
        temp, was, group = tempfile.mkdtemp(prefix="review-"), root.modified(), node.parent() or root
        nuke.Undo().disable()
        group.begin()
        try:
            source = node
            if node.width() > width or node.pixelAspect() != 1:
                fit = nuke.nodes.Reformat(type="to box", box_width=min(width, node.width()), resize="width")
                made.append(fit)
                fit.setInput(0, source)
                source = fit
            write = nuke.nodes.Write(file=temp.replace("\\", "/") + "/f.%04d.png", file_type="png", channels="rgb")
            made.append(write)
            write.setInput(0, source)
            step = frames[1] - frames[0] if len(frames) > 1 else 1
            nuke.execute(write, frames[0], frames[-1], step, [view])
            for i, f in enumerate(frames):
                path = os.path.join(temp, "f.%04d.png" % f)
                if os.path.isfile(path):
                    shutil.move(path, os.path.join(folder, "%04d.png" % i))
        except RuntimeError as e:
            words = str(e).strip()
            raise Problem("Stopped. Nothing was added" if "cancel" in words.lower() else "Nuke couldn't render %s: %s" % (node.name(), words or "no reason given"))
        finally:
            for n in reversed(made):
                nuke.delete(n)
            group.end()
            nuke.Undo().enable()
            root.setModified(was)
            shutil.rmtree(temp, ignore_errors=True)
        return node.name(), {"node": node.fullName()}

    def show_notes(self, notes):
        """One sticky note for each person, beside the node they saw."""
        people = {}
        for n in notes:
            people.setdefault(n["who"] or "Notes", []).append(n)
        nuke.Undo().begin()
        nuke.root().begin()
        try:
            self._remove()
            for i, (who, mine) in enumerate(sorted(people.items())):
                seen = next((nuke.toNode(n["take"]["data"].get("node", "")) for n in mine if n["take"]), None)
                lines = [safe(who)]
                for n in mine[:MOST_LINES]:
                    f = n["frames"][0] if n["frames"] else None
                    at = "" if not f else "%d  " % f[0] if f[0] == f[1] else "%d-%d  " % tuple(f)
                    lines += fold(at + safe(line_of(dict(n, who=""), 300)))
                if len(mine) > MOST_LINES:
                    lines.append("and %d more in the Review window" % (len(mine) - MOST_LINES))
                note = nuke.nodes.StickyNote(label="\n".join(lines))
                knob = nuke.String_Knob(TAG, "Review notes")
                knob.setVisible(False)
                note.addKnob(knob)
                if seen:
                    note.setXYpos(seen.xpos() + 150 + 420 * i, seen.ypos())
        finally:
            nuke.root().end()
            nuke.Undo().end()
        return "They are on sticky notes in the node graph." if people else ""

    def hide_notes(self):
        nuke.Undo().begin()
        try:
            self._remove()
        finally:
            nuke.Undo().end()

    def _remove(self):
        for n in nuke.allNodes("StickyNote", nuke.root()):
            if n.knob(TAG):
                nuke.delete(n)


def safe(text):
    """A label runs what is in [ ] as a command, reads \\ and $ too, and < > as HTML, and these are other people's words."""
    for a, b in (("[", "("), ("]", ")"), ("\\", "/"), ("$", "\uff04"), ("<", "\u2039"), (">", "\u203a")):
        text = text.replace(a, b)
    return text


def fold(text, wide=60):
    """Lines of about so many letters: a sticky note is as wide as its longest line."""
    out = [""]
    for word in text.split(" "):
        while len(word) > wide:  # languages without spaces, and links
            out.append(word[:wide])
            word = word[wide:]
        if out[-1] and len(out[-1]) + 1 + len(word) > wide:
            out.append("    " + word)
        else:
            out[-1] += (" " if out[-1] else "") + word
    return [line for line in out if line.strip()]
