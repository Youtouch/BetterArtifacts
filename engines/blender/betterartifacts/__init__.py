# BetterArtifacts Review: a review page from the scene, and the notes back in it.
# Apache License 2.0, see LICENSE.txt and NOTICE.txt.
# review_page.py, review_notes.py and template.html come from the repository (connect/apps and tools/connect.mjs):
# tools/blender-addon.mjs puts them beside this file when it makes the zip.

bl_info = {  # for Blender 4.0 and 4.1; newer ones read blender_manifest.toml
    "name": "BetterArtifacts Review",
    "author": "the BetterArtifacts authors",
    "version": (0, 0, 0),  # set when the zip is made
    "blender": (4, 0, 0),
    "location": "3D View > Sidebar > Review",
    "description": "Make a review page from the scene and bring the notes back",
    "doc_url": "https://github.com/Youtouch/BetterArtifacts/blob/main/docs/connect/blender.md",
    "tracker_url": "https://github.com/Youtouch/BetterArtifacts/issues",
    "category": "3D View",
}

if "props" in locals():  # Reload Scripts
    import importlib
    for _m in (review_page, review_notes, common, place, notes, props, capture, page, ui):  # noqa: F821
        importlib.reload(_m)
else:
    from . import review_page, review_notes, common, place, notes, props, capture, page, ui  # noqa: F401

PARTS = (props, capture, page, notes, ui)


def register():
    for part in PARTS:
        part.register()


def unregister():
    for part in reversed(PARTS):
        part.unregister()
