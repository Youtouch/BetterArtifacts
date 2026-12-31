# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""BetterArtifacts review window: the whole review inside Unreal's editor, beside the viewport.

Press Review in the toolbar, or right click an effect, animation, model or material. In Python: import review_window; review_window.open_window()
"""
import unreal

from review_kit_core.engine import use

from .driver import Unreal

use(Unreal())

from .editor import place  # noqa: E402
from .window import catch_shot, close_review, open_review, open_window  # noqa: E402  (they ask the engine from here on)

# where, section, name, words, tip, what it does
ENTRIES = (
    ("LevelEditor.LevelEditorToolBar.PlayToolBar", "BetterArtifacts", "BetterArtifactsReview", "Review", "Review effects, animations, models and materials without leaving Unreal", "open_window"),
    ("LevelEditor.MainMenu.Tools", "BetterArtifacts", "BetterArtifactsReview", "Review Window...", "All reviews, and a new one from the selected effect or the running game", "open_window"),
    ("ContentBrowser.AssetContextMenu.NiagaraSystem", "GetAssetActions", "BetterArtifactsReview", "Review This Effect", "Step through it frame by frame, change the camera and the values, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.LevelSequence", "GetAssetActions", "BetterArtifactsReview", "Review This Sequence", "Step through it frame by frame, change the camera, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.AnimSequence", "GetAssetActions", "BetterArtifactsReview", "Review This Animation", "Step through it frame by frame, change the camera, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.AnimMontage", "GetAssetActions", "BetterArtifactsReview", "Review This Animation", "Step through it frame by frame, change the camera, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.StaticMesh", "GetAssetActions", "BetterArtifactsReview", "Review This Model", "Turn it, change the camera and the level of detail, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.SkeletalMesh", "GetAssetActions", "BetterArtifactsReview", "Review This Model", "Turn it, change the camera and the level of detail, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.Material", "GetAssetActions", "BetterArtifactsReview", "Review This Material", "Turn it, try other values, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.MaterialInstanceConstant", "GetAssetActions", "BetterArtifactsReview", "Review This Material", "Turn it, try other values, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.SoundWave", "GetAssetActions", "BetterArtifactsReview", "Review This Sound", "Play it, try its volume and pitch, and leave notes on the waveform", "open_review"),
    ("ContentBrowser.AssetContextMenu.SoundCue", "GetAssetActions", "BetterArtifactsReview", "Review This Sound", "Play it, try its volume and pitch, and leave notes on the waveform", "open_review"),
    ("ContentBrowser.AssetContextMenu.MetaSoundSource", "GetAssetActions", "BetterArtifactsReview", "Review This Sound", "Play it, try its values, and leave notes on the waveform", "open_review"),
    ("ContentBrowser.AssetContextMenu.Texture2D", "GetAssetActions", "BetterArtifactsReview", "Review These Textures", "Zoom in, compare them, and leave notes", "open_review"),
    ("ContentBrowser.AssetContextMenu.WidgetBlueprint", "GetAssetActions", "BetterArtifactsReview", "Review This Screen", "See it on several sizes of screen, step through its animations, and leave notes", "open_review"),
    ("LevelEditor.ActorContextMenu", "ActorOptions", "BetterArtifactsReview", "Review This", "Step through it or turn it, change the camera and the values, and leave notes", "open_review"),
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
        entry.set_string_command(unreal.ToolMenuStringCommandType.PYTHON, "", "import review_window; review_window.%s()" % does)
        menu.add_menu_entry(section, entry)
    menus.refresh_all_widgets()
    try:
        from . import guard
        guard.start()
    except Exception as error:  # an Unreal without Data Validation, or with an older one: gate.py still answers a build machine
        unreal.log(f"Review: a submit isn't asked for approvals: {error}")


__all__ = ["place", "open_window", "open_review", "catch_shot", "close_review", "start"]
