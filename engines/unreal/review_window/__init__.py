# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""BetterArtifacts review window: the whole review inside Unreal's editor, beside the viewport.

Press Review in the toolbar, or right click anything in the Content Browser or in the level. In Python: import review_window; review_window.open_window()
"""
import unreal

from review_kit_core.engine import use

from .driver import Unreal

use(Unreal())

from .editor import place  # noqa: E402
from .window import catch_shot, close_review, open_review, open_window  # noqa: E402  (they ask the engine from here on)

# where, section, name, words, tip, what it does
ENTRIES = (
    ("LevelEditor.LevelEditorToolBar.PlayToolBar", "BetterArtifacts", "BetterArtifactsReview", "Review", "Review anything without leaving Unreal: what is selected, the open level or the running game", "open_window()"),
    ("LevelEditor.MainMenu.Tools", "BetterArtifacts", "BetterArtifactsReview", "Review Window...", "All reviews, and a new one of what is selected, of the open level or of the running game", "open_window()"),
    # every kind of asset has its own menu, and each of them has what is in this one
    ("ContentBrowser.AssetContextMenu", "GetAssetActions", "BetterArtifactsReview", "Review This", "See it from every side, try its values, leave notes, and hand it to a colleague", "open_review('assets')"),
    ("LevelEditor.ActorContextMenu", "ActorOptions", "BetterArtifactsReview", "Review This", "See it from every side, try its values, leave notes, and hand it to a colleague", "open_review('actors')"),
)


def start():
    """The button and the menu entries. They are made again each time the editor starts, so taking the plugin out leaves nothing behind."""
    menus = unreal.ToolMenus.get()
    for menu_name, section, name, words, tip, does in ENTRIES:
        menu = menus.extend_menu(menu_name)
        if section == "BetterArtifacts":
            menu.add_section(section, "Review")
        bar = menu_name.endswith("ToolBar")
        entry = unreal.ToolMenuEntry(name=name, type=unreal.MultiBlockType.TOOL_BAR_BUTTON if bar else unreal.MultiBlockType.MENU_ENTRY)
        entry.set_label(words)
        entry.set_tool_tip(tip)
        entry.set_string_command(unreal.ToolMenuStringCommandType.PYTHON, "", "import review_window; review_window.%s" % does)
        menu.add_menu_entry(section, entry)
    menus.refresh_all_widgets()
    try:
        from . import guard
        guard.start()
    except Exception as error:  # an Unreal without Data Validation, or with an older one: gate.py still answers a build machine
        unreal.log(f"Review: a submit isn't asked for approvals: {error}")


__all__ = ["place", "open_window", "open_review", "catch_shot", "close_review", "start"]
