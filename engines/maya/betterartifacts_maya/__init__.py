"""BetterArtifacts in Maya: playblasts on a review page, and the notes that come back on the time slider.
Apache License 2.0, see LICENSE.txt and NOTICE.txt. Maya 2022 or newer (Python 3).

    import betterartifacts_maya
    betterartifacts_maya.show()

review_*.py and template.html come from the repository (connect/apps and tools/connect.mjs): tools/art-addons.mjs puts them here.
Every Maya call is in scene.py."""
from . import review_window
from .scene import Scene


def show(tab=0):
    return review_window.show(Scene(), tab)
