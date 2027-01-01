# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Makes the window's own tab, an Editor Utility Widget with nothing in it but a web browser, in the plugin's own content, and says the file as
text. It is ours: a tab that the window makes in the project would be one more unsaved asset there. Made in the oldest Unreal there is an
image of, as a newer one opens what an older one saved and not the other way round.

    the lines after TAB, put together and read as base64, are engines/unreal/BetterArtifacts/Content/ReviewWindow.uasset"""
import base64
import os

import unreal


def steps(say):
    say("  Unreal %s" % unreal.SystemLibrary.get_engine_version())
    it = unreal.AssetToolsHelpers.get_asset_tools().create_asset("ReviewWindow", "/BetterArtifacts", unreal.EditorUtilityWidgetBlueprint, unreal.EditorUtilityWidgetBlueprintFactory())
    yield
    say("  made: %s" % (it and it.get_path_name()))
    page = unreal.EditorUtilityLibrary.add_source_widget(it, unreal.WebBrowser, "Page", "None")
    unreal.BlueprintEditorLibrary.compile_blueprint(it)
    lib = unreal.BlueprintEditorLibrary  # the three events that Unreal puts into every new one aren't used, and hold its own help
    say("  graph: %s" % [n for n in dir(lib) if "graph" in n or "unused" in n])
    graph = lib.find_event_graph(it)
    for how, f in (("unused nodes", lambda: lib.remove_unused_nodes(it)), ("the graph", lambda: lib.remove_graph(it, graph))):
        try:
            say("  without %s: %s" % (how, f()))
        except Exception as error:
            say("  without %s: NO %s" % (how, " ".join(str(error).split())[:200]))
    lib.compile_blueprint(it)
    yield
    say("  with a page: %s; saved: %s" % (bool(page), unreal.EditorAssetLibrary.save_loaded_asset(it, False)))
    content = next((d for d in (os.path.join(str(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_plugins_dir())), "BetterArtifacts", "Content"),) if os.path.isdir(d)), "")
    with open(os.path.join(content, "ReviewWindow.uasset"), "rb") as f:
        raw = f.read()
    say("  %d bytes; Unreal's own help in it: %s" % (len(raw), b"Ticks this widget" in raw))
    text = base64.b64encode(raw).decode()
    for i in range(0, len(text), 1000):
        say("TAB %s" % text[i:i + 1000])
