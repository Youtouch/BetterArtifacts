# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Runs when the editor starts (Unreal runs every init_unreal.py on the Python path).

Starts the review inbox without making any folder: it answers only once ReviewKit/inbox exists in the project
(Tools > Review Kit > Start Review Inbox, or a review agent, makes it).
"""
import unreal

try:
    import review_kit_bridge

    review_kit_bridge.start_inbox(create=False)
except Exception as error:  # never stop the editor from starting
    unreal.log_warning(f"Review Kit: the inbox did not start: {error}")
