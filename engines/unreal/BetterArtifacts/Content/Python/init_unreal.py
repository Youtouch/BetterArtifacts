# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Runs when the editor starts (Unreal runs every init_unreal.py on the Python path).

Starts the review inbox without making any folder: it answers only once ReviewKit/inbox exists in the project
(Tools > Review Kit > Start Review Inbox, or a review agent, makes it). Adds the Review menu, for people without an agent, and
the Review button, which opens the review window (Unreal 5.3 and later).
"""
import unreal

try:
    import review_kit_bridge

    review_kit_bridge.start_inbox(create=False)
except Exception as error:  # never stop the editor from starting
    unreal.log_warning(f"Review Kit: the inbox did not start: {error}")

try:
    import review_kit_panel

    review_kit_panel.start()
except Exception as error:  # a copy of the plugin's folder from the repository has no menu files: the rest works without them
    unreal.log(f"Review Kit: no Review menu: {error}")

try:
    import review_window

    review_window.start()
except Exception as error:  # the same for the review window
    unreal.log(f"Review: no review window: {error}")
