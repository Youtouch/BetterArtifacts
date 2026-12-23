"""BetterArtifacts in Nuke: frames of the script on a review page, and the notes that come back in the script.
Apache License 2.0, see LICENSE.txt and NOTICE.txt. Nuke 13 or newer (Python 3).

review_*.py and template.html come from the repository (connect/apps and tools/connect.mjs): tools/art-addons.mjs puts them here.
Every Nuke call is in script.py."""
import re

from . import review_window
from .script import Script


def show(tab=0):
    return review_window.show(Script(), tab)


def add_frame():
    window = show()
    window.run(window.add_frame)


def add_range():
    import nuke
    window = show()
    said = nuke.getInput("Frames, first-last", "%d-%d" % window.app.range())
    if said is None:
        return
    m = re.match(r"^\s*(-?\d+)\s*(?:-|to|,|\s)\s*(-?\d+)\s*$", said)
    if not m:
        window.tell("Write the frames as 1001-1050")
        return
    window.first.setValue(int(m.group(1)))
    window.last.setValue(int(m.group(2)))
    window.run(window.add_range)


def make_page():
    window = show()
    window.run(window.make_page)


def bring_notes():
    window = show(1)
    window.run(window.bring_notes)


def write_replies():
    window = show(1)
    window.run(window.write_replies)
